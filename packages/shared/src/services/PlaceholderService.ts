import { Variable } from '../domain/entities/Variable';
import { SlideBlock, SlideTitle } from '../domain/entities/Slide';
import { LANG_SLOTS, LANG_VALUE_FIELD_MAP, type LangSlot, type LangText } from '../domain/entities/Presentation';
import { formatRefEn } from '../domain/bookNames';

/** Geez, Amharic and Tigrinya read the Amharic-style values; every other language is better served by English. */
const ETHIOPIC_SLOTS: LangSlot[] = ['Lang1', 'Lang2', 'Lang3'];
export const usesEnglish = (slot?: LangSlot) => !!slot && !ETHIOPIC_SLOTS.includes(slot);

/** Text that is nothing but one gitsawe placeholder, e.g. a reading slide's footer. */
const ONLY_GITSAWE = /^\s*@meta\.gitsawe\.\w+\s*$/;

/** A Bible reference anywhere in the text, also when it has no English form, e.g. two readings to choose from. */
const REFERENCE = /\sም\s+\S+\s+ቁ\s+\d/u;

const isEthiopic = (slot: LangSlot) => ETHIOPIC_SLOTS.includes(slot);
/** Every other language but Arabic is written in Latin letters. */
const isLatin = (slot: LangSlot) => !isEthiopic(slot) && slot !== 'Lang11';

/**
 * A reading reference is stored under Geez, and its English form under English. When those are not among
 * the shown languages, hand each form to the first shown language in the same letters, so it appears once.
 */
export function withReadingReference<T extends LangText>(rec: T | null | undefined, shown: { slot: LangSlot }[]): T | null | undefined {
  if (!rec?.Lang1) return rec;
  const english = formatRefEn(rec.Lang1);
  if (english === rec.Lang1 && !REFERENCE.test(rec.Lang1)) return rec;
  const result: LangText = { ...rec };
  for (const [sameLetters, ref] of [[isEthiopic, rec.Lang1], [isLatin, english]] as const) {
    const slots = shown.map(l => l.slot).filter(sameLetters);
    if (ref === rec.Lang1 && sameLetters === isLatin) continue;
    if (slots.length && !slots.some(slot => rec[slot])) result[slots[0]] = ref;
  }
  return result as T;
}

export class PlaceholderService {
  /**
   * Replace all placeholders in text with variable values.
   * When langSlot is provided, @VarName variables use the per-language value.
   * When meta is provided, @meta.X.Y placeholders are resolved from the meta context;
   * Bible references among them read in English outside the Ethiopic languages.
   */
  replaceInText(text: string, variables: Variable[], langSlot?: LangSlot, meta?: Record<string, unknown>): string {
    let result = text;

    // Resolve @meta.X.Y placeholders first (longer paths before shorter to avoid partial matches)
    if (meta) {
      result = result.replace(/@meta\.([\w.]+)/g, (_match, path: string) => {
        const value = this.resolveMetaPath(meta, path);
        if (value === undefined) return _match;
        return usesEnglish(langSlot) ? formatRefEn(String(value)) : String(value);
      });
    }

    for (const variable of variables) {
      const pattern = new RegExp(this.escapeRegex(variable.name), 'g');

      let replacement: string;
      if (langSlot && variable.name.startsWith('@')) {
        // @VarName: use per-language value, fall back to English (non-Ethiopic languages), then the single value
        replacement = this.getLangValue(variable, langSlot)
          || (usesEnglish(langSlot) && variable.valueLang4)
          || variable.value;
      } else {
        // {{VAR}}: always use the single value
        replacement = variable.value;
      }

      // A function, so a "$" in a typed name is not read as a replacement pattern.
      result = result.replace(pattern, () => replacement);
    }

    return result;
  }

  /**
   * Replace placeholders in a slide block (language-aware for @VarName)
   */
  replaceInBlock(block: SlideBlock, variables: Variable[], meta?: Record<string, unknown>): SlideBlock {
    return this.replaceInLangText(block, variables, meta);
  }

  /**
   * Replace placeholders in a slide title (language-aware for @VarName)
   */
  replaceInTitle(title: SlideTitle, variables: Variable[], meta?: Record<string, unknown>): SlideTitle {
    return this.replaceInLangText(title, variables, meta);
  }

  private replaceInLangText(rec: LangText, variables: Variable[], meta?: Record<string, unknown>): LangText {
    const result: LangText = {};
    for (const slot of LANG_SLOTS) {
      const text = rec[slot];
      if (text) result[slot] = this.replaceInText(text, variables, slot, meta);
    }
    // Reading references are entered under Geez only; give English its own, when it has an English form.
    if (meta && !rec.Lang4 && rec.Lang1 && ONLY_GITSAWE.test(rec.Lang1)) {
      const english = this.replaceInText(rec.Lang1, variables, 'Lang4', meta);
      if (english !== result.Lang1) result.Lang4 = english;
    }
    return result;
  }

  /**
   * Find all placeholders in text (both {{VAR}} and @VarName formats)
   */
  findPlaceholders(text: string): string[] {
    const matches: string[] = [];
    let match;

    // Legacy {{VAR}} pattern
    const legacyPattern = /\{\{([A-Z_]+)\}\}/g;
    while ((match = legacyPattern.exec(text)) !== null) {
      if (!matches.includes(match[0])) {
        matches.push(match[0]);
      }
    }

    // New @VarName pattern
    const atPattern = /@([A-Z_]+)/g;
    while ((match = atPattern.exec(text)) !== null) {
      if (!matches.includes(match[0])) {
        matches.push(match[0]);
      }
    }

    return matches;
  }

  /**
   * Find all placeholders in a slide
   */
  findPlaceholdersInSlide(slide: { titleJson?: SlideTitle; blocksJson: SlideBlock[] }): string[] {
    const allText: string[] = [];

    if (slide.titleJson) {
      allText.push(...LANG_SLOTS.map(slot => slide.titleJson![slot] || ''));
    }

    for (const block of slide.blocksJson) {
      allText.push(...LANG_SLOTS.map(slot => block[slot] || ''));
    }

    const placeholders = new Set<string>();
    for (const text of allText) {
      for (const placeholder of this.findPlaceholders(text)) {
        placeholders.add(placeholder);
      }
    }

    return Array.from(placeholders);
  }

  private getLangValue(variable: Variable, langSlot: LangSlot): string | undefined {
    return variable[LANG_VALUE_FIELD_MAP[langSlot]];
  }

  /**
   * Resolve a @meta.X.Y placeholder string against the meta context.
   * Returns the resolved string value, or undefined if not found.
   */
  resolveMetaPlaceholder(placeholder: string, meta: Record<string, unknown>): string | undefined {
    if (!placeholder.startsWith('@meta.')) return undefined;
    const path = placeholder.slice(6); // strip "@meta."
    const value = this.resolveMetaPath(meta, path);
    return value !== undefined ? String(value) : undefined;
  }

  /**
   * Resolve a dot-separated path from the meta context.
   * Supports both camelCase and snake_case keys (auto-converts snake_case to camelCase).
   */
  private resolveMetaPath(meta: Record<string, unknown>, path: string): unknown {
    const segments = path.split('.');
    let current: unknown = meta;

    for (const segment of segments) {
      if (current === null || current === undefined || typeof current !== 'object') {
        return undefined;
      }

      const obj = current as Record<string, unknown>;

      // Try exact key first
      if (segment in obj) {
        current = obj[segment];
      } else {
        // Try converting snake_case to camelCase
        const camelKey = segment.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
        if (camelKey in obj) {
          current = obj[camelKey];
        } else {
          return undefined;
        }
      }
    }

    return current;
  }

  private escapeRegex(string: string): string {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}

export const placeholderService = new PlaceholderService();

import { Repositories } from '../domain/interfaces/Repositories';
import { Slide, SlideTitle, SlideBlock, isSecondarySlide } from '../domain/entities/Slide';
import { Template, TemplateDefinition } from '../domain/entities/Template';
import { Variable } from '../domain/entities/Variable';
import {
  Presentation,
  PresentationLanguage,
  getAllLanguages,
  LANG_SLOTS,
  MAHLET_HEADING_TEMPLATE,
  serviceOf,
} from '../domain/entities/Presentation';
import { RuleDefinition } from '../domain/entities/RuleDefinition';
import { getMergedEnabledSlides, dynamicSegmentId } from '../domain/slideFiltering';
import { placeholderService } from './PlaceholderService';
import { ruleEngine } from '../engine';
import { buildContext, BuildContextArgs } from '../engine/contextBuilder';
import { RuleEntry, RuleContext } from '../engine/types';
import { formatEthiopianDate } from '../domain/formatting';
import { formatRefEn } from '../domain/bookNames';
import { READING_FIELDS, buildTitleSlideInfo, readingShownBy, type ReadingChoice, type TitleSlideInfo } from '../domain/titleSlide';
import { applyCountry, type Country } from '../domain/country';
import { EXTRA_PLACEHOLDERS, NAME_PLACEHOLDERS } from '../domain/church';

export { READING_FIELDS };

export interface ResolvedReading {
  key: string;
  label: string;
  labelAmh: string;
  labelTi: string;
  ref?: string;
  value: string;
  /** Position of the slide showing this reading, when one is displayed. */
  slideIndex?: number;
  /** Alternatives the gitsawe lists for this reading; `value` is options[choice]. */
  options?: string[];
  choice?: number;
}

export interface ResolvedLine {
  lineId: string;
  name?: string;
  additionalInfo?: string;
  kidaseType?: string;
}

export interface ResolvedSection {
  id: string;
  name: string;
  nameAmh?: string;
  startIndex: number;
  endIndex: number;
}

export interface ResolvedSlide {
  id: string;
  order: number;
  sectionId?: string;
  isSecondary: boolean;
  templateId: string;
  title: SlideTitle | null;
  footer: { title: SlideTitle | null; text: SlideBlock | null } | null;
  block: SlideBlock;
  /** Key of the reading this slide shows; a fixed slide introducing a reading has none. */
  reading?: string;
}

export interface RenderedContext {
  gregorian: string;
  ethDate: string;
  ethDateLabel: string;
  feast?: string;
  feastAmh?: string;
  dayOfWeek: string;
  isMehella: boolean;
  isFastingSeason: boolean;
}

export interface RenderResult {
  presentation: { id: string; name: string; amh?: string; type: string; templateId: string; secondaryName?: string };
  context: RenderedContext;
  /** Raw engine meta the slides and rules were evaluated against. */
  meta: Record<string, unknown>;
  readings: ResolvedReading[];
  /** Every gitsawe line whose rules match the date, by priority, when more than one does; `lineChoice` is the one shown. */
  lines?: ResolvedLine[];
  lineChoice?: number;
  /**
   * Every language that has text in these slides, in display order. `enabled` marks the
   * presentation's own selection, which viewers start with; they may pick others.
   */
  languages: PresentationLanguage[];
  templates: Record<string, TemplateDefinition>;
  sections: ResolvedSection[];
  slides: ResolvedSlide[];
  /** Summary for the viewer's generated first slide; not one of `slides`. */
  titleSlide: TitleSlideInfo;
}

export interface RenderArgs {
  presentationId: string;
  /** YYYY-MM-DD; defaults to today when omitted. */
  date?: string;
  isMehella?: boolean;
  /** Chosen alternative per reading key, for readings that list more than one. */
  readingChoice?: ReadingChoice;
  /** lineId of another gitsawe line matching the date, to use instead of the highest-priority one. */
  line?: string;
  /** Swaps the patriarch and country placeholders and blanks the parish ones (public viewer). */
  country?: Country;
  /** Leaves the church, archbishop and patriarch placeholders in the text, for the viewer to fill (see fillChurchNames). */
  keepNames?: boolean;
  /** Leaves the country and priest placeholders in the text as well. */
  keepExtras?: boolean;
}

/** The parts of a Mahlet, each starting at a heading slide. The first slide is the cover of the whole deck. */
function mahletSections(slides: ResolvedSlide[], headingTemplateId: string | undefined): ResolvedSection[] {
  const starts = slides.filter(s => s.order > 0 && s.templateId === headingTemplateId && s.block.Lang1);
  return starts.map((s, i) => ({
    id: s.id,
    name: s.block.Lang1!.split('\n')[0].trim(),
    startIndex: s.order,
    endIndex: (starts[i + 1]?.order ?? slides.length) - 1,
  }));
}

interface LoadedSet {
  presentation: Presentation;
  slides: Slide[];
  template: Template | null;
  variables: Variable[];
  /** The variables replaced in the text: without the names under `keepNames`, which rules can still read. */
  textVariables: Variable[];
}

/**
 * Stateless, repo-injected server-side render pipeline. Ports the desktop
 * orchestration (useRules.evaluateRules + useSecondaryKidase + PresentationPage
 * merge + per-slide resolution) into one pure service. Returns display-ready
 * data only — no rules/variables/engine/gitsawe-raw reach the caller.
 */
export class RenderService {
  constructor(private readonly repos: Repositories) {}

  async render(args: RenderArgs): Promise<RenderResult> {
    const primary = await this.loadSet(args.presentationId, args);
    if (!primary) {
      throw new Error(`Presentation ${args.presentationId} not found`);
    }

    const isMehella = !!args.isMehella;
    const overrideDate = args.date ? new Date(args.date + 'T12:00:00') : undefined;

    // Reference data
    const [allTemplates, allGitsawes, enabledRules] = await Promise.all([
      this.repos.template.getAll(),
      this.repos.gitsawe.getAll(),
      this.repos.rule.getEnabled(),
    ]);
    const appSettings = await this.repos.appSettings.get();
    const gitsaweRules = enabledRules.filter(r => r.scope === 'gitsawe');

    // Context + resolved gitsawe
    const baseCtxArgs: Omit<BuildContextArgs, 'slide'> = {
      presentation: primary.presentation,
      variables: primary.variables,
      appSettings,
      gitsawes: allGitsawes,
      gitsaweRules,
      overrideDate,
      extra: { isMehella },
      readingChoice: args.readingChoice,
      gitsaweLineId: args.line,
    };
    const context = buildContext({ ...baseCtxArgs, listGitsaweLines: true });
    const meta = context.meta;

    // Secondary kidase auto-merge (driven by resolved gitsawe.kidaseType)
    const gitsaweMeta = meta.gitsawe as Record<string, unknown> | undefined;
    const kidaseType = gitsaweMeta?.kidaseType as string | undefined;
    let secondary: LoadedSet | null = null;
    if (kidaseType && kidaseType !== primary.presentation.name) {
      const secPres = await this.repos.presentation.getByName(kidaseType);
      if (secPres) {
        secondary = await this.loadSet(secPres.id, args);
      }
    }

    // Rule evaluation -> hidden slide IDs (primary + secondary)
    const primaryRules = (await this.repos.rule.getByPresentationId(primary.presentation.id))
      .filter(r => r.isEnabled);
    const hiddenIds = new Set<string>();
    this.evaluateRules(primaryRules, primary.slides, baseCtxArgs, hiddenIds);

    if (secondary) {
      const secRules = (await this.repos.rule.getByPresentationId(secondary.presentation.id))
        .filter(r => r.isEnabled);
      const secCtxArgs: Omit<BuildContextArgs, 'slide'> = {
        ...baseCtxArgs,
        presentation: secondary.presentation,
        variables: secondary.variables,
      };
      this.evaluateRules(secRules, secondary.slides, secCtxArgs, hiddenIds);
    }

    const secondarySlides = secondary?.slides ?? [];
    const allSlides = [...primary.slides, ...secondarySlides];

    // Only the handful of segments the dynamic slides reference; the whole verse table is megabytes.
    const segmentIds = [...new Set(allSlides.map(s => dynamicSegmentId(s, meta)).filter((id): id is string => !!id))];
    const allVerses = (await Promise.all(segmentIds.map(id => this.repos.verse.getBySegmentId(id)))).flat();
    const ruleFilteredSlideIds = hiddenIds.size > 0
      ? allSlides.filter(s => !hiddenIds.has(s.id)).map(s => s.id)
      : null;

    // Merge + filter + dynamic verse expansion
    const displaySlides = getMergedEnabledSlides(
      primary.slides,
      secondarySlides,
      ruleFilteredSlideIds,
      allVerses,
      meta,
    );

    // Per-slide resolution
    const templates: Record<string, TemplateDefinition> = {};
    const slides: ResolvedSlide[] = displaySlides.map((slide, index) => {
      const isSec = isSecondarySlide(slide, secondarySlides);
      const owner = isSec && secondary ? secondary : primary;
      const variables = owner.textVariables;

      let template: Template | null;
      if (slide.templateOverrideId) {
        // Desktop falls back to the primary template when the override is missing.
        template = allTemplates.find(t => t.id === slide.templateOverrideId) ?? primary.template;
      } else {
        template = owner.template;
      }
      const templateId = template?.id ?? owner.presentation.templateId;
      if (template && !templates[templateId]) {
        templates[templateId] = template.definitionJson;
      }

      const block = placeholderService.replaceInBlock(slide.blocksJson[0] || {}, variables, meta);
      const title = slide.titleJson
        ? placeholderService.replaceInTitle(slide.titleJson, variables, meta)
        : null;
      const footer = slide.footerJson
        ? {
            title: slide.footerJson.title
              ? placeholderService.replaceInTitle(slide.footerJson.title, variables, meta)
              : null,
            text: slide.footerJson.text
              ? placeholderService.replaceInBlock(slide.footerJson.text, variables, meta)
              : null,
          }
        : null;

      const reading = readingShownBy(slide);
      return {
        id: slide.id,
        order: index,
        isSecondary: isSec,
        templateId,
        title,
        footer,
        block,
        ...(reading ? { reading: reading.key } : {}),
      };
    });

    const slotsWithText = new Set(LANG_SLOTS.filter(slot => slides.some(s =>
      s.block[slot] || s.title?.[slot] || s.footer?.title?.[slot] || s.footer?.text?.[slot])));

    return {
      presentation: {
        id: primary.presentation.id,
        name: primary.presentation.name,
        type: primary.presentation.type,
        templateId: primary.presentation.templateId,
        secondaryName: secondary?.presentation.name,
      },
      context: this.buildRenderedContext(meta, isMehella, gitsaweMeta, overrideDate),
      meta,
      readings: this.buildReadings(gitsaweMeta, displaySlides, meta.readingOptions as Record<string, string[]> | undefined),
      ...(meta.gitsaweLines ? {
        lines: (meta.gitsaweLines as (ResolvedLine & { id: string })[]).map(({ id: _id, ...l }) => l),
        lineChoice: meta.gitsaweLine as number,
      } : {}),
      languages: getAllLanguages(primary.presentation.languageSettings, primary.presentation.languageMap)
        .filter(lang => slotsWithText.has(lang.slot)),
      templates,
      sections: serviceOf(primary.presentation.type) === 'mahlet'
        ? mahletSections(slides, allTemplates.find(t => t.name === MAHLET_HEADING_TEMPLATE)?.id)
        : [],
      slides,
      titleSlide: buildTitleSlideInfo(meta, primary.presentation.name),
    };
  }

  private async loadSet(presentationId: string, { country, keepNames, keepExtras }: Pick<RenderArgs, 'country' | 'keepNames' | 'keepExtras'>): Promise<LoadedSet | null> {
    const presentation = await this.repos.presentation.getById(presentationId);
    if (!presentation) return null;
    const [slides, template, stored] = await Promise.all([
      this.repos.slide.getByPresentationId(presentationId),
      this.repos.template.getById(presentation.templateId),
      this.repos.variable.getByPresentationId(presentationId),
    ]);
    const variables = country ? applyCountry(stored, country) : stored;
    const kept = [...(keepNames ? NAME_PLACEHOLDERS : []), ...(keepExtras ? EXTRA_PLACEHOLDERS : [])];
    const textVariables = variables.filter(v => !kept.includes(v.name));
    return { presentation, slides, template, variables, textVariables };
  }

  private evaluateRules(
    rules: RuleDefinition[],
    slides: Slide[],
    baseCtxArgs: Omit<BuildContextArgs, 'slide'>,
    hiddenIds: Set<string>,
  ): void {
    // The date, holidays and gitsawe are the same for every rule; only the slide differs.
    const base = buildContext(baseCtxArgs);
    for (const ruleDef of rules) {
      try {
        const ruleEntry: RuleEntry = JSON.parse(ruleDef.ruleJson);
        if (ruleDef.scope === 'slide') {
          const targets = ruleDef.slideId ? slides.filter(s => s.id === ruleDef.slideId) : slides;
          for (const slide of targets) {
            const ctx: RuleContext = { ...base, slide: { ...slide } };
            const result = ruleEngine.evaluateRule(ruleEntry, ctx);
            if (result.outcome.visible === false) hiddenIds.add(slide.id);
          }
        } else {
          ruleEngine.evaluateRule(ruleEntry, base);
        }
      } catch {
        // Skip malformed rules (parity with desktop, which logs and continues)
      }
    }
  }

  private buildRenderedContext(
    meta: Record<string, unknown>,
    isMehella: boolean,
    gitsaweMeta: Record<string, unknown> | undefined,
    overrideDate?: Date,
  ): RenderedContext {
    return {
      gregorian: String(meta.date ?? ''),
      ethDate: String(meta.ethDate ?? ''),
      ethDateLabel: formatEthiopianDate(overrideDate ?? new Date()),
      feast: gitsaweMeta?.name as string | undefined,
      feastAmh: gitsaweMeta?.additionalInfo as string | undefined,
      dayOfWeek: String(meta.dayOfWeek ?? ''),
      isMehella,
      isFastingSeason: Boolean(meta.isFastingSeason),
    };
  }

  private buildReadings(gitsaweMeta: Record<string, unknown> | undefined, displaySlides: Slide[], options: Record<string, string[]> = {}): ResolvedReading[] {
    if (!gitsaweMeta) return [];
    const readings: ResolvedReading[] = [];
    for (const r of READING_FIELDS) {
      const value = gitsaweMeta[r.field as string];
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        // The dynamic slide for a reading names its gitsawe field, e.g. @meta.gitsawe.wengel.
        const slideIndex = displaySlides.findIndex(s => s.lineId === `@meta.gitsawe.${r.field}`);
        const opts = options[r.key];
        readings.push({
          key: r.key, label: r.label, labelAmh: r.labelAmh, labelTi: r.labelTi, value: String(value),
          // English reference for English viewers, e.g. "Romans 11:13-25"; the anaphora has none.
          ...(r.key !== 'kidaseType' ? { ref: formatRefEn(String(value)) } : {}),
          ...(slideIndex >= 0 ? { slideIndex } : {}),
          ...(opts ? { options: opts, choice: Math.max(0, opts.indexOf(String(value))) } : {}),
        });
      }
    }
    return readings;
  }
}

import PptxGenJS from 'pptxgenjs';
import { Slide } from '@kidase/shared/domain/entities/Slide';
import { Template, TemplateDefinition, EnabledLanguage, templateLanguages } from '@kidase/shared/domain/entities/Template';
import { Variable } from '@kidase/shared/domain/entities/Variable';
import { OrderedLanguage, LangSlot, firstText } from '@kidase/shared/domain/entities/Presentation';
import { placeholderService, TITLE_SLIDE_ID, buildTitleSlideInfo, addTitleSlidePptx, withReadingSlides, withReadingReference } from '@kidase/shared';
import { computeFontScale } from '@kidase/shared/domain/formatting';

/** Template font sizes are designed for this resolution */
const DESIGN_WIDTH = 1920;
/** Convert design px to inches (1920px = 13.333in at 144 dpi) */
function pxToInch(px: number): number {
  return (px / DESIGN_WIDTH) * 13.333;
}

/** Convert px to points (1px ≈ 0.75pt) */
function pxToPoints(px: number): number {
  return px * 0.75;
}

/** Strip '#' prefix for pptxgenjs hex colors */
function colorToHex6(color: string): string {
  return color.replace(/^#/, '');
}

/** Extract first font family from a CSS font stack */
function cleanFontFamily(fontFamily: string): string {
  return fontFamily.split(',')[0].trim().replace(/['"]/g, '');
}

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
/**
 * Arabic text needs a font with Arabic letters, and the template fonts (Ethiopic) have none.
 * Arial has them on both Windows and macOS, so the file opens the same everywhere.
 */
const ARABIC_FONT = 'Arial';

/** Font for a piece of text: the template's, or the Arabic one when the text is Arabic. */
function fontFor(text: string, fontFamily: string): string {
  return ARABIC.test(text) ? ARABIC_FONT : cleanFontFamily(fontFamily);
}

/** Map alignment strings to pptxgenjs values */
function mapAlignment(align: string): 'left' | 'center' | 'right' {
  if (align === 'center' || align === 'right') return align;
  return 'left';
}

export class PptxExportService {
  async exportToPptx(
    slides: Slide[],
    template: Template,
    variables: Variable[],
    languages: OrderedLanguage[],
    onProgress?: (current: number, total: number) => void,
    meta?: Record<string, unknown> | null,
    templateMap?: Map<string, Template>,
    variablesMap?: Map<string, Variable[]>,
    languagesMap?: Map<string, OrderedLanguage[]>
  ): Promise<Blob> {
    if (slides.length === 0) {
      throw new Error('No slides to export');
    }

    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5 inches (16:9)

    for (let i = 0; i < slides.length; i++) {
      const slide = slides[i];
      onProgress?.(i + 1, slides.length);

      const slideTemplate = templateMap?.get(slide.id) || template;
      const slideVariables = variablesMap?.get(slide.id) || variables;
      const slideLanguages = languagesMap?.get(slide.id) || languages;

      if (slide.id === TITLE_SLIDE_ID) {
        const info = withReadingSlides(buildTitleSlideInfo(meta, slide.titleJson?.Lang1 ?? ''), slides);
        addTitleSlidePptx(pptx.addSlide(), slideTemplate.definitionJson, info);
        continue;
      }
      this.addSlide(pptx, slide, slideTemplate, slideVariables, slideLanguages, meta ?? undefined);
    }

    const arrayBuffer = await pptx.write({ outputType: 'arraybuffer' }) as ArrayBuffer;
    return new Blob([arrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    });
  }

  private calculateFontScale(
    slide: Slide,
    enabledLanguages: EnabledLanguage[],
    variables: Variable[],
    meta?: Record<string, unknown>
  ): number {
    const block = slide.blocksJson[0] || {};
    const processedBlock = placeholderService.replaceInBlock(block, variables, meta);

    let totalChars = 0;

    for (const langDef of enabledLanguages) {
      const text = processedBlock[langDef.slot];
      if (text) totalChars += text.length;
    }

    if (slide.titleJson) {
      const processedTitle = placeholderService.replaceInTitle(slide.titleJson, variables, meta);
      const titleText = firstText(processedTitle);
      if (titleText) totalChars += titleText.length;
    }

    if (slide.footerJson) {
      if (slide.footerJson.title) {
        const ft = slide.footerJson.title;
        const footerTitle = firstText(ft);
        if (footerTitle) totalChars += footerTitle.length;
      }
      if (slide.footerJson.text) {
        const ftxt = slide.footerJson.text;
        const footerText = firstText(ftxt);
        if (footerText) totalChars += footerText.length;
      }
    }

    return computeFontScale(totalChars);
  }

  private addSlide(
    pptx: PptxGenJS,
    slide: Slide,
    template: Template,
    variables: Variable[],
    languages: OrderedLanguage[],
    meta?: Record<string, unknown>
  ): void {
    const def = template.definitionJson;
    const enabledLanguages = templateLanguages(def, languages);
    const fontScale = this.calculateFontScale(slide, enabledLanguages, variables, meta);

    const pptxSlide = pptx.addSlide();

    // Background
    pptxSlide.background = { color: colorToHex6(def.background?.color || '#000000') };

    // Margins in inches
    const marginTop = pxToInch(def.margins?.top || 0);
    const marginRight = pxToInch(def.margins?.right || 0);
    const marginBottom = pxToInch(def.margins?.bottom || 0);
    const marginLeft = pxToInch(def.margins?.left || 0);

    const slideWidth = 13.333;
    const slideHeight = 7.5;
    const contentWidth = slideWidth - marginLeft - marginRight;
    let currentY = marginTop;

    // Title
    if (slide.titleJson && def.title.show) {
      const processedTitle = placeholderService.replaceInTitle(slide.titleJson, variables, meta);
      const titleText = firstText(processedTitle);

      if (titleText) {
        const titleFontSize = pxToPoints(def.title.fontSize) * fontScale;
        const titleHeight = titleFontSize / 72 + 0.1; // font height in inches + padding

        pptxSlide.addText(titleText, {
          x: marginLeft,
          y: currentY,
          w: contentWidth,
          h: titleHeight,
          fontSize: titleFontSize,
          color: colorToHex6(def.title.color),
          align: mapAlignment(def.title.alignment),
          bold: true,
          shrinkText: true,
          valign: 'top',
        });

        currentY += titleHeight + pxToInch(2);
      }
    }

    // Footer height reservation
    let footerHeight = 0;
    if (slide.footerJson) {
      footerHeight = pxToPoints(def.title.fontSize) / 72 + 0.3;
    }

    // Body content — distribute available height among enabled languages
    const processedBlock = placeholderService.replaceInBlock(slide.blocksJson[0] || {}, variables, meta);
    const availableHeight = slideHeight - currentY - marginBottom - footerHeight;
    const gapInch = pxToInch(def.layout.gap);
    const langCount = enabledLanguages.filter(lang => processedBlock[lang.slot]).length;

    if (langCount > 0) {
      const totalGaps = (langCount - 1) * gapInch;
      const perLangHeight = (availableHeight - totalGaps) / langCount;

      for (const langDef of enabledLanguages) {
        const text = processedBlock[langDef.slot];
        if (!text) continue;

        const adjustedFontSize = pxToPoints(langDef.fontSize) * fontScale;
        // Arabic reads right to left, so its paragraphs start on the right unless centred.
        const rtl = ARABIC.test(text);
        const align = mapAlignment(langDef.alignment);

        pptxSlide.addText(text, {
          x: marginLeft,
          y: currentY,
          w: contentWidth,
          h: perLangHeight,
          fontSize: adjustedFontSize,
          fontFace: fontFor(text, langDef.fontFamily),
          color: colorToHex6(langDef.color),
          align: rtl && align === 'left' ? 'right' : align,
          ...(rtl && { rtlMode: true, lang: 'ar-SA' }),
          lineSpacingMultiple: langDef.lineHeight,
          shrinkText: true,
          valign: 'middle',
        });

        currentY += perLangHeight + gapInch;
      }
    }

    // Footer
    if (slide.footerJson) {
      this.addFooter(pptxSlide, slide, enabledLanguages, variables, def, marginLeft, contentWidth, slideHeight - marginBottom - footerHeight + 0.05, footerHeight, fontScale, meta);
    }
  }

  private addFooter(
    pptxSlide: PptxGenJS.Slide,
    slide: Slide,
    enabledLanguages: EnabledLanguage[],
    variables: Variable[],
    def: TemplateDefinition,
    x: number,
    w: number,
    y: number,
    h: number,
    fontScale: number,
    meta?: Record<string, unknown>
  ): void {
    if (!slide.footerJson) return;

    const { title: footerTitle, text: footerText } = slide.footerJson;

    const processedFooterTitle = footerTitle
      ? withReadingReference(placeholderService.replaceInTitle(footerTitle, variables, meta), enabledLanguages)
      : null;
    const processedFooterText = footerText
      ? withReadingReference(placeholderService.replaceInBlock(footerText, variables, meta), enabledLanguages)
      : null;

    if (!processedFooterTitle && !processedFooterText) return;

    const footerFontSize = pxToPoints(def.title.fontSize) * fontScale;
    const runs: PptxGenJS.TextProps[] = [];
    let hasContent = false;

    for (const langDef of enabledLanguages) {
      const titlePart = processedFooterTitle?.[langDef.slot as LangSlot];
      const textPart = processedFooterText?.[langDef.slot];

      if (titlePart || textPart) {
        if (hasContent) {
          runs.push({
            text: ' \u2022 ',
            options: {
              fontSize: footerFontSize,
              color: '888888',
            },
          });
        }

        if (titlePart) {
          runs.push({
            text: titlePart + (textPart ? ': ' : ''),
            options: {
              fontSize: footerFontSize,
              fontFace: fontFor(titlePart, langDef.fontFamily),
              color: colorToHex6(def.title.color),
              bold: true,
            },
          });
        }

        if (textPart) {
          runs.push({
            text: textPart,
            options: {
              fontSize: footerFontSize,
              fontFace: fontFor(textPart, langDef.fontFamily),
              color: colorToHex6(langDef.color),
            },
          });
        }

        hasContent = true;
      }
    }

    if (runs.length > 0) {
      pptxSlide.addText(runs, {
        x,
        y,
        w,
        h,
        align: 'left',
        valign: 'bottom',
        shrinkText: true,
      });
    }
  }
}

export const pptxExportService = new PptxExportService();

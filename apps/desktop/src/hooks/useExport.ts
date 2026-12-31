import { useTranslation } from 'react-i18next';
import { useAppStore } from '../store/appStore';
import { save } from '@tauri-apps/plugin-dialog';
import { toast } from '../store/toastStore';
import { Template } from '@kidase/shared/domain/entities/Template';
import { Variable } from '@kidase/shared/domain/entities/Variable';
import { OrderedLanguage, getAllLanguages, getOrderedLanguages, type LangSlot } from '@kidase/shared/domain/entities/Presentation';
import { onlyReadingSlides, withTitles } from '@kidase/shared/domain/titleSlide';
import type { PdfChoice } from '../components/dialogs/ExportPdfDialog';
import { Slide } from '@kidase/shared/domain/entities/Slide';

function buildPerSlideMaps(slides: Slide[], slots?: LangSlot[], showTitles = false) {
  const store = useAppStore.getState();
  const templateMap = new Map<string, Template>();
  const variablesMap = new Map<string, Variable[]>();
  const languagesMap = new Map<string, OrderedLanguage[]>();

  for (const slide of slides) {
    const tmpl = store.getTemplateForSlide(slide);
    if (tmpl) templateMap.set(slide.id, showTitles ? { ...tmpl, definitionJson: withTitles(tmpl.definitionJson) } : tmpl);
    variablesMap.set(slide.id, store.getVariablesForSlide(slide));
    const settings = store.getLanguageSettingsForSlide(slide);
    const map = store.getLanguageMapForSlide(slide);
    const chosen = getAllLanguages(settings, map).filter(l => slots?.includes(l.slot));
    // A slide from a kidase without any of the chosen languages keeps its own, so it is never blank.
    languagesMap.set(slide.id, chosen.length ? chosen : getOrderedLanguages(settings, map));
  }

  return {
    templateMap: templateMap.size > 0 ? templateMap : undefined,
    variablesMap: variablesMap.size > 0 ? variablesMap : undefined,
    languagesMap: languagesMap.size > 0 ? languagesMap : undefined,
  };
}

export function useExport(displaySlides: Slide[]) {
  const { t } = useTranslation('presentation');
  const {
    currentPresentation,
    currentTemplate,
    currentVariables,
    ruleContextMeta,
  } = useAppStore();

  const handleExportPdf = async ({ readingsOnly, slots }: PdfChoice) => {
    if (!currentPresentation || !currentTemplate) return;
    const slides = readingsOnly ? onlyReadingSlides(displaySlides) : displaySlides;

    const filePath = await save({
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
      defaultPath: readingsOnly
        ? `${currentPresentation.name}_${ruleContextMeta?.date}_EC-${ruleContextMeta?.ethDate}_readings.pdf`
        : `${currentPresentation.name}.pdf`,
    });

    if (!filePath) return;

    const progress = toast.progress(t('exportingPdf', { total: slides.length }));
    const { templateMap, variablesMap, languagesMap } = buildPerSlideMaps(slides, slots, readingsOnly);

    try {
      const { pdfExportService } = await import('../services/PdfExportService');
      const blob = await pdfExportService.exportToPdf(
        slides,
        currentTemplate,
        currentVariables,
        getOrderedLanguages(currentPresentation.languageSettings, currentPresentation.languageMap),
        {},
        (current, total) => {
          const pct = Math.round((current / total) * 100);
          progress.update(pct, t('exportingSlide', { current, total }));
        },
        ruleContextMeta,
        templateMap,
        variablesMap,
        languagesMap
      );

      const { writeFile } = await import('@tauri-apps/plugin-fs');
      const arrayBuffer = await blob.arrayBuffer();
      await writeFile(filePath, new Uint8Array(arrayBuffer));
      progress.done(t('pdfExportedSuccess'));
    } catch (error) {
      console.error('Export failed:', error);
      progress.fail(t('failedToExportPdf', { message: error instanceof Error ? error.message : String(error) }));
    }
  };

  const handleExportPptx = async () => {
    if (!currentPresentation || !currentTemplate) return;

    const filePath = await save({
      filters: [{ name: 'PPTX', extensions: ['pptx'] }],
      defaultPath: `${currentPresentation.name}.pptx`,
    });

    if (!filePath) return;

    const progress = toast.progress(t('exportingPptx', { total: displaySlides.length }));
    const { templateMap, variablesMap, languagesMap } = buildPerSlideMaps(displaySlides);

    try {
      const { pptxExportService } = await import('../services/PptxExportService');
      const blob = await pptxExportService.exportToPptx(
        displaySlides,
        currentTemplate,
        currentVariables,
        getOrderedLanguages(currentPresentation.languageSettings, currentPresentation.languageMap),
        (current: number, total: number) => {
          const pct = Math.round((current / total) * 100);
          progress.update(pct, t('exportingSlide', { current, total }));
        },
        ruleContextMeta,
        templateMap,
        variablesMap,
        languagesMap
      );

      const { writeFile } = await import('@tauri-apps/plugin-fs');
      const arrayBuffer = await blob.arrayBuffer();
      await writeFile(filePath, new Uint8Array(arrayBuffer));
      progress.done(t('pptxExportedSuccess'));
    } catch (error) {
      console.error('PPTX export failed:', error);
      progress.fail(t('failedToExportPptx', { message: error instanceof Error ? error.message : String(error) }));
    }
  };

  return { handleExportPdf, handleExportPptx };
}

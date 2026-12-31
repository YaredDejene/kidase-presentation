import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal } from '../common/Modal';
import { Variable } from '@kidase/shared/domain/entities/Variable';
import { Presentation, LanguageMap, LanguageSettings, LangSlot, LANG_SLOTS, LANG_VALUE_FIELD_MAP, getAllLanguages } from '@kidase/shared/domain/entities/Presentation';
import { Template, languageColor } from '@kidase/shared/domain/entities/Template';
import { Slide } from '@kidase/shared/domain/entities/Slide';
import { useVariables } from '../../hooks/useVariables';
import { usePresentation } from '../../hooks/usePresentation';
import { placeholderService, READING_FIELDS } from '@kidase/shared';
import { useRuleStore } from '../../store/ruleStore';
import { useAppStore } from '../../store/appStore';
import { toast } from '../../store/toastStore';
import { DatePicker } from '../common/DatePicker';
import '../../styles/dialogs.css';

type TabId = 'general' | 'languages' | 'placeholders';

interface PresentationSettingsDialogProps {
  isOpen: boolean;
  onClose: () => void;
  presentation: Presentation;
  variables: Variable[];
  slides: Slide[];
  template: Template;
  templates: Template[];
  onPresentationChange: (presentation: Presentation) => void;
  onVariablesChange: (variables: Variable[]) => void;
  onTemplateChange: (templateId: string) => void;
}

interface LanguageConfig {
  slot: LangSlot;
  name: string;
  enabled: boolean;
  order: number;
  color?: string;
}

export const PresentationSettingsDialog: React.FC<PresentationSettingsDialogProps> = ({
  isOpen,
  onClose,
  presentation,
  variables,
  slides,
  template,
  templates,
  onPresentationChange,
  onVariablesChange,
  onTemplateChange,
}) => {
  const { t } = useTranslation('dialogs');
  const { ruleEvaluationDate, setRuleEvaluationDate, isMehella, setIsMehella, ruleFilteredSlideIds } = useAppStore();
  const { saveAll } = useVariables();
  const { updatePresentation } = usePresentation();

  const [activeTab, setActiveTab] = useState<TabId>('general');
  const [isSaving, setIsSaving] = useState(false);

  // Languages tab state
  const [languages, setLanguages] = useState<LanguageConfig[]>([]);
  /** As opened, to save the languages only when they were changed. */
  const [openedLanguages, setOpenedLanguages] = useState<LanguageConfig[]>([]);
  const [originalNames, setOriginalNames] = useState<Record<string, string>>({});

  // Template selector state
  const [selectedTemplateId, setSelectedTemplateId] = useState('');

  // Placeholders tab state
  const [localVariables, setLocalVariables] = useState<Variable[]>([]);
  const [detectedPlaceholders, setDetectedPlaceholders] = useState<string[]>([]);

  // Initialize state when dialog opens
  useEffect(() => {
    if (isOpen) {
      const settings = presentation.languageSettings;

      // Build language configs from languageSettings or fall back to languageMap.
      // Slots the presentation has never used stay hidden until "Add language".
      const used = LANG_SLOTS.filter(slot => settings?.[slot] || presentation.languageMap[slot]);
      // Start from the order the slides show, which may be the preferred default rather than the saved one.
      const shown = getAllLanguages(settings, presentation.languageMap).map(l => l.slot);
      const langConfigs: LanguageConfig[] = used.map((slot, index) => {
        if (settings && settings[slot]) {
          return {
            slot,
            name: settings[slot]!.name,
            enabled: settings[slot]!.enabled,
            order: shown.indexOf(slot) + 1 || settings[slot]!.order,
            color: settings[slot]!.color,
          };
        }
        // Fallback to languageMap for backward compatibility
        return { slot, name: presentation.languageMap[slot]!, enabled: true, order: index + 1 };
      });

      // Store original names for when user re-enables a language
      const names: Record<string, string> = {};
      langConfigs.forEach(lang => {
        names[lang.slot] = lang.name;
      });
      setOriginalNames(names);
      setLanguages(langConfigs);
      setOpenedLanguages(langConfigs);

      // Template
      setSelectedTemplateId(presentation.templateId);

      // Placeholders - detect from slides
      const detected = new Set<string>();
      for (const slide of slides) {
        const found = placeholderService.findPlaceholdersInSlide({
          titleJson: slide.titleJson,
          blocksJson: slide.blocksJson,
        });
        found.forEach(p => detected.add(p));
      }
      setDetectedPlaceholders(Array.from(detected).sort());

      // Load existing variables
      setLocalVariables([...variables]);
    }
  }, [isOpen, presentation, variables, slides, template]);

  // Ensure all detected placeholders have variable entries
  useEffect(() => {
    if (detectedPlaceholders.length > 0) {
      const existingNames = new Set(localVariables.map(v => v.name));
      const newVars: Variable[] = [];

      for (const placeholder of detectedPlaceholders) {
        if (!existingNames.has(placeholder)) {
          newVars.push({
            id: `temp-${placeholder}`,
            presentationId: presentation.id,
            name: placeholder,
            value: '',
          });
        }
      }

      if (newVars.length > 0) {
        setLocalVariables(prev => [...prev, ...newVars]);
      }
    }
  }, [detectedPlaceholders, presentation.id]);

  // Language reorder handlers (using buttons instead of drag/drop for reliability)
  const moveLanguage = (fromIndex: number, direction: 'up' | 'down') => {
    setLanguages(prev => {
      // Sort by order first
      const sorted = [...prev].sort((a, b) => a.order - b.order);
      const toIndex = direction === 'up' ? fromIndex - 1 : fromIndex + 1;

      // Check bounds
      if (toIndex < 0 || toIndex >= sorted.length) return prev;

      // Swap the items in the array
      const newArr = [...sorted];
      [newArr[fromIndex], newArr[toIndex]] = [newArr[toIndex], newArr[fromIndex]];

      // Reassign order numbers based on new positions
      return newArr.map((lang, i) => ({ ...lang, order: i + 1 }));
    });
  };

  // The selected template shows at most this many languages, so no more can be enabled.
  const selectedTemplate = templates.find(tmpl => tmpl.id === selectedTemplateId) ?? template;
  const capacity = selectedTemplate.definitionJson.languages.length;
  const enabledCount = languages.filter(lang => lang.enabled).length;
  const defaultColor = (slot: LangSlot) => languageColor(selectedTemplate.definitionJson, slot);

  const handleLanguageToggle = (slot: string) => {
    setLanguages(prev =>
      prev.map(lang => {
        if (lang.slot === slot) {
          const newEnabled = !lang.enabled;
          if (newEnabled && prev.filter(l => l.enabled).length >= capacity) return lang;
          // When re-enabling, restore the original name
          const name = newEnabled ? (originalNames[slot] || lang.name) : lang.name;
          return { ...lang, enabled: newEnabled, name };
        }
        return lang;
      })
    );
  };

  // Shows the next unused slot as a new, disabled row at the end of the list.
  const handleAddLanguage = () => {
    setLanguages(prev => {
      const slot = LANG_SLOTS.find(s => !prev.some(lang => lang.slot === s));
      if (!slot) return prev;
      const name = `Language ${LANG_SLOTS.indexOf(slot) + 1}`;
      return [...prev, { slot, name, enabled: false, order: Math.max(0, ...prev.map(lang => lang.order)) + 1 }];
    });
  };

  const handleLanguageNameChange = (slot: string, newName: string) => {
    setLanguages(prev =>
      prev.map(lang => (lang.slot === slot ? { ...lang, name: newName } : lang))
    );
    // Also update original names so toggle doesn't reset it
    setOriginalNames(prev => ({ ...prev, [slot]: newName }));
  };

  const handleLanguageColorChange = (slot: string, color: string) => {
    setLanguages(prev => prev.map(lang => (lang.slot === slot ? { ...lang, color } : lang)));
  };

  const handleVariableChange = (name: string, value: string, langSlot?: LangSlot) => {
    setLocalVariables(prev =>
      prev.map(v => {
        if (v.name !== name) return v;
        if (langSlot) {
          return { ...v, [LANG_VALUE_FIELD_MAP[langSlot]]: value };
        }
        return { ...v, value };
      })
    );
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      // Build updated language map (for backward compatibility)
      const languageMap: LanguageMap = {};
      for (const lang of languages) {
        if (lang.enabled && lang.name) {
          languageMap[lang.slot] = lang.name;
        }
      }

      // Build language settings with order, name, and enabled status
      const languageSettings: LanguageSettings = {};
      for (const lang of languages) {
        languageSettings[lang.slot] = {
          name: lang.name,
          enabled: lang.enabled,
          order: lang.order,
          ...(lang.color && { color: lang.color }),
        };
      }

      // Update presentation with both languageMap and languageSettings
      const updatedPresentation = await updatePresentation(presentation.id, {
        ...(JSON.stringify(languages) !== JSON.stringify(openedLanguages) && { languageMap, languageSettings }),
        templateId: selectedTemplateId,
      });
      if (updatedPresentation) {
        onPresentationChange(updatedPresentation);
      }

      // Update/create variables
      const savedVariables = await saveAll(presentation.id, localVariables);
      onVariablesChange(savedVariables);

      // Handle template change
      if (selectedTemplateId !== presentation.templateId) {
        onTemplateChange(selectedTemplateId);
      }

      onClose();
    } catch (error) {
      console.error('Failed to save settings:', error);
      toast.error(t('failedToSaveSettings'));
    }
    setIsSaving(false);
  };

  const tabs: { id: TabId; label: string }[] = [
    { id: 'general', label: t('general') },
    { id: 'languages', label: t('languages') },
    { id: 'placeholders', label: t('placeholders') },
  ];

  const sortedLanguages = [...languages].sort((a, b) => a.order - b.order);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('presentationSettings')}>
      <div className="dialog-tabs">
        {tabs.map(tab => (
          <button
            key={tab.id}
            className={`dialog-tab ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="dialog-content">
        {activeTab === 'general' && (
          <GeneralTab
            ruleEvaluationDate={ruleEvaluationDate}
            onDateChange={setRuleEvaluationDate}
            selectedTemplateId={selectedTemplateId}
            onTemplateIdChange={setSelectedTemplateId}
            templates={templates}
            isMehella={isMehella}
            onMehellaToggle={() => setIsMehella(!isMehella)}
            totalSlides={slides.length}
            activeSlides={slides.filter(s => !s.isDisabled && (ruleFilteredSlideIds === null || ruleFilteredSlideIds.includes(s.id))).length}
            placeholderCount={detectedPlaceholders.length}
          />
        )}

        {activeTab === 'languages' && (
          <LanguagesTab
            sortedLanguages={sortedLanguages}
            capacity={capacity}
            enabledCount={enabledCount}
            defaultColor={defaultColor}
            onMoveLanguage={moveLanguage}
            onToggle={handleLanguageToggle}
            onAdd={languages.length < LANG_SLOTS.length ? handleAddLanguage : undefined}
            onNameChange={handleLanguageNameChange}
            onColorChange={handleLanguageColorChange}
          />
        )}

        {activeTab === 'placeholders' && (
          <PlaceholdersTab
            localVariables={localVariables}
            languageMap={presentation.languageMap}
            onVariableChange={handleVariableChange}
          />
        )}

        {/* Actions */}
        <div className="dialog-actions">
          <button onClick={onClose} className="btn-cancel">
            {t('common:cancel')}
          </button>
          <button onClick={handleSave} className="btn-save" disabled={isSaving}>
            {isSaving ? t('common:saving') : t('saveChanges')}
          </button>
        </div>
      </div>
    </Modal>
  );
};

/* ── Tab Sub-Components ───────────────────────────────────────────── */

interface GeneralTabProps {
  ruleEvaluationDate: string | null;
  onDateChange: (date: string | null) => void;
  selectedTemplateId: string;
  onTemplateIdChange: (id: string) => void;
  templates: Template[];
  isMehella: boolean;
  onMehellaToggle: () => void;
  totalSlides: number;
  activeSlides: number;
  placeholderCount: number;
}

function GeneralTab({
  ruleEvaluationDate, onDateChange, selectedTemplateId, onTemplateIdChange,
  templates, isMehella, onMehellaToggle, totalSlides, activeSlides, placeholderCount,
}: GeneralTabProps) {
  const { t } = useTranslation('dialogs');
  return (
    <div className="tab-content">
      <div className="form-group">
        <label className="form-label">{t('presentationDate')}</label>
        <DatePicker value={ruleEvaluationDate} onChange={onDateChange} />
        <p className="form-hint">{t('dateHint')}</p>
      </div>

      <div className="form-group">
        <label className="form-label">{t('template')}</label>
        <select
          value={selectedTemplateId}
          onChange={e => onTemplateIdChange(e.target.value)}
          className="form-select"
        >
          {templates.map(tmpl => (
            <option key={tmpl.id} value={tmpl.id}>{tmpl.name}</option>
          ))}
        </select>
      </div>

      <div className="form-group">
        <div className="setting-row">
          <div className="setting-label">
            <span>{t('mehella')}</span>
            <span className="setting-hint">{t('mehellaHint')}</span>
          </div>
          <button
            className={`toggle-switch ${isMehella ? 'active' : ''}`}
            onClick={onMehellaToggle}
          >
            <span className="toggle-knob" />
          </button>
        </div>
      </div>

      <ReadingChoices />

      <div className="form-group">
        <label className="form-label">{t('statistics')}</label>
        <div className="stats-grid">
          <div className="stat-item">
            <span className="stat-value">{totalSlides}</span>
            <span className="stat-label">{t('totalSlides')}</span>
          </div>
          <div className="stat-item">
            <span className="stat-value">{activeSlides}</span>
            <span className="stat-label">{t('activeSlides')}</span>
          </div>
          <div className="stat-item">
            <span className="stat-value">{placeholderCount}</span>
            <span className="stat-label">{t('placeholders')}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A dropdown per reading whose gitsawe lists more than one reference; changing one re-renders everything. */
function ReadingChoices() {
  const { t, i18n } = useTranslation('dialogs');
  const options = useRuleStore(s => s.ruleContextMeta?.readingOptions as Record<string, string[]> | undefined);
  const choice = useRuleStore(s => s.readingChoice);
  const setChoice = useRuleStore(s => s.setReadingChoice);
  const rows = READING_FIELDS.filter(r => options?.[r.key]);
  if (!options || rows.length === 0) return null;
  return (
    <div className="form-group">
      <label className="form-label">{t('readings')}</label>
      <p className="form-hint">{t('readingsHint')}</p>
      {rows.map(r => (
        <div key={r.key} style={{ marginTop: 10 }}>
          <span className="setting-hint" style={{ display: 'block', marginBottom: 4 }}>{i18n.language === 'am' ? r.labelAmh : r.label}</span>
          <select value={choice[r.key] ?? 0} onChange={e => setChoice(r.key, Number(e.target.value))} className="form-select">
            {options[r.key].map((ref, i) => <option key={i} value={i}>{ref}</option>)}
          </select>
        </div>
      ))}
    </div>
  );
}

interface LanguagesTabProps {
  sortedLanguages: LanguageConfig[];
  capacity: number;
  enabledCount: number;
  defaultColor: (slot: LangSlot) => string;
  onMoveLanguage: (fromIndex: number, direction: 'up' | 'down') => void;
  onToggle: (slot: string) => void;
  /** Unset once every slot is listed. */
  onAdd?: () => void;
  onNameChange: (slot: string, name: string) => void;
  onColorChange: (slot: string, color: string) => void;
}

function LanguagesTab({
  sortedLanguages, capacity, enabledCount, defaultColor, onMoveLanguage, onToggle, onAdd, onNameChange, onColorChange,
}: LanguagesTabProps) {
  const { t } = useTranslation('dialogs');
  const atLimit = enabledCount >= capacity;
  return (
    <div className="tab-content">
      <p className="tab-hint">{t('languageReorderHint')}</p>
      <p className="tab-hint">{t('templateLanguageLimit', { count: capacity })}</p>
      {enabledCount > capacity && (
        <p className="tab-note">{t('templateLanguageOverLimit', { count: capacity })}</p>
      )}

      <div className="languages-list">
        {sortedLanguages.map((lang, index) => (
          <div key={lang.slot} className={`language-row ${!lang.enabled ? 'disabled' : ''}`}>
            <div className="language-reorder-btns">
              <button
                className="reorder-btn"
                onClick={() => onMoveLanguage(index, 'up')}
                disabled={index === 0}
                title={t('moveUp')}
              >
                ▲
              </button>
              <button
                className="reorder-btn"
                onClick={() => onMoveLanguage(index, 'down')}
                disabled={index === sortedLanguages.length - 1}
                title={t('moveDown')}
              >
                ▼
              </button>
            </div>
            <span className="language-order-num">{index + 1}</span>
            <input
              type="text"
              className="language-name-input"
              value={lang.name}
              onChange={e => onNameChange(lang.slot, e.target.value)}
              placeholder={t('languageNamePlaceholder')}
            />
            <input
              type="color"
              className="template-color-input"
              value={lang.color ?? defaultColor(lang.slot)}
              onChange={e => onColorChange(lang.slot, e.target.value)}
              title={t('color')}
            />
            <button
              className={`toggle-switch ${lang.enabled ? 'active' : ''}`}
              onClick={() => onToggle(lang.slot)}
              disabled={!lang.enabled && atLimit}
              title={lang.enabled ? t('disable') : atLimit ? t('templateLanguageLimit', { count: capacity }) : t('enable')}
            >
              <span className="toggle-knob" />
            </button>
          </div>
        ))}
      </div>
      {onAdd && (
        <button type="button" className="btn-cancel" onClick={onAdd}>{t('addLanguage')}</button>
      )}

      <p className="tab-note">{t('disabledLanguagesNote')}</p>
    </div>
  );
}

interface PlaceholdersTabProps {
  localVariables: Variable[];
  languageMap: LanguageMap;
  onVariableChange: (name: string, value: string, langSlot?: LangSlot) => void;
}

function PlaceholdersTab({ localVariables, languageMap, onVariableChange }: PlaceholdersTabProps) {
  const { t } = useTranslation('dialogs');
  return (
    <div className="tab-content">
      <p className="tab-hint">{t('placeholderDetectionHint')}</p>

      {localVariables.length > 0 ? (
        <div className="placeholders-list">
          {localVariables.map(variable => {
            const isAtVar = variable.name.startsWith('@');
            return (
              <div key={variable.name} className={`placeholder-row${isAtVar ? ' placeholder-row--multilang' : ''}`}>
                <div className="placeholder-name">
                  {variable.name.replace(/[{}@]/g, '')}
                </div>
                {isAtVar ? (
                  <div className="placeholder-lang-inputs">
                    {LANG_SLOTS.map(slot => {
                      const langName = languageMap[slot];
                      if (!langName) return null;
                      const fieldKey = LANG_VALUE_FIELD_MAP[slot];
                      return (
                        <div key={slot} className="placeholder-lang-row">
                          <span className="placeholder-lang-label">{langName}</span>
                          <input
                            type="text"
                            value={(variable[fieldKey] as string) || ''}
                            onChange={e => onVariableChange(variable.name, e.target.value, slot)}
                            className="placeholder-input"
                            placeholder={t('valueForLang', { lang: langName })}
                          />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <input
                    type="text"
                    value={variable.value}
                    onChange={e => onVariableChange(variable.name, e.target.value)}
                    className="placeholder-input"
                    placeholder={t('enterValue')}
                  />
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="tab-empty">
          <p>{t('noPlaceholders')}</p>
          <p className="tab-hint">{t('placeholderUsageHint')}</p>
        </div>
      )}
    </div>
  );
}

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal } from '../common/Modal';
import type { LangSlot, PresentationLanguage } from '@kidase/shared/domain/entities/Presentation';

export interface PdfChoice { readingsOnly: boolean; slots: LangSlot[] }

interface Props {
  onClose: () => void;
  onExport: (choice: PdfChoice) => void;
  /** Slide counts, title slide included. */
  total: number;
  readings: number;
  languages: PresentationLanguage[];
  /** Most languages the template shows at once. */
  capacity: number;
}

export const ExportPdfDialog: React.FC<Props> = ({ onClose, onExport, total, readings, languages, capacity }) => {
  const { t } = useTranslation('presentation');
  const [readingsOnly, setReadingsOnly] = useState(false);
  const [slots, setSlots] = useState(() => languages.filter(l => l.enabled).slice(0, capacity).map(l => l.slot));
  const toggle = (slot: LangSlot) => setSlots(prev => prev.includes(slot) ? prev.filter(s => s !== slot) : [...prev, slot]);
  const row: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0' };

  return (
    <Modal isOpen onClose={onClose} title={t('exportPdf')}>
      <div className="dialog-content">
        <div className="dialog-section">
          <label style={row}>
            <input type="radio" name="pdf-scope" checked={!readingsOnly} onChange={() => setReadingsOnly(false)} />
            {t('allSlides')} ({total})
          </label>
          <label style={{ ...row, opacity: readings ? 1 : 0.4 }}>
            <input type="radio" name="pdf-scope" checked={readingsOnly} disabled={!readings} onChange={() => setReadingsOnly(true)} />
            {t('readingsOnly')} ({readings})
          </label>
        </div>
        {/* The list takes the height that is left, so the button stays in view in a small window. */}
        <div className="dialog-section" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <h4>{t('exportLanguages', { max: capacity })}</h4>
          <div style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
            {languages.map(l => {
              const on = slots.includes(l.slot);
              const blocked = !on && slots.length >= capacity;
              return (
                <label key={l.slot} style={{ ...row, opacity: blocked ? 0.4 : 1 }}>
                  <input type="checkbox" checked={on} disabled={blocked} onChange={() => toggle(l.slot)} />
                  {l.name}
                </label>
              );
            })}
          </div>
        </div>
        <button className="pres-page-btn pres-page-btn-export" style={{ flexShrink: 0 }} disabled={!slots.length} onClick={() => onExport({ readingsOnly, slots })}>
          {t('exportPdf')}
        </button>
      </div>
    </Modal>
  );
};

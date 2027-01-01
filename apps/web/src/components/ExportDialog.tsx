import React, { useMemo, useState } from 'react';
import { toEC } from 'kenat';
import { isStandaloneService, onlyReadings, type LangSlot, type OrderedLanguage } from '@kidase/shared';
import type { RenderPayload } from '../api/client';
import { iconBtn, select } from '../theme';
import { Close, Download, Check } from '../icons';
import type { Strings, UiLang } from '../i18n';
import { LanguagePicker } from './LanguagePicker';

type Status = 'idle' | 'running' | 'done';

interface Props {
  t: Strings;
  onClose: () => void;
  payload: RenderPayload;
  uiLang: UiLang;
  isDark: boolean;
  /** The languages on screen, which the choice here starts with and does not change. */
  activeSlots: LangSlot[];
  capacity: number;
  /** Chosen slots as languages, in display order. */
  languagesFor: (slots: LangSlot[]) => OrderedLanguage[];
  /** The slides with text for these languages. */
  loadSlides: (slots: LangSlot[]) => Promise<RenderPayload>;
}

export const ExportDialog: React.FC<Props> = ({ t, onClose, payload, uiLang, isDark, activeSlots, capacity, languagesFor, loadSlides }) => {
  const [scope, setScope] = useState<'all' | 'readings'>('all');
  const [slots, setSlots] = useState(activeSlots);
  const readings = useMemo(() => onlyReadings(payload), [payload]);
  const hasReadings = readings.slides.some(s => !s.titleInfo);
  const toggle = (slot: LangSlot) => setSlots(prev =>
    prev.includes(slot) ? prev.filter(s => s !== slot) : prev.length < capacity ? [...prev, slot] : prev);
  const [status, setStatus] = useState<Status>('idle');
  const [pct, setPct] = useState(0);
  const [fileName, setFileName] = useState('');

  const greg = payload.context.gregorian;
  const [y, m, d] = greg.split('-').map(Number);
  const ec = toEC(y, m, d);
  const pad = (n: number) => String(n).padStart(2, '0');
  const isKidan = isStandaloneService(payload.presentation.type);
  const base = `${isKidan ? 'kidan' : 'kidase'}_${greg}_EC-${ec.year}-${pad(ec.month)}-${pad(ec.day)}`;

  const run = async () => {
    const name = `${base}${scope === 'readings' ? '_readings' : ''}.pdf`;
    setFileName(name);
    setStatus('running');
    setPct(0);
    const onProgress = (c: number, t: number) => setPct(Math.round((c / t) * 100));
    try {
      // The PDF library is a large part of the bundle; load it only when exporting.
      const { exportPdf } = await import('../export/exporters');
      const full = await loadSlides(slots);
      await exportPdf(scope === 'readings' ? onlyReadings(full) : full, languagesFor(slots), name, onProgress);
      setStatus('done');
    } catch (e) {
      setStatus('idle');
      // eslint-disable-next-line no-alert
      alert(`${t.exportFailed}: ${(e as Error).message}`);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 90, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div onClick={status === 'running' ? undefined : onClose} style={{ position: 'absolute', inset: 0, background: 'rgb(0 0 0 / 0.5)' }} />
      <div style={{ position: 'relative', width: '100%', maxWidth: 440, maxHeight: '100%', display: 'flex', flexDirection: 'column', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, boxShadow: '0 30px 80px rgb(0 0 0 / 0.5)', animation: 'fadeup .2s ease', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, padding: '18px 22px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Download size={18} color="var(--accent)" />
            <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0, color: 'var(--text)' }}>{t.exportTip}</h2>
          </div>
          <button className="ic" onClick={onClose} style={iconBtn}><Close /></button>
        </div>

        {status === 'idle' && (
          <>
            <div style={{ minHeight: 0, overflowY: 'auto', padding: '18px 22px' }}><div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {([['all', t.allSlides, payload.slides.length], ['readings', t.readingsOnly, readings.slides.length]] as const).filter(([key]) => key === 'all' || !isKidan).map(([key, label, count]) => {
                const on = scope === key;
                const off = key === 'readings' && !hasReadings;
                return (
                  <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '13px 14px', borderRadius: 10, border: `1px solid ${on ? 'var(--accent)' : 'var(--border)'}`, background: on ? 'var(--elevated)' : 'transparent', cursor: off ? 'not-allowed' : 'pointer', opacity: off ? 0.4 : 1 }}>
                    <input type="radio" name="pdf-scope" checked={on} disabled={off} onChange={() => setScope(key)} style={{ width: 16, height: 16, margin: 0, accentColor: 'var(--accent)' }} />
                    <span style={{ flex: 1, fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>{label}</span>
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>{t.pdfSub(count)}</span>
                  </label>
                );
              })}
              <h3 style={{ fontSize: 14, fontWeight: 600, margin: '10px 0 0', color: 'var(--text)' }}>{t.slideLangs}</h3>
              <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: 0 }}>{t.langSub(capacity)}</p>
              <LanguagePicker uiLang={uiLang} languages={payload.languages} activeSlots={slots} toggle={toggle} capacity={capacity} selectStyle={select(isDark)} />
            </div></div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexShrink: 0, gap: 10, padding: '14px 22px', borderTop: '1px solid var(--border)' }}>
              <button className="outline-btn" onClick={onClose} style={btnOutline}>{t.cancel}</button>
              <button className="accent-btn" onClick={run} disabled={!slots.length} style={{ ...btnAccent, opacity: slots.length ? 1 : 0.5 }}><Download size={16} /> {t.download}</button>
            </div>
          </>
        )}

        {status === 'running' && (
          <div style={{ padding: '26px 22px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 10 }}>
              <span style={{ color: 'var(--text)' }}>{fileName}</span>
              <span style={{ color: 'var(--accent)' }}>{pct}%</span>
            </div>
            <div style={{ height: 8, borderRadius: 4, background: 'var(--elevated)', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${pct}%`, background: 'var(--accent)', borderRadius: 4, transition: 'width .16s ease' }} />
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 10 }}>{t.rendering}</div>
          </div>
        )}

        {status === 'done' && (
          <div style={{ padding: '24px 22px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 10, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)', marginBottom: 16 }}>
              <Check size={22} color="#10b981" />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text)' }}>{t.exportReady}</div>
                <div style={{ fontSize: 12, color: 'var(--text2)' }}>{fileName}</div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10 }}>
              <button className="outline-btn" onClick={() => setStatus('idle')} style={btnOutline}>{t.exportAgain}</button>
              <button className="accent-btn" onClick={onClose} style={btnAccent}>{t.done}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const btnOutline: React.CSSProperties = { height: 40, padding: '0 18px', borderRadius: 9, border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text)', fontSize: 13.5, fontWeight: 500, cursor: 'pointer' };
const btnAccent: React.CSSProperties = { height: 40, padding: '0 22px', borderRadius: 9, background: 'var(--accent)', color: 'var(--on-accent)', border: 'none', fontSize: 13.5, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8 };

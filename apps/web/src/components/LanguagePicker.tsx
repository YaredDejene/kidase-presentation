import React from 'react';
import { DEFAULT_LANG_COLORS, type LangSlot, type OrderedLanguage } from '@kidase/shared';
import { langName, type UiLang } from '../i18n';

interface Props {
  uiLang: UiLang;
  languages: OrderedLanguage[];
  activeSlots: LangSlot[];
  toggle: (slot: LangSlot) => void;
  /** Most languages the template shows at once. */
  capacity: number;
  selectStyle: React.CSSProperties;
}

/** A dropdown of checkboxes, so it stays short however many languages there are. */
export const LanguagePicker: React.FC<Props> = ({ uiLang, languages, activeSlots, toggle, capacity, selectStyle }) => (
  <details className="lang-pick">
    <summary style={{ ...selectStyle, display: 'block', lineHeight: '38px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
      {languages.filter(l => activeSlots.includes(l.slot)).map(l => langName(uiLang, l.name)).join(', ') || '—'}
    </summary>
    <div style={{ maxHeight: 280, overflowY: 'auto', marginTop: 6, padding: '4px 12px', border: '1px solid var(--border)', borderRadius: 8 }}>
      {languages.map(l => {
        const on = activeSlots.includes(l.slot);
        const blocked = !on && activeSlots.length >= capacity;
        return (
          <label key={l.slot} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '7px 0', cursor: blocked ? 'not-allowed' : 'pointer', opacity: blocked ? 0.4 : 1 }}>
            <input type="checkbox" checked={on} disabled={blocked} onChange={() => toggle(l.slot)} style={{ width: 16, height: 16, margin: 0, accentColor: 'var(--accent)' }} />
            <span style={{ width: 14, height: 14, borderRadius: '50%', background: l.color ?? DEFAULT_LANG_COLORS[l.slot], boxShadow: 'inset 0 0 0 1px rgba(0,0,0,0.25)', flexShrink: 0 }} />
            <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--text)' }}>{langName(uiLang, l.name)}</span>
          </label>
        );
      })}
    </div>
  </details>
);

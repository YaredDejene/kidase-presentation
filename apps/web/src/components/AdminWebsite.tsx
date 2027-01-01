import React, { useEffect, useMemo, useState } from 'react';
import { templateLanguages, type LangSlot } from '@kidase/shared';
import { contrast, sectionCard, select, switchKnob, switchTrack } from '../theme';
import * as I from '../icons';
import { fetchSiteSettings, saveSiteSettings, type ServiceSample, type ServiceSettings, type SiteSettings, type SiteSettingsPage } from '../admin/adminApi';
import { LanguagePicker } from './LanguagePicker';
import { Stage } from './Stage';
import { WebSlideRenderer } from './WebSlideRenderer';

interface Props { token: string; onSignOut: () => void; onSaved: () => void; onUnsaved: (unsaved: boolean) => void; isDark: boolean }

const PRESETS = [['Black', '#000000'], ['Navy', '#0B1D3A'], ['Maroon', '#2E0A12'], ['Dark green', '#0A2A1C']] as const;
/** Below this, text is hard to read, and a projector washes it out further. */
const READABLE = 4.5;
const fullHex = (c: string) => (/^#[0-9a-f]{3}$/i.test(c) ? '#' + [...c.slice(1)].map(x => x + x).join('') : c);
const isHex = (c: string) => /^#[0-9a-f]{6}$/i.test(c);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** The entries of `now` that differ from `before`, or undefined when none do. */
function changes<T extends object>(before: T, now: T): Partial<T> | undefined {
  const diff = Object.entries(now).filter(([k, v]) => !same(v, before[k as keyof T]));
  return diff.length ? Object.fromEntries(diff) as Partial<T> : undefined;
}

export const AdminWebsite: React.FC<Props> = ({ token, onSignOut, onSaved, onUnsaved, isDark }) => {
  const [page, setPage] = useState<SiteSettingsPage | null>(null);
  const [draft, setDraft] = useState<SiteSettings | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const fail = (e: unknown) => { const m = (e as Error).message; setError(m); if (/sign in/i.test(m)) onSignOut(); };
  const load = () => { setError(''); fetchSiteSettings(token).then(p => { setPage(p); setDraft(p.settings); }).catch(fail); };
  // A new token (signed in again in another tab) must not replace what is being edited.
  useEffect(() => { if (!page) load(); }, [token]);

  const change = (part: Partial<SiteSettings>) => { setSaved(false); setDraft(d => d && { ...d, ...part }); };
  const save = async () => {
    if (!draft || !page) return;
    setBusy(true); setError('');
    try {
      const settings = await saveSiteSettings(token, {
        ...changes(page.settings, draft), kidase: changes(page.settings.kidase, draft.kidase), kidan: changes(page.settings.kidan, draft.kidan),
      });
      setPage({ ...page, settings }); setDraft(settings); setSaved(true);
      onSaved();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const changed = !!page && !same(draft, page.settings);
  useEffect(() => {
    onUnsaved(changed);
    if (!changed) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => { window.removeEventListener('beforeunload', ask); onUnsaved(false); };
  }, [changed, onUnsaved]);

  return (
    <>
      <h1 style={{ fontSize: 24, fontWeight: 600, margin: '0 0 5px', color: 'var(--text)' }}>Website</h1>
      <p style={{ fontSize: 13.5, color: 'var(--muted)', margin: '0 0 22px', maxWidth: 560 }}>How slides look on the website, in full screen and in its PDFs. The desktop app is not affected, and publishing from it keeps these settings.</p>
      {error && <div role="alert" style={{ marginBottom: 16, padding: '12px 16px', borderRadius: 10, background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', color: 'var(--text)', fontSize: 13 }}>{error}</div>}
      {!draft || !page ? (error ? <button className="outline-btn" onClick={load} style={btn}>Retry</button> : <p style={{ fontSize: 13.5, color: 'var(--muted)' }}>Loading…</p>) : (
        // Locked while saving, since the answer replaces the form.
        <fieldset disabled={busy} style={{ border: 'none', margin: 0, padding: 0, minWidth: 0 }}>
          <ServiceCard title="Kidase · ቅዳሴ" sample={page.samples.kidase} value={draft.kidase} onChange={kidase => change({ kidase })} isDark={isDark} />
          <ServiceCard title="Kidan · ኪዳን" sample={page.samples.kidan} value={draft.kidan} onChange={kidan => change({ kidan })} isDark={isDark}>
            <button role="switch" aria-checked={draft.showKidan} onClick={() => change({ showKidan: !draft.showKidan })} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', marginTop: 20, padding: 0, border: 'none', background: 'transparent', textAlign: 'left', cursor: 'pointer' }}>
              <span style={switchTrack(draft.showKidan)}><span style={switchKnob(draft.showKidan)} /></span>
              <span><span style={{ ...label, margin: 0 }}>Show on the website</span><span style={hint}>When off, the Kidan and its switch in the top bar are hidden.</span></span>
            </button>
          </ServiceCard>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, position: 'sticky', bottom: 0, padding: '14px 0', background: 'var(--bg)' }}>
            <button onClick={save} disabled={!changed || busy} style={{ height: 42, padding: '0 26px', borderRadius: 9, border: 'none', background: 'var(--accent)', color: 'var(--on-accent)', fontSize: 14, fontWeight: 600, cursor: changed && !busy ? 'pointer' : 'default', opacity: changed && !busy ? 1 : 0.45 }}>{busy ? 'Saving…' : 'Save'}</button>
            <span role="status" style={{ fontSize: 13, color: 'var(--text2)', display: 'flex', alignItems: 'center', gap: 7 }}>
              {changed ? 'Not saved yet' : saved ? <><I.Check size={16} color="#10b981" /> Saved. Visitors see it when they next open or refresh the page.</> : ''}
            </span>
          </div>
        </fieldset>
      )}
    </>
  );
};

const ServiceCard: React.FC<React.PropsWithChildren<{ title: string; sample: ServiceSample | null; value: ServiceSettings; onChange: (v: ServiceSettings) => void; isDark: boolean }>> = ({ title, sample, value, onChange, isDark, children }) => {
  const own = fullHex(sample?.template?.background.color ?? '#000000');
  const color = value.background ?? own;
  const available = sample?.languages ?? [];
  const chosen = value.languages.filter(s => available.some(l => l.slot === s));
  const slots = chosen.length ? chosen : available.filter(l => l.enabled).slice(0, sample?.capacity).map(l => l.slot);
  const languages = available.filter(l => slots.includes(l.slot));

  const definition = useMemo(() => sample?.template && { ...sample.template, background: { ...sample.template.background, color } }, [sample, color]);
  const weak = definition
    ? [['Titles', definition.title.color], ...templateLanguages(definition, languages).map((l, i) => [languages[i]?.name ?? l.slot, l.color])]
      .filter(([, c]) => isHex(fullHex(c)) && contrast(fullHex(c), color) < READABLE).map(([name]) => name)
    : [];
  // At least one language stays, since an empty list means the presentation's own selection.
  const toggle = (slot: LangSlot) => {
    const next = slots.includes(slot) ? slots.filter(s => s !== slot) : [...slots, slot];
    if (next.length) onChange({ ...value, languages: next });
  };

  return (
    <section style={{ ...sectionCard, padding: 24, marginBottom: 20 }}>
      <h2 style={{ fontSize: 16, fontWeight: 600, margin: '0 0 16px', color: 'var(--text)' }}>{title}</h2>
      {!sample || !definition ? <p style={{ ...hint, margin: 0 }}>Nothing is published yet.</p> : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24 }}>
          <div style={{ flex: '1 1 300px', minWidth: 0 }}>
            <div style={{ borderRadius: 10, overflow: 'hidden', border: '1px solid var(--border2)' }}>
              <Stage><WebSlideRenderer definition={definition} languages={languages} block={sample.block ?? {}} title={null} footer={null} /></Stage>
            </div>
            {weak.length > 0 && <p role="status" style={{ fontSize: 13, color: 'var(--text)', margin: '10px 0 0', padding: '10px 12px', borderRadius: 8, border: '1px solid var(--warning)' }}>Hard to read on this colour: {weak.join(', ')}. Try a darker one.</p>}
          </div>
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <span style={label}>Slide background</span>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <input type="color" aria-label={`${title}: slide background`} value={color} onChange={e => onChange({ ...value, background: e.target.value.toUpperCase() })} style={{ width: 52, height: 36, padding: 2, borderRadius: 8, border: '1px solid var(--border2)', background: 'transparent', cursor: 'pointer' }} />
              {PRESETS.map(([name, c]) => (
                <button key={c} title={name} aria-label={name} aria-pressed={color.toUpperCase() === c} onClick={() => onChange({ ...value, background: c })} style={{ width: 36, height: 36, borderRadius: 8, border: '1px solid var(--border2)', outline: color.toUpperCase() === c ? '2px solid var(--accent)' : 'none', outlineOffset: 2, background: c, cursor: 'pointer' }} />
              ))}
            </div>
            <div style={{ ...hint, margin: '8px 0 20px' }}>{value.background
              ? <button onClick={() => onChange({ ...value, background: null })} style={linkBtn}>Use the template colour ({own})</button>
              : `From the template (${own})`}</div>
            <span style={label}>Starting languages</span>
            <LanguagePicker uiLang="en" languages={available} activeSlots={slots} toggle={toggle} capacity={sample.capacity} selectStyle={select(isDark)} />
            <div style={{ ...hint, marginTop: 8 }}>{value.languages.length
              ? <button onClick={() => onChange({ ...value, languages: [] })} style={linkBtn}>Use the languages set in desktop</button>
              : 'As set in desktop.'} Visitors who pick their own keep them.</div>
          </div>
        </div>
      )}
      {children}
    </section>
  );
};

const label: React.CSSProperties = { display: 'block', fontSize: 13.5, fontWeight: 500, color: 'var(--text)', marginBottom: 8 };
const hint: React.CSSProperties = { display: 'block', fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 };
const linkBtn: React.CSSProperties = { border: 'none', background: 'transparent', padding: 0, font: 'inherit', color: 'var(--accent)', textDecoration: 'underline', cursor: 'pointer' };
const btn: React.CSSProperties = { height: 38, padding: '0 18px', borderRadius: 8, border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text)', fontSize: 13.5, cursor: 'pointer' };

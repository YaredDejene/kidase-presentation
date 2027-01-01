import React, { useCallback, useEffect, useRef, useState } from 'react';
import { prayerCountryName } from '@kidase/shared';
import { CHURCH_GONE, listChurches, setChurchDisabled, makeResetLink, removeChurch, type AdminChurch } from '../admin/adminApi';
import { T } from '../i18n';
import { field } from '../theme';

const btn: React.CSSProperties = { height: 32, padding: '0 11px', borderRadius: 7, border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text2)', fontSize: 12.5, fontWeight: 500, cursor: 'pointer' };
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'never');
const duration = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`);
const regions = new Intl.DisplayNames(['en'], { type: 'region' });

const PAGE = 25;
const h1: React.CSSProperties = { fontSize: 24, fontWeight: 600, margin: '0 0 5px', color: 'var(--text)' };
const place = (c: AdminChurch) => `${c.profile.city}, ${regions.of(c.profile.country)}`;
const status = (c: AdminChurch) => c.disabled && <span style={{ color: '#ef4444', fontWeight: 500 }}> (disabled)</span>;

function matches(c: AdminChurch, query: string): boolean {
  const q = query.trim().toLowerCase();
  const p = c.profile;
  const text = [p.churchName, p.churchNameEn, p.priest, p.priestEn, place(c), c.email, c.phone, c.username].join('\n').toLowerCase();
  // Phone numbers are stored with the country code and without spaces, so 070-123 has to find +4670123.
  const digits = q.replace(/\(0\)/g, '').replace(/[^\p{L}\d@]/gu, '').replace(/^0+/, '');
  return text.includes(q) || (/^\d+$/.test(digits) && !!c.phone?.includes(digits));
}

/** Which churches use the app, when and for how long: a list, and a page for each church. */
export const AdminChurches: React.FC<{ token: string; onSignOut: () => void; isDark: boolean }> = ({ token, onSignOut, isDark }) => {
  const [churches, setChurches] = useState<AdminChurch[] | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);

  const run = useCallback(async (action?: () => Promise<unknown>) => {
    setError('');
    try { await action?.(); setChurches(await listChurches(token)); }
    catch (e) {
      const { message } = e as Error;
      setError(message);
      if (/sign in/i.test(message)) onSignOut();
      if (message === CHURCH_GONE) await listChurches(token).then(setChurches, () => { /* the old list stays */ });
    }
  }, [token, onSignOut]);
  useEffect(() => { void run(); }, [run]);

  // A church's page is a step in the browser history, so Back returns to the list.
  useEffect(() => {
    const follow = () => setOpenId(history.state?.church ?? null);
    // Left over from before a reload; the list is what shows now.
    if (history.state?.church) history.replaceState(null, '');
    window.addEventListener('popstate', follow);
    return () => { window.removeEventListener('popstate', follow); if (history.state?.church) history.back(); };
  }, []);
  const show = (id: string) => { setError(''); history.pushState({ church: id }, ''); setOpenId(id); };

  const alert = error && <div role="alert" style={{ marginBottom: 16, padding: '12px 16px', borderRadius: 10, background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', color: 'var(--text)', fontSize: 13 }}>{error}</div>;
  const open = churches?.find(c => c.id === openId);
  const gone = !!openId && !!churches && !open;
  useEffect(() => { if (gone) history.back(); }, [gone]);
  if (open) return <ChurchDetail key={open.id} church={open} token={token} run={run} alert={alert} onBack={() => { setError(''); history.back(); }} />;

  const found = (churches ?? []).filter(c => matches(c, query));
  const pages = Math.max(1, Math.ceil(found.length / PAGE));
  const current = Math.min(page, pages - 1);
  const start = current * PAGE;
  const shown = found.slice(start, start + PAGE);
  return (
    <>
      <h1 style={h1}>Churches</h1>
      <p style={{ fontSize: 13.5, color: 'var(--muted)', margin: '0 0 18px' }}>
        {churches ? `${churches.length} registered, ${churches.filter(c => c.days30 > 0).length} active in the last 30 days.` : 'Loading…'}
      </p>
      {alert}
      <input type="search" value={query} onChange={e => { setQuery(e.target.value); setPage(0); }} aria-label="Search churches" placeholder="Search name, place, head, email or phone" style={{ ...field(isDark), width: '100%', height: 40, marginBottom: 14 }} />
      {churches && (found.length === 0 ? <p style={{ fontSize: 13.5, color: 'var(--text2)' }}>{churches.length ? 'No church matches your search.' : 'No church has signed up yet.'}</p> : (
        <>
          <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
            <table className="church-table">
              <thead><tr><th>Church</th><th className="wide-only">Place</th><th>Last seen</th><th className="wide-only">Days used (last 30)</th></tr></thead>
              <tbody>
                {shown.map(c => (
                  <tr key={c.id} onClick={() => show(c.id)}>
                    {/* The button makes the row reachable by keyboard; its click reaches the row. */}
                    <td><button style={{ border: 'none', background: 'none', padding: 0, font: 'inherit', fontWeight: 600, color: 'var(--text)', textAlign: 'left', cursor: 'pointer' }}>{c.profile.churchName}</button>{status(c)}</td>
                    <td className="wide-only">{place(c)}</td>
                    <td>{day(c.lastSeenAt)}</td>
                    <td className="wide-only">{c.days30}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav aria-label="Pages" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14 }}>
            <span role="status" style={{ flex: 1, fontSize: 13, color: 'var(--muted)' }}>{start + 1} to {start + shown.length} of {found.length}</span>
            {pages > 1 && <>
              <button className="outline-btn" style={{ ...btn, opacity: current === 0 ? 0.4 : 1 }} disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button>
              <button className="outline-btn" style={{ ...btn, opacity: current === pages - 1 ? 0.4 : 1 }} disabled={current === pages - 1} onClick={() => setPage(current + 1)}>Next</button>
            </>}
          </nav>
        </>
      ))}
    </>
  );
};

const ChurchDetail: React.FC<{ church: AdminChurch; token: string; run: (action: () => Promise<unknown>) => Promise<void>; alert: React.ReactNode; onBack: () => void }> = ({ church: c, token, run, alert, onBack }) => {
  const [link, setLink] = useState('');
  const top = useRef<HTMLButtonElement>(null);
  useEffect(() => { top.current?.focus(); top.current?.scrollIntoView({ block: 'center' }); }, []);
  const p = c.profile;
  const both = (name?: string, english?: string) => [name, english].filter(Boolean).join(' · ');
  const groups: [string, [string, string | undefined][]][] = [
    ['Church', [
      ['Place', place(c)], ['Diocese', p.diocese], ['Head of the church / Abbot', both(p.priest, p.priestEn)], ['Archbishop', both(p.archbishop, p.archbishopEn)],
    ]],
    ['Login', [['Email', c.email], ['Phone', c.phone], ['Username', c.username]]],
    ['Slides', [
      ['Country in the prayers', [T.en.countryNames[p.prayerCountry], p.extraCountry && prayerCountryName(p.extraCountry, 'en')].filter(Boolean).join(', ')],
      ['Patriarch', both(p.patriarch, p.patriarchEn) || 'Standard'],
      ['Languages', p.languages.length ? `${p.languages.length} chosen` : 'Standard'],
    ]],
    ['Use', [
      ['Joined', day(c.createdAt)], ['Last seen', day(c.lastSeenAt)],
      ['Last 30 days', `${c.days30} ${c.days30 === 1 ? 'day' : 'days'}, ${duration(c.minutes30)} (only while signed in and online)`],
    ]],
  ];
  return (
    <>
      <button ref={top} className="outline-btn" style={{ ...btn, marginBottom: 18 }} onClick={onBack}>← All churches</button>
      <h1 style={h1}>{p.churchName}{status(c)}</h1>
      <p style={{ fontSize: 13.5, color: 'var(--muted)', margin: '0 0 18px' }}>{p.churchNameEn}</p>
      {alert}
      {groups.map(([title, rows]) => (
        <section key={title} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '14px 18px', marginBottom: 12 }}>
          <h2 style={{ fontSize: 14, fontWeight: 600, margin: '0 0 8px', color: 'var(--text)' }}>{title}</h2>
          <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'minmax(110px, 180px) 1fr', gap: '6px 14px', fontSize: 13.5 }}>
            {rows.map(([label, value]) => (
              <React.Fragment key={label}>
                <dt style={{ color: 'var(--muted)' }}>{label}</dt>
                <dd style={{ margin: 0, color: 'var(--text)', overflowWrap: 'anywhere' }}>{value || 'Not given'}</dd>
              </React.Fragment>
            ))}
          </dl>
        </section>
      ))}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 18 }}>
        <button className="outline-btn" style={btn} disabled={c.disabled} onClick={() => run(async () => setLink(await makeResetLink(token, c.id)))}>Make password reset link</button>
        <button className="outline-btn" style={btn} onClick={() => run(() => setChurchDisabled(token, c.id, !c.disabled))}>{c.disabled ? 'Enable' : 'Disable'}</button>
        <button className="outline-btn" style={{ ...btn, color: '#ef4444' }} onClick={() => { if (window.confirm(`Delete ${p.churchName} and its usage? This cannot be undone.`)) void run(() => removeChurch(token, c.id)); }}>Delete</button>
      </div>
      {link && (
        <label style={{ display: 'block', marginTop: 12, fontSize: 13, color: 'var(--text2)' }}>
          Send this link to the church. It works once, for 24 hours.
          <input readOnly value={link} onFocus={e => e.target.select()} style={{ width: '100%', height: 36, marginTop: 5, padding: '0 10px', borderRadius: 7, border: '1px solid var(--border2)', background: 'var(--bg)', color: 'var(--text)', fontSize: 12.5, boxSizing: 'border-box' }} />
        </label>
      )}
    </>
  );
};

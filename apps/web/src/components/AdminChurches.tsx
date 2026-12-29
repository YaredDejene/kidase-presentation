import React, { useCallback, useEffect, useState } from 'react';
import { listChurches, setChurchDisabled, makeResetLink, removeChurch, type AdminChurch } from '../admin/adminApi';

const btn: React.CSSProperties = { height: 32, padding: '0 11px', borderRadius: 7, border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text2)', fontSize: 12.5, fontWeight: 500, cursor: 'pointer' };
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'never');
const duration = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`);
const regions = new Intl.DisplayNames(['en'], { type: 'region' });

/** Which churches use the app, when and for how long. */
export const AdminChurches: React.FC<{ token: string; onSignOut: () => void }> = ({ token, onSignOut }) => {
  const [churches, setChurches] = useState<AdminChurch[] | null>(null);
  const [error, setError] = useState('');
  const [link, setLink] = useState<{ id: string; url: string } | null>(null);

  const run = useCallback(async (action?: () => Promise<unknown>) => {
    setError('');
    try { await action?.(); setChurches(await listChurches(token)); }
    catch (e) { setError((e as Error).message); if (/sign in/i.test((e as Error).message)) onSignOut(); }
  }, [token, onSignOut]);
  useEffect(() => { void run(); }, [run]);

  return (
    <>
      <h1 style={{ fontSize: 24, fontWeight: 600, margin: '0 0 5px', color: 'var(--text)' }}>Churches</h1>
      <p style={{ fontSize: 13.5, color: 'var(--muted)', margin: '0 0 22px' }}>
        {churches ? `${churches.length} registered, ${churches.filter(c => c.days30 > 0).length} active in the last 30 days.` : 'Loading…'} Time counts only while signed in and online.
      </p>
      {error && <div role="alert" style={{ marginBottom: 16, padding: '12px 16px', borderRadius: 10, background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', color: 'var(--text)', fontSize: 13 }}>{error}</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {churches?.map(c => (
          <section key={c.id} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '16px 18px', fontSize: 13, color: 'var(--text2)', lineHeight: 1.6 }}>
            <h2 style={{ fontSize: 15, fontWeight: 600, margin: 0, color: 'var(--text)' }}>
              {c.profile.churchName}{c.profile.churchNameEn && ` · ${c.profile.churchNameEn}`}{c.disabled && <span style={{ color: '#ef4444', fontWeight: 500 }}> (disabled)</span>}
            </h2>
            <div>{[c.profile.city, regions.of(c.profile.country), c.profile.diocese].filter(Boolean).join(' · ')}</div>
            <div style={{ overflowWrap: 'anywhere' }}>{[c.email, c.phone, c.username].filter(Boolean).join(' · ')}</div>
            <div style={{ color: 'var(--text)' }}>Last 30 days: {c.days30} {c.days30 === 1 ? 'day' : 'days'}, {duration(c.minutes30)}</div>
            <div>Last seen {day(c.lastSeenAt)} · Joined {day(c.createdAt)}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              <button className="outline-btn" style={btn} disabled={c.disabled} onClick={() => run(async () => setLink({ id: c.id, url: await makeResetLink(token, c.id) }))}>Make password reset link</button>
              <button className="outline-btn" style={btn} onClick={() => run(() => setChurchDisabled(token, c.id, !c.disabled))}>{c.disabled ? 'Enable' : 'Disable'}</button>
              <button className="outline-btn" style={{ ...btn, color: '#ef4444' }} onClick={() => { if (window.confirm(`Delete ${c.profile.churchName} and its usage? This cannot be undone.`)) void run(() => removeChurch(token, c.id)); }}>Delete</button>
            </div>
            {link?.id === c.id && (
              <label style={{ display: 'block', marginTop: 12 }}>
                Send this link to the church. It works once, for 24 hours.
                <input readOnly value={link.url} onFocus={e => e.target.select()} style={{ width: '100%', height: 36, marginTop: 5, padding: '0 10px', borderRadius: 7, border: '1px solid var(--border2)', background: 'var(--bg)', color: 'var(--text)', fontSize: 12.5, boxSizing: 'border-box' }} />
              </label>
            )}
          </section>
        ))}
      </div>
    </>
  );
};

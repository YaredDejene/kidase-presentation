import React, { useCallback, useRef, useState } from 'react';
import { field } from '../theme';
import * as I from '../icons';
import { downloadBackup, restoreBackup, fetchLineOverlaps, LineOverlap } from '../admin/adminApi';
import { AdminChurches } from './AdminChurches';
import { AdminSettings } from './AdminSettings';

interface Props {
  token: string;
  onSignOut: () => void;
  /** The server no longer accepts the token. */
  onExpired: () => void;
  onBack: () => void;
  /** The website settings or the content changed, so the slides behind this page are out of date. */
  onContentChanged: () => void;
  isDark: boolean;
}

const overlay: React.CSSProperties = { position: 'fixed', inset: 0, zIndex: 110, background: 'var(--bg)', color: 'var(--text)', overflow: 'auto' };

export const Admin: React.FC<Props> = ({ token, onSignOut, onExpired, onBack, onContentChanged, isDark }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<'idle' | 'backing' | 'restoring' | 'done' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState<'churches' | 'settings' | 'data'>('churches');
  const unsaved = useRef(false);
  const onUnsaved = useCallback((v: boolean) => { unsaved.current = v; }, []);
  /** Goes on only if there is nothing to lose, or the admin agrees to lose it. */
  const leave = (go: () => void) => { if (!unsaved.current || window.confirm('Leave without saving your settings?')) go(); };

  const doBackup = async () => {
    setStatus('backing'); setMessage('');
    try { await downloadBackup(token); setStatus('idle'); }
    catch (e) { setStatus('error'); setMessage((e as Error).message); if (/sign in/i.test((e as Error).message)) onExpired(); }
  };

  const onPickRestore = async (file: File) => {
    if (!window.confirm('This replaces all content with the backup, including templates, variables and rules. Church accounts stay. Continue?')) return;
    setStatus('restoring'); setMessage('');
    try {
      const data = JSON.parse(await file.text());
      const { counts } = await restoreBackup(token, data);
      onContentChanged();
      setStatus('done');
      setMessage(`Backup restored: ${counts.presentations} presentations, ${counts.slides} slides.`);
    } catch (e) {
      setStatus('error'); setMessage((e as Error).message);
      if (/sign in/i.test((e as Error).message)) onExpired();
    }
  };

  return (
    <div style={{ ...overlay, display: 'flex', flexDirection: 'column' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 60, padding: '0 24px', borderBottom: '1px solid var(--border)', background: 'var(--surface)', flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
          <img src="/logo-white.svg" alt="Kidase" width={32} height={32} />
          <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.12 }}>
            <span style={{ fontWeight: 600, fontSize: 15, color: 'var(--text)' }}>Kidase</span>
            <span style={{ fontSize: 11, color: 'var(--muted)', letterSpacing: '0.02em' }}>ADMIN</span>
          </div>
        </div>
        <button className="outline-btn" onClick={() => leave(onBack)} style={{ height: 36, padding: '0 14px', borderRadius: 8, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text2)', fontSize: 13, fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 7 }}><I.ChevronLeft size={15} /> Back to viewer</button>
      </header>

      <div className="admin-body" style={{ display: 'flex', flex: 1, minHeight: 0 }}>
        <aside style={{ width: 230, flexShrink: 0, borderRight: '1px solid var(--border)', background: 'var(--surface)', display: 'flex', flexDirection: 'column', padding: '18px 14px' }}>
          <button onClick={() => leave(() => setTab('churches'))} aria-current={tab === 'churches' ? 'page' : undefined} style={tabBtn(tab === 'churches')}><I.Users /> Churches</button>
          <button onClick={() => setTab('settings')} aria-current={tab === 'settings' ? 'page' : undefined} style={tabBtn(tab === 'settings')}><I.Gear /> Settings</button>
          <button onClick={() => leave(() => setTab('data'))} aria-current={tab === 'data' ? 'page' : undefined} style={tabBtn(tab === 'data')}><I.Database /> Data &amp; backup</button>
          <div style={{ flex: 1 }} />
          <button onClick={() => leave(onSignOut)} style={{ width: '100%', height: 36, borderRadius: 8, border: '1px solid var(--border)', background: 'transparent', color: 'var(--text2)', fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7 }}><I.LogOut /> Sign out</button>
        </aside>

        <main style={{ flex: 1, minWidth: 0, overflowY: 'auto' }}>
          <div className="admin-page" style={{ maxWidth: tab === 'data' ? 620 : 860, margin: '0 auto', padding: '34px 34px 90px' }}>
            {tab === 'churches' ? <AdminChurches token={token} onSignOut={onExpired} isDark={isDark} /> : tab === 'settings' ? <AdminSettings token={token} onSignOut={onExpired} onSaved={onContentChanged} onUnsaved={onUnsaved} isDark={isDark} /> : (<>
            <h1 style={{ fontSize: 24, fontWeight: 600, margin: '0 0 5px', color: 'var(--text)' }}>Data &amp; backup</h1>
            <p style={{ fontSize: 13.5, color: 'var(--muted)', margin: '0 0 22px', maxWidth: 540 }}>Backups hold all content, including templates, variables and rules, but no church accounts.</p>

            <section style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 24 }}>
              <div style={{ display: 'flex', gap: 10 }}>
                <button className="outline-btn" onClick={doBackup} disabled={status === 'backing' || status === 'restoring'} style={dataBtn}><I.Download size={16} /> {status === 'backing' ? 'Preparing…' : 'Download backup'}</button>
                <button className="outline-btn" onClick={() => fileRef.current?.click()} disabled={status === 'backing' || status === 'restoring'} style={dataBtn}><I.Refresh size={16} /> {status === 'restoring' ? 'Restoring…' : 'Restore'}</button>
                <input ref={fileRef} type="file" accept=".kidase,.json,application/json" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) onPickRestore(f); e.target.value = ''; }} />
              </div>
              {status === 'done' && (
                <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderRadius: 10, background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.25)' }}>
                  <I.Check size={20} color="#10b981" /><span style={{ fontSize: 13.5, color: 'var(--text)' }}>{message}</span>
                </div>
              )}
              {status === 'error' && (
                <div style={errorBox}>{message}</div>
              )}
            </section>

            <LineOverlaps token={token} onSignOut={onExpired} isDark={isDark} />
            </>)}
          </div>
        </main>
      </div>
    </div>
  );
};

const lbl: React.CSSProperties = { display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--text2)', marginBottom: 7 };
const tabBtn = (on: boolean): React.CSSProperties => ({ display: 'flex', alignItems: 'center', gap: 11, height: 40, padding: '0 12px', marginBottom: 4, borderRadius: 9, border: 'none', background: on ? 'var(--elevated)' : 'transparent', color: 'var(--text)', fontSize: 13.5, fontWeight: 500, textAlign: 'left', width: '100%', cursor: on ? 'default' : 'pointer' });
const dataBtn: React.CSSProperties = { flex: 1, height: 42, borderRadius: 9, border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text)', fontSize: 13.5, fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 };
const errorBox: React.CSSProperties = { marginTop: 16, padding: '12px 16px', borderRadius: 10, background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', color: '#ff8a80', fontSize: 13 };

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Dates where more than one gitsawe line matches, to spot rules that overlap by mistake. */
const LineOverlaps: React.FC<{ token: string; onSignOut: () => void; isDark: boolean }> = ({ token, onSignOut, isDark }) => {
  const today = new Date();
  const [from, setFrom] = useState(isoDay(today));
  const [to, setTo] = useState(isoDay(new Date(today.getFullYear() + 1, today.getMonth(), today.getDate() - 1)));
  const [days, setDays] = useState<LineOverlap[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fld = field(isDark);

  const check = async () => {
    setBusy(true); setError('');
    try { setDays(await fetchLineOverlaps(token, from, to)); }
    catch (e) { setError((e as Error).message); if (/sign in/i.test((e as Error).message)) onSignOut(); }
    finally { setBusy(false); }
  };

  return (
    <section style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 24, marginTop: 20 }}>
      <h3 style={{ fontSize: 15, fontWeight: 600, margin: '0 0 4px', color: 'var(--text)' }}>Overlapping gitsawe lines</h3>
      <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 18px' }}>Dates that match more than one gitsawe line. Slides use the first. Check up to 400 days at a time.</p>
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <label style={{ flex: 1 }}><span style={lbl}>From</span><input type="date" value={from} onChange={e => setFrom(e.target.value)} style={{ ...fld, width: '100%' }} /></label>
        <label style={{ flex: 1 }}><span style={lbl}>To</span><input type="date" value={to} onChange={e => setTo(e.target.value)} style={{ ...fld, width: '100%' }} /></label>
        <button className="outline-btn" onClick={check} disabled={busy} style={{ ...dataBtn, flex: 'none', padding: '0 18px' }}>{busy ? 'Checking…' : 'Check'}</button>
      </div>
      {error && <div style={errorBox}>{error}</div>}
      {days && (
        <div style={{ marginTop: 18 }}>
          <p style={{ fontSize: 13, color: 'var(--text2)', margin: '0 0 10px' }}>{days.length === 0 ? 'No overlaps in this range.' : `${days.length} date${days.length === 1 ? '' : 's'} with more than one line.`}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {days.map(d => (
              <div key={d.date} style={{ padding: '10px 12px', borderRadius: 9, border: '1px solid var(--border)' }}>
                <a href={`/?date=${d.date}`} target="_blank" rel="noreferrer" style={{ fontSize: 13, fontWeight: 600, color: 'var(--accent)' }}>{d.date} ({d.lines.length})</a>
                <ol style={{ margin: '6px 0 0', paddingLeft: 20, fontSize: 13, color: 'var(--text)' }}>
                  {d.lines.map(l => <li key={l.lineId}>{l.lineId} · {l.name || l.additionalInfo}{l.kidaseType ? <span style={{ color: 'var(--muted)' }}> · {l.kidaseType}</span> : null}</li>)}
                </ol>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};

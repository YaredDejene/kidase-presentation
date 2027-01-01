import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { COUNTRIES, COUNTRY_VARIABLES, cleanNames, type ChurchProfile, type Country, type LangSlot, type OrderedLanguage } from '@kidase/shared';
import { field, select } from '../theme';
import { T, UiLang, langName } from '../i18n';
import { CHURCH_T } from '../church/strings';
import { countries, dioceses, prayerCountries } from '../church/places';
import * as api from '../church/churchApi';
import type { Church, ChurchSession, LoginNames } from '../church/churchApi';
import * as I from '../icons';

interface Props {
  session: ChurchSession | null;
  /** Shows the sign-in form although a church is signed in, for an admin whose session ended. */
  askSignIn: boolean;
  onAdmin: (token: string) => void;
  /** Token of a password reset link the page was opened with. */
  resetToken: string | null;
  /** A new session after signing in, up or saving; null after deleting the profile. */
  onSession: (s: ChurchSession | null) => void;
  /** Also ends an admin session in this browser. */
  onSignOut: () => void;
  /** The server no longer accepts the session. */
  onSessionEnded: () => void;
  sessionEnded: boolean;
  /** Called once, to look for changes made on another device. */
  onOpen: () => void;
  onBack: () => void;
  uiLang: UiLang;
  isDark: boolean;
  languages: OrderedLanguage[];
  /** Most languages the template shows at once. */
  capacity: number;
}
type Mode = 'signin' | 'signup' | 'forgot' | 'reset';

const card: React.CSSProperties = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 24, marginTop: 20, display: 'flex', flexDirection: 'column', gap: 16 };
const h2: React.CSSProperties = { fontSize: 16, fontWeight: 600, margin: 0, color: 'var(--text)' };
const hint: React.CSSProperties = { fontSize: 12.5, color: 'var(--muted)', margin: 0, lineHeight: 1.5 };
const linkBtn: React.CSSProperties = { border: 'none', background: 'transparent', color: 'var(--accent)', fontSize: 13.5, fontWeight: 500, padding: '4px 0', cursor: 'pointer', textAlign: 'left' };
const outline: React.CSSProperties = { height: 36, padding: '0 14px', borderRadius: 8, border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text2)', fontSize: 13, fontWeight: 500, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 7 };
const small: React.CSSProperties = { ...outline, width: 34, height: 34, padding: 0, justifyContent: 'center' };

/** Two fields side by side, stacked on a phone. */
const pair: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 16 };
const EMPTY: ChurchProfile = { churchName: '', country: '', city: '', prayerCountry: 'et', languages: [] };

export const ChurchPage: React.FC<Props> = ({ session: stored, askSignIn, onAdmin, resetToken, onSession, onSignOut, onSessionEnded, sessionEnded, onOpen, onBack, uiLang, isDark, languages, capacity }) => {
  const t = CHURCH_T[uiLang];
  const [mode, setMode] = useState<Mode>(resetToken ? 'reset' : 'signin');
  const session = askSignIn ? null : stored;
  // Just signed up: a confirmation first, since the profile form looks like the one just sent.
  const [created, setCreated] = useState(false);
  // Edits that could not be saved because the session had ended, put back after signing in again.
  const [unsaved, setUnsaved] = useState<{ id: string; profile: ChurchProfile } | null>(null);
  useEffect(onOpen, []);
  const shared = { uiLang, isDark, languages, capacity, onSession };
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 110, background: 'var(--bg)', color: 'var(--text)', overflow: 'auto' }}>
      <main style={{ maxWidth: 620, margin: '0 auto', padding: '20px 16px 100px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
          <button className="outline-btn" onClick={onBack} style={outline}><I.ChevronLeft size={15} /> {t.back}</button>
          {session && mode !== 'reset' && <button className="outline-btn" onClick={() => { setUnsaved(null); setCreated(false); onSignOut(); }} style={outline}><I.LogOut /> {t.signOut}</button>}
        </div>
        <h1 style={{ fontSize: 24, fontWeight: 600, margin: '24px 0 4px' }}>{session && mode !== 'reset' ? session.church.profile.churchName : mode === 'signin' ? t.signIn : mode === 'signup' ? t.newHere : mode === 'forgot' ? t.forgotTitle : t.resetTitle}</h1>
        {mode === 'reset'
          ? <Reset {...shared} token={resetToken!} onDone={s => { onSession(s); setMode('signin'); }} setMode={setMode} />
          : session && created ? (
            <div role="status" style={{ ...card, alignItems: 'center', textAlign: 'center', padding: '36px 24px' }}>
              <I.Check size={36} color="#10b981" />
              <h2 style={{ ...h2, fontSize: 19 }}>{t.created}</h2>
              <p style={{ ...hint, fontSize: 14 }}>{t.createdSub}</p>
              <button className="accent-btn" autoFocus onClick={onBack} style={{ height: 44, padding: '0 28px', borderRadius: 9, border: 'none', background: 'var(--accent)', color: 'var(--on-accent)', fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>{t.openSlides}</button>
              <button style={linkBtn} onClick={() => setCreated(false)}>{t.editProfile}</button>
            </div>
          ) : session ? <Profile key={session.church.id} {...shared} session={session} unsaved={unsaved?.id === session.church.id ? unsaved.profile : undefined}
            onSaved={() => setUnsaved(null)} onEnded={profile => { setUnsaved({ id: session.church.id, profile }); onSessionEnded(); }} />
            : mode === 'signup' ? <SignUp {...shared} setMode={setMode} onSession={s => { setCreated(true); onSession(s); }} /> : mode === 'forgot' ? <Forgot {...shared} setMode={setMode} /> : <SignIn {...shared} setMode={setMode} onAdmin={onAdmin} sessionEnded={sessionEnded} />}
      </main>
    </div>
  );
};

interface Shared { uiLang: UiLang; isDark: boolean; languages: OrderedLanguage[]; capacity: number; onSession: (s: ChurchSession | null) => void }
interface WithMode extends Shared { setMode: (m: Mode) => void }

/** API errors about the login details, which are on the first step of signing up. */
const LOGIN_ERROR = /^(contact_required|invalid_(email|phone|username)|\w+_taken)$/;
/** An error about one login field, shown at that field. */
interface NameError { key: keyof LoginNames; text: string }

/** Runs a form action, keeping its busy, done and error state. */
function useAction(uiLang: UiLang) {
  const [state, setState] = useState<{ busy?: boolean; done?: boolean; error?: string; nameError?: NameError }>({});
  const run = async (action: () => Promise<unknown>) => {
    setState({ busy: true });
    try { await action(); setState({ done: true }); }
    catch (e) {
      const { errors } = CHURCH_T[uiLang], code = (e as Error).message, text = errors[code] ?? errors.failed;
      setState(LOGIN_ERROR.test(code) ? { nameError: { key: (/phone|username/.exec(code)?.[0] ?? 'email') as keyof LoginNames, text } } : { error: text });
    }
  };
  return { ...state, run, clear: () => setState({}) };
}

const Form: React.FC<{ onSubmit: () => void; children: React.ReactNode }> = ({ onSubmit, children }) => (
  <form onSubmit={e => { e.preventDefault(); onSubmit(); }} style={card}>{children}</form>
);
const Submit: React.FC<{ busy?: boolean; error?: string; label: string; danger?: boolean }> = ({ busy, error, label, danger }) => (
  <>
    {error && <div role="alert" style={{ padding: '10px 14px', borderRadius: 8, background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.4)', color: 'var(--text)', fontSize: 13.5 }}>{error}</div>}
    <button type="submit" className={danger ? 'outline-btn' : 'accent-btn'} disabled={busy} style={{ height: 44, borderRadius: 9, fontSize: 14, fontWeight: 600, cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1, ...(danger ? { background: 'transparent', color: '#ef4444', border: '1px solid rgba(239,68,68,0.5)' } : { background: 'var(--accent)', color: 'var(--on-accent)', border: 'none' }) }}>{label}</button>
  </>
);

/** Same limit as the API. */
const MAX_TEXT = 120;
interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> { label: string; note?: string; error?: string; value: string; onChange: (v: string) => void; isDark: boolean }
const Input: React.FC<InputProps> = ({ label, note, error, value, onChange, isDark, ...rest }) => {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} style={{ display: 'block', fontSize: 13, fontWeight: 500, color: 'var(--text2)', marginBottom: 6 }}>{label}</label>
      <input id={id} maxLength={MAX_TEXT} {...rest} aria-describedby={error || note ? `${id}-note` : undefined} aria-invalid={error ? true : undefined} value={value} onChange={e => onChange(e.target.value)} style={{ ...field(isDark), width: '100%', height: 42, ...(error && { borderColor: '#ef4444' }) }} />
      {(error || note) && <p id={`${id}-note`} role={error ? 'alert' : undefined} style={{ ...hint, marginTop: 5, ...(error && { color: isDark ? '#f87171' : '#b91c1c' }) }}>{error || note}</p>}
    </div>
  );
};
const NewPassword: React.FC<{ label: string; note: string; value: string; onChange: (v: string) => void; isDark: boolean; required?: boolean }> = p =>
  <Input {...p} type="password" autoComplete="new-password" minLength={8} maxLength={128} />;

const SignIn: React.FC<WithMode & { onAdmin: (token: string) => void; sessionEnded: boolean }> = ({ uiLang, isDark, onSession, onAdmin, sessionEnded, setMode }) => {
  const t = CHURCH_T[uiLang];
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, run } = useAction(uiLang);
  return (
    <Form onSubmit={() => run(async () => {
      const res = await api.signIn(login, password);
      if ('admin' in res) onAdmin(res.admin); else onSession(res);
    })}>
      {/* Gone after the first try, whose own answer matters more. */}
      {sessionEnded && !busy && !error && <p role="alert" style={{ margin: 0, fontSize: 14, fontWeight: 500 }}>{t.errors.unauthorized}</p>}
      <Input label={t.login} value={login} onChange={setLogin} isDark={isDark} required autoComplete="username" autoCapitalize="none" maxLength={254} />
      <Input label={t.password} value={password} onChange={setPassword} isDark={isDark} required type="password" autoComplete="current-password" maxLength={128} />
      <Submit busy={busy} error={error} label={t.signIn} />
      <button type="button" style={linkBtn} onClick={() => setMode('forgot')}>{t.forgot}</button>
      <button type="button" style={linkBtn} onClick={() => setMode('signup')}>{t.newHere}</button>
    </Form>
  );
};

const Forgot: React.FC<WithMode> = ({ uiLang, isDark, setMode }) => {
  const t = CHURCH_T[uiLang];
  const [email, setEmail] = useState('');
  const { busy, done, error, run } = useAction(uiLang);
  return (
    <Form onSubmit={() => run(() => api.forgotPassword(email))}>
      {done ? <p role="status" style={{ ...hint, fontSize: 14, color: 'var(--text)' }}>{t.linkSent}</p> : (
        <>
          <p style={hint}>{t.forgotSub}</p>
          <Input label={t.email} value={email} onChange={setEmail} isDark={isDark} required type="email" autoComplete="email" maxLength={254} />
          <Submit busy={busy} error={error} label={t.sendLink} />
        </>
      )}
      <p style={hint}>{t.forgotPhone}</p>
      <button type="button" style={linkBtn} onClick={() => setMode('signin')}>{t.signIn}</button>
    </Form>
  );
};

const Reset: React.FC<WithMode & { token: string; onDone: (s: ChurchSession) => void }> = ({ uiLang, isDark, token, onDone, setMode }) => {
  const t = CHURCH_T[uiLang];
  const [password, setPassword] = useState('');
  const { busy, error, run } = useAction(uiLang);
  return (
    <Form onSubmit={() => run(async () => onDone(await api.resetPassword(token, password)))}>
      <NewPassword label={t.newPassword} note={t.passwordHint} value={password} onChange={setPassword} isDark={isDark} required />
      <Submit busy={busy} error={error} label={t.savePassword} />
      {error && <button type="button" style={linkBtn} onClick={() => setMode('forgot')}>{t.forgot}</button>}
    </Form>
  );
};

/** Login details first, then the church profile; the account is created once both are filled in. */
const SignUp: React.FC<WithMode> = ({ setMode, onSession, ...shared }) => {
  const { uiLang, isDark } = shared;
  const t = CHURCH_T[uiLang];
  const [step, setStep] = useState<1 | 2>(1);
  const [profile, setProfile] = useState(EMPTY);
  const [names, setNames] = useState<LoginNames>({ email: '', phone: '', username: '' });
  const [password, setPassword] = useState('');
  const { busy, error, nameError, run, clear } = useAction(uiLang);
  const heading = useRef<HTMLParagraphElement>(null);
  const goTo = (next: 1 | 2) => { flushSync(() => setStep(next)); heading.current?.focus(); heading.current?.scrollIntoView({ block: 'center' }); };
  const create = () => run(async () => {
    try { onSession(await api.signUp({ ...names, password, profile })); }
    catch (e) { if (LOGIN_ERROR.test((e as Error).message)) goTo(1); throw e; }
  });
  const progress = <p ref={heading} tabIndex={-1} style={{ ...hint, outline: 'none' }}>{t.step(step)}</p>;
  return step === 1 ? (
    <Form key="login" onSubmit={() => run(async () => {
      const checked = cleanNames(names);
      if (typeof checked === 'string') throw new Error(checked);
      goTo(2);
    })}>
      {progress}
      <NameFields names={names} setNames={setNames} error={nameError} {...{ uiLang, isDark }} />
      <NewPassword label={t.password} note={t.passwordHint} value={password} onChange={setPassword} isDark={isDark} required />
      <Submit error={error} label={t.next} />
      <button type="button" style={linkBtn} onClick={() => setMode('signin')}>{t.haveOne}</button>
    </Form>
  ) : (
    <Form key="profile" onSubmit={create}>
      {progress}
      <ProfileFields profile={profile} setProfile={setProfile} {...shared} />
      <p style={hint}>{t.usageNotice}</p>
      <Submit busy={busy} error={error} label={t.signUp} />
      <button type="button" style={linkBtn} onClick={() => { clear(); goTo(1); }}>← {t.previous}</button>
    </Form>
  );
};

/** An editable copy of saved values. When those change elsewhere, fields the user has not touched follow. */
function useDraft<V extends object>(saved: V, edited = saved): [V, (v: V) => void] {
  const [base, setBase] = useState(saved);
  const [draft, setDraft] = useState(edited);
  if (JSON.stringify(saved) !== JSON.stringify(base)) {
    const edits = Object.entries(draft).filter(([k, v]) => v !== base[k as keyof V]);
    setBase(saved);
    setDraft({ ...saved, ...Object.fromEntries(edits) });
  }
  return [draft, setDraft];
}

const Profile: React.FC<Shared & { session: ChurchSession; unsaved?: ChurchProfile; onSaved: () => void; onEnded: (draft: ChurchProfile) => void }> = ({ session, onSession, unsaved, onSaved, onEnded, ...shared }) => {
  const { uiLang, isDark } = shared;
  const t = CHURCH_T[uiLang];
  const { church, token } = session;
  const [profile, setProfile] = useDraft<ChurchProfile>(church.profile, unsaved);
  const [names, setNames] = useDraft<LoginNames>(namesOf(church));
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const save = useAction(uiLang), account = useAction(uiLang), remove = useAction(uiLang);
  /** An ended session leads back to the sign-in form, keeping the edits. */
  const guarded = (action: () => Promise<unknown>) => () => action().catch(e => { if (e instanceof api.ChurchError && e.status === 401) onEnded(profile); throw e; });
  return (
    <>
      <Form onSubmit={() => save.run(guarded(async () => {
        const saved = await api.saveProfile(token, profile);
        onSession({ token, church: saved }); setProfile(saved.profile); onSaved();
      }))}>
        <ProfileFields profile={profile} setProfile={setProfile} {...shared} />
        <Submit busy={save.busy} error={save.error} label={save.busy ? t.saving : t.save} />
        <Saved show={save.done} label={t.saved} />
      </Form>
      <Form onSubmit={() => account.run(guarded(async () => {
        const next = await api.saveAccount(token, { ...names, currentPassword: password, ...(newPassword && { newPassword }) });
        onSession(next); setNames(namesOf(next.church)); setPassword(''); setNewPassword('');
      }))}>
        <h2 style={h2}>{t.account}</h2>
        <NameFields names={names} setNames={setNames} error={account.nameError} {...{ uiLang, isDark }} />
        <NewPassword label={`${t.newPassword} (${t.optional})`} note={`${t.passwordHint} ${t.newPasswordHint}`} value={newPassword} onChange={setNewPassword} isDark={isDark} />
        <Input label={t.currentPassword} value={password} onChange={setPassword} isDark={isDark} required type="password" autoComplete="current-password" maxLength={128} />
        <Submit busy={account.busy} error={account.error} label={account.busy ? t.saving : t.saveAccount} />
        <Saved show={account.done} label={t.saved} />
        <p style={hint}>{t.usageNotice}</p>
      </Form>
      <Form onSubmit={() => remove.run(guarded(async () => { await api.deleteChurch(token, deletePassword); onSession(null); }))}>
        <h2 style={h2}>{t.deleteTitle}</h2>
        <p style={hint}>{t.deleteSub}</p>
        <Input label={t.currentPassword} value={deletePassword} onChange={setDeletePassword} isDark={isDark} required type="password" autoComplete="off" maxLength={128} />
        <Submit busy={remove.busy} error={remove.error} label={t.deleteBtn} danger />
      </Form>
    </>
  );
};
const namesOf = (c: Church): LoginNames => ({ email: c.email ?? '', phone: c.phone ?? '', username: c.username ?? '' });
const Saved: React.FC<{ show?: boolean; label: string }> = ({ show, label }) =>
  <div role="status" style={{ display: show ? 'flex' : 'none', alignItems: 'center', gap: 8, fontSize: 13.5 }}>{show && <><I.Check color="#10b981" /> {label}</>}</div>;

const NameFields: React.FC<{ names: LoginNames; setNames: (n: LoginNames) => void; error?: NameError; uiLang: UiLang; isDark: boolean }> = ({ names, setNames, error, uiLang, isDark }) => {
  const t = CHURCH_T[uiLang];
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (error) box.current?.querySelector<HTMLInputElement>(`[data-field=${error.key}]`)?.focus(); }, [error]);
  const bind = (key: keyof LoginNames) => ({ 'data-field': key, value: names[key], onChange: (v: string) => setNames({ ...names, [key]: v }), isDark, error: error?.key === key ? error.text : undefined });
  return (
    <div ref={box} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* First, because browsers put a saved email in the text field right above a password. */}
      <Input label={`${t.username} (${t.optional})`} {...bind('username')} autoComplete="off" autoCapitalize="none" maxLength={30} note={t.usernameHint} />
      <Input label={t.email} {...bind('email')} type="email" autoComplete="email" maxLength={254} required={!names.phone.trim()} />
      <Input label={t.phone} {...bind('phone')} type="tel" autoComplete="tel" maxLength={30} placeholder="+251 911 234567" note={t.phoneHint} required={!names.email.trim()} />
    </div>
  );
};

const ProfileFields: React.FC<Omit<Shared, 'onSession'> & { profile: ChurchProfile; setProfile: (p: ChurchProfile) => void }> = ({ profile, setProfile, uiLang, isDark, languages, capacity }) => {
  const t = CHURCH_T[uiLang];
  const id = useId();
  const countryList = useMemo(() => countries(uiLang), [uiLang]);
  const extraList = useMemo(() => prayerCountries(uiLang), [uiLang]);
  const set = (patch: Partial<ChurchProfile>) => setProfile({ ...profile, ...patch });
  type TextKey = 'churchName' | 'churchNameEn' | 'archbishop' | 'archbishopEn' | 'patriarch' | 'patriarchEn' | 'priest' | 'priestEn' | 'city' | 'diocese';
  const bind = (key: TextKey) => ({ value: profile[key] ?? '', onChange: (v: string) => set({ [key]: v }), isDark, note: (profile[key]?.length ?? 0) >= MAX_TEXT ? t.full(MAX_TEXT) : undefined });
  const sel = { ...select(isDark), width: '100%', height: 42 };
  const selLabel: React.CSSProperties = { display: 'block', fontSize: 13, fontWeight: 500, color: 'var(--text2)', marginBottom: 6 };
  const optional = (label: string) => (label.endsWith(')') ? `${label.slice(0, -1)}${uiLang === 'en' ? ', ' : '፣ '}${t.optional})` : `${label} (${t.optional})`);

  const patriarch = COUNTRY_VARIABLES[profile.prayerCountry]['@PATRIARCH_NAME'];
  const picked = profile.languages;
  const move = (i: number, by: number) => {
    const next = [...picked];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    set({ languages: next });
  };
  const nameOf = (slot: LangSlot) => langName(uiLang, languages.find(l => l.slot === slot)?.name ?? slot);
  const rest = languages.filter(l => !picked.includes(l.slot));

  return (
    <>
      {/* The placeholders are the names the slides use while a field is empty. */}
      <div style={pair}>
        <Input label={t.churchName} {...bind('churchName')} required autoComplete="off" />
        <Input label={optional(t.churchNameEn)} placeholder={profile.churchName} {...bind('churchNameEn')} autoComplete="off" />
      </div>
      <div style={pair}>
        <div>
          <label htmlFor={`${id}-country`} style={selLabel}>{t.country}</label>
          <select id={`${id}-country`} required value={profile.country} onChange={e => set({ country: e.target.value })} style={sel}>
            <option value="" disabled>{t.choose}</option>
            {countryList.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </div>
        <Input label={t.city} {...bind('city')} required />
      </div>

      <h2 style={{ ...h2, marginTop: 6 }}>{t.optionalPart}</h2>
      <Input label={t.diocese} {...bind('diocese')} list={`${id}-dioceses`} autoComplete="off" />
      <datalist id={`${id}-dioceses`}>{dioceses(profile.country).map(d => <option key={d} value={d} />)}</datalist>
      <div style={pair}>
        <Input label={t.archbishop} placeholder={profile.archbishopEn} {...bind('archbishop')} autoComplete="off" />
        <Input label={t.archbishopEn} placeholder={profile.archbishop} {...bind('archbishopEn')} autoComplete="off" />
      </div>
      <div style={pair}>
        <Input label={t.priest} placeholder={profile.priestEn} {...bind('priest')} autoComplete="off" />
        <Input label={t.priestEn} placeholder={profile.priest} {...bind('priestEn')} autoComplete="off" />
      </div>
      <p style={{ ...hint, marginTop: -8 }}>{t.priestHint}</p>
      <div style={pair}>
        <div>
          <label htmlFor={`${id}-prayer`} style={selLabel}>{t.prayerCountry}</label>
          <select id={`${id}-prayer`} value={profile.prayerCountry} onChange={e => set({ prayerCountry: e.target.value as Country })} style={sel}>
            {COUNTRIES.map(c => <option key={c} value={c}>{T[uiLang].countryNames[c]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-extra`} style={selLabel}>{t.extraCountry}</label>
          <select id={`${id}-extra`} value={profile.extraCountry ?? ''} onChange={e => set({ extraCountry: e.target.value || undefined })} style={sel}>
            <option value="">{t.none}</option>
            {extraList.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </div>
      </div>
      <div style={pair}>
        <Input label={t.patriarch} placeholder={patriarch.Lang2} {...bind('patriarch')} autoComplete="off" />
        <Input label={t.patriarchEn} placeholder={patriarch.Lang4} {...bind('patriarchEn')} autoComplete="off" />
      </div>

      <div role="group" aria-labelledby={`${id}-langs`}>
        <span id={`${id}-langs`} style={selLabel}>{t.languages}</span>
        <p style={{ ...hint, marginBottom: 10 }}>{t.languagesHint(capacity)}</p>
        <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {picked.map((slot, i) => (
            <li key={slot} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 6px 5px 12px', border: '1px solid var(--border2)', borderRadius: 8 }}>
              <span style={{ flex: 1, fontSize: 14 }}>{i + 1}. {nameOf(slot)}</span>
              <button type="button" className="outline-btn" style={{ ...small, opacity: i === 0 ? 0.35 : 1 }} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`${t.up}: ${nameOf(slot)}`} title={t.up}>↑</button>
              <button type="button" className="outline-btn" style={{ ...small, opacity: i === picked.length - 1 ? 0.35 : 1 }} disabled={i === picked.length - 1} onClick={() => move(i, 1)} aria-label={`${t.down}: ${nameOf(slot)}`} title={t.down}>↓</button>
              <button type="button" className="outline-btn" style={small} onClick={() => set({ languages: picked.filter(s => s !== slot) })} aria-label={`${t.remove}: ${nameOf(slot)}`} title={t.remove}><I.Close size={15} /></button>
            </li>
          ))}
        </ol>
        {picked.length < capacity && rest.length > 0 && (
          <select aria-label={t.addLanguage} value="" onChange={e => set({ languages: [...picked, e.target.value as LangSlot] })} style={{ ...sel, marginTop: picked.length ? 8 : 0 }}>
            <option value="" disabled>{t.addLanguage}</option>
            {rest.map(l => <option key={l.slot} value={l.slot}>{langName(uiLang, l.name)}</option>)}
          </select>
        )}
      </div>
    </>
  );
};

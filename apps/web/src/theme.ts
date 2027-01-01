import type { CSSProperties } from 'react';

export type ThemeName = 'dark' | 'light';

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const hex = (c: Rgb) => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
/** `share` of the way from one colour to another. */
const mix = (c: Rgb, to: Rgb, share: number) => hex(c.map((v, i) => v + (to[i] - v) * share) as Rgb);
/** The same hue with its strongest channel at `peak`. */
const scaled = (c: Rgb, peak: number) => c.map(v => (v * peak) / Math.max(...c)) as Rgb;
const luminance = (color: string) => {
  const [r, g, b] = rgb(color).map(v => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG contrast of two "#RRGGBB" colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The app's palette, tinted to go with coloured slides. Black and grey slides keep the neutral one. */
export function themeVars(theme: ThemeName, slideBackground?: string): CSSProperties {
  return { ...baseVars(theme), ...tint(theme, slideBackground) };
}

function tint(theme: ThemeName, background?: string): CSSProperties {
  if (!background || !/^#[0-9a-f]{6}$/i.test(background)) return {};
  const color = rgb(background);
  if (Math.max(...color) - Math.min(...color) < 12) return {};
  const black: Rgb = [0, 0, 0], white: Rgb = [255, 255, 255];
  if (theme === 'light') {
    const accent = scaled(color, 120); // dark enough for white text on any hue
    return { ['--accent' as string]: hex(accent), ['--accent-hover' as string]: mix(accent, black, 0.25) } as CSSProperties;
  }
  // Panels stay a shade darker than the slides, so thumbnails stand out, and dark whatever colour is chosen.
  const base = scaled(color, Math.min(58, Math.max(...color)));
  return {
    ['--bg' as string]: mix(base, black, 0.5), ['--surface' as string]: mix(base, black, 0.28), ['--surface2' as string]: hex(base), ['--elevated' as string]: mix(base, white, 0.09),
    ['--border' as string]: mix(base, white, 0.13), ['--border2' as string]: mix(base, white, 0.24), ['--text2' as string]: mix(base, white, 0.72), ['--muted' as string]: mix(base, white, 0.56),
  } as CSSProperties;
}

function baseVars(theme: ThemeName): CSSProperties {
  if (theme === 'light') {
    return {
      ['--bg' as string]: '#f7f7f8', ['--surface' as string]: '#ffffff', ['--surface2' as string]: '#f7f7f8', ['--elevated' as string]: '#eef0f2',
      ['--border' as string]: '#e5e7eb', ['--border2' as string]: '#d1d5db', ['--text' as string]: '#1f2937', ['--text2' as string]: '#4b5563', ['--muted' as string]: '#5f6673',
      ['--accent' as string]: '#8A2232', ['--accent-hover' as string]: '#5E1620', ['--on-accent' as string]: '#ffffff', ['--accent2' as string]: '#6366f1', ['--info' as string]: '#0891b2', ['--warning' as string]: '#d97706',
    } as CSSProperties;
  }
  return {
    ['--bg' as string]: '#0a0a0a', ['--surface' as string]: '#141414', ['--surface2' as string]: '#1a1a1a', ['--elevated' as string]: '#222222',
    ['--border' as string]: '#222222', ['--border2' as string]: '#333333', ['--text' as string]: '#ffffff', ['--text2' as string]: '#b0b0b0', ['--muted' as string]: '#8b8b8b',
    ['--accent' as string]: '#E3B341', ['--accent-hover' as string]: '#EDC25E', ['--on-accent' as string]: '#1C1713', ['--accent2' as string]: '#6366f1', ['--info' as string]: '#06b6d4', ['--warning' as string]: '#f59e0b',
  } as CSSProperties;
}

export const iconBtn: CSSProperties = {
  width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center',
  borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--text2)', cursor: 'pointer',
  transition: 'all .15s', flexShrink: 0,
};

export function field(isDark: boolean): CSSProperties {
  return {
    height: 40, padding: '0 12px', borderRadius: 8, border: '1px solid var(--border2)',
    background: 'var(--bg)', color: 'var(--text)', fontSize: 14, outline: 'none',
    boxSizing: 'border-box', colorScheme: isDark ? 'dark' : 'light',
    transition: 'border-color .15s, box-shadow .15s',
  };
}

export function select(isDark: boolean): CSSProperties {
  return {
    ...field(isDark), appearance: 'none', WebkitAppearance: 'none', MozAppearance: 'none',
    cursor: 'pointer', paddingRight: 36,
    backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
    backgroundRepeat: 'no-repeat', backgroundPosition: 'right 12px center',
  };
}

export function switchTrack(on: boolean): CSSProperties {
  return { width: 42, height: 24, borderRadius: 12, background: on ? 'var(--accent)' : 'var(--border2)', position: 'relative', transition: 'background .18s', flexShrink: 0 };
}
export function switchKnob(on: boolean): CSSProperties {
  return { position: 'absolute', top: 2, left: on ? 20 : 2, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: 'left .18s', boxShadow: '0 1px 2px rgb(0 0 0 / 0.3)', display: 'block' };
}

export const sectionCard: CSSProperties = {
  background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '18px 22px',
};

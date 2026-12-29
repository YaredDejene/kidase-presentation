/** What a church signs in with; email or phone is required. */
export interface LoginNames { email?: string; phone?: string; username?: string }

/** "+46 (0)70-123 45 67" and "0046701234567" both become "+46701234567"; null when it is no international number. */
export function normalizePhone(raw: string): string | null {
  const digits = raw.replace('(0)', '').replace(/[\s().-]/g, '').replace(/^00/, '+');
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

/** The cleaned names, or the error code of the first bad one. A username can never look like an email or a phone. */
export function cleanNames(raw: LoginNames): LoginNames | string {
  const out: LoginNames = {};
  const email = raw.email?.trim().toLowerCase();
  if (email) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'invalid_email';
    out.email = email;
  }
  if (raw.phone?.trim()) {
    const phone = normalizePhone(raw.phone);
    if (!phone) return 'invalid_phone';
    out.phone = phone;
  }
  const username = raw.username?.trim().toLowerCase();
  if (username) {
    if (!/^[a-z][a-z0-9._-]{2,29}$/.test(username)) return 'invalid_username';
    out.username = username;
  }
  return out.email || out.phone ? out : 'contact_required';
}

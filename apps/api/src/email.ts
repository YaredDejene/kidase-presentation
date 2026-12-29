export type SendEmail = (to: string, subject: string, text: string) => Promise<void>;

/** Sends through Resend's HTTP API. */
export const resendEmail = (apiKey: string, from: string): SendEmail => async (to, subject, text) => {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from, to, subject, text }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Resend answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
};

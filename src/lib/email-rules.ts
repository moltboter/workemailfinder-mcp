// Pure, isomorphic email checks (no network). Used by the server check and by
// the browser for instant feedback while a list is being pasted.

export const ROLE_LOCAL_PARTS = new Set([
  'admin',
  'administrator',
  'billing',
  'careers',
  'contact',
  'enquiries',
  'help',
  'hello',
  'hi',
  'hr',
  'info',
  'inquiries',
  'jobs',
  'legal',
  'marketing',
  'media',
  'news',
  'newsletter',
  'no-reply',
  'noreply',
  'office',
  'press',
  'privacy',
  'sales',
  'security',
  'service',
  'support',
  'team',
  'webmaster',
  'abuse',
  'postmaster',
  'accounts',
  'finance',
  'partners',
  'partnerships',
  'feedback',
  'compliance',
  'recruiting',
  'talent',
  'orders',
  'shop',
  'store',
  'dev',
  'developers',
  'ops',
]);

export const FREE_PROVIDERS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.uk',
  'ymail.com',
  'hotmail.com',
  'hotmail.co.uk',
  'outlook.com',
  'live.com',
  'msn.com',
  'aol.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
  'pm.me',
  'gmx.com',
  'gmx.de',
  'gmx.net',
  'web.de',
  'mail.com',
  'zoho.com',
  'yandex.com',
  'yandex.ru',
  'mail.ru',
  'qq.com',
  '163.com',
  '126.com',
  'fastmail.com',
  'hey.com',
  'tutanota.com',
  'libero.it',
  'orange.fr',
  'free.fr',
  'laposte.net',
  't-online.de',
  'comcast.net',
  'verizon.net',
  'att.net',
  'sbcglobal.net',
  'naver.com',
]);

// A compact list of well-known disposable / temporary inbox domains.
export const DISPOSABLE_DOMAINS = new Set([
  '10minutemail.com',
  '10minutemail.net',
  '20minutemail.com',
  'guerrillamail.com',
  'guerrillamail.net',
  'guerrillamail.org',
  'guerrillamailblock.com',
  'sharklasers.com',
  'grr.la',
  'pokemail.net',
  'mailinator.com',
  'mailinator.net',
  'mailinator2.com',
  'maildrop.cc',
  'yopmail.com',
  'yopmail.net',
  'yopmail.fr',
  'tempmail.com',
  'temp-mail.org',
  'temp-mail.io',
  'tempmailo.com',
  'tempr.email',
  'throwawaymail.com',
  'trashmail.com',
  'trashmail.net',
  'trashmail.de',
  'getnada.com',
  'nada.email',
  'dispostable.com',
  'mintemail.com',
  'mohmal.com',
  'emailondeck.com',
  'fakeinbox.com',
  'mytemp.email',
  'mailnesia.com',
  'mailcatch.com',
  'spamgourmet.com',
  'getairmail.com',
  'moakt.com',
  'inboxkitten.com',
  'burnermail.io',
  'mailpoof.com',
  'tmail.ws',
  'tmpmail.org',
  'tmpmail.net',
  'discard.email',
  'spambox.us',
  'byom.de',
  'emailfake.com',
  'fakemail.net',
  'mail.tm',
  'mail.gw',
  '1secmail.com',
  '1secmail.org',
  '1secmail.net',
  'harakirimail.com',
  'mailforspam.com',
  'incognitomail.org',
  'jetable.org',
  'linshiyouxiang.net',
  'tempinbox.com',
  'mailsac.com',
  'anonaddy.me',
  'cs.email',
  'emltmp.com',
  'tempail.com',
  'luxusmail.org',
  'mvrht.net',
]);

const TYPO_DOMAINS: Record<string, string> = {
  'gmial.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com',
  'gmaill.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'hotmial.com': 'hotmail.com',
  'hotmail.co': 'hotmail.com',
  'hotmal.com': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outlook.co': 'outlook.com',
  'yahooo.com': 'yahoo.com',
  'yaho.com': 'yahoo.com',
  'yahoo.co': 'yahoo.com',
  'iclod.com': 'icloud.com',
  'icloud.co': 'icloud.com',
};

const TLD_TYPOS: Record<string, string> = {
  con: 'com',
  cmo: 'com',
  ocm: 'com',
  vom: 'com',
  comm: 'com',
  'co.': 'co',
  nte: 'net',
  ent: 'net',
  ogr: 'org',
  rog: 'org',
};

// Practical RFC 5322 subset: what real mail servers accept in practice.
const EMAIL_RE =
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;

export type EmailSyntax = {
  input: string;
  email: string; // normalized (trimmed, lowercased)
  valid: boolean;
  local: string;
  domain: string;
  role: boolean;
  free: boolean;
  disposable: boolean;
  suggestion: string | null;
  problem: string | null;
};

export function normalizeEmail(raw: string): string {
  return raw
    .trim()
    .replace(/^mailto:/i, '')
    .replace(/^[<"'(\s]+|[>"')\s,;]+$/g, '')
    .toLowerCase();
}

export function checkEmailSyntax(raw: string): EmailSyntax {
  const email = normalizeEmail(raw);
  const at = email.lastIndexOf('@');
  const local = at > 0 ? email.slice(0, at) : '';
  const domain = at > 0 ? email.slice(at + 1) : '';
  let problem: string | null = null;
  if (!email) problem = 'Empty value';
  else if (at < 1) problem = 'Missing @ or the part before it';
  else if (email.length > 254 || local.length > 64) problem = 'Too long';
  else if (email.includes('..')) problem = 'Two dots in a row';
  else if (!EMAIL_RE.test(email)) problem = 'Not a valid address format';

  let suggestion: string | null = null;
  if (domain) {
    if (TYPO_DOMAINS[domain]) suggestion = `${local}@${TYPO_DOMAINS[domain]}`;
    else {
      const parts = domain.split('.');
      const tld = parts[parts.length - 1];
      if (TLD_TYPOS[tld] && parts.length > 1) {
        parts[parts.length - 1] = TLD_TYPOS[tld];
        suggestion = `${local}@${parts.join('.')}`;
      }
    }
  }

  const base = local.split('+')[0];
  return {
    input: raw,
    email,
    valid: problem === null,
    local,
    domain,
    role: ROLE_LOCAL_PARTS.has(base),
    free: FREE_PROVIDERS.has(domain),
    disposable: DISPOSABLE_DOMAINS.has(domain),
    suggestion,
    problem,
  };
}

export type EmailVerdict = 'ok' | 'risky' | 'invalid';

export type EmailCheck = EmailSyntax & {
  mx: boolean | null; // null = lookup failed / not attempted
  mxHosts: string[];
  verdict: EmailVerdict;
  reasons: string[];
};

export function verdictFor(
  s: EmailSyntax,
  mx: boolean | null
): {
  verdict: EmailVerdict;
  reasons: string[];
} {
  const reasons: string[] = [];
  if (!s.valid)
    return { verdict: 'invalid', reasons: [s.problem || 'Invalid'] };
  if (s.disposable)
    return { verdict: 'invalid', reasons: ['Disposable / temporary inbox'] };
  if (mx === false)
    return {
      verdict: 'invalid',
      reasons: ['Domain has no mail server (no MX or A record)'],
    };
  if (s.suggestion)
    reasons.push(`Possible typo. Did you mean ${s.suggestion}?`);
  if (s.role) reasons.push('Role address (shared inbox), not a person');
  if (s.free) reasons.push('Free webmail address, not a work email');
  if (mx === null) reasons.push('Mail server lookup timed out');
  return { verdict: reasons.length ? 'risky' : 'ok', reasons };
}

// Cold email sending domain deliverability check via Cloudflare DoH.
// Inspects MX, SPF, DMARC and either a user-supplied DKIM selector or a small
// set of common selectors (explicitly labeled as sampled).

import { lookupMx, lookupTxt } from './dns.js';
import { cleanDomain } from './permutator.js';

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'info';

export type SpfAnalysis = {
  status: CheckStatus;
  records: string[];
  policy: '-all' | '~all' | '?all' | '+all' | 'redirect' | 'missing' | 'none';
  directLookups: number;
  summary: string;
  fix?: string;
};

export type DmarcAnalysis = {
  status: CheckStatus;
  records: string[];
  policy: 'reject' | 'quarantine' | 'none' | 'missing' | 'unknown';
  rua: string[];
  pct: number | null;
  summary: string;
  fix?: string;
};

export type DkimMatch = {
  selector: string;
  record: string;
};

export type DomainAuthReport = {
  domain: string;
  provider: string | null;
  mx: {
    status: CheckStatus;
    hasMail: boolean | null;
    hosts: string[];
    summary: string;
  };
  spf: SpfAnalysis;
  dmarc: DmarcAnalysis;
  dkim: {
    status: CheckStatus;
    sampledCommonSelectors: boolean;
    testedSelectors: string[];
    matched: DkimMatch[];
    summary: string;
  };
};

export const COMMON_DKIM_SELECTORS = [
  'google',
  'selector1',
  'selector2',
  'default',
  'k1',
  'resend',
] as const;

export function isValidDkimSelector(raw: string): boolean {
  return /^[a-z0-9](?:[a-z0-9._-]{0,61}[a-z0-9])?$/i.test(raw.trim());
}

export function detectMailProvider(mxHosts: string[]): string | null {
  const joined = mxHosts.join(' ').toLowerCase();
  if (!joined) return null;
  if (/(aspmx\.l\.google\.com|googlemail\.com|smtp\.google\.com)/.test(joined))
    return 'Google Workspace';
  if (
    /\.mail\.protection\.outlook\.com|\.olc\.protection\.outlook\.com/.test(
      joined
    )
  )
    return 'Microsoft 365';
  if (/\.zoho\.(com|eu|in)/.test(joined)) return 'Zoho Mail';
  if (/protonmail\.ch|proton\.ch/.test(joined)) return 'Proton Mail';
  if (/messagingengine\.com/.test(joined)) return 'Fastmail';
  if (/\.mx\.cloudflare\.net/.test(joined)) return 'Cloudflare Email Routing';
  if (/mimecast\.com/.test(joined)) return 'Mimecast';
  if (/pphosted\.com/.test(joined)) return 'Proofpoint';
  if (/improvmx\.com/.test(joined)) return 'ImprovMX';
  if (/amazonaws\.com/.test(joined)) return 'Amazon SES';
  return null;
}

export function analyzeSpf(
  txtRecords: string[],
  domain = 'yourdomain.com'
): SpfAnalysis {
  const records = txtRecords.filter((t) => /^v=spf1(?:\s|$)/i.test(t.trim()));
  if (records.length === 0) {
    return {
      status: 'fail',
      records: [],
      policy: 'missing',
      directLookups: 0,
      summary:
        'No SPF record found. Receiving servers cannot verify which mail servers may send for this domain.',
      fix: 'v=spf1 include:_spf.google.com ~all',
    };
  }
  if (records.length > 1) {
    return {
      status: 'fail',
      records,
      policy: 'none',
      directLookups: 0,
      summary: `Found ${records.length} SPF records. RFC 7208 allows only one SPF record per domain; multiple records cause a permanent error (permerror).`,
      fix: 'Merge all include: and ip4:/ip6: rules into a single v=spf1 TXT record.',
    };
  }
  const rec = records[0].trim();
  const tokens = rec.split(/\s+/).slice(1);
  let directLookups = 0;
  let policy: SpfAnalysis['policy'] = 'none';
  let redirectTo: string | null = null;

  for (const raw of tokens) {
    const t = raw.toLowerCase();
    const bare = t.replace(/^[+\-~?]/, '');
    if (
      bare.startsWith('include:') ||
      bare === 'a' ||
      bare.startsWith('a:') ||
      bare.startsWith('a/') ||
      bare === 'mx' ||
      bare.startsWith('mx:') ||
      bare.startsWith('mx/') ||
      bare === 'ptr' ||
      bare.startsWith('ptr:') ||
      bare.startsWith('exists:') ||
      bare.startsWith('redirect=')
    ) {
      directLookups += 1;
    }
    if (bare.startsWith('redirect=')) redirectTo = bare.slice(9);
    if (bare === 'all') {
      if (t.startsWith('-')) policy = '-all';
      else if (t.startsWith('~')) policy = '~all';
      else if (t.startsWith('?')) policy = '?all';
      else policy = '+all';
    }
  }

  // RFC 7208 6.1: redirect= applies only when there is no "all" term, and the
  // target record's policy then decides. Adding "~all" would disable it.
  if (policy === 'none' && redirectTo) {
    return {
      status: directLookups > 10 ? 'fail' : 'pass',
      records,
      policy: 'redirect',
      directLookups,
      summary: `SPF is delegated with redirect=${redirectTo}; the policy in that record applies to ${domain}.`,
    };
  }
  if (policy === '+all') {
    return {
      status: 'fail',
      records,
      policy,
      directLookups,
      summary:
        'Dangerous "+all" policy allows any server on the internet to send email as this domain.',
      fix: rec.replace(/\+?all\b/i, '~all'),
    };
  }
  if (directLookups > 10) {
    return {
      status: 'fail',
      records,
      policy,
      directLookups,
      summary: `${directLookups} direct DNS-lookup mechanisms exceed RFC 7208's 10-lookup limit, causing SPF permerror failures.`,
      fix: `Flatten or remove unused include: entries in ${domain}'s SPF record until total lookups stay at or below 10.`,
    };
  }
  if (policy === '?all' || policy === 'none') {
    return {
      status: 'warn',
      records,
      policy,
      directLookups,
      summary:
        policy === '?all'
          ? `SPF is published (${directLookups} direct lookups), but "?all" is neutral and does not flag spoofed mail.`
          : `SPF is published (${directLookups} direct lookups), but has no ending "-all" or "~all" policy.`,
      fix: policy === '?all' ? rec.replace(/\?all\b/i, '~all') : `${rec} ~all`,
    };
  }
  const nestedNote =
    directLookups >= 7
      ? ' (check nested include depth against the 10-lookup limit)'
      : '';
  return {
    status: directLookups >= 7 ? 'warn' : 'pass',
    records,
    policy,
    directLookups,
    summary: `Valid SPF record with ${policy} policy and ${directLookups} direct DNS lookup${directLookups === 1 ? '' : 's'}${nestedNote}.`,
  };
}

export function analyzeDmarc(
  txtRecords: string[],
  domain = 'yourdomain.com'
): DmarcAnalysis {
  const records = txtRecords.filter((t) => /^v=DMARC1\s*;/i.test(t.trim()));
  if (records.length === 0) {
    return {
      status: 'fail',
      records: [],
      policy: 'missing',
      rua: [],
      pct: null,
      summary: `No DMARC record published at _dmarc.${domain}. Google and Yahoo require DMARC for bulk senders.`,
      fix: `v=DMARC1; p=none; rua=mailto:dmarc@${domain}`,
    };
  }
  if (records.length > 1) {
    return {
      status: 'fail',
      records,
      policy: 'unknown',
      rua: [],
      pct: null,
      summary: `Found ${records.length} DMARC records at _dmarc.${domain}. Only one DMARC TXT record is permitted.`,
      fix: 'Keep a single v=DMARC1 TXT record.',
    };
  }
  const rec = records[0];
  const tags = new Map<string, string>();
  for (const part of rec.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0)
      tags.set(
        part.slice(0, eq).trim().toLowerCase(),
        part.slice(eq + 1).trim()
      );
  }
  const pRaw = (tags.get('p') || '').toLowerCase();
  const policy: DmarcAnalysis['policy'] =
    pRaw === 'reject' || pRaw === 'quarantine' || pRaw === 'none'
      ? pRaw
      : 'unknown';
  const rua = (tags.get('rua') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const pctNum = tags.has('pct') ? Number(tags.get('pct')) : null;
  const pct = pctNum !== null && !Number.isNaN(pctNum) ? pctNum : null;

  if (policy === 'unknown') {
    return {
      status: 'fail',
      records,
      policy,
      rua,
      pct,
      summary:
        'DMARC record is missing a valid p= policy tag (none, quarantine, or reject).',
      fix: `v=DMARC1; p=none; rua=mailto:dmarc@${domain}`,
    };
  }
  if (policy === 'none') {
    return {
      status: 'warn',
      records,
      policy,
      rua,
      pct,
      summary: `DMARC is in monitor mode (p=none)${rua.length ? ' with reporting enabled' : ', no rua= report address'}. Meets baseline bulk-sender rules, though spoofed mail is not blocked yet.`,
      fix: `v=DMARC1; p=quarantine; pct=100; rua=mailto:dmarc@${domain}`,
    };
  }
  return {
    status: 'pass',
    records,
    policy,
    rua,
    pct,
    summary: `Enforcing DMARC policy (p=${policy}${pct !== null && pct < 100 ? `, pct=${pct}%` : ''})${rua.length ? ' with reporting' : ''}.`,
  };
}

export async function checkDomainAuth(
  rawDomain: string,
  customDkimSelector?: string
): Promise<DomainAuthReport> {
  const domain = cleanDomain(rawDomain);
  const custom = (customDkimSelector || '').trim().toLowerCase();
  const useCustom = Boolean(custom && isValidDkimSelector(custom));
  const selectors = useCustom ? [custom] : [...COMMON_DKIM_SELECTORS];

  const [mxRes, rootTxt, dmarcTxt, ...dkimTxtLists] = await Promise.all([
    lookupMx(domain),
    lookupTxt(domain),
    lookupTxt(`_dmarc.${domain}`),
    ...selectors.map((sel) => lookupTxt(`${sel}._domainkey.${domain}`)),
  ]);

  const provider = detectMailProvider(mxRes.hosts);
  const mxStatus: CheckStatus =
    mxRes.hasMail === false
      ? 'fail'
      : mxRes.hasMail === null
        ? 'warn'
        : mxRes.hosts.length
          ? 'pass'
          : 'warn';
  const mxSummary =
    mxRes.hasMail === false
      ? 'The domain has no mail route or explicitly declines mail with a Null MX.'
      : mxRes.hasMail === null
        ? 'The DNS check was inconclusive. Try again in a moment.'
        : mxRes.hosts.length
          ? `${mxRes.hosts.length} MX host${mxRes.hosts.length === 1 ? '' : 's'} published${provider ? ` (${provider})` : ''}.`
          : 'Only an address record (A or AAAA) is available as a fallback. Publish an MX record for hosted mail.';

  const spf = analyzeSpf(rootTxt, domain);
  const dmarc = analyzeDmarc(dmarcTxt, domain);

  const matched: DkimMatch[] = [];
  selectors.forEach((selector, i) => {
    const hits = dkimTxtLists[i] || [];
    const dkimRec = hits.find((t) =>
      /(?:^|;\s*)(?:v=DKIM1|p=|k=rsa|k=ed25519)/i.test(t)
    );
    if (dkimRec) matched.push({ selector, record: dkimRec });
  });

  const dkimSummary = matched.length
    ? `Found DKIM public key${matched.length === 1 ? '' : 's'} for selector${matched.length === 1 ? '' : 's'}: ${matched.map((m) => m.selector).join(', ')}.`
    : useCustom
      ? `No DKIM TXT record found at ${custom}._domainkey.${domain}. Check the selector name in your mail provider.`
      : `No match across the 6 common selectors tested (${COMMON_DKIM_SELECTORS.join(', ')}). Many senders use custom selectors — enter yours above to check it directly.`;

  return {
    domain,
    provider,
    mx: {
      status: mxStatus,
      hasMail: mxRes.hasMail,
      hosts: mxRes.hosts,
      summary: mxSummary,
    },
    spf,
    dmarc,
    dkim: {
      status: matched.length ? 'pass' : useCustom ? 'warn' : 'info',
      sampledCommonSelectors: !useCustom,
      testedSelectors: selectors,
      matched,
      summary: dkimSummary,
    },
  };
}

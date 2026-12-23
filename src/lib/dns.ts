// DNS over HTTPS (Cloudflare 1.1.1.1). Works the same in Node and Workers,
// no raw sockets needed.

type DohAnswer = { name: string; type: number; TTL: number; data: string };
type DohResponse = { Status: number; Answer?: DohAnswer[] };

async function doh(name: string, type: string, timeoutMs = 4000) {
  const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`;
  const res = await fetch(url, {
    headers: { accept: 'application/dns-json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`DoH ${res.status}`);
  return (await res.json()) as DohResponse;
}

export type MxResult = { hasMail: boolean | null; hosts: string[] };

const mxCache = new Map<string, { at: number; value: MxResult }>();

// An explicit Null MX disables implicit routing even when the website has
// an IP address (RFC 7505, section 3). A DNS failure is neither a hit nor a miss.
async function readMailRoute(key: string): Promise<MxResult> {
  const mx = await doh(key, 'MX');
  if (mx.Status === 3) return { hasMail: false, hosts: [] };
  if (mx.Status !== 0) return { hasMail: null, hosts: [] };

  const records = (mx.Answer ?? []).filter((a) => a.type === 15);
  if (records.length) {
    const hosts = records
      .map((a) =>
        a.data
          .trim()
          .match(/^\d+\s+(\S+)$/)?.[1]
          ?.replace(/\.$/, '')
      )
      .filter((host): host is string => !!host);
    if (hosts.length) return { hasMail: true, hosts: hosts.slice(0, 3) };
    const noMail =
      records.length === 1 && /^0\s+\.$/.test(records[0].data.trim());
    return { hasMail: noMail ? false : null, hosts: [] };
  }

  // Only a successful response with no MX permits an implicit MX (RFC 5321).
  const addresses = await Promise.allSettled([doh(key, 'A'), doh(key, 'AAAA')]);
  let incomplete = false;
  for (const [index, response] of addresses.entries()) {
    if (response.status === 'rejected' || response.value.Status !== 0) {
      incomplete = true;
    } else if (
      response.value.Answer?.some((a) => a.type === (index === 0 ? 1 : 28))
    ) {
      return { hasMail: true, hosts: [] };
    }
  }
  return { hasMail: incomplete ? null : false, hosts: [] };
}

export async function lookupMx(domain: string): Promise<MxResult> {
  const key = domain.toLowerCase();
  const hit = mxCache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.value;
  const value = await readMailRoute(key).catch(() => ({
    hasMail: null,
    hosts: [],
  }));
  if (value.hasMail !== null) {
    if (mxCache.size > 5000) mxCache.clear();
    mxCache.set(key, { at: Date.now(), value });
  }
  return value;
}

/** All A + AAAA answers. Throws when the resolver fails (callers fail closed). */
export async function resolveAll(host: string): Promise<string[]> {
  const [a, aaaa] = await Promise.all([doh(host, 'A'), doh(host, 'AAAA')]);
  return [
    ...(a.Answer || []).filter((x) => x.type === 1).map((x) => x.data),
    ...(aaaa.Answer || []).filter((x) => x.type === 28).map((x) => x.data),
  ];
}

export async function resolveA(host: string): Promise<string[]> {
  const r = await doh(host, 'A');
  if (r.Status === 3) return [];
  // Follow CNAME chains: the resolver already returns the final A answers.
  return (r.Answer || []).filter((a) => a.type === 1).map((a) => a.data);
}

/** Join RFC 1035 quoted character-strings inside a DNS JSON TXT answer. */
export function parseTxtData(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.includes('"')) return trimmed;
  const parts: string[] = [];
  for (const m of trimmed.matchAll(/"((?:\\.|[^"\\])*)"/g)) {
    parts.push(m[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\'));
  }
  return parts.length ? parts.join('') : trimmed.replace(/^"|"$/g, '');
}

const txtCache = new Map<string, { at: number; value: string[] }>();

/** TXT lookup via Cloudflare DoH with 30-minute in-memory cache. */
export async function lookupTxt(name: string): Promise<string[]> {
  const key = name.toLowerCase().replace(/\.$/, '');
  const hit = txtCache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.value;
  let value: string[] = [];
  try {
    const r = await doh(key, 'TXT');
    value = (r.Answer || [])
      .filter((a) => a.type === 16)
      .map((a) => parseTxtData(a.data))
      .filter(Boolean);
  } catch {
    value = [];
  }
  if (txtCache.size > 5000) txtCache.clear();
  txtCache.set(key, { at: Date.now(), value });
  return value;
}

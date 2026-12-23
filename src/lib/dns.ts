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

/** MX lookup with RFC 5321 implicit-MX fallback to A/AAAA and null-MX handling. */
export async function lookupMx(domain: string): Promise<MxResult> {
  const key = domain.toLowerCase();
  const hit = mxCache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.value;
  let value: MxResult;
  try {
    const mx = await doh(key, 'MX');
    if (mx.Status === 3)
      value = { hasMail: false, hosts: [] }; // NXDOMAIN
    else {
      const hosts = (mx.Answer || [])
        .filter((a) => a.type === 15)
        .map((a) => a.data.split(' ').pop()!.replace(/\.$/, ''))
        .filter(Boolean);
      if (hosts.length === 1 && hosts[0] === '')
        value = { hasMail: false, hosts: [] };
      else if (hosts.length) {
        const nullMx = hosts.every((h) => h === '' || h === '.');
        value = { hasMail: !nullMx, hosts: nullMx ? [] : hosts.slice(0, 3) };
      } else {
        const a = await doh(key, 'A');
        const hasA = (a.Answer || []).some((x) => x.type === 1);
        value = { hasMail: hasA, hosts: [] };
      }
    }
  } catch {
    value = { hasMail: null, hosts: [] };
  }
  if (mxCache.size > 5000) mxCache.clear();
  mxCache.set(key, { at: Date.now(), value });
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

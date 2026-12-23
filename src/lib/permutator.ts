// Email permutator: every common corporate address pattern for one person.
// Pure function — runs in the browser, nothing is sent anywhere.

export type Permutation = { email: string; pattern: string; common: boolean };

const clean = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

export function cleanDomain(raw: string): string {
  let d = raw.trim().toLowerCase();
  d = d.replace(/^[a-z]+:\/\//, '').replace(/^www\./, '');
  d = d.split(/[/?#]/)[0].split('@').pop() || '';
  return d.replace(/\.$/, '');
}

export function permutations(
  first: string,
  last: string,
  domainRaw: string,
  middle = ''
): Permutation[] {
  const f = clean(first);
  const l = clean(last);
  const mi = clean(middle).slice(0, 1);
  const d = cleanDomain(domainRaw);
  if (!f || !d) return [];
  const fi = f[0];
  const li = l[0] || '';
  // Ordered roughly by how often each pattern shows up at B2B companies.
  const rows: [string, string, boolean][] = [
    [`${f}`, '{first}', true],
    [`${f}.${l}`, '{first}.{last}', true],
    [`${fi}${l}`, '{f}{last}', true],
    [`${f}${l}`, '{first}{last}', true],
    [`${f}${li}`, '{first}{l}', true],
    [`${fi}.${l}`, '{f}.{last}', true],
    [`${f}_${l}`, '{first}_{last}', false],
    [`${f}-${l}`, '{first}-{last}', false],
    [`${l}`, '{last}', false],
    [`${l}.${f}`, '{last}.{first}', false],
    [`${l}${f}`, '{last}{first}', false],
    [`${l}${fi}`, '{last}{f}', false],
    [`${l}.${fi}`, '{last}.{f}', false],
    [`${l}_${f}`, '{last}_{first}', false],
    [`${fi}${li}`, '{f}{l}', false],
    [`${f}.${li}`, '{first}.{l}', false],
    [`${fi}_${l}`, '{f}_{last}', false],
    [`${fi}-${l}`, '{f}-{last}', false],
  ];
  if (mi) {
    rows.push([`${f}.${mi}.${l}`, '{first}.{m}.{last}', false]);
    rows.push([`${fi}${mi}${l}`, '{f}{m}{last}', false]);
    rows.push([`${f}${mi}${l}`, '{first}{m}{last}', false]);
  }
  const seen = new Set<string>();
  const out: Permutation[] = [];
  for (const [local, pattern, common] of rows) {
    if (!local || local.startsWith('.') || local.endsWith('.')) continue;
    if (!l && pattern.includes('{l')) continue;
    const email = `${local}@${d}`;
    if (seen.has(email)) continue;
    seen.add(email);
    out.push({ email, pattern, common });
  }
  return out;
}

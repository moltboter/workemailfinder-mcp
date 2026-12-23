import {
  checkEmailSyntax,
  verdictFor,
  type EmailCheck,
} from './email-rules.js';

import { lookupMx } from './dns.js';

/** Syntax + disposable/role/free + MX for a batch, one DNS lookup per domain. */
export async function checkEmails(raw: string[]): Promise<EmailCheck[]> {
  const syntax = raw.map(checkEmailSyntax);
  const domains = Array.from(
    new Set(syntax.filter((s) => s.valid && !s.disposable).map((s) => s.domain))
  );
  const mx = new Map<string, Awaited<ReturnType<typeof lookupMx>>>();
  const queue = [...domains];
  const workers = Array.from(
    { length: Math.min(8, queue.length) },
    async () => {
      while (queue.length) {
        const d = queue.shift()!;
        mx.set(d, await lookupMx(d));
      }
    }
  );
  await Promise.all(workers);
  return syntax.map((s) => {
    const r = s.valid && !s.disposable ? mx.get(s.domain) : undefined;
    const hasMail = r ? r.hasMail : s.valid ? null : null;
    const { verdict, reasons } = verdictFor(
      s,
      s.valid && !s.disposable ? hasMail : true
    );
    return { ...s, mx: hasMail, mxHosts: r?.hosts ?? [], verdict, reasons };
  });
}

import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';

import { checkDomainAuth } from './lib/domain-auth.js';
import { checkEmails } from './lib/email-check.js';
import { cleanDomain, permutations } from './lib/permutator.js';

const VERSION = '1.0.1';
const HOSTED =
  'These are possible formats. The hosted MCP at https://workemailfinder.com/api/mcp adds ranked patterns and DNS checks. For verified work emails, use the website at https://workemailfinder.com/.';

const json = (data: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
});

export function createServer(): McpServer {
  const server = new McpServer({ name: 'workemailfinder', version: VERSION });

  server.registerTool(
    'email_permutations',
    {
      title: 'Work email permutations',
      description:
        'List every common corporate email pattern for one person at a company domain (first.last@, flast@, first@ and so on), most common first. Runs locally, sends nothing anywhere. Does not tell you which one is real.',
      inputSchema: z.object({
        first_name: z.string().min(1).max(60),
        last_name: z.string().max(60).optional(),
        domain: z
          .string()
          .min(3)
          .max(253)
          .describe('Company domain or website, e.g. stripe.com'),
        middle_name: z.string().max(60).optional(),
      }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ first_name, last_name, domain, middle_name }) => {
      const rows = permutations(
        first_name,
        last_name || '',
        domain,
        middle_name || ''
      );
      if (!rows.length) {
        return {
          content: [
            { type: 'text', text: 'Need a first name and a valid domain.' },
          ],
          isError: true,
        };
      }
      return json({
        domain: cleanDomain(domain),
        count: rows.length,
        candidates: rows,
        note: HOSTED,
      });
    }
  );

  server.registerTool(
    'check_emails',
    {
      title: 'Check email addresses',
      description:
        'Check 1 to 100 email addresses for syntax, common domain typos (gmial.com), disposable domains, role inboxes (info@, sales@), free providers and whether the domain accepts mail (MX). Returns ok, risky or invalid with reasons. Does not open an SMTP connection.',
      inputSchema: z.object({
        emails: z.array(z.string().max(320)).min(1).max(100),
      }),
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ emails }) => {
      const results = await checkEmails(emails);
      const counts = { ok: 0, risky: 0, invalid: 0 };
      for (const r of results) counts[r.verdict]++;
      return json({ counts, results });
    }
  );

  server.registerTool(
    'check_domain_deliverability',
    {
      title: 'MX, SPF, DMARC and DKIM check',
      description:
        "Look up a sending domain's MX hosts and mail provider, parse SPF (policy and DNS lookup count against the limit of 10), DMARC policy and reporting, and probe common DKIM selectors or one you name. Uses DNS over HTTPS.",
      inputSchema: z.object({
        domain: z.string().min(3).max(253),
        dkim_selector: z
          .string()
          .max(63)
          .optional()
          .describe(
            'Optional DKIM selector to check instead of the common ones'
          ),
      }),
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ domain, dkim_selector }) =>
      json(await checkDomainAuth(domain, dkim_selector))
  );

  return server;
}

void serveStdio(createServer);
console.error(`workemailfinder-mcp ${VERSION} running on stdio`);

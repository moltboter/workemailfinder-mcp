# workemailfinder-mcp

[![moltboter/workemailfinder-mcp MCP server](https://glama.ai/mcp/servers/moltboter/workemailfinder-mcp/badges/score.svg)](https://glama.ai/mcp/servers/moltboter/workemailfinder-mcp)

A small local MCP server for cold email prep. It runs on your machine over stdio, needs no account or API key, and has three tools:

| Tool | What it does |
| --- | --- |
| `email_permutations` | Lists every common corporate email pattern for one person at a company domain (`first.last@`, `flast@`, `first@` and so on), most common first. Runs fully offline. |
| `check_emails` | Checks 1 to 100 addresses for syntax, common domain typos (`gmial.com`), disposable domains, role inboxes (`info@`, `sales@`), free providers and whether the domain accepts mail (MX). Returns `ok`, `risky` or `invalid` with reasons. |
| `check_domain_deliverability` | Looks up a sending domain's MX hosts and mail provider, parses SPF (policy and DNS lookup count against the limit of 10), DMARC policy and reporting, and probes common DKIM selectors or one you name. |

DNS lookups use DNS over HTTPS (Cloudflare 1.1.1.1). Nothing else leaves your machine, and the server opens no SMTP connections.

## Install

Requires Node.js 20 or later.

### Claude Code

```bash
claude mcp add workemailfinder -- npx -y github:moltboter/workemailfinder-mcp
```

### Claude Desktop, Cursor, Windsurf and other clients

```json
{
  "mcpServers": {
    "workemailfinder": {
      "command": "npx",
      "args": ["-y", "github:moltboter/workemailfinder-mcp"]
    }
  }
}
```

### Codex CLI (`~/.codex/config.toml`)

```toml
[mcp_servers.workemailfinder]
command = "npx"
args = ["-y", "github:moltboter/workemailfinder-mcp"]
```

## Example prompts

- "List the likely email formats for Jane Doe at example.com."
- "Clean this list before I import it: ..."
- "Is SPF and DMARC set up correctly for mycompany.com?"

## Local vs hosted

This local package has three tools. The hosted WorkEmailFinder endpoint has six free tools, including ranked patterns and domain mail routing. Both return suggestions and diagnostics. For verified email lookups, use the [website](https://workemailfinder.com/). Only verified results use credits.

- Remote MCP endpoint: `https://workemailfinder.com/api/mcp` (Streamable HTTP, no API key for the free tools)
- Setup guide: https://workemailfinder.com/docs/mcp
- Official MCP Registry: `com.workemailfinder/workemailfinder`

## n8n example

[Download the workflow and compare two sample runs](examples/n8n/). One domain has no mail route. The other returns six suggested formats. This optional example uses the hosted endpoint over HTTPS. It sends a first name, last name and company domain when you run it. No API key is needed. The sample uses no paid credits and sends no email.

## Glama

This server is listed on [Glama](https://glama.ai/mcp/servers/moltboter/workemailfinder-mcp), where you can browse its tools, check its quality score and try it online with the [MCP Inspector](https://glama.ai/mcp/inspector) before installing. The hosted version is listed as a [Glama connector](https://glama.ai/mcp/connectors/com.workemailfinder/workemailfinder).

## Develop

```bash
npm ci
npm run build   # bundles src/ into dist/index.js
npm test        # stdio smoke tests; set OFFLINE=1 to skip the live DNS test
```

`dist/index.js` is committed so `npx github:...` works without a build step. Rebuild it after changing `src/`.

## License

MIT

# Check a contact before verifying an email in n8n

Use this example to screen a company domain and review common work email formats. It uses four built-in nodes. You can run it without installing the local MCP server.

1. Download [workemailfinder-n8n.json](./workemailfinder-n8n.json) using GitHub's **Download raw file** button.
2. In a new n8n workflow, choose **Import from File**. Inspect the HTTP Request node before running it.
3. Leave the fictional contact unchanged and click **Execute workflow**.
4. Open **Review the result** and compare it with the [stop result](./workemailfinder-n8n-result.json). The sample came from a manual run in n8n 2.50.19 on December 23, 2026.

| Result | What to do |
| --- | --- |
| `stop` | Check the domain spelling. No mail route was found for the sample domain `studio.example.com`. |
| `review` | Inspect the suggested patterns. A possible mail route does not confirm a personal mailbox. |
| `check_input` | Supply a first name and a public company domain. |
| `retry` | Read `issue`. Recheck temporary failures later. If the daily allowance is exhausted, wait for the next UTC day. |

## Try a domain with mail routing

Keep the fictional name in **Sample contact** and change just `domain` to `workemailfinder.com`. Run the workflow again. Our [recorded result](./workemailfinder-n8n-review.json) has `hasMail: true`, `next_step: "review"` and six suggested formats, including `{first}.{last}`.

This run used our own domain on December 23, 2026. DNS records can change. A mail route tells you where a domain receives mail. It does not establish that a particular inbox exists. The workflow never sends a message or spends credits.

## Use a CSV or spreadsheet

[Sample input](./sample-input.csv) contains ten fictional contacts. By default the workflow runs just the first contact, which is included in **Sample contact**. To try your own rows, connect a CSV or Sheets node in its place. Pass one item per row to **Check patterns and mail routing**. Keep the order so you can match the one-based `row` in the result.

- Use `first_name` in Latin characters and include `last_name` for surname patterns.
- The domain can be in `company_domain` or `domain`. A nonblank `company_domain` takes precedence.
- Only the name fields and domain are sent to the hosted `find_work_email_patterns` tool at `https://workemailfinder.com/api/mcp`. Use contacts you have permission to process and review your n8n execution history settings.
- The free service allows 100 pattern checks per IP per UTC day. The request node sends one item at a time with a 1.5 second interval. If the HTTP node stops on a transport error, check connectivity before rerunning.

The workflow runs manually. It sends no email, does not verify individual addresses and spends no credits. n8n hosting is separate. See the [walkthrough and sample report](https://workemailfinder.com/guides/n8n-b2b-lead-enrichment-workflow?utm_source=github&utm_medium=referral&utm_campaign=n8n) and [n8n import documentation](https://docs.n8n.io/workflows/export-import/).

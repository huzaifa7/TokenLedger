# TokenLedger

Local-first token usage tracking for AI coding agents.

- `packages/core`: VS Code-independent ingest, ledger and receiver for Claude Code OpenTelemetry (`npm test`; CLI: `node packages/core/bin/tokenledger.js <otel-logs.jsonl>`).
- `packages/vscode-extension`: status bar (today's reported cost and requests), a dashboard panel and a text summary. Tails the usage file. The receiver starts automatically when VS Code starts (setting `tokenledger.autostart`), or run `TokenLedger: Start receiver`; it is detached, so it keeps collecting after VS Code closes. Run it from an Extension Development Host for now (`code --extensionDevelopmentPath=packages/vscode-extension .`); there is no packaged `.vsix` yet.
- `archive/copilot-core`: snapshot of the descoped Copilot span parser, normaliser and tests. Not wired in; safe to delete once committed history exists.
- Usage file: `~/.tokenledger/usage.jsonl` (override with `TOKENLEDGER_FILE` or the `tokenledger.file` setting). `serve` appends each new request to it and reloads it on startup; readers tail it. Whitelisted usage fields only: no email, account IDs or prompt content.
- Live receiver: `node packages/core/bin/tokenledger.js serve [port]` (default 4318, loopback only, OTLP `http/json` only). Accepts Claude Code `api_request` log events on `/v1/logs`; metrics and traces are accepted and ignored to avoid double counting. For Claude Code set `CLAUDE_CODE_ENABLE_TELEMETRY=1`, `OTEL_LOGS_EXPORTER=otlp`, `OTEL_EXPORTER_OTLP_PROTOCOL=http/json`, `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318`. Usage is broken down by `query_source` (main, sdk, auxiliary, generate_session_title, ...).

## Dashboard

Click the status bar item, or run `TokenLedger: Open dashboard`. One filter row (Today, 7 days, 30 days) scopes every tile, chart and table, and `Table view` swaps each chart for its data table. It shows reported cost, requests, cache hit rate, failed attempts and time to first token; cost over time by model, cost share by model, cache hit rate over time, token mix, cost and requests by query source, tool usage, failures by HTTP status; and tables of the most expensive sessions and prompts and the last 20 requests.

- **Cost is as reported by Claude Code** (`cost_usd`). On a subscription plan it is an API-equivalent figure, not a bill.
- **Prompt, tool and time-to-first-token data is recorded from the version that added it onward.** Older usage in the file has none of these fields, so those views stay empty for it.
- **Failed attempts** (`api_error` events) are counted separately and never as requests, tokens or cost.
- The telemetry has no project or repository field and no plan-limit or quota figure, so the dashboard shows neither.
- The aggregation lives in `packages/core/src/dashboard.js` (tested); the page in `packages/vscode-extension/media/` only draws it.

Status: proof of concept, Claude Code only (GitHub Copilot is descoped for now). The log shape is verified against a real Claude Code 2.1.337 session. Token counts and cost come from telemetry (`cost_usd`), never estimated.

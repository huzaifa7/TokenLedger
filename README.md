# Tallyscope AI

Local-first token usage tracking for AI coding agents.

![Tallyscope AI dashboard, shown with sample data](packages/vscode-extension/media/dashboard.png)

*Sample data.*

- `packages/core`: VS Code-independent ingest, ledger and receiver for Claude Code OpenTelemetry (`npm test`; CLI: `node packages/core/bin/tallyscope-ai.js <otel-logs.jsonl>`).
- `packages/vscode-extension`: status bar (today's reported cost and requests), a dashboard panel and a text summary. Tails the usage file. The receiver starts automatically when VS Code starts (setting `tallyscope.autostart`), or run `Tallyscope AI: Start receiver`; it is detached, so it keeps collecting after VS Code closes. See Install below.
- `archive/copilot-core`: snapshot of the descoped Copilot span parser, normaliser and tests. Not wired in; safe to delete once committed history exists.
- Usage file: `~/.tallyscope-ai/usage.jsonl` (override with `TALLYSCOPE_FILE` or the `tallyscope.file` setting). `serve` appends each new request to it and reloads it on startup; readers tail it. Whitelisted usage fields only: no email, account IDs or prompt content.
- Live receiver: `node packages/core/bin/tallyscope-ai.js serve [port]` (default 4318, loopback only, OTLP `http/json` only). Accepts Claude Code `api_request` log events on `/v1/logs` and GitHub Copilot `chat`/`execute_tool` spans on `/v1/traces` (other spans, and all metrics, are accepted and ignored to avoid double counting). Copilot support is in progress: ingest only, no dashboard or setup UI yet. For Claude Code set `CLAUDE_CODE_ENABLE_TELEMETRY=1`, `OTEL_LOGS_EXPORTER=otlp`, `OTEL_EXPORTER_OTLP_PROTOCOL=http/json`, `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318`. Usage is broken down by `query_source` (main, sdk, auxiliary, generate_session_title, ...).

## Prerequisites

- **Node.js on your PATH** (`node --version` must work in a normal terminal). The extension launches its local receiver with `node`; without it the receiver cannot start. Developed and tested on Node 24.
- **VS Code 1.100 or later.**
- **Claude Code telemetry pointed at the receiver** (see Live receiver above).

## Install

```
npm install
npm test
npm run package          # builds dist/ and writes packages/vscode-extension/tallyscope-ai-<version>.vsix
code --install-extension packages/vscode-extension/tallyscope-ai-0.0.1.vsix
```

Then reload the VS Code window. To iterate on the extension without installing it, run `npm run build` and start a development host with `code --extensionDevelopmentPath=packages/vscode-extension .`. The build bundles `tallyscope-ai-core` into `dist/extension.js` and the receiver into `dist/receiver.js` (a separate file, because it runs as its own detached `node` process that outlives VS Code).

## Dashboard

Click the status bar item, or run `Tallyscope AI: Open dashboard`. One filter row (Today, 7 days, 30 days) scopes every tile, chart and table, and `Table view` swaps each chart for its data table. It shows reported cost, requests, cache hit rate, failed attempts and time to first token; cost over time by model, cost share by model, cache hit rate over time, token mix, cost and requests by query source, tool usage, failures by HTTP status; and tables of the most expensive sessions and prompts and the last 20 requests.

- **Cost is as reported by Claude Code** (`cost_usd`). On a subscription plan it is an API-equivalent figure, not a bill.
- **Prompt, tool and time-to-first-token data is recorded from the version that added it onward.** Older usage in the file has none of these fields, so those views stay empty for it.
- **Failed attempts** (`api_error` events) are counted separately and never as requests, tokens or cost.
- The telemetry has no project or repository field and no plan-limit or quota figure, so the dashboard shows neither.
- The aggregation lives in `packages/core/src/dashboard.js` (tested); the page in `packages/vscode-extension/media/` only draws it.

Status: proof of concept, Claude Code only (GitHub Copilot is descoped for now). The log shape is verified against a real Claude Code 2.1.337 session. Token counts and cost come from telemetry (`cost_usd`), never estimated.

## License

MIT. Copyright (c) 2026 Huzaifa Asif. See [LICENSE](LICENSE).

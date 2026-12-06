# Tallyscope AI for VS Code

A local-first dashboard for your Claude Code usage and cost. Nothing leaves your machine.

![Tallyscope AI dashboard, shown with sample data](media/dashboard.png)

*Sample data. The dashboard shows reported cost, requests, cache hit rate, failed attempts and time to first token, with charts by model, query source and tool, and tables of your most expensive sessions and prompts.*

## Prerequisites

- **Node.js on your PATH.** The extension starts a small local receiver with `node`, so `node --version` must work in a normal terminal.
- **Claude Code telemetry pointed at the receiver.** Set these (for example in the `env` block of `~/.claude/settings.json`):

  ```
  CLAUDE_CODE_ENABLE_TELEMETRY=1
  OTEL_LOGS_EXPORTER=otlp
  OTEL_EXPORTER_OTLP_PROTOCOL=http/json
  OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
  ```

## Use

- The status bar shows today's reported cost and request count. Click it to open the dashboard.
- `Tallyscope AI: Open dashboard`, `Tallyscope AI: Show usage summary` and `Tallyscope AI: Start receiver` are in the command palette.
- The receiver starts automatically with VS Code (setting `tallyscope.autostart`) and keeps running after VS Code closes. Usage is stored in `~/.tallyscope-ai/usage.jsonl`.

## Settings

| Setting | Default | What it does |
|---|---|---|
| `tallyscope.autostart` | `true` | Start the local receiver when VS Code starts. |
| `tallyscope.port` | `4318` | Port the receiver listens on (loopback only). |
| `tallyscope.file` | empty | Usage file. Empty means `~/.tallyscope-ai/usage.jsonl`. |

## Privacy

Everything stays on your machine. The receiver listens on `127.0.0.1` only and makes no network requests. The extension sends no telemetry of its own. The usage file holds token counts, model names, costs and timings: no prompts, responses, tool inputs, file paths or account identity.

## Notes

- Cost is as reported by Claude Code (`cost_usd`). On a subscription plan it is an API-equivalent figure, not a bill.
- The usage file holds token counts, model names, costs and timings only: no prompts, responses, tool inputs or account identity.

# Tallyscope AI for VS Code

A local-first dashboard for your Claude Code and GitHub Copilot usage. Nothing leaves your machine.

![Tallyscope AI dashboard, shown with sample data](media/dashboard.png)

*Sample data. The dashboard shows spend, requests, cache hit rate, failed attempts and time to first token, with charts by model, query source and tool, and tables of your most expensive sessions and prompts.*

![The GitHub Copilot view of the dashboard, with spend in AI Credits, shown with sample data](media/dashboard-copilot.png)

*Sample data. The GitHub Copilot view: the same dashboard, with spend in AI Credits as Copilot reports them.*

## Prerequisites

- **Node.js on your PATH.** The extension starts a small local receiver with `node`, so `node --version` must work in a normal terminal.
- **Telemetry from at least one tool pointed at the receiver** (see below).

### Claude Code

Set these, for example in the `env` block of `~/.claude/settings.json`:

```
CLAUDE_CODE_ENABLE_TELEMETRY=1
OTEL_LOGS_EXPORTER=otlp
OTEL_EXPORTER_OTLP_PROTOCOL=http/json
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
```

### GitHub Copilot

- **In VS Code:** run `Tallyscope AI: Configure GitHub Copilot`, then quit and reopen VS Code. It sets `chat.agentHost.otel.enabled`, `exporterType` (`otlp-http`), `otlpEndpoint` (`http://localhost:4318`) and `otlpProtocol` (`http/json`) in your user settings.
- **Copilot CLI:** set these in your environment:

  ```
  COPILOT_OTEL_ENABLED=true
  OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
  ```

- **Or from a file:** if Copilot writes to a file instead (`COPILOT_OTEL_FILE_EXPORTER_PATH`, or `chat.agentHost.otel.outfile` in VS Code), set `tallyscope.copilotFile` to that file. The receiver copies new usage from it.

Leave Copilot's content capture off (it is off by default). Tallyscope never stores content, but Copilot would still put it in its own export.

## Use

- The status bar shows today's Claude Code cost, today's Copilot AI Credits (once Copilot data exists) and the request count. Click it to open the dashboard.
- The dashboard shows one tool at a time. Switch between **Claude Code** and **GitHub Copilot** at the top once both have data.
- `Tallyscope AI: Open dashboard`, `Tallyscope AI: Show usage summary`, `Tallyscope AI: Start receiver` and `Tallyscope AI: Configure GitHub Copilot` are in the command palette.
- The receiver starts automatically with VS Code (setting `tallyscope.autostart`) and keeps running after VS Code closes. Usage is stored in `~/.tallyscope-ai/usage.jsonl`.

## Settings

| Setting | Default | What it does |
|---|---|---|
| `tallyscope.autostart` | `true` | Start the local receiver when VS Code starts. |
| `tallyscope.port` | `4318` | Port the receiver listens on (loopback only). |
| `tallyscope.file` | empty | Usage file. Empty means `~/.tallyscope-ai/usage.jsonl`. |
| `tallyscope.copilotFile` | empty | Optional. A GitHub Copilot export file to copy usage from. Not needed when Copilot sends to the receiver directly. |

## Privacy

Everything stays on your machine. The receiver listens on `127.0.0.1` only and makes no network requests. The extension sends no telemetry of its own. The usage file holds token counts, model names, spend and timings: no prompts, responses, tool inputs, file paths, repository names or account identity. GitHub Copilot sends repository, branch, organisation and a pseudonymous user ID with its telemetry; Tallyscope drops all of them.

## Notes

- **Claude Code cost** is as reported by Claude Code (`cost_usd`). On a subscription plan it is an API-equivalent figure, not a bill.
- **GitHub Copilot spend** is shown in **AI Credits**, exactly as Copilot reports them (the same figure the Copilot CLI prints). Copilot does not report dollars, and Tallyscope never converts or estimates. Dollars and AI Credits are never added together.
- Copilot's premium-request count is not in its telemetry, so it is not shown.

# TokenLedger

Local-first token usage tracking for AI coding agents.

- `packages/core`: VS Code-independent ingest, ledger and receiver for Claude Code OpenTelemetry (`npm test`; CLI: `node packages/core/bin/tokenledger.js <otel-logs.jsonl>`).
- `packages/vscode-extension`: status bar (today's reported cost and requests) and summary. Tails the usage file; `TokenLedger: Start receiver` launches a detached `serve` if none is running. Not yet exercised inside a real VS Code window.
- `archive/copilot-core`: snapshot of the descoped Copilot span parser, normaliser and tests. Not wired in; safe to delete once committed history exists.
- Usage file: `~/.tokenledger/usage.jsonl` (override with `TOKENLEDGER_FILE` or the `tokenledger.file` setting). `serve` appends each new request to it and reloads it on startup; readers tail it. Whitelisted usage fields only: no email, account IDs or prompt content.
- Live receiver: `node packages/core/bin/tokenledger.js serve [port]` (default 4318, loopback only, OTLP `http/json` only). Accepts Claude Code `api_request` log events on `/v1/logs`; metrics and traces are accepted and ignored to avoid double counting. For Claude Code set `CLAUDE_CODE_ENABLE_TELEMETRY=1`, `OTEL_LOGS_EXPORTER=otlp`, `OTEL_EXPORTER_OTLP_PROTOCOL=http/json`, `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318`. Usage is broken down by `query_source` (main, sdk, auxiliary, generate_session_title, ...).

Status: proof of concept, Claude Code only (GitHub Copilot is descoped for now). The log shape is verified against a real Claude Code 2.1.337 session. Token counts and cost come from telemetry (`cost_usd`), never estimated.

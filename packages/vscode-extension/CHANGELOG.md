# Changelog

## 0.0.3
- GitHub Copilot usage (VS Code and Copilot CLI) is collected: the receiver accepts Copilot's OpenTelemetry spans on `/v1/traces`, and can follow Copilot's file exporter output (`tallyscope.copilotFile`). Copilot cost is stored as the AI Credits Copilot reports, never converted to USD. Repository, organisation and user identity fields are never stored.
- New command `Tallyscope AI: Configure GitHub Copilot` points GitHub Copilot in VS Code at the receiver.
- The dashboard has Claude Code and GitHub Copilot tabs, always shown; a tool with no usage yet shows how to connect it, and the Copilot tab has a button that runs the configure command. A line under the tabs says which unit spend is in. Copilot spend is shown in AI Credits wherever Claude Code shows dollars. The status bar shows today's Copilot AI Credits next to Claude Code's cost.
- Failed Copilot model calls (each retry counted) appear under failed attempts, grouped by error type, since Copilot reports no HTTP status. They are never counted as requests, and Copilot reports no AI Credits for them.

## 0.0.2
- The extension now replaces an older receiver left running after an upgrade (the receiver reports its version on `/health`).
- Renamed from TokenLedger to Tallyscope AI.

## 0.0.1
- Status bar, dashboard panel (today, 7 days, 30 days) and text summary for Claude Code usage.
- Local OTLP/HTTP receiver that keeps collecting after VS Code closes.

'use strict';
const vscode = require('vscode');
const crypto = require('crypto');
const fs = require('fs');
const { spawn } = require('child_process');
const { getHtml } = require('./dashboard');
const { Ledger, FileTailer, defaultDataFile, buildDashboard } = require('tallyscope-ai-core');

const fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n));
const cfg = () => vscode.workspace.getConfiguration('tallyscope');

function activate(ctx) {
  const ledger = new Ledger();
  const out = vscode.window.createOutputChannel('Tallyscope AI');
  const bar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  bar.command = 'tallyscope.openDashboard';
  bar.show();
  let tailer;
  let panel; // the dashboard webview, at most one
  let dashRange = 'today'; // today | 7d | 30d, chosen on the page
  let dashSource = null; // claude-code | copilot, chosen on the page; null = the dashboard picks

  const dataFile = () => cfg().get('file') || defaultDataFile();
  const port = () => cfg().get('port') || 4318;
  const copilotFile = () => cfg().get('copilotFile') || '';
  const startOfToday = () => new Date().setHours(0, 0, 0, 0);

  function refresh() {
    const f = dataFile();
    if (!tailer || tailer.path !== f) tailer = new FileTailer(f, ledger);
    tailer.poll();
    const today = ledger.summary((e) => (e.tsMs ?? 0) >= startOfToday());
    const t = today.total, cp = today.bySource.copilot;
    const hasCopilot = [...ledger.events.values()].some((e) => e.source === 'copilot');
    // Never one sum: Claude Code is reported USD, GitHub Copilot is reported AI Credits.
    bar.text = `$(pulse) $${t.costUsd.toFixed(2)}` + (hasCopilot ? ` · ${(cp?.aiCredits ?? 0).toFixed(2)} credits` : '') + ` · ${t.requests} req`;
    bar.tooltip = `Today, from ${f}.
Cost ($) is as reported by Claude Code.` + (hasCopilot ? `
Credits are AI Credits as reported by GitHub Copilot (${cp?.requests ?? 0} of the ${t.requests} requests).` : '') + `
Click to open the dashboard.`;
    postData();
  }

  function postData() {
    if (!panel) return;
    panel.webview.postMessage({ type: 'data', data: buildDashboard([...ledger.events.values()], { range: dashRange, source: dashSource, now: Date.now() }) });
  }

  function openDashboard() {
    if (panel) { panel.reveal(); return; }
    const media = vscode.Uri.joinPath(ctx.extensionUri, 'media');
    panel = vscode.window.createWebviewPanel('tallyscope.dashboard', 'Tallyscope AI', vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] });
    const uri = (f) => panel.webview.asWebviewUri(vscode.Uri.joinPath(media, f)).toString();
    panel.webview.html = getHtml({ nonce: crypto.randomBytes(16).toString('hex'), cspSource: panel.webview.cspSource, cssUri: uri('dashboard.css'), jsUri: uri('dashboard.js') });
    panel.webview.onDidReceiveMessage((m) => {
      if (m?.type === 'configureCopilot') { configureCopilot(); return; }
      if (m?.type === 'ready' || m?.type === 'range' || m?.type === 'source') {
        const r = m.type === 'range' ? m.value : m.range;
        if (['today', '7d', '30d'].includes(r)) dashRange = r;
        const src = m.type === 'source' ? m.value : m.source;
        if (['claude-code', 'copilot'].includes(src)) dashSource = src;
        refresh(); // also posts fresh data for the chosen range and tool
      }
    });
    panel.onDidDispose(() => { panel = undefined; });
  }

  const base = () => `http://127.0.0.1:${port()}`;
  const ownVersion = ctx.extension.packageJSON.version;
  // { up, version, copilotFile }: version is undefined for a receiver older than the version check.
  async function receiverInfo() {
    try {
      const r = await fetch(`${base()}/health`, { signal: AbortSignal.timeout(1500) });
      if (!r.ok) return { up: false };
      const h = await r.json().catch(() => ({}));
      return { up: true, version: h.version, copilotFile: h.copilotFile ?? '' };
    } catch { return { up: false }; }
  }
  const receiverUp = async () => (await receiverInfo()).up;

  // Ask a receiver from another extension version to exit. True once the port is free.
  async function stopStaleReceiver() {
    try { await fetch(`${base()}/shutdown`, { method: 'POST', headers: { 'x-tallyscope-shutdown': '1' }, signal: AbortSignal.timeout(1500) }); } catch { /* handled below */ }
    for (let i = 0; i < 10; i++) { if (!(await receiverUp())) return true; await new Promise((r) => setTimeout(r, 300)); }
    return false;
  }

  // quiet = started automatically on activation: say nothing unless it fails.
  async function startReceiver(quiet = false) {
    const cur = await receiverInfo();
    // Replace a receiver from another extension version, or one following a different Copilot file.
    if (cur.up && cur.version === ownVersion && cur.copilotFile === copilotFile()) { if (!quiet) vscode.window.showInformationMessage(`Tallyscope AI: receiver already running on port ${port()}.`); return; }
    if (cur.up) {
      if (!(await stopStaleReceiver())) {
        vscode.window.showWarningMessage(`Tallyscope AI: a receiver (${cur.version ?? 'unversioned'}) started with other settings is still running on port ${port()} and could not be stopped. End the node process listening on that port, then run "Tallyscope AI: Start receiver".`);
        return;
      }
    }
    // The receiver is its own bundled file inside this extension's install folder (see build.js).
    const bin = vscode.Uri.joinPath(ctx.extensionUri, 'dist', 'receiver.js').fsPath;
    if (!fs.existsSync(bin)) { vscode.window.showErrorMessage(`Tallyscope AI: ${bin} is missing. Run "npm run build" in packages/vscode-extension.`); return; }
    // Detached so it keeps collecting after VS Code closes. Prerequisite: Node.js on PATH.
    let failed = false;
    const child = spawn('node', [bin, 'serve', String(port())], { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, TALLYSCOPE_FILE: dataFile(), TALLYSCOPE_VERSION: ownVersion, TALLYSCOPE_COPILOT_FILE: copilotFile() } });
    child.on('error', (e) => {
      failed = true;
      vscode.window.showErrorMessage(e.code === 'ENOENT'
        ? 'Tallyscope AI needs Node.js on your PATH to run its receiver. Install Node.js, restart VS Code, then run "Tallyscope AI: Start receiver".'
        : `Tallyscope AI: could not start the receiver (${e.message}).`);
    });
    child.unref();
    await new Promise((r) => setTimeout(r, 800));
    if (await receiverUp()) { if (!quiet) vscode.window.showInformationMessage(`Tallyscope AI: receiver started on port ${port()}. Claude Code needs CLAUDE_CODE_ENABLE_TELEMETRY=1, OTEL_LOGS_EXPORTER=otlp, OTEL_EXPORTER_OTLP_PROTOCOL=http/json, OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:${port()}. For GitHub Copilot, run "Tallyscope AI: Configure GitHub Copilot".`); }
    else if (!failed) vscode.window.showErrorMessage(`Tallyscope AI: the receiver did not start on port ${port()}. Is another program using that port?`);
  }

  // GitHub Copilot in VS Code runs in the Agent Host, which reads chat.agentHost.otel.* (verified 2026-12-07).
  // Plain http to loopback is accepted; http/json is set explicitly because the receiver takes JSON only.
  async function configureCopilot() {
    const endpoint = `http://localhost:${port()}`;
    const g = vscode.workspace.getConfiguration();
    const T = vscode.ConfigurationTarget.Global;
    await g.update('chat.agentHost.otel.enabled', true, T);
    await g.update('chat.agentHost.otel.exporterType', 'otlp-http', T);
    await g.update('chat.agentHost.otel.otlpEndpoint', endpoint, T);
    await g.update('chat.agentHost.otel.otlpProtocol', 'http/json', T);
    const cli = `COPILOT_OTEL_ENABLED=true
OTEL_EXPORTER_OTLP_ENDPOINT=${endpoint}`;
    const pick = await vscode.window.showInformationMessage(
      `Tallyscope AI: GitHub Copilot in VS Code will send usage to ${endpoint} after you quit and reopen VS Code. For the Copilot CLI, set COPILOT_OTEL_ENABLED=true and OTEL_EXPORTER_OTLP_ENDPOINT=${endpoint} in your environment.`,
      'Copy CLI variables');
    if (pick) await vscode.env.clipboard.writeText(cli);
  }

  ctx.subscriptions.push(
    bar, out,
    vscode.commands.registerCommand('tallyscope.startReceiver', () => startReceiver()),
    vscode.commands.registerCommand('tallyscope.configureCopilot', configureCopilot),
    vscode.workspace.onDidChangeConfiguration((e) => { if (e.affectsConfiguration('tallyscope.copilotFile')) startReceiver(true); }),
    vscode.commands.registerCommand('tallyscope.openDashboard', openDashboard),
    { dispose: () => panel?.dispose() },
    vscode.commands.registerCommand('tallyscope.showSummary', async () => {
      refresh();
      const s = ledger.summary();
      const up = await receiverUp();
      out.clear();
      out.appendLine(`Receiver: ${up ? 'running' : 'NOT running (run "Tallyscope AI: Start receiver")'} on port ${port()}   File: ${dataFile()}`);
      out.appendLine(`All time: ${s.total.requests} requests, ${s.total.errors} failed attempts (not counted), in ${s.total.inputTokens}, out ${s.total.outputTokens}, cache-read ${s.total.cacheReadTokens} (${(s.total.cacheHitRatio * 100).toFixed(1)}% of prompt)`);
      const names = { 'claude-code': 'Claude Code', copilot: 'GitHub Copilot' };
      for (const [src, v] of Object.entries(s.bySource))
        out.appendLine(`  ${names[src] ?? src}: ${v.requests} requests, ` + (src === 'copilot' ? `${v.aiCredits.toFixed(2)} AI Credits (as reported by Copilot)` : `cost $${v.costUsd.toFixed(4)} (as reported by Claude Code)`));
      out.appendLine('\nBy model:');
      for (const [m, v] of Object.entries(s.byModel)) out.appendLine(`  ${m}: ${v.requests} req, in ${v.inputTokens}, out ${v.outputTokens}, ` + (v.aiCreditsReported ? `${v.aiCredits.toFixed(2)} AI Credits` : `$${v.costUsd.toFixed(4)}`));
      out.appendLine('\nBy query source (helper calls are included in the totals):');
      for (const [q, v] of Object.entries(s.byQuerySource)) out.appendLine(`  ${q}: ${v.requests} req` + (v.costReported ? `, $${v.costUsd.toFixed(4)}` : '') + (v.aiCreditsReported ? `, ${v.aiCredits.toFixed(2)} AI Credits` : ''));
      out.appendLine('\nRecent:');
      for (const e of ledger.recent(10)) out.appendLine(`  ${new Date(e.tsMs ?? 0).toLocaleTimeString()}  ${e.source === 'copilot' ? 'Copilot' : 'Claude'}  ${e.model}  ${e.querySource ?? ''}  in ${e.inputTokens}  out ${e.outputTokens}`);
      out.show(true);
    }),
  );
  if (cfg().get('autostart')) startReceiver(true);
  refresh();
  const timer = setInterval(refresh, 5000);
  ctx.subscriptions.push({ dispose: () => clearInterval(timer) });
}
module.exports = { activate, deactivate() {} };

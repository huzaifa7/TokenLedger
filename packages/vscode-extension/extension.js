'use strict';
const vscode = require('vscode');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { getHtml } = require('./dashboard');
const { Ledger, FileTailer, defaultDataFile, buildDashboard } = require('@tokenledger/core');

const fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n));
const cfg = () => vscode.workspace.getConfiguration('tokenledger');

function activate(ctx) {
  const ledger = new Ledger();
  const out = vscode.window.createOutputChannel('TokenLedger');
  const bar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  bar.command = 'tokenledger.openDashboard';
  bar.show();
  let tailer;
  let panel; // the dashboard webview, at most one
  let dashRange = 'today'; // today | 7d | 30d, chosen on the page

  const dataFile = () => cfg().get('file') || defaultDataFile();
  const port = () => cfg().get('port') || 4318;
  const startOfToday = () => new Date().setHours(0, 0, 0, 0);

  function refresh() {
    const f = dataFile();
    if (!tailer || tailer.path !== f) tailer = new FileTailer(f, ledger);
    tailer.poll();
    const t = ledger.summary((e) => (e.tsMs ?? 0) >= startOfToday()).total;
    bar.text = `$(pulse) $${t.costUsd.toFixed(2)} · ${t.requests} req`;
    bar.tooltip = `Today, Claude Code telemetry from ${f}. Cost is as reported by Claude Code. Click to open the dashboard.`;
    postData();
  }

  function postData() {
    if (!panel) return;
    panel.webview.postMessage({ type: 'data', data: buildDashboard([...ledger.events.values()], { range: dashRange, now: Date.now() }) });
  }

  function openDashboard() {
    if (panel) { panel.reveal(); return; }
    const media = vscode.Uri.joinPath(ctx.extensionUri, 'media');
    panel = vscode.window.createWebviewPanel('tokenledger.dashboard', 'TokenLedger', vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [media] });
    const uri = (f) => panel.webview.asWebviewUri(vscode.Uri.joinPath(media, f)).toString();
    panel.webview.html = getHtml({ nonce: crypto.randomBytes(16).toString('hex'), cspSource: panel.webview.cspSource, cssUri: uri('dashboard.css'), jsUri: uri('dashboard.js') });
    panel.webview.onDidReceiveMessage((m) => {
      if (m?.type === 'ready' || m?.type === 'range') {
        const r = m.type === 'range' ? m.value : m.range;
        if (['today', '7d', '30d'].includes(r)) dashRange = r;
        refresh(); // also posts fresh data for the chosen range
      }
    });
    panel.onDidDispose(() => { panel = undefined; });
  }

  async function receiverUp() {
    try { return (await fetch(`http://127.0.0.1:${port()}/health`, { signal: AbortSignal.timeout(1500) })).ok; } catch { return false; }
  }

  // quiet = started automatically on activation: say nothing unless it fails.
  async function startReceiver(quiet = false) {
    if (await receiverUp()) { if (!quiet) vscode.window.showInformationMessage(`TokenLedger: receiver already running on port ${port()}.`); return; }
    const bin = require.resolve('@tokenledger/core/bin/tokenledger.js');
    // Detached so it keeps collecting after this window closes. Needs `node` on PATH.
    const child = spawn('node', [bin, 'serve', String(port())], { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, TOKENLEDGER_FILE: dataFile() } });
    child.on('error', (e) => vscode.window.showErrorMessage(`TokenLedger: could not start receiver (${e.message}). Is node on PATH?`));
    child.unref();
    await new Promise((r) => setTimeout(r, 800));
    if (await receiverUp()) { if (!quiet) vscode.window.showInformationMessage(`TokenLedger: receiver started on port ${port()}. Claude Code needs CLAUDE_CODE_ENABLE_TELEMETRY=1, OTEL_LOGS_EXPORTER=otlp, OTEL_EXPORTER_OTLP_PROTOCOL=http/json, OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:${port()}.`); }
    else vscode.window.showErrorMessage(`TokenLedger: receiver did not start on port ${port()}. Run "TokenLedger: Start receiver" to see the error.`);
  }

  ctx.subscriptions.push(
    bar, out,
    vscode.commands.registerCommand('tokenledger.startReceiver', () => startReceiver()),
    vscode.commands.registerCommand('tokenledger.openDashboard', openDashboard),
    { dispose: () => panel?.dispose() },
    vscode.commands.registerCommand('tokenledger.showSummary', async () => {
      refresh();
      const s = ledger.summary();
      const up = await receiverUp();
      out.clear();
      out.appendLine(`Receiver: ${up ? 'running' : 'NOT running (run "TokenLedger: Start receiver")'} on port ${port()}   File: ${dataFile()}`);
      out.appendLine(`All time: ${s.total.requests} requests, ${s.total.errors} failed attempts (not counted), in ${s.total.inputTokens}, out ${s.total.outputTokens}, cache-read ${s.total.cacheReadTokens} (${(s.total.cacheHitRatio * 100).toFixed(1)}% of prompt), cost $${s.total.costUsd.toFixed(4)}`);
      out.appendLine('\nBy model:');
      for (const [m, v] of Object.entries(s.byModel)) out.appendLine(`  ${m}: ${v.requests} req, in ${v.inputTokens}, out ${v.outputTokens}, $${v.costUsd.toFixed(4)}`);
      out.appendLine('\nBy query source (helper calls are included in the totals):');
      for (const [q, v] of Object.entries(s.byQuerySource)) out.appendLine(`  ${q}: ${v.requests} req, $${v.costUsd.toFixed(4)}`);
      out.appendLine('\nRecent:');
      for (const e of ledger.recent(10)) out.appendLine(`  ${new Date(e.tsMs ?? 0).toLocaleTimeString()}  ${e.model}  ${e.querySource ?? ''}  in ${e.inputTokens}  out ${e.outputTokens}`);
      out.show(true);
    }),
  );
  if (cfg().get('autostart')) startReceiver(true);
  refresh();
  const timer = setInterval(refresh, 5000);
  ctx.subscriptions.push({ dispose: () => clearInterval(timer) });
}
module.exports = { activate, deactivate() {} };

'use strict';

function emptyTotals() {
  return { requests: 0, errors: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, costUsd: 0, costReported: 0, promptTokens: 0 };
}
function add(t, e) {
  if (e.kind === 'error') { t.errors++; return; } // failed attempts: no tokens, not counted as requests
  t.requests++;
  t.inputTokens += e.inputTokens;
  t.outputTokens += e.outputTokens;
  t.cacheReadTokens += e.cacheReadTokens;
  t.cacheWriteTokens += e.cacheWriteTokens;
  t.promptTokens += e.inputTokens + e.cacheReadTokens + e.cacheWriteTokens; // Claude input excludes cache
  if (e.costUsd !== undefined) { t.costUsd += e.costUsd; t.costReported++; }
}
const day = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : 'unknown');

/** De-dupes by request id so re-reading a file is idempotent. */
class Ledger {
  constructor() { this.events = new Map(); }
  has(id) { return this.events.has(id); }
  add(e) { if (e.id) this.events.set(e.id, e); else this.events.set(Symbol(), e); }
  summary(filter = () => true) {
    const total = emptyTotals(), byModel = {}, byDay = {}, bySession = {}, byQuerySource = {}, byTool = {};
    for (const e of this.events.values()) {
      if (!filter(e)) continue;
      if (e.kind === 'tool') { // tool calls are their own series: never requests, tokens or cost
        const t = (byTool[e.tool ?? 'unknown'] ??= { calls: 0, failures: 0, durationMs: 0 });
        t.calls++; if (!e.success) t.failures++; t.durationMs += e.durationMs ?? 0;
        continue;
      }
      add(total, e);
      add((byModel[e.model ?? 'unknown'] ??= emptyTotals()), e);
      add((byDay[day(e.tsMs)] ??= emptyTotals()), e);
      add((bySession[e.sessionId ?? 'unknown'] ??= emptyTotals()), e);
      add((byQuerySource[e.querySource ?? "unknown"] ??= emptyTotals()), e);
    }
    for (const t of [total, ...Object.values(byModel), ...Object.values(byQuerySource)]) t.cacheHitRatio = t.promptTokens ? t.cacheReadTokens / t.promptTokens : 0;
    return { total, byModel, byDay, bySession, byQuerySource, byTool };
  }
  recent(n = 10) {
    return [...this.events.values()].filter((e) => e.kind !== 'tool' && e.kind !== 'error').sort((a, b) => (b.tsMs ?? 0) - (a.tsMs ?? 0)).slice(0, n);
  }
}
module.exports = { Ledger };

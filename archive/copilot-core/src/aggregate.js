'use strict';

function emptyTotals() {
  return { requests: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0, nanoAiu: 0, nanoAiuReported: 0, costUsd: 0, costReported: 0, promptTokens: 0 };
}
function add(t, e) {
  t.requests++;
  t.inputTokens += e.inputTokens;
  t.outputTokens += e.outputTokens;
  t.cacheReadTokens += e.cacheReadTokens;
  t.cacheWriteTokens += e.cacheWriteTokens;
  t.reasoningTokens += e.reasoningTokens;
  // Copilot input includes cached tokens; Claude Code input excludes them.
  t.promptTokens += e.inputIncludesCache === false ? e.inputTokens + e.cacheReadTokens + e.cacheWriteTokens : e.inputTokens;
  if (e.costUsd !== undefined) { t.costUsd += e.costUsd; t.costReported++; }
  if (e.nanoAiu !== undefined) { t.nanoAiu += e.nanoAiu; t.nanoAiuReported++; }
}
const day = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : 'unknown');

/** De-dupes by span id so re-reading a file is idempotent. */
class Ledger {
  constructor() { this.events = new Map(); }
  add(e) { if (e.id) this.events.set(e.id, e); else this.events.set(Symbol(), e); }
  summary(filter = () => true) {
    const total = emptyTotals(), byModel = {}, byDay = {}, bySession = {}, byRepo = {}, byQuerySource = {};
    for (const e of this.events.values()) {
      if (!filter(e)) continue;
      add(total, e);
      add((byModel[e.model ?? 'unknown'] ??= emptyTotals()), e);
      add((byDay[day(e.tsMs)] ??= emptyTotals()), e);
      add((bySession[e.sessionId ?? 'unknown'] ??= emptyTotals()), e);
      add((byQuerySource[e.querySource ?? "unknown"] ??= emptyTotals()), e);
      add((byRepo[e.repo ?? 'unknown'] ??= emptyTotals()), e);
    }
    for (const t of [total, ...Object.values(byModel), ...Object.values(byQuerySource)]) t.cacheHitRatio = t.promptTokens ? t.cacheReadTokens / t.promptTokens : 0;
    return { total, byModel, byDay, bySession, byRepo, byQuerySource };
  }
  recent(n = 10) {
    return [...this.events.values()].sort((a, b) => (b.tsMs ?? 0) - (a.tsMs ?? 0)).slice(0, n);
  }
}
module.exports = { Ledger };

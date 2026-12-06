'use strict';
// One entry point for every OTLP-JSON / JSONL payload: spans (Copilot) and log records (Claude Code).
// Only whitelisted usage fields are copied out; identity and prompt/response content are never kept.
const { parseLine, attrsToObject, toMs } = require('./parse');
const { toUsageEvent } = require('./normalize');

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Claude Code `claude_code.api_request` log event -> UsageEvent. Input EXCLUDES cache tokens. */
function logToUsageEvent(a, resource, tsNano) {
  const name = String(a['event.name'] ?? '').replace(/^claude_code\./, '');
  if (name !== 'api_request') return null;
  const id = a['request_id'] ?? a['client_request_id'];
  return {
    id,
    source: 'claude-code',
    tsMs: toMs(tsNano) ?? Date.parse(a['event.timestamp']) ?? undefined,
    durationMs: typeof a['duration_ms'] === 'number' ? a['duration_ms'] : undefined,
    sessionId: a['session.id'],
    model: a['model'],
    requestedModel: a['model'],
    inputTokens: num(a['input_tokens']),
    outputTokens: num(a['output_tokens']),
    cacheReadTokens: num(a['cache_read_tokens']),
    cacheWriteTokens: num(a['cache_creation_tokens']),
    reasoningTokens: 0,
    inputIncludesCache: false,
    costUsd: typeof a['cost_usd'] === 'number' ? a['cost_usd'] : undefined,
    querySource: a['query_source'], // main | sdk | auxiliary | generate_session_title ...
    error: undefined,
  };
}

/** @returns {object[]} UsageEvents found in one JSON document (a JSONL line or an OTLP request body). */
function extractUsageEvents(text) {
  const t = text.trim();
  if (!t) return [];
  let obj;
  try { obj = JSON.parse(t); } catch { return []; }
  const out = [];
  if (Array.isArray(obj.resourceLogs)) {
    for (const rl of obj.resourceLogs) {
      const resource = attrsToObject(rl.resource?.attributes);
      for (const sl of rl.scopeLogs || [])
        for (const r of sl.logRecords || []) {
          const a = attrsToObject(r.attributes);
          if (a['event.name'] === undefined && r.body?.stringValue) a['event.name'] = r.body.stringValue;
          const e = logToUsageEvent(a, resource, r.timeUnixNano);
          if (e) out.push(e);
        }
    }
    return out;
  }
  for (const s of parseLine(t)) {
    const e = toUsageEvent(s);
    if (e) out.push(e);
  }
  return out;
}

module.exports = { extractUsageEvents, logToUsageEvent };

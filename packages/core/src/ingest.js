'use strict';
// One entry point for every OTLP-JSON / JSONL payload. Only Claude Code log records are understood.
// Only whitelisted usage fields are copied out; identity and prompt/response content are never kept.
const { attrsToObject, toMs } = require('./parse');

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/**
 * `api_request` (success, carries tokens) and `api_error` (failed attempt, no tokens) -> UsageEvent.
 * Input EXCLUDES cache tokens. Errors are keyed per attempt so retries of one request stay distinct.
 */
function logToUsageEvent(a, resource, tsNano) {
  const name = String(a['event.name'] ?? '').replace(/^claude_code\./, '');
  if (name === 'api_error') {
    if (!a['request_id']) return null;
    return {
      kind: 'error',
      id: `${a['request_id']}#${a['attempt'] ?? 0}`,
      tsMs: toMs(tsNano) ?? Date.parse(a['event.timestamp']) ?? undefined,
      durationMs: typeof a['duration_ms'] === 'number' ? a['duration_ms'] : undefined,
      sessionId: a['session.id'],
      model: a['model'],
      statusCode: typeof a['status_code'] === 'number' ? a['status_code'] : undefined,
      error: a['error'],
      querySource: a['query_source'],
    };
  }
  if (name !== 'api_request') return null;
  const id = a['request_id'] ?? a['client_request_id'];
  return {
    kind: 'request',
    id,
    tsMs: toMs(tsNano) ?? Date.parse(a['event.timestamp']) ?? undefined,
    durationMs: typeof a['duration_ms'] === 'number' ? a['duration_ms'] : undefined,
    sessionId: a['session.id'],
    model: a['model'],
    requestedModel: a['model'],
    inputTokens: num(a['input_tokens']),
    outputTokens: num(a['output_tokens']),
    cacheReadTokens: num(a['cache_read_tokens']),
    cacheWriteTokens: num(a['cache_creation_tokens']),
    costUsd: typeof a['cost_usd'] === 'number' ? a['cost_usd'] : undefined,
    querySource: a['query_source'], // main | sdk | auxiliary | generate_session_title ...
  };
}

/** @returns {object[]} UsageEvents found in one JSON document (a JSONL line or an OTLP logs request body). */
function extractUsageEvents(text) {
  const t = text.trim();
  if (!t) return [];
  let obj;
  try { obj = JSON.parse(t); } catch { return []; }
  if (obj.tokenledger === 1 && obj.event && obj.event.id) return [obj.event]; // line written by store.js
  const out = [];
  if (Array.isArray(obj.resourceLogs)) {
    for (const rl of obj.resourceLogs) {
      const resource = attrsToObject(rl.resource?.attributes);
      for (const sl of rl.scopeLogs || [])
        for (const r of sl.logRecords || []) {
          const a = attrsToObject(r.attributes);
          if (a['event.name'] === undefined && r.body?.stringValue) a['event.name'] = r.body.stringValue;
          const e = logToUsageEvent(a, resource, r.timeUnixNano);
          if (e && e.id !== undefined) out.push(e); // no id = cannot de-dupe, so skip
        }
    }
    return out;
  }
  return out;
}

module.exports = { extractUsageEvents, logToUsageEvent };

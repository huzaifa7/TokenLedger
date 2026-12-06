'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { parseLine, toUsageEvent, Ledger, FileTailer } = require('../src');

// SYNTHETIC fixtures: record shape is a guess until checked against a real Copilot file.
const attrs = { 'gen_ai.operation.name': 'chat', 'gen_ai.request.model': 'gpt-4o', 'gen_ai.response.model': 'gpt-4o-2024',
  'gen_ai.usage.input_tokens': 1000, 'gen_ai.usage.output_tokens': 50, 'gen_ai.usage.cache_read.input_tokens': 400, 'gen_ai.conversation.id': 's1' };
const sdkSpan = { name: 'chat gpt-4o', spanId: 'a1', traceId: 't', startTime: [1700000000, 0], endTime: [1700000001, 0], attributes: attrs };
const otlp = { resourceSpans: [{ resource: { attributes: [] }, scopeSpans: [{ spans: [{
  name: 'chat gpt-4o', spanId: 'a2', traceId: 't', startTimeUnixNano: '1700000000000000000', endTimeUnixNano: '1700000001000000000',
  attributes: [{ key: 'gen_ai.operation.name', value: { stringValue: 'chat' } }, { key: 'gen_ai.usage.input_tokens', value: { intValue: '7' } },
    { key: 'github.copilot.nano_aiu', value: { intValue: '2500000000' } }] }] }] }] };

test('SDK-style span', () => {
  const e = toUsageEvent(parseLine(JSON.stringify(sdkSpan))[0]);
  assert.equal(e.inputTokens, 1000); assert.equal(e.model, 'gpt-4o-2024'); assert.equal(e.durationMs, 1000); assert.equal(e.nanoAiu, undefined);
});
test('OTLP-JSON span, int64 as string, reported AIU', () => {
  const e = toUsageEvent(parseLine(JSON.stringify(otlp))[0]);
  assert.equal(e.inputTokens, 7); assert.equal(e.nanoAiu, 2.5e9);
});
test('non-span and garbage lines are ignored', () => {
  assert.deepEqual(parseLine('not json'), []);
  assert.deepEqual(parseLine('{"resourceMetrics":[]}'), []);
  assert.equal(toUsageEvent(parseLine('{"name":"execute_tool x","attributes":{}}')[0]), null);
});
test('tailer is incremental, tolerates partial lines, and de-dupes', () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tl-')), 'o.jsonl');
  const line = JSON.stringify(sdkSpan);
  fs.writeFileSync(f, line + '\n' + line.slice(0, 20));
  const l = new Ledger(), t = new FileTailer(f, l);
  assert.equal(t.poll(), 1);
  fs.appendFileSync(f, line.slice(20) + '\n');
  assert.equal(t.poll(), 1);
  assert.equal(l.summary().total.requests, 1); // same span id
  assert.equal(l.summary().total.cacheHitRatio, 0.4);
});

test('OTLP receiver ingests JSON traces, rejects protobuf, de-dupes', async () => {
  const { startReceiver } = require('../src');
  const l = new Ledger();
  const r = await startReceiver(l, { port: 0 });
  const url = `http://127.0.0.1:${r.port}/v1/traces`;
  try {
    const post = (body, type = 'application/json') => fetch(url, { method: 'POST', headers: { 'content-type': type }, body });
    assert.equal((await post(JSON.stringify(otlp))).status, 200);
    assert.equal((await post(JSON.stringify(otlp))).status, 200);
    assert.equal(l.summary().total.requests, 1);
    assert.equal(l.summary().total.nanoAiu, 2.5e9);
    assert.equal((await post('x', 'application/x-protobuf')).status, 415);
    assert.equal((await post('{bad')).status, 400);
    assert.equal((await fetch(`http://127.0.0.1:${r.port}/nope`)).status, 404);
  } finally { await r.close(); }
});

// Shape captured from a real Claude Code 2.1.337 session (2026-12-06); identity fields removed, ids made up.
const cc = (o) => ({ resourceLogs: [{ resource: { attributes: [] }, scopeLogs: [{ logRecords: [{
  timeUnixNano: '1796578375652000000', body: { stringValue: 'claude_code.api_request' },
  attributes: Object.entries({ 'event.name': 'api_request', 'session.id': 'sess-1', model: 'claude-sonnet-5-5', input_tokens: 2, output_tokens: 743,
    cache_read_tokens: 62088, cache_creation_tokens: 1176, cost_usd: 0.0183468, duration_ms: 7363, request_id: 'req_1', query_source: 'sdk', ...o })
    .map(([key, v]) => ({ key, value: typeof v === 'string' ? { stringValue: v } : Number.isInteger(v) ? { intValue: v } : { doubleValue: v } })) }] }] }] });

test('Claude Code api_request log: tokens, cost, query_source, cache ratio excludes-cache semantics', () => {
  const { extractUsageEvents } = require('../src');
  const l = new Ledger();
  for (const body of [cc({}), cc({}), cc({ request_id: 'req_2', model: 'claude-haiku-5-5', input_tokens: 1182, output_tokens: 16, cache_read_tokens: 0, cache_creation_tokens: 0, cost_usd: 0.0001262, query_source: 'generate_session_title' })])
    for (const e of extractUsageEvents(JSON.stringify(body))) l.add(e);
  const s = l.summary();
  assert.equal(s.total.requests, 2); // req_1 retried -> de-duped
  assert.equal(s.byQuerySource.sdk.cacheReadTokens, 62088);
  assert.equal(s.byQuerySource.generate_session_title.inputTokens, 1182);
  assert.ok(Math.abs(s.total.costUsd - 0.0184730) < 1e-9);
  assert.ok(Math.abs(s.byQuerySource.sdk.cacheHitRatio - 62088 / (2 + 62088 + 1176)) < 1e-9);
  assert.equal(s.total.nanoAiuReported, 0);
  assert.equal(JSON.stringify([...l.events.values()]).includes('@'), false); // no identity leaks
});
test('receiver accepts Claude Code logs on /v1/logs and ignores other log events and metrics', async () => {
  const { startReceiver } = require('../src');
  const l = new Ledger(), r = await startReceiver(l, { port: 0 });
  const post = (p, b) => fetch(`http://127.0.0.1:${r.port}${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  try {
    assert.equal((await post('/v1/logs', cc({}))).status, 200);
    assert.equal((await post('/v1/logs', cc({ 'event.name': 'user_prompt', request_id: 'x' }))).status, 200);
    assert.equal((await post('/v1/metrics', { resourceMetrics: [] })).status, 200);
    assert.equal(l.summary().total.requests, 1);
  } finally { await r.close(); }
});

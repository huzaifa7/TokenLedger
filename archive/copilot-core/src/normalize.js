'use strict';
// Turns spans into UsageEvents. Attribute names are taken from the VS Code and
// GitHub OTel reference pages; the two differ for cache writes, so both are read.

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const first = (a, ...keys) => { for (const k of keys) if (a[k] !== undefined) return a[k]; };

/** @returns {import('./types').UsageEvent|null} only for LLM `chat` spans */
function toUsageEvent(span) {
  const a = span.attrs;
  const op = a['gen_ai.operation.name'] ?? (span.name.startsWith('chat') ? 'chat' : undefined);
  if (op !== 'chat') return null;
  return {
    id: span.spanId,
    source: 'copilot',
    inputIncludesCache: true,
    traceId: span.traceId,
    parentSpanId: span.parentSpanId,
    tsMs: span.endMs ?? span.startMs,
    durationMs: span.endMs && span.startMs ? span.endMs - span.startMs : undefined,
    sessionId: first(a, 'gen_ai.conversation.id') ?? span.resource['session.id'],
    requestedModel: a['gen_ai.request.model'],
    model: a['gen_ai.response.model'] ?? a['gen_ai.request.model'],
    inputTokens: num(a['gen_ai.usage.input_tokens']),
    outputTokens: num(a['gen_ai.usage.output_tokens']),
    cacheReadTokens: num(a['gen_ai.usage.cache_read.input_tokens']),
    cacheWriteTokens: num(first(a, 'gen_ai.usage.cache_write.input_tokens', 'gen_ai.usage.cache_creation.input_tokens')),
    reasoningTokens: num(first(a, 'gen_ai.usage.reasoning.output_tokens', 'gen_ai.usage.reasoning_tokens')),
    // Reported credits, GitHub runtime only. Never estimated. Undefined when absent.
    nanoAiu: typeof a['github.copilot.nano_aiu'] === 'number' ? a['github.copilot.nano_aiu'] : undefined,
    repo: first(a, 'github.copilot.git.repository', 'copilot_chat.repo.remote_url'),
    error: a['error.type'],
  };
}

function toToolEvent(span) {
  const a = span.attrs;
  if ((a['gen_ai.operation.name'] ?? (span.name.startsWith('execute_tool') ? 'execute_tool' : '')) !== 'execute_tool') return null;
  return {
    id: span.spanId,
    parentSpanId: span.parentSpanId,
    tool: a['gen_ai.tool.name'] ?? span.name.replace(/^execute_tool\s*/, ''),
    durationMs: span.endMs && span.startMs ? span.endMs - span.startMs : undefined,
    error: a['error.type'],
  };
}

module.exports = { toUsageEvent, toToolEvent };

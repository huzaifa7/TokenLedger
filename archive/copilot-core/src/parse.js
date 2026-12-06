'use strict';
// Parses one JSONL line from the Copilot OTel file exporter into normalised spans.
// The docs only say "JSON lines" and give no sample record, so this accepts:
//   1. OTLP-JSON  { resourceSpans: [{ scopeSpans: [{ spans: [...] }] }] }
//   2. OTel SDK console-style span { name, attributes: {k:v}, ... }
//   3. a bare span with OTLP attribute arrays [{key, value:{intValue}}]
// Anything that is not a span (metrics, logs) yields [].

function anyValue(v) {
  if (v === null || typeof v !== 'object') return v;
  if ('stringValue' in v) return v.stringValue;
  if ('intValue' in v) return Number(v.intValue); // OTLP-JSON encodes int64 as string
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('boolValue' in v) return v.boolValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(anyValue);
  return v;
}

function attrsToObject(a) {
  if (!a) return {};
  if (Array.isArray(a)) {
    const o = {};
    for (const kv of a) if (kv && kv.key) o[kv.key] = anyValue(kv.value);
    return o;
  }
  return { ...a };
}

// Times may be ns strings (OTLP), [sec, nanos] (SDK hrtime) or ms numbers.
function toMs(t) {
  if (t == null) return undefined;
  if (Array.isArray(t)) return t[0] * 1000 + t[1] / 1e6;
  const n = Number(t);
  if (!Number.isFinite(n)) return undefined;
  if (n > 1e17) return n / 1e6; // ns
  if (n > 1e14) return n / 1e3; // us
  return n;
}

function normaliseSpan(s, resource = {}) {
  if (!s || typeof s.name !== 'string') return null;
  const ctx = typeof s.spanContext === 'function' ? s.spanContext() : s.spanContext || {};
  return {
    name: s.name,
    traceId: s.traceId || ctx.traceId,
    spanId: s.spanId || ctx.spanId || s.id,
    parentSpanId: s.parentSpanId || s.parentSpanContext?.spanId || s.parentId || undefined,
    startMs: toMs(s.startTimeUnixNano ?? s.startTime),
    endMs: toMs(s.endTimeUnixNano ?? s.endTime),
    attrs: attrsToObject(s.attributes),
    resource: attrsToObject(s.resource?.attributes ?? resource),
  };
}

function parseLine(line) {
  const t = line.trim();
  if (!t) return [];
  let obj;
  try { obj = JSON.parse(t); } catch { return []; }
  const out = [];
  if (Array.isArray(obj.resourceSpans)) {
    for (const rs of obj.resourceSpans) {
      const resource = attrsToObject(rs.resource?.attributes);
      for (const ss of rs.scopeSpans || rs.instrumentationLibrarySpans || [])
        for (const sp of ss.spans || []) {
          const n = normaliseSpan(sp, resource);
          if (n) out.push(n);
        }
    }
    return out;
  }
  const n = normaliseSpan(obj);
  return n ? [n] : [];
}

module.exports = { parseLine, attrsToObject, toMs };

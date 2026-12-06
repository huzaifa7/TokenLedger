'use strict';
// OTLP-JSON value helpers shared by the ingest layer.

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
  const o = {};
  if (Array.isArray(a)) for (const kv of a) if (kv && kv.key) o[kv.key] = anyValue(kv.value);
  return o;
}

// OTLP times are ns strings; also tolerates us/ms numbers.
function toMs(t) {
  if (t == null) return undefined;
  const n = Number(t);
  if (!Number.isFinite(n)) return undefined;
  if (n > 1e17) return n / 1e6; // ns
  if (n > 1e14) return n / 1e3; // us
  return n;
}

module.exports = { attrsToObject, toMs };

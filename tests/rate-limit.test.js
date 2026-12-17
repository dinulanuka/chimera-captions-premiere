const test = require('node:test'), assert = require('node:assert/strict');
const { RequestGate, retryInfo } = require('../src/request-gate');
const { Gemini } = require('../src/gemini');
function setup(responses) {
  let clock = 100000, calls = 0; const starts = [], waits = [];
  const gate = new RequestGate({ now: () => clock, sleep: async ms => { waits.push(ms); clock += ms; } });
  const client = new Gemini('secret', async () => { starts.push(clock); return responses[Math.min(calls++, responses.length - 1)]; }, { gate, random: () => 0 });
  return { client, gate, starts, waits, calls: () => calls };
}
const ok = { status: 200, headers: {}, text: '{}' };
const failure = (status, details = [], headers = {}) => ({ status, headers, text: JSON.stringify({ error: { details } }) });
test('requests are serial with two seconds between completion and next start', async () => {
  const f = setup([ok]); await Promise.all([f.client.api('/a'), f.client.api('/b'), f.client.api('/c')]);
  assert.deepEqual(f.starts, [100000, 102000, 104000]);
});
test('429 honors RetryInfo and Retry-After, including waits beyond the old 20s cap', async () => {
  const f = setup([failure(429, [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '45.5s' }], { 'retry-after': '30' }), ok]);
  await f.client.api('/a'); assert.deepEqual(f.waits, [45500]); assert.equal(f.calls(), 2);
});
test('retry date is understood and malformed response bodies are safe', () => {
  assert.equal(retryInfo(failure(503, [], { 'retry-after': 'Wed, 01 Jan 2025 00:01:00 GMT' }), Date.parse('2025-01-01T00:00:00Z')).wait, 60000);
  assert.deepEqual(retryInfo({ text: 'not JSON', headers: { 'retry-after': 'invalid' } }), { wait: 0, daily: false, unavailable: false });
});
test('503 uses exponential backoff and stops after three attempts', async () => {
  const f = setup([failure(503)]); await assert.rejects(f.client.api('/a'), /overloaded/); assert.equal(f.calls(), 3); assert.deepEqual(f.waits, [2000, 4000]);
});
test('daily and zero-quota limits stop immediately without wasting retries', async () => {
  for (const violation of [{ quotaId: 'GenerateRequestsPerDay' }, { quotaValue: '0' }]) {
    const f = setup([failure(429, [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [violation] }])]);
    await assert.rejects(f.client.api('/a'), /quota/i); assert.equal(f.calls(), 1); assert.deepEqual(f.waits, []);
  }
});
test('long server cooldown fails clearly and prevents immediate new attempts', async () => {
  const f = setup([failure(429, [], { 'retry-after': '300' })]);
  await assert.rejects(f.client.api('/a'), /300 seconds/); await assert.rejects(f.client.api('/a'), /longer cooldown/); assert.equal(f.calls(), 1);
});
test('cancel during backoff prevents another request', async () => {
  const controller = new AbortController(); let calls = 0;
  const gate = new RequestGate({ now: () => 1000, sleep: async () => { controller.abort(); } });
  const client = new Gemini('secret', async () => { calls++; return failure(429); }, { gate, random: () => 0 });
  await assert.rejects(client.api('/a', undefined, controller.signal), /Cancelled/); assert.equal(calls, 1);
});
test('separate provider instances share an injected queue and cancelled calls do not poison it', async () => {
  const f = setup([ok]), controller = new AbortController(); controller.abort();
  await assert.rejects(f.client.api('/a', undefined, controller.signal), /Cancelled/);
  await f.client.api('/b');
  const second = new Gemini('secret', async () => ok, { gate: f.gate }); await second.api('/c'); assert.deepEqual(f.waits, [2000]);
});

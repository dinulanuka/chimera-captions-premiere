'use strict';
function cancelled(signal) { if (signal && signal.aborted) throw new Error('Cancelled.'); }
function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    cancelled(signal);
    const done = () => { if (signal) signal.removeEventListener('abort', abort); resolve(); };
    const timer = setTimeout(done, ms);
    const abort = () => { clearTimeout(timer); signal.removeEventListener('abort', abort); reject(new Error('Cancelled.')); };
    if (signal) signal.addEventListener('abort', abort, { once: true });
  });
}
class RequestGate {
  constructor({ now = Date.now, sleep = pause, gap = 2000 } = {}) { this.now = now; this.sleep = sleep; this.gap = gap; this.next = 0; this.tail = Promise.resolve(); }
  defer(ms) { this.next = Math.max(this.next, this.now() + ms); }
  run(work, signal, onWait = () => {}) {
    const task = this.tail.then(async () => {
      cancelled(signal);
      const wait = Math.max(0, this.next - this.now());
      if (wait > 120000) throw new Error('Gemini requested a longer cooldown. Try again in ' + Math.ceil(wait / 1000) + ' seconds.');
      if (wait) { onWait('Waiting ' + Math.ceil(wait / 1000) + ' seconds before the next Gemini request…'); await this.sleep(wait, signal); }
      cancelled(signal);
      try { return await work(); } finally { this.defer(this.gap); }
    });
    this.tail = task.catch(() => {});
    if (!signal) return task;
    return new Promise((resolve, reject) => {
      const abort = () => reject(new Error('Cancelled.'));
      if (signal.aborted) abort(); else signal.addEventListener('abort', abort, { once: true });
      task.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    });
  }
}
function retryInfo(response, now = Date.now()) {
  let details = [];
  try { const data = JSON.parse(response.text); if (data.error && Array.isArray(data.error.details)) details = data.error.details; } catch (_) {}
  const header = (response.headers || {})['retry-after'];
  let wait = 0;
  if (header !== undefined) { const seconds = Number(header); wait = Number.isFinite(seconds) ? Math.max(0, seconds * 1000) : Math.max(0, Date.parse(header) - now) || 0; }
  let daily = false, unavailable = false;
  for (const detail of details) {
    if (!detail || typeof detail !== 'object') continue;
    if (String(detail['@type']).endsWith('/google.rpc.RetryInfo') && typeof detail.retryDelay === 'string') {
      const match = detail.retryDelay.match(/^(\d+(?:\.\d+)?)s$/); if (match) wait = Math.max(wait, Number(match[1]) * 1000);
    }
    if (String(detail['@type']).endsWith('/google.rpc.QuotaFailure') && Array.isArray(detail.violations)) {
      detail.violations.forEach(v => { if (!v) return; if (/perday|per_day|daily/i.test(String(v.quotaId) + ' ' + String(v.quotaMetric))) daily = true; if (v.quotaValue === 0 || v.quotaValue === '0') unavailable = true; });
    }
  }
  return { wait, daily, unavailable };
}
module.exports = { RequestGate, retryInfo };

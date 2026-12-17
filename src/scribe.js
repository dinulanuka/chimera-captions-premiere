'use strict';
const crypto = require('crypto'), Core = require('./core'), Wav = require('./wav');
const url = 'https://api.elevenlabs.io/v1/speech-to-text';
function request(headers, body, signal) {
  return new Promise((resolve, reject) => {
    const req = require('https').request(url, { method: 'POST', headers }, res => {
      const parts = []; let size = 0;
      res.on('data', data => {
        size += data.length;
        if (size > 8000000) res.destroy(Error('Scribe response too large.'));
        else parts.push(data);
      });
      res.on('error', reject);
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(Error('ElevenLabs HTTP ' + res.statusCode + '. Check Speech to Text permissions, credits and limits.'));
        try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8'))); }
        catch (_) { reject(Error('Invalid Scribe response.')); }
      });
    });
    const abort = () => req.destroy(Error('Cancelled.'));
    req.on('error', reject);
    req.on('close', () => signal.removeEventListener('abort', abort));
    signal.addEventListener('abort', abort, { once: true });
    req.setTimeout(180000, () => req.destroy(Error('Scribe timed out. Check usage before retrying.')));
    req.end(body);
  });
}
function cues(data, duration) {
  if (!Array.isArray(data.words)) throw Error('Missing Scribe word timings.');
  const rows = []; let words = [];
  function finish() {
    if (words.length) rows.push({ start: words[0].start, end: words[words.length - 1].end, words, text: words.map(w => w.text).join(' ') });
    words = [];
  }
  for (const w of data.words) {
    if (w.type !== 'word') continue;
    if (typeof w.text !== 'string' || !Number.isFinite(w.start) || !Number.isFinite(w.end)) throw Error('Invalid Scribe word.');
    if (words.length && (words.length >= 8 || w.start - words[words.length - 1].end > 0.65 || w.end - words[0].start > 5)) finish();
    words.push({ text: w.text, start: w.start, end: w.end });
    if (/[.!?]$/.test(w.text)) finish();
  }
  finish();
  if (!rows.length && data.text && data.text.trim()) throw Error('No timed words returned by Scribe.');
  return Core.sanitizeTranscription(rows, duration);
}
class Scribe {
  constructor(key, send = request) {
    if (!key || /[^!-~]/.test(key)) throw Error('Paste your ElevenLabs key in Settings first.');
    this.key = key; this.send = send;
  }
  async transcribe({ file, language, signal, progress }) {
    const info = Wav.inspect(file), frames = info.bytes / info.align, step = info.rate * 45;
    const segments = [], warnings = ['Review Scribe word timing and 45-second boundaries.'];
    for (let base = 0; base < frames; base += step) {
      if (signal.aborted) throw Error('Cancelled.');
      const count = Math.min(frames - base, step), offset = base / info.rate;
      progress({ fraction: base / frames, message: 'ElevenLabs · chunk ' + (base / step + 1) + ' of ' + Math.ceil(frames / step) });
      const boundary = crypto.randomBytes(24).toString('hex');
      const fields = { model_id: 'scribe_v2', timestamps_granularity: 'word', tag_audio_events: 'false' };
      if (['si','en','ta'].includes(language)) fields.language_code = language;
      const prefix = Object.entries(fields).map(([name,value]) => '--' + boundary + '\r\nContent-Disposition: form-data; name="' + name + '"\r\n\r\n' + value + '\r\n').join('');
      const body = Buffer.concat([Buffer.from(prefix + '--' + boundary + '\r\nContent-Disposition: form-data; name="file"; filename="audio.wav"\r\nContent-Type: audio/wav\r\n\r\n'), Wav.readChunk(file, info, base, count), Buffer.from('\r\n--' + boundary + '--\r\n')]);
      const data = await this.send({ 'xi-api-key': this.key, 'Content-Type': 'multipart/form-data; boundary=' + boundary, 'Content-Length': body.length }, body, signal);
      if (signal.aborted) throw Error('Cancelled.');
      const result = cues(data, count / info.rate);
      warnings.push(...result.warnings);
      for (const row of result.segments) {
        row.id = 'scribe-' + segments.length;
        for (const item of [row].concat(row.words || [])) { item.start += offset; item.end += offset; }
        segments.push(row);
      }
    }
    Core.validate(segments, info.duration);
    return { segments, warnings };
  }
}
module.exports = { Scribe, cues };

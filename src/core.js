(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CaptionCore = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  const MAX_CUES = 20000;
  const clone = value => JSON.parse(JSON.stringify(value));
  const cleanText = text => String(text).normalize('NFC').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\r/g, '').trim();
  function validate(rows, duration = Infinity) {
    if (!Array.isArray(rows) || rows.length > MAX_CUES) throw new Error('Expected at most 20,000 subtitle segments.');
    return rows.map((s, i) => {
      if (!s || typeof s.text !== 'string' || s.text.length > 10000 || typeof s.start !== 'number' || typeof s.end !== 'number' || !Number.isFinite(s.start) || !Number.isFinite(s.end)) throw new Error('Invalid text or timestamps in segment ' + (i + 1));
      if (s.start < 0 || s.start >= duration || s.end <= s.start || s.end > duration + 0.1) throw new Error('Out-of-range timing in segment ' + (i + 1));
      const row = { id: String(s.id || 'cue-' + (i + 1)), start: s.start, end: Math.min(s.end, duration), text: cleanText(s.text) };
      if (s.hook === true) row.hook = true;
      if (typeof s.speaker === 'string' && s.speaker.trim()) row.speaker = cleanText(s.speaker).slice(0, 60);
      if (s.words !== undefined) {
        if (!Array.isArray(s.words) || s.words.length > 1000) throw new Error('Invalid word timings.');
        let last = row.start;
        row.words = s.words.map(w => {
          if (!w || typeof w.text !== 'string' || !Number.isFinite(w.start) || !Number.isFinite(w.end) || w.start < last - 0.001 || w.end <= w.start || w.end > row.end + 0.001) throw new Error('Invalid word timing in segment ' + (i + 1));
          last = w.end;
          return { start: w.start, end: w.end, text: cleanText(w.text) };
        });
        if (row.words.map(w => w.text).join(' ').replace(/\s/g, '') !== row.text.replace(/\s/g, '')) delete row.words;
      }
      return row;
    });
  }
  // Repairs never extend beyond the source or move every later cue forward.
  function sanitize(rows, duration = Infinity) {
    const warnings = [], seen = new Set();
    const sorted = validate(rows, duration).filter(s => {
      if (!s.text) { warnings.push('Removed empty cue.'); return false; } return true;
    }).sort((a, b) => a.start - b.start);
    const result = [];
    sorted.forEach(s => {
      const previous = result[result.length - 1];
      if (previous && s.start - previous.start < 0.001) {
        previous.text += ' ' + s.text; previous.end = Math.max(previous.end, s.end); delete previous.words;
        warnings.push('Merged simultaneous cues to preserve all text. Review their timing.');
      } else result.push(s);
    });
    result.forEach((s, i) => {
      while (seen.has(s.id)) s.id += '-duplicate';
      seen.add(s.id);
      if (i && result[i - 1].end > s.start) {
        result[i - 1].end = s.start; delete result[i - 1].words;
        warnings.push('Trimmed overlap before cue ' + (i + 1) + '. Review its timing.');
      }
      if (s.end - s.start < 0.3) warnings.push('Short cue ' + (i + 1) + ': under 0.3 seconds.');
      if (s.text.length / (s.end - s.start) > 24) warnings.push('Cue ' + (i + 1) + ' may be too fast to read.');
    });
    return { segments: result.filter(s => s.end - s.start >= 0.001), warnings };
  }
  // AI word timings are optional; invalid parent cue timings remain fatal.
  function sanitizeTranscription(rows, duration = Infinity) {
    if (!Array.isArray(rows) || rows.length > MAX_CUES) return sanitize(rows, duration);
    const parents = validate(rows.map(s => s && ({ id: s.id, start: s.start, end: s.end, text: s.text })), duration);
    const warnings = [];
    parents.forEach((row, i) => {
      if (rows[i].words === undefined) return;
      let checked;
      try { checked = validate([Object.assign({}, row, { words: rows[i].words })], duration)[0]; }
      catch (_) { /* Retain the validated cue without unreliable optional words. */ }
      if (checked && checked.words) row.words = checked.words;
      else warnings.push('Discarded invalid AI word timings in segment ' + (i + 1) + '. Caption text and segment timing retained; review word timing before animation.');
    });
    const result = sanitize(parents, duration);
    result.warnings = warnings.concat(result.warnings);
    return result;
  }
  function wrap(text, width = 42) {
    if (width && typeof width === 'object') {
      if (width.mode === 'words') {
        const count = width.wordsPerLine;
        if (!Number.isInteger(count) || count < 1 || count > 15) throw new Error('Words per line must be a whole number from 1–15.');
        const words = cleanText(text).split(/\s+/).filter(Boolean), lines = [];
        for (let i = 0; i < words.length; i += count) lines.push(words.slice(i, i + count).join(' '));
        return lines.join('\n');
      }
      width = width.maxCharsPerLine === undefined ? 42 : width.maxCharsPerLine;
    }
    if (!Number.isInteger(width) || width < 10 || width > 120) throw new Error('Line width must be 10–120.');
    const lines = []; let line = '';
    cleanText(text).split(/\s+/).forEach(word => {
      if (line && Array.from(line + ' ' + word).length > width) { lines.push(line); line = word; }
      else line += (line ? ' ' : '') + word;
    });
    if (line) lines.push(line);
    return lines.join('\n');
  }
  function time(seconds, vtt = false) {
    let ms = Math.max(0, Math.round(seconds * 1000));
    const h = Math.floor(ms / 3600000); ms %= 3600000;
    const m = Math.floor(ms / 60000); ms %= 60000;
    const s = Math.floor(ms / 1000); ms %= 1000;
    return [h, m, s].map(n => String(n).padStart(2, '0')).join(':') + (vtt ? '.' : ',') + String(ms).padStart(3, '0');
  }
  function serialize(rows, format = 'srt', width = 42) {
    if (!['srt', 'vtt'].includes(format)) throw new Error('Unsupported subtitle format.');
    const { segments } = sanitize(rows);
    return (format === 'vtt' ? 'WEBVTT\n\n' : '') + segments.map((s, i) => {
      // Escape markup; display actual transcript characters, never inject cue settings or tags.
      const text = wrap(s.text, width).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      return (format === 'srt' ? (i + 1) + '\n' : '') + time(s.start, format === 'vtt') + ' --> ' + time(s.end, format === 'vtt') + '\n' + text;
    }).join('\n\n') + '\n\n';
  }
  function parse(text) {
    if (typeof text !== 'string' || text.length > 10000000) throw new Error('Subtitle file is too large.');
    const rows = [];
    text.replace(/^\uFEFF/, '').replace(/\r/g, '').split(/\n\s*\n/).forEach(block => {
      const lines = block.trim().split('\n');
      if (!block.trim() || /^(WEBVTT|NOTE|STYLE|REGION)(\s|$)/.test(lines[0])) return;
      const index = lines.findIndex(l => l.includes('-->'));
      if (index < 0) throw new Error('Subtitle block has no timing line.');
      const match = lines[index].match(/^(\d{2,}):(\d{2}):(\d{2})[,.](\d{3})\s+-->\s+(\d{2,}):(\d{2}):(\d{2})[,.](\d{3})(?:\s.*)?$/);
      if (!match) throw new Error('Invalid subtitle timestamp. Use HH:MM:SS,mmm.');
      const n = match.slice(1).map(Number);
      if (n[1] >= 60 || n[2] >= 60 || n[5] >= 60 || n[6] >= 60) throw new Error('Invalid minutes or seconds.');
      const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      rows.push({ start: n[0] * 3600 + n[1] * 60 + n[2] + n[3] / 1000, end: n[4] * 3600 + n[5] * 60 + n[6] + n[7] / 1000, text: decode(lines.slice(index + 1).join('\n')) });
    });
    return sanitize(rows);
  }
  function split(rows, index, at) {
    const out = clone(rows), s = out[index];
    if (!s || at <= s.start + 0.05 || at >= s.end - 0.05) throw new Error('Place the playhead inside the cue.');
    const tokens = s.text.split(/\s+/); if (tokens.length < 2) throw new Error('Need at least two words to split.');
    if (s.words && s.words.length > 1) {
      let cut = 1;
      for (let i = 2; i < s.words.length; i++) if (Math.abs(s.words[i].start - at) < Math.abs(s.words[cut].start - at)) cut = i;
      const left = s.words.slice(0, cut), right = s.words.slice(cut);
      out.splice(index, 1, { id: s.id, start: s.start, end: left[left.length - 1].end, text: left.map(w => w.text).join(' '), words: left }, { id: s.id + '-split-' + right[0].start, start: right[0].start, end: s.end, text: right.map(w => w.text).join(' '), words: right });
      Object.assign(out[index], { hook: s.hook, speaker: s.speaker });
      out[index + 1].speaker = s.speaker;
      return out;
    }
    const pos = Math.max(1, Math.min(tokens.length - 1, Math.round(tokens.length * (at - s.start) / (s.end - s.start))));
    out.splice(index, 1, { id: s.id, start: s.start, end: at, text: tokens.slice(0, pos).join(' ') }, { id: s.id + '-split-' + at, start: at, end: s.end, text: tokens.slice(pos).join(' ') });
    Object.assign(out[index], { hook: s.hook, speaker: s.speaker });
    out[index + 1].speaker = s.speaker;
    return out;
  }
  function merge(rows, index) {
    if (index <= 0 || index >= rows.length) throw new Error('Select a cue with a previous cue.');
    const out = clone(rows), prev = out[index - 1], next = out[index];
    out.splice(index - 1, 2, { id: prev.id, start: prev.start, end: next.end, text: prev.text + ' ' + next.text });
    if (prev.hook || next.hook) out[index - 1].hook = true;
    if (prev.speaker) out[index - 1].speaker = prev.speaker;
    if (prev.words && next.words) out[index - 1].words = prev.words.concat(next.words);
    return out;
  }
  function bursts(rows, count) {
    if (!Number.isInteger(count) || count < 1 || count > 15) throw new Error('Words per clip must be 1–15.');
    const output = []; let estimated = false;
    validate(rows).forEach(s => {
      const tokens = s.text.split(/\s+/), words = s.words;
      if (!words || !words.length) estimated = true;
      const list = words && words.length ? words : tokens.map((text, i) => ({ text, start: s.start + (s.end - s.start) * i / tokens.length, end: s.start + (s.end - s.start) * (i + 1) / tokens.length }));
      for (let i = 0; i < list.length; i += count) { const group = list.slice(i, i + count); output.push({ id: s.id + '-' + i, start: group[0].start, end: group[group.length - 1].end, text: group.map(w => w.text).join(' ') }); }
    }); return { segments: output, estimated };
  }
  class History {
    constructor(rows = []) { this.states = [clone(rows)]; this.index = 0; }
    push(rows) { const next = clone(rows); if (JSON.stringify(next) === JSON.stringify(this.states[this.index])) return; this.states = this.states.slice(0, this.index + 1); this.states.push(next); if (this.states.length > 80) this.states.shift(); this.index = this.states.length - 1; }
    undo() { this.index = Math.max(0, this.index - 1); return clone(this.states[this.index]); }
    redo() { this.index = Math.min(this.states.length - 1, this.index + 1); return clone(this.states[this.index]); }
  }
  return { validate, sanitize, sanitizeTranscription, wrap, time, serialize, parse, split, merge, bursts, History, clone };
});

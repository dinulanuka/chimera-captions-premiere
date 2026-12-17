(function () {
  'use strict';
  const C = window.CaptionCore, F = window.CaptionFM;
  function plan(rows, options) {
    const clips = []; let estimated = false, group = 0;
    const { count, motion, look } = options;
    if (!Number.isInteger(count) || count < 1 || count > 15) throw Error('Choose 1–15 words per clip.');
    for (const row of C.validate(rows)) {
      const tokens = row.text.split(/\s+/);
      const words = row.words && row.words.length ? row.words : tokens.map((text, i) => ({
        text, start: row.start + (row.end - row.start) * i / tokens.length,
        end: row.start + (row.end - row.start) * (i + 1) / tokens.length
      }));
      const step = row.hook ? words.length : count;
      const progressive = motion === 'reveal' || motion === 'highlight';
      if (!row.words && (progressive || words.length > step)) estimated = true;
      for (let i = 0; i < words.length; i += step) {
        const part = words.slice(i, i + step);
        const style = look === 'mix' ? ['ink','plate','glow','shadow'][group % 4] : look;
        for (let j = 0; j < (progressive ? part.length : 1); j++) {
          const last = progressive && j + 1 < part.length ? part[j + 1].start : part[part.length - 1].end;
          clips.push({ group, style, hook: row.hook, start: part[j].start, end: last,
            words: part.map(w => w.text), active: progressive ? j : part.length - 1 });
          if (clips.length > 2000) throw Error('Over 2,000 graphics. Use a shorter selection or group more words with Pop, Bounce or Fade.');
        }
        group++;
      }
    }
    return { clips, estimated };
  }
  function paint(canvas, clip, opts, scale = 1, alpha = 1) {
    const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const unit = Math.min(w, h) * 0.075 * opts.size / 100;
    const layout = clip.hook && opts.layout, lines = [];
    const family = name => name ? '"' + name.replace(/["\\\n\r]/g, '') + '", ' : '';
    const limit = w * 0.81;
    let line;
    clip.words.forEach((raw, i) => {
      const active = i === clip.active, last = i === clip.words.length - 1;
      const sinhala = /[\u0D80-\u0DFF]/.test(raw);
      const text = opts.fm && sinhala ? F.convert(raw).text : raw;
      const font = opts.fm && sinhala ? '"FM Abhaya", ' : sinhala ? family(active && opts.accentFont || opts.siFont) : family(opts.enFont || 'Arial');
      const px = unit * (layout === 'last' && last ? 1.65 : layout === 'stack' ? 1.18 : 1);
      ctx.font = 'bold ' + px + 'px ' + font + 'sans-serif';
      const width = ctx.measureText(text).width, gap = unit * .26;
      if (!line || line.width + width + gap > limit || layout === 'stack' || layout === 'last' && last) {
        line = { width: 0, height: px * 1.55, tokens: [] }; lines.push(line);
      }
      if (line.width) line.width += gap;
      line.tokens.push({ x: line.width, text, font: ctx.font, active, hidden: opts.motion === 'reveal' && i > clip.active });
      line.width += width;
    });
    const height = lines.reduce((n, l) => n + l.height, 0);
    const fit = Math.min(1, limit / Math.max(...lines.map(l => l.width)), h * 0.78 / height);
    const center = Math.max(height * fit / 2 + h * .06, Math.min(h * opts.position / 100, h * .94 - height * fit / 2));
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.translate(w / 2, h / 2); ctx.scale(scale, scale); ctx.translate(0, center - h / 2); ctx.scale(fit, fit);
    ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    let y = -height / 2;
    for (const l of lines) {
      if (clip.style === 'plate' || layout === 'banner') {
        ctx.fillStyle = '#101720ed'; ctx.fillRect(-l.width / 2 - unit * .25, y, l.width + unit * .5, l.height);
        if (layout === 'banner') { ctx.fillStyle = opts.accent; ctx.fillRect(-l.width / 2 - unit * .3, y, unit * .08, l.height); }
      }
      for (const token of l.tokens) {
        if (token.hidden) continue;
        const x = token.x - l.width / 2, baseline = y + l.height / 2;
        ctx.save(); ctx.font = token.font; ctx.fillStyle = token.active ? opts.accent : opts.ink;
        if (clip.style === 'glow') { ctx.shadowColor = opts.accent; ctx.shadowBlur = unit * .26; }
        else if (clip.style === 'shadow') { ctx.shadowColor = '#090811'; ctx.shadowOffsetX = ctx.shadowOffsetY = unit * .085; }
        else if (clip.style === 'ink') { ctx.lineWidth = unit * .10; ctx.strokeStyle = '#111319'; ctx.strokeText(token.text, x, baseline); }
        ctx.fillText(token.text, x, baseline); ctx.restore();
      }
      y += l.height;
    }
    ctx.restore();
  }
  // Scale and opacity are normal Premiere component parameters. Use the same curves for preview.
  const curves = { pop: [76,108,100], bounce: [70,108,94,104,100], fade: [0,100] };
  function frameStyle(motion, fraction) {
    const values = curves[motion];
    if (!values) return { scale: 1, alpha: 1 };
    const phase = Math.max(0, Math.min(1, fraction)) * (values.length - 1);
    const low = Math.floor(phase);
    const value = (values[low] + (values[Math.ceil(phase)] - values[low]) * (phase - low)) / 100;
    return motion === 'fade' ? { scale: 1, alpha: value } : { scale: value, alpha: 1 };
  }
  // Sample only the entrance, then hold the settled graphic for the rest of the cue.
  function timedFrames(clips, motion, fps) {
    if (!curves[motion] || !Number.isFinite(fps) || fps <= 0) throw Error('Refresh the sequence to get the frame rate for timed PNGs.');
    const limit = Math.min(9, Math.floor(2000 / clips.length));
    if (limit < 2) throw Error('Timed PNG motion needs 1,000 groups or fewer. Increase Words per clip or use a shorter range.');
    const frames = [];
    for (const clip of clips) {
      const start = Math.round(clip.start * fps), end = Math.round(clip.end * fps);
      if (end <= start) throw Error('A graphic is shorter than a frame. Review cue timing.');
      const span = Math.min(Math.max(1, Math.round(.32 * fps)), end - start - 1);
      const count = Math.min(span + 1, limit);
      const offset = i => count === 1 ? 0 : Math.round(i * span / (count - 1));
      for (let i = 0; i < count; i++) {
        const from = offset(i), to = i === count - 1 ? end - start : offset(i + 1);
        frames.push(Object.assign({}, clip, frameStyle(motion, span ? from / span : 1), {
          start: (start + from) / fps, end: (start + to) / fps
        }));
      }
    }
    return frames;
  }
  function preview(canvas, clips, opts) {
    let id;
    const start = performance.now(), first = clips[0].start;
    function draw(now) {
      const t = first + (now - start) / 1000;
      const clip = clips.find(c => t < c.end) || clips[clips.length - 1];
      const style = frameStyle(opts.motion, (t - clip.start) / Math.min(.32, clip.end - clip.start));
      paint(canvas, clip, opts, style.scale, t < clip.start ? 0 : style.alpha);
      if (t < clips[clips.length - 1].end && t - first < 10) id = requestAnimationFrame(draw);
    }
    draw(start);
    return () => cancelAnimationFrame(id);
  }
  window.CaptionMotion = { plan, paint, preview, curves, timedFrames };
})();

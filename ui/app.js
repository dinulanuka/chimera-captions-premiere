(function () {
  'use strict';
  const C = window.CaptionCore, R = window.CaptionRuntime, F = window.CaptionFM;
  const $ = id => document.getElementById(id);
  let rows = [], selected = -1, history = new C.History(), audioPath = '', audioOffset = 0, duration = 0, audioURL = '', sequence = null, documentSequence = '', key = '', speech = null, speechPath = '', speechURL = '', wave = [], busy = false, controller = null, jobWarnings = [];
  const settings = R.read('settings') || {};
  let fmMode = false, scribeKey = '', stopPreview, setupFocus;
  const M = window.CaptionMotion;
  let hookLayout = 'stack';
  const engine = () => $('engine').value;
  function engineUI() {
    const local = engine() === 'local', google = engine() === 'gemini';
    $('consent-row').hidden = local;
    $('mode-row').hidden = $('target-row').hidden = !google;
    $('consent-label').textContent = 'Send this audio to ' + (google ? 'Google Gemini' : 'ElevenLabs Scribe') + ' for transcription. Usage may be billed.';
    $('engine-note').textContent = local ? 'On device · no audio upload or key. Check mixed English carefully.' :
      google ? (key ? 'Gemini key loaded' : 'Paste a Gemini key in Settings') :
      (scribeKey ? 'Scribe v2 · word timings' : 'Paste an ElevenLabs key in Settings');
    $('to-english').disabled = $('to-sinhala').disabled = local || busy || !rows.length;
  }
  $('engine').addEventListener('change', () => {
    $('cloud-consent').checked = false;
    settings.engine = engine(); persistSettings(); engineUI();
  });
  $('setup-engine').onclick = () => {
    setupFocus = engine();
    document.querySelector('[data-page=settings]').click();
  };
  function lineSettings() {
    return { mode: settings.lineBreakMode === 'words' ? 'words' : 'chars', maxCharsPerLine: settings.width || 42, wordsPerLine: settings.wordsPerLine || 5 };
  }
  function lineModeUI() {
    $('chars-per-line-row').hidden = $('line-break-mode').value === 'words';
    $('words-per-line-row').hidden = $('line-break-mode').value !== 'words';
  }
  function outputRows(input = rows) {
    return fmMode ? input.map(s => ({ id: s.id, start: s.start, end: s.end, text: F.convert(s.text).text })) : input;
  }
  on('all-fm', () => { fmMode = true; render(); status('FM output enabled. Set the font to FM Abhaya in Premiere. Return to Unicode to edit caption text.'); });
  on('back-unicode', () => { fmMode = false; render(); status('Original Unicode captions restored.'); });
  function status(message, error = false) { $('status').hidden = false; $('status').classList.toggle('error', error); $('status-text').textContent = message; }
  function progress(p) { $('progress').hidden = false; $('progress').value = p.fraction; status(p.message); }
  async function run(work, network = false) {
    if (busy) return;
    busy = true; document.body.classList.add('busy');
    const controls = Array.from(document.querySelectorAll('main button,main input:not([type=file]),main select,main textarea')).map(el => ({ el, disabled: el.disabled }));
    controls.forEach(x => { x.el.disabled = true; });
    controller = new AbortController(); $('cancel').hidden = !network; $('dismiss-status').hidden = true;
    try { await work(controller.signal); }
    catch (e) { status(e.message || 'Operation failed.', true); }
    finally { busy = false; controller = null; document.body.classList.remove('busy'); controls.forEach(x => { if (x.el.isConnected) x.el.disabled = x.disabled; }); $('cancel').hidden = true; $('progress').hidden = true; $('dismiss-status').hidden = false; renderControls(); }
  }
  function on(id, fn, network = false) { $(id).addEventListener('click', () => run(fn, network)); }
  function api() { if (!R.host) throw new Error('API requests are available in the Premiere panel. Browser preview supports local subtitle editing.'); return new R.Gemini(key, undefined, { onWait: message => status(message) }); }
  function persistSettings() { R.write('settings', settings); }
  function saveDraft() {
    if (settings.autosave === false) { $('autosave').textContent = 'Autosave off'; return; }
    try { R.write('draft', { version: 1, rows, hookLayout, audioPath: R.host ? audioPath : '', audioOffset, duration, sequenceId: documentSequence, savedAt: new Date().toISOString() }); $('autosave').textContent = 'Saved locally'; }
    catch (_) { $('autosave').textContent = 'Draft save failed'; }
  }
  function commit(next, warnings = []) { const checked = C.sanitize(next); rows = checked.segments; history.push(rows); selected = Math.min(selected, rows.length - 1); jobWarnings = warnings; saveDraft(); render(); }
  function renderControls() {
    $('all-fm').disabled = !rows.length || fmMode || busy;
    $('back-unicode').disabled = !fmMode || busy;
    $('caption-encoding').textContent = fmMode ? 'FM Abhaya display and export mode. Original Unicode is preserved. Use FM Abhaya in Premiere; mixed English needs separate font runs. Conversion needs visual proofreading.' : 'Unicode captions · original text preserved.';
    ['save-srt','save-vtt','to-english','to-sinhala','fm-srt'].forEach(id => { $(id).disabled = !rows.length || busy; });
    engineUI();
    $('add-captions').disabled = !rows.length || !R.host || busy;
    $('animate').disabled = !rows.length || !R.host || busy;
    $('undo').disabled = history.index === 0 || busy;
    $('redo').disabled = history.index === history.states.length - 1 || busy;
    $('split').disabled = selected < 0 || busy; $('merge').disabled = selected <= 0 || busy;
    $('insert-speech').disabled = !speechPath || busy; $('save-speech').disabled = !speech || busy;
  }
  function preview() {
    $('caption-preview').style.fontFamily = fmMode ? '"FM Abhaya", sans-serif' : '';
    const activeTime = ($('audio').currentTime || 0) + audioOffset;
    const active = rows.find(s => activeTime >= s.start && activeTime < s.end);
    const cue = $('audio').paused ? rows[selected] || active : active;
    $('caption-preview').textContent = cue ? C.wrap(fmMode ? F.convert(cue.text).text : cue.text, lineSettings()) : rows.length ? '…' : 'ඔබේ කතාවට වචන දෙන්න.';
  }
  function render() {
    $('cue-count').textContent = rows.length;
    const list = $('cue-list'); list.replaceChildren();
    if (!rows.length) {
      const empty = document.createElement('div'); empty.className = 'empty';
      const h = document.createElement('h3'); h.textContent = 'Your story starts here';
      const p = document.createElement('p'); p.textContent = 'Generate captions or import an SRT to edit text and timing.';
      empty.append(h, p); list.append(empty);
    }
    rows.forEach((s, i) => {
      const item = document.createElement('article'); item.className = 'cue' + (i === selected ? ' selected' : '');
      const n = document.createElement('span'); n.className = 'cue-number'; n.textContent = String(i + 1).padStart(2, '0');
      const fields = document.createElement('div'); fields.className = 'cue-fields';
      const times = document.createElement('div'); times.className = 'cue-times';
      ['start','end'].forEach(field => {
        const input = document.createElement('input'); input.type = 'number'; input.min = '0'; input.step = '0.01'; input.value = s[field].toFixed(3); input.setAttribute('aria-label', 'Cue ' + (i + 1) + ' ' + field + ' seconds');
        input.addEventListener('change', () => { if (busy) return; const next = C.clone(rows); next[i][field] = Number(input.value); delete next[i].words; try { commit(next); } catch (e) { status(e.message, true); input.value = s[field].toFixed(3); } }); times.append(input);
        if (field === 'start') { const arrow = document.createElement('span'); arrow.textContent = '→'; times.append(arrow); }
      });
      const remove = document.createElement('button'); remove.className = 'quiet'; remove.textContent = '×'; remove.title = 'Delete cue'; remove.setAttribute('aria-label', 'Delete cue ' + (i + 1)); remove.addEventListener('click', () => { if (!busy) commit(rows.filter((_, j) => j !== i)); }); times.append(remove);
      const text = document.createElement('textarea'); text.value = s.text; text.rows = 2; text.lang = 'si'; text.setAttribute('aria-label', 'Cue ' + (i + 1) + ' text');
      if (fmMode) { text.value = F.convert(s.text).text; text.readOnly = true; text.style.fontFamily = '"FM Abhaya", sans-serif'; }
      text.addEventListener('change', () => { if (busy) return; const next = C.clone(rows); next[i].text = text.value; delete next[i].words; try { commit(next); } catch (e) { status(e.message, true); } });
      item.addEventListener('focusin', () => { selected = i; Array.from(list.children).forEach((el, j) => el.classList.toggle('selected', i === j)); preview(); renderControls(); });
      const meta = document.createElement('div'); meta.className = 'cue-meta';
      const speaker = document.createElement('input'); speaker.placeholder = 'Speaker (optional)'; speaker.type = 'text';
      speaker.maxLength = 60; speaker.value = s.speaker || ''; speaker.setAttribute('aria-label', 'Cue ' + (i + 1) + ' speaker');
      const label = document.createElement('label'), hook = document.createElement('input');
      label.className = 'check'; hook.type = 'checkbox'; hook.checked = !!s.hook; label.append(hook, 'Hook');
      for (const field of [speaker, hook]) field.onchange = () => {
        if (busy) return;
        const next = C.clone(rows); next[i].speaker = speaker.value; next[i].hook = hook.checked; commit(next);
      };
      meta.append(speaker, label); fields.append(times, text, meta); item.append(n, fields); list.append(item);
      if (s.words && s.words.length) {
        const detail = document.createElement('details'); detail.className = 'word-timings';
        const summary = document.createElement('summary'); summary.textContent = 'Word timings · AI estimates'; detail.append(summary);
        s.words.forEach((word, wordIndex) => {
          const line = document.createElement('div'); line.className = 'word-row';
          if (wordIndex && !fmMode) {
            const cut = document.createElement('button'); cut.className = 'quiet'; cut.textContent = 'Split before ' + word.text;
            cut.onclick = () => run(() => commit(C.split(rows, i, word.start))); detail.append(cut);
          }
          const label = document.createElement('span'); label.textContent = word.text; line.append(label);
          ['start','end'].forEach(field => {
            const input = document.createElement('input'); input.type = 'number'; input.step = '.01'; input.min = '0'; input.value = word[field].toFixed(3); input.setAttribute('aria-label', 'Cue ' + (i + 1) + ' word ' + (wordIndex + 1) + ' ' + field);
            input.addEventListener('change', () => {
              if (busy) return;
              const next = C.clone(rows); next[i].words[wordIndex][field] = Number(input.value);
              next[i].start = next[i].words[0].start; next[i].end = next[i].words[next[i].words.length - 1].end;
              try { commit(next); } catch (e) { status(e.message, true); input.value = word[field].toFixed(3); }
            }); line.append(input);
          }); detail.append(line);
        }); fields.append(detail);
      }
    });
    const warnings = jobWarnings.concat(C.sanitize(rows).warnings);
    $('review-summary').textContent = warnings.length ? warnings.length + ' timing / review notes' : 'Timing review · no structural issues';
    $('warnings').replaceChildren(); warnings.slice(0, 100).forEach(w => { const li = document.createElement('li'); li.textContent = w; $('warnings').append(li); });
    drawStrip(); preview(); renderControls();
    if (!$('page-animate').hidden) motionPreview();
  }
  function fill(id, options, value) {
    const select = $(id); select.replaceChildren(); options.forEach(o => { const el = document.createElement('option'); el.value = o.value; el.textContent = o.label; select.append(el); });
    if (options.some(o => String(o.value) === String(value))) select.value = value;
  }
  function modelOptions(list, saved) {
    const names = Array.isArray(list) ? list.slice(0, 1000).filter(n => typeof n === 'string' && /^[A-Za-z0-9._-]+$/.test(n)) : [];
    if (typeof saved === 'string' && /^[A-Za-z0-9._-]+$/.test(saved) && !names.includes(saved)) names.unshift(saved);
    return Array.from(new Set(names)).map(n => ({ value: n, label: n }));
  }
  const modelHint = document.createElement('p'); modelHint.className = 'note'; modelHint.id = 'model-list-status';
  $('tts-model').parentElement.insertAdjacentElement('afterend', modelHint);
  async function refresh() {
    if (!R.host) { $('host-label').textContent = 'Browser preview · local editing'; return; }
    try {
      sequence = await R.call('info'); $('host-label').textContent = sequence.name;
      const audio = sequence.audio.map(t => ({ value: t.index, label: 'A' + (t.index + 1) + ' · ' + t.name }));
      fill('audio-track', [{ value: -1, label: 'All audible tracks' }].concat(audio), $('audio-track').value);
      fill('voice-track', audio, $('voice-track').value);
      const video = sequence.video.map(t => ({ value: t.index, label: 'V' + (t.index + 1) + ' · ' + t.name + (t.locked ? ' (locked)' : t.occupied ? ' (in use)' : '') }));
      const available = sequence.video.filter(t => !t.occupied && !t.locked);
      const choice = available.find(t => String(t.index) === $('video-track').value) || available[0];
      fill('video-track', video, choice ? choice.index : $('video-track').value);
    } catch (e) {
      $('host-label').textContent = e.message; sequence = null;
      ['audio-track','voice-track','video-track'].forEach(id => fill(id, [{ value: 'unavailable', label: 'Activate a sequence, then refresh tracks' }], 'unavailable'));
      status('Could not load tracks: ' + e.message, true);
    }
  }
  // Premiere may have no active sequence when the panel first loads.
  // Retry when entering a page so startup failures do not leave empty lists.
  document.querySelectorAll('[data-page]').forEach(button => button.addEventListener('click', () => {
    if (stopPreview) stopPreview();
    if (!busy) run(async () => {
      if (button.dataset.page !== 'settings') await refresh();
      if (button.dataset.page === 'animate') motionPreview();
    }).then(() => {
      if (!setupFocus) return;
      $(setupFocus + '-setup').scrollIntoView({block:'start'});
      if (setupFocus !== 'local') $(setupFocus === 'gemini' ? 'api-key' : 'scribe-key').focus();
      setupFocus = null;
    });
  }));
  function drawStrip() {
    const strip = $('cue-strip'); strip.replaceChildren();
    strip.hidden = !duration || !rows.length;
    if (strip.hidden) return;
    rows.forEach((cue, index) => {
      const block = document.createElement('button'), left = document.createElement('i'), right = document.createElement('i');
      block.title = cue.text; block.append(left, cue.text, right);
      const position = (a,b) => {
        block.style.left = 100 * (a - audioOffset) / duration + '%';
        block.style.width = 100 * (b - a) / duration + '%';
      };
      position(cue.start,cue.end); strip.append(block);
      block.onpointerdown = event => {
        if (busy) return;
        const min = index ? rows[index - 1].end : audioOffset;
        const max = index + 1 < rows.length ? rows[index + 1].start : audioOffset + duration;
        const clamp = (n,a,b) => Math.max(a, Math.min(n,b));
        let a = cue.start, b = cue.end;
        block.setPointerCapture(event.pointerId);
        block.onpointermove = e => {
          const d = (e.clientX - event.clientX) * duration / strip.clientWidth;
          if (event.target === left) a = clamp(cue.start + d,min,b - .05);
          else if (event.target === right) b = clamp(cue.end + d,a + .05,max);
          else { a = clamp(cue.start + d,min,max - (cue.end - cue.start)); b = a + (cue.end - cue.start); }
          position(a,b);
        };
        block.onpointercancel = () => drawStrip();
        block.onpointerup = () => {
          block.onpointermove = null;
          if (busy) return drawStrip();
          selected = index;
          if (a === cue.start && b === cue.end) { $('audio').currentTime = Math.max(0,a - audioOffset); render(); return; }
          const next = C.clone(rows), item = next[index];
          if (item.words) for (const w of item.words) for (const key of ['start','end']) w[key] = a + (w[key] - cue.start) * (b - a) / (cue.end - cue.start);
          item.start = a; item.end = b;
          try { commit(next); } catch (e) { status(e.message,true); drawStrip(); }
        };
      };
    });
  }
  function drawWave() {
    const canvas = $('waveform'), ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h); ctx.fillStyle = '#86b899';
    wave.forEach((v, i) => { const height = Math.max(2, v * h * .85); ctx.fillRect(i * w / wave.length, (h - height) / 2, Math.max(1, w / wave.length - 1), height); });
    $('wave-empty').hidden = !!wave.length; $('waveform').setAttribute('aria-valuemax', String(duration));
  }
  async function loadAudio(pathOrFile, offset = 0) {
    let url;
    if (R.host) { const info = R.wav.inspect(pathOrFile); duration = info.duration; wave = R.wav.peaks(pathOrFile); url = R.fileURL(pathOrFile); audioPath = pathOrFile; $('audio-name').textContent = pathOrFile.split(/[\\/]/).pop(); }
    else {
      if (pathOrFile.size > 150 * 1024 * 1024) throw new Error('Browser waveform preview is limited to 150 MB.');
      const AudioContext = window.AudioContext || window.webkitAudioContext, ctx = new AudioContext();
      try { const buffer = await ctx.decodeAudioData(await pathOrFile.arrayBuffer()), data = buffer.getChannelData(0); duration = buffer.duration; wave = Array.from({ length: 700 }, (_, i) => { const begin = Math.floor(i * data.length / 700), end = Math.floor((i + 1) * data.length / 700); let max = 0; for (let j = begin; j < end; j += Math.max(1, Math.floor((end - begin) / 256))) max = Math.max(max, Math.abs(data[j])); return max; }); }
      finally { await ctx.close(); }
      url = URL.createObjectURL(pathOrFile); audioPath = ''; $('audio-name').textContent = pathOrFile.name;
    }
    if (audioURL.startsWith('blob:')) URL.revokeObjectURL(audioURL); audioURL = url;
    audioOffset = offset; $('audio').src = url; drawWave(); drawStrip();
  }
  $('audio').addEventListener('timeupdate', () => {
    const current = $('audio').currentTime || 0; $('time').textContent = C.time(current + audioOffset);
    $('playhead').style.left = (duration ? current / duration * 100 : 0) + '%'; $('waveform').setAttribute('aria-valuenow', String(current)); preview();
  });
  $('audio').addEventListener('ended', () => { $('play').textContent = '▶'; });
  $('waveform').addEventListener('click', event => { if (!duration) return; const rect = $('waveform').getBoundingClientRect(); $('audio').currentTime = Math.max(0, Math.min(duration, (event.clientX - rect.left) / rect.width * duration)); });
  $('waveform').addEventListener('keydown', event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); $('audio').currentTime = Math.max(0, Math.min(duration, $('audio').currentTime + (event.key === 'ArrowRight' ? .1 : -.1))); } });
  document.querySelectorAll('[data-page]').forEach(button => button.addEventListener('click', () => { document.querySelectorAll('[data-page]').forEach(b => b.classList.toggle('active', b === button)); document.querySelectorAll('.page').forEach(p => { p.hidden = p.id !== 'page-' + button.dataset.page; }); window.scrollTo(0, 0); }));
  $('cancel').addEventListener('click', () => { if (controller) { controller.abort(); status('Cancelling and cleaning up…'); } });
  $('dismiss-status').addEventListener('click', () => { if (!busy) $('status').hidden = true; });
  on('refresh', refresh);
  on('choose-audio', async () => { if (R.host) { const file = await R.pick('Choose 16-bit PCM WAV'); if (file) { await loadAudio(file); $('source').value = 'file'; } } else $('audio-file').click(); });
  $('audio-file').addEventListener('change', event => run(async () => { if (event.target.files[0]) { await loadAudio(event.target.files[0]); $('source').value = 'file'; } }));
  on('transcribe', async signal => {
    const local = engine() === 'local', google = engine() === 'gemini';
    if (!local && !$('cloud-consent').checked) throw new Error('Confirm audio sharing with the selected provider before transcription.');
    if (!R.host) throw Error('Open Chimera in Premiere to transcribe audio.');
    const provider = local ? R.local : google ? api() : new R.Scribe(scribeKey);
    const cli = local ? R.local.setup(settings.cli) : undefined, model = $('model').value;
    if (google && !model) throw new Error('Load and choose a model in Settings.');
    let target = audioPath, offset = 0, bound = '';
    if ($('source').value !== 'file') {
      if (!settings.preset && R.findPreset) selectPreset(R.findPreset());
      if (!settings.preset) throw new Error('Choose a WAV export preset in Settings.');
      status('Exporting timeline audio. Premiere may be busy until export finishes.'); $('cancel').hidden = true;
      const current = await R.call('info');
      const exported = await R.call('exportAudio', { sequenceId: current.sequenceId, path: R.unique('wav'), preset: settings.preset, source: $('source').value, track: Number($('audio-track').value) });
      target = exported.path; offset = exported.offset; bound = exported.sequenceId; $('cancel').hidden = false;
    }
    if (!target) throw new Error('Choose a WAV file first.');
    if (signal.aborted) throw Error('Cancelled.');
    const result = await provider.transcribe({ file: target, model, cli, language: $('language').value, target: google ? $('target').value : '', smart: $('mode').value === 'smart', lineBreaks: lineSettings(), signal, progress });
    if (signal.aborted) throw Error('Cancelled.');
    if (!result.segments.length) { status('No speech detected. Existing captions kept.'); return; }
    await loadAudio(target, offset);
    const shifted = result.segments.map(s => Object.assign({}, s, { start: s.start + offset, end: s.end + offset }, s.words ? { words: s.words.map(w => Object.assign({}, w, { start: w.start + offset, end: w.end + offset })) } : {}));
    $('cloud-consent').checked = false; fmMode = false; documentSequence = bound; selected = 0; history = new C.History(shifted); commit(shifted, result.warnings); status(rows.length ? rows.length + ' captions ready. Review text and timing before adding them.' : 'No speech detected.');
  }, true);
  async function importSubtitleText(text) { const result = C.parse(text); documentSequence = ''; selected = 0; commit(result.segments, result.warnings); status('Imported ' + rows.length + ' captions.'); }
  on('import-subtitles', async () => { if (R.host) { const p = await R.pick('Choose SRT or VTT'); if (p) { if (R.fs.statSync(p).size > 10000000) throw new Error('Subtitle file is too large.'); await importSubtitleText(R.fs.readFileSync(p, 'utf8')); } } else $('subtitle-file').click(); });
  $('subtitle-file').addEventListener('change', event => run(async () => { const f = event.target.files[0]; if (f) { if (f.size > 10000000) throw new Error('Subtitle file is too large.'); await importSubtitleText(await f.text()); event.target.value = ''; } }));
  on('demo', () => { documentSequence = ''; selected = 0; commit([{ start: 0, end: 2.8, text: 'ඔබේ කතාවට වචන දෙන්න.' }, { start: 3.1, end: 5.9, text: 'හැම වචනයකටම අරුතක් තියෙනවා.' }, { start: 6.2, end: 9, text: 'Tell your story. In your own words.' }]); status('Demo captions loaded. All edits stay on this computer.'); });
  on('play', async () => { if (!$('audio').src) throw new Error('Load audio to play it.'); if ($('audio').paused) { await $('audio').play(); $('play').textContent = 'Ⅱ'; } else { $('audio').pause(); $('play').textContent = '▶'; } });
  on('undo', () => { rows = history.undo(); selected = Math.min(selected, rows.length - 1); saveDraft(); render(); });
  on('redo', () => { rows = history.redo(); selected = Math.min(selected, rows.length - 1); saveDraft(); render(); });
  on('split', () => { if (!audioURL) throw new Error('Load audio and seek inside the selected cue before splitting.'); const hasWords = rows[selected] && rows[selected].words; commit(C.split(rows, selected, $('audio').currentTime + audioOffset), [hasWords ? 'Split at the nearest supplied word boundary. Review AI timing.' : 'Split text was divided proportionally. Review the split boundary.']); });
  on('merge', () => { const next = C.merge(rows, selected); selected--; commit(next); });
  on('replace-all', () => { const find = $('find').value; if (!find) throw new Error('Enter text to find.'); commit(rows.map(s => { const next = Object.assign({}, s, { text: s.text.split(find).join($('replace').value) }); delete next.words; return next; })); });
  document.addEventListener('keydown', event => { if (/INPUT|TEXTAREA|SELECT/.test(event.target.tagName) || busy) return; if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); $(event.shiftKey ? 'redo' : 'undo').click(); } if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); $('redo').click(); } if (event.code === 'Space') { event.preventDefault(); $('play').click(); } });
  $('line-width').addEventListener('change', () => { try { C.wrap('test', Number($('line-width').value)); settings.width = Number($('line-width').value); persistSettings(); preview(); } catch (e) { $('line-width').value = settings.width || 42; status(e.message, true); } });
  ['english','sinhala'].forEach(language => on('to-' + language, async signal => { const translated = await api().translate(rows, language === 'sinhala' ? 'si' : 'en', $('model').value, signal, progress); commit(translated); status('Translation complete. Cue timings are unchanged.'); }, true));
  $('line-break-mode').addEventListener('change', () => { settings.lineBreakMode = $('line-break-mode').value; persistSettings(); lineModeUI(); preview(); });
  $('words-per-line').addEventListener('change', () => {
    try {
      const count = Number($('words-per-line').value);
      C.wrap('test', { mode: 'words', wordsPerLine: count });
      settings.wordsPerLine = count; persistSettings(); preview();
    } catch (e) { $('words-per-line').value = settings.wordsPerLine || 5; status(e.message, true); }
  });
  ['srt','vtt'].forEach(format => on('save-' + format, async () => { const p = await R.save(C.serialize(outputRows(), format, lineSettings()), format, 'text/plain;charset=utf-8'); if (p) status('Saved ' + p); }));
  on('add-captions', async () => { const info = await R.call('info'); if (documentSequence && info.sequenceId !== documentSequence) throw new Error('These captions belong to another sequence. Activate that sequence first.'); const p = R.unique('srt'); R.storage.atomic(p, C.serialize(outputRows(), 'srt', lineSettings())); try { await R.call('captions', { sequenceId: info.sequenceId, path: p }); status('Added a Subtitle track. Set font and style in Premiere.'); } catch (e) { throw new Error(e.message + ' File: ' + p); } });
  function motionOptions(fm = fmMode) {
    const opts = { fm, motion: $('motion').value, method: $('motion-method').value, look: $('look').value, layout: hookLayout,
      count: Number($('burst-count').value), size: Number($('size').value), position: Number($('position').value),
      ink: $('ink').value, accent: $('accent').value, siFont: $('si-font').value, enFont: $('en-font').value, accentFont: $('accent-font').value };
    if (opts.size < 50 || opts.size > 180 || opts.position < 10 || opts.position > 90) throw Error('Use size 50–180% and position 10–90%.');
    return opts;
  }
  function updateHookControls() {
    const index = Math.max(0, selected);
    const marked = !!(rows[index] && rows[index].hook);
    const count = rows.filter(row => row.hook).length;
    $('hook-controls').hidden = !rows.length;
    $('preview-hook').checked = marked;
    $('hook-label').textContent = 'Use cue ' + (index + 1) + ' as a hook';
    $('show-hook').hidden = !count || marked;
    $('layout').value = count || !rows.length ? hookLayout : '';
    $('hook-note').textContent = !rows.length ? 'Sample hook · import captions to apply a layout.' :
      !count ? 'Choosing a layout marks cue ' + (index + 1) + ' as your first hook.' :
      'Layout applies to ' + count + (count === 1 ? ' marked hook.' : ' marked hooks.') +
      (marked ? '' : ' Changing it will preview a marked cue.');
  }
  function setPreviewHook(enabled) {
    if (!rows.length) return;
    selected = Math.max(0, selected);
    const next = C.clone(rows);
    next[selected].hook = enabled;
    commit(next, jobWarnings);
  }
  function previewMarkedHook() {
    if (!rows[selected] || !rows[selected].hook) {
      selected = rows.findIndex(row => row.hook);
      Array.from($('cue-list').children).forEach((el, i) => el.classList.toggle('selected', selected === i));
      preview();
      renderControls();
    }
    motionPreview();
  }
  $('preview-hook').onchange = () => setPreviewHook($('preview-hook').checked);
  $('show-hook').onclick = previewMarkedHook;
  $('layout').onchange = () => {
    hookLayout = $('layout').value;
    if (!rows.length) return motionPreview();
    if (!rows.some(row => row.hook)) return setPreviewHook(true);
    saveDraft();
    previewMarkedHook();
  };
  function motionPreview() {
    updateHookControls();
    $('motion-output').hidden = !M.curves[$('motion').value];
    if (stopPreview) stopPreview();
    try {
      const opts = motionOptions(), sample = rows[selected] || rows[0] || { text:'අද අපි Video එකක් හදමු', start:0, end:2, hook:true };
      const batch = M.plan(rows.length ? rows : [sample], opts);
      const count = opts.method === 'timed' && M.curves[opts.motion] && sequence && sequence.fps ?
        M.timedFrames(batch.clips, opts.motion, sequence.fps).length : batch.clips.length;
      $('motion-count').textContent = rows.length ? count + ' graphics' + (batch.estimated ? ' · estimated times' : '') : 'Sample caption';
      const canvas = $('motion-preview'), ratio = sequence && sequence.width && sequence.height ? sequence.width / sequence.height : 16 / 9;
      canvas.width = Math.round(Math.min(960,960 * ratio)); canvas.height = Math.round(canvas.width / ratio);
      const first = batch.clips.find(c => c.start >= sample.start) || batch.clips[0];
      stopPreview = M.preview(canvas, batch.clips.filter(c => c.group === first.group), opts);
    } catch (e) { $('motion-count').textContent = e.message; }
  }
  $('replay').onclick = motionPreview;
  document.querySelectorAll('#page-animate input:not(#preview-hook),#page-animate select:not(#layout)').forEach(el => {
    if (el.tagName === 'SELECT') el.onchange = motionPreview;
    else el.oninput = motionPreview;
  });
  function discardImages(segments) {
    for (const row of segments) try { R.fs.unlinkSync(row.path); } catch (_) {}
  }
  async function renderGraphics(clips, opts, width, height, signal, timed) {
    const segments = [], canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    $('cancel').hidden = false;
    try {
      for (const clip of clips) {
        if (signal.aborted) throw Error('Cancelled.');
        const label = timed ? 'Preparing timed PNG ' : 'Preparing graphic ';
        progress({ fraction: segments.length / clips.length, message: label + (segments.length + 1) + ' of ' + clips.length });
        M.paint(canvas, clip, opts, clip.scale, clip.alpha);
        segments.push({ start: clip.start, end: clip.end, path: R.savePNG(canvas) });
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      if (signal.aborted) throw Error('Cancelled.');
      return segments;
    } catch (error) {
      discardImages(segments);
      throw error;
    } finally { canvas.width = 1; }
  }
  async function placeGraphics(input, opts, info, signal) {
    const track = Number($('video-track').value);
    if (!sequence || sequence.sequenceId !== info.sequenceId || !Number.isInteger(track)) throw Error('Refresh tracks and choose the intended video track.');
    const destination = info.video.find(t => t.index === track);
    if (!destination || destination.occupied || destination.locked) throw Error('Choose an empty, unlocked video track and refresh.');
    const { width, height, fps, sequenceId } = info;
    if (![width,height].every(n => Number.isInteger(n) && n > 0 && n <= 8192) || width * height > 33554432) throw Error('Unsupported sequence dimensions. Check the active sequence.');
    const batch = M.plan(input, opts), usesKeys = !!M.curves[opts.motion];
    let timed = usesKeys && opts.method === 'timed', retainedBin = false;
    try {
      for (;;) {
        const clips = timed ? M.timedFrames(batch.clips, opts.motion, fps) : batch.clips;
        const segments = await renderGraphics(clips, opts, width, height, signal, timed);
        $('cancel').hidden = true;
        status('Placing graphics in Premiere. Keep the linked images.');
        const result = await R.call('animate', { sequenceId, track, width, height, fps, motion: timed ? 'timed' : opts.motion, segments });
        if (!result.retryTimed) {
          return 'Placed ' + result.inserted + (result.inserted === 1 ? ' graphic.' : ' graphics.') +
            (timed ? ' Motion is baked into timed PNGs.' : '') +
            (retainedBin ? ' The first import bin was retained.' : '') +
            (batch.estimated ? ' Review estimated word timing.' : '');
        }
        // Never retry a generic error or an unconfirmed rollback.
        if (timed || !usesKeys || result.inserted !== 0) throw Error('Inspect the target track before placing graphics again.');
        if (result.binRemoved) discardImages(segments);
        else retainedBin = true;
        const current = await R.call('info');
        const target = current.video.find(t => t.index === track);
        if (current.sequenceId !== sequenceId || !target || target.occupied || target.locked) throw Error('The target changed after rollback. Inspect the selected video track.');
        timed = true;
        $('motion-method').value = 'timed';
        motionPreview();
      }
    } finally { await refresh(); }
  }
  on('animate', async signal => {
    const info = await R.call('info');
    if (documentSequence && info.sequenceId !== documentSequence) throw Error('Activate the sequence these captions belong to.');
    status(await placeGraphics(rows, motionOptions(), info, signal));
  }, true);
  on('generate-speech', async signal => { if (!$('speech-consent').checked) throw new Error('Select the script-sharing checkbox first.'); status('Generating voice…'); const result = await api().speech($('speech-text').value, $('tts-model').value, $('voice').value, signal); speech = result; speechPath = R.unique('wav'); R.storage.atomic(speechPath, result); speechURL = R.fileURL(speechPath); $('speech-player').src = speechURL; $('speech-player').hidden = false; status('Speech generated. Listen before adding it to your timeline.'); }, true);
  on('insert-speech', async () => { const info = await R.call('info'); await R.call('speech', { sequenceId: info.sequenceId, path: speechPath, track: Number($('voice-track').value) }); status('Added speech at the playhead.'); });
  on('save-speech', async () => { const p = await R.save(speech, 'wav', 'audio/wav'); if (p) status('Saved ' + p); });
  on('convert-fm', () => { const result = F.convert($('unicode').value); $('fm').value = result.text; $('fm-warning').textContent = result.warnings.join(' '); });
  ['unicode','fm'].forEach(kind => on('place-' + kind, async signal => {
    const text = $(kind).value.trim(); if (!text) throw Error('Enter or convert text first.');
    const info = await R.call('info'), length = Number($('graphic-duration').value);
    if (!Number.isFinite(length) || length < .3 || length > 30) throw Error('Text duration must be 0.3–30 seconds.');
    const opts = motionOptions(false);
    if (kind === 'fm') opts.enFont = 'FM Abhaya';
    status(await placeGraphics([{ start: info.playhead, end: info.playhead + length, text, hook: true }], opts, info, signal));
  }, true));
  on('copy-fm', async () => { if (navigator.clipboard && navigator.clipboard.writeText) { try { await navigator.clipboard.writeText($('fm').value); status('Copied FM text.'); return; } catch (_) {} } $('fm').disabled = false; $('fm').focus(); $('fm').select(); if (!document.execCommand('copy')) throw new Error('Select the output and copy it manually.'); status('Copied FM text.'); });
  on('fm-srt', async () => { const copy = rows.map(s => ({ id: s.id, start: s.start, end: s.end, text: F.convert(s.text).text })); const p = await R.save(C.serialize(copy, 'srt', lineSettings()), 'srt'); if (p) status('Saved separate FM SRT. Use FM Abhaya and proofread the result. Unicode captions are unchanged.'); });
  function requireLocal() { if (!R.local) throw Error('Open the Premiere panel for on-device transcription setup.'); }
  function localStatus() {
    if (!R.local) { $('local-status').textContent = 'Setup is available in Premiere.'; return; }
    try { $('local-status').textContent = 'Runtime and model found · ' + R.local.setup(settings.cli); }
    catch (e) { $('local-status').textContent = e.message; }
  }
  on('choose-cli', async () => {
    requireLocal();
    const file = await R.pick('Select a trusted whisper-cli executable from whisper.cpp');
    if (file) { settings.cli = R.local.executable(file); persistSettings(); localStatus(); }
  });
  on('check-local', async signal => {
    requireLocal(); localStatus(); R.local.setup(settings.cli);
    progress({ fraction: 0, message: 'Verifying Whisper model…' });
    await R.local.verify(R.local.modelPath(), signal);
    status('Runtime found and model verified. Generate captions to run Whisper.');
  }, true);
  on('download-model', async signal => {
    requireLocal(); progress({fraction:0,message:'Connecting to Hugging Face for model data…'});
    try { await R.local.download(signal, progress); status('Whisper model verified. ' + (settings.cli ? 'Check setup before use.' : 'Choose or check the runtime.')); }
    finally { localStatus(); }
  }, true);
  function selectPreset(file) {
    if (!file) return;
    if (!/\.epr$/i.test(file)) throw Error('Choose an .epr file.');
    settings.preset = file; persistSettings(); $('preset-name').textContent = file;
  }
  on('find-preset', () => {
    const file = R.findPreset && R.findPreset();
    if (!file) throw Error('No installed Adobe 16-bit WAV preset found. Choose a preset manually.');
    selectPreset(file); status('Adobe WAV preset selected.');
  });
  function candidate(value) {
    const trimmed = value.trim();
    if (!trimmed || /[^!-~]/.test(trimmed)) throw Error('Paste a valid API key without spaces.');
    return trimmed;
  }
  for (const [field,button] of [['api-key','use-key'],['scribe-key','use-scribe']]) {
    $(field).onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); $(button).click(); } };
  }
  for (const action of ['use','save','unlock','forget']) on(action + '-scribe', () => {
    const input = $('scribe-key'), pass = $('scribe-pass');
    if (action !== 'use' && action !== 'forget' && !R.host) throw Error('Encrypted storage is available in Premiere.');
    try {
      if (action === 'forget') { scribeKey = ''; if (R.host) R.write('scribe-vault', null); }
      else if (action === 'unlock') scribeKey = R.storage.unseal(R.read('scribe-vault'), pass.value);
      else {
        const value = candidate(input.value || (action === 'save' ? scribeKey : ''));
        if (action === 'save') R.write('scribe-vault', R.storage.seal(value, pass.value));
        scribeKey = value;
      }
      input.value = '';
      $('scribe-status').textContent = scribeKey ? (action === 'save' ? 'Encrypted copy saved · key loaded' : 'Key loaded for this session') : 'No key loaded';
      status($('scribe-status').textContent);
    } finally { pass.value = ''; }
  });
  on('use-key', () => { key = candidate($('api-key').value); $('api-key').value = ''; $('key-status').textContent = 'Key loaded for this session'; status('API key loaded in memory.'); });
  on('clear-key', () => { key = ''; $('api-key').value = ''; $('passphrase').value = ''; if (R.host) R.write('vault', null); $('key-status').textContent = 'No key loaded'; status('Session key and saved encrypted key removed.'); });
  on('save-key', () => { if (!R.host) throw new Error('The encrypted key vault is available in Premiere.'); const value = candidate($('api-key').value || key); R.write('vault', R.storage.seal(value, $('passphrase').value)); key = value; $('api-key').value = ''; $('passphrase').value = ''; $('key-status').textContent = 'Encrypted key saved; unlocked for this session'; status('Key encrypted with your passphrase. You will need it after restarting.'); });
  on('unlock-key', () => { if (!R.host) throw new Error('Open the Premiere panel to unlock a key.'); try { key = R.storage.unseal(R.read('vault'), $('passphrase').value); $('key-status').textContent = 'Saved key unlocked for this session'; status('Key unlocked.'); } finally { $('passphrase').value = ''; } });
  on('models', async signal => {
    if ($('api-key').value) { key = candidate($('api-key').value); $('api-key').value = ''; $('key-status').textContent = 'Key loaded for this session'; }
    status('Testing key and discovering models…');
    try {
      const provider = api(), models = await provider.models(signal);
      if (!models.length) throw new Error('No transcription models were returned for this key.');
      // Publish and persist transcription choices before handling the speech list.
      fill('model', modelOptions(models), settings.model);
      settings.model = $('model').value; settings.modelList = models; persistSettings();
      modelHint.textContent = models.length + ' transcription models loaded. Checking speech models…';
      try {
        const tts = await provider.models(signal, true);
        fill('tts-model', tts.length ? modelOptions(tts) : [{ value: '', label: 'No speech models returned' }], settings.ttsModel);
        settings.ttsModel = $('tts-model').value; settings.ttsModelList = tts; persistSettings();
        modelHint.textContent = models.length + ' transcription and ' + tts.length + ' speech models saved. Discovery does not confirm available quota.';
        status('Model lists loaded and saved. Choose your transcription model below.');
      } catch (error) {
        modelHint.textContent = models.length + ' transcription models saved. Speech discovery failed; previous speech choices are retained.';
        throw error;
      }
    } catch (error) {
      if (!settings.modelList || !settings.modelList.length) modelHint.textContent = 'Model discovery failed. Only the saved selection may be shown. Check the error and retry Test key & load models.';
      throw error;
    }
  }, true);
  ['model','tts-model'].forEach(id => $(id).addEventListener('change', () => { settings[id === 'model' ? 'model' : 'ttsModel'] = $(id).value; persistSettings(); }));
  on('choose-preset', async () => { const p = await R.pick('Choose Waveform Audio .epr preset'); if (p) { if (!/\.epr$/i.test(p)) throw new Error('Choose an .epr file.'); settings.preset = p; persistSettings(); $('preset-name').textContent = p; } });
  $('autosave-enabled').checked = settings.autosave !== false;
  $('autosave-enabled').addEventListener('change', () => { settings.autosave = $('autosave-enabled').checked; persistSettings(); $('autosave').textContent = settings.autosave ? 'Autosave enabled' : 'Autosave off'; });
  on('discard-draft', () => { R.write('draft', null); $('restore-card').hidden = true; status('Saved draft deleted. Current captions remain in the editor.'); });
  on('restore', async () => { const draft = R.read('draft'); if (!draft || draft.version !== 1) throw new Error('No compatible saved draft.'); const checked = C.sanitize(draft.rows); hookLayout = ['stack','banner','last'].includes(draft.hookLayout) ? draft.hookLayout : 'stack'; documentSequence = draft.sequenceId || ''; audioOffset = Number(draft.audioOffset) || 0; selected = 0; if (R.host && draft.audioPath) { try { await loadAudio(draft.audioPath, audioOffset); } catch (_) { jobWarnings = ['Saved audio could not be opened. Choose the audio file again.']; } } rows = checked.segments; history = new C.History(rows); render(); $('restore-card').hidden = true; status('Restored saved captions.'); });
  const savedModels = modelOptions(settings.modelList, settings.model), savedSpeechModels = modelOptions(settings.ttsModelList, settings.ttsModel);
  if (savedModels.length) fill('model', savedModels, settings.model);
  if (savedSpeechModels.length) fill('tts-model', savedSpeechModels, settings.ttsModel);
  modelHint.textContent = settings.modelList && settings.modelList.length ? 'Saved model list restored. Reload models after changing your API key; availability and quota can differ by project.' : 'Only the saved selection is restored. Click Test key & load models to fetch other choices.';
  try { C.wrap('test', settings.width || 42); } catch (_) { settings.width = 42; }
  try { C.wrap('test', { mode: 'words', wordsPerLine: settings.wordsPerLine || 5 }); } catch (_) { settings.wordsPerLine = 5; }
  $('line-width').value = settings.width || 42;
  $('line-break-mode').value = lineSettings().mode;
  $('words-per-line').value = lineSettings().wordsPerLine;
  lineModeUI();
  if (['local','gemini','scribe'].includes(settings.engine)) $('engine').value = settings.engine;
  localStatus();
  $('preset-name').textContent = settings.preset || 'Auto-detect at timeline export';
  $('restore-card').hidden = !(R.read('draft') || {}).rows;
  for (const id of ['source','audio-track','choose-audio']) $(id).addEventListener(id === 'choose-audio' ? 'click' : 'change', () => { $('cloud-consent').checked = false; });
  if (!R.host) { $('source').value = 'file'; ['choose-preset','models','generate-speech','transcribe'].forEach(id => { $(id).title = 'Available in the Premiere panel'; }); }
  render(); refresh();
  window.startUpdates(R, run, progress);
})();

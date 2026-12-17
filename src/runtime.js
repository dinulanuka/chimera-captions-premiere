(function () {
  'use strict';
  const cep = window.__adobe_cep__;
  const req = window.cep_node && window.cep_node.require || (typeof require === 'function' ? require : null);
  const host = !!(cep && req);
  let fs, path, storage, Gemini, wav, local, Scribe, findPreset, updates;
  if (host) {
    path = req('path'); fs = req('fs');
    const extension = path.dirname(req('url').fileURLToPath(window.location.href));
    const root = path.basename(path.dirname(extension)) === 'versions' && /^[a-f0-9]{64}$/.test(path.basename(extension))
      ? path.resolve(extension,'../..') : extension;
    updates = req(path.join(extension,'src/update-client.js')).client(root,req(path.join(extension,'package.json')).version);
    storage = req(path.join(extension, 'src/storage.js'));
    Gemini = req(path.join(extension, 'src/gemini.js')).Gemini;
    local = req(path.join(extension, 'src/local.js'));
    Scribe = req(path.join(extension, 'src/scribe.js')).Scribe;
    findPreset = req(path.join(extension, 'src/presets.js')).findPreset;
    wav = req(path.join(extension, 'src/wav.js'));
  }
  function call(method, args = {}) {
    if (!host) return Promise.reject(new Error('Open this panel in Premiere to use timeline actions.'));
    return new Promise((resolve, reject) => {
      const data = encodeURIComponent(JSON.stringify(args));
      // Only a fixed entry point is invoked. JSON quotes both string arguments.
      cep.evalScript('Chimera.dispatch(' + JSON.stringify(method) + ',' + JSON.stringify(data) + ')', result => {
        try { const envelope = JSON.parse(result); if (!envelope.ok) throw new Error(envelope.error || 'Premiere action failed.'); resolve(envelope.data); }
        catch (e) { reject(new Error(result === 'EvalScript error.' ? 'Premiere bridge failed to load. Restart the panel.' : e.message)); }
      });
    });
  }
  function unique(extension) { const dir = path.join(storage.root(), 'media'); fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); return path.join(dir, 'chimera-' + Date.now() + '-' + req('crypto').randomBytes(5).toString('hex') + '.' + extension); }
  function read(name) { if (host) return storage.read(name); try { return JSON.parse(localStorage.getItem('chimera-' + name)); } catch (_) { return null; } }
  function write(name, value) { if (host) storage.write(name, value); else localStorage.setItem('chimera-' + name, JSON.stringify(value)); }
  function download(content, name, mime = 'text/plain') { const blob = new Blob([content], { type: mime }), url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  async function save(content, extension, mime) {
    if (!host) { download(content, 'captions.' + extension, mime); return 'Downloads/captions.' + extension; }
    const choice = await call('pick', { save: true, title: 'Save .' + extension + ' file (include extension)' }); if (choice.cancelled) return null;
    let output = choice.path;
    // Never append to an existing filename: native save dialog must confirm the exact target.
    if (path.extname(output).toLowerCase() !== '.' + extension) throw new Error('Include .' + extension + ' in the filename when saving.');
    storage.atomic(output, content); return output;
  }
  async function pick(title) { const choice = await call('pick', { title }); return choice.cancelled ? null : choice.path; }
  window.CaptionRuntime = { host, call, unique, read, write, save, pick, fs, storage, Gemini, wav, local, Scribe, findPreset, updates,
    savePNG(canvas) {
      const file = unique('png');
      storage.atomic(file, req('buffer').Buffer.from(canvas.toDataURL('image/png').split(',')[1], 'base64'));
      return file;
    }, fileURL: p => host ? req('url').pathToFileURL(p).href : p };
})();

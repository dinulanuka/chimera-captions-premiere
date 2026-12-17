(function () {
  'use strict';
  const original = () => window.location.replace('index.html');
  const cep = window.__adobe_cep__;
  if (!cep) return original();
  const button = document.getElementById('recover');
  button.onclick = original;
  function fail() {
    document.getElementById('boot-state').textContent = 'Could not open this update. Reopen the panel to recover or use the original version.';
    button.hidden = false;
  }
  try {
    const req = window.cep_node && window.cep_node.require || require;
    const path = req('path');
    const root = path.dirname(req('url').fileURLToPath(window.location.href));
    const slot = req(path.join(root,'src','update-store.js')).store(root).start();
    if (slot.id === 'base') return original();
    // Only a verified release can supply this local host script. The base script is loaded by CEP.
    const file = path.join(slot.dir,'host','premiere.jsx');
    const load = '(function(){try{var prior=typeof Chimera==="undefined"?null:Chimera;$.evalFile(new File(' + JSON.stringify(file) +
      '));return prior!==Chimera && typeof Chimera.dispatch==="function"?"ready":"failed";}catch(e){return "failed";}})()';
    const timer = setTimeout(fail,15000);
    cep.evalScript(load, result => {
      clearTimeout(timer);
      if (result !== 'ready') return fail();
      window.location.replace('versions/' + slot.id + '/index.html');
    });
  } catch (_) { fail(); }
})();

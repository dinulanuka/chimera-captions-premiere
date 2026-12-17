(function () {
  'use strict';
  window.startUpdates = function (runtime, run, showProgress) {
    const $ = id => document.getElementById(id);
    const api = runtime.updates;
    if (!api) {
      $('update-card').hidden = true;
      return;
    }
    const prefs = runtime.read('update-prefs') || {};
    const remember = () => runtime.write('update-prefs',prefs);
    const message = text => { $('update-message').textContent = text; };
    const track = $('update-channel'), auto = $('auto-updates');
    track.value = prefs.channel === 'stable' ? 'stable' : 'beta';
    auto.checked = prefs.auto !== false;
    $('running-version').textContent = 'v' + api.current;
    let offer, checking, pending;
    function showOffer(value) {
      offer = value;
      $('update-offer').hidden = !value;
      $('update-banner').hidden = !value;
      if (!value) return;
      $('update-title').textContent = 'v' + value.version + ' · ' + value.channel + ' · ' + Math.ceil(value.bytes/1024) + ' KB';
      $('update-notes').textContent = value.notes;
      $('review-update').textContent = 'Chimera ' + value.version + ' available · Review';
    }
    function refresh() {
      const info = api.summary();
      pending = info.pending;
      $('restore-version').hidden = !info.previous || !!pending;
      $('restore-version').textContent = 'Restore v' + info.previous;
      $('check-updates').hidden = track.parentElement.hidden = !!pending;
      if (pending) {
        showOffer(null);
        message('v' + pending + ' is ready. Restart Premiere to switch versions.');
      } else if (info.notice) message(info.notice);
    }
    async function check(manual) {
      if (pending || checking) return;
      const controller = new AbortController();
      checking = controller;
      showOffer(null);
      message('Checking GitHub Releases…');
      try {
        const result = await api.check(track.value,controller.signal);
        if (controller.signal.aborted) return;
        prefs.lastCheck=Date.now(); remember();
        if (!result) message('No newer release on this channel.');
        else {
          showOffer(result);
          if (!manual && prefs.later===result.version) $('update-banner').hidden=true;
          message('Signed release available. Your current version stays available for rollback.');
        }
      } catch (e) {
        if (!controller.signal.aborted) message('Could not check for updates. ' + e.message);
      } finally { if (checking===controller) checking=null; }
    }
    function stopCheck() { if(checking)checking.abort(); checking=null; }
    track.onchange=()=>{
      stopCheck(); prefs.channel=track.value; prefs.lastCheck=0; prefs.later=''; remember(); check(true);
    };
    auto.onchange=()=>{
      prefs.auto=auto.checked; remember();
      if (auto.checked) check(true);
      else { stopCheck(); message('Automatic checks are off. You can still check manually.'); }
    };
    $('check-updates').onclick=()=>check(true);
    $('review-update').onclick=()=>{
      document.querySelector('[data-page=settings]').click();
      $('update-card').scrollIntoView({block:'center'});
      $('update-banner').hidden=true;
    };
    $('update-later').onclick=()=>{
      if (offer) { prefs.later=offer.version; remember(); }
      $('update-banner').hidden=true;
    };
    $('install-update').onclick=()=>run(async signal=>{
      if (!offer || pending) return;
      const version=offer.version;
      try {
        message('Downloading v' + version + '…');
        await api.install(version,signal,fraction=>showProgress({fraction,message:'Downloading signed update…'}));
        refresh();
        $('status').hidden=true;
      } catch (e) { message(e.message); throw e; }
    },true);
    $('restore-version').onclick=()=>run(()=>{
      stopCheck(); api.rollback(); refresh();
    });
    try {
      api.ready();
      refresh();
      const elapsed=Date.now()-Number(prefs.lastCheck || 0);
      if (auto.checked && $('engine').value!=='local' && (!prefs.lastCheck || elapsed<0 || elapsed>=6*3600000)) check(false);
    } catch (e) { message('Update recovery required. ' + e.message); }
  };
})();

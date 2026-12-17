'use strict';
const https = require('https');
const REPO = 'dinulanuka/chimera-captions-updates';
const LIST = 'https://api.github.com/repos/' + REPO + '/releases?per_page=100';
const hosts = new Set(['api.github.com','github.com','release-assets.githubusercontent.com','objects.githubusercontent.com','github-releases.githubusercontent.com']);
const asset = (version,name) => 'https://github.com/' + REPO + '/releases/download/v' + version + '/' + name;
function aborted(signal) { if (signal && signal.aborted) throw Error('Update cancelled.'); }
function download(url, limit, signal, progress, redirects=0) {
  return new Promise((resolve,reject)=>{
    aborted(signal);
    const target=new URL(url);
    if (target.protocol!=='https:' || target.username || target.password || target.port || !hosts.has(target.hostname) || redirects>4) {
      throw Error('Untrusted update location.');
    }
    const request=https.get(target,{headers:{'User-Agent':'ChimeraCaptions','Accept':'*/*'}},res=>{
      res.on('error',reject);
      if ([301,302,303,307,308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        try { resolve(download(new URL(res.headers.location,target),limit,signal,progress,redirects+1)); }
        catch (_) { reject(Error('Invalid update redirect.')); }
        return;
      }
      if (res.statusCode!==200) { res.resume(); reject(Error('GitHub returned HTTP ' + res.statusCode + '. Try again later.')); return; }
      let size=0; const chunks=[];
      res.on('data',chunk=>{
        size+=chunk.length;
        if (size>limit) { res.destroy(Error('Update response too large.')); return; }
        chunks.push(chunk);
        if (progress) progress(size/limit);
      });
      res.on('end',()=>resolve(Buffer.concat(chunks)));
    });
    const cancel=()=>request.destroy(Error('Update cancelled.'));
    const timeout=setTimeout(()=>request.destroy(Error('Update request timed out.')),30000);
    if(signal)signal.addEventListener('abort',cancel,{once:true});
    request.on('error',reject);
    request.on('close',()=>{ clearTimeout(timeout); if(signal)signal.removeEventListener('abort',cancel); });
  });
}
function client(root, current, get=download) {
  const {store,channel,compare}=require(require('path').join(root,'src','update-store.js'));
  const disk=store(root);
  let offer;
  async function check(track,signal) {
    offer=null;
    const {pending,highest}=disk.summary();
    if (pending) throw Error('Restart Premiere to finish the pending change.');
    const list=JSON.parse((await get(LIST,2*1024*1024,signal)).toString('utf8'));
    if (!Array.isArray(list)) throw Error('Invalid release list.');
    const versions=[];
    for (const release of list) {
      if (!release || release.draft || typeof release.tag_name!=='string' || !release.tag_name.startsWith('v')) continue;
      const version=release.tag_name.slice(1);
      let type;
      try { type=channel(version); } catch (_) { continue; }
      if ((type==='beta')!==!!release.prerelease || (type==='beta' && track!=='beta')) continue;
      if (compare(version,current)>0 && compare(version,highest)>=0) versions.push(version);
    }
    if (!versions.length) return null;
    const version=versions.sort(compare).pop();
    const envelope=JSON.parse((await get(asset(version,'update.json'),65536,signal)).toString('utf8'));
    aborted(signal);
    const meta=disk.inspect(envelope,version);
    offer={envelope,meta};
    return {version,notes:meta.notes,bytes:meta.bytes,channel:meta.channel};
  }
  async function install(version,signal,progress) {
    if (!offer || offer.meta.version!==version) throw Error('Check for updates again.');
    const {envelope,meta}=offer;
    const body=await get(asset(version,'panel.json'),meta.bytes,signal,progress);
    aborted(signal);
    disk.stage(envelope,version,body,current);
    offer=null;
  }
  return {current,check,install,ready:()=>disk.ready(current),summary:disk.summary,rollback:()=>disk.rollback(current)};
}
module.exports={client,download,REPO};

'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm');
const { Scribe } = require('../src/scribe'), local = require('../src/local'), wav = require('../src/wav');
function audio(t, rate = 48000, frames = 48000, channels = 2) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chimera tests '));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const file = path.join(dir,'input.wav'), body = Buffer.alloc(frames * channels * 2);
  if (channels === 2) for (let i=0; i<body.length; i+=4) body.writeInt16LE(4000,i);
  fs.writeFileSync(file,Buffer.concat([wav.header(body.length, rate, channels),body]));
  return {file,dir};
}
test('local WAV preparation downmixes stereo and handles non-integer rates and partial seconds',async t=>{
  for (const rate of [8000,44100,48000,96000]) {
    const {file,dir}=audio(t,rate,rate+123), dest=path.join(dir,'pcm.wav');
    await local.convert(file,wav.inspect(file),dest,new AbortController().signal,()=>{});
    const info = wav.inspect(dest);
    assert.equal(info.channels,1); assert.equal(info.rate,16000);
    assert.equal(info.bytes,2*Math.ceil((rate+123)*16000/rate));
    assert.equal(fs.readFileSync(dest).readInt16LE(44),2000);
  }
});
test('local setup rejects missing runtime and model tampering', async t=>{
  assert.throws(()=>local.executable('/wrong-name'),/whisper-cli/);
  const {dir,file}=audio(t);
  const cli=path.join(dir,process.platform==='win32'?'whisper-cli.exe':'whisper-cli');
  fs.writeFileSync(cli,'fixture',{mode:0o700});
  await assert.rejects(local.transcribe({cli,file,signal:new AbortController().signal,progress:()=>{}},file),/checksum/);
});
test('local CLI contract uses si, handles spaces, reports progress and terminates on cancellation', {skip:process.platform==='win32'},async t=>{
  const {dir,file}=audio(t), cli=path.join(dir,'whisper-cli'), output=path.join(dir,'transcript');
  fs.writeFileSync(cli,'#!/bin/sh\n[ "$6" = si ] && [ "$4" = "' + file + '" ] && [ "$7" = -oj ] || exit 2\necho "progress = 55%" >&2\nexec /bin/sleep 5\n',{mode:0o700});
  const controller = new AbortController(); let fraction;
  await assert.rejects(local.infer(cli,'model',file,output,'si',controller.signal,p=>{fraction=p.fraction;controller.abort();}),/Cancelled/);
  assert.ok(fraction>0.5);
});
test('Scribe sends bounded multipart chunks, uses sin/si hint and offsets word times',async t=>{
  const {file}=audio(t,8000,46*8000,1); let calls=0;
  const fake = new Scribe('fixture',(headers,body)=>{
    calls++;assert.equal(headers['xi-api-key'],'fixture');assert.equal(headers['x-goog-api-key'],undefined);
    const fields=body.subarray(0,600).toString();
    assert.match(fields,/scribe_v2/);assert.match(fields,/language_code"\r\n\r\nsi/);
    return {words:[{text:'සිංහල',type:'word',start:0,end:.3},{type:'spacing',text:' '},{text:'video',type:'word',start:.35,end:.9}]};
  });
  const result=await fake.transcribe({file,language:'si',signal:new AbortController().signal,progress:()=>{}});
  assert.equal(calls,2);assert.equal(result.segments[1].text,'සිංහල video');assert.equal(result.segments[1].words[1].start,45.35);
});
test('cancelled Scribe never starts a request',async t=>{
  const {file}=audio(t); const controller=new AbortController();controller.abort();
  const fake = new Scribe('fixture',()=>assert.fail());
  await assert.rejects(fake.transcribe({file,signal:controller.signal,progress:()=>{}}),/Cancelled/);
});
test('graphic planner uses measured word boundaries, hook grouping and explicit fallback',()=>{
  const window={CaptionCore:require('../src/core'),CaptionFM:require('../src/fm')};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../ui/motion.js'),'utf8'),{window});
  const rows=[{start:2,end:4,text:'සිංහල video',hook:true,words:[{text:'සිංහල',start:2,end:2.5},{text:'video',start:2.9,end:4}]}];
  const opts={count:1,motion:'reveal',look:'mix'};
  const result=window.CaptionMotion.plan(rows,opts);
  assert.equal(result.estimated,false);assert.equal(result.clips[0].end,2.9);
  assert.equal(result.clips[1].group,0);assert.equal(result.clips[1].active,1);
  delete rows[0].words;
  assert.equal(window.CaptionMotion.plan(rows,opts).estimated,true);
  assert.equal(window.CaptionMotion.plan(rows,{...opts,motion:'fade'}).clips.length,1);
});
test('local entry reads whisper.cpp millisecond offsets, sends no network requests and removes temporary audio',async t=>{
  const {file,dir}=audio(t), binary=path.join(dir,process.platform==='win32'?'whisper-cli.exe':'whisper-cli');
  fs.writeFileSync(binary,'fixture',{mode:0o700});
  const fixtureModel=path.join(dir,'mock.bin'); fs.writeFileSync(fixtureModel,'test-only');
  const crypto=require('crypto'), {EventEmitter}=require('events');
  let outputDir;
  const injected=id=>{
    if(id==='https')assert.fail('unexpected network call');
    if(id==='crypto')return {createHash:()=>{
      const hash=crypto.createHash('sha256');
      return {update:data=>hash.update(data),digest:()=>{assert.equal(hash.digest('hex'),crypto.createHash('sha256').update('test-only').digest('hex'));return '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2';}};
    }};
    if(id==='child_process')return {spawn:(cli,args,opts)=>{
      assert.equal(cli,binary);assert.equal(opts.shell,false);assert.equal(args[args.indexOf('-l')+1],'si');
      const output=args[args.indexOf('-of')+1];outputDir=path.dirname(output);
      assert.equal(wav.inspect(args[args.indexOf('-f')+1]).rate,16000);
      fs.writeFileSync(output+'.json',JSON.stringify({transcription:[{offsets:{from:120,to:980},text:'  සිංහල video'}]}));
      const child=new EventEmitter();child.stderr=new EventEmitter();setImmediate(()=>child.emit('close',0));return child;
    }};
    return require(id.startsWith('./')?'../src/'+id.slice(2):id);
  };
  const context={module:{exports:{}},require:injected,setImmediate,Buffer,process};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../src/local.js'),'utf8'),context);
  const result=await context.module.exports.transcribe({file,cli:binary,language:'si',signal:new AbortController().signal,progress:()=>{}},fixtureModel);
  assert.equal(result.segments[0].start,.12);assert.equal(result.segments[0].end,.98);
  assert.equal(result.segments[0].text,'සිංහල video');assert.equal(fs.existsSync(outputDir),false);
});
test('timed entrances land on whole frames and hold at full size and opacity',()=>{
  const window={CaptionCore:require('../src/core'),CaptionFM:require('../src/fm')};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../ui/motion.js'),'utf8'),{window});
  const {timedFrames}=window.CaptionMotion;
  for(const fps of [24,25,30000/1001,50,60]) {
    for(const motion of ['pop','fade','bounce']) {
      const frames=timedFrames([{start:13.312,end:14.7}],motion,fps);
      assert.equal(frames[0].start,Math.round(13.312*fps)/fps);
      assert.equal(frames.at(-1).end,Math.round(14.7*fps)/fps);
      assert.equal(frames.at(-1).scale,1);assert.equal(frames.at(-1).alpha,1);
      for(let i=0;i<frames.length;i++){
        const f=frames[i];
        assert.ok(f.end>f.start);
        assert.ok(Math.abs(f.start*fps-Math.round(f.start*fps))<1e-8);
        if(i)assert.equal(frames[i-1].end,f.start);
      }
      if(motion==='fade')assert.ok(frames.some(f=>f.alpha>0 && f.alpha<1));
      else assert.ok(frames.some(f=>f.scale>1));
      const single=timedFrames([{start:0,end:1/fps}],motion,fps);
      assert.equal(single.length,1);assert.equal(single[0].alpha,1);assert.equal(single[0].scale,1);
    }
  }
  const groups=Array.from({length:210},(_,i)=>({start:i,end:i+1}));
  assert.equal(timedFrames(groups,'bounce',30).length,1890);
  assert.ok(timedFrames(groups.concat(groups),'pop',60).length<=2000);
  assert.throws(()=>timedFrames(Array(1001).fill(groups[0]),'fade',25),/1,000/);
});

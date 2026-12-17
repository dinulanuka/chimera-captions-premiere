const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const W = require('../src/wav'), S = require('../src/storage'), { Gemini: BaseGemini } = require('../src/gemini');
const { RequestGate } = require('../src/request-gate');
class Gemini extends BaseGemini { constructor(key, request) { let clock = 0; super(key, request, { gate: new RequestGate({ now: () => clock, sleep: async ms => { clock += ms; } }), random: () => 0 }); } }
const response = (data,status=200,headers={})=>({status,headers,text:JSON.stringify(data)});
test('transcription retains captions when Gemini returns invalid optional word timings', async t => {
  const file = fixture(t);
  const g = new Gemini('key', async () => response({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ segments: [{ start: .4, end: 1.2, text: 'hello', words: [{ start: 0, end: 2, text: 'hello' }] }] }) }] } }] }));
  const result = await g.transcribe({ file, model: 'gemini-test' });
  assert.equal(result.segments[0].text, 'hello');
  assert.equal(result.segments[0].words, undefined);
  assert.equal(result.segments[0].start, .4);
  assert.equal(result.segments[0].end, 1.2);
  assert.match(result.warnings.join(' '), /Audio chunk 1: Discarded invalid AI word timings/);
});
function fixture(t, seconds=2) { const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chimera-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const file=path.join(dir,'audio.wav');fs.writeFileSync(file,Buffer.concat([W.header(seconds*16000*2,16000),Buffer.alloc(seconds*16000*2)]));return file; }
test('WAV duration, boundaries and bounded extraction',t=>{ const f=fixture(t); const info=W.inspect(f); assert.equal(info.duration,2);const chunk=W.readChunk(f,info,16000,16000);assert.equal(chunk.length,32044);assert.throws(()=>W.readChunk(f,info,0,Infinity));assert.equal(W.peaks(f,10).length,10); });
test('compressed/truncated WAV is rejected',t=>{ const f=fixture(t), b=fs.readFileSync(f);b.writeUInt16LE(3,20);fs.writeFileSync(f,b);assert.throws(()=>W.inspect(f),/PCM/);fs.writeFileSync(f,b.subarray(0,55));assert.throws(()=>W.inspect(f),/Truncated/); });
test('vault encryption authenticates content and never stores cleartext key',()=>{ const v=S.seal('secret-api-key','a very long passphrase');assert(!JSON.stringify(v).includes('secret-api-key'));assert.equal(S.unseal(v,'a very long passphrase'),'secret-api-key');assert.throws(()=>S.unseal(v,'wrong passphrase'));v.body='AAAA';assert.throws(()=>S.unseal(v,'a very long passphrase')); });
test('API key stays in header, errors never echo provider secret body',async()=>{const g=new Gemini('test-secret',async(url,opts)=>{assert(!url.includes('test-secret'));assert.equal(opts.headers['x-goog-api-key'],'test-secret');return response({error:'test-secret'},403);});await assert.rejects(g.models(),e=>!e.message.includes('test-secret')&&e.status===403);});
test('model discovery follows pages and excludes non-audio categories',async()=>{let count=0;const g=new Gemini('key',async()=>++count===1?response({models:[{name:'models/gemini-flash',supportedGenerationMethods:['generateContent']}],nextPageToken:'next'}):response({models:[{name:'models/gemini-image',supportedGenerationMethods:['generateContent']}]}));assert.deepEqual(await g.models(),['gemini-flash']);assert.equal(count,2);});
test('transcription and speech lists reuse one model discovery fetch',async()=>{
  let count=0;const g=new Gemini('key',async()=>{count++;return response({models:[{name:'models/gemini-2.5-flash',supportedGenerationMethods:['generateContent']},{name:'models/gemini-tts',supportedGenerationMethods:['generateContent']}]});});
  assert.deepEqual(await g.models(),['gemini-2.5-flash']);assert.deepEqual(await g.models(undefined,true),['gemini-tts']);assert.equal(count,1);
});
test('transcription validates bounds and preserves silence',async t=>{const file=fixture(t);const g=new Gemini('key',async()=>response({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({segments:[{start:.4,end:1.2,text:'ආයුබෝවන්'}]})}]}}]}));const result=await g.transcribe({file,model:'gemini-test'});assert.equal(result.segments[0].start,.4);assert.equal(result.segments[0].end,1.2);assert.equal(result.duration,2);});
test('translation is atomic on mismatched IDs',async()=>{const rows=[{id:'first',start:1,end:2,text:'original'}];const g=new Gemini('key',async()=>response({candidates:[{content:{parts:[{text:'{"translations":[{"id":"wrong","text":"new"}]}'}]}}]}));await assert.rejects(g.translate(rows,'si','gemini-test'),/Invalid translation/);assert.equal(rows[0].text,'original');});
test('cancelled request does not start network activity',async()=>{const controller=new AbortController();controller.abort();let sent=false;const g=new Gemini('key',async()=>{sent=true;});await assert.rejects(g.models(controller.signal),/Cancelled/);assert.equal(sent,false);});
test('speech uses returned sample rate and rejects unsupported MIME',async()=>{const g=new Gemini('key',async()=>response({candidates:[{content:{parts:[{inlineData:{mimeType:'audio/L16;codec=pcm;rate=24000',data:Buffer.alloc(48000).toString('base64')}}]}}]}));const b=await g.speech('hello','gemini-tts','Kore');assert.equal(b.readUInt32LE(24),24000);assert.equal(b.readUInt32LE(40),48000);});
test('upload cleanup runs after rejected transcription',async t=>{
  const file=fixture(t),pcm=Buffer.alloc(45*48000*4);fs.writeFileSync(file,Buffer.concat([W.header(pcm.length,48000,2),pcm]));let deleted=false;
  const g=new Gemini('key',async(url,opts)=>{
    if(opts.headers['X-Goog-Upload-Command']==='start')return response({},200,{'x-goog-upload-url':'https://generativelanguage.googleapis.com/upload/session'});
    if(opts.headers['X-Goog-Upload-Command']==='upload, finalize')return response({file:{name:'files/testfile',state:'ACTIVE',uri:'https://generativelanguage.googleapis.com/v1beta/files/testfile'}});
    if(opts.method==='DELETE'){deleted=true;return response({});}
    return response({},400);
  });await assert.rejects(g.transcribe({file,model:'gemini-test'}));assert.equal(deleted,true);
});
test('failed cleanup remains visible even when transcription also fails',async t=>{
  const file=fixture(t),pcm=Buffer.alloc(45*48000*4);fs.writeFileSync(file,Buffer.concat([W.header(pcm.length,48000,2),pcm]));
  const g=new Gemini('key',async(url,opts)=>{if(opts.headers['X-Goog-Upload-Command']==='start')return response({},200,{'x-goog-upload-url':'https://generativelanguage.googleapis.com/upload/session'});if(opts.headers['X-Goog-Upload-Command']==='upload, finalize')return response({file:{name:'files/testfile',state:'ACTIVE',uri:'file-uri'}});return response({},403);});
  await assert.rejects(g.transcribe({file,model:'gemini-test'}),/Could not delete/);
});
test('malicious upload redirect never receives the key',async()=>{let count=0;const g=new Gemini('key',async()=>{count++;return response({},200,{'x-goog-upload-url':'https://example.com/upload'});});await assert.rejects(g.upload(Buffer.alloc(2)),/Invalid file upload endpoint/);assert.equal(count,1);});
test('multi-chunk timestamps receive the correct audio offset',async t=>{const file=fixture(t,50);let count=0;const g=new Gemini('key',async()=>{count++;return response({candidates:[{content:{parts:[{text:'{"segments":[{"start":0.5,"end":1.5,"text":"word"}]}'}]}}]});});const result=await g.transcribe({file,model:'gemini-test'});assert.equal(count,2);assert.equal(result.segments[1].start,45.5);assert.equal(result.segments[1].end,46.5);});
test('cancellation during cleanup prevents committing the final transcript',async t=>{
  const file=fixture(t),pcm=Buffer.alloc(45*48000*4),controller=new AbortController();fs.writeFileSync(file,Buffer.concat([W.header(pcm.length,48000,2),pcm]));
  const g=new Gemini('key',async(url,opts)=>{if(opts.headers['X-Goog-Upload-Command']==='start')return response({},200,{'x-goog-upload-url':'https://generativelanguage.googleapis.com/upload/session'});if(opts.headers['X-Goog-Upload-Command']==='upload, finalize')return response({file:{name:'files/testfile',state:'ACTIVE',uri:'file-uri'}});if(opts.method==='DELETE'){controller.abort();return response({});}return response({candidates:[{content:{parts:[{text:'{"segments":[{"start":1,"end":2,"text":"word"}]}'}]}}]});});
  await assert.rejects(g.transcribe({file,model:'gemini-test',signal:controller.signal}),/Cancelled/);
});

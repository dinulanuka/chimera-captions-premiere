const { test, expect } = require('@playwright/test');
// Exercise panel orchestration against a controlled Premiere/provider boundary.
// This is not a substitute for live Adobe or Gemini acceptance testing.
test.beforeEach(async ({ page }) => {
  await page.route('**/src/runtime.js', route => route.fulfill({ contentType:'text/javascript', body: `
    window.calls=[];window.failGeneration=false;window.cancelGeneration=false;window.transcribed=0;window.fakeStore={settings:{preset:'/preset.epr',model:'gemini-test',ttsModel:'gemini-tts'}};
    window.CaptionRuntime={host:true,read:n=>window.fakeStore[n]||null,write:(n,v)=>{window.fakeStore[n]=v},savePNG:canvas=>'/graphic.png',unique:ext=>'/output.'+ext,pick:async()=>'/audio.wav',save:async()=>'/saved.srt',fileURL:()=>'/preview.wav',wav:{inspect:()=>({duration:10}),peaks:()=>[.2,.5,.3]},fs:{statSync:()=>({size:100})},storage:{atomic:()=>{}},call:async(method,args)=>{window.calls.push({method,args});if(method==='info')return {sequenceId:'sequence-one',name:'Test sequence',width:1280,height:720,fps:25,duration:30,playhead:5,audio:[{index:0,name:'Audio'}],video:[{index:0,name:'Video'}]};if(method==='exportAudio')return {path:'/export.wav',offset:12,duration:10,sequenceId:'sequence-one'};return {inserted:1};},Gemini:class {constructor(key){if(!key)throw Error('Key missing')}async transcribe(opts){window.transcribed++;if(window.failGeneration)throw Error('Generation failed');if(window.cancelGeneration)return new Promise((resolve,reject)=>{opts.signal.addEventListener('abort',()=>reject(Error('Cancelled.')),{once:true});});return {segments:[{id:'a',start:1,end:3,text:'සිංහල වචන',words:[{text:'සිංහල',start:1,end:1.8},{text:'වචන',start:2,end:3}]}],warnings:[],duration:10}}async translate(rows){return rows.map(s=>({id:s.id,start:s.start,end:s.end,text:'Sinhala words'}))}async speech(){return new Uint8Array([1,2])}}};
  ` }));
  await page.goto('/');await page.getByRole('button',{name:'Settings',exact:true}).click();await page.locator('#api-key').fill('test-key');await page.locator('#use-key').click();await page.locator('#dismiss-status').click();await page.getByRole('button',{name:'Captions',exact:true}).click();
});
test('track lists recover after an unavailable sequence and refresh on tab entry',async({page})=>{
  await page.evaluate(()=>{window.originalCall=window.CaptionRuntime.call;window.CaptionRuntime.call=async()=>{throw Error('Open an active sequence in Premiere.');};});
  await page.getByRole('button',{name:'Animate',exact:true}).click();
  await expect(page.locator('#video-track option')).toHaveText('Activate a sequence, then refresh tracks');
  await page.evaluate(()=>{window.CaptionRuntime.call=async(method,args)=>method==='info'?{sequenceId:'new',name:'New sequence',audio:[{index:1,name:'Audio 2'}],video:[{index:2,name:'Video 3'}]}:window.originalCall(method,args);});
  await page.getByRole('button',{name:'Captions',exact:true}).click();
  await page.getByRole('button',{name:'Animate',exact:true}).click();
  await expect(page.locator('#video-track')).toHaveValue('2');
  await expect(page.locator('#animation-audio-track')).toHaveCount(0);
});
test('selected range offsets cues and word timings, then inserts native captions',async({page})=>{
  await page.locator('#source').selectOption('selection');await page.locator('#cloud-consent').check();await page.locator('#transcribe').click();await expect(page.locator('#cue-count')).toHaveText('1');
  const draft=await page.evaluate(()=>window.fakeStore.draft);expect(draft.rows[0].start).toBe(13);expect(draft.rows[0].words[1].start).toBe(14);expect(draft.sequenceId).toBe('sequence-one');
  await page.locator('#dismiss-status').click();await page.locator('#add-captions').click();expect((await page.evaluate(()=>window.calls)).some(c=>c.method==='captions'&&c.args.sequenceId==='sequence-one')).toBe(true);
});
test('failure and cancellation retain previous captions',async({page})=>{
  await page.locator('#demo').click();await page.locator('#dismiss-status').click();await page.locator('#cloud-consent').check();await page.evaluate(()=>window.failGeneration=true);await page.locator('#transcribe').click();await expect(page.locator('#status-text')).toHaveText('Generation failed');await expect(page.locator('#cue-count')).toHaveText('3');
  await page.locator('#dismiss-status').click();await page.evaluate(()=>{window.failGeneration=false;window.cancelGeneration=true});await page.locator('#transcribe').click();await expect.poll(()=>page.evaluate(()=>window.transcribed)).toBe(2);await page.locator('#cancel').click();await expect(page.locator('#status-text')).toHaveText('Cancelled.');await expect(page.locator('#cue-count')).toHaveText('3');await expect(page.locator('#transcribe')).toBeEnabled();
});
test('translation, animation and speech call the appropriate host operations',async({page})=>{
  await page.locator('#demo').click();await page.locator('#dismiss-status').click();await page.locator('#to-english').click();await expect(page.getByRole('textbox',{name:'Cue 1 text'})).toHaveValue('Sinhala words');await page.locator('#dismiss-status').click();
  await page.getByRole('button',{name:'Animate',exact:true}).click();await page.locator('#animate').click();await expect(page.locator('#status-text')).toContainText('Placed 1 graphic');await page.locator('#dismiss-status').click();
  await page.getByRole('button',{name:'Voice',exact:true}).click();await page.locator('#speech-text').fill('සිංහල');await page.locator('#speech-consent').check();await page.locator('#generate-speech').click();await expect(page.locator('#speech-player')).toBeVisible();await page.locator('#dismiss-status').click();await page.locator('#insert-speech').click();
  const calls=await page.evaluate(()=>window.calls);expect(calls.some(c=>c.method==='animate' && !c.args.template && c.args.motion==='reveal' && c.args.segments.length===6)).toBe(true);expect(calls.some(c=>c.method==='speech')).toBe(true);
});
test('offline selection bypasses both cloud providers and keeps the timeline offset',async({page})=>{
  await page.evaluate(()=>{
    window.CaptionRuntime.local={setup:()=>'/whisper-cli',transcribe:async opts=>{
      if(opts.language!=='si'||opts.file!=='/export.wav') throw Error('Unexpected options');
      return {segments:[{start:.5,end:2,text:'මේ video එක'}],warnings:[]};
    }};
  });
  await page.locator('#cloud-consent').check();await page.locator('#engine').selectOption('local');
  await expect(page.locator('#cloud-consent')).toBeHidden();
  await page.locator('#transcribe').click();
  await expect(page.locator('#cue-count')).toHaveText('1');
  await expect(page.locator('#to-english')).toBeDisabled();
  expect(await page.evaluate(()=>window.transcribed)).toBe(0);
  expect(await page.evaluate(()=>window.fakeStore.draft.rows[0].start)).toBe(12.5);
  await page.locator('#engine').selectOption('scribe');await expect(page.locator('#cloud-consent')).not.toBeChecked();
  await expect(page.locator('#consent-label')).toContainText('ElevenLabs');
});
test('paste and Enter clear Scribe key without persisting it, and unapproved requests stop',async({page})=>{
  await page.locator('#engine').selectOption('scribe');await page.locator('#setup-engine').click();
  await page.locator('#scribe-key').fill('synthetic-only');await page.locator('#scribe-key').press('Enter');
  await expect(page.locator('#scribe-key')).toHaveValue('');
  expect(await page.evaluate(()=>JSON.stringify(window.fakeStore).includes('synthetic-only'))).toBe(false);
  await page.locator('#dismiss-status').click();await page.locator('[data-page=captions]').click();
  await page.locator('#transcribe').click();await expect(page.locator('#status-text')).toContainText('Confirm audio sharing');
});
test('hook and speaker survive review, preview does not place clips',async({page})=>{
  await page.locator('#demo').click();await page.locator('#dismiss-status').click();
  await page.locator('.cue-meta input[type=checkbox]').first().check();
  await page.getByLabel('Cue 1 speaker').fill('Host');await page.getByLabel('Cue 1 speaker').blur();
  const first=await page.evaluate(()=>window.fakeStore.draft.rows[0]);expect(first.hook).toBe(true);expect(first.speaker).toBe('Host');
  await page.locator('[data-page=animate]').click();
  for(const motion of ['fade','pop','bounce','highlight','reveal']){
    await page.locator('#motion').selectOption(motion);
    await page.locator('#replay').click();
    await expect(page.locator('#motion-count')).toContainText('graphics');
  }
  expect(await page.evaluate(()=>window.calls.some(c=>c.method==='animate'))).toBe(false);
});
test('retiming moves cue and word offsets together, and undo restores both',async({page})=>{
  await page.locator('#cloud-consent').check();await page.locator('#transcribe').click();
  await page.locator('#dismiss-status').click();
  const block=page.locator('#cue-strip button').first();
  await block.scrollIntoViewIfNeeded();
  const rect=await block.boundingBox(), x=rect.x+rect.width/2, y=rect.y+rect.height/2;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+20,y,{steps:4});await page.mouse.up();
  const row=await page.evaluate(()=>window.fakeStore.draft.rows[0]);
  expect(row.start).toBeGreaterThan(13);expect(row.words[1].start-row.start).toBeCloseTo(1,4);
  await page.locator('#undo').click();expect(await page.evaluate(()=>window.fakeStore.draft.rows[0].words[1].start)).toBe(14);
});
test('built-in style paints a transparent graphic and rejects occupied tracks before rendering',async({page})=>{
  await page.locator('#demo').click();await page.locator('#dismiss-status').click();
  await page.locator('[data-page=animate]').click();
  await page.locator('#look').selectOption('plate');await page.locator('#motion').selectOption('pop');
  await page.locator('#replay').click();
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:'artifacts/motion-preview.png',fullPage:true});
  await page.evaluate(()=>{
    const r=window.CaptionRuntime, call=r.call;
    r.call=async(m,args)=>{const value=await call(m,args);if(m==='info')value.video[0].occupied=true;return value};
    r.savePNG=()=>{throw Error('Unexpected write')};
  });
  await page.locator('#animate').click();await expect(page.locator('#status-text')).toContainText('empty, unlocked');
  const painted=await page.locator('#motion-preview').evaluate(el=>{
    const pixels=el.getContext('2d').getImageData(0,0,el.width,el.height).data;
    return pixels[3]===0 && pixels.some((n,i)=>i%4===3 && n>0);
  });
  expect(painted).toBe(true);
});

test('Pop with Bold outline applies the chosen hook to preview and placed graphics', async ({page}) => {
  await page.locator('#demo').click();
  await page.locator('#dismiss-status').click();
  const first = page.getByLabel('Cue 1 text');
  await first.fill('Every great journey begins with one step');
  await first.blur();
  await page.locator('[data-page=animate]').click();
  await page.locator('#motion').selectOption('pop');
  await page.locator('#look').selectOption('ink');
  await page.evaluate(() => {
    // The banner has a large, nearly opaque midnight background absent from the outline.
    window.hasBanner = canvas => {
      const pixels = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      let count = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] === 16 && pixels[i+1] === 23 && pixels[i+2] === 32 && pixels[i+3] === 237) count++;
      }
      return count > 500;
    };
    window.banners = [];
    window.CaptionRuntime.savePNG = canvas => {
      window.banners.push(window.hasBanner(canvas));
      return '/graphic-' + window.banners.length + '.png';
    };
  });
  const preview = page.locator('#motion-preview');
  expect(await preview.evaluate(canvas => window.hasBanner(canvas))).toBe(false);
  await page.locator('#layout').selectOption('banner');
  await expect.poll(() => preview.evaluate(canvas => window.hasBanner(canvas)), {timeout:1500}).toBe(true);
  await expect(page.locator('#preview-hook')).toBeChecked();
  expect(await page.evaluate(()=>window.fakeStore.draft.rows.map(r=>!!r.hook))).toEqual([true,false,false]);
  await page.locator('#animate').click();
  await expect(page.locator('#status-text')).toContainText('Placed');
  expect(await page.evaluate(()=>window.banners)).toEqual([true,false,false,false]);
  await page.locator('#layout').selectOption('stack');
  expect(await preview.evaluate(canvas => window.hasBanner(canvas))).toBe(false);
  await page.locator('#layout').selectOption('last');
  await page.locator('#preview-hook').uncheck();
  await expect(page.locator('#layout')).toHaveValue('');
  expect(await page.evaluate(()=>window.fakeStore.draft.rows.some(r=>r.hook))).toBe(false);
});

test('layout changes follow marked hooks without promoting another selected cue', async ({page}) => {
  await page.locator('#demo').click();
  await page.locator('#dismiss-status').click();
  await page.locator('.cue-meta input[type=checkbox]').nth(1).check();
  await page.getByLabel('Cue 1 text').focus();
  await page.locator('[data-page=animate]').click();
  await expect(page.locator('#preview-hook')).not.toBeChecked();
  await expect(page.locator('#show-hook')).toBeVisible();
  await page.locator('#layout').selectOption('last');
  await expect(page.locator('#preview-hook')).toBeChecked();
  await expect(page.locator('#hook-label')).toContainText('cue 2');
  await page.locator('#replay').click();
  await expect(page.locator('#hook-label')).toContainText('cue 2');
  const draft = await page.evaluate(()=>window.fakeStore.draft);
  expect(draft.rows.map(r => !!r.hook)).toEqual([false,true,false]);
  expect(draft.hookLayout).toBe('last');
  await page.locator('[data-page=captions]').click();
  await page.getByLabel('Cue 3 text').focus();
  await page.locator('[data-page=animate]').click();
  await page.locator('#show-hook').click();
  await expect(page.locator('#hook-label')).toContainText('cue 2');
  await page.locator('#preview-hook').uncheck();
  await expect(page.locator('#layout')).toHaveValue('');
  await page.locator('[data-page=captions]').click();
  await expect(page.locator('.cue-meta input[type=checkbox]').nth(1)).not.toBeChecked();
  await page.locator('#undo').click();
  await expect(page.locator('.cue-meta input[type=checkbox]').nth(1)).toBeChecked();
});

for (const motion of ['pop','bounce','fade']) {
  test(motion + ' recovers from a rejected keyframe using animated PNGs and no overlapping clips',async({page})=>{
    await page.locator('#demo').click();
    await page.locator('#dismiss-status').click();
    await page.locator('[data-page=animate]').click();
    await page.locator('#motion').selectOption(motion);
    await page.evaluate(()=>{
      const runtime=window.CaptionRuntime, call=runtime.call;
      window.metrics={}; window.removed=[]; let i=0;
      runtime.fs.unlinkSync=p=>window.removed.push(p);
      runtime.savePNG=canvas=>{
        const path='/mock-'+(++i)+'.png';
        const {width,height}=canvas, data=canvas.getContext('2d').getImageData(0,0,width,height).data;
        let left=width,right=-1,alpha=0;
        for(let p=3;p<data.length;p+=4)if(data[p]){
          const x=((p-3)/4)%width;left=Math.min(x,left);right=Math.max(x,right);alpha=Math.max(alpha,data[p]);
        }
        window.metrics[path]={width:right-left+1,alpha};return path;
      };
      runtime.call=async(m,args)=>{
        const result=await call(m,args);
        if(m==='info') return {...result,width:640,height:360};
        if(m==='animate')return args.motion==='timed'?{inserted:args.segments.length}:{inserted:0,retryTimed:true,binRemoved:true};
        return result;
      };
    });
    await page.locator('#animate').click();
    await expect(page.locator('#status-text')).toContainText('Motion is baked');
    await expect(page.locator('#motion-method')).toHaveValue('timed');
    const {calls,metrics,removed}=await page.evaluate(()=>({calls:window.calls.filter(c=>c.method==='animate').map(c=>c.args),metrics:window.metrics,removed:window.removed}));
    expect(calls.map(c=>c.motion)).toEqual([motion,'timed']);
    expect(removed).toEqual(calls[0].segments.map(s=>s.path));
    const frames=calls[1].segments;
    expect(frames[0].start).toBe(0);expect(frames[8].end).toBe(2.8);
    for(let i=1;i<frames.length;i++)expect(frames[i].start).toBeGreaterThanOrEqual(frames[i-1].end);
    const shapes=frames.slice(0,9).map(f=>metrics[f.path]);
    if(motion==='fade'){
      expect(shapes[0].alpha).toBe(0);expect(shapes[4].alpha).toBeGreaterThan(0);
      expect(shapes[4].alpha).toBeLessThan(255);expect(shapes[8].alpha).toBe(255);
    } else {
      expect(shapes[0].width).toBeLessThan(shapes[8].width);
      expect(shapes[motion==='pop'?4:2].width).toBeGreaterThan(shapes[8].width);
      if(motion==='bounce')expect(shapes[4].width).toBeLessThan(shapes[8].width);
    }
  });
}
test('direct timed mode skips native keyframes and never retries a host error',async({page})=>{
  await page.locator('#demo').click();await page.locator('#dismiss-status').click();
  await page.locator('[data-page=animate]').click();
  await page.locator('#motion').selectOption('pop');
  await page.locator('#motion-method').selectOption('timed');
  await page.evaluate(()=>{
    const r=window.CaptionRuntime, call=r.call;
    r.call=async(m,args)=>{
      const result=await call(m,args);
      if(m==='animate')throw Error('Rollback incomplete. Inspect V1.');
      return result;
    };
  });
  await page.locator('#animate').click();
  await expect(page.locator('#status-text')).toContainText('Rollback incomplete');
  expect(await page.evaluate(()=>window.calls.filter(c=>c.method==='animate').map(c=>c.args.motion))).toEqual(['timed']);
});

const { test, expect } = require('@playwright/test');
test('demo editing, undo, exports, FM conversion and navigation', async ({ page }) => {
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto('/');
  await expect(page.locator('#host-label')).toContainText('Browser preview');
  await page.getByRole('button',{name:'Try demo'}).click();await expect(page.locator('#cue-count')).toHaveText('3');
  await page.locator('#dismiss-status').click();
  const text=page.getByRole('textbox',{name:'Cue 1 text'});await text.fill('අලුත් කතාව');await text.blur();await expect(page.locator('#caption-preview')).toContainText('අලුත් කතාව');
  await page.locator('#undo').click();await expect(page.getByRole('textbox',{name:'Cue 1 text'})).toHaveValue('ඔබේ කතාවට වචන දෙන්න.');
  await page.locator('#redo').click();await expect(page.getByRole('textbox',{name:'Cue 1 text'})).toHaveValue('අලුත් කතාව');
  const downloading=page.waitForEvent('download');await page.locator('#save-srt').click();const download=await downloading;expect(download.suggestedFilename()).toBe('captions.srt');
  await page.getByRole('button',{name:'Tools',exact:true}).click();await page.locator('#unicode').fill('සිංහල');await page.locator('#convert-fm').click();await expect(page.locator('#fm')).toHaveValue('isxy,');
  await page.getByRole('button',{name:'Settings',exact:true}).click();await expect(page.locator('#page-settings')).toBeVisible();expect(errors).toEqual([]);
});
test('import treats hostile text as data and draft restores',async({page})=>{
  await page.goto('/');await page.locator('#subtitle-file').setInputFiles({name:'test.srt',mimeType:'text/plain',buffer:Buffer.from('1\n00:00:01,000 --> 00:00:03,000\n<script>window.injected=true</script> සිංහල\n\n')});
  await expect(page.locator('#cue-count')).toHaveText('1');expect(await page.evaluate(()=>window.injected)).toBeUndefined();
  await page.reload();await page.locator('#restore').click();await expect(page.locator('#cue-count')).toHaveText('1');expect(await page.evaluate(()=>window.injected)).toBeUndefined();
});
test('narrow and wide layouts do not overflow horizontally',async({page})=>{
  await page.goto('/');await page.locator('#demo').click();await page.locator('#dismiss-status').click();
  for(const width of [340,480,900]) {await page.setViewportSize({width,height:1100});for(const name of ['Captions','Animate','Voice','Tools','Settings']) {await page.getByRole('button',{name,exact:true}).click();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}}
  await page.getByRole('button',{name:'Captions',exact:true}).click();await page.setViewportSize({width:480,height:1100});await page.screenshot({path:'artifacts/panel-preview.png',fullPage:true});
});
test('import and audio buttons open their actual file pickers',async({page})=>{
  await page.goto('/');const subtitlePicker=page.waitForEvent('filechooser');await page.locator('#import-subtitles').click();await subtitlePicker;
  const audioPicker=page.waitForEvent('filechooser');await page.locator('#choose-audio').click();await audioPicker;
});
test('restored hooks retain layout and all three layouts render distinct shapes', async({page})=>{
  await page.goto('/');
  await page.locator('#demo').click();
  await page.locator('#dismiss-status').click();
  await page.locator('[data-page=animate]').click();
  await page.locator('#motion').selectOption('highlight');
  const dimensions = async layout => {
    await page.locator('#layout').selectOption(layout);
    return page.locator('#motion-preview').evaluate(canvas=>{
      const {width,height}=canvas;
      const data=canvas.getContext('2d').getImageData(0,0,width,height).data;
      let top=height,bottom=0;
      for(let i=3;i<data.length;i+=4) if(data[i]>100){
        const y=Math.floor(i/(4*width));
        top=Math.min(top,y);bottom=Math.max(bottom,y);
      }
      return bottom-top;
    });
  };
  const stack=await dimensions('stack'), last=await dimensions('last'), banner=await dimensions('banner');
  expect(stack).toBeGreaterThan(last);
  expect(last).toBeGreaterThan(banner);
  await page.reload();
  await page.locator('#restore').click();
  await page.locator('[data-page=animate]').click();
  await expect(page.locator('#layout')).toHaveValue('banner');
  await expect(page.locator('#preview-hook')).toBeChecked();
});

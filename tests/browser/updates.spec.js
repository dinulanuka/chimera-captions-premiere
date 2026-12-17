const {test,expect}=require('@playwright/test');
async function open(page,options={}) {
  await page.addInitScript(opts=>{window.opts=opts;}, options);
  await page.route('**/src/runtime.js',route=>route.fulfill({contentType:'text/javascript',body:`
    window.updateCalls=[];
    let pending=null;
    window.CaptionRuntime={
      host:true,read:key=>key==='settings'?{engine:opts.engine}:JSON.parse(localStorage.getItem(key)||'null'),
      write:(key,value)=>localStorage.setItem(key,JSON.stringify(value)),
      call:async()=>({name:'Test sequence',audio:[],video:[]}),
      updates:{
        current:'1.0.6',ready(){updateCalls.push('ready')},
        summary(){return {pending,previous:opts.previous}},
        rollback(){updateCalls.push('rollback');pending=opts.previous},
        async check(track){updateCalls.push(track);return track==='stable'?null:{version:'1.0.7-beta.1',channel:'beta',bytes:1024,notes:'<b>Motion fix</b>'}},
        async install(version,signal,progress){
          updateCalls.push('install');progress(.3);
          if(opts.cancel)return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('Update cancelled.'))));
          pending=version;
        }
      }
    };`}));
  await page.goto('/');
}
test('auto check shows signed notes as text, Later dismisses, manual check stages only on click',async({page})=>{
  await open(page);await expect(page.locator('#review-update')).toBeVisible();
  await page.locator('#update-later').click();await page.reload();
  await expect(page.locator('#review-update')).toBeHidden();
  await page.locator('[data-page=settings]').click();
  await page.locator('#check-updates').click();
  await expect(page.locator('#update-notes')).toHaveText('<b>Motion fix</b>');
  await expect(page.locator('#update-notes b')).toHaveCount(0);
  expect(await page.evaluate(()=>updateCalls)).toEqual(['ready','beta']);
  await page.locator('#install-update').click();
  await expect(page.locator('#update-message')).toContainText('Restart Premiere');
  await expect(page.locator('#install-update')).toBeHidden();
});
test('offline startup skips GitHub and stable channel filters beta releases',async({page})=>{
  await open(page,{engine:'local'});
  expect(await page.evaluate(()=>updateCalls)).toEqual(['ready']);
  await page.locator('[data-page=settings]').click();
  await page.locator('#update-channel').selectOption('stable');
  await expect(page.locator('#update-message')).toContainText('No newer release');
  await page.locator('#auto-updates').uncheck();await page.reload();
  await page.locator('[data-page=settings]').click();
  await expect(page.locator('#auto-updates')).not.toBeChecked();
  await expect(page.locator('#update-channel')).toHaveValue('stable');
});
test('review and cancel update, then restore a local backup',async({page})=>{
  await open(page,{cancel:true,previous:'1.0.5'});
  await page.locator('#review-update').click();
  await page.locator('#install-update').click();
  await page.locator('#cancel').click();
  await expect(page.locator('#update-message')).toHaveText('Update cancelled.');
  await page.locator('#dismiss-status').click();
  await page.locator('#restore-version').click();
  await expect(page.locator('#update-message')).toContainText('v1.0.5 is ready');
});

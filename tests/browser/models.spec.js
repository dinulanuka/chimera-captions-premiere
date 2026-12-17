const { test, expect } = require('@playwright/test');
test.beforeEach(async ({ page }) => {
  await page.route('**/src/runtime.js', route => route.fulfill({ contentType: 'text/javascript', body: `
    window.modelFailure = ''; window.modelCalls = 0;
    window.CaptionRuntime = { host: true,
      read: n => n === 'settings' ? JSON.parse(localStorage.getItem('model-settings') || '{"model":"gemini-pro-latest","ttsModel":"gemini-tts"}') : null,
      write: (n,v) => { if(n === 'settings') localStorage.setItem('model-settings', JSON.stringify(v)); },
      call: async () => { throw Error('No sequence'); },
      Gemini: class { constructor(key) { if(!key) throw Error('Key missing'); }
        async models(signal, tts) { window.modelCalls++; if(window.modelFailure === 'all' || tts && window.modelFailure === 'speech') throw Error('Discovery failed'); return tts ? ['gemini-tts'] : ['gemini-pro-latest','gemini-2.5-flash','gemini-3.1-flash-lite']; }
      }
    };
  ` }));
  await page.goto('/'); await page.getByRole('button', {name:'Settings',exact:true}).click();
  await page.locator('#api-key').fill('test-key'); await page.locator('#use-key').click(); await page.locator('#dismiss-status').click();
});
test('full model list is selectable and survives reopening the panel', async ({ page }) => {
  await expect(page.locator('#model option')).toHaveCount(1);
  await expect(page.locator('#model-list-status')).toContainText('Only the saved selection');
  await page.locator('#models').click(); await expect(page.locator('#model option')).toHaveCount(3);
  await page.locator('#model').selectOption('gemini-2.5-flash');
  await page.reload(); await page.getByRole('button',{name:'Settings',exact:true}).click();
  await expect(page.locator('#model option')).toHaveCount(3); await expect(page.locator('#model')).toHaveValue('gemini-2.5-flash');
  expect(await page.evaluate(() => window.modelCalls)).toBe(0);
});
test('speech discovery failure cannot hide transcription choices', async ({ page }) => {
  await page.evaluate(() => { window.modelFailure='speech'; }); await page.locator('#models').click();
  await expect(page.locator('#model option')).toHaveCount(3); await expect(page.locator('#model-list-status')).toContainText('Speech discovery failed');
  await expect(page.locator('#tts-model')).toHaveValue('gemini-tts');
  await page.reload(); await expect(page.locator('#model option')).toHaveCount(3);
});
test('failed discovery preserves saved selection and explains missing alternatives', async ({ page }) => {
  await page.evaluate(() => { window.modelFailure='all'; }); await page.locator('#models').click();
  await expect(page.locator('#model option')).toHaveCount(1); await expect(page.locator('#model')).toHaveValue('gemini-pro-latest');
  await expect(page.locator('#model-list-status')).toContainText('Model discovery failed');
});

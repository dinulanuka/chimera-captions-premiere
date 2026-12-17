const {test,expect}=require('@playwright/test');
test('word count persists, validates input, and matches preview and exports',async({page})=>{
  await page.goto('/');
  await page.locator('#demo').click();
  await page.locator('#dismiss-status').click();
  await page.locator('#line-break-mode').selectOption('words');
  await expect(page.locator('#line-width')).toBeHidden();
  await page.locator('#words-per-line').fill('2');
  await page.locator('#words-per-line').blur();
  const original=await page.locator('[aria-label="Cue 1 text"]').inputValue();
  const expected=original.split(/\s+/).reduce((lines,w,i)=>{if(i%2===0)lines.push(w);else lines[lines.length-1]+=' '+w;return lines;},[]).join('\n');
  await expect(page.locator('#caption-preview')).toHaveText(expected);
  await page.evaluate(()=>{window.CaptionRuntime.save=async text=>{window.exported=text;return '/test.srt';};});
  for(const format of ['srt','vtt']){
    await page.locator('#save-'+format).click();
    expect(await page.evaluate(()=>window.exported)).toContain(expected);
    await page.locator('#dismiss-status').click();
  }
  await page.locator('#words-per-line').fill('-1');await page.locator('#words-per-line').blur();
  await expect(page.locator('#words-per-line')).toHaveValue('2');
  await page.reload();
  await expect(page.locator('#line-break-mode')).toHaveValue('words');
  await expect(page.locator('#words-per-line')).toHaveValue('2');
  await page.locator('#line-break-mode').selectOption('chars');
  await expect(page.locator('#line-width')).toBeVisible();
  await expect(page.locator('#words-per-line')).toBeHidden();
});

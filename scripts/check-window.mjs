import { launchBrowser } from '../src/driver/browser.mjs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const browser=await launchBrowser();
try {
 const page=await browser.newPage();
 page.setDefaultTimeout(5000);
 await page.context().setOffline(true);
 await page.goto(pathToFileURL(resolve('docs/窗口验证.html')).href);
 for(const width of [1280,390]){
   await page.setViewportSize({width,height:720});
   for(const mode of ['normal','defect','all']){
     await page.click('[data-mode="'+mode+'"]');
     await page.click('#record-window');
     const [file]=await Promise.all([page.waitForEvent('download'),page.click('#download-window')]);
     const log=JSON.parse(await readFile(await file.path(),'utf8'));
     assert.equal(log.viewport.width,width);
     assert.equal(log.mode,mode);
     assert.equal(log.samples.length,mode==='all'?8:4);
     assert.ok(log.samples.every(s=>s.visible && !s.ruleErrors.length));
     const found=log.samples.flatMap(s=>s.findings.map(f=>f.selector)).sort();
     assert.deepEqual(found,mode==='normal'?[]:['#overflow-defect','#overlap-defect','#text-defect','#touch-defect']);
     console.log(width,mode,found.length);
   }
 }
} finally {await browser.close()}

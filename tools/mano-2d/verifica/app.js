// Harness Playwright per gli screenshot di verifica. Serve la cartella del repo come http://app.local/
// uso: node tools/mano-2d/verifica/app.js jobs.json
// job: {w,h,dpr,q:"?debug=1",dir:"/altra/cartella",steps:[{eval:"js"}|{wait:ms}|{shot:"out.png"}|{png:"espressione che rende un dataURL",out:"file.png"}|{tap:[x,y]}|{click:"css"}|{download:"css",out:"file"}]}
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
(async () => {
  const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')); const ROOT = path.resolve(__dirname, '../../..'); let dir = ROOT;
  const browser = await chromium.launch(); const errs = [];
  for (const j of jobs) {
    dir = j.dir || ROOT; const mob = (j.w || 390) < 800;
    const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: j.w || 390, height: j.h || 844 }, deviceScaleFactor: j.dpr || 1, hasTouch: mob, isMobile: mob });
    const page = await ctx.newPage();
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
    page.on('pageerror', e => errs.push('pageerror: ' + e.message));
    await page.route('**/*', r => { const u = r.request().url();
      if (u.startsWith('http://app.local/')) { const p = path.join(dir, decodeURIComponent(u.slice(17).split('?')[0])); return fs.existsSync(p) ? r.fulfill({ path: p }) : r.fulfill({ status: 404, body: 'nf' }); }
      if (/fonts\.g/.test(u)) return r.continue(); return r.abort(); });
    if (j.storage) await page.addInitScript(s => { try { localStorage.setItem(s.k, s.v); } catch (e) {} }, j.storage);
    await page.goto('http://app.local/index.html' + (j.q || '')); await page.waitForTimeout(500);
    for (const s of j.steps) {
      if (s.eval) { const r = await page.evaluate(s.eval); if (r !== undefined && r !== null) console.log('eval:', JSON.stringify(r).slice(0, 1500)); }
      if (s.wait) await page.waitForTimeout(s.wait);
      if (s.tap) { if (mob) await page.touchscreen.tap(s.tap[0], s.tap[1]); else await page.mouse.click(s.tap[0], s.tap[1]); }
      if (s.dbl) { await page.mouse.click(s.dbl[0], s.dbl[1]); await page.waitForTimeout(90); await page.mouse.click(s.dbl[0], s.dbl[1]); }
      if (s.wheel) { await page.mouse.move(s.wheel[0], s.wheel[1]); await page.mouse.wheel(0, s.wheel[2]); }
      if (s.click) await page.click(s.click);
      if (s.download) { const [dl] = await Promise.all([page.waitForEvent('download'), page.click(s.download)]); await dl.saveAs(s.out); console.log('download', path.basename(s.out)); }
      if (s.png) { const d = await page.evaluate(s.png); fs.writeFileSync(s.out, Buffer.from(d.split(',')[1], 'base64')); console.log('png', path.basename(s.out)); }
      if (s.shot) { await page.screenshot({ path: s.shot }); console.log('shot', path.basename(s.shot)); }
    }
    await ctx.close();
  }
  console.log(errs.slice(0, 20).join('\n') || 'no errors'); await browser.close();
})();

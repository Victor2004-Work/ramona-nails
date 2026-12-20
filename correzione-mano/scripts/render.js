// usage: node render.js jobs.json   jobs: {versions:[..], shots:[{name, version, mode, t, dir, dist, fov, up}]}
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const VIEW = '/tmp/work/view', THREE = '/tmp/work/node/node_modules/three';
(async () => {
  const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const outDir = jobs.out || '/tmp/work/out';
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: jobs.w || 900, height: jobs.h || 900 } });
  page.on('console', m => { if (m.type() === 'error') console.log('console:', m.text()); });
  await page.route('http://v.local/**', r => {
    const u = new URL(r.request().url()); let p = u.pathname;
    let f = p.startsWith('/three/') ? path.join(THREE, p.slice(7)) : path.join(VIEW, p);
    if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: 'nf' });
    const ct = f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : f.endsWith('.jpg') ? 'image/jpeg' : 'text/html';
    r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: ct });
  });
  await page.goto('http://v.local/viewer.html' + (jobs.query || ''));
  await page.waitForFunction(() => window.ready);
  for (const v of jobs.versions) await page.evaluate(n => window.load(n), v);
  for (const s of jobs.shots) {
    await page.evaluate(s => { window.show(s.version, s.mode || 'tex'); window.shot(s.t, s.dir, s.dist, s.fov, s.up); }, s);
    await page.locator('canvas').screenshot({ path: path.join(outDir, s.name + '.png') });
  }
  await browser.close();
})();

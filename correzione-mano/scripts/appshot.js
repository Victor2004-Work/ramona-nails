// node appshot.js jobs.json
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const THREE = '/tmp/work/node/node_modules/three';
(async () => {
  const J = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  fs.mkdirSync(J.out, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: J.w || 1449, height: J.h || 1261 }, deviceScaleFactor: J.dpr || 1 });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { const t = m.text(); if (!/GPU stall|swiftshader|WebGL/i.test(t)) console.log('console:', m.type(), t.slice(0, 200)); } });
  page.on('pageerror', e => console.log('pageerror:', e.message));
  await page.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.host === 'app.local') return r.fulfill({ status: 200, body: fs.readFileSync(J.html), contentType: 'text/html; charset=utf-8' });
    if (u.host === 'cdn.jsdelivr.net' && u.pathname.startsWith('/npm/three@0.160.0/')) {
      const f = path.join(THREE, u.pathname.replace('/npm/three@0.160.0/', ''));
      return r.fulfill({ status: 200, body: fs.readFileSync(f), contentType: 'text/javascript' });
    }
    if (u.host.includes('fonts.g')) return r.continue().catch(() => {});
    return r.abort();
  });
  await page.goto('http://app.local/index.html' + (J.query || ''));
  await page.waitForFunction(() => window.__ramona && window.__ramona.mode === '3d', null, { timeout: 60000 });
  await page.evaluate((nails) => {
    const R = window.__ramona;
    if (nails) R.state.nails.forEach((n, i) => { Object.assign(n, nails); R.engine.updateNail(i, n, true); });
    R.setPhase('config');
  }, J.nails || null);
  await page.waitForTimeout(1500);
  if (J.idcolors) {
    const cols = JSON.parse(fs.readFileSync(J.idcolors, 'utf8'));
    await page.evaluate((cols) => {
      const D = window.__ramona.engine._debug; let hand = null;
      D.scene.traverse(o => { if (o.isMesh && o.geometry && o.geometry.attributes.position && o.geometry.attributes.position.count > 4000) hand = o; });
      const BA = hand.geometry.attributes.position.constructor;
      const g = hand.geometry; const attr = g.attributes.position.clone(); attr.array.set(cols); g.setAttribute('color', attr);
      const MB = D.scene.children.find(o => o.isMesh) ; // unused
      hand.material = hand.material.clone(); hand.material.vertexColors = true; hand.material.map = null; hand.material.normalMap = null;
      hand.material.color.setRGB(1,1,1); hand.material.emissive && hand.material.emissive.setRGB(0,0,0);
      // flat unlit look: make material emissive-only by using vertex colors as emissive via onBeforeCompile
      hand.material.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', 'gl_FragColor = vec4(vColor.rgb, 1.0);'); };
      hand.material.toneMapped = false; hand.material.needsUpdate = true;
      D.NAILS.forEach(N => { N.mesh.material = N.mesh.material.clone(); N.mesh.material.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', 'gl_FragColor = vec4(0.0,0.0,0.0,1.0);'); }; N.mesh.material.needsUpdate = true; });
      D.scene.traverse(o => { if (o.isMesh && o !== hand && !D.NAILS.some(N => N.mesh === o)) o.visible = false; });
      D.scene.background = null; D.renderer.setClearColor(0xffffff, 1); D.render();
    }, cols);
  }
  for (const s of J.shots) {
    await page.evaluate((s) => {
      const R = window.__ramona, E = R.engine, D = E._debug, T = D.camera.constructor; // not THREE namespace
      let hand = null; D.scene.traverse(o => { if (o.isMesh && !o.userData.isWire && o.geometry && o.geometry.attributes.position && o.geometry.attributes.position.count > 4000) hand = o; });
      // wireframe overlay
      if (!hand.userData.wire) {
        const W = hand.clone(); W.material = hand.material.clone(); W.material.wireframe = true; W.material.color.set(0x203040); W.material.map = null; W.material.normalMap = null;
        W.material.transparent = true; W.material.opacity = 0.35; W.visible = false; W.userData.isWire = true; hand.parent.add(W); hand.userData.wire = W;
      }
      hand.userData.wire.visible = !!s.wire;
      if (s.clay) { if (!hand.userData.mat0) hand.userData.mat0 = { map: hand.material.map, nm: hand.material.normalMap }; hand.material.map = null; hand.material.normalMap = null; hand.material.needsUpdate = true; }
      else if (hand.userData.mat0) { hand.material.map = hand.userData.mat0.map; hand.material.normalMap = hand.userData.mat0.nm; hand.material.needsUpdate = true; }
      D.NAILS.forEach(N => { N.mesh && (N.mesh.visible = !s.hideNails); if (N.group) N.group.visible = !s.hideNails; if (N.frame) N.frame.visible = !s.hideNails; });
      if (s.view) { E.setView(s.view, true); }
      if (s.t) {
        const t = hand.localToWorld(D.camera.position.clone().set(s.t[0], s.t[1], s.t[2]));
        const dir = D.camera.position.clone().set(s.dir[0], s.dir[1], s.dir[2]).normalize();
        D.controls.target.copy(t); D.camera.position.copy(t).addScaledVector(dir, s.dist); D.camera.lookAt(t); D.controls.update();
      }
      D.render();
    }, s);
    await page.waitForTimeout(s.view ? 1200 : 150);
    if (s.t) await page.evaluate(() => window.__ramona.engine._debug.render());
    const target = s.full ? page : page.locator('#c3d');
    await target.screenshot({ path: path.join(J.out, s.name + '.png') });
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

/* =====================================================================
   MOTORE FOTO 2D – la foto vera della mano, con le unghie ridisegnate a livelli
   ===================================================================== */
function createPhotoEngine(canvas, A, hooks) {
  hooks = hooks || {};
  var K = 2;                        // risoluzione delle unghie rispetto alla foto (nitide nello zoom)
  var VF = 0.8;                     // oltre questo punto le estensioni proseguono parallele
  var LIGHT = [-0.55, 0.83];        // direzione delle ombre portate (luce da destra/alto)
  var ORDER = [4, 3, 2, 1, 0];      // ordine di disegno: l'indice sta sopra (0 = pollice, se c'è la sua foto)
  var KEY = { pollice: 0, indice: 1, medio: 2, anulare: 3, mignolo: 4 };
  var W = A.w, H = A.h;
  var ctx = canvas.getContext("2d");
  var nails = [];                   // per dito (1..4)
  var cfgs = [], selected = [], active = true, destroyed = false;
  var view = { s: 1, tx: 0, ty: 0, z: 1 }, fit = { s: 1, tx: 0, ty: 0 }, insets = { top: 0, bottom: 0, bf: 0 };
  var cssW = 0, cssH = 0, dpr = 1;
  var baseCv = document.createElement("canvas"); baseCv.width = W; baseCv.height = H;
  var baseCtx = baseCv.getContext("2d");
  var photoData = null, recolorMask = null, labCache = null, skinHex = "", skinTimer = 0;
  var FOCUS = A.focus || [190, 570, 1170, 1750];   // zona inquadrata all'inizio (x0,y0,x1,y1)
  // luce della scena: lo smalto prende la stessa luce calda della pelle; i colori chiari hanno più chiaroscuro
  var EXPO = A.expo || 0.94, WB = A.wb || [1, 0.985, 0.955], SHK = A.shadeK != null ? A.shadeK : 0.35;

  /* ---------- utilità colore ---------- */
  function hex2rgb(h) { h = String(h).replace("#", ""); var n = parseInt(h, 16) || 0; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
  function lin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function gam(c) { c = c <= 0 ? 0 : c >= 1 ? 1 : c; return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; }
  function rgb2lab(r, g, b) {
    r = lin(r); g = lin(g); b = lin(b);
    var x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, y = 0.2126 * r + 0.7152 * g + 0.0722 * b, z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
    x = x > 0.008856 ? Math.cbrt(x) : 7.787 * x + 16 / 116; y = y > 0.008856 ? Math.cbrt(y) : 7.787 * y + 16 / 116; z = z > 0.008856 ? Math.cbrt(z) : 7.787 * z + 16 / 116;
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  function lum01(c) { return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); }
  function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function smooth(e0, e1, x) { var t = (x - e0) / (e1 - e0); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
  function hash(x, y) { var h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function hashI(x, y, s) { var h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function vnoise(x, y, s) {
    var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    var a = hashI(xi, yi, s), b = hashI(xi + 1, yi, s), c = hashI(xi, yi + 1, s), d = hashI(xi + 1, yi + 1, s);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  function fbm(x, y, s, oct) { var t = 0, amp = 0.5, f = 1, n = 0; for (var i = 0; i < oct; i++) { t += vnoise(x * f, y * f, s + i * 17) * amp; n += amp; amp *= 0.5; f *= 2.03; } return t / n; }
  /* marmo: venature morbide, ramificate, di spessore variabile + velatura; restituisce [peso vena scura, peso vena oro, velatura] */
  function marble(X, Y, s, out) {
    var wx = X + 1.1 * (fbm(X * 0.9 + 3.1, Y * 0.9, s, 3) - 0.5), wy = Y + 1.1 * (fbm(X * 0.9, Y * 0.9 + 7.7, s + 5, 3) - 0.5);
    var ph = (wx * 1.25 + wy * 0.85) * 2.1 + 4.2 * fbm(wx * 0.7, wy * 0.7, s + 9, 4);
    var f1 = Math.abs(Math.sin(ph)), wd = 0.05 + 0.16 * fbm(wx * 1.4, wy * 1.4, s + 21, 2);
    var vein = 1 - smooth(0, wd, f1); vein *= 0.45 + 0.55 * smooth(0.25, 0.65, fbm(wx * 0.8, wy * 0.8, s + 33, 3));
    var ph2 = (wx * -0.6 + wy * 1.4) * 4.6 + 6 * fbm(wx * 1.6, wy * 1.6, s + 41, 3);
    var fine = (1 - smooth(0, 0.07, Math.abs(Math.sin(ph2)))) * smooth(0.5, 0.75, fbm(wx * 1.1, wy * 1.1, s + 55, 2)) * 0.6;
    var ph3 = (wx * 1.0 + wy * 0.3) * 1.6 + 3.5 * fbm(wx * 0.6 + 9, wy * 0.6, s + 61, 3);
    var gold = (1 - smooth(0, 0.045, Math.abs(Math.sin(ph3)))) * smooth(0.55, 0.8, fbm(wx * 0.7, wy * 0.7, s + 71, 2));
    out[0] = Math.min(1, vein + fine); out[1] = gold; out[2] = smooth(0.42, 0.85, fbm(X * 0.55, Y * 0.55, s + 81, 4)); return out;
  }
  /* foil oro: scaglie irregolari (celle di Voronoi), ognuna con la sua inclinazione e una grana "accartocciata" */
  function foil(X, Y, s, out) {
    var sc = 2.1, gx = X * sc + 0.9 * (fbm(X * 1.2, Y * 1.2, s + 11, 3) - 0.5), gy = Y * sc + 0.9 * (fbm(X * 1.2 + 4, Y * 1.2, s + 12, 3) - 0.5);
    var xi = Math.floor(gx), yi = Math.floor(gy), d1 = 9, d2 = 9, id1 = 0, cx1 = 0, cy1 = 0;
    for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) {
      var cx = xi + ox, cy = yi + oy, px = cx + 0.1 + 0.8 * hashI(cx, cy, s), py = cy + 0.1 + 0.8 * hashI(cx, cy, s + 1), dx = gx - px, dy = gy - py, dd = dx * dx + dy * dy;
      if (dd < d1) { d2 = d1; d1 = dd; id1 = hashI(cx, cy, s + 2); cx1 = cx; cy1 = cy; } else if (dd < d2) d2 = dd;
    }
    var cov = smooth(0.4, 0.72, fbm(X * 0.5, Y * 0.5, s + 7, 3));             // le scaglie si concentrano in alcune zone
    var on = id1 < 0.05 + 0.6 * cov * cov ? 1 : 0;
    var edge = Math.sqrt(d2) - Math.sqrt(d1) - 0.05 + 0.3 * (fbm(gx * 4, gy * 4, s + 3, 2) - 0.5);
    out[0] = on * smooth(0.0, 0.05, edge);
    var tilt = hashI(cx1, cy1, s + 4), rg = 1 - Math.abs(2 * fbm(gx * 5.5, gy * 5.5, s + 5, 3) - 1);
    out[1] = 0.3 + 0.7 * tilt; out[2] = 0.35 + 0.9 * rg * rg; return out;
  }
  function loadImg(src) { return new Promise(function (res, rej) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = rej; im.src = src; }); }

  /* ---------- geometria di un'unghia: coordinate (u di traverso, v lungo l'asse) ----------
     Asse: direzione dell'unghia e dell'estensione (tabella GEOMETRIA_UNGHIE nella configurazione, o quella della foto).
     Fino a metà unghia u corre tra i fianchi veri; da lì la linea centrale piega dolcemente fino a essere parallela
     all'asse al bordo libero: oltre, l'estensione è dritta lungo l'asse, simmetrica, e il taglio è perpendicolare. */
  function Nail(key, d, geo) {
    var f = d.frame, me = this;
    this.i = KEY[key]; this.key = key; this.Lref = d.Lref; this.box = d.box; this.NV = 201;
    // contorno naturale in coordinate foto (ricostruito dalla geometria con cui è stato misurato)
    var tF0 = f.t0 + VF * (f.t1 - f.t0), k0 = (f.pl[0] + f.pr[0]) / 2;
    this.poly = d.uv.map(function (q) {
      var t = f.t0 + q[1] * (f.t1 - f.t0), tt = Math.min(t, tF0), sl = f.pl[0] * tt + f.pl[1], sr = f.pr[0] * tt + f.pr[1];
      var s = (sl + sr) / 2 + (t - tt) * k0 + q[0] * (sr - sl) / 2;
      return [f.d[0] * t + f.n[0] * s, f.d[1] * t + f.n[1] * s];
    });
    this.ang0 = Math.atan2(f.d[0], f.d[1]) * 180 / Math.PI;
    this.medial = medialOf(this.poly, this.ang0);          // linea cuticola -> bordo libero misurata sulla maschera
    this.setGeo(geo);
    // mappe: R = luminanza neutra, G = riflessi, B = maschera
    this.ready = loadImg("data:image/png;base64," + d.maps).then(function (im) {
      var c = document.createElement("canvas"); c.width = im.width; c.height = im.height;
      var x = c.getContext("2d"); x.drawImage(im, 0, 0);
      var px = x.getImageData(0, 0, im.width, im.height).data, n = im.width * im.height;
      me.mw = im.width; me.mh = im.height;
      me.mN = new Float32Array(n); me.mS = new Float32Array(n); me.mM = new Float32Array(n);
      for (var j = 0; j < n; j++) { me.mN[j] = px[j * 4] / 255; me.mS[j] = px[j * 4 + 1] / 255; me.mM[j] = px[j * 4 + 2] / 255; }
      me.LrefN = me.Lref / 255;
    });
  }
  function linfit(xs, ys) {
    var n = xs.length, sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (var i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; sxx += xs[i] * xs[i]; sxy += xs[i] * ys[i]; }
    var den = n * sxx - sx * sx; if (n < 2 || Math.abs(den) < 1e-9) return [0, n ? sy / n : 0];
    var a = (n * sxy - sx * sy) / den; return [a, (sy - a * sx) / n];
  }
  function dirOf(ang) { var a = ang * Math.PI / 180, d = [Math.sin(a), Math.cos(a)]; return { d: d, n: [d[1], -d[0]] }; }
  // linea centrale dell'unghia vera: punti medi delle sezioni trasversali (15-85% della lunghezza), ripetuta finché si allinea
  function medialOf(P, ang) {
    var k = [0, 0], D, t0 = 0, t1 = 0;
    for (var it = 0; it < 4; it++) {
      D = dirOf(ang); var d = D.d, n = D.n, ts = [], ms = [], i, tmin = 1e9, tmax = -1e9;
      for (i = 0; i < P.length; i++) { var tp = P[i][0] * d[0] + P[i][1] * d[1]; if (tp < tmin) tmin = tp; if (tp > tmax) tmax = tp; }
      t0 = tmin; t1 = tmax;
      for (var q = 0; q < 8; q++) {
        var a = tmin + (0.15 + 0.1 * q) * (tmax - tmin), lo = 1e9, hi = -1e9;
        for (i = 0; i < P.length; i++) {
          var p1 = P[i], p2 = P[(i + 1) % P.length], ta = p1[0] * d[0] + p1[1] * d[1], tb = p2[0] * d[0] + p2[1] * d[1];
          if ((ta - a) * (tb - a) > 0 || ta === tb) continue;
          var r = (a - ta) / (tb - ta), sx = (p1[0] + (p2[0] - p1[0]) * r) * n[0] + (p1[1] + (p2[1] - p1[1]) * r) * n[1];
          if (sx < lo) lo = sx; if (sx > hi) hi = sx;
        }
        if (hi > lo) { ts.push(a); ms.push((lo + hi) / 2); }
      }
      k = linfit(ts, ms);
      var dv = [d[0] + k[0] * n[0], d[1] + k[0] * n[1]];
      ang = Math.atan2(dv[0], dv[1]) * 180 / Math.PI;
    }
    var C = [D.d[0] * t0 + D.n[0] * (k[0] * t0 + k[1]), D.d[1] * t0 + D.n[1] * (k[0] * t0 + k[1])];
    var F = [D.d[0] * t1 + D.n[0] * (k[0] * t1 + k[1]), D.d[1] * t1 + D.n[1] * (k[0] * t1 + k[1])];
    return { ang: ang, C: C, F: F };
  }
  /* asse (gradi), sposta (px di traverso, + verso il lato del mignolo), largh (scala della larghezza dell'estensione) */
  Nail.prototype.setGeo = function (g) {
    g = g || {};
    var G = this.geo = { asse: g.asse != null && isFinite(g.asse) ? +g.asse : this.ang0, sposta: +g.sposta || 0, largh: g.largh != null && isFinite(g.largh) ? +g.largh : 1,
      curva: +g.curva || 0, lung: g.lung != null && isFinite(g.lung) && +g.lung > 0 ? +g.lung : 1 };
    var D = dirOf(G.asse), d = D.d, n = D.n, P = this.poly, i;
    // fianchi dell'unghia come rette, misurati con l'asse scelto (come build_assets.fit_frame)
    var T = [], S = [], t0 = 1e9, t1 = -1e9;
    for (i = 0; i < P.length; i++) { var t = P[i][0] * d[0] + P[i][1] * d[1]; T.push(t); S.push(P[i][0] * n[0] + P[i][1] * n[1]); if (t < t0) t0 = t; if (t > t1) t1 = t; }
    var Ln = t1 - t0, lt = [], ls = [], rt = [], rs = [];
    for (var b = 0; b < 11; b++) {
      var a0 = t0 + (0.25 + 0.05 * b) * Ln, a1 = a0 + 0.05 * Ln, il = -1, ir = -1;
      for (i = 0; i < P.length; i++) { if (T[i] < a0 || T[i] >= a1) continue; if (il < 0 || S[i] < S[il]) il = i; if (ir < 0 || S[i] > S[ir]) ir = i; }
      if (il >= 0 && il !== ir) { lt.push(T[il]); ls.push(S[il]); rt.push(T[ir]); rs.push(S[ir]); }
    }
    var f = this.f = { d: d, n: n, t0: t0, t1: t1, pl: linfit(lt, ls), pr: linfit(rt, rs) };
    this.Lp = Ln; this.tF = t0 + VF * Ln;
    this.h = ((f.pr[0] - f.pl[0]) * this.tF + f.pr[1] - f.pl[1]) / 2;
    this.kc = (f.pl[0] + f.pr[0]) / 2;                    // inclinazione dei fianchi rispetto all'asse
    this.ta = t0 + 0.5 * Ln; this.tb = t1;                 // tratto in cui la linea centrale si raddrizza
    // "curva": oltre il bordo libero la direzione ruota piano (gradi raggiunti in punta all'extra lunga), senza angoli
    this.kq = G.curva * Math.PI / 180 / Math.max(1, (LEN_EXT.xl - NATURAL_EXT) * 2 * this.h * G.lung);
    // contorno naturale in uv -> estensione a sinistra/destra per ogni v
    var NV = this.NV, uL = new Float32Array(NV), uR = new Float32Array(NV), uv = [], o = [0, 0], k;
    for (i = 0; i < P.length; i++) { this.UV(P[i][0], P[i][1], o); uv.push([o[0], o[1]]); }
    for (k = 0; k < NV; k++) { uL[k] = 9; uR[k] = -9; }
    for (var p = 0; p < uv.length; p++) {
      var qa = uv[p], qb = uv[(p + 1) % uv.length];
      var v0 = Math.min(qa[1], qb[1]), v1 = Math.max(qa[1], qb[1]);
      var k0 = Math.max(0, Math.ceil(v0 * (NV - 1))), k1 = Math.min(NV - 1, Math.floor(v1 * (NV - 1)));
      for (k = k0; k <= k1; k++) {
        var vv = k / (NV - 1), tq = v1 > v0 ? (vv - qa[1]) / (qb[1] - qa[1]) : 0, u = qa[0] + (qb[0] - qa[0]) * tq;
        if (u < uL[k]) uL[k] = u; if (u > uR[k]) uR[k] = u;
      }
    }
    for (k = 0; k < NV; k++) if (uL[k] > uR[k]) { uL[k] = 0; uR[k] = 0; }
    this.uL = uL; this.uR = uR; this.uvNat = uv;
    this.shapes = {}; this.layer = null; this.cfgKey = null;
  };
  // linea centrale (coordinata di traverso) alla distanza t lungo l'asse
  Nail.prototype.mid = function (t) {
    var f = this.f, ta = this.ta, L = this.tb - ta, m = (f.pl[1] + f.pr[1]) / 2 + this.kc * Math.min(t, ta);
    if (t > ta) { var x = Math.min(t, this.tb) - ta; m += this.kc * (x - x * x / (2 * L)); }
    if (this.geo.sposta) m += this.geo.sposta * smooth(ta, this.tb, t);
    if (this.kq && t > this.tb) { var y = this.kq * (t - this.tb); m -= Math.log(Math.cos(y)) / this.kq; }
    return m;
  };
  Nail.prototype.phi = function (t) { return this.kq && t > this.tb ? this.kq * (t - this.tb) : 0; };
  // con la curva la sezione resta perpendicolare alla linea centrale (normale ruotata): il taglio in punta è dritto
  Nail.prototype.P = function (u, v) {
    var f = this.f, t = f.t0 + v * this.Lp, tt = Math.min(t, this.tF);
    var hw = ((f.pr[0] - f.pl[0]) * tt + f.pr[1] - f.pl[1]) / 2, m = this.mid(t), ph = this.phi(t), s = m + u * hw, ta = t;
    if (ph) { s = m + u * hw * Math.cos(ph); ta = t - u * hw * Math.sin(ph); }
    return [f.d[0] * ta + f.n[0] * s, f.d[1] * ta + f.n[1] * s];
  };
  Nail.prototype.UV = function (x, y, out) {
    var f = this.f, t0 = x * f.d[0] + y * f.d[1], s = x * f.n[0] + y * f.n[1], t = t0, ph = 0, u = 0;
    var hw = ((f.pr[0] - f.pl[0]) * this.tF + f.pr[1] - f.pl[1]) / 2;        // oltre tF la larghezza è costante
    if (this.kq && t0 > this.tb - 2 * hw) for (var it = 0; it < 4; it++) { ph = this.phi(t); u = (s - this.mid(t)) / (hw * Math.cos(ph)); t = t0 + u * hw * Math.sin(ph); }
    var tt = Math.min(t, this.tF); hw = ((f.pr[0] - f.pl[0]) * tt + f.pr[1] - f.pl[1]) / 2; ph = this.phi(t);
    out[0] = (s - this.mid(t)) / (hw * Math.cos(ph)); out[1] = (t - f.t0) / this.Lp; return out;
  };
  Nail.prototype.natL = function (v) { var k = Math.round(Math.max(0, Math.min(1, v)) * (this.NV - 1)); return this.uL[k]; };
  Nail.prototype.natR = function (v) { var k = Math.round(Math.max(0, Math.min(1, v)) * (this.NV - 1)); return this.uR[k]; };

  /* ---------- forme: mezza larghezza (in unità di mezza unghia) a distanza s dalla punta ---------- */
  function E(t, n) { if (t >= 1) return 1; if (t <= 0) return 0; return Math.pow(1 - Math.pow(1 - t, n), 1 / n); }
  var SHAPE = {
    quadrata: { flat: 0.92, c: 0.12, n: 2 }, squoval: { flat: 0.6, c: 0.42, n: 2 }, ovale: { flat: 0, c: 1.35, n: 2 },
    tonda: { flat: 0, c: 0.95, n: 2 }, mandorla: { flat: 0, c: 2.0, n: 1.45 }, ballerina: { coffin: true }, stiletto: { flat: 0, c: 3.0, m: 1.6 }
  };
  function shapeHalf(id, s, total, cap) {
    var p = SHAPE[id] || SHAPE.ovale;
    if (p.coffin) {
      var cc = Math.min(2.2, total * 0.8, cap);
      var lin = s >= cc ? 1 : 0.55 + 0.45 * (s / cc);
      return lin * (0.72 + 0.28 * E(s / 0.16, 2.5));
    }
    var c = Math.min(p.c, total * 0.85, cap);
    if (p.m) { var x = Math.min(1, Math.max(0, s / c)); return 1 - Math.pow(1 - x, p.m); }   // punta netta, fianchi raccordati
    return p.flat + (1 - p.flat) * E(s / c, p.n);
  }
  var LEN_EXT = { xs: 0.06, s: 0.28, m: 0.58, l: 0.95, xl: 1.4 };   // come LUNGHEZZE (larghezze d'unghia oltre il polpastrello)
  var TAPER = 0.27;                                                  // restringimento della parte libera per ogni larghezza d'unghia di lunghezza
  var NATURAL_EXT = 0.28;                                            // la foto = "Corta"
  var POINT_BONUS = { mandorla: 0.05, stiletto: 0.1, ovale: 0.02 };  // le punte strette sporgono un filo anche se corte

  /* Contorno della forma scelta, in uv e in coordinate foto */
  Nail.prototype.shape = function (forma, len) {
    var key = forma + "|" + len; if (this.shapes[key]) return this.shapes[key];
    var me = this, Lp = this.Lp, h = this.h, ext = (LEN_EXT[len] != null ? LEN_EXT[len] : 0.58) - NATURAL_EXT;
    if (ext > 0) ext *= this.geo.lung;                                // es. mignolo: dito più corto, estensione un po' più corta
    var vmax = 1 + ext * 2 * h / Lp;
    if (ext <= 0.001 && POINT_BONUS[forma]) vmax += POINT_BONUS[forma] * (ext < -0.01 ? 0.5 : 1);
    var natural = forma === "squoval" && Math.abs(ext) < 0.001;
    var NS = 160, L = [], R = [], k, v;
    // dal punto in cui l'unghia si stacca dal dito la forma è simmetrica rispetto all'asse, larga come il bordo libero vero
    var vj = 0.74, vb = 0.5, wj = (this.natR(vj) - this.natL(vj)) / 2, lg = this.geo.largh, wjL = wj;
    var total = vmax * Lp / h, vtap = vmax <= 1.12 ? 0.72 : 0.8, cap = Math.max(0.3, (vmax - vtap) * Lp / h);
    // campionamento più fitto vicino a cuticola e punta
    var vstart = 0; for (k = 0; k < this.NV; k++) if (this.uR[k] - this.uL[k] > 0.02) { vstart = k / (this.NV - 1); break; }
    var vs = [];
    for (k = 0; k <= NS; k++) { var t = k / NS; vs.push(vstart + (vmax - vstart) * (0.5 - 0.5 * Math.cos(Math.PI * t))); }
    var wl = new Float32Array(vs.length), wr = new Float32Array(vs.length);
    for (k = 0; k < vs.length; k++) {
      v = vs[k];
      if (natural) { wl[k] = v <= 1 ? -this.natL(v) : 0; wr[k] = v <= 1 ? this.natR(v) : 0; continue; }
      // fino al punto in cui l'unghia si stacca dal dito la forma segue sempre il contorno vero (lo smalto copre tutta l'unghia);
      // la forma scelta restringe solo la parte libera
      // la parte libera si restringe un poco verso la punta (mai "a pala"); il restringimento parte dolce, senza angolo
      var xq = v - vj, rq = xq <= 0 ? 0 : xq < 0.16 ? xq * xq / 0.32 : xq - 0.08, tp = 1 - TAPER * rq * Lp / (2 * h);
      var lk = 1 + (lg - 1) * smooth(vj, Math.max(vj + 0.05, Math.min(vmax, 1.1)), v), we = wj * tp * lk, nl, nr;
      if (v < vj + 0.08) {
        // fino a metà unghia il contorno vero; poi passa dolcemente a quello simmetrico (sotto c'è la pelle ricostruita)
        // e, attorno al punto di giunzione, ai lati dell'estensione: stessa larghezza e stessa direzione, nessuno scalino
        var bl = smooth(vb, vj, v), ws = (this.natR(v) - this.natL(v)) / 2, bj = smooth(vj - 0.08, vj + 0.08, v);
        nl = (-this.natL(v) * (1 - bl) + ws * bl) * (1 - bj) + we * bj; nr = (this.natR(v) * (1 - bl) + ws * bl) * (1 - bj) + we * bj;
      } else { nl = we; nr = we; }
      var sf = shapeHalf(forma, (vmax - v) * Lp / h, total, cap);
      wl[k] = Math.max(0, nl * sf); wr[k] = Math.max(0, nr * sf);
    }
    for (k = 0; k < vs.length; k++) L.push([-wl[k], vs[k]]);
    for (k = vs.length - 1; k >= 0; k--) R.push([wr[k], vs[k]]);
    var uvp = L.concat(R), xy = uvp.map(function (q) { return me.P(q[0], q[1]); });
    // contorno allargato di 0,8 px: il bordo morbido cade sulla pelle e non lascia un filo di unghia nude alla cuticola e ai lati
    var PAD = 0.8, nP = xy.length, ar = 0, xo = [];
    for (k = 0; k < nP; k++) { var p1 = xy[k], p2 = xy[(k + 1) % nP]; ar += p1[0] * p2[1] - p2[0] * p1[1]; }
    var sg = ar > 0 ? 1 : -1;
    for (k = 0; k < nP; k++) {
      var pa = xy[(k - 1 + nP) % nP], pb = xy[(k + 1) % nP], tx = pb[0] - pa[0], ty = pb[1] - pa[1], tl = Math.sqrt(tx * tx + ty * ty);
      xo.push(tl < 1e-6 ? xy[k] : [xy[k][0] + sg * ty / tl * PAD, xy[k][1] - sg * tx / tl * PAD]);
    }
    xy = xo;
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    xy.forEach(function (p) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); });
    var m = 4; x0 = Math.floor(x0) - m; y0 = Math.floor(y0) - m; x1 = Math.ceil(x1) + m; y1 = Math.ceil(y1) + m;
    // profilo per la distanza dal bordo libero (sfumature che seguono la punta)
    var NU = 121, vedge = new Float32Array(NU);
    for (var iu = 0; iu < NU; iu++) {
      var uu = -1.2 + 2.4 * iu / (NU - 1), best = vstart;
      for (k = vs.length - 1; k >= 0; k--) { if ((uu < 0 ? wl[k] >= -uu : wr[k] >= uu)) { best = vs[k]; break; } }
      vedge[iu] = best;
    }
    var sh = { key: key, forma: forma, len: len, vmax: vmax, natural: natural, uv: uvp, xy: xy, vs: vs, wl: wl, wr: wr,
      x0: x0, y0: y0, w: x1 - x0, h: y1 - y0, vedge: vedge, total: total };
    this.shapes[key] = sh; return sh;
  };
  function vEdgeAt(sh, u) { var iu = Math.round((u + 1.2) / 2.4 * 120); iu = iu < 0 ? 0 : iu > 120 ? 120 : iu; return sh.vedge[iu]; }
  function halfAt(sh, v, right) {
    var vs = sh.vs, lo = 0, hi = vs.length - 1;
    if (v <= vs[0]) return 0; if (v >= vs[hi]) return right ? sh.wr[hi] : sh.wl[hi];
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (vs[mid] <= v) lo = mid; else hi = mid; }
    var t = (v - vs[lo]) / (vs[hi] - vs[lo]), a = right ? sh.wr : sh.wl;
    return a[lo] + (a[hi] - a[lo]) * t;
  }
  function tracePoly(c, pts, sx, sy, ox, oy) {
    c.beginPath();
    for (var i = 0; i < pts.length; i++) { var x = (pts[i][0] - ox) * sx, y = (pts[i][1] - oy) * sy; if (i) c.lineTo(x, y); else c.moveTo(x, y); }
    c.closePath();
  }

  /* ---------- mappe della forma (1x): ombreggiatura, riflessi, bordo libero ---------- */
  Nail.prototype.buildMaps = function (sh) {
    if (sh.maps) return sh.maps;
    var w = sh.w, h = sh.h, n = w * h, me = this;
    var mc = document.createElement("canvas"); mc.width = w; mc.height = h;
    var mx = mc.getContext("2d"); mx.fillStyle = "#000"; tracePoly(mx, sh.xy, 1, 1, sh.x0, sh.y0); mx.fill();
    var inside = mx.getImageData(0, 0, w, h).data;
    var U = new Float32Array(n), V = new Float32Array(n), UO = new Float32Array(n), D = new Float32Array(n), LG = new Float32Array(n),
      SP = new Float32Array(n), RIM = new Float32Array(n), TR = new Float32Array(n), IN = new Uint8Array(n), Q = new Float32Array(n), THK = new Float32Array(n), TE = new Float32Array(n);
    var vk = 0.55, vlim = 0.94, vmax = sh.vmax, vmaxE = Math.max(vmax, 1.0);
    var out = [0, 0], mw = this.mw, mh = this.mh, bx = this.box[0], by = this.box[1];
    var mN = this.mN, mS = this.mS, mM = this.mM, Lr = this.LrefN;
    var wjL = (this.natR(0.74) - this.natL(0.74)) / 2, wjR = wjL;
    function samp(arr, x, y) {
      x -= bx; y -= by; if (x < 0) x = 0; if (y < 0) y = 0; if (x > mw - 1.001) x = mw - 1.001; if (y > mh - 1.001) y = mh - 1.001;
      var ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, j = iy * mw + ix;
      return (arr[j] * (1 - fx) + arr[j + 1] * fx) * (1 - fy) + (arr[j + mw] * (1 - fx) + arr[j + mw + 1] * fx) * fy;
    }
    // distanza dal bordo (chamfer) per il bordo libero
    var dist = new Float32Array(n), BIG = 1e4, x, y, j;
    for (j = 0; j < n; j++) { IN[j] = inside[j * 4 + 3] > 127 ? 1 : 0; dist[j] = IN[j] ? BIG : 0; }
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { j = y * w + x; if (!IN[j]) continue; var d0 = dist[j];
      if (x > 0) d0 = Math.min(d0, dist[j - 1] + 1); if (y > 0) { d0 = Math.min(d0, dist[j - w] + 1); if (x > 0) d0 = Math.min(d0, dist[j - w - 1] + 1.414); if (x < w - 1) d0 = Math.min(d0, dist[j - w + 1] + 1.414); } dist[j] = d0; }
    for (y = h - 1; y >= 0; y--) for (x = w - 1; x >= 0; x--) { j = y * w + x; if (!IN[j]) continue; var d1 = dist[j];
      if (x < w - 1) d1 = Math.min(d1, dist[j + 1] + 1); if (y < h - 1) { d1 = Math.min(d1, dist[j + w] + 1); if (x < w - 1) d1 = Math.min(d1, dist[j + w + 1] + 1.414); if (x > 0) d1 = Math.min(d1, dist[j + w - 1] + 1.414); } dist[j] = d1; }
    var vfree = Math.min(0.86, vmax - 0.1), Lph = this.Lp / this.h;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      j = y * w + x;
      var X = sh.x0 + x + 0.5, Y = sh.y0 + y + 0.5;
      this.UV(X, Y, out); var u = out[0], v = out[1]; U[j] = u; V[j] = v;
      if (!IN[j] && dist[j] === 0) { /* fuori: valori neutri ma calcolati per i bordi morbidi */ }
      // sorgente nella foto: identità vicino alla cuticola, compressione verso la punta
      var vo = v;
      if (vmax > 1.0001 && v > vk) vo = vk + (v - vk) * (vlim - vk) / (vmaxE - vk);
      else if (v > 0.97) vo = 0.97;
      var uo = u;
      if (v > vk && !sh.natural) {
        var right = u > 0, wn = right ? wjR : wjL, ws = halfAt(sh, v, right);
        var rel = Math.max(0.3, Math.min(1, ws / Math.max(0.05, wn)));
        uo = u / Math.pow(rel, 0.6);
      }
      var mg = v > vk ? 0.04 : 0, lo = this.natL(vo) + mg, hi = this.natR(vo) - mg;
      if (uo < lo) uo = lo; if (uo > hi) uo = hi;
      UO[j] = uo;
      var P = this.P(uo, vo), Nv = samp(mN, P[0], P[1]), Sv = samp(mS, P[0], P[1]);
      var S = Nv / Lr;
      // fianchi dell'estensione: il gel curva (C-curve) e scurisce verso i lati
      if (v > 0.95) S *= 1 - 0.16 * smooth(0.95, 1.2, v) * smooth(0.6, 1.0, Math.abs(u));
      D[j] = S < 1 ? S : 1; LG[j] = S > 1 ? Math.min(0.35, (S - 1) * 0.7) : 0; SP[j] = Sv;
      // parametro per french/sfumature: distanza (in mezze larghezze) dal bordo libero lungo l'asse
      Q[j] = (vEdgeAt(sh, u) - v) * Lph;
      // bordo libero: banda chiara morbida (spessore del gel) con una linea interna appena più scura, traslucida in punta;
      // piena sul taglio in punta, più leggera sui fianchi, con piccole variazioni lungo il bordo (niente righe dritte)
      var dd = dist[j], fr = smooth(vfree, vfree + 0.09, v);
      var tipw = 1 - smooth(1.5, 3.6, Q[j] * this.h / (dd + 0.8)), wob = 0.8 + 0.4 * vnoise(u * 3.3 + 7, v * 2.1, 5 + this.i);
      var wr = fr * (0.32 + 0.68 * tipw) * wob, g1 = (dd - 1.9) / 1.8, g2 = (dd - 5.2) / 1.7;
      RIM[j] = wr * (0.7 * Math.exp(-g1 * g1) + 0.18 * Math.exp(-dd / 6)) * (dd > 0 ? 1 : 0.5);
      THK[j] = fr * tipw * wob * 0.07 * Math.exp(-g2 * g2);
      TE[j] = fr * tipw * Math.exp(-dd / 4.5);
      TR[j] = vmax > 1.02 ? smooth(1.0, vmax, v) : 0;
    }
    // riflessi sfocati (per l'opaco)
    var SB = blurArr(SP, w, h, 7);
    // pixel da calcolare: l'unghia più una fascia di 3 px (bordi morbidi); il resto è tagliato dalla forma
    var NEED = new Uint8Array(n), tmpN = new Uint8Array(n), R3 = 3;
    for (y = 0; y < h; y++) { var run = -1e9; for (x = 0; x < w; x++) { if (IN[y * w + x]) run = x; tmpN[y * w + x] = x - run <= R3 ? 1 : 0; } run = 1e9; for (x = w - 1; x >= 0; x--) { if (IN[y * w + x]) run = x; if (run - x <= R3) tmpN[y * w + x] = 1; } }
    for (x = 0; x < w; x++) { var rn = -1e9; for (y = 0; y < h; y++) { if (tmpN[y * w + x]) rn = y; NEED[y * w + x] = y - rn <= R3 ? 1 : 0; } rn = 1e9; for (y = h - 1; y >= 0; y--) { if (tmpN[y * w + x]) rn = y; if (rn - y <= R3) NEED[y * w + x] = 1; } }
    sh.maps = { U: U, V: V, UO: UO, D: D, LG: LG, SP: SP, SB: SB, RIM: RIM, THK: THK, TE: TE, TR: TR, Q: Q, IN: IN, dist: dist, NEED: NEED };
    // canvas dei riflessi (screen bianco)
    var sc = document.createElement("canvas"); sc.width = w; sc.height = h;
    var scx = sc.getContext("2d"), id = scx.createImageData(w, h), pd = id.data;
    for (j = 0; j < n; j++) { var s8 = SP[j] * 255; pd[j * 4] = pd[j * 4 + 1] = pd[j * 4 + 2] = s8; pd[j * 4 + 3] = 255; }
    scx.putImageData(id, 0, 0); sh.specCv = sc;
    // maschera ad alta risoluzione con bordo morbido (ombra spostata fuori dal canvas = sfocatura compatibile ovunque)
    var ac = document.createElement("canvas"); ac.width = w * K; ac.height = h * K;
    var ax = ac.getContext("2d"); ax.shadowColor = "#000"; ax.shadowBlur = 1.6 * K; ax.shadowOffsetX = w * K + 50;
    ax.fillStyle = "#000"; ax.translate(-(w * K + 50), 0); tracePoly(ax, sh.xy, K, K, sh.x0, sh.y0); ax.fill();
    sh.alphaCv = ac;
    // ombra portata sulla pelle (solo la parte libera dell'unghia)
    sh.shadow = this.buildShadow(sh);
    return sh.maps;
  };
  function blurArr(a, w, h, r) {
    var t = new Float32Array(a.length), o = new Float32Array(a.length), x, y, s, j;
    for (var pass = 0; pass < 2; pass++) {
      var src = pass ? o : a;
      for (y = 0; y < h; y++) { s = 0; for (x = -r; x <= r; x++) s += src[y * w + Math.min(w - 1, Math.max(0, x))];
        for (x = 0; x < w; x++) { t[y * w + x] = s / (2 * r + 1); s += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)]; } }
      for (x = 0; x < w; x++) { s = 0; for (y = -r; y <= r; y++) s += t[Math.min(h - 1, Math.max(0, y)) * w + x];
        for (y = 0; y < h; y++) { o[y * w + x] = s / (2 * r + 1); s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; } }
    }
    return o;
  }
  Nail.prototype.buildShadow = function (sh) {
    var m = 18, w = sh.w + 2 * m, h = sh.h + 2 * m, c = document.createElement("canvas"); c.width = w; c.height = h;
    var x = c.getContext("2d"), me = this, ox = sh.x0 - m, oy = sh.y0 - m;
    var extra = Math.max(0, sh.vmax - 1) * this.Lp;        // più lunga = più staccata dalla pelle
    // ritaglio: solo oltre la parte attaccata al dito
    x.save();
    var vc = Math.min(0.8, sh.vmax - 0.18);
    function layer(off, blur, alpha) {
      x.save(); x.shadowColor = "rgba(70,22,16," + alpha + ")"; x.shadowBlur = blur; x.shadowOffsetX = LIGHT[0] * off + w + 40; x.shadowOffsetY = LIGHT[1] * off;
      x.translate(-(w + 40), 0); x.fillStyle = "#000"; tracePoly(x, sh.xy, 1, 1, ox, oy); x.fill(); x.restore();
    }
    layer(1.2, 1.6, 0.42);
    layer(2.5 + extra * 0.035, 3 + extra * 0.05, 0.3);
    if (extra > 1) layer(5 + extra * 0.07, 8 + extra * 0.08, 0.22);
    x.restore();
    // l'ombra nasce gradualmente oltre la parte attaccata al dito (niente tagli netti)
    var g0 = this.P(0, vc - 0.16), g1 = this.P(0, vc + 0.04), gr = x.createLinearGradient(g0[0] - ox, g0[1] - oy, g1[0] - ox, g1[1] - oy);
    gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,1)");
    x.globalCompositeOperation = "destination-in"; x.fillStyle = gr; x.fillRect(0, 0, w, h); x.globalCompositeOperation = "source-over";
    return { cv: c, x: ox, y: oy };
  };

  /* ---------- colore dell'unghia (pixel per pixel, 1x) + dettagli vettoriali (K) ---------- */
  var tmpCv = document.createElement("canvas"), tmpCv2 = document.createElement("canvas");
  function sized(c, w, h) { if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } else c.getContext("2d").clearRect(0, 0, w, h); return c; }
  function iri(t) { // arcobaleno pastello per il perlato
    var a = t * 6.2832; return [0.5 + 0.5 * Math.cos(a), 0.5 + 0.5 * Math.cos(a - 2.1), 0.5 + 0.5 * Math.cos(a - 4.2)];
  }
  Nail.prototype.render = function (cfg) {
    var sh = this.shape(cfg.forma, cfg.len), M = this.buildMaps(sh), w = sh.w, h = sh.h, n = w * h;
    var base = hex2rgb(cfg.colore), tip = hex2rgb(cfg.punta || "#FFFFFF"), fin = cfg.finish, dec = cfg.decor;
    var Lb = lum01(base), Lph = this.Lp / this.h, T = sh.total;
    var c1 = sized(this.c1 || (this.c1 = document.createElement("canvas")), w, h), x1 = c1.getContext("2d");
    var id = x1.createImageData(w, h), pd = id.data;
    // french (come nelle anteprime): punta alta tipH, linea del sorriso curva verso la cuticola ai lati
    var nat = Lph, tipH = Math.max(T - nat * 0.92, T * 0.16, 0.36), smileC = T - tipH;
    var light = mixc(base, [1, 0.945, 0.85], 0.62), catLight = mixc(base, [1, 0.96, 0.9], 0.7);
    var chromeHi = mixc(base, [1, 1, 1], 0.8), chromeLo = [base[0] * base[0] * 0.4, base[1] * base[1] * 0.4, base[2] * base[2] * 0.42];
    var transK = 0.07 * (0.35 + 0.65 * Lb);
    var glossK = { lucido: 1, opaco: 0, glitter: 0.8, cateye: 0.9, chrome: 0, perlato: 0.9, velluto: 0.15 }[fin]; if (glossK == null) glossK = 1;
    var apexK = glossK * smooth(1.0, 1.35, sh.vmax) * 0.5;
    var art = cfg.art, isMarble = art === "marmo", isFoil = art === "foil", sd = this.i * 131 + 7, AO = [0, 0, 0];
    var veinDark = Lb > 0.42 ? [0.36, 0.34, 0.37] : [0.97, 0.96, 0.95], veinGold = [0.86, 0.68, 0.36], cloudC = Lb > 0.42 ? [0.78, 0.77, 0.78] : [0.62, 0.62, 0.64];
    // tinta unita (il caso più comune): l'ombreggiatura dipende solo da D -> tabella precalcolata
    var LUT = null, NEED = M.NEED, bR = base[0] * 255, bG = base[1] * 255, bB = base[2] * 255;
    var shadeX = 1 + SHK * smooth(0.35, 0.9, Lb), eR = EXPO * WB[0], eG = EXPO * WB[1], eB = EXPO * WB[2];
    if (dec === "nessuno" && !isMarble && !isFoil && (fin === "lucido" || fin === "glitter" || fin === "opaco")) {
      var c0 = fin === "glitter" ? mixc(base, [1, 1, 1], 0.06) : base, l00 = 0.299 * c0[0] + 0.587 * c0[1] + 0.114 * c0[2] + 1e-4;
      LUT = new Float32Array(1024 * 3);
      for (var li = 0; li < 1024; li++) {
        var Dl = li / 1023, exl = 1 + 1.5 * (1 - Dl), r0 = Math.pow(c0[0], exl), g0 = Math.pow(c0[1], exl), b0 = Math.pow(c0[2], exl);
        var kl = l00 * Math.pow(Dl, 0.9) / (0.299 * r0 + 0.587 * g0 + 0.114 * b0 + 1e-4); LUT[li * 3] = r0 * kl; LUT[li * 3 + 1] = g0 * kl; LUT[li * 3 + 2] = b0 * kl;
      }
    }
    for (var j = 0; j < n; j++) {
      var o = j * 4;
      if (!NEED[j]) { pd[o] = bR; pd[o + 1] = bG; pd[o + 2] = bB; pd[o + 3] = 255; continue; }
      var u = M.U[j], v = M.V[j], uo = M.UO[j], y = v * Lph, q = M.Q[j];
      var c = base;
      if (dec === "french") {
        var sy = smileC - 0.75 * tipH * Math.min(1, (u / 1.15) * (u / 1.15));
        var wf = smooth(-0.45, 0.45, (y - sy) * this.h); c = mixc(c, tip, wf);
      } else if (dec === "babyboomer" || dec === "ombre") {
        var g = 1 - q / T; // 0 cuticola -> 1 bordo libero (segue la punta reale)
        var tb = dec === "babyboomer" ? smooth(0.34, 0.97, g) : smooth(0.16, 0.9, g);
        if (dec === "babyboomer") tb = tb * tb * (1.6 - 0.6 * tb);
        c = mixc(c, tip, tb);
      }
      var Dv = M.D[j], Lg = M.LG[j], r, gg, b, fo = 0;
      if (shadeX !== 1 && Dv < 1) Dv = Math.pow(Dv, shadeX);
      if (isMarble) {
        marble(uo * 1.0, y, sd, AO);
        c = mixc(c, cloudC, AO[2] * 0.22); c = mixc(c, veinDark, AO[0] * 0.78); c = mixc(c, veinGold, AO[1] * 0.9);
      } else if (isFoil) {
        foil(uo, y, sd, AO); fo = AO[0];
        if (fo > 0) {
          var gl = AO[1] * (0.7 + 0.6 * AO[2]) + 0.25 * (Dv - 0.8);
          var gcol = gl < 0.55 ? mixc([0.42, 0.28, 0.08], [0.83, 0.62, 0.26], gl / 0.55) : mixc([0.83, 0.62, 0.26], [0.98, 0.86, 0.56], Math.min(1, (gl - 0.55) / 0.6));
          c = mixc(c, gcol, fo);
        }
      }
      if (fin === "chrome") {
        var e = 0.52 + 0.3 * Math.sin(2.6 * uo + 0.7 + 0.9 * v) + 0.42 * Math.exp(-Math.pow((uo - 0.42) / 0.16, 2)) - 0.34 * Math.exp(-Math.pow((uo + 0.28) / 0.22, 2))
          + 0.25 * smooth(0.78, 1.0, Math.abs(uo)) + 0.12 * Math.sin(5 * v + 2 * uo);
        e = e < 0 ? 0 : e > 1 ? 1 : e; e = e * (0.75 + 0.25 * Dv);
        var cc = mixc(mixc(chromeLo, c, smooth(0, 0.5, e)), chromeHi, smooth(0.5, 1, e));
        r = cc[0]; gg = cc[1]; b = cc[2];
      } else {
        if (fin === "cateye") {
          var ub = 0.3 - 0.6 * (v / sh.vmax - 0.5), I = Math.exp(-Math.pow((uo - ub) / 0.24, 2));
          I *= 0.7 + 0.6 * hash(j % w, (j / w) | 0); c = mixc(c, catLight, Math.min(1, 0.9 * I));
        } else if (fin === "perlato") {
          var ic = iri(0.32 * uo + 0.45 * v + 0.15), pk = 0.18 + 0.22 * smooth(-0.2, 0.9, uo); c = [c[0] * (1 - pk) + (0.55 + 0.45 * ic[0]) * pk, c[1] * (1 - pk) + (0.55 + 0.45 * ic[1]) * pk, c[2] * (1 - pk) + (0.55 + 0.45 * ic[2]) * pk];
          Lg = Lg * 1.35 + 0.05;
        } else if (fin === "velluto") {
          var hv = hash(j % w, (j / w) | 0), band = Math.exp(-Math.pow((uo - 0.15 + 0.35 * (v / sh.vmax - 0.5)) / 0.42, 2));
          var es = smooth(0.55, 1.0, Math.abs(uo)) * 0.35 + band * 0.45, spk = hv > 0.93 ? (hv - 0.93) * 9 * (0.4 + band) : 0;
          c = mixc([c[0] * 0.72, c[1] * 0.72, c[2] * 0.72], light, Math.min(1, es * 0.6 + spk * 0.5));
          Dv = 0.6 + 0.4 * Dv;
        } else if (fin === "opaco") {
          Dv = 0.62 + 0.38 * Dv; Lg = Lg * 0.45 + M.SB[j] * 0.28 + (hash(j % w, (j / w) | 0) - 0.5) * 0.02;
        } else if (fin === "glitter") {
          c = mixc(c, [1, 1, 1], 0.06);
        }
        // ombra che non ingrigisce: le zone scure diventano più sature (come il gel vero sul letto ungueale)
        if (fo > 0) { Dv = Dv + (1 - Dv) * 0.5 * fo; Lg = 1 - (1 - Lg) * (1 - fo * 0.35 * Math.pow(AO[1] * AO[2] * 1.6, 3)); }
        if (LUT) { var lx = ((Dv < 0 ? 0 : Dv > 1 ? 1 : Dv) * 1023 + 0.5 | 0) * 3; r = LUT[lx]; gg = LUT[lx + 1]; b = LUT[lx + 2]; }
        else {
          var ex = 1 + 1.5 * (1 - Dv);
          r = Math.pow(c[0], ex); gg = Math.pow(c[1], ex); b = Math.pow(c[2], ex);
          var l0 = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] + 1e-4, l1 = 0.299 * r + 0.587 * gg + 0.114 * b + 1e-4, kk = l0 * Math.pow(Dv, 0.9) / l1;
          r *= kk; gg *= kk; b *= kk;
        }
        // riflesso lungo l'apice per le estensioni (la luce scorre sulla curva del gel)
        if (apexK > 0 && v > 0.55) { var ap = apexK * smooth(0.55, 0.95, v) * (1 - smooth(sh.vmax - 0.25, sh.vmax, v)) * (Math.exp(-Math.pow((uo - 0.5) / 0.16, 2)) * 0.55 + Math.exp(-Math.pow((uo - 0.52) / 0.05, 2)) * 0.35); Lg = 1 - (1 - Lg) * (1 - ap); }
        r = 1 - (1 - r) * (1 - Lg); gg = 1 - (1 - gg) * (1 - Lg); b = 1 - (1 - b) * (1 - Lg);
      }
      // stessa luce della foto: lo smalto è illuminato come la pelle intorno (non "incollato" sopra)
      r *= eR; gg *= eG; b *= eB;
      // spessore del bordo libero: più chiaro, un filo traslucido
      var rim = M.RIM[j] * (fin === "chrome" ? 0.25 : 0.42), trn = M.TR[j], te = M.TE[j], thk = M.THK[j] * (0.5 + 0.5 * Lb);
      var edgeLine = M.RIM[j] > 0 ? smooth(0.9, 0.1, M.dist[j]) * (0.025 + 0.03 * trn) : 0;
      if (trn > 0) { var tl = trn * trn * 0.16; r += (1 - r) * tl; gg += (1 - gg) * tl; b += (1 - b) * tl; }
      if (thk > 0) { r *= 1 - thk; gg *= 1 - thk; b *= 1 - thk; }
      r += (1 - r) * rim; gg += (1 - gg) * rim; b += (1 - b) * rim;
      if (edgeLine > 0) { r *= 1 - edgeLine; gg *= 1 - edgeLine; b *= 1 - edgeLine; }
      pd[o] = r * 255; pd[o + 1] = gg * 255; pd[o + 2] = b * 255;
      pd[o + 3] = 255 * (1 - trn * transK - te * transK * 0.9 * smooth(1.0, 1.15, sh.vmax));
    }
    x1.putImageData(id, 0, 0);
    // tela finale ad alta risoluzione
    var cv = sized(this.cv || (this.cv = document.createElement("canvas")), w * K, h * K), x = cv.getContext("2d");
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "medium";   // ingrandimento 2x: bilineare basta
    x.drawImage(c1, 0, 0, w * K, h * K);
    // (art definito sopra)
    if (fin === "glitter") this.glitter(x, sh, cfg, M);
    if (art && art !== "nessuna" && art !== "strass" && art !== "marmo" && art !== "foil") this.drawArtLayer(x, sh, cfg, M);
    if (art === "strass") this.drawArtLayer(x, sh, cfg, M, true);
    // top coat: i riflessi della foto sopra tutto (stessa lacca)
    var gloss = { lucido: 1, opaco: 0, glitter: 0.95, cateye: 1, chrome: 1.25, perlato: 0.9, velluto: 0.22 }[fin];
    if (gloss == null) gloss = 1;
    if (gloss > 0) { x.save(); x.globalCompositeOperation = "screen"; x.globalAlpha = Math.min(1, gloss); x.drawImage(sh.specCv, 0, 0, w * K, h * K);
      if (gloss > 1) { x.globalAlpha = gloss - 1; x.drawImage(sh.specCv, 0, 0, w * K, h * K); } x.restore(); }
    // ritaglio con la forma (bordo morbido) – l'alfa della traslucenza resta
    x.save(); x.globalCompositeOperation = "destination-in"; x.drawImage(sh.alphaCv, 0, 0); x.restore();
    this.layer = { cv: cv, x: sh.x0, y: sh.y0, w: w, h: h, sh: sh };
    this.twinkles = fin === "glitter" ? this.twinkleList(sh, M) : null;
  };
  function nearEdge(M, j, w, h) { return false; }
  /* sistema di riferimento locale dell'unghia (per nail art e brillantini): x across (mezze larghezze), y lungo l'asse */
  Nail.prototype.localXform = function (c, sh) {
    var O = this.P(0, 0), f = this.f, h = this.h;
    c.setTransform(K * h * f.n[0], K * h * f.n[1], K * h * f.d[0] * this.Lp / this.Lp, K * h * f.d[1], K * (O[0] - sh.x0), K * (O[1] - sh.y0));
  };
  var tmpCv3 = document.createElement("canvas"), tmpCv4 = document.createElement("canvas");
  Nail.prototype.drawArtLayer = function (x, sh, cfg, M, gems) {
    var w = sh.w, h = sh.h, c = sized(tmpCv, w * K, h * K), cx = c.getContext("2d"), T = sh.total;
    cx.save(); this.localXform(cx, sh);
    // rilievo: ombrina sotto il disegno, come sotto al top coat
    cx.shadowColor = gems ? "rgba(40,15,20,.45)" : "rgba(40,15,20,.30)"; cx.shadowBlur = (gems ? 2.4 : 1.5) * K;
    cx.shadowOffsetX = LIGHT[0] * (gems ? 1.6 : 0.85) * K; cx.shadowOffsetY = LIGHT[1] * (gems ? 1.6 : 0.85) * K;
    if (gems) drawGems(cx, cfg, T); else drawArt(cx, cfg.art, cfg.colore, 1, T);
    cx.restore();
    if (gems) { x.drawImage(c, 0, 0); return; }
    // il disegno segue la curvatura: moltiplico per l'ombreggiatura dell'unghia
    var c2 = sized(tmpCv2, w * K, h * K), x2 = c2.getContext("2d");
    x2.drawImage(c, 0, 0); x2.globalCompositeOperation = "multiply"; x2.drawImage(this.shadeCv(sh, M), 0, 0, w * K, h * K);
    x2.globalCompositeOperation = "destination-in"; x2.drawImage(c, 0, 0); x2.globalCompositeOperation = "source-over";
    x.save(); x.globalAlpha = 0.95; x.drawImage(c2, 0, 0); x.restore();          // visto attraverso la lacca: un filo meno netto
    // riflesso del top coat sul rilievo: bordino chiaro e sfumato sui lati rivolti alla luce
    var cA = sized(tmpCv4, w * K, h * K), xA = cA.getContext("2d");
    xA.save(); this.localXform(xA, sh); drawArt(xA, cfg.art, cfg.colore, 1, T); xA.restore();
    var c3 = sized(tmpCv3, w * K, h * K), x3 = c3.getContext("2d"), off = w * K + 60;
    x3.drawImage(cA, 0, 0); x3.globalCompositeOperation = "destination-out"; x3.drawImage(cA, LIGHT[0] * 1.5 * K, LIGHT[1] * 1.5 * K);
    x3.globalCompositeOperation = "source-in"; x3.fillStyle = "#fff"; x3.fillRect(0, 0, w * K, h * K); x3.globalCompositeOperation = "source-over";
    x.save(); x.globalCompositeOperation = "screen"; x.shadowColor = "rgba(255,255,255,.8)"; x.shadowBlur = 1.0 * K; x.shadowOffsetX = off;
    x.globalAlpha = 0.55; x.drawImage(c3, -off, 0); x.restore();
  };
  Nail.prototype.shadeCv = function (sh, M) {
    if (sh.shadeCv) return sh.shadeCv;
    var c = document.createElement("canvas"); c.width = sh.w; c.height = sh.h; var x = c.getContext("2d"), id = x.createImageData(sh.w, sh.h), p = id.data;
    for (var j = 0; j < sh.w * sh.h; j++) { var d = M.D[j] * 255; p[j * 4] = p[j * 4 + 1] = p[j * 4 + 2] = d; p[j * 4 + 3] = 255; }
    x.putImageData(id, 0, 0); sh.shadeCv = c; return c;
  };
  function drawGems(c, cfg, T) {
    var gy = Math.max(T * 0.2, 0.45), gr = Math.min(0.3, T * 0.1);
    [[0, gy, 1.15], [-0.36, gy + gr * 0.6, 0.85], [0.36, gy + gr * 0.6, 0.85], [0, gy + gr * 2.3, 0.7]].forEach(function (g) { gem3(c, g[0], g[1], gr * g[2]); });
  }
  function gem3(c, x, y, r) {
    c.save();
    var g = c.createRadialGradient(x + r * 0.25, y - r * 0.2, r * 0.05, x, y, r);
    g.addColorStop(0, "#FFFFFF"); g.addColorStop(0.35, "#EEF2FA"); g.addColorStop(0.7, "#A9B2C6"); g.addColorStop(1, "#5E667A");
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    c.shadowColor = "transparent";
    // faccette
    c.strokeStyle = "rgba(255,255,255,.75)"; c.lineWidth = r * 0.07; c.beginPath();
    for (var i = 0; i < 8; i++) { var a = i * Math.PI / 4; c.moveTo(x + Math.cos(a) * r * 0.42, y + Math.sin(a) * r * 0.42); c.lineTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95); }
    c.stroke();
    c.strokeStyle = "rgba(90,100,120,.6)"; c.lineWidth = r * 0.05; c.beginPath();
    for (i = 0; i < 8; i++) { a = i * Math.PI / 4 + Math.PI / 8; var px = x + Math.cos(a) * r * 0.42, py = y + Math.sin(a) * r * 0.42; if (i) c.lineTo(px, py); else c.moveTo(px, py); } c.closePath(); c.stroke();
    // bordo (castone) e riflesso
    c.strokeStyle = "rgba(70,70,85,.85)"; c.lineWidth = r * 0.1; c.beginPath(); c.arc(x, y, r * 0.97, 0, Math.PI * 2); c.stroke();
    c.fillStyle = "rgba(255,255,255,.95)"; c.beginPath(); c.ellipse(x + r * 0.3, y - r * 0.3, r * 0.22, r * 0.13, -0.7, 0, Math.PI * 2); c.fill();
    c.fillStyle = "rgba(255,255,255,.8)"; c.beginPath(); c.arc(x - r * 0.35, y + r * 0.38, r * 0.08, 0, Math.PI * 2); c.fill();
    c.restore();
  }
  Nail.prototype.glitter = function (x, sh, cfg, M) {
    var w = sh.w, h = sh.h, R = rngE(this.i * 977 + 13), base = hex2rgb(cfg.colore), n = Math.round(w * h * 0.06);
    x.save();
    for (var k = 0; k < n; k++) {
      var px = R() * w, py = R() * h, j = (py | 0) * w + (px | 0);
      if (!M.IN[j]) continue;
      var sz = (0.45 + Math.pow(R(), 2.5) * 1.7) * K, kind = R(), face = Math.pow(R(), 1.6), sh8 = M.D[j];
      var hol = iri(R());
      var col = kind < 0.4 ? mixc(base, [1, 1, 1], 0.7) : kind < 0.62 ? [1, 0.93, 0.8] : kind < 0.82 ? [1, 1, 1] : mixc([1, 1, 1], hol, 0.45);
      var br = (0.7 + 0.75 * face) * (0.62 + 0.38 * sh8);
      x.fillStyle = "rgb(" + Math.min(255, col[0] * br * 255 | 0) + "," + Math.min(255, col[1] * br * 255 | 0) + "," + Math.min(255, col[2] * br * 255 | 0) + ")";
      x.save(); x.translate(px * K, py * K); x.rotate(R() * 3.14); x.fillRect(-sz / 2, -sz / 2, sz, sz * (0.7 + R() * 0.6)); x.restore();
    }
    x.restore();
  };
  Nail.prototype.twinkleList = function (sh, M) {
    var R = rngE(this.i * 31 + 7), out = [], tries = 0;
    while (out.length < 9 && tries++ < 400) {
      var px = R() * sh.w, py = R() * sh.h, j = (py | 0) * sh.w + (px | 0);
      if (M.IN[j] && M.dist[j] > 3) out.push({ x: sh.x0 + px, y: sh.y0 + py, ph: R() * 6.28, sp: 0.6 + R() * 1.1, s: 2.2 + R() * 2.6 });
    }
    return out;
  };
  function rngE(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  /* ---------- carnagione: solo sulla maschera della pelle, in LAB, dettaglio separato dal colore ---------- */
  function prepareSkin() {
    var n = W * H, px = photoData.data, m = recolorMask, idx = [], k;
    for (k = 0; k < n; k++) if (m[k] > 2) idx.push(k);
    var N = idx.length, L = new Float32Array(N), a = new Float32Array(N), b = new Float32Array(N);
    // basse frequenze a metà risoluzione, normalizzate con la maschera
    var w2 = W >> 1, h2 = H >> 1, sL = new Float32Array(w2 * h2), sa = new Float32Array(w2 * h2), sb = new Float32Array(w2 * h2), sw = new Float32Array(w2 * h2);
    var LUT = new Float32Array(256); for (k = 0; k < 256; k++) LUT[k] = lin(k / 255);
    for (var i = 0; i < N; i++) {
      var p = idx[i], o = p * 4, r = LUT[px[o]], g = LUT[px[o + 1]], bb = LUT[px[o + 2]];
      var X = (0.4124 * r + 0.3576 * g + 0.1805 * bb) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * bb, Z = (0.0193 * r + 0.1192 * g + 0.9505 * bb) / 1.08883;
      X = X > 0.008856 ? Math.cbrt(X) : 7.787 * X + 0.13793; Y = Y > 0.008856 ? Math.cbrt(Y) : 7.787 * Y + 0.13793; Z = Z > 0.008856 ? Math.cbrt(Z) : 7.787 * Z + 0.13793;
      L[i] = 116 * Y - 16; a[i] = 500 * (X - Y); b[i] = 200 * (Y - Z);
      var x = p % W, y = (p / W) | 0, q = (y >> 1) * w2 + (x >> 1), wt = m[p] / 255;
      if ((y >> 1) < h2 && (x >> 1) < w2) { sL[q] += L[i] * wt; sa[q] += a[i] * wt; sb[q] += b[i] * wt; sw[q] += wt; }
    }
    var R = 9; sL = blurArr(sL, w2, h2, R); sa = blurArr(sa, w2, h2, R); sb = blurArr(sb, w2, h2, R); sw = blurArr(sw, w2, h2, R);
    for (k = 0; k < w2 * h2; k++) { var ww = sw[k] > 1e-4 ? sw[k] : 1e-4; sL[k] /= ww; sa[k] /= ww; sb[k] /= ww; }
    labCache = { idx: idx, L: L, a: a, b: b, sL: sL, sa: sa, sb: sb, w2: w2, h2: h2 };
  }
  var REF_HEX = "#E6BBA0";          // carnagione della foto (Rosata)
  function applySkin(hex) {
    var out = baseCtx.createImageData(W, H), od = out.data, px = photoData.data;
    od.set(px);
    var same = String(hex).toUpperCase() === REF_HEX;
    if (!same && labCache) {
      var C = labCache, t = hex2rgb(hex), r0 = hex2rgb(REF_HEX), LT = rgb2lab(t[0], t[1], t[2]), LR = rgb2lab(r0[0], r0[1], r0[2]);
      var P = A.skinRef, L0 = P[0], kL = LT[0] / LR[0];
      var CT = Math.hypot(LT[1], LT[2]), CR = Math.hypot(LR[1], LR[2]), hT = Math.atan2(LT[2], LT[1]), hR = Math.atan2(LR[2], LR[1]);
      var kC = Math.max(0.68, (CT / CR) * (0.82 + 0.18 * Math.min(1, kL))), dh = hT - hR, cs = Math.cos(dh), sn = Math.sin(dh);
      var brighten = kL > 1, Lt0 = L0 * kL;
      var gneg = 0.55 + 0.45 * Math.min(1, kL), gpos = 0.8 + 0.2 * Math.min(1, kL);
      var m = recolorMask, w2 = C.w2, h2 = C.h2;
      for (var i = 0; i < C.idx.length; i++) {
        var p = C.idx[i], x = p % W, y = (p / W) | 0;
        // bilineare sulle basse frequenze
        var fx = Math.min(w2 - 1.001, Math.max(0, x / 2 - 0.25)), fy = Math.min(h2 - 1.001, Math.max(0, y / 2 - 0.25)), ix = fx | 0, iy = fy | 0, ax = fx - ix, ay = fy - iy, q = iy * w2 + ix;
        var mL = (C.sL[q] * (1 - ax) + C.sL[q + 1] * ax) * (1 - ay) + (C.sL[q + w2] * (1 - ax) + C.sL[q + w2 + 1] * ax) * ay;
        var ma = (C.sa[q] * (1 - ax) + C.sa[q + 1] * ax) * (1 - ay) + (C.sa[q + w2] * (1 - ax) + C.sa[q + w2 + 1] * ax) * ay;
        var mb = (C.sb[q] * (1 - ax) + C.sb[q + 1] * ax) * (1 - ay) + (C.sb[q + w2] * (1 - ax) + C.sb[q + w2 + 1] * ax) * ay;
        var dL = C.L[i] - mL, da = C.a[i] - ma, db = C.b[i] - mb;
        var nL = brighten ? 100 - (100 - mL) * (100 - Lt0) / (100 - L0) : mL * kL;
        nL += dL * (dL > 0 ? gpos : gneg);
        // tinta: ruoto e scalo la crominanza a bassa frequenza, il dettaglio (pieghe arrossate, pori) resta
        var na = (ma * cs - mb * sn) * kC + da * 0.9, nb = (ma * sn + mb * cs) * kC + db * 0.9;
        // lab -> rgb
        var Y = (nL + 16) / 116, X = na / 500 + Y, Z = Y - nb / 200;
        X = X > 0.206893 ? X * X * X : (X - 0.137931) / 7.787; Y = Y > 0.206893 ? Y * Y * Y : (Y - 0.137931) / 7.787; Z = Z > 0.206893 ? Z * Z * Z : (Z - 0.137931) / 7.787;
        X *= 0.95047; Z *= 1.08883;
        var rr = 3.2406 * X - 1.5372 * Y - 0.4986 * Z, gg = -0.9689 * X + 1.8758 * Y + 0.0415 * Z, bb = 0.0557 * X - 0.204 * Y + 1.057 * Z;
        var wt = m[p] / 255, o = p * 4;
        od[o] = px[o] + (gam(rr) * 255 - px[o]) * wt; od[o + 1] = px[o + 1] + (gam(gg) * 255 - px[o + 1]) * wt; od[o + 2] = px[o + 2] + (gam(bb) * 255 - px[o + 2]) * wt;
      }
    }
    baseCtx.putImageData(out, 0, 0);
  }

  /* ---------- vista: zoom e trascinamento ---------- */
  // inquadratura: le unghie come sono ora (estensioni comprese) con un po' di margine
  function frameBox() {
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    nails.forEach(function (N) { if (!N || !N.layer) return; var L = N.layer; x0 = Math.min(x0, L.x); y0 = Math.min(y0, L.y); x1 = Math.max(x1, L.x + L.w); y1 = Math.max(y1, L.y + L.h); });
    if (x1 < x0) return FOCUS;
    var m = Math.max(30, 0.07 * Math.max(x1 - x0, y1 - y0));
    return [x0 - m, y0 - m, x1 + m, y1 + m];
  }
  function computeFit() {
    var top = insets.top, bot = insets.bottom, aw = cssW, ah = Math.max(80, cssH - top - bot), B = frameBox();
    var fw = B[2] - B[0], fh = B[3] - B[1];
    var s = Math.min(aw / fw, ah / fh);
    fit.s = s; fit.tx = aw / 2 - (B[0] + fw / 2) * s; fit.ty = top + ah / 2 - (B[1] + fh / 2) * s;
  }
  var refitT = 0, lastKeys = "";
  function refitSoon() {   // cambia lunghezza o forma: se la vista non è ingrandita, la inquadratura segue le unghie
    clearTimeout(refitT);
    refitT = setTimeout(function () {
      var k = nails.map(function (N) { return N && N.layer ? N.layer.sh.key : ""; }).join(",");
      if (k === lastKeys) return; lastKeys = k;
      if (view.z > 1.0001 || gest) return;
      computeFit(); if (active && cssW > 1) animateZoom(1); else { view.s = fit.s; view.tx = fit.tx; view.ty = fit.ty; }
    }, 30);
  }
  var ZMAX = 5;
  function setZoom(z, cx, cy) {
    z = Math.max(1, Math.min(ZMAX, z));
    if (cx == null) { cx = cssW / 2; cy = insets.top + (cssH - insets.top - insets.bottom) / 2; }
    var ix = (cx - view.tx) / view.s, iy = (cy - view.ty) / view.s;   // punto della foto sotto il dito
    view.z = z; view.s = fit.s * z; view.tx = cx - ix * view.s; view.ty = cy - iy * view.s;
    clampView(); updateDpr(); draw(); if (hooks.onZoom) hooks.onZoom(view.z);
  }
  function clampView() {
    if (view.z <= 1.0001) { view.s = fit.s; view.tx = fit.tx; view.ty = fit.ty; view.z = 1; return; }
    // la foto non deve uscire troppo dallo schermo
    var x0 = view.tx, x1 = view.tx + W * view.s, y0 = view.ty, y1 = view.ty + H * view.s, mx = cssW * 0.35, my = cssH * 0.35;
    if (x0 > mx) view.tx -= x0 - mx; if (x1 < cssW - mx) view.tx += cssW - mx - x1;
    if (y0 > insets.top + my) view.ty -= y0 - insets.top - my; if (y1 < cssH - insets.bottom - my) view.ty += cssH - insets.bottom - my - y1;
  }
  function updateDpr() {
    var want = Math.min(window.devicePixelRatio || 1, view.z > 1.05 ? 3 : 2);
    if (want !== dpr || canvas.width !== Math.round(cssW * want) || canvas.height !== Math.round(cssH * want)) {
      dpr = want; canvas.width = Math.round(cssW * dpr); canvas.height = Math.round(cssH * dpr);
    }
  }

  /* ---------- disegno della scena (solo composizione di livelli già pronti) ---------- */
  var raf = 0, animT0 = performance.now();
  function draw() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; drawNow(ctx, view, canvas.width, canvas.height, dpr, true); }); }
  function drawNow(c, vw, cw, ch, scale, ui) {
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cw, ch);
    c.setTransform(scale * vw.s, 0, 0, scale * vw.s, scale * vw.tx, scale * vw.ty);
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = vw.s < 1 ? "high" : "medium";
    // bordi della foto prolungati (sfondo grigio sfumato)
    var bx0 = -vw.tx / vw.s - 2, by0 = -vw.ty / vw.s - 2, bx1 = (cw / scale - vw.tx) / vw.s + 2, by1 = (ch / scale - vw.ty) / vw.s + 2;
    if (bx0 < 0) c.drawImage(baseCv, 0, 0, 1, H, bx0, 0, -bx0 + 0.5, H);
    if (bx1 > W) c.drawImage(baseCv, W - 1, 0, 1, H, W - 0.5, 0, bx1 - W + 0.5, H);
    if (by0 < 0) { c.drawImage(baseCv, 0, 0, W, 1, 0, by0, W, -by0 + 0.5); if (bx0 < 0) c.drawImage(baseCv, 0, 0, 1, 1, bx0, by0, -bx0, -by0); if (bx1 > W) c.drawImage(baseCv, W - 1, 0, 1, 1, W, by0, bx1 - W, -by0); }
    if (by1 > H) { c.drawImage(baseCv, 0, H - 1, W, 1, 0, H - 0.5, W, by1 - H + 0.5); if (bx0 < 0) c.drawImage(baseCv, 0, H - 1, 1, 1, bx0, H, -bx0, by1 - H); if (bx1 > W) c.drawImage(baseCv, W - 1, H - 1, 1, 1, W, H, bx1 - W, by1 - H); }
    c.drawImage(baseCv, 0, 0);
    var t = (performance.now() - animT0) / 1000;
    ORDER.forEach(function (i) {
      var N = nails[i]; if (!N || !N.layer) return;
      var L = N.layer, S = L.sh.shadow;
      c.save(); c.globalCompositeOperation = "multiply"; c.drawImage(S.cv, S.x, S.y); c.restore();
      c.drawImage(L.cv, L.x, L.y, L.w, L.h);
      if (N.twinkles && !reduceMotionE) drawTwinkles(c, N.twinkles, t, vw.s);
    });
    if (ui && debugOn) drawDebug(c, vw);
    if (ui && selected.length) {
      selected.forEach(function (i) {
        var N = nails[i]; if (!N || !N.layer) return;
        c.save(); c.lineJoin = "round"; tracePoly(c, N.layer.sh.xy, 1, 1, 0, 0);
        c.strokeStyle = "rgba(255,255,255,.95)"; c.lineWidth = 4.2 / vw.s; c.stroke();
        c.strokeStyle = "#E0558A"; c.lineWidth = 2.4 / vw.s; c.stroke(); c.restore();
      });
    }
  }
  /* ---------- ?debug=1: asse stimato, punti medi di cuticola e bordo libero, contorno dell'estensione ---------- */
  var debugOn = false;
  function drawDebug(c, vw) {
    var lw = 1 / vw.s;
    function dot(p, col, r) { c.beginPath(); c.arc(p[0], p[1], r * lw, 0, 6.2832); c.fillStyle = col; c.fill(); c.lineWidth = lw; c.strokeStyle = "#000"; c.stroke(); }
    function line(p, q, col, w, dash) { c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.strokeStyle = col; c.lineWidth = w * lw; c.setLineDash(dash ? [6 * lw, 4 * lw] : []); c.stroke(); c.setLineDash([]); }
    ORDER.forEach(function (i) {
      var N = nails[i]; if (!N || !N.layer) return;
      var sh = N.layer.sh, f = N.f, Md = N.medial, k;
      c.save(); c.lineJoin = "round";
      tracePoly(c, N.poly, 1, 1, 0, 0); c.strokeStyle = "rgba(255,255,255,.85)"; c.lineWidth = lw; c.stroke();       // unghia vera
      tracePoly(c, sh.xy, 1, 1, 0, 0); c.strokeStyle = "#19ff5a"; c.lineWidth = 1.6 * lw; c.stroke();                 // estensione
      // asse C -> F misurato sulla maschera (azzurro, tratteggiato)
      var dx = Md.F[0] - Md.C[0], dy = Md.F[1] - Md.C[1];
      line([Md.C[0] - dx * 0.8, Md.C[1] - dy * 0.8], [Md.F[0] + dx * 1.6, Md.F[1] + dy * 1.6], "#2fd8ff", 1.4, true);
      // asse usato (magenta) passante per il centro del bordo libero, e linea centrale dell'unghia disegnata
      var F = N.P(0, 1), L0 = N.Lp;
      line([F[0] - f.d[0] * L0 * 1.6, F[1] - f.d[1] * L0 * 1.6], [F[0] + f.d[0] * L0 * 1.3, F[1] + f.d[1] * L0 * 1.3], "#ff3df2", 1.4, false);
      c.beginPath(); for (k = 0; k <= 40; k++) { var p = N.P(0, sh.vmax * k / 40); if (k) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }
      c.strokeStyle = "rgba(255,61,242,.55)"; c.lineWidth = 3 * lw; c.stroke();
      // taglio in punta (perpendicolare all'asse)
      var T0 = N.P(-1.3, sh.vmax), T1 = N.P(1.3, sh.vmax); line(T0, T1, "#ffe14d", 1.2, true);
      dot(Md.C, "#ffe14d", 4.5); dot(Md.F, "#ff8a1f", 4.5); dot(F, "#ff3df2", 3);
      var lab = N.key + "  asse " + N.geo.asse.toFixed(1) + "°" + (N.geo.curva ? " curva " + N.geo.curva.toFixed(1) + "°" : "") + "  (C→F " + Md.ang.toFixed(1) + "°)";
      c.font = (12 * lw) + "px system-ui, sans-serif"; c.textBaseline = "top";
      var tp = N.P(1.6, sh.vmax + 0.1); c.lineWidth = 3 * lw; c.strokeStyle = "rgba(0,0,0,.75)"; c.strokeText(lab, tp[0], tp[1]); c.fillStyle = "#fff"; c.fillText(lab, tp[0], tp[1]);
      c.restore();
    });
  }
  var reduceMotionE = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  function drawTwinkles(c, list, t, s) {
    c.save(); c.globalCompositeOperation = "screen";
    list.forEach(function (p) {
      var a = Math.pow(Math.max(0, Math.sin(t * p.sp * 2.2 + p.ph)), 10); if (a < 0.02) return;
      var r = p.s * (0.6 + 0.4 * a);
      var g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); g.addColorStop(0, "rgba(255,255,255," + a + ")"); g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g; c.fillRect(p.x - r, p.y - r, 2 * r, 2 * r);
      c.strokeStyle = "rgba(255,255,255," + (a * 0.8) + ")"; c.lineWidth = 0.5;
      c.beginPath(); c.moveTo(p.x - r * 1.6, p.y); c.lineTo(p.x + r * 1.6, p.y); c.moveTo(p.x, p.y - r * 1.6); c.lineTo(p.x, p.y + r * 1.6); c.stroke();
    });
    c.restore();
  }
  var animOn = false;
  function anim() {
    var any = nails.some(function (N) { return N && N.twinkles; });
    if (!active || !any || reduceMotionE || destroyed) { animOn = false; return; }
    animOn = true; draw(); setTimeout(function () { requestAnimationFrame(anim); }, 45);
  }
  function kickAnim() { if (!animOn) anim(); }

  /* ---------- gesti: pizzico, rotellina, doppio tap, trascinamento ---------- */
  var ptrs = {}, gest = null, lastTap = { t: 0, x: 0, y: 0 };
  function local(e) { var r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  canvas.addEventListener("pointerdown", function (e) {
    var p = local(e); ptrs[e.pointerId] = { x: p[0], y: p[1], x0: p[0], y0: p[1], t0: performance.now() };
    try { canvas.setPointerCapture(e.pointerId); } catch (er) { }
    var ids = Object.keys(ptrs);
    if (ids.length === 2) { var a = ptrs[ids[0]], b = ptrs[ids[1]]; gest = { type: "pinch", d0: Math.hypot(a.x - b.x, a.y - b.y), z0: view.z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, moved: true }; }
    else if (ids.length === 1) gest = { type: "one", moved: false, tx: view.tx, ty: view.ty };
    if (hooks.onInteract) hooks.onInteract();
  });
  canvas.addEventListener("pointermove", function (e) {
    var P0 = ptrs[e.pointerId]; if (!P0) return; var p = local(e); P0.x = p[0]; P0.y = p[1];
    var ids = Object.keys(ptrs);
    if (gest && gest.type === "pinch" && ids.length >= 2) {
      var a = ptrs[ids[0]], b = ptrs[ids[1]], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      view.tx += mx - gest.mx; view.ty += my - gest.my; gest.mx = mx; gest.my = my;
      setZoom(gest.z0 * d / Math.max(10, gest.d0), mx, my);
    } else if (gest && gest.type === "one") {
      var dx = P0.x - P0.x0, dy = P0.y - P0.y0;
      if (Math.hypot(dx, dy) > 8) gest.moved = true;
      if (gest.moved && view.z > 1.0001) { view.tx = gest.tx + dx; view.ty = gest.ty + dy; clampView(); draw(); }
    }
  });
  function up(e) {
    var P0 = ptrs[e.pointerId]; delete ptrs[e.pointerId]; if (!P0) return;
    var left = Object.keys(ptrs).length;
    if (gest && gest.type === "pinch") { if (left === 0) gest = null; else { var id = Object.keys(ptrs)[0]; ptrs[id].x0 = ptrs[id].x; ptrs[id].y0 = ptrs[id].y; gest = { type: "one", moved: true, tx: view.tx, ty: view.ty }; } return; }
    if (!gest || gest.moved || e.type === "pointercancel") { gest = null; return; }
    gest = null;
    var now = performance.now();
    if (now - lastTap.t < 320 && Math.hypot(P0.x - lastTap.x, P0.y - lastTap.y) < 36) {
      lastTap.t = 0;
      if (hooks.onDoubleTap) hooks.onDoubleTap();
      if (view.z > 1.05) animateZoom(1, P0.x, P0.y); else animateZoom(2.6, P0.x, P0.y);
      return;
    }
    lastTap = { t: now, x: P0.x, y: P0.y };
    var hit = pick(P0.x, P0.y);
    if (hit >= 0 && hooks.onPick) hooks.onPick(hit);
  }
  canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("wheel", function (e) {
    e.preventDefault(); var p = local(e), k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022));
    setZoom(view.z * k, p[0], p[1]); if (hooks.onInteract) hooks.onInteract();
  }, { passive: false });
  canvas.addEventListener("dblclick", function (e) { e.preventDefault(); });
  var zAnim = 0;
  function animateZoom(z, cx, cy) {
    cancelAnimationFrame(zAnim);
    var z0 = view.z, t0 = performance.now(), dur = reduceMotionE ? 1 : 260;
    if (z <= 1) { // torno all'inquadratura iniziale
      var s0 = { s: view.s, tx: view.tx, ty: view.ty };
      (function step() { var k = Math.min(1, (performance.now() - t0) / dur), e = k * (2 - k);
        view.s = s0.s + (fit.s - s0.s) * e; view.tx = s0.tx + (fit.tx - s0.tx) * e; view.ty = s0.ty + (fit.ty - s0.ty) * e; view.z = view.s / fit.s;
        if (k < 1) { draw(); zAnim = requestAnimationFrame(step); } else { view.z = 1; clampView(); updateDpr(); draw(); if (hooks.onZoom) hooks.onZoom(1); } })();
      return;
    }
    (function step() { var k = Math.min(1, (performance.now() - t0) / dur), e = k * (2 - k); setZoom(z0 + (z - z0) * e, cx, cy); if (k < 1) zAnim = requestAnimationFrame(step); })();
  }
  function pick(cx, cy) {
    var ix = (cx - view.tx) / view.s, iy = (cy - view.ty) / view.s, best = -1, bd = 1e9, tol = 14 / view.s;
    for (var k = ORDER.length - 1; k >= 0; k--) {
      var i = ORDER[k], N = nails[i]; if (!N || !N.layer) continue;
      var pts = N.layer.sh.xy;
      if (pointIn(pts, ix, iy)) return i;
      var dmin = distPoly(pts, ix, iy); if (dmin < tol && dmin < bd) { bd = dmin; best = i; }
    }
    return best;
  }
  function pointIn(p, x, y) { var c = false; for (var i = 0, j = p.length - 1; i < p.length; j = i++) { if (((p[i][1] > y) !== (p[j][1] > y)) && (x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0])) c = !c; } return c; }
  function distPoly(p, x, y) {
    var best = 1e9;
    for (var i = 0, j = p.length - 1; i < p.length; j = i++) {
      var ax = p[j][0], ay = p[j][1], bx = p[i][0], by = p[i][1], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy, t = L2 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t; var d = Math.hypot(x - ax - t * dx, y - ay - t * dy); if (d < best) best = d;
    }
    return best;
  }

  /* ---------- avvio ---------- */
  Object.keys(A.nails).forEach(function (k) { var N = new Nail(k, A.nails[k], hooks.geo && hooks.geo[k]); nails[N.i] = N; });
  var ready = Promise.all([loadImg("data:image/webp;base64," + A.photo), loadImg("data:image/png;base64," + A.recolor)].concat(nails.filter(Boolean).map(function (N) { return N.ready; })))
    .then(function (r) {
      baseCtx.drawImage(r[0], 0, 0); photoData = baseCtx.getImageData(0, 0, W, H);
      var mc = document.createElement("canvas"); mc.width = W; mc.height = H; var mx = mc.getContext("2d"); mx.drawImage(r[1], 0, 0);
      var md = mx.getImageData(0, 0, W, H).data; recolorMask = new Uint8Array(W * H); for (var k = 0; k < W * H; k++) recolorMask[k] = md[k * 4];
      prepareSkin(); applySkin(skinHex || REF_HEX);
      nails.forEach(function (N) { if (N && cfgs[N.i]) renderNail(N.i); });
      api.resize(); kickAnim();
    });

  /* le unghie da ridisegnare si fanno una per fotogramma (o più, se c'è tempo): il telefono resta fluido */
  var dirty = {}, qRaf = 0, QORDER = [2, 1, 3, 4, 0];
  function renderNail(i) { var N = nails[i]; delete dirty[i]; if (!N || !N.mN || !cfgs[i]) return; N.render(cfgs[i]); N.cfgKey = JSON.stringify(cfgs[i]); }
  function processQueue() {
    qRaf = 0; var t0 = performance.now(), did = false;
    for (var k = 0; k < QORDER.length; k++) { var i = QORDER[k]; if (!dirty[i]) continue; renderNail(i); did = true; if (performance.now() - t0 > 9) break; }
    if (Object.keys(dirty).length) qRaf = requestAnimationFrame(processQueue);
    if (did) { if (raf) { cancelAnimationFrame(raf); raf = 0; } drawNow(ctx, view, canvas.width, canvas.height, dpr, true); kickAnim(); refitSoon(); }
  }
  function flushQueue() { if (qRaf) { cancelAnimationFrame(qRaf); qRaf = 0; } Object.keys(dirty).forEach(function (i) { renderNail(+i); }); }
  var api = {
    ready: ready,
    updateNail: function (i, cfg) {
      cfgs[i] = { len: cfg.len, forma: cfg.forma, colore: cfg.colore, finish: cfg.finish, decor: cfg.decor, punta: cfg.punta, art: cfg.art };
      var N = nails[i]; if (!N || !N.mN) return;
      if (N.cfgKey === JSON.stringify(cfgs[i])) return;          // niente da ridisegnare
      dirty[i] = 1; if (!qRaf) qRaf = requestAnimationFrame(processQueue);
    },
    setSkin: function (hex) {
      hex = String(hex || REF_HEX).toUpperCase(); if (hex === skinHex) return; skinHex = hex;
      if (!photoData) return; clearTimeout(skinTimer); skinTimer = setTimeout(function () { applySkin(skinHex); draw(); }, 16);
    },
    setSelected: function (sel) { selected = (sel || []).slice(); draw(); },
    setInsets: function (top, bottom, bf) { insets = { top: top || 0, bottom: bottom || 0, bf: bf || 0 }; },
    resize: function () {
      var r = canvas.getBoundingClientRect(); cssW = Math.max(1, r.width); cssH = Math.max(1, r.height);
      var z = view.z; computeFit();
      if (z <= 1.0001) { view.s = fit.s; view.tx = fit.tx; view.ty = fit.ty; view.z = 1; } else { view.s = fit.s * z; clampView(); }
      updateDpr(); draw();
    },
    setActive: function (on) { active = !!on; if (active) { draw(); kickAnim(); } },
    zoomBy: function (k) { animateZoom(Math.max(1, Math.min(ZMAX, view.z * k)), null, null); },
    zoomIn: function () { api.zoomBy(1.6); }, zoomOut: function () { if (view.z / 1.6 <= 1.02) animateZoom(1); else api.zoomBy(1 / 1.6); },
    resetView: function () { animateZoom(1); },
    get zoom() { return view.z; },
    // foto per riepilogo e scheda: tutte le unghie dentro, e la foto copre sempre tutta l'immagine
    capture: function (w, h) {
      w = w || 960; h = h || 1080; flushQueue();
      var c = document.createElement("canvas"); c.width = w; c.height = h; var x = c.getContext("2d");
      var B = frameBox(), fw = B[2] - B[0], fh = B[3] - B[1], s = Math.max(Math.min(w / fw, h / fh), w / W, h / H);
      var tx = w / 2 - (B[0] + fw / 2) * s, ty = h / 2 - (B[1] + fh / 2) * s;
      tx = Math.min(0, Math.max(w - W * s, tx)); ty = Math.min(0, Math.max(h - H * s, ty));
      drawNow(x, { s: s, tx: tx, ty: ty }, w, h, 1, false);
      return c.toDataURL("image/jpeg", 0.9);
    },
    // geometria per unghia (calibrazione): {asse, sposta, largh}
    setGeo: function (key, g) {
      var N = nails[KEY[key]]; if (!N) return;
      N.setGeo(g); if (cfgs[N.i]) { dirty[N.i] = 1; if (!qRaf) qRaf = requestAnimationFrame(processQueue); }
    },
    getGeo: function () { var o = {}; nails.forEach(function (N) { if (N) o[N.key] = { asse: N.geo.asse, sposta: N.geo.sposta, largh: N.geo.largh, curva: N.geo.curva, lung: N.geo.lung }; }); return o; },
    geoInfo: function () { var o = {}; nails.forEach(function (N) { if (N) o[N.key] = { asse: N.geo.asse, medial: N.medial.ang, C: N.medial.C, F: N.medial.F, Fuso: N.P(0, 1), Lp: N.Lp, h: N.h, kc: N.kc }; }); return o; },
    setDebug: function (on) { debugOn = !!on; draw(); },
    // per i test
    _debug: { nails: nails, view: view, fit: fit, flush: flushQueue,
      shot: function (cx, cy, s, w, h, ui) { flushQueue(); var c = document.createElement("canvas"); c.width = w; c.height = h; drawNow(c.getContext("2d"), { s: s, tx: w / 2 - cx * s, ty: h / 2 - cy * s }, w, h, 1, !!ui); return c.toDataURL("image/png"); }, draw: function () { flushQueue(); drawNow(ctx, view, canvas.width, canvas.height, dpr, true); } }
  };
  return api;
}

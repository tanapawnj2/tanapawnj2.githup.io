/* retaining-wall-calc.js — L-shaped cantilever retaining wall, per metre run
   units: tonne-force, m, ksc (rebar mm, reinforcement cm²/m) · x from the front edge of the base, el = elevation
   ACI = ACI 318-25 (in-lb, converted by PSI only) · DM = UFS 3-220-20 (DM 7.2) Mar 2026
   pile axial capacity follows "Pile Capacity Calculator.html" */
(function (root) {
  'use strict';
  const PSI = 14.2233, GW = 1, KPA = 9.81, ES = 2.04e6, PI = Math.PI, D2R = PI / 180, EPS = 1e-9;
  const tan = d => Math.tan(d * D2R), Ka = p => tan(45 - p / 2) ** 2, Kp = p => tan(45 + p / 2) ** 2;
  const simp = (f, a, b) => (b - a) / 6 * (f(a) + 4 * f((a + b) / 2) + f(b));     // exact up to cubic
  const uniq = a => [...new Set(a.map(v => +v.toFixed(9)))].sort((p, q) => q - p);
  const sum = (a, f) => a.reduce((s, v) => s + f(v), 0);

  /* ── soil ── */
  function stack(layers, elG) { let e = elG; return layers.map((l, i) => { const o = { ...l, i, top: e, bot: e - l.h }; e = o.bot; return o; }); }
  // vertical stress below ground elG with water at elW; a pond above ground is included
  function profile(layers, elG, elW) {
    const L = stack(layers, elG), u = el => Math.max(0, (elW - el) * GW);
    const sv = el => {
      let s = Math.max(0, elW - Math.max(elG, el)) * GW;
      for (const l of L) {
        const b = Math.max(l.bot, el); if (b >= l.top) break;
        const w = Math.min(l.top, Math.max(b, elW));
        s += (l.top - w) * l.g + (w - b) * l.gsat;
      }
      return s;
    };
    return { L, elG, elW, u, sv, se: el => sv(el) - u(el), at: el => L.find(l => el < l.top + EPS && el > l.bot + EPS) || L[L.length - 1], bottom: L.length ? L[L.length - 1].bot : elG };
  }
  function cutTop(layers, a, b) {          // remove the soil between elevations a and b (possible excavation)
    let e = a; const o = [];
    layers.forEach(l => { const t = e, q = e - l.h, h = Math.min(t, b) - q; e = q; if (h > EPS) o.push({ ...l, h }); });
    return o;
  }
  const frontOf = I => { const el = I.elF - (I.exc || 0); return profile(cutTop(I.front, I.elF, el), el, I.wF); };
  const breaks = (p, a, b) => uniq([a, b, p.elW, ...p.L.flatMap(l => [l.top, l.bot])].filter(e => e <= a + EPS && e >= b - EPS));
  function resultant(segs, el0) {          // force and moment about el0 of a piecewise-linear pressure
    let F = 0, M = 0;
    segs.forEach(s => { const h = s.a - s.b; F += (s.pa + s.pb) / 2 * h; M += s.pa * h / 2 * (s.b - el0 + 2 * h / 3) + s.pb * h / 2 * (s.b - el0 + h / 3); });
    return { F, M };
  }
  function lateral(p, a, b, f) {           // f(layer, el) → pressure
    const br = breaks(p, a, b), out = [];
    for (let i = 1; i < br.length; i++) { const l = p.at((br[i - 1] + br[i]) / 2); out.push({ a: br[i - 1], b: br[i], pa: f(l, br[i - 1]), pb: f(l, br[i]), l }); }
    return out;
  }
  const cutSeg = (S, a, b) => S.filter(s => s.a > b + EPS && s.b < a - EPS).map(s => {
    const f = e => s.pa + (s.pb - s.pa) * (s.a - e) / (s.a - s.b), t = Math.min(a, s.a), q = Math.max(b, s.b);
    return { a: t, b: q, pa: f(t), pb: f(q) };
  });
  const layerKa = l => l.K > 0 ? l.K : Ka(l.phi);
  const suOf = l => l.su > 0 ? l.su : l.N > 0 ? 6.5 * l.N / KPA : 0;             // 6.5N kPa, as on the pile page
  // DM Table 4-1 adhesion, lower end of each band (psf → t/m²)
  function adhesion(su) {
    const k = .00488243, x = [0, 250, 500, 1000, 2000, 4000], y = [0, 250, 500, 750, 950, 1300], s = su / k;
    for (let i = 1; i < 6; i++) if (s <= x[i]) return k * (y[i - 1] + (y[i] - y[i - 1]) * (s - x[i - 1]) / (x[i] - x[i - 1]));
    return k * 1300;
  }

  function geo(I) {
    const g = I.g, B = g.toe + g.tb + g.heel, elB = I.elBase, elT = elB + g.hb, hs = I.elTop - elT, dt = g.tb - g.tt;
    const r = el => Math.min(1, Math.max(0, (el - elT) / hs));
    return { ...g, B, elB, elT, hs, xf: el => g.toe + (g.batter === 'front' ? dt * r(el) : 0), xr: el => g.toe + g.tb - (g.batter === 'back' ? dt * r(el) : 0), t: el => g.tb - dt * r(el) };
  }

  /* ── loads. caseB: live surcharge only behind the heel ── */
  function loadsOf(I, caseB) {
    const G = geo(I), F = frontOf(I), R = profile(I.rear, I.elR, I.wR), W = [], gc = I.gc;
    const add = (n, w, x, t) => { if (Math.abs(w) > 1e-12) W.push({ n, w, x, t }); };
    const uF = F.u(G.elB), uR = R.u(G.elB);
    const ws = simp(e => G.t(e), G.elT, I.elTop) * gc;
    add('กำแพง', ws, simp(e => (G.xr(e) ** 2 - G.xf(e) ** 2) / 2, G.elT, I.elTop) * gc / ws, 'D');
    add('ฐาน', G.B * G.hb * gc, G.B / 2, 'D');
    if (G.key) add('เดือย', G.kw * G.kd * (gc - (Math.max(uF, uR) > 0 ? GW : 0)), G.kx + G.kw / 2, 'D');
    const over = (p, n, a, b) => {         // soil and water standing on the base between x = a(el) and b(el)
      let w = 0, m = 0;
      const col = (g, t, q) => { if (t - q > EPS) { w += g * simp(e => b(e) - a(e), q, t); m += g * simp(e => (b(e) ** 2 - a(e) ** 2) / 2, q, t); } };
      col(GW, p.elW, Math.max(p.elG, G.elT));
      if (p.elG > G.elT) { const br = breaks(p, p.elG, G.elT); for (let i = 1; i < br.length; i++) { const mid = (br[i - 1] + br[i]) / 2, l = p.at(mid); col(mid < p.elW ? l.gsat : l.g, br[i - 1], br[i]); } }
      if (w > 1e-12) add(n, w, m / w, 'D');
    };
    over(R, 'ดินบนฐาน', G.xr, () => G.B); over(F, 'ดินบนฐานด้านหน้า', () => 0, G.xf);
    const xt = G.xr(I.elR), lq = G.B - xt;
    add('น้ำหนักบรรทุกถาวร', I.qD * lq, (G.B + xt) / 2, 'D'); if (!caseB) add('น้ำหนักบรรทุกจร', I.qL * lq, (G.B + xt) / 2, 'L');
    const U = (uF + uR) / 2 * G.B, MU = G.B ** 2 * (uF + 2 * uR) / 6;            // linear uplift
    const lat = b => {
      const s = {
        earth: lateral(R, I.elR, b, (l, e) => layerKa(l) * R.se(e)), qD: lateral(R, I.elR, b, l => layerKa(l) * I.qD), qL: lateral(R, I.elR, b, l => layerKa(l) * I.qL),
        wR: I.wR > b ? [{ a: I.wR, b, pa: 0, pb: R.u(b) }] : [], wF: I.wF > b ? [{ a: I.wF, b, pa: 0, pb: F.u(b) }] : [] };
      const o = { seg: s }; for (const k in s) o[k] = resultant(s[k], b); return o;
    };
    return { G, F, R, W, U, MU, uF, uR, lat, H: lat(G.elB) };
  }

  /* ── base pressure, DM 4-23..4-26 ── */
  function pressure(N, x0, B) {
    if (!(N > 0) || !(x0 > 0) || x0 >= B) return null;
    if (x0 >= B / 3 - 1e-12 && x0 <= 2 * B / 3 + 1e-12) {
      const e = B / 2 - x0, q0 = N / B * (1 + 6 * e / B), q1 = N / B * (1 - 6 * e / B);
      return { q0, q1, a: 0, b: B, full: true, qmax: Math.max(q0, q1), q: x => q0 + (q1 - q0) * x / B };
    }
    const front = x0 < B / 2, w = 3 * (front ? x0 : B - x0), qm = 2 * N / w;
    return front ? { q0: qm, q1: 0, a: 0, b: w, qmax: qm, q: x => Math.max(0, qm * (1 - x / w)) } : { q0: 0, q1: qm, a: B - w, b: B, qmax: qm, q: x => Math.max(0, qm * (1 - (B - x) / w)) };
  }

  /* ── bearing: Meyerhof with inclined load, DM 5-15, 5-17, Table 5-6, in effective stress ── */
  function bearing(L, H, N, e, undr) {
    const { G, F } = L, l = F.at(G.elB - 1e-6), B = G.B, Be = B - 2 * Math.abs(e), Df = F.elG - G.elB, k = Df / B, sD = F.se(G.elB), th = Math.atan2(Math.max(0, H), N), i = Math.max(0, 1 - 2 * th / PI) ** 2, o = { undr, i, Be, Df, sD, th, l };
    if (undr) { const su = suOf(l), dc = 1 + .2 * k; return { ...o, su, dc, Nc: 5.14, qult: 5.14 * su * dc * i + sD * i }; }
    const p = l.phi, kp = Kp(p), Nq = kp * Math.exp(PI * tan(p)), Nc = p > 0 ? (Nq - 1) / tan(p) : 5.14, Ng = (Nq - 1) * tan(1.4 * p), d = p > 10 ? 1 + .1 * k * Math.sqrt(kp) : 1, dc = 1 + .2 * k * Math.sqrt(kp), ig = p > 0 ? Math.max(0, 1 - th / (p * D2R)) ** 2 : 0;
    const gam = (F.se(G.elB - B) - sD) / B;                                      // mean effective unit weight within B
    return { ...o, phi: p, c: l.c, Nq, Nc, Ng, d, dc, ig, gam, qult: l.c * Nc * dc * i + sD * Nq * d * i + .5 * gam * Be * Ng * d * ig };
  }

  function stability(I, caseB) {
    const L = loadsOf(I, caseB), { G, F, H } = L, W = sum(L.W, w => w.w), MW = sum(L.W, w => w.w * w.x);
    const wM = H.wR.M - H.wF.M, wF = H.wR.F - H.wF.F, soilF = H.earth.F + H.qD.F + H.qL.F, soilM = H.earth.M + H.qD.M + H.qL.M;
    const Mo = soilM + Math.max(0, wM) + L.MU, Mr = MW + Math.max(0, -wM), PH = soilF + wF, N = W - L.U, x0 = (Mr - Mo) / N, e = G.B / 2 - x0;
    const o = { caseB, L, W, MW, Mo, Mr, PH, N, x0, e, soilF, soilM, wF, wM, FOT: Mo > 0 ? Mr / Mo : Infinity };
    const bl = F.at(G.elB - 1e-6), clay = bl.type === 'clay', Be = N > 0 ? Math.max(0, Math.min(G.B, 2 * x0, 2 * (G.B - x0))) : 0;
    o.base = bl; o.Be = Be; o.q = pressure(N, x0, G.B);
    // passive: the embedded face when the user asks for it, otherwise over the key depth only (DM Fig 4-29)
    const top = I.passive ? F.elG : G.elB, bot = G.elB - (G.key ? G.kd : 0), use = top - bot > EPS;
    const slide = un => {
      const P = use ? lateral(F, top, bot, (l, el) => un && l.type === 'clay' ? F.se(el) + 2 * suOf(l) : Kp(l.phi) * F.se(el)) : [];
      const Pp = resultant(P, bot).F, key = resultant(G.key ? cutSeg(P, G.elB, bot) : [], G.elB), su = suOf(bl), ab = G.key ? Math.min(Be, G.kx) : 0;
      const T0 = un ? I.Ca * (Be - ab) + su * ab : Math.max(0, N) * I.tand;
      return { un, T0, Pp, ab, su, keyF: key.F, keyArm: key.F ? -key.M / key.F : 0, T: T0 + Pp, FS: PH > 0 ? (T0 + Pp) / PH : Infinity, seg: P };
    };
    o.sl = clay ? [slide(false), slide(true)] : [slide(false)];
    o.FSL = Math.min(...o.sl.map(s => s.FS)); o.slG = o.sl.find(s => s.FS === o.FSL); o.passiveUsed = use;
    if (o.q) {
      o.br = I.qaMode === 'user' ? [] : clay ? [bearing(L, PH, N, e, false), bearing(L, PH, N, e, true)] : [bearing(L, PH, N, e, false)];
      if (o.br.length) { o.qult = Math.min(...o.br.map(b => b.qult)); o.brG = o.br.find(b => b.qult === o.qult); }
      o.qa = I.qaMode === 'user' ? I.qa : o.qult / I.FSb;
    }
    return o;
  }

  /* ── pile axial capacity, same rules as the pile page (kPa inside) ── */
  const ADH = { tomlinson: [.41, 1.3, .04752, 1.1], holmberg: [.361, 1.389, .0883, 1.0] };
  const alpha = (su, m) => { const a = ADH[m] || ADH.tomlinson; return Math.max(a[0], Math.min(a[3], a[0] + (a[1] - a[0]) * Math.exp(-a[2] * su))); };
  const LIM = [[15, 47.8, 1900], [20, 67, 2900], [25, 81.3, 4800], [30, 95.7, 9600], [35, 114.8, 12000]];
  function lim(p) {
    if (p <= 15) return LIM[0]; if (p >= 35) return LIM[4];
    const i = LIM.findIndex(r => p <= r[0]), a = LIM[i - 1], b = LIM[i], r = (p - a[0]) / (b[0] - a[0]);
    return [p, a[1] + r * (b[1] - a[1]), a[2] + r * (b[2] - a[2])];
  }
  const NqT = p => { const f = p * D2R; return Math.exp((1.5 * PI - f) * Math.tan(f)) / (2 * Math.cos(PI / 4 + f / 2) ** 2); };
  const pileSec = P => P.shape === 'round' ? { A: PI * P.b * P.b / 4, per: PI * P.b } : P.shape === 'custom' ? { A: P.A, per: P.per } : { A: P.b * P.b, per: 4 * P.b };
  function pileCapacity(I, Lp) {
    const F = frontOf(I), P = I.pile, S = pileSec(P), z0 = I.elBase, zt = z0 - Lp, rows = [];
    if (zt < F.bottom - EPS) return null;
    F.L.forEach(l => {
      const t = Math.min(l.top, z0), b = Math.max(l.bot, zt); if (t - b < EPS) return;
      let fs, d;
      if (l.type === 'sand') { const s = F.se((t + l.bot) / 2) * KPA; fs = Math.min((1 - Math.sin(l.phi * D2R)) * s * tan(.75 * l.phi), lim(l.phi)[1]); d = { s: s / KPA }; }
      else { const su = suOf(l) * KPA, a = alpha(su, P.alpha); fs = a * su; d = { su: su / KPA, a }; }
      rows.push({ name: l.name, type: l.type, top: t, bot: b, fs: fs / KPA, Q: fs * (t - b) * S.per / KPA, ...d });
    });
    const tip = F.at(zt + 1e-6), qp = (tip.type === 'sand' ? Math.min(F.se(zt) * KPA * NqT(tip.phi), lim(tip.phi)[2]) : 9 * suOf(tip) * KPA) / KPA, Qs = sum(rows, r => r.Q);
    return { Lp, Qs, qp, Qp: qp * S.A, Qult: Qs + qp * S.A, rows, tip, S };
  }
  /* DM Table 6-38 p-multiplier; row 1 = leading row */
  function pm(row, r) {
    const T = [[.8, 1, 1], [.4, .85, 1], [.3, .7, 1]][Math.min(row, 3) - 1];
    return r <= 3 ? T[0] : r <= 5 ? T[0] + (T[1] - T[0]) * (r - 3) / 2 : r < 6 ? T[1] + (T[2] - T[1]) * (r - 5) : 1;
  }
  /* Broms short free-head pile, DM 6-55..6-65, H at the pile head and no head moment */
  function broms(l, sub, P, b, m) {
    if (l.type === 'clay') {
      const s = .75 * suOf(l) * m; if (!(s > 0)) return null;
      const f = P / (9 * s * b), M = P * (1.5 * b + .5 * f), g = Math.sqrt(M / (2.25 * b * s));
      return { layer: l.name, clay: true, s, f, g, Z: 1.5 * b + f + g, M };
    }
    const ph = Math.atan(.75 * tan(l.phi)) / D2R, K = Kp(ph) * m, g1 = sub ? l.gsat - GW : l.g, f = Math.sqrt(2 * P / (3 * b * g1 * K));
    return { layer: l.name, clay: false, ph, K, g1, f, Z: Math.sqrt(2 * P / (b * g1 * K)), M: P * f - b * g1 * f ** 3 * K / 2 };
  }
  // axial load of one pile in every row; S = {N, M}, M = net moment about the front edge, per metre
  function pileLoads(I, S) {
    const x = I.pile.x, n = x.length, xc = sum(x, v => v) / n, I2 = sum(x, v => (v - xc) ** 2);
    return x.map(v => I.pile.s * (S.N / n + (S.N * xc - S.M) * (xc - v) / I2));
  }
  const gaps = x => { const s = [...x].sort((a, b) => a - b); return s.slice(1).map((v, i) => v - s[i]); };
  function pileDesign(I, sts) {
    const P = I.pile, n = P.x.length, G = geo(I), b = P.b, F = frontOf(I), sp = [...P.x].sort((a, c) => a - c);
    const ax = sts.map(s => pileLoads(I, { N: s.N, M: s.Mr - s.Mo })), max = Math.max(...ax.flat()), min = Math.min(...ax.flat()), T = Math.max(0, -min);
    const st = sts[0], HL = st.L.H.qL.F, HD = Math.max(0, st.PH - HL), Pu = (1.5 * HD + 2 * HL) * P.s / n, gap = Math.min(...gaps(P.x));
    const pmAvg = sum(sp, v => pm(sp.indexOf(v) + 1, gap / b)) / n;
    const br = F.L.filter(l => l.bot < G.elB - EPS && l.top > G.elB - 10 * b + EPS).map(l => broms(l, F.elW > (Math.min(l.top, G.elB) + l.bot) / 2, Pu, b, pmAvg));
    const bad = br.some(v => !v), Z = bad ? Infinity : Math.max(...br.map(v => v.Z)), Mm = bad ? Infinity : Math.max(...br.map(v => v.M));
    const width = sp[n - 1] - sp[0] + b, Nmax = Math.max(...sts.map(s => s.N));
    const at = L => {
      const c = pileCapacity(I, L); if (!c) return null;
      let block = null;                    // group acting as a block, DM 6-38, 6-39
      if (c.tip.type === 'clay') {
        const low = F.L.filter(l => l.type === 'clay' && l.bot < G.elB - L - EPS && l.top > G.elB - L - 3 * width), su2 = Math.min(...low.map(suOf), suOf(c.tip)), Nc = Math.min(9, 5 * (1 + .2 * L / width));
        block = { su2, Nc, R: 2 * sum(c.rows, r => (r.type === 'clay' ? r.su : r.fs) * (r.top - r.bot)) + width * su2 * Nc };
      }
      const Qa = c.Qult / I.FSc, Ta = c.Qs / I.FSt;
      return { ...c, Qa, Ta, block, okC: max <= Qa, okT: T <= Ta, okZ: Z <= L, okB: !block || block.R / I.FSc >= Nmax };
    };
    const all = [], depth = G.elB - F.bottom, pass = c => c.okC && c.okT && c.okZ && c.okB;
    for (let i = 2; i * .5 <= depth + EPS; i++) all.push(at(i * .5));

    const good = all.find(pass) || null, use = P.L > 0 ? at(P.L) : good || all[all.length - 1] || null;
    let gov = ''; const prev = good && all[all.indexOf(good) - 1];
    if (prev) gov = [!prev.okC && 'แรงกด', !prev.okT && 'แรงถอน', !prev.okZ && 'แรงด้านข้าง', !prev.okB && 'กลุ่มเข็มทั้งก้อน'].filter(Boolean).join(', ');
    return { ax, max, min, T, HD, HL, Pu, gap, ratio: gap / b, pmAvg, br, Z, Mm, width, Nmax, all, good, use, gov, depth, sec: pileSec(P) };
  }

  /* ── reinforced concrete, strip b = 100 cm ── */
  const rfc = fc => Math.sqrt(Math.min(1e4, fc * PSI));                          // √f'c in psi, ≤ 100 psi
  const beta1 = fc => Math.max(.65, Math.min(.85, .85 - .05 * (fc * PSI - 4000) / 1000));
  const S_LIST = [30, 27.5, 25, 22.5, 20, 17.5, 15, 12.5, 10];
  function flex(I, Mu, h, cov, bar) {      // Mu t·m/m, h and cov cm
    const { fc, fy } = I, db = bar.db / 10, d = h - cov - db / 2, ab = PI * db * db / 4, M = Math.max(0, Mu) * 1e5, o = { Mu: M / 1e5, h, cov, db: bar.db, d };
    const q = d * d - 2 * M / (.9 * .85 * fc * 100);
    o.Asr = d > 0 && q >= 0 ? .85 * fc * 100 * (d - Math.sqrt(q)) / fy : Infinity; o.Asmin = .0018 * 100 * h;      // 7.6.1.1
    const fs = 2 / 3 * fy * PSI, cc = cov / 2.54, sc = 2.54 * Math.min(15 * 40000 / fs - 2.5 * cc, 12 * 40000 / fs);
    o.smax = Math.min(3 * h, 45.72, sc);                                         // 7.7.2.3, 24.3.2
    const need = Math.max(o.Asr, o.Asmin), s = bar.s > 0 ? bar.s : S_LIST.find(v => v <= o.smax && ab * 100 / v >= need) || 10;
    o.s = s; o.As = ab * 100 / s; o.a = o.As * fy / (.85 * fc * 100); o.c = o.a / beta1(fc); o.et = .003 * (d - o.c) / o.c; o.phiMn = .9 * o.As * fy * (d - o.a / 2) / 1e5;
    o.etmin = fy / ES + .003;                                                    // tension-controlled, 7.3.3.1
    o.okM = o.phiMn >= o.Mu - EPS; o.okA = o.As >= o.Asmin - EPS; o.okS = s <= o.smax + EPS; o.okE = o.et >= o.etmin; o.ok = o.okM && o.okA && o.okS && o.okE && d > 0;
    return o;
  }
  const vc2 = (fc, d) => .75 * 2 * rfc(fc) / PSI * 100 * d / 1000;               // φ·2√f'c·b·d, t/m
  const lamS = d => Math.min(1, 2 / (1 + d / 2.54 / 10));                        // 22.5.5.1.3 as printed, d in inches
  const vcC = (fc, d, As) => .75 * Math.min(5, Math.max(1, 8 * lamS(d) * Math.cbrt(As / (100 * d)))) * rfc(fc) / PSI * 100 * d / 1000;   // Table 22.5.5.1(c), 22.5.5.1.1
  function hook(I, dbmm, cover) {          // 25.4.3; No. 9 and smaller ψs = 1.0
    const db = dbmm / 10, ps = dbmm >= 32 ? 1.15 : 1, pc = cover >= 5.08 ? .7 : 1;
    return { l: Math.max(I.fy * PSI * ps * pc / (50 * rfc(I.fc)) * db, 8 * db, 15.24), ps, pc };
  }
  function lap(I, dbmm) {                  // Table 25.4.2.3, class B 25.5.2.1; assumes clear spacing ≥ 2db and cover ≥ db
    const pg = I.fy * PSI >= 8e4 ? 1.15 : 1; return Math.max(1.3 * I.fy * PSI * pg / ((dbmm <= 20 ? 25 : 20) * rfc(I.fc)) * dbmm / 10, 30.48);
  }

  const COMBO = [
    { n: '1.2D + 1.6H + 1.6L', D: 1.2, H: 1.6, L: 1.6, U: .9, b: false }, { n: '1.2D + 1.6H + 1.6L (จรหลังฐาน)', D: 1.2, H: 1.6, L: 1.6, U: .9, b: true },
    { n: '0.9D + 1.6H + 1.6L (จรหลังฐาน)', D: .9, H: 1.6, L: 1.6, U: 1.2, b: true }, { n: '1.4D + 1.6H', D: 1.4, H: 1.6, L: 0, U: .9, b: false }];
  function concrete(I) {
    const G = geo(I), LA = loadsOf(I, false), LB = loadsOf(I, true), piles = I.mode === 'pile', r = {}, Px = piles ? I.pile.x : [];
    // stem: at the footing (13.3.6.3) and every tenth of the height
    r.stem = [];
    for (let i = 0; i <= 10; i++) {
      const el = G.elT + G.hs * i / 10, H = LA.lat(el), f = k => Math.max(0, 1.6 * (H.earth[k] + H.qD[k] + H.qL[k] + H.wR[k]) - .9 * H.wF[k]);
      r.stem.push({ el, y: el - G.elT, t: G.t(el) * 100, M: f('M'), V: f('F') });
    }
    r.sf = flex(I, r.stem[0].M, r.stem[0].t, I.covS, I.barS); r.sv = { V: r.stem[0].V, cap: vc2(I.fc, r.sf.d), d: r.sf.d };
    r.stem.forEach(s => { const d = s.t - I.covS - I.barS.db / 20, As = r.sf.As; s.cap = .9 * As * I.fy * (d - As * I.fy / (170 * I.fc)) / 1e5; s.vcap = vc2(I.fc, d); });
    // base
    const xr = G.toe + G.tb, col = LA.R.sv(G.elT), toeCol = LA.F.sv(G.elT), dB = G.hb * 100 - I.covB - I.barT.db / 20;
    r.cs = COMBO.map(c => {
      const L = c.b ? LB : LA, H = L.H, D = L.W.filter(w => w.t === 'D'), Q = L.W.filter(w => w.t === 'L'), w1 = w => w.w, m1 = w => w.w * w.x;
      const N = c.D * sum(D, w1) + c.L * sum(Q, w1) - c.U * L.U;
      const M = c.D * sum(D, m1) + c.L * sum(Q, m1) - c.U * L.MU - c.H * (H.earth.M + H.qD.M + H.wR.M) - c.L * H.qL.M + .9 * H.wF.M;
      const o = { n: c.n, N, M, x0: M / N }, wh = c.D * (I.gc * G.hb + col + I.qD) + (c.b ? 0 : c.L * I.qL), wt = .9 * (I.gc * G.hb + toeCol);
      let q = null, Pi = null;
      if (piles) { Pi = pileLoads(I, { N, M }).map(p => p / I.pile.s); o.Pi = Pi.map(p => p * I.pile.s); } else { q = pressure(N, M / N, G.B); o.off = !q; }
      const upw = x => o.off ? 0 : c.U * (L.uF + (L.uR - L.uF) * x / G.B) + (q ? q.q(x) : 0);
      const integ = (f, a, b) => {         // split at the end of the contact zone, exact inside each part
        const k = [a, b]; if (q) [q.a, q.b].forEach(v => { if (v > a && v < b) k.push(v); }); k.sort((p, s) => p - s);
        let t = 0; for (let i = 1; i < k.length; i++) if (k[i] - k[i - 1] > EPS) t += simp(f, k[i - 1], k[i]); return t;
      };
      const ramp = d => Math.min(1, Math.max(0, (d + I.pile.b / 2) / I.pile.b));  // 13.4.6.7
      const heel = x => {                  // m > 0: tension on top
        let m = wh * (G.B - x) ** 2 / 2 - integ(z => upw(z) * (z - x), x, G.B), v = wh * (G.B - x) - integ(upw, x, G.B);
        Px.forEach((p, i) => { if (p > x) m -= Pi[i] * (p - x); v -= Pi[i] * ramp(p - x); }); return { m, v };
      };
      const toe = x => {                   // m > 0: tension at the bottom
        if (!(x > 0)) return { m: 0, v: 0 }; if (o.off) return { m: Math.max(0, N) * x, v: Math.max(0, N) };
        let m = integ(z => upw(z) * (x - z), 0, x) - wt * x * x / 2, v = integ(upw, 0, x) - wt * x;
        Px.forEach((p, i) => { if (p < x) m += Pi[i] * (x - p); v += Pi[i] * ramp(x - p); }); return { m, v };
      };
      const peak = f => {                  // largest values anywhere along the heel, not only at the wall face
        const p = { m: -Infinity, lo: Infinity, v: 0 };
        for (let i = 0; i <= 80; i++) { const s = f(xr + G.heel * i / 80); p.m = Math.max(p.m, s.m); p.lo = Math.min(p.lo, s.m); if (Math.abs(s.v) > Math.abs(p.v)) p.v = s.v; }
        return p;
      };
      return Object.assign(o, { q, wh, heel, toe, h: peak(heel), t: toe(G.toe), tv: G.toe > 0 ? toe(piles ? G.toe : G.toe - dB / 100).v : 0 });
    });
    const mx = f => Math.max(0, ...r.cs.map(f)), by = f => r.cs.reduce((a, c) => f(c) > f(a) ? c : a), hb = G.hb * 100;
    r.hf = flex(I, mx(c => c.h.m), hb, I.covT, I.barH); r.hc = by(c => c.h.m);
    const mb = c => Math.max(-c.h.lo, c.t.m); r.bf = flex(I, mx(mb), hb, I.covB, I.barT); r.bc = by(mb); r.bAt = r.bc.t.m >= -r.bc.h.lo ? 'ฐานยื่นหน้า' : 'ฐานใต้ดินถม';
    r.near = piles && Math.max(I.pile.s, ...gaps(Px)) <= 4 * I.pile.b + EPS;     // 13.4.6.8
    const cap = f => !piles || r.near ? vc2(I.fc, f.d) : vcC(I.fc, f.d, f.As), hv = c => Math.abs(c.h.v), tv = c => Math.abs(c.tv);
    r.hv = { V: mx(hv), cap: Math.min(cap(r.hf), cap(r.bf)), c: by(hv) }; r.tv = { V: mx(tv), cap: cap(r.bf), c: by(tv) };
    if (piles) {                           // two-way shear round each pile (22.6), cut by the base edges and neighbouring piles
      const d = (r.hf.d + r.bf.d) / 2, a = I.pile.b * 100 + d, sy = Math.min(a, I.pile.s * 100), over = I.pile.s * 100 < a;
      Px.forEach((x, i) => {
        const l = x * 100, e = (G.B - x) * 100, eF = l < a / 2, eR = e < a / 2, sx = Math.min(l, a / 2) + Math.min(e, a / 2), b0 = (over ? 0 : 2 * sx) + (eF ? 0 : sy) + (eR ? 0 : sy), as = eF || eR ? 30 : 40;
        const k = Math.min(4, 2 + as * d / b0), cp = b0 > 0 ? .75 * k * (r.near ? 1 : lamS(d)) * rfc(I.fc) / PSI * b0 * d / 1000 : 0, P = mx(c => c.Pi[i]), v = { r: P / cp, P, cap: cp, b0, d, k };
        if (!r.pun || v.r > r.pun.r) r.pun = v;
      });
    }
    // shrinkage and temperature steel, both faces together (24.4.3.2, 24.4.3.3)
    const abT = PI * (I.barD.db / 10) ** 2 / 4, tk = [hb, G.tb * 100].map(h => { const As = .18 * h, smax = Math.min(5 * h, 45.72), s = I.barD.s > 0 ? I.barD.s : S_LIST.find(v => v <= smax && 2 * abT * 100 / v >= As) || 10, p = 2 * abT * 100 / s; return { As, smax, s, p, ok: p >= As - EPS && s <= smax + EPS }; });
    r.temp = { base: tk[0], stem: tk[1] };
    const hS = hook(I, I.barS.db, Math.min(I.covB, I.covS)), hH = hook(I, I.barH.db, Math.min(I.covS, I.covT));
    r.dev = { S: { ...hS, need: hS.l, have: hb - I.covB }, H: { ...hH, need: hH.l, have: xr * 100 - I.covS }, lap: lap(I, I.barS.db) };
    return r;
  }

  /* ── input checks ── */
  function validate(I) {
    const e = [], g = I.g, G = geo(I), all = (a, t) => a.forEach(([v, n]) => { if (!t(v)) e.push(n); }), pos = v => v > 0 && isFinite(v), nn = v => v >= 0 && isFinite(v);
    all([[g.tt, 'ความหนาบนต้องมากกว่า 0'], [g.tb, 'ความหนาล่างต้องมากกว่า 0'], [g.hb, 'ความหนาฐานต้องมากกว่า 0'], [g.heel, 'ความยาวฐานใต้ดินถมต้องมากกว่า 0']], pos);
    all([[g.toe, 'ระยะยื่นหน้าต้องเป็น 0 หรือมากกว่า'], [I.exc, 'ความลึกดินหน้าที่อาจถูกขุดต้องเป็น 0 หรือมากกว่า'], [I.qD, 'น้ำหนักบรรทุกถาวรต้องไม่ติดลบ'], [I.qL, 'น้ำหนักบรรทุกจรต้องไม่ติดลบ']], nn);
    if (g.tt > g.tb) e.push('ความหนาบนต้องไม่เกินความหนาล่าง');
    if (![I.elBase, I.elTop, I.elF, I.elR, I.wF, I.wR].every(isFinite)) e.push('กรอกค่าระดับให้ครบ');
    if (e.length) return e;
    if (!(G.hs > 0)) e.push('ระดับยอดกำแพงต้องสูงกว่าหลังฐาน');
    if (I.elR > I.elTop + EPS) e.push('ระดับดินหลังสูงกว่ายอดกำแพง');
    if (I.elF > I.elR + EPS) e.push('ระดับดินหน้าสูงกว่าดินหลัง');
    if (I.elR <= G.elT) e.push('ระดับดินหลังต้องสูงกว่าหลังฐาน');
    if (I.elF - I.exc < I.elBase - EPS) e.push('ระดับดินหน้าหลังหักส่วนที่อาจถูกขุด ต่ำกว่าใต้ฐาน');
    if (Math.max(I.wF, I.wR) > I.elTop + EPS) e.push('ระดับน้ำสูงกว่ายอดกำแพง');
    [['หลัง', I.rear, I.elR], ['หน้า', I.front, I.elF]].forEach(([n, ls, top]) => {
      if (!ls.length) { e.push(`ยังไม่มีชั้นดินฝั่ง${n}`); return; }
      const low = top - sum(ls, l => l.h || 0);
      ls.forEach((l, i) => {
        const t = `ฝั่ง${n} ชั้นที่ ${i + 1}: `;
        if (!pos(l.h)) e.push(t + 'ความหนาต้องมากกว่า 0');
        if (!pos(l.g) || !(l.gsat > GW) || !isFinite(l.gsat)) e.push(t + 'γ ต้องมากกว่า 0 และ γsat ต้องมากกว่า 1.00');
        if (!(l.phi >= 0 && l.phi < 50) || (l.type === 'sand' && !(l.phi > 0))) e.push(t + 'φ′ ไม่ถูกต้อง');
        if (!nn(l.c)) e.push(t + 'c′ ต้องไม่ติดลบ');
        if (n === 'หน้า' && l.type === 'clay' && !(suOf(l) > 0)) e.push(t + 'ดินเหนียวต้องกรอก Su หรือ N');
      });
      if (n === 'หลัง' && low > I.elBase + EPS) e.push(`ชั้นดินฝั่งหลังลงไม่ถึงใต้ฐาน ขาดอีก ${(low - I.elBase).toFixed(2)} m`);
      const need = I.elBase - (I.mode === 'pile' ? 1 : Math.max(G.B, g.key ? g.kd : 0));
      if (n === 'หน้า' && low > need + EPS) e.push(`ชั้นดินฝั่งหน้าต้องลึกอย่างน้อยถึง EL. ${need.toFixed(2)} ขาดอีก ${(low - need).toFixed(2)} m`);
    });
    all([[I.fc, 'f′c ต้องมากกว่า 0'], [I.fy, 'fy ต้องมากกว่า 0'], [I.gc, 'γ คอนกรีตต้องมากกว่า 0'], [I.covS, 'ระยะหุ้มกำแพงต้องมากกว่า 0'], [I.covT, 'ระยะหุ้มบนฐานต้องมากกว่า 0'], [I.covB, 'ระยะหุ้มใต้ฐานต้องมากกว่า 0']], pos);
    if (I.mode === 'pile') {
      const p = I.pile, s = pileSec(p);
      if (p.x.length < 2) e.push('ต้องมีเสาเข็มอย่างน้อย 2 แถว');
      if (new Set(p.x).size !== p.x.length) e.push('ตำแหน่งแถวเข็มซ้ำกัน');
      if (![p.b, p.s, s.A, s.per].every(pos)) e.push('ขนาดหรือระยะเสาเข็มไม่ถูกต้อง');
      if (p.x.some(x => !(x > 0 && x < G.B))) e.push('ตำแหน่งแถวเข็มอยู่นอกฐาน');
      if (!pos(I.FSc) || !pos(I.FSt)) e.push('FS เสาเข็มต้องมากกว่า 0');
      if (p.L > 0 && I.elBase - p.L < I.elF - sum(I.front, l => l.h) - EPS) e.push('เสาเข็มยาวเกินข้อมูลชั้นดินที่กรอก');
      if (g.key) e.push('ฐานบนเสาเข็มไม่ใช้เดือย ให้ปิดเดือยก่อน');
    } else {
      all([[I.tand, 'tan δ ต้องมากกว่า 0'], [I.FSo, 'FS พลิกคว่ำต้องมากกว่า 0'], [I.FSs, 'FS เลื่อนไถลต้องมากกว่า 0'], [I.FSp, 'FS เลื่อนไถลเมื่อนับดินด้านหน้าต้องมากกว่า 0'], [I.FSb, 'FS กำลังดินต้องมากกว่า 0']], pos);
      if (!nn(I.Ca)) e.push('Ca ต้องไม่ติดลบ');
      if (I.qaMode === 'user' && !pos(I.qa)) e.push('กรอกกำลังรับน้ำหนักของดินที่ยอมให้');
      if (g.key && (!pos(g.kw) || !pos(g.kd) || !nn(g.kx) || g.kx + g.kw > G.B + EPS)) e.push('ขนาดหรือตำแหน่งเดือยไม่ถูกต้อง');
    }
    return e;
  }

  const ST = 'เสถียรภาพ', PL = 'เสาเข็ม', RC = 'คอนกรีต';
  function run(I) {
    const err = validate(I); if (err.length) return { err, I };
    const warn = [], checks = [], G = geo(I), A = stability(I, false), sts = I.qL > 0 ? [A, stability(I, true)] : [A], piles = I.mode === 'pile';
    const f = (v, d = 2) => isFinite(v) ? v.toFixed(d) : '∞', ck = (g, n, v, l, ok, ref, r) => checks.push({ g, n, v, l, ok, ref, r }), low = k => sts.reduce((a, s) => s[k] < a[k] ? s : a);
    const out = { err, warn, checks, I, G, sts };
    if (!piles) {
      const o = out.wO = low('FOT'), s = out.wS = low('FSL'), lm = out.limS = s.passiveUsed ? I.FSp : I.FSs, up = sts.some(v => !(v.N > 0));
      ck(ST, 'พลิกคว่ำ', up ? 'ฐานลอย' : `FS ${f(o.FOT)}`, `≥ ${f(I.FSo)}`, !up && o.FOT >= I.FSo, 'DM 4-5.1.2', up ? Infinity : I.FSo / o.FOT);
      ck(ST, 'เลื่อนไถล', up ? 'ฐานลอย' : `FS ${f(s.FSL)}`, `≥ ${f(lm)}`, !up && s.FSL >= lm, 'DM 4-5.1.3', up ? Infinity : lm / s.FSL);
      const b = out.wB = sts.some(v => !v.q) ? null : sts.reduce((a, v) => v.q.qmax / v.qa > a.q.qmax / a.qa ? v : a);
      ck(ST, 'แรงดันใต้ฐาน', b ? `${f(b.q.qmax)} t/m²` : 'แรงลัพธ์อยู่นอกฐาน', b ? `≤ ${f(b.qa)} t/m²` : '—', !!b && b.q.qmax <= b.qa, I.qaMode === 'user' ? 'ค่าที่กรอก' : 'DM ตาราง 5-6', b ? b.q.qmax / b.qa : Infinity);
      if (sts.some(v => v.q && !v.q.full)) warn.push('แรงลัพธ์อยู่นอกช่วงกลาง 1/3 ของฐาน ฐานบางส่วนไม่กดดิน DM น. 257 แนะนำให้อยู่ในช่วงกลาง 1/3');
      const bl = A.base;
      A.L.F.L.forEach(l => { if (l.top < I.elBase - EPS && l.top > I.elBase - G.B && l !== bl && ((l.type === 'clay' && (bl.type === 'sand' || suOf(l) < suOf(bl))) || (l.type === 'sand' && bl.type === 'sand' && l.phi < bl.phi))) warn.push(`ใต้ฐานมีชั้น "${l.name}" ที่อาจอ่อนกว่าอยู่ภายในระยะ B โปรแกรมคิดกำลังดินจากชั้น "${bl.name}" ชั้นเดียว ต้องตรวจชั้นนั้นเพิ่ม`); });
    } else {
      const p = out.pile = pileDesign(I, sts), P = I.pile, u = p.use;
      ck(PL, 'แรงกดต่อต้น', `${f(p.max)} t`, `≤ ${f(u.Qa)} t`, u.okC, 'หน้า Pile Capacity', p.max / u.Qa);
      ck(PL, 'แรงถอนต่อต้น', `${f(p.T)} t`, `≤ ${f(u.Ta)} t`, u.okT, 'DM ตาราง 6-29', p.T / u.Ta);
      ck(PL, 'ความยาวที่ต้านแรงด้านข้าง', `ต้องการ ${f(p.Z)} m`, `มี ${f(u.Lp)} m`, u.okZ, 'DM 6-55 ถึง 6-65', p.Z / u.Lp);
      if (u.block) ck(PL, 'กลุ่มเข็มทั้งก้อน', `${f(p.Nmax)} t/m`, `≤ ${f(u.block.R / I.FSc)} t/m`, u.okB, 'DM 6-38', p.Nmax / (u.block.R / I.FSc));
      ck(PL, 'โมเมนต์ในเสาเข็ม', `${f(p.Mm)} t·m`, P.Mn > 0 ? `≤ ${f(P.Mn)} t·m` : 'ยังไม่ได้กรอกค่าที่เข็มรับได้', P.Mn > 0 ? p.Mm <= P.Mn : null, 'DM 6-55 ถึง 6-65', P.Mn > 0 ? p.Mm / P.Mn : 0);
      const ed = Math.min(...P.x.map(x => Math.min(x, G.B - x))) - P.b / 2;
      ck(PL, 'ระยะขอบเข็มถึงขอบฐาน', `${f(ed * 100, 1)} cm`, '≥ 10.2 cm', ed >= .1016 - EPS, 'ACI 13.4.6.3', ed > 0 ? .1016 / ed : Infinity);
      if (Math.min(p.gap, P.s) < 3 * P.b - EPS) warn.push('ระยะห่างเสาเข็มน้อยกว่า 3 เท่าของขนาดเข็ม');
      if (P.s < 5 * P.b - EPS) warn.push('เข็มตามแนวกำแพงห่างกันน้อยกว่า 5 เท่าของขนาดเข็ม แรงต้านด้านข้างอาจลดลงอีก โปรแกรมลดให้เฉพาะผลระหว่างแถวหน้าหลัง');
      ck(PL, 'ฐานช่วงระหว่างเข็มตามแนวกำแพง', `ห่าง ${f(P.s)} m`, 'ใส่เหล็กตามยาวให้แค่ขั้นต่ำ', null, 'ต้องออกแบบเพิ่ม', 0);
      if (!p.good) warn.push(`ไล่ความยาวเข็มจนสุดข้อมูลชั้นดิน (${f(p.depth, 1)} m ใต้ฐาน) แล้วยังไม่ผ่าน ลองเพิ่มจำนวนเข็ม เพิ่มขนาดเข็ม หรือเพิ่มข้อมูลชั้นดิน`);
    }
    const r = out.rc = concrete(I);
    const FL = (n, x, ref) => {
      ck(RC, `${n}: โมเมนต์`, `${f(x.Mu)} t·m`, `≤ ${f(x.phiMn)} t·m`, x.okM && x.d > 0, ref, x.Mu / x.phiMn);
      ck(RC, `${n}: เหล็กขั้นต่ำและระยะเรียง`, `DB${x.db} @ ${+x.s.toFixed(1)} cm (${f(x.As)} cm²)`, `≥ ${f(x.Asmin)} cm², s ≤ ${f(x.smax, 1)} cm`, x.okA && x.okS && x.okE, 'ACI 7.6.1.1, 7.7.2, 24.3.2', Math.max(x.Asmin / x.As, x.s / x.smax));
    }, SH = (n, x, ref) => ck(RC, `${n}: แรงเฉือน`, `${f(x.V)} t`, `≤ ${f(x.cap)} t`, x.V <= x.cap, ref, x.V / x.cap);
    FL('กำแพง', r.sf, 'ACI 13.3.6.1'); SH('กำแพง', r.sv, 'ACI 13.3.6.1.1');
    if (I.g.tt < I.g.tb) { const w = r.stem.find(s => s.M > s.cap + EPS || s.V > s.vcap + EPS); ck(RC, 'กำแพง: ช่วงที่บางลง', w ? `ไม่พอที่สูง ${f(w.y)} m` : 'พอทุกระดับ', 'ดูทุก 1/10 ของความสูง', !w, 'ACI 13.3.6.3', Math.max(...r.stem.map(s => Math.max(s.M / s.cap, s.V / s.vcap)))); }
    const vr = piles ? (r.near ? 'ACI 13.4.6.8' : 'ACI 22.5.5.1') : 'ACI 13.2.6.2';
    FL('ฐานเหล็กบน', r.hf, 'ACI 13.2.7.1'); FL('ฐานเหล็กล่าง', r.bf, 'ACI 13.2.7.1'); SH('ฐาน', r.hv, vr); if (I.g.toe > 0) SH('ฐานยื่นหน้า', r.tv, vr);
    if (piles) { ck(RC, 'ฐาน: เฉือนทะลุที่เข็ม', `${f(r.pun.P)} t`, `≤ ${f(r.pun.cap)} t`, r.pun.r <= 1, 'ACI 22.6.5.2', r.pun.r); ck(RC, 'ฐาน: ความลึกประสิทธิผล', `${f(r.bf.d, 1)} cm`, '≥ 30.5 cm', r.bf.d >= 30.48, 'ACI 13.4.6.2', 30.48 / r.bf.d); }
    else ck(RC, 'ฐาน: ความลึกประสิทธิผล', `${f(r.bf.d, 1)} cm`, '≥ 15.2 cm', r.bf.d >= 15.24, 'ACI 13.3.1.2', 15.24 / r.bf.d);
    [['เหล็กกันร้าวฐาน', r.temp.base], ['เหล็กกันร้าวกำแพง', r.temp.stem]].forEach(([n, t]) => ck(RC, n, `DB${I.barD.db} @ ${+t.s.toFixed(1)} cm 2 หน้า (${f(t.p)} cm²)`, `≥ ${f(t.As)} cm², s ≤ ${f(t.smax, 1)} cm`, t.ok, 'ACI 24.4.3', Math.max(t.As / t.p, t.s / t.smax)));
    [['ระยะฝังของอเหล็กกำแพงในฐาน', r.dev.S], ['ระยะฝังของอเหล็กบนฐานใต้กำแพง', r.dev.H]].forEach(([n, d]) => ck(RC, n, `ต้องการ ${f(d.need, 1)} cm`, `มี ${f(d.have, 1)} cm`, d.need <= d.have, 'ACI 25.4.3', d.need / d.have));
    if (I.g.key && !piles) {
      const k = out.key = sts.flatMap(s => s.sl).reduce((a, s) => s.keyF > a.keyF ? s : a), Vu = 1.6 * k.keyF, Mu = Vu * k.keyArm, m = Math.min(r.hf.phiMn, r.bf.phiMn);
      r.kf = flex(I, Mu, I.g.kw * 100, I.covB, I.barK); r.kv = { V: Vu, cap: vcC(I.fc, r.kf.d, r.kf.As) };
      FL('เดือย', r.kf, 'ACI 22.3'); SH('เดือย', r.kv, 'ACI 22.5.5.1'); ck(RC, 'ฐาน: รับโมเมนต์จากเดือย', `${f(Mu)} t·m`, `≤ ${f(m)} t·m`, Mu <= m, 'ACI 22.3', Mu / m);
    }
    if (r.cs.some(c => c.off)) warn.push('เมื่อคูณตัวคูณแรงแล้ว แรงลัพธ์หลุดฐานในบางกรณี จึงออกแบบเหล็กบนฐานโดยไม่หักแรงดันดินใต้ฐานออก ซึ่งปลอดภัยกว่า');
    if (I.rear.some(l => l.type === 'clay' && !(l.K > 0))) warn.push('ดินหลังกำแพงมีดินเหนียว สูตร Rankine เหมาะกับทรายมากกว่า และดินเหนียวที่คืบตัวจะดันเพิ่มขึ้นได้ ควรกรอก K จาก DM ตาราง 4-3 น. 229');
    if (I.rear.some(l => l.K > 0) && I.elR - I.elBase > 6.1) warn.push('ค่า K จาก DM ตาราง 4-3 ใช้กับกำแพงสูงไม่เกิน 6.1 m');
    if (I.passive) warn.push('นับแรงต้านของดินด้านหน้าอยู่ ต้องแน่ใจว่าดินส่วนนี้จะไม่ถูกขุดออก');
    out.fail = checks.filter(c => c.ok === false); out.na = checks.filter(c => c.ok === null); out.ok = !out.fail.length && !out.na.length;
    return out;
  }
  // shortest heel in 5 cm steps that passes the soil checks
  function autoHeel(I) {
    const max = 2 * (I.elTop - I.elBase); let last = null;
    for (let i = 6; i * .05 <= max + EPS; i++) {
      const heel = +(i * .05).toFixed(2), r = run({ ...I, g: { ...I.g, heel } });
      last = r; if (!r.err.length && r.checks.filter(c => c.g === ST).every(c => c.ok)) return { heel };
    }
    return { heel: null, max, why: !last ? [] : last.err.length ? last.err : last.checks.filter(c => c.g === ST && !c.ok).map(c => c.n) };
  }
  const API = { run, autoHeel, stability, loadsOf, pressure, pileCapacity, pileLoads, broms, flex, concrete, geo, adhesion, suOf, Ka, Kp, layerKa, bearing, pm, vc2, vcC, hook, lap, lamS, COMBO, PSI, GW, KPA,
    NOT_CHECKED: ['เสถียรภาพรวมของลาดดิน (ดินพังทั้งก้อน)', 'การทรุดตัวของฐานและดินถม', 'แรงฉุดลงบนเสาเข็มจากดินถม', 'แผ่นดินไหว', 'ดินถมลาดเอียง และแรงกดแบบจุดหรือแนว', 'ระยะเคลื่อนตัวด้านข้างของหัวเสาเข็ม เข็มเอียง และเข็มพืด', 'การไหลซึมใต้ฐาน', 'เกณฑ์ตามกฎกระทรวงฐานราก พ.ศ. 2566'] };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RW = API;
})(this);

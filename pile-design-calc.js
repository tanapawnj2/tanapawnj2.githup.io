/* PILE DESIGN — prestressed concrete pile calculation engine (no DOM).
 * Internal units: kg, cm, ksc (kg/cm²). Inputs use mm / m / t / t·m / ksc / MPa as labelled.
 * Standards: มยผ.1102-64, มยผ.1106-64, PCI Recommended Practice (1993 / RP-156-25),
 *            ACI 318-19 (strength), IBC 1810 / ACI 18.13 (seismic, via PCI Journal 2021). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PileCalc = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MPA = 10.197;           // 1 MPa = 10.197 ksc
  const EPS_KSC = 195000 * MPA; // strand modulus
  const ECU = 0.003;

  // มอก. 95-2540 (PC wire, stress-relieved type S) Table 2 and มอก. 420-2540 (7-wire strand) Table 1:
  // nominal area, and per grade fpu = Fmax/A and fpy = 0.2% proof force / A (MPa)
  const g_ = (fpu, Fmax, P02, A) => ({ fpu, fpy: Math.round(P02 * 1000 / A) });
  const STRANDS = [
    { id: 'w4', label: 'ลวดเดี่ยว Ø4 มม.', std: 'มอก. 95', dia: 4, A: 12.6, fpu: 1770, grades: [g_(1670, 21.0, 17.9, 12.6), g_(1770, 22.3, 19.0, 12.6)] },
    { id: 'w5', label: 'ลวดเดี่ยว Ø5 มม.', std: 'มอก. 95', dia: 5, A: 19.6, fpu: 1770, grades: [g_(1670, 32.7, 27.8, 19.6), g_(1770, 34.7, 29.5, 19.6)] },
    { id: 'w6', label: 'ลวดเดี่ยว Ø6 มม.', std: 'มอก. 95', dia: 6, A: 28.3, fpu: 1770, grades: [g_(1670, 47.3, 40.2, 28.3), g_(1770, 50.1, 42.6, 28.3)] },
    { id: 'w7', label: 'ลวดเดี่ยว Ø7 มม.', std: 'มอก. 95', dia: 7, A: 38.5, fpu: 1670, grades: [g_(1570, 60.4, 51.3, 38.5), g_(1670, 64.3, 54.7, 38.5)] },
    { id: 'w8', label: 'ลวดเดี่ยว Ø8 มม.', std: 'มอก. 95', dia: 8, A: 50.3, fpu: 1670, grades: [g_(1570, 79.0, 67.1, 50.3), g_(1670, 84.0, 71.4, 50.3)] },
    { id: 'w9', label: 'ลวดเดี่ยว Ø9 มม.', std: 'มอก. 95', dia: 9, A: 63.6, fpu: 1470, grades: [g_(1470, 93.5, 76.7, 63.6)] },
    { id: 'w10', label: 'ลวดเดี่ยว Ø10 มม.', std: 'มอก. 95', dia: 10, A: 78.5, fpu: 1570, grades: [g_(1470, 115, 94.3, 78.5), g_(1570, 123, 101, 78.5)] },
    { id: 'w122', label: 'ลวดเดี่ยว Ø12.2 มม.', std: 'มอก. 95', dia: 12.2, A: 117, fpu: 1570, grades: [g_(1470, 172, 141, 117), g_(1570, 184, 151, 117)] },
    { id: 's93', label: 'ลวดตีเกลียว 7 เส้น 9.3 มม.', std: 'มอก. 420', dia: 9.3, A: 51.6, fpu: 1720, grades: [g_(1720, 88.8, 75.4, 51.6)] },
    { id: 's95', label: 'ลวดตีเกลียว 7 เส้น 9.5 มม.', std: 'มอก. 420', dia: 9.5, A: 54.8, fpu: 1860, grades: [g_(1860, 102, 86.6, 54.8)] },
    { id: 's108', label: 'ลวดตีเกลียว 7 เส้น 10.8 มม.', std: 'มอก. 420', dia: 10.8, A: 69.7, fpu: 1720, grades: [g_(1720, 120, 102, 69.7)] },
    { id: 's111', label: 'ลวดตีเกลียว 7 เส้น 11.1 มม.', std: 'มอก. 420', dia: 11.1, A: 74.2, fpu: 1860, grades: [g_(1860, 138, 117, 74.2)] },
    { id: 's124', label: 'ลวดตีเกลียว 7 เส้น 12.4 มม.', std: 'มอก. 420', dia: 12.4, A: 92.9, fpu: 1720, grades: [g_(1720, 160, 136, 92.9)] },
    { id: 's127', label: 'ลวดตีเกลียว 7 เส้น 12.7 มม.', std: 'มอก. 420', dia: 12.7, A: 98.7, fpu: 1860, grades: [g_(1860, 184, 156, 98.7)] },
    { id: 's152', label: 'ลวดตีเกลียว 7 เส้น 15.2 มม.', std: 'มอก. 420', dia: 15.2, A: 139, fpu: 1860, grades: [g_(1720, 239, 203, 139), g_(1860, 259, 220, 139)] },
  ];

  // reinforcing bars (มอก. 20 round SR24, มอก. 24 deformed SD30/SD40/SD50) — fy, fu in ksc
  const GRADES = {
    SR24: { fy: 2400, fu: 3900, label: 'SR24 (มอก. 20)' },
    SD30: { fy: 3000, fu: 4900, label: 'SD30 (มอก. 24)' },
    SD40: { fy: 4000, fu: 5700, label: 'SD40 (มอก. 24)' },
    SD50: { fy: 5000, fu: 6300, label: 'SD50 (มอก. 24)' },
  };
  const BARS = [6, 9, 10, 12, 16, 20, 25, 28, 32]; // nominal diameters, mm
  const ES_KSC = 2.04e6;
  const provided = v => v !== '' && v !== null && v !== undefined && !(typeof v === 'string' && v.trim() === '') && Number.isFinite(+v); // blank / whitespace = not provided
  // shear reinforcement strength Vs (kg) with guards: no pitch / no area → 0 ; ACI 22.5.1.2 cap 2.1√f'c·bw·d
  const SPUN_INNER_MIN = 25;                                                // mm, spun pile: inner face → strand surface (recommended)
  const COVER_OPTIONS = [25, 35, 45, 50, 75];                              // mm, concrete face → tie surface (choices)
  const COVER_MIN = COVER_OPTIONS[0];
  // keep only the checks of the chosen design method (construction-stage checks — transfer, handling, driving — always stay)
  const pruneMethod = (rows, method) => {
    const drop = method === 'wsd' ? 'strength' : method === 'usd' ? 'service' : null;
    if (drop) for (let i = rows.length - 1; i >= 0; i--) if (rows[i].grp === drop) rows.splice(i, 1);
  };
  // Bending of the pile while lifted: beam of length L (cm) under uniform w (kg/cm) on point supports at the lift
  // positions (continuous beam, solved with beam elements). One lift point = pitching: the other support is the far end on the ground.
  // opt.equal: slings over pulleys/equaliser share the load equally (มยผ.1106 รูปที่ 2(ค): each reaction = wL/n) — moments from statics
  function liftMoments(L, w, ptsIn, opt) {
    let pts = [...new Set(ptsIn.map(x => Math.min(L, Math.max(0, +x))).filter(x => isFinite(x)))].sort((a, b) => a - b);
    if (pts.length === 1) pts = pts[0] <= L / 2 ? [pts[0], L] : [0, pts[0]];
    const NE = 240, xs = [...new Set([...Array(NE + 1)].map((_, i) => L * i / NE).concat(pts).map(x => +x.toFixed(6)))].sort((a, b) => a - b);
    const N = xs.length, ndof = 2 * N, K = Array.from({ length: ndof }, () => new Float64Array(ndof)), F = new Float64Array(ndof);
    for (let e = 0; e < N - 1; e++) {
      const h = xs[e + 1] - xs[e], k = [[12, 6 * h, -12, 6 * h], [6 * h, 4 * h * h, -6 * h, 2 * h * h], [-12, -6 * h, 12, -6 * h], [6 * h, 2 * h * h, -6 * h, 4 * h * h]];
      const dof = [2 * e, 2 * e + 1, 2 * e + 2, 2 * e + 3], fe = [-w * h / 2, -w * h * h / 12, -w * h / 2, w * h * h / 12];
      for (let i = 0; i < 4; i++) { F[dof[i]] += fe[i]; for (let j = 0; j < 4; j++) K[dof[i]][dof[j]] += k[i][j] / (h * h * h); }
    }
    const sup = pts.map(p => xs.findIndex(x => Math.abs(x - p) < 1e-5));
    const free = [...Array(ndof).keys()].filter(d => !sup.includes(d / 2));
    // banded Gaussian elimination on the free dofs (half-bandwidth ≤ 3)
    const n = free.length, A = free.map(r => free.map(c => K[r][c])), b = free.map(r => F[r]);
    for (let k = 0; k < n; k++) for (let i = k + 1; i < Math.min(n, k + 5); i++) { const f = A[i][k] / A[k][k]; if (!f) continue; for (let j = k; j < Math.min(n, k + 5); j++) A[i][j] -= f * A[k][j]; b[i] -= f * b[k]; }
    const u = new Float64Array(n); for (let i = n - 1; i >= 0; i--) { let t = b[i]; for (let j = i + 1; j < Math.min(n, i + 5); j++) t -= A[i][j] * u[j]; u[i] = t / A[i][i]; }
    const d = new Float64Array(ndof); free.forEach((g, i) => { d[g] = u[i]; });
    const reactions = opt && opt.equal && pts.length > 1 ? pts.map(() => w * L / pts.length) : sup.map(nd => { const r = 2 * nd; let t = -F[r]; for (let j = Math.max(0, r - 3); j <= Math.min(ndof - 1, r + 3); j++) t += K[r][j] * d[j]; return t; });
    const Mx = x => pts.reduce((s, p, i) => s + (x > p ? reactions[i] * (x - p) : 0), 0) - w * x * x / 2;   // sagging +
    const diag = xs.map(x => ({ x, M: Mx(x) }));
    let Mpos = 0, Mneg = 0, xPos = 0, xNeg = 0;
    for (const q of diag) { if (q.M > Mpos) { Mpos = q.M; xPos = q.x; } if (q.M < Mneg) { Mneg = q.M; xNeg = q.x; } }
    return { supports: pts, reactions, Mpos, Mneg, xPos, xNeg, Mmax: Math.max(Mpos, -Mneg), diag };
  }
  // lifting is checked for all three มยผ.1106 รูปที่ 2 layouts: 1 point at 0.293L (pitching, toe on the ground), 2 points at 0.207L, 3 points
  function liftCases(inp, w, Lc) {
    return [1, 2, 3].map(k => {
      const pts = LIFT[k].pos.map(f => f * Lc), a = liftMoments(Lc, w, pts, { equal: k === 3 });
      const label = k === 1 ? `ยก 1 จุด (ตั้งเสาเข็ม) ที่ x = ${fmtPts(pts)} ม. ปลายอีกด้านวางบนพื้น` : k === 3 ? `ยก 3 จุด ที่ x = ${fmtPts(pts)} ม. ใช้รอกกระจายแรง จุดละ wL/3` : `ยก ${k} จุด ที่ x = ${fmtPts(pts)} ม.`;
      return Object.assign({ id: 'lift' + k, k, label, pts, xMax: a.Mpos >= -a.Mneg ? a.xPos : a.xNeg }, a);
    });
  }
  const fmtPts = pts => pts.map(x => (x / 100).toFixed(2)).join(', ');
  const shearVs = (Asp, fy, d, pitch, fc, bw) => (pitch > 0 && Asp > 0) ? Math.min(2 * Asp * fy * d / pitch, 2.1 * Math.sqrt(fc) * bw * d) : 0;

  // มยผ.1106-64 Fig.2 — lifting point layouts (M = coef·w·L²)
  const LIFT = {
    1: { coef: 0.0429, pos: [0.293], label: 'ยก 1 จุด ที่ 0.293L' },
    2: { coef: 0.0214, pos: [0.207, 0.793], label: 'ยก 2 จุด ที่ 0.207L' },
    3: { coef: 0.0095, pos: [0.138, 0.5, 0.862], label: 'ยก 3 จุด ที่ 0.138L, 0.5L', ref: '0.0095·w·L² (คำนวณจากสถิตยศาสตร์ — รูปที่ 2 ของ มยผ.1106 ระบุ 0.0059 ซึ่งน้อยกว่าโมเมนต์ช่วงยื่น w(0.138L)²/2)' },
  };

  function defaults() {
    return {
      mode: 'ps', method: 'both', wsd: 'dpt', rcWsd: 'eit', seis: 'none', seisTie: 'max', detail: 'dpt',
      shape: 'sq', B: 300, chamfer: 0, tf: 80, tw: 80, D: 400, t: 80, axis: 'strong',
      fc: 600, fci: 420, gamma: 2.4,
      strandId: 's127', sdia: 12.7, sA: 98.7, fpuMPa: 1860, fpyDef: 'tis', n: 4, webN: 0,
      barDia: 16, barGrade: 'SD40', tieType: 'tie',
      jack: 0.70, lossT: 7, lossTot: 20,
      L: 12, impact: 1.5, xHead: 0.10, ram: '',
      spDia: 5, spGrade: 'wire', spFy: 4000, spCover: 50,
      driveC: '', driveT: '',
      cases: [
        { name: 'DL+LL', P: 40, M: 0, My: 0, V: 0, Pu: 58, Mu: 0, Muy: 0, Vu: 0, transient: false },
        { name: 'DL+LL+W', P: 35, M: 2.0, My: 1.0, V: 1.0, Pu: 45, Mu: 3.0, Muy: 1.5, Vu: 1.5, transient: true },
      ],
    };
  }

  /* ───────── polygon helpers (mm) ───────── */
  const polyArea = q => { let a = 0; for (let i = 0; i < q.length; i++) { const p = q[i], n = q[(i + 1) % q.length]; a += p[0] * n[1] - n[0] * p[1]; } return a / 2; };
  const polyPerim = q => q.reduce((s, p, i) => { const n = q[(i + 1) % q.length]; return s + Math.hypot(n[0] - p[0], n[1] - p[1]); }, 0);
  function polySecond(q, ax) { // ∫ y² dA (ax 'x': about the x-axis) or ∫ x² dA (ax 'y')
    let s = 0; const k = ax === 'x' ? 1 : 0;
    for (let i = 0; i < q.length; i++) { const p = q[i], n = q[(i + 1) % q.length], cr = p[0] * n[1] - n[0] * p[1]; s += cr * (p[k] * p[k] + p[k] * n[k] + n[k] * n[k]); }
    return Math.abs(s / 12);
  }
  function inPoly(q, x, y) {
    let c = false;
    for (let i = 0, j = q.length - 1; i < q.length; j = i++) { const a = q[i], b = q[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; }
    return c;
  }
  function polySlice(q, u, dir) { // total length of the polygon cut by the line y = u (dir 'y') or x = u (dir 'x')
    const k = dir === 'y' ? 1 : 0, o = 1 - k, xs = [];
    for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length];
      if ((a[k] <= u && u < b[k]) || (b[k] <= u && u < a[k])) xs.push(a[o] + (b[o] - a[o]) * (u - a[k]) / (b[k] - a[k])); }
    xs.sort((m, n) => m - n); let w = 0; for (let i = 0; i + 1 < xs.length; i += 2) w += xs[i + 1] - xs[i];
    return w;
  }
  function polyOffset(q, d) { // inward parallel offset by d (each vertex = intersection of the two offset edges)
    const n = q.length, sg = polyArea(q) > 0 ? 1 : -1;
    const L = q.map((p, i) => { const r = q[(i + 1) % n], dx = r[0] - p[0], dy = r[1] - p[1], l = Math.hypot(dx, dy) || 1; return [p[0] - sg * dy / l * d, p[1] + sg * dx / l * d, dx, dy]; });
    return q.map((_, i) => { const a = L[(i - 1 + n) % n], b = L[i], den = a[2] * b[3] - a[3] * b[2];
      if (Math.abs(den) < 1e-9) return [b[0], b[1]];
      const t = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / den; return [a[0] + a[2] * t, a[1] + a[3] * t]; });
  }

  /* ───────── I-section (มอก. 396 / manufacturer drawings): tapered flanges ─────────
   * tf = flange thickness at the tip, tf2 = thickness at the root (where the sloped inner face meets the web; ≥ tf),
   * tw = web, iChamfer = c × c on the 4 outer corners. Strong-axis frame, mm. */
  const I_SIZES = { // Chachoengsao Concrete drawings to มอก. 396-2549; area checked against the มอก. table (386, 489, 660, 880, 1240 cm²)
    'I-22': { B: 220, tf: 65, tf2: 85, tw: 80, iChamfer: 10 },
    'I-26': { B: 260, tf: 65, tf2: 85, tw: 90, iChamfer: 15 },
    'I-30': { B: 300, tf: 75, tf2: 105, tw: 100, iChamfer: 20 },
    'I-35': { B: 350, tf: 90, tf2: 110, tw: 130, iChamfer: 20 },
    'I-40': { B: 400, tf: 110, tf2: 140, tw: 160, iChamfer: 15 },
  };
  const SQ_SIZES = { // มอก. 396-2549 solid square (STEC / GEL tables: area = B²)
    'S-15': { B: 150 }, 'S-18': { B: 180 }, 'S-22': { B: 220 }, 'S-26': { B: 260 }, 'S-30': { B: 300 },
    'S-35': { B: 350 }, 'S-40': { B: 400 }, 'S-45': { B: 450 }, 'S-52.5': { B: 525 },
  };
  const SPUN_SIZES = { // wall thickness back-calculated from the GEL catalogue areas (766, 1159, 1571, 2564 cm²)
    'D400': { D: 400, t: 75 }, 'D500': { D: 500, t: 90 }, 'D600': { D: 600, t: 100 }, 'D800': { D: 800, t: 120 },
  };
  function iDims(s) {
    const b = s.B / 2, t1 = Math.min(Math.max(+s.tf || 0, 0), b), t2 = Math.min(Math.max(+s.tf2 || 0, t1), b), tw = Math.min(Math.max(+s.tw || 0, 0), s.B);
    const c = Math.min(Math.max(+s.iChamfer || 0, 0), 0.9 * t1, 0.9 * (b - tw / 2));
    return { b, t1, t2, tw, c };
  }
  function iPoly(s, off) { // outline (off = 0, with chamfers) or the outline offset inward by off mm (tie lines; chamfers ignored)
    const { b, t1, t2, tw, c } = iDims(s), w = tw / 2;
    const q = [[-b, b], [b, b], [b, b - t1], [w, b - t2], [w, -(b - t2)], [b, -(b - t1)], [b, -b], [-b, -b], [-b, -(b - t1)], [-w, -(b - t2)], [-w, b - t2], [-b, b - t1]];
    if (off > 0) return polyOffset(q, off);
    if (!(c > 0)) return q;
    const out = [];
    q.forEach((p, i) => {
      if (![0, 1, 6, 7].includes(i)) { out.push(p); return; }
      for (const r of [q[(i + q.length - 1) % q.length], q[(i + 1) % q.length]]) { const l = Math.hypot(r[0] - p[0], r[1] - p[1]); out.push([p[0] + (r[0] - p[0]) * c / l, p[1] + (r[1] - p[1]) * c / l]); }
    });
    return out;
  }

  /* ───────── geometry ───────── width b(u) across the bending direction u (cm), u from -h/2..h/2 */
  function geometry(s, axis) {
    const shape = s.shape;
    let h, bf, W, perim, outline; // outline: for drawing (mm), in strong-axis frame
    if (shape === 'sq') {
      const B = s.B / 10, c = Math.min(Math.max(+s.chamfer || 0, 0) / 10, B / 2 * 0.9);
      h = B; W = B;
      bf = u => { const a = Math.abs(u); if (a > B / 2) return 0; const k = a - (B / 2 - c); return k > 0 ? B - 2 * k : B; };
      perim = 4 * (B - 2 * c) + 4 * c * Math.SQRT2;
    } else if (shape === 'I') {
      const q = iPoly(s, 0), B = s.B / 10;
      h = B; W = B;
      bf = u => polySlice(q, u * 10, axis === 'weak' ? 'x' : 'y') / 10;
      perim = polyPerim(q) / 10;
    } else { // spun hollow round
      const D = s.D / 10, R = D / 2; let r = R - s.t / 10; if (r < 0) r = 0;
      h = D; W = D;
      bf = u => { const a = Math.abs(u); if (a > R) return 0; let b = 2 * Math.sqrt(R * R - a * a); if (a < r) b -= 2 * Math.sqrt(r * r - a * a); return b; };
      perim = Math.PI * D;
    }
    // numeric integration
    const N = 4000, du = h / N; let A = 0, I = 0;
    for (let i = 0; i < N; i++) { const u = -h / 2 + (i + 0.5) * du, b = bf(u); A += b * du; I += b * u * u * du; }
    if (shape === 'I') { // exact (polygon)
      const q = iPoly(s, 0); A = Math.abs(polyArea(q)) / 100; I = polySecond(q, axis === 'weak' ? 'y' : 'x') / 1e4;
    }
    if (shape === 'spun') { // exact
      const D = s.D / 10, d = Math.max(D - 2 * s.t / 10, 0);
      A = Math.PI * (D * D - d * d) / 4; I = Math.PI * (D ** 4 - d ** 4) / 64;
    }
    const S = I / (h / 2);
    return { shape, axis, h, W, A, I, S, r: Math.sqrt(I / A), perim, b: bf, strands: [] };
  }

  /* strand layout — coordinates (x, y) in mm, strong-axis frame (y = vertical / web direction) */
  function layoutStrands(inp, warnings) {
    const n = Math.max(0, Math.round(inp.n)), e = +inp.edge, pts = [];
    // corner strands are always present and the layout is symmetric about both axes:
    // an odd count, or fewer than 4, is rounded up (Aps everywhere uses the laid-out count)
    const evenUp = (k, what) => {
      const m = Math.max(4, k + (k % 2));
   if (k > 0 && m !== k) warnings.push(`${what} ${k} เส้น จัดให้มีที่มุมและสมมาตรไม่ได้ จึงคำนวณด้วย ${m} เส้น`);
      return k > 0 ? m : 0;
    };
    if (inp.shape === 'sq') {
      const a = inp.B / 2 - e, N = evenUp(n, 'จำนวนลวด');
      if (N) {
        const m = N - 4, q = Math.floor(m / 4), extra = m % 4 ? 1 : 0; // m % 4 is 0 or 2
        const side = (x0, y0, x1, y1, k) => { for (let j = 1; j <= k; j++) pts.push({ x: x0 + (x1 - x0) * j / (k + 1), y: y0 + (y1 - y0) * j / (k + 1) }); };
        pts.push({ x: -a, y: a }, { x: a, y: a }, { x: a, y: -a }, { x: -a, y: -a });
        side(-a, a, a, a, q + extra); side(-a, -a, a, -a, q + extra);   // top / bottom faces
        side(a, -a, a, a, q); side(-a, -a, -a, a, q);                    // right / left faces
    if (extra) warnings.push(`ลวด ${N} เส้น: มุมละ 1 เส้น เพิ่มด้านบน/ล่างด้านละ ${q + 1} เส้น${q ? ` ด้านซ้าย/ขวาด้านละ ${q} เส้น` : ''} หน้าตัดยังสมมาตรสองแกน แต่รับ M<sub>x</sub> ได้มากกว่า M<sub>y</sub>`);
      }
    } else if (inp.shape === 'I') {
      const webN = Math.min(Math.max(0, Math.round(inp.webN || 0)), n);
      const nf = evenUp(n - webN, 'จำนวนลวดในปีก');
      const half = nf / 2, yv = inp.B / 2 - e, xa = inp.B / 2 - e;
      const row = (k, y) => { for (let j = 0; j < k; j++) pts.push({ x: -xa + 2 * xa * j / (k - 1), y }); };
      if (nf) { row(half, yv); row(half, -yv); }
      for (let j = 0; j < webN; j++) pts.push({ x: 0, y: webN === 1 ? 0 : -yv + 2 * yv * (j + 1) / (webN + 1) });
    } else {
      const rr = inp.D / 2 - e, N = evenUp(n, 'จำนวนลวด');
      for (let i = 0; i < N; i++) { const th = Math.PI / 2 + 2 * Math.PI * i / N; pts.push({ x: rr * Math.cos(th), y: rr * Math.sin(th) }); }
    }
    return pts;
  }

  /* ───────── material helpers ───────── */
  const beta1 = fc => Math.min(0.85, Math.max(0.65, 0.85 - 0.05 * (fc - 280) / 70));
  const Ec = fc => 15100 * Math.sqrt(fc);
  function fpsOf(eps, st) { // PCI power formula (low-relaxation), ksc
    if (eps <= 0) return Math.max(EPS_KSC * eps, -st.fpy);
    const Q = 0.031, K = 1.04, R = 7.36, Ee = EPS_KSC * eps;
    return Math.min(Ee * (Q + (1 - Q) / Math.pow(1 + Math.pow(Ee / (K * st.fpy), R), 1 / R)), st.fpu);
  }
  const allowAxial = (fc, fpc) => 0.33 * fc - 0.27 * fpc;             // มยผ.1106 Eq.(1) / PCI
  function ftService(std, fc, transient) {                              // allowable net flexural tension, ksc
    if (std === 'pci') return (transient ? 1.591 : 1.061) * Math.sqrt(fc); // 6√f'c / 4√f'c psi
    const fm = fc / MPA, tbl = transient ? [3.0, 3.4, 3.7] : [2.2, 2.5, 2.8]; // มยผ.1102 Table 5 (pretensioned)
    const x = Math.min(60, Math.max(40, fm)), i = x < 50 ? 0 : 1, f = (x - (40 + 10 * i)) / 10;
    return (tbl[i] + (tbl[i + 1] - tbl[i]) * f) * MPA;
  }

  /* ───────── P–M interaction (ACI 318-19, strain compatibility) ─────────
   * mat: { bars: [{x, y, u}] (x, y mm; u cm), force(d, c, a) → tensile force of one bar (kg),
   *        Po, pnFactor (0.80 ties / 0.85 spiral or prestressed), phiC (0.65 / 0.75), ety, Pnt } */
  function psMat(g, st, ps, fc, fpeOverride, aciSpiral) {
    const fpe = fpeOverride !== undefined ? fpeOverride : ps.fpe, Aps = st.A * g.strands.length;
    const epe = fpe / EPS_KSC, edec = (fpe * Aps / g.A) / Ec(fc);
    return {
      kind: 'ps', bars: g.strands, fc,
      force: (d, c) => st.A * fpsOf(epe + edec + ECU * (d - c) / c, st),
      Po: 0.85 * fc * (g.A - Aps) - (fpe - ECU * EPS_KSC) * Aps, pnFactor: aciSpiral ? 0.85 : 0.80, phiC: aciSpiral ? 0.75 : 0.65, ety: 0.002, Pnt: -Aps * st.fpy,
    };
  }
  function rcMat(g, bar, fc, spiral) {
    const As = bar.A * g.strands.length;
    return {
      kind: 'rc', bars: g.strands, fc,
      force: (d, c, a) => {
        const fs = Math.max(-bar.fy, Math.min(bar.fy, ES_KSC * ECU * (d - c) / c));
        return bar.A * (fs < 0 && d < a ? fs + 0.85 * fc : fs);  // bar inside the stress block displaces concrete
      },
      Po: 0.85 * fc * (g.A - As) + bar.fy * As, pnFactor: spiral ? 0.85 : 0.80, phiC: spiral ? 0.75 : 0.65, ety: bar.fy / ES_KSC, Pnt: -As * bar.fy,
    };
  }
  const phiOf = (mat, et) => Math.min(0.90, Math.max(mat.phiC, mat.phiC + (0.90 - mat.phiC) * (et - mat.ety) / 0.003));
  function interaction(g, mat) {
    const fc = mat.fc, b1 = beta1(fc), h = g.h;
    const us = mat.bars.map(p => p.u);
    const dt = h / 2 - Math.min(...us.concat([h / 2]));
    const Po = mat.Po, PnMax = mat.pnFactor * Po, phiPnMax = mat.phiC * PnMax;
    const N = 300, du = h / N;
    function at(c) {
      const a = Math.min(b1 * c, h);
      let Cc = 0, Mc = 0;
      for (let i = 0; i < N; i++) { const u = h / 2 - (i + 0.5) * du; if (h / 2 - u > a) break; const F = 0.85 * fc * g.b(u) * du; Cc += F; Mc += F * u; }
      let Pn = Cc, Mn = Mc;
      for (const u of us) { const d = h / 2 - u, T = mat.force(d, c, a); Pn -= T; Mn -= T * u; }
      const et = ECU * (dt - c) / c;
      return { c, Pn, Mn, phi: phiOf(mat, et), et };
    }
    const pts = [];
    for (let k = 0; k <= 160; k++) { const c = h * Math.pow(10, 1.7 - 3.2 * k / 160); pts.push(at(c)); } // c from 50h to ~0.03h
    const Pnt = mat.Pnt;
    pts.push({ c: 0, Pn: Pnt, Mn: 0, phi: 0.9, et: 1 });
    for (const p of pts) { p.phiPn = Math.min(p.phi * p.Pn, phiPnMax); p.phiMn = p.phi * Math.max(p.Mn, 0); p.Pn = Math.min(p.Pn, PnMax); }
    pts.sort((a, b) => b.phiPn - a.phiPn);
    function phiMnAt(Pu) {
      if (Pu > phiPnMax + 1e-9) return 0;
      if (Pu < 0.9 * Pnt) return 0;
      let best = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const p = pts[i], q = pts[i + 1];
        const lo = Math.min(p.phiPn, q.phiPn), hi = Math.max(p.phiPn, q.phiPn);
        if (Pu >= lo && Pu <= hi) {
          const f = hi === lo ? 0 : (Pu - p.phiPn) / (q.phiPn - p.phiPn);
          best = Math.max(best, p.phiMn + f * (q.phiMn - p.phiMn));
        }
      }
      return best;
    }
    return { Po, PnMax, phiPnMax, Pnt, phiPnt: 0.9 * Pnt, pts, phiMnAt, beta1: b1, phiC: mat.phiC, pnFactor: mat.pnFactor, at, dt, h, ety: mat.ety };
  }

  /* ───────── 3D interaction surface P–Mx–My (fibre method) ─────────
   * x, y in cm (strong-axis frame: Mx bends about the x-axis = strong axis, compression at +y). */
  function inSection(inp, x, y) { // mm
    if (inp.shape === 'sq') {
      const b = inp.B / 2, c = Math.min(+inp.chamfer || 0, b * 0.9);
      return Math.abs(x) <= b && Math.abs(y) <= b && Math.abs(x) + Math.abs(y) <= 2 * b - c;
    }
    if (inp.shape === 'I') {
      return inPoly(iPoly(inp, 0), x, y);
    }
    const r = Math.hypot(x, y), R = inp.D / 2;
    return r <= R && r >= R - inp.t;
  }
  function fibres(inp, n, Aexact) {
    const ext = inp.shape === 'spun' ? inp.D : inp.B, d = ext / n, f = [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = -ext / 2 + (i + 0.5) * d, y = -ext / 2 + (j + 0.5) * d;
      if (inSection(inp, x, y)) f.push({ x: x / 10, y: y / 10, A: d * d / 100 });
    }
    if (Aexact > 0 && f.length) { const tot = f.reduce((s, q) => s + q.A, 0); for (const q of f) q.A *= Aexact / tot; } // total fibre area = exact concrete area
    return f;
  }
  // support function of the exact section outline (cm): max projection onto unit vector (cx, cy); section is symmetric
  function support(inp, cx, cy) {
    if (inp.shape === 'spun') return inp.D / 20;
    const b = inp.B / 20;
    if (inp.shape === 'I') return iPoly(inp, 0).reduce((m, p) => Math.max(m, p[0] * cx + p[1] * cy), 0) / 10;
    const c = Math.min(+inp.chamfer || 0, inp.B / 2 * 0.9) / 10, ax = Math.abs(cx), ay = Math.abs(cy);
    return Math.max(b * ax + (b - c) * ay, (b - c) * ax + b * ay);
  }
  function interaction3D(inp, g, mat, pm, nTheta) {
    nTheta = nTheta || 32;
    const fc = mat.fc, fib = fibres(inp, 44, g.A), b1 = beta1(fc);
    // exact 2D uniaxial curves about each axis (used when one moment component is zero)
    const gW = geometry(inp, 'weak'), matW = Object.assign({}, mat, { bars: mat.bars.map(p => Object.assign({}, p, { u: p.x / 10 })) });
    const pmWeak = interaction(gW, matW);
    const S = mat.bars.map(p => ({ x: p.x / 10, y: p.y / 10 }));
    const merid = [];
    for (let k = 0; k < nTheta; k++) {
      const th = 2 * Math.PI * k / nTheta, cx = Math.cos(th), cy = Math.sin(th);
      const proj = p => p.x * cx + p.y * cy;
      const pmax = support(inp, cx, cy), h = 2 * pmax;                       // exact extents (not fibre centres)
      const nf = fib.length, pv = new Float64Array(nf);
      for (let i = 0; i < nf; i++) pv[i] = proj(fib[i]);
      const dt = Math.max(...S.map(s => pmax - proj(s)), 0);
      const pts = [], nom = [];
      for (let q = 0; q <= 56; q++) {
        const c = h * Math.pow(10, 1.7 - 3.2 * q / 56), a = Math.min(b1 * c, h);
        let P = 0, Mx = 0, My = 0;
        const lim = pmax - a;
        for (let i = 0; i < nf; i++) if (pv[i] >= lim) { const f = fib[i], F = 0.85 * fc * f.A; P += F; Mx += F * f.y; My += F * f.x; }
        for (const s of S) { const d = pmax - proj(s), T = mat.force(d, c, a); P -= T; Mx -= T * s.y; My -= T * s.x; }
        const phi = phiOf(mat, ECU * (dt - c) / c);
        pts.push({ P: Math.min(phi * P, pm.phiPnMax), Mx: phi * Mx, My: phi * My, phi });
        nom.push({ P: Math.min(P, pm.PnMax), Mx, My });                       // nominal (Pn, Mn) — no φ
      }
      pts.unshift({ P: pm.phiPnMax, Mx: 0, My: 0, phi: mat.phiC });
      pts.push({ P: pm.phiPnt, Mx: 0, My: 0, phi: 0.9 });
      nom.unshift({ P: pm.PnMax, Mx: 0, My: 0 }); nom.push({ P: pm.Pnt, Mx: 0, My: 0 });
      merid.push({ th, pts, nom });
    }
    // contour of φMn at a given Pu → polar list of (Mx, My)
    function contour(Pu) {
      const out = [];
      for (const m of merid) {
        const p = m.pts; let best = null;
        for (let i = 0; i < p.length - 1; i++) {
          const a = p[i], b = p[i + 1], lo = Math.min(a.P, b.P), hi = Math.max(a.P, b.P);
          if (Pu >= lo && Pu <= hi && hi > lo) {
            const f = (Pu - a.P) / (b.P - a.P), Mx = a.Mx + f * (b.Mx - a.Mx), My = a.My + f * (b.My - a.My);
            if (!best || Math.hypot(Mx, My) > Math.hypot(best.Mx, best.My)) best = { Mx, My };
          }
        }
        if (best) out.push(best);
      }
      return out;
    }
    // biaxial capacity in the direction of (Mux, Muy) at Pu: ray–contour intersection
    function capacity(Pu, Mux, Muy) {
      if (Pu > pm.phiPnMax + 1e-9 || Pu < pm.phiPnt - 1e-9) return { Mcap: 0, ratio: Infinity };
      const Mu = Math.hypot(Mux, Muy);
      if (Mu > 0 && (Math.abs(Muy) < 1e-9 || Math.abs(Mux) < 1e-9)) {         // uniaxial: exact 2D interaction about that axis
        const Mcap = (Math.abs(Muy) < 1e-9 ? pm : pmWeak).phiMnAt(Pu);
        return { Mcap, ratio: Mcap > 0 ? Mu / Mcap : Infinity };
      }
      const cs = contour(Pu);
      if (cs.length < 3) return { Mcap: 0, ratio: Mu > 0 ? Infinity : 0 };
      if (Mu === 0) return { Mcap: Math.max(...cs.map(c => Math.hypot(c.Mx, c.My))), ratio: 0 };
      const ux = Mux / Mu, uy = Muy / Mu; let best = 0;
      for (let i = 0; i < cs.length; i++) {
        const a = cs[i], b = cs[(i + 1) % cs.length];
        // solve t·u = a + s(b − a)
        const ex = b.Mx - a.Mx, ey = b.My - a.My, den = ux * ey - uy * ex;
        if (Math.abs(den) < 1e-12) continue;
        const t = (a.Mx * ey - a.My * ex) / den, s = (a.Mx * uy - a.My * ux) / den;
        if (t > 0 && s >= -1e-9 && s <= 1 + 1e-9) best = Math.max(best, t);
      }
      return { Mcap: best, ratio: best > 0 ? Mu / best : Infinity };
    }
    return { merid, contour, capacity, fibreArea: fib.reduce((s, q) => s + q.A, 0) };
  }

  // I-section tie/spiral: one closed tie following the (tapered) I outline offset inward — the manufacturers' layout.
  // Centre-line offset δ = cover + d/2 → length; Ach = area inside the tie's outer face (offset = cover). cov, dsp in cm.
  function iTie(inp, cov, dsp, warnings) {
    const tie = iPoly(inp, (cov + dsp / 2) * 10), Lt = Math.max(polyPerim(tie) / 10, 1);
    const Ach = Math.max(Math.abs(polyArea(iPoly(inp, cov * 10))) / 100, 1e-6);
    const { t1, tw } = iDims(inp), need = 2 * (cov + dsp) * 10;
  if (warnings && (t1 <= need + 1e-9 || tw <= need + 1e-9)) warnings.push(`หน้าตัดตัวไอ: ปีกที่ปลาย ${t1} / เอว ${tw} มม. บางเกินกว่าจะวางเหล็กปลอกตามแนวหน้าตัดได้ (ต้อง > 2 × (ระยะหุ้ม ${inp.spCover} + ปลอก ${inp.spDia}) = ${+need.toFixed(1)} มม.) ให้เพิ่มความหนาปีก/เอว หรือลดระยะหุ้ม`);
    return { Lt, Ach, pts: tie };
  }

  /* cover choices that physically fit the section (all shapes, PC and RC):
   *  square — both layers of ties + bars/strands fit across B;  I — the tie fits inside the flange tip and the web;
   *  spun — the strands stay ≥ SPUN_INNER_MIN from the inner face (strands on the mid-wall circle or pushed in by the cover) */
  function coverFits(inp, c) {
    const rc = inp.mode === 'rc', dsp = +inp.spDia || 0, db = +(rc ? inp.barDia : inp.sdia) || 0, e = c + dsp + db / 2;
    if (inp.shape === 'I') { const { t1, tw } = iDims(inp); return t1 > 2 * (c + dsp) && tw > 2 * (c + dsp) && 2 * e < +inp.B; }
    if (inp.shape === 'spun' && !rc) { const t = +inp.t; return t - Math.max(e, t / 2) - db / 2 >= SPUN_INNER_MIN; }
    return 2 * e + db < +inp.B;
  }
  function coverOptions(inp) { const ok = COVER_OPTIONS.filter(c => coverFits(inp, c)); return ok.length ? ok : [COVER_OPTIONS[0]]; }

  // spun: the spiral wraps the strand circle (strand radius + d_b/2 + d_sp/2), mm
  const spunSpiralR = inp => inp.D / 2 - inp.edge + inp.sdia / 2 + inp.spDia / 2;

  /* ───────── user spacing per standard zone ─────────
   * every rule carries a key (one per zone of each standard); inp['spU_' + key] (mm, blank = auto) replaces the auto pitch.
   * A user pitch wider than the standard's pitch is reported (NG row + warning) but still used. */
  const ZONE_LABEL = {
    dpt1: 'ช่วงปลาย 1.5W', dpt2: 'ช่วงถัดไป 3W', dpt3: 'ช่วงกลาง',
    pci1: 'ช่วงปลาย (รอบถี่)', pci2: 'ช่วงถัดไป', pci3: 'ช่วงกลาง',
    fig1: 'ช่วงปลาย 3W', fig2: 'ช่วงถัดไป 3W', fig3: 'ช่วงกลาง',
    aci: 'ตลอดความยาว', seis: 'ช่วงหัวเสาเข็ม (แผ่นดินไหว)',
  };
  function userPitch(rules, inp, warnings, rhoAt) {
    const out = [];
    for (const r of rules) {
      if (!r.key || out.some(z => z.key === r.key)) continue;
      const u = +inp['spU_' + r.key] / 10;
      out.push({ key: r.key, label: ZONE_LABEL[r.key] || r.key, src: r.src, len: r.to - r.from, req: r.pitch, user: u > 0 ? u : null, ok: !(u > r.pitch + 1e-9) });
    }
    for (const r of rules) {
      const z = out.find(q => q.key === r.key);
      if (z && z.user) { r.rho = rhoAt(r, z.user); r.pitchReq = r.pitch; r.pitch = z.user; }
    }
  out.filter(z => !z.ok).forEach(z => warnings.push(`ระยะเรียงเหล็กปลอกที่กรอก ${z.label} @ ${+(z.user * 10).toFixed(1)} มม. ห่างกว่าที่ ${z.src} กำหนด (≤ ${+(z.req * 10).toFixed(1)} มม.)`));
    return out;
  }
  function zoneRows(zones, add) {
    (zones.zoneInputs || []).filter(z => z.user).forEach(z => add({ id: 'tie-' + z.key, grp: 'detailing', ref: z.src, item: `ระยะเรียงเหล็กปลอก ${z.label} (กรอกเอง)`, f: `s ≤ s ตาม ${z.src}`, val: z.user * 10, lim: z.req * 10, unit: 'มม.', pass: z.ok, dir: '≤' }));
  }

  /* ───────── spiral zones ───────── returns segments from head (x=0) to tip (x=L), cm */
  function spiralZones(inp, g, st, maxPu, warnings) {
    const L = inp.L * 100, W = g.W, cov = inp.spCover / 10, dsp = inp.spDia / 10;
    const Asp = Math.PI * dsp * dsp / 4;
    let Lturn;
    let Ach;                                                                         // area inside the spiral (ACI 25.7.3)
    if (inp.shape === 'sq') { Lturn = 4 * (inp.B / 10 - 2 * cov - dsp); Ach = (inp.B / 10 - 2 * cov) ** 2; }
    else if (inp.shape === 'I') ({ Lt: Lturn, Ach } = iTie(inp, cov, dsp, warnings));
    else { const rsp = spunSpiralR(inp) / 10, Ri = Math.max(inp.D / 2 - inp.t, 0) / 10; Lturn = 2 * Math.PI * rsp; Ach = Math.PI * ((rsp + dsp / 2) ** 2 - Ri * Ri); }
    const Ag = g.A;
    const sFor = rho => Asp * Lturn / (rho * Ag);
    const floor5 = s => Math.max(0.5, Math.floor(s * 2 + 1e-9) / 2); // round down to 5 mm
    const rules = []; // {from,to,pitch,src,rho}
    const ends = (len1, len2, p1, p2, pMid, src, r1, r2, r3, k) => {
      const half = L / 2;
      const a = Math.min(len1, half), b = Math.min(len1 + len2, half);
      rules.push({ from: 0, to: a, pitch: p1, src, rho: r1, key: k + 1 }, { from: L - a, to: L, pitch: p1, src, rho: r1, key: k + 1 });
      if (b > a) rules.push({ from: a, to: b, pitch: p2, src, rho: r2, key: k + 2 }, { from: L - b, to: L - a, pitch: p2, src, rho: r2, key: k + 2 });
      rules.push({ from: 0, to: L, pitch: pMid, src, rho: r3, key: k + 3 });
    };
    const sMax = Math.min(W - 5, 30);
    if (inp.detail === 'pci') {
      const big = W > 61;
      const [n1, s1, n2, s2, s3, Amin] = big ? [4, 3.8, 16, 5.1, 10.2, 0.258] : [5, 2.5, 16, 7.6, 15.2, 0.226];
   if (Asp < Amin - 1e-6) warnings.push(`ลวดปลอก Ø${inp.spDia} มม. (${(Asp * 100).toFixed(1)} มม.²) เล็กกว่าขั้นต่ำ PCI ${big ? 'W4.0' : 'W3.5'} (${(Amin * 100).toFixed(1)} มม.²)`);
      ends(n1 * s1, n2 * s2, s1, s2, s3, 'PCI RP-156-25', Asp * Lturn / (Ag * s1), Asp * Lturn / (Ag * s2), Asp * Lturn / (Ag * s3), 'pci');
    } else {
      let clamped = false;
      const p = r => { const raw = Math.min(sFor(r), sMax); if (raw < 0.5 - 1e-9) clamped = true; return floor5(raw); };
      ends(1.5 * W, 3 * W, p(0.005), p(0.002), p(0.0008), 'มยผ.1106 รูปที่ 4', 0.005, 0.002, 0.0008, 'dpt');
   if (clamped) warnings.push('ระยะเรียงปลอกเกลียวที่ต้องการน้อยกว่า 5 มม. จึงใช้ขั้นต่ำ 5 มม. ซึ่งปริมาณเหล็กปลอกอาจไม่ถึงที่กำหนด ควรเพิ่มขนาดลวดปลอก');
    }
    let seisLen = 0, seisPitch = null, seisRho = null;
    if (inp.seis === 'aciC' || inp.seis === 'aciD') {
      seisLen = Math.min(L, inp.seis === 'aciC' ? 600 : 1100);
      const fc = inp.fc, fy = inp.spFy, Pu = Math.max(maxPu, 0);
      const br = 2.8 + 1.25 * Pu / (0.53 * fc * Ag);
      if (inp.shape === 'spun') {
        const Dc = inp.D / 10 - 2 * cov;
        seisRho = 0.06 * (fc / fy) * br;
        seisPitch = 4 * Asp / (Dc * seisRho);
    warnings.push('PCI ไม่แนะนำเสาเข็มกลวงในงานที่ต้องการความเหนียวต้านแผ่นดินไหว ควรเติมคอนกรีตในรูกลวงหรือออกแบบแบบ performance-based');
      } else {
        const hc = (inp.shape === 'sq' ? inp.B : inp.B) / 10 - 2 * cov;
        seisPitch = 2 * Asp / (0.04 * hc * (fc / fy) * br);  // Ash = 2 legs per direction
        seisRho = 2 * Asp / (seisPitch * hc);
      }
      seisPitch = floor5(seisPitch);
   if (seisPitch <= 1) warnings.push(`ระยะเหล็กปลอกโอบรัดที่ต้องการ ${(seisPitch * 10).toFixed(0)} มม. (≤ 10 มม.) ทำจริงยาก ควรเพิ่มขนาดลวดปลอก`);
   else if (seisPitch < 2.5) warnings.push(`ระยะเหล็กปลอกโอบรัดที่ต้องการ ${(seisPitch * 10).toFixed(0)} มม. ถี่มาก ควรเพิ่มขนาดลวดปลอก`);
      rules.push({ from: 0, to: seisLen, pitch: seisPitch, src: 'ACI 18.13 / IBC 1810', rho: seisRho, seis: true, key: 'seis' });
    }
    const zoneInputs = userPitch(rules, inp, warnings, (r, s) => (r.seis ? r.rho * r.pitch / s : Asp * Lturn / (Ag * s)));
    const segments = mergeRules(rules, L, inp.seisTie, warnings, inp.noSliver === false);
    // ACI 318-19 22.4.2.1 / Table 21.2.2: φ = 0.75 and Pn,max = 0.85Po only for spirals conforming to 25.7.3 (ρs ≥ 0.45(Ag/Ach − 1)f′c/fyt, s ≤ 75 mm) over the whole length
    const pMax = segments.reduce((m, q) => Math.max(m, q.pitch), 0);
    const rhoS = Asp * Lturn / (Ach * pMax), rhoReq = 0.45 * Math.max(Ag / Ach - 1, 0) * inp.fc / inp.spFy;
    const aciSpiral = pMax <= 7.5 + 1e-9 && rhoS >= rhoReq - 1e-12;
    const sAci = Math.min(7.5, rhoReq > 0 ? Asp * Lturn / (Ach * rhoReq) : 7.5);       // pitch over the whole length that would meet 25.7.3
    return { segments, Asp, Lturn, Ach, seisLen, seisPitch, seisRho, sMax, fyt: inp.spFy, aciSpiral, rhoS, rhoReq, sAci, zoneInputs };
  }
  // seisTie (overlap of the seismic head zone with the tie standard): 'max' = denser of the two (meets both),
  // 'seis' = ACI 18.13 confinement only in that zone, 'base' = tie standard only (seismic confinement ignored)
  function mergeRules(rules, L, seisTie, warnings, noSliverOff) {
    seisTie = seisTie || 'max';
    const hasSeis = rules.some(r => r.seis);
  if (hasSeis && seisTie === 'base' && warnings) warnings.push('ช่วงหัวเสาเข็มใช้เหล็กปลอกตามมาตรฐานเหล็กปลอกเท่านั้น จึงไม่เป็นไปตามข้อกำหนดเหล็กปลอกโอบรัดของ ACI 318-19 ข้อ 18.13 / IBC 1810 ในเขตแผ่นดินไหว');
    let looser = false;
    const bp = [...new Set(rules.filter(r => !(r.seis && seisTie === 'base')).flatMap(r => [r.from, r.to]).concat([0, L]))].filter(x => x >= 0 && x <= L).sort((a, b) => a - b);
    const segs = [];
    for (let i = 0; i < bp.length - 1; i++) {
      const a = bp[i], b = bp[i + 1]; if (b - a < 1e-6) continue;
      const m = (a + b) / 2;
      let cand = rules.filter(r => m >= r.from && m <= r.to);
      if (hasSeis && seisTie === 'base') cand = cand.filter(r => !r.seis);
      if (hasSeis && seisTie === 'seis' && cand.some(r => r.seis)) {
        const minBase = Math.min(...cand.filter(r => !r.seis).map(r => r.pitch));
        cand = cand.filter(r => r.seis);
        if (cand[0].pitch > minBase + 1e-9) looser = true;
      }
      let best = null;
      for (const r of cand) if (!best || r.pitch < best.pitch) best = r;
      const last = segs[segs.length - 1];
      if (last && last.pitch === best.pitch && last.src === best.src) last.to = b;
      else segs.push({ from: a, to: b, pitch: best.pitch, src: best.src, rho: best.rho });
    }
    // absorb sliver zones (< 300 mm, left where zone boundaries of different rules nearly meet) into the denser neighbour
    if (!noSliverOff) for (let changed = true; changed;) {
      changed = false;
      for (let i = 0; i < segs.length; i++) {
        const q = segs[i]; if (q.to - q.from >= 30 - 1e-9 || segs.length < 2) continue;
        const nb = [segs[i - 1], segs[i + 1]].filter(Boolean).filter(n => n.pitch <= q.pitch + 1e-9).sort((a, b) => a.pitch - b.pitch)[0];
        if (!nb) continue;                                                          // sliver denser than both neighbours: keep
        nb.from = Math.min(nb.from, q.from); nb.to = Math.max(nb.to, q.to); segs.splice(i, 1); changed = true;
        for (let j = 1; j < segs.length; j++) if (segs[j].pitch === segs[j - 1].pitch && segs[j].src === segs[j - 1].src) { segs[j - 1].to = segs[j].to; segs.splice(j, 1); j--; }
        break;
      }
    }
    for (const s of segs) s.turns = Math.ceil((s.to - s.from) / s.pitch);
  if (looser && warnings) warnings.push('ช่วงหัวเสาเข็มใช้เหล็กปลอกตาม ACI 18.13 อย่างเดียว ซึ่งห่างกว่าที่มาตรฐานเหล็กปลอก (มยผ./PCI) กำหนดในบางช่วง จึงไม่เป็นไปตามมาตรฐานเหล็กปลอกในช่วงนั้น');
    return segs;
  }

  /* ───────── RC pile: ties / spiral (ACI 318-19) ───────── cm */
  function rcZones(inp, g, bar, maxPu, warnings) {
    const L = inp.L * 100, W = g.W, cov = inp.spCover / 10, dsp = inp.spDia / 10, db = bar.dia / 10, fc = inp.fc, fyt = inp.spFy;
    const Asp = Math.PI * dsp * dsp / 4, spiral = inp.tieType === 'spiral';
    const core = (inp.shape === 'spun' ? inp.D : inp.B) / 10 - 2 * cov;          // to outside of ties/spiral
    const iT = inp.shape === 'I' ? iTie(inp, cov, dsp, warnings) : null;
    const Ach = iT ? iT.Ach : inp.shape === 'sq' && !spiral ? core * core : Math.PI * core * core / 4;
    const Lturn = iT ? iT.Lt : spiral ? Math.PI * (core - dsp) : 4 * (core - dsp);
    const floor5 = s => Math.max(0.5, Math.floor(s * 2 + 1e-9) / 2);
    const rules = [];
    let sMax, src;
    if (spiral) {
      const rho = 0.45 * (g.A / Ach - 1) * fc / fyt;
      sMax = Math.min(7.5, 4 * Asp / ((core - dsp) * rho)); src = 'ACI 318-19 ข้อ 25.7.3';
   if (sMax - dsp < 2.5) warnings.push(`ระยะเรียงปลอกเกลียวที่ต้องการ ${(sMax * 10).toFixed(0)} มม. ระยะช่องว่างน้อยกว่า 25 มม. (ACI 25.7.3.1) ให้เพิ่มขนาดเหล็กปลอก`);
      rules.push({ from: 0, to: L, pitch: floor5(sMax), src, rho, key: 'aci' });
    } else {
      sMax = Math.min(16 * db, 48 * dsp, W); src = 'ACI 318-19 ข้อ 25.7.2.1';
      const st25 = Math.max(2.5, Math.floor(sMax / 2.5 + 1e-9) * 2.5);   // ties: round down to 25 mm
      rules.push({ from: 0, to: L, pitch: st25, src, rho: 2 * Asp / (st25 * core), key: 'aci' });
    }
    // มยผ.1106 ข้อ 4.2.2.3 / รูปที่ 3: tie steel volume ≥ 0.6% (3W at each end), 0.3% (next 3W), 0.15% (middle); middle s ≤ W − 50 mm ≤ 300 mm
    {
      const LtV = Lturn;                                                                  // tie / spiral length per set (centre-line)
      const sMid = Math.min(W - 5, 30);
      let clamped = false;
      const p = rho => { const raw = Math.min(Asp * LtV / (rho * g.A), sMid); if (raw < 0.5 - 1e-9) clamped = true; return floor5(raw); };
      const half = L / 2, a = Math.min(3 * W, half), b = Math.min(6 * W, half), src3 = 'มยผ.1106 รูปที่ 3';
      const rr = s => Asp * LtV / (g.A * s);
      const p1 = p(0.006), p2 = p(0.003), p3 = p(0.0015);
      rules.push({ from: 0, to: a, pitch: p1, src: src3, rho: rr(p1), key: 'fig1' }, { from: L - a, to: L, pitch: p1, src: src3, rho: rr(p1), key: 'fig1' });
      if (b > a) rules.push({ from: a, to: b, pitch: p2, src: src3, rho: rr(p2), key: 'fig2' }, { from: L - b, to: L - a, pitch: p2, src: src3, rho: rr(p2), key: 'fig2' });
      rules.push({ from: 0, to: L, pitch: p3, src: src3, rho: rr(p3), key: 'fig3' });
   if (clamped) warnings.push('ระยะเรียงเหล็กปลอกที่ต้องการตาม มยผ.1106 รูปที่ 3 น้อยกว่า 5 มม. จึงใช้ขั้นต่ำ 5 มม. ซึ่งปริมาณเหล็กปลอกอาจไม่ถึงที่กำหนด ควรเพิ่มขนาดเหล็กปลอก');
   else if (p1 < 3) warnings.push(`ระยะเรียงเหล็กปลอกช่วงปลายตาม มยผ.1106 รูปที่ 3 = ${(p1 * 10).toFixed(0)} มม. ค่อนข้างถี่ พิจารณาเพิ่มขนาดเหล็กปลอก`);
    }
    let seisLen = 0, seisPitch = null, seisRho = null, so = null;
    if (inp.seis === 'aciC' || inp.seis === 'aciD') {
      seisLen = Math.min(L, inp.seis === 'aciC' ? 600 : 1100);
      // ACI 18.7.5.3(c): so = 100 + (350 − hx)/3 mm, 100…150; hx = corner-bar spacing (no crossties)
      const xs = g.strands.map(q => q.x / 10), hx = xs.length ? Math.max(...xs) - Math.min(...xs) : W;
      so = spiral ? 15 : Math.min(15, Math.max(10, 10 + (35 - hx) / 3));
      const sLim = Math.min(W / 4, 6 * db, so);
      if (spiral) {
        seisRho = Math.max(0.45 * (g.A / Ach - 1), 0.12) * fc / fyt;
        seisPitch = Math.min(sLim, 4 * Asp / ((core - dsp) * seisRho));
      } else {
        const k = Math.max(0.3 * (g.A / Ach - 1), 0.09) * fc / fyt;  // Ash/(s·bc)
        seisPitch = Math.min(sLim, 2 * Asp / (k * core));
        seisRho = 2 * Asp / (seisPitch * core);
      }
      seisPitch = floor5(seisPitch);
   if (seisPitch <= 1) warnings.push(`ระยะเหล็กปลอกโอบรัดที่ต้องการ ${(seisPitch * 10).toFixed(0)} มม. (≤ 10 มม.) ทำจริงยาก ควรเพิ่มขนาดเหล็กปลอก`);
   else if (seisPitch < 5) warnings.push(`ระยะเหล็กปลอกโอบรัดที่ต้องการ ${(seisPitch * 10).toFixed(0)} มม. ถี่มาก ควรเพิ่มขนาดเหล็กปลอก`);
      rules.push({ from: 0, to: seisLen, pitch: seisPitch, src: 'ACI 318-19 ข้อ 18.7.5 / 18.13.5', rho: seisRho, seis: true, key: 'seis' });
    }
    const zoneInputs = userPitch(rules, inp, warnings, (r, s) => r.rho * r.pitch / s);
    return { zoneInputs, segments: mergeRules(rules, L, inp.seisTie, warnings, inp.noSliver === false), Asp, Lturn, Ach, fig3Lt: Lturn, so, seisLen, seisPitch, seisRho, sMax, fyt, spiral };
  }

  function parseCases(inp, n0) {
    const cases = (inp.cases || []).map((c, i) => ({
      name: c.name || `LC${i + 1}`, P: n0(c.P) * 1000, Mx: n0(c.M) * 1e5, My: n0(c.My) * 1e5, V: Math.abs(n0(c.V)) * 1000,
      Pu: n0(c.Pu) * 1000, Mux: n0(c.Mu) * 1e5, Muy: n0(c.Muy) * 1e5, Vu: Math.abs(n0(c.Vu)) * 1000, transient: !!c.transient,
    }));
    for (const c of cases) { c.M = Math.hypot(c.Mx, c.My); c.Mu = Math.hypot(c.Mux, c.Muy); }
    return cases;
  }

  /* ───────── ordinary reinforced concrete pile ───────── */
  function runRC(inp, g, gOther, bar, cases, warnings, geomRow) {
    const fc = inp.fc, nb = g.strands.length, As = bar.A * nb, rho = As / g.A, spiral = inp.tieType === 'spiral';
    const rows = [], add = r => rows.push(Object.assign({ case: null, val: null, lim: null }, r)), ok = (v, lim) => v <= lim + 1e-9;
    const Smin = Math.min(g.S, gOther.S);
    if (geomRow) add(geomRow);
  if (rho < 0.01 - 1e-9) warnings.push(`ปริมาณเหล็กยืน ρ = ${(rho * 100).toFixed(2)}% น้อยกว่า 1% (ACI 318-19 ข้อ 10.6.1.1 สำหรับเสา)`);
  if (rho > 0.08) warnings.push(`ปริมาณเหล็กยืน ρ = ${(rho * 100).toFixed(2)}% มากกว่า 8% (ACI 318-19 ข้อ 10.6.1.1)`);

    // ── service (WSD): วสท. / ACI 318-63 working-stress column formula
    const fs = Math.min(0.4 * bar.fy, 2100), kf = spiral ? 1 : 0.85, Pall = kf * (0.25 * fc * g.A + fs * As), Fa = Pall / g.A, Fb = 0.45 * fc;
    const fbOf = c => Math.abs(c.Mx) / g.S + Math.abs(c.My) / gOther.S;
    const refW = 'วสท. วิธีหน่วยแรงใช้งาน (ACI 318-63)';
    if (inp.rcWsd === 'eit') for (const c of cases) {
      if (c.P >= 0) {
        add({ id: 'rc-axial', grp: 'service', case: c.name, ref: refW, item: `น้ำหนักบรรทุกตามแนวแกนที่ยอมให้ (${spiral ? 'เสาปลอกเกลียว' : 'เสาปลอกเดี่ยว'})`, f: `P ≤ ${spiral ? '' : '0.85'}(0.25f′<sub>c</sub>A<sub>g</sub> + f<sub>s</sub>A<sub>st</sub>), f<sub>s</sub> = ${fs.toFixed(0)}`, val: c.P / 1000, lim: Pall / 1000, unit: 't', pass: ok(c.P, Pall) });
        const ir = (c.P / g.A) / Fa + fbOf(c) / Fb;
        add({ id: 'rc-inter', grp: 'service', case: c.name, ref: refW, item: 'แรงอัดร่วมแรงดัด', f: 'f<sub>a</sub>/F<sub>a</sub> + f<sub>bx</sub>/F<sub>b</sub> + f<sub>by</sub>/F<sub>b</sub> ≤ 1 (F<sub>b</sub> = 0.45f′<sub>c</sub>)', val: ir, lim: 1, unit: '', pass: ok(ir, 1) });
      } else {
        add({ id: 'rc-uplift', grp: 'service', case: c.name, ref: refW, item: 'แรงถอน (เหล็กยืนรับทั้งหมด)', f: '|P| ≤ f<sub>s</sub>·A<sub>st</sub>', val: -c.P / 1000, lim: fs * As / 1000, unit: 't', pass: ok(-c.P, fs * As) });
      }
    }

    // ── strength
    const mat = rcMat(g, bar, fc, spiral), pm = interaction(g, mat), pm3 = interaction3D(inp, g, mat, pm);
    const maxPu = cases.reduce((m, c) => Math.max(m, c.Pu), 0);
    const fPn = spiral ? '0.75·0.85·P<sub>o</sub>' : '0.65·0.80·P<sub>o</sub>';
    for (const c of cases) {
      if (c.Pu >= 0) add({ id: 'usd-axial', grp: 'strength', case: c.name, ref: 'ACI 318-19 ข้อ 22.4.2', item: 'กำลังรับแรงอัด φP<sub>n,max</sub>', f: `P<sub>u</sub> ≤ ${fPn}`, val: c.Pu / 1000, lim: pm.phiPnMax / 1000, unit: 't', pass: ok(c.Pu, pm.phiPnMax) });
      else add({ id: 'usd-tension', grp: 'strength', case: c.name, ref: 'ACI 318-19 ข้อ 22.4.3', item: 'กำลังรับแรงดึง φP<sub>nt</sub>', f: '|P<sub>u</sub>| ≤ 0.9·A<sub>st</sub>·f<sub>y</sub>', val: -c.Pu / 1000, lim: -pm.phiPnt / 1000, unit: 't', pass: ok(-c.Pu, -pm.phiPnt) });
      const cap = pm3.capacity(c.Pu, c.Mux, c.Muy); c.cap = cap;
      const bi = Math.abs(c.Muy) > 0;
      add({ id: 'usd-moment', grp: 'strength', case: c.name, ref: 'ACI 318-19 ข้อ 22.2–22.3', item: bi ? 'กำลังรับโมเมนต์สองแกน φM<sub>n</sub> ที่ P<sub>u</sub> (ทิศเดียวกับ M<sub>u</sub>)' : 'กำลังรับโมเมนต์ φM<sub>nx</sub> ที่ P<sub>u</sub>', f: bi ? '√(M<sub>ux</sub>² + M<sub>uy</sub>²) ≤ φM<sub>n</sub>(P<sub>u</sub>, θ)' : 'M<sub>ux</sub> ≤ φM<sub>nx</sub>(P<sub>u</sub>)', val: c.Mu / 1e5, lim: cap.Mcap / 1e5, unit: 't·m', pass: ok(c.Mu, cap.Mcap) });
    }
    if (inp.seis !== 'none') {
      const lim = 0.2 * fc * g.A;
      add({ id: 'seis-axial', grp: 'strength', ref: 'ACI 318-19 ข้อ 18.13.5', item: 'แรงอัดประลัยสูงสุด (เขตแผ่นดินไหว)', f: 'P<sub>u</sub> ≤ 0.2·f′<sub>c</sub>·A<sub>g</sub>', val: maxPu / 1000, lim: lim / 1000, unit: 't', pass: ok(maxPu, lim) });
    }

    // ── handling: มยผ.1106 ข้อ 4.2.2.2 — working-stress, cracked transformed section, about both axes (worst governs)
    //    rebar tension ≤ 1,200 ksc (round bar) / 1,500 ksc (deformed, fy < 4,000) / 1,700 ksc (deformed, fy ≥ 4,000); concrete ≤ 0.375 f′c
    const wSelf = g.A * inp.gamma / 1000, w = wSelf * inp.impact, Lc = inp.L * 100;
    const fcL = +inp.fci > 0 ? Math.min(+inp.fci, fc) : fc;                            // concrete strength at lifting
    const fsLift = bar.grade === 'SR24' ? 1200 : bar.fy < 4000 ? 1500 : 1700, fcLift = 0.375 * fcL;
    const Ec = 15100 * Math.sqrt(fcL), nMod = ES_KSC / Ec;
    const fibC = fibres(inp, 60, g.A);
    const crack = M => {               // returns worst {fs, fc} per unit applied moment M (kg·cm) over the two axes
      let worst = { fs: 0, fc: 0 };
      for (const ax of ['x', 'y']) {
        const yc = q => ax === 'x' ? q.y : q.x;                                     // depth coordinate (cm), compression at +top
        const top = Math.max(...fibC.map(q => yc(q))) + 0;
        const bars = g.strands.map(q => ({ y: (ax === 'x' ? q.y : q.x) / 10, A: bar.A }));
        const first = yN => fibC.reduce((s, q) => s + (yc(q) > yN ? q.A * (yc(q) - yN) : 0), 0)
          + bars.reduce((s, q) => s + (q.y > yN ? (nMod - 1) : nMod) * q.A * (q.y - yN), 0);
        let lo = Math.min(...bars.map(q => q.y), -top) - 1, hi = top;                // f(lo) > 0, f(hi) < 0
        for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (first(m) > 0) lo = m; else hi = m; }
        const yN = (lo + hi) / 2;
        const Icr = fibC.reduce((s, q) => s + (yc(q) > yN ? q.A * (yc(q) - yN) ** 2 : 0), 0)
          + bars.reduce((s, q) => s + (q.y > yN ? (nMod - 1) : nMod) * q.A * (q.y - yN) ** 2, 0);
        const yTop = support(inp, ax === 'x' ? 0 : 1, ax === 'x' ? 1 : 0), yBar = Math.min(...bars.map(q => q.y));
        const fsv = nMod * M * (yN - yBar) / Icr, fcv = M * (yTop - yN) / Icr;
        if (fsv > worst.fs) worst.fs = fsv; if (fcv > worst.fc) worst.fc = fcv;
      }
      return worst;
    };
    const unit = g.strands.length ? crack(1e5) : { fs: Infinity, fc: Infinity };      // stresses per 1 t·m (linear in M)
    const Mall = Math.min(fsLift / unit.fs, fcLift / unit.fc) * 1e5;                    // kg·cm
    const handling = liftCases(inp, w, Lc).map(c => {
      const fsv = unit.fs * c.Mmax / 1e5, fcv = unit.fc * c.Mmax / 1e5;
      add({ id: 'handling-' + c.id, grp: 'handling', ref: 'มยผ.1106 ข้อ 4.2.2.2', item: `${c.label} — M<sub>max</sub> ที่ x = ${(c.xMax / 100).toFixed(2)} ม.`, f: `M ≤ M<sub>allow</sub> (f<sub>s</sub> ≤ ${fsLift.toLocaleString('en-US')}, f<sub>c</sub> ≤ 0.375f′<sub>c,ยก</sub> = ${fcLift.toFixed(1)} ksc หน้าตัดแตกร้าว, f′<sub>c,ยก</sub> = ${fcL.toFixed(0)}) · ที่ M: f<sub>s</sub> = ${fsv.toFixed(0)}, f<sub>c</sub> = ${fcv.toFixed(1)} ksc`, val: c.Mmax / 1e5, lim: Mall / 1e5, unit: 't·m', pass: ok(c.Mmax, Mall), M: c.Mmax });
      return Object.assign(c, { M: c.Mmax, Mall, fs: fsv, fc: fcv, fsLim: fsLift, fcLim: fcLift, n: nMod });
    });

    // ── driving (AASHTO LRFD 10.7.8 for RC piles)
    const dLimC = 0.85 * fc, dLimT = 0.7 * bar.fy * rho;
    const has = provided;
    add({ id: 'drive-c', grp: 'driving', ref: 'AASHTO LRFD ข้อ 10.7.8', item: 'หน่วยแรงอัดขณะตอก', f: '0.85f′<sub>c</sub>', val: has(inp.driveC) ? +inp.driveC : null, lim: dLimC, unit: 'ksc', pass: has(inp.driveC) ? ok(+inp.driveC, dLimC) : null });
    add({ id: 'drive-t', grp: 'driving', ref: 'AASHTO LRFD ข้อ 10.7.8', item: 'หน่วยแรงดึงขณะตอก', f: '0.70·f<sub>y</sub>·A<sub>st</sub>/A<sub>g</sub>', val: has(inp.driveT) ? +inp.driveT : null, lim: dLimT, unit: 'ksc', pass: has(inp.driveT) ? ok(+inp.driveT, dLimT) : null });
    const pileW = wSelf * Lc / 1000, ramMin = Math.max(0.7 * pileW, 3), hasRam = has(inp.ram) && +inp.ram > 0;
    add({ id: 'ram', grp: 'driving', ref: 'มยผ.1106 ข้อ 5.3.5', item: 'น้ำหนักตุ้มตอก ≥ 0.70·น้ำหนักเสาเข็ม และ ≥ 3 ตัน', f: `max(0.70×${pileW.toFixed(2)}, 3)`, val: hasRam ? +inp.ram : null, lim: ramMin, unit: 't', pass: hasRam ? +inp.ram >= ramMin - 1e-9 : null, dir: '≥' });

    // ── ties + shear
    const zones = rcZones(inp, g, bar, maxPu, warnings);
    zoneRows(zones, add);
    const sGen = zones.segments.reduce((m, s) => Math.max(m, s.pitch), 0);
    const bw = inp.shape === 'sq' ? g.W : inp.tw / 10, d = g.h / 2 + (g.h / 2 - inp.edge / 10);
    const Vs = shearVs(zones.Asp, zones.fyt, d, sGen, fc, bw);
    const shear = [];
    for (const c of cases) {
      if (!(c.Vu > 0)) continue;
      const Vc = Math.max(0, 0.53 * Math.sqrt(fc) * (1 + c.Pu / ((c.Pu >= 0 ? 140 : 35) * g.A)) * bw * d), phiVn = 0.75 * (Vc + Vs);
      shear.push({ name: c.name, Vc, Vs, phiVn });
      add({ id: 'usd-shear', grp: 'strength', case: c.name, ref: 'ACI 318-19 ข้อ 22.5', item: 'กำลังรับแรงเฉือน φV<sub>n</sub>', f: 'V<sub>u</sub> ≤ 0.75(V<sub>c</sub> + V<sub>s</sub>)', val: c.Vu / 1000, lim: phiVn / 1000, unit: 't', pass: ok(c.Vu, phiVn) });
    }
    pruneMethod(rows, inp.method);
    const govern = rows.filter(r => r.pass === false && !r.advisory);
    const calc = { fs, kf, Pall, fsLift, fcLift, fcL, Ec, nMod, unitFs: unit.fs, unitFc: unit.fc, Mall, w, wSelf, dLimC, dLimT, ramMin, sGen, bw, d, Vs, As, rho };
    const summary = { Nallow: inp.rcWsd === 'eit' ? Pall : null, phiPnMax: pm.phiPnMax, phiMn0: pm.phiMnAt(0), allPass: govern.length === 0, fails: govern.length, pileW, wSelf, lt: 0, xh: inp.xHead * 100, As, rho };
    const ps = { Aps: 0, fpj: 0, fpi: 0, fpe: 0, Pj: 0, Pi: 0, Pe: 0, fci: 0, fpc: 0 };
    return { calc, mode: 'rc', bar, inp, geom: g, geomOther: gOther, strand: null, ps, rows, cases, pm, pm3, pmHead: null, phiMnAt: pm.phiMnAt, handling, zones, shear, summary, warnings, Fa, Fb, Smin, fsAllow: fs };
  }

  /* ───────── main ───────── */
  function run(inpRaw) {
    const inp = Object.assign(defaults(), inpRaw || {});
    const warnings = [];
    const n0 = v => (Number.isFinite(+v) ? +v : 0);
    ['B', 'chamfer', 'tf', 'tf2', 'iChamfer', 'tw', 'D', 't', 'fc', 'fci', 'gamma', 'sdia', 'sA', 'fpuMPa', 'n', 'edge', 'webN', 'jack', 'lossT', 'lossTot', 'L', 'impact', 'xHead', 'barDia', 'spDia', 'spFy', 'spCover']
      .forEach(k => { inp[k] = n0(inp[k]); });
    const rc = inp.mode === 'rc';
    inp.method = ['wsd', 'usd'].includes(inp.method) ? inp.method : 'both';
    inp.seisTie = ['seis', 'base'].includes(inp.seisTie) ? inp.seisTie : 'max';   // ties where the seismic zone overlaps the tie standard    // design method: service (WSD), strength (USD) or both
    if (rc && inp.method === 'usd') inp.rcWsd = 'none';
    if (GRADES[inp.spGrade]) inp.spFy = GRADES[inp.spGrade].fy;              // ties / spiral grade
    // fpy: 'tis' = 0.2% proof stress from the มอก. table for this size and grade; else a ratio of fpu
    let fpyTis = null;
    if (inp.fpyDef === 'tis' || inp.fpyDef === undefined) {
      const pr = STRANDS.find(x => x.id === inp.strandId), gr = pr && pr.grades.find(q => Math.abs(q.fpu - inp.fpuMPa) < 0.5);
      if (gr) fpyTis = gr.fpy;
   else if (!rc) warnings.push('ลวดที่กำหนดเองหรือเกรดไม่อยู่ในตาราง มอก. จึงใช้ f<sub>py</sub> = 0.85f<sub>pu</sub>');
      inp.fpyRatio = fpyTis ? fpyTis / inp.fpuMPa : 0.85;
    } else inp.fpyRatio = +inp.fpyDef > 0.5 && +inp.fpyDef < 1 ? +inp.fpyDef : 0.85;
    if (!(inp.spCover >= COVER_MIN)) {                                       // cover to the tie surface ≥ the smallest choice
   warnings.push(`ระยะหุ้มคอนกรีตถึงผิวเหล็กปลอก ${inp.spCover} มม. น้อยกว่าขั้นต่ำ ${COVER_MIN} มม. จึงใช้ ${COVER_MIN} มม.`);
      inp.spCover = COVER_MIN;
    }
    let bar = null;
    if (rc) {
   if (inp.shape === 'spun') { warnings.push('เสาเข็มคอนกรีตเสริมเหล็กธรรมดารองรับเฉพาะหน้าตัดสี่เหลี่ยมตันและตัวไอ จึงคำนวณเป็นสี่เหลี่ยมตัน'); inp.shape = 'sq'; }
      const gr = GRADES[inp.barGrade] || GRADES.SD40;
      bar = { dia: inp.barDia, A: Math.PI * inp.barDia * inp.barDia / 400, fy: gr.fy, fu: gr.fu, grade: inp.barGrade };
      inp.edge = inp.spCover + inp.spDia + inp.barDia / 2;                    // cover to ties + tie + half bar
    }
  if (inp.shape === 'spun' && inp.t >= inp.D / 2) { warnings.push('ความหนาผนัง t ≥ D/2 จึงคำนวณเป็นหน้าตัดตัน'); inp.t = inp.D / 2; }
    if (inp.shape === 'I') {
      if (inp.tf2 < inp.tf) inp.tf2 = inp.tf;                                 // root never thinner than the tip (0 / blank → untapered)
   if (inp.tf2 * 2 >= inp.B || inp.tw >= inp.B) warnings.push('ขนาดปีก/เอวของหน้าตัดตัวไอไม่สมเหตุสมผล');
    }
    if (!rc) {                                                                // strands sit inside the spiral
      inp.edge = inp.spCover + inp.spDia + inp.sdia / 2;                      // strands sit just inside the spiral: cover + spiral + d_b/2
   if (inp.shape === 'spun' && inp.edge > inp.t - inp.sdia / 2) warnings.push(`ลวดอยู่นอกผนังเสาเข็มกลวง (ผิวถึงศูนย์กลางลวด ${inp.edge.toFixed(1)} มม. > t − d<sub>b</sub>/2) ให้เพิ่มความหนาผนังหรือลดระยะหุ้ม`);
      else if (inp.shape === 'spun') {                                        // strands on the mid-wall circle unless the cover pushes them further in
        inp.edge = Math.max(inp.edge, inp.t / 2);
        const inner = inp.t - inp.edge - inp.sdia / 2;
    if (inner < SPUN_INNER_MIN) warnings.push(`เสาเข็มกลวง: ระยะจากผิวในถึงผิวลวด ${inner.toFixed(1)} มม. < ${SPUN_INNER_MIN} มม. ผนังบางเกินไปสำหรับระยะหุ้มด้านนอก ${inp.spCover} มม. เพิ่มความหนาผนัง t`);
      }
    }
    const thin = inp.shape === 'I' ? Math.min(inp.tf, inp.tw) : inp.shape === 'spun' ? inp.t : inp.B;
    const thinMin = Math.max(50, 2 * inp.spCover + (rc ? inp.barDia : inp.sdia));
  if (thin < thinMin) warnings.push(`ส่วนที่บางที่สุด ${thin} มม. < ${thinMin} มม. (มยผ.1106 ข้อ 4.2.1.7)`);

    const axis = 'strong'; // Mx about the strong (x) axis, My about the weak (y) axis
    const g = geometry(inp, axis);
    const pts = layoutStrands(inp, warnings);
    g.strands = pts.map(p => ({ x: p.x, y: p.y, u: (axis === 'weak' ? p.x : p.y) / 10 }));
    { const dl = inp.spCover + inp.spDia / 2;                                // tie / spiral centre-line, mm (drawings)
      g.tie = inp.shape === 'I' ? { type: 'poly', pts: iPoly(inp, dl) } : inp.shape === 'spun' ? { type: 'circle', r: spunSpiralR(inp) } : { type: 'rect', a: inp.B / 2 - dl }; }
    const gOther = inp.shape === 'I' ? geometry(inp, 'weak') : g; // weak-axis properties (for My)
    const cases = parseCases(inp, n0);
    // ── sanity of inputs / layout (warnings only; a failing row is added when strands fall outside the section)
  if (!(inp.L > 0)) warnings.push('ความยาวเสาเข็ม L ≤ 0 ไม่ถูกต้อง และกำลังเฉือนของเหล็กปลอกคิดเป็นศูนย์');
  if (!(inp.spDia > 0)) warnings.push('เส้นผ่านศูนย์กลางลวดปลอก ≤ 0 ไม่ถูกต้อง และกำลังเฉือนของเหล็กปลอกคิดเป็นศูนย์');
    const halfDepth = (inp.shape === 'spun' ? inp.D : inp.B) / 2;
  let geomIssue = null;
  if (pts.length === 0) warnings.push('ไม่มีลวด/เหล็กยืน (จำนวน = 0)');
    else if (inp.edge >= halfDepth - 1e-9) {
   geomIssue = `ระยะผิวถึงศูนย์กลางลวด/เหล็กยืน ${inp.edge.toFixed(1)} มม. ≥ ครึ่งความลึกหน้าตัด ${halfDepth} มม. ตำแหน่งลวด/เหล็กยืนอยู่นอกหน้าตัด`;
    } else if (inp.shape === 'spun' && inp.edge > inp.t - (rc ? inp.barDia : inp.sdia) / 2 + 1e-9) {
   geomIssue = `ตำแหน่งลวดอยู่นอกผนังเสาเข็มกลวง (ผิวถึงศูนย์กลางลวด ${inp.edge.toFixed(1)} มม. > t − d<sub>b</sub>/2) จึงอยู่นอกหน้าตัด`;
    }
  if (geomIssue) warnings.push(geomIssue);
    if (pts.length >= 2) {                                                   // clear spacing between adjacent strands / bars
      let dmin = Infinity;
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) dmin = Math.min(dmin, Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y));
      const db = rc ? bar.dia : inp.sdia, clear = dmin - db, need = rc ? Math.max(1.5 * db, 40) : 3 * db;
   if (clear < need - 1e-9) warnings.push(`ช่องว่างระหว่างลวด/เหล็กยืนตามแนวผิว ${clear.toFixed(1)} มม. น้อยกว่าที่แนะนำ ${need.toFixed(1)} มม. (${rc ? 'max(1.5d<sub>b</sub>, 40 มม.) ACI 318-19 ข้อ 25.2.3' : '3d<sub>b</sub> ACI 318-19 ข้อ 25.8'}) ให้ลดจำนวนหรือเพิ่มขนาดหน้าตัด`);
    }
    const geomRow = { id: 'geom-strand', grp: 'transfer', ref: 'ตรวจสอบตำแหน่งลวด/เหล็กยืน', item: 'ตำแหน่งลวด/เหล็กยืนอยู่ในหน้าตัด', f: 'ระยะผิว &lt; ครึ่งความลึกหน้าตัด (และอยู่ในผนังสำหรับหน้าตัดกลวง)', val: inp.edge, lim: halfDepth, unit: 'มม.', pass: false };
    if (rc) return runRC(inp, g, gOther, bar, cases, warnings, geomIssue ? geomRow : null);

    const st = { A: inp.sA / 100, dia: inp.sdia, fpu: inp.fpuMPa * MPA }; st.fpy = inp.fpyRatio * st.fpu;
    const Aps = st.A * pts.length;
    const fpj = inp.jack * st.fpu, fpi = fpj * (1 - inp.lossT / 100), fpe = fpj * (1 - inp.lossTot / 100);
    const ps = { Aps, fpj, fpi, fpe, Pj: Aps * fpj, Pi: Aps * fpi, Pe: Aps * fpe, fci: Aps * fpi / g.A, fpc: Aps * fpe / g.A };
    const fc = inp.fc, fci = inp.fci || 0.7 * fc, std = inp.wsd;
    const Smin = Math.min(g.S, gOther.S);
    const rows = [];
    const add = (r) => { rows.push(Object.assign({ case: null, val: null, lim: null }, r)); };
    const ok = (v, lim) => v <= lim + 1e-9;

    if (geomIssue) add(geomRow);
    // ── prestress / transfer
    const jackLim = std === 'pci' ? 0.80 * st.fpu : Math.min(0.80 * st.fpu, 0.90 * st.fpy);
    const tranLim = std === 'pci' ? 0.74 * st.fpu : Math.min(0.70 * st.fpu, 0.80 * st.fpy);
    add({ id: 'jack', grp: 'transfer', ref: std === 'pci' ? 'PCI Table 2.2' : 'มยผ.1102 ข้อ 6.3.1', item: 'หน่วยแรงดึงลวดขณะดึง f<sub>pj</sub>', f: `f<sub>pj</sub> = ${inp.jack.toFixed(2)}·f<sub>pu</sub>`, val: fpj, lim: jackLim, unit: 'ksc', pass: ok(fpj, jackLim) });
    add({ id: 'transfer-strand', grp: 'transfer', ref: std === 'pci' ? 'PCI Table 2.2' : 'มยผ.1102 ข้อ 6.3.2', item: 'หน่วยแรงดึงลวดหลังถ่ายแรง f<sub>pi</sub>', f: `f<sub>pj</sub>(1 − ${inp.lossT}%)`, val: fpi, lim: tranLim, unit: 'ksc', pass: ok(fpi, tranLim) });
    add({ id: 'transfer-conc', grp: 'transfer', ref: std === 'pci' ? 'ACI 318-19 ข้อ 24.5.3' : 'มยผ.1102 ข้อ 6.1.1', item: 'หน่วยแรงอัดคอนกรีตขณะถ่ายแรง', f: 'A<sub>ps</sub>·f<sub>pi</sub> / A<sub>g</sub> ≤ 0.60 f′<sub>ci</sub>', val: ps.fci, lim: 0.6 * fci, unit: 'ksc', pass: ok(ps.fci, 0.6 * fci) });
    const fpcRange = inp.L > 12 ? [4.8, 8.3] : [2.7, 4.8];
    add({ id: 'fpc', grp: 'transfer', ref: 'PCI Table 2.2(f)', item: `แรงอัดประสิทธิผล f<sub>pc</sub> (แนะนำ ${fpcRange[0]}–${fpcRange[1]} MPa สำหรับ L ${inp.L > 12 ? '>' : '≤'} 12 ม.)`, f: 'A<sub>ps</sub>·f<sub>pe</sub> / A<sub>g</sub>', val: ps.fpc, lim: fpcRange[0] * MPA, unit: 'ksc', pass: ps.fpc >= fpcRange[0] * MPA - 1e-9, dir: '≥', advisory: true });

    // ── service (WSD) per case
    const Fa = allowAxial(fc, ps.fpc), Fb = (std === 'pci' ? 0.45 : 0.40) * fc, Fcmax = 0.40 * fc;
    const refA = std === 'pci' ? 'PCI Table 2.2(a)' : 'มยผ.1106 ข้อ 4.2.3.3';
    const refT = std === 'pci' ? 'PCI Table 2.2(d)' : 'มยผ.1102 ตารางที่ 5';
    const lt = 50 * inp.sdia / 10, xh = inp.xHead * 100, fpeHead = fpe * Math.min(1, xh / lt), fpcHead = ps.fpc * Math.min(1, xh / lt);
    const fbOf = c => inp.shape === 'spun' ? c.M / g.S : Math.abs(c.Mx) / g.S + Math.abs(c.My) / gOther.S;
    for (const c of cases) {
      const fa = c.P / g.A, fb = fbOf(c), Ft = ftService(std, fc, c.transient);
      if (c.P >= 0) {
        add({ id: 'svc-axial', grp: 'service', case: c.name, ref: refA, item: 'หน่วยแรงอัดตามแนวแกน f<sub>a</sub>', f: 'P / A<sub>g</sub> ≤ 0.33f′<sub>c</sub> − 0.27f<sub>pc</sub>', val: fa, lim: Fa, unit: 'ksc', pass: ok(fa, Fa) });
        const ir = fa / Fa + fb / Fb;
        add({ id: 'svc-inter', grp: 'service', case: c.name, ref: 'PCI Table 2.2(e)', item: 'แรงอัดร่วมแรงดัด', f: `f<sub>a</sub>/F<sub>a</sub> + f<sub>b</sub>/F<sub>b</sub> ≤ 1 (F<sub>b</sub> = ${std === 'pci' ? '0.45' : '0.40'}f′<sub>c</sub>)`, val: ir, lim: 1, unit: '', pass: ok(ir, 1) });
        if (std === 'dpt') {
          const fmax = ps.fpc + fa + fb;
          add({ id: 'svc-comp', grp: 'service', case: c.name, ref: 'มยผ.1102 ข้อ 6.1.2', item: 'หน่วยแรงอัดสูงสุดที่ผิว', f: 'f<sub>pc</sub> + f<sub>a</sub> + f<sub>b</sub> ≤ 0.40f′<sub>c</sub>', val: fmax, lim: Fcmax, unit: 'ksc', pass: ok(fmax, Fcmax) });
        }
      }
      const ft = fb - ps.fpc - fa;
      add({ id: c.P < 0 ? 'svc-tension-uplift' : 'svc-tension', grp: 'service', case: c.name, ref: refT, item: `หน่วยแรงดึงสุทธิที่ผิว${c.transient ? ' (แรงชั่วคราว)' : ''}`, f: 'f<sub>b</sub> − f<sub>pc</sub> − f<sub>a</sub>', val: ft, lim: Ft, unit: 'ksc', pass: ok(ft, Ft) });
      if (xh < lt && (c.M > 0 || c.P < 0)) {
        const fth = fb - fpcHead - fa;
        add({ id: 'head-tension', grp: 'service', case: c.name, ref: 'ACI 318-19 ข้อ 25.4.8 (ℓ<sub>t</sub> = 50d<sub>b</sub>)', item: `หัวเสาเข็ม x = ${inp.xHead.toFixed(2)} ม. (f<sub>pc</sub> ลดเหลือ ${(100 * xh / lt).toFixed(0)}%)`, f: 'f<sub>b</sub> − f<sub>pc,x</sub> − f<sub>a</sub>', val: fth, lim: Ft, unit: 'ksc', pass: ok(fth, Ft) });
      }
    }

    // ── handling
    const wSelf = g.A * inp.gamma / 1000; // kg/cm  (γ t/m³ → kg/cm³ = γ/1000)
    const w = wSelf * inp.impact, Lc = inp.L * 100;
    const fcLiftPS = +inp.fci > 0 ? Math.min(+inp.fci, fc) : fc, Fth = 1.59 * Math.sqrt(fcLiftPS);   // strength at lifting = f′ci (stripping from the bed)
    const Mall = (Fth + ps.fpc) * Smin;                                                 // M/S − fpc ≤ 1.59√f′c
    const handling = liftCases(inp, w, Lc).map(c => {
      const ft = c.Mmax / Smin - ps.fpc;
      add({ id: 'handling-' + c.id, grp: 'handling', ref: std === 'pci' ? 'PCI ข้อ 2.2.1' : 'มยผ.1106 ข้อ 4.2.3.2', item: `${c.label} — M<sub>max</sub> ที่ x = ${(c.xMax / 100).toFixed(2)} ม.`, f: `M ≤ M<sub>allow</sub> = (1.59√f′<sub>ci</sub> + f<sub>pc</sub>)·S (f′<sub>ci</sub> = ${fcLiftPS.toFixed(0)} ksc) · ที่ M: M/S − f<sub>pc</sub> = ${ft.toFixed(1)} ksc`, val: c.Mmax / 1e5, lim: Mall / 1e5, unit: 't·m', pass: ok(c.Mmax, Mall), M: c.Mmax });
      return Object.assign(c, { M: c.Mmax, Mall, ft });
    });

    // ── driving
    const dLimC = 0.85 * fc - ps.fpc, dLimT = 0.7955 * Math.sqrt(fc) + ps.fpc;
    const hasC = provided(inp.driveC), hasT = provided(inp.driveT);
    add({ id: 'drive-c', grp: 'driving', ref: 'PCI / AASHTO', item: 'หน่วยแรงอัดขณะตอก', f: '0.85f′<sub>c</sub> − f<sub>pc</sub>', val: hasC ? +inp.driveC : null, lim: dLimC, unit: 'ksc', pass: hasC ? ok(+inp.driveC, dLimC) : null });
    add({ id: 'drive-t', grp: 'driving', ref: 'PCI / AASHTO', item: 'หน่วยแรงดึงขณะตอก', f: '3√f′<sub>c</sub>(psi) + f<sub>pc</sub>', val: hasT ? +inp.driveT : null, lim: dLimT, unit: 'ksc', pass: hasT ? ok(+inp.driveT, dLimT) : null });
    const pileW = wSelf * Lc / 1000; // t
    const ramMin = Math.max(0.7 * pileW, 3);
    const hasRam = provided(inp.ram) && +inp.ram > 0;
    add({ id: 'ram', grp: 'driving', ref: 'มยผ.1106 ข้อ 5.3.5', item: 'น้ำหนักตุ้มตอก ≥ 0.70·น้ำหนักเสาเข็ม และ ≥ 3 ตัน', f: `max(0.70×${pileW.toFixed(2)}, 3)`, val: hasRam ? +inp.ram : null, lim: ramMin, unit: 't', pass: hasRam ? +inp.ram >= ramMin - 1e-9 : null, dir: '≥' });

    // ── strength (USD)
    const maxPu = cases.reduce((m, c) => Math.max(m, c.Pu), 0);
    const zones = spiralZones(inp, g, st, maxPu, warnings);
    zoneRows(zones, add);
    // ACI 25.7.3 not met → tied values (φ 0.65, 0.80Po) are chosen automatically in psMat; no warning (shown in the P–M note)
    const mat = psMat(g, st, ps, fc, undefined, zones.aciSpiral);
    const pm = interaction(g, mat);
    const pmHead = xh < lt ? interaction(g, psMat(g, st, ps, fc, fpeHead, zones.aciSpiral)) : null;
    const pm3 = interaction3D(inp, g, mat, pm);
    for (const c of cases) {
      if (c.Pu >= 0) add({ id: 'usd-axial', grp: 'strength', case: c.name, ref: 'ACI 318-19 ข้อ 22.4.2', item: 'กำลังรับแรงอัด φP<sub>n,max</sub>', f: `P<sub>u</sub> ≤ ${mat.phiC}·${mat.pnFactor}·P<sub>o</sub>`, val: c.Pu / 1000, lim: pm.phiPnMax / 1000, unit: 't', pass: ok(c.Pu, pm.phiPnMax) });
      else add({ id: 'usd-tension', grp: 'strength', case: c.name, ref: 'ACI 318-19 ข้อ 22.4.3', item: 'กำลังรับแรงดึง φP<sub>nt</sub>', f: '|P<sub>u</sub>| ≤ 0.9·A<sub>ps</sub>·f<sub>py</sub>', val: -c.Pu / 1000, lim: -pm.phiPnt / 1000, unit: 't', pass: ok(-c.Pu, -pm.phiPnt) });
      const cap = pm3.capacity(c.Pu, c.Mux, c.Muy), mcap = cap.Mcap; c.cap = cap;
      const bi = Math.abs(c.Muy) > 0;
      add({ id: 'usd-moment', grp: 'strength', case: c.name, ref: 'ACI 318-19 ข้อ 22.2–22.3', item: bi ? 'กำลังรับโมเมนต์สองแกน φM<sub>n</sub> ที่ P<sub>u</sub> (ทิศเดียวกับ M<sub>u</sub>)' : 'กำลังรับโมเมนต์ φM<sub>nx</sub> ที่ P<sub>u</sub>', f: bi ? '√(M<sub>ux</sub>² + M<sub>uy</sub>²) ≤ φM<sub>n</sub>(P<sub>u</sub>, θ)' : 'M<sub>ux</sub> ≤ φM<sub>nx</sub>(P<sub>u</sub>)', val: c.Mu / 1e5, lim: mcap / 1e5, unit: 't·m', pass: ok(c.Mu, mcap) });
      if (pmHead && c.Mu > 0) {
        const m0 = pm.phiMnAt(c.Pu), mh = m0 > 0 ? c.cap.Mcap * pmHead.phiMnAt(c.Pu) / m0 : 0; // biaxial capacity scaled by the head/full uniaxial ratio
        add({ id: 'usd-head', grp: 'strength', case: c.name, ref: 'ACI 318-19 ข้อ 25.4.8', item: `φM<sub>n</sub> ที่หัวเสาเข็ม (f<sub>pe</sub> ลดเหลือ ${(100 * xh / lt).toFixed(0)}%)`, f: 'M<sub>u</sub> ≤ φM<sub>n,x</sub>(P<sub>u</sub>)', val: c.Mu / 1e5, lim: mh / 1e5, unit: 't·m', pass: ok(c.Mu, mh) });
      }
    }
    if (inp.seis !== 'none') {
      const lim = 0.2 * fc * g.A;
      add({ id: 'seis-axial', grp: 'strength', ref: 'ACI 318-19 ข้อ 18.13.5.10.6 / IBC 1810.3.8.3.4', item: 'แรงอัดประลัยสูงสุด (เขตแผ่นดินไหว)', f: 'P<sub>u</sub> ≤ 0.2·f′<sub>c</sub>·A<sub>g</sub>', val: maxPu / 1000, lim: lim / 1000, unit: 't', pass: ok(maxPu, lim) });
    }

    // ── spiral + shear
    const midPitch = zones.segments.reduce((m, s) => Math.max(m, s.pitch), 0);
    const bw = inp.shape === 'sq' ? g.W : inp.shape === 'I' ? (axis === 'weak' ? 2 * inp.tf / 10 : inp.tw / 10) : 2 * inp.t / 10;
    const d = 0.8 * g.h;
    const Vs = shearVs(zones.Asp, inp.spFy, d, midPitch, fc, bw);
    const shear = [];
    for (const c of cases) {
      if (!(c.Vu > 0)) continue;
      const Nu = Math.max(c.Pu, 0);                                           // prestress (Pe) is not counted as axial load
      const Vc = Math.max(0, 0.53 * Math.sqrt(fc) * (1 + Nu / (140 * g.A)) * bw * d);
      const phiVn = 0.75 * (Vc + Vs);
      shear.push({ name: c.name, Vc, Vs, phiVn });
      add({ id: 'usd-shear', grp: 'strength', case: c.name, ref: 'ACI 318-19 ข้อ 22.5', item: 'กำลังรับแรงเฉือน φV<sub>n</sub>', f: 'V<sub>u</sub> ≤ 0.75(V<sub>c</sub> + V<sub>s</sub>)', val: c.Vu / 1000, lim: phiVn / 1000, unit: 't', pass: ok(c.Vu, phiVn) });
    }

    // ── summary
    pruneMethod(rows, inp.method);
    const govern = rows.filter(r => r.pass === false && !r.advisory);
    const summary = {
      Nallow: inp.method === 'usd' ? null : Fa * g.A,   // kg  (WSD concentric)
      phiPnMax: pm.phiPnMax, phiMn0: pm.phiMnAt(0),
      allPass: govern.length === 0, fails: govern.length,
      pileW, wSelf, lt, xh,
    };
    const calc = { jackLim, tranLim, fci, Fcmax, lt, xh, fpcHead, fpeHead, wSelf, w, Fth, fcLift: fcLiftPS, Mall, dLimC, dLimT, ramMin, midPitch, bw, d, Vs,
      Ft: ftService(std, fc, false), FtT: ftService(std, fc, true), fpcRange, Ec: Ec(fc), Eci: Ec(fci) };
    return { calc, mode: 'ps', bar: null, inp, geom: g, geomOther: gOther, strand: st, ps, rows, cases, pm, pm3, pmHead, phiMnAt: pm.phiMnAt, handling, zones, shear, summary, warnings, Fa, Fb, Smin };
  }

  return { COVER_MIN, COVER_OPTIONS, coverOptions, SQ_SIZES, I_SIZES, SPUN_SIZES, iPoly, liftMoments, defaults, geometry, layoutStrands, run, interaction, interaction3D, spiralZones, rcZones, GRADES, BARS, allowAxial, ftService, LIFT, STRANDS, MPA, EPS_KSC };
}));

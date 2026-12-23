// Souprava: třívozová elektrická jednotka ve stylu řady 440, fyzika jízdy a automat.
import * as THREE from './three.module.min.js';
import { Geo, C, V, canvas, tex } from './world.js';
const UP = V(0, 1, 0);
export const CAR = 26.4, LEN = 79.2, MASS = 155e3, POWER = 2040e3, FMAX = 175e3;

// půdorys skříně podle výšky
const prof = []; { for (const [y, x] of [[.42, 1.2], [.55, 1.32], [1.0, 1.41], [2.0, 1.42], [2.9, 1.4], [3.35, 1.33], [3.7, 1.14], [3.95, .84], [4.08, .45], [4.12, 0]]) prof.push([x, y]); }
const ring = [...prof.map(([x, y]) => [x, y]), ...prof.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
const wAt = y => { for (let i = 1; i < prof.length; i++) if (y <= prof[i][1]) { const a = prof[i - 1], b = prof[i], t = (y - a[1]) / (b[1] - a[1]); return a[0] + (b[0] - a[0]) * t; } return 0; };
const nose = (x, y) => { const s = y < 1.15 ? .05 + (1.15 - y) * .12 : y < 1.9 ? (y - 1.15) * .35 : .26 + (y - 1.9) * .62 + Math.max(0, y - 3.4) * 1.1; return CAR / 2 - .1 - s - (x * x) * .42; };

function livery(cab) { // u = délka vozu, v = obvod (0 vlevo dole, .5 střecha)
  return tex(canvas(2048, 512, (g, W, H) => {
    const X = m => (m + CAR / 2) / CAR * W, yv = y => { // výška → v na boku
      let L = 0, at = 0; const pts = ring; const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); for (let i = 1; i < prof.length; i++) if (y <= prof[i][1]) { at = cum[i - 1] + (cum[i] - cum[i - 1]) * (y - prof[i - 1][1]) / (prof[i][1] - prof[i - 1][1]); break; } return at / L; };
    for (const m of [0, 1]) {
      const R = (x0, x1, y0, y1, c) => { g.fillStyle = c; const a = yv(y0) * H, b = yv(y1) * H; m ? g.fillRect(X(x0), a, X(x1) - X(x0), b - a) : g.fillRect(X(x0), H - b, X(x1) - X(x0), b - a); };
      R(-14, 14, .42, 4.1, '#8d9499'); R(-14, 14, .42, 3.55, '#e8edf0'); R(-14, 14, .42, 1.35, '#0f4c8f'); R(-14, 14, .42, .72, '#3b4046'); R(-14, 14, 1.35, 1.45, '#62b5e5'); R(-14, 14, 3.4, 3.55, '#0f4c8f');
      R(-12.7, cab ? 9.6 : 12.7, 1.82, 3.02, '#17212a'); for (let x = -12.5; x < (cab ? 9 : 12.4); x += 1.75) { R(x, x + 1.55, 1.9, 2.94, '#2c3c48'); R(x, x + 1.55, 2.5, 2.94, '#3d5362'); }
      if (cab) { R(9.6, 14, 1.35, 3.55, '#0f4c8f'); R(10.55, 11.35, 1.95, 2.9, '#1c2933'); R(10.3, 10.36, .8, 3.2, '#0a3565'); R(11.5, 11.56, .8, 3.2, '#0a3565'); }
      for (const d of cab ? [-6.4, 3.4] : [-6.4, 6.4]) { R(d - .75, d + .75, .72, 3.12, '#62b5e5'); R(d - .62, d - .06, 1.5, 2.98, '#22303a'); R(d + .06, d + .62, 1.5, 2.98, '#22303a'); R(d - .02, d + .02, .72, 3.12, '#174a78'); }
    }
  }), false, 8);
}
export class Train {
  constructor(scene) {
    this.cars = []; const side = livery(true), mid = livery(false), M = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 40, specular: 0x333333 });
    this.panto = [];
    for (let k = 0; k < 3; k++) {
      const g = new THREE.Group(), cab = k !== 1, B = new Geo(true), N = 14, wh = C('#fff'), cum = [0]; for (let i = 1; i < ring.length; i++) cum.push(cum[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1])); const per = cum[cum.length - 1];
      const zE = i => cab ? nose(...ring[i]) : CAR / 2 - .35, z0 = -CAR / 2 + .35;
      for (let i = 0; i + 1 < ring.length; i++) { const a = ring[i], b = ring[i + 1], za = zE(i), zb = zE(i + 1), u = z => (z + CAR / 2) / CAR; B.quad(V(a[0], a[1], z0), V(b[0], b[1], z0), V(b[0], b[1], zb), V(a[0], a[1], za), wh, [u(z0), cum[i] / per], [u(z0), cum[i + 1] / per], [u(zb), cum[i + 1] / per], [u(za), cum[i] / per]); }
      const body = new THREE.Mesh(B.build(), new THREE.MeshPhongMaterial({ map: cab ? side : mid, shininess: 70, specular: 0x556066, side: THREE.DoubleSide })); body.castShadow = body.receiveShadow = true; g.add(body);
      const K = new Geo(), dk = C('#26292c'), md = C('#53595d'), X = V(1, 0, 0), Z = V(0, 0, 1), bx = (x, y, z, a, b, c, col) => K.box(V(x, y, z), X, UP, Z, a, b, c, col);
      const end = (z, s) => { K.quad(V(-1.3 * s, .5, z), V(1.3 * s, .5, z), V(1.2 * s, 3.6, z), V(-1.2 * s, 3.6, z), md); bx(0, 2, z + s * .2, .75, 1.15, .22, dk); }; end(z0, -1); if (!cab) end(CAR / 2 - .35, 1);
      if (cab) { // čelo
        const n = 14, m = 16, F = (i, j) => { const y = .42 + (4.12 - .42) * j / m, w = wAt(y), x = (i / n * 2 - 1) * w; return V(x, y, nose(x, y) + .004); };
        const col = (x, y) => y > 1.98 && y < 3.42 && Math.abs(x) < wAt(y) - .1 ? '#141b22' : y > 3.42 ? '#8d9499' : y < .72 ? '#3b4046' : y < 1.1 ? '#0f4c8f' : y < 1.5 && Math.abs(x) > .62 && Math.abs(x) < 1.2 ? '#1a1f24' : '#0f4c8f';
        for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = F(i, j), b = F(i + 1, j), c = F(i + 1, j + 1), d = F(i, j + 1); K.quad(a, b, c, d, C(col((a.x + b.x) / 2, (a.y + d.y) / 2))); }
        for (const x of [-.92, .92]) { const l = new THREE.Mesh(new THREE.CircleGeometry(.12, 16), new THREE.MeshBasicMaterial({ color: k === 0 ? 0xfff6da : 0xd2281e })); l.position.set(x, 1.3, nose(x, 1.3) + .05); l.rotation.y = x * .6; g.add(l); }
        bx(0, .62, CAR / 2 - .05, .2, .18, .3, dk); bx(0, .3, CAR / 2 - .75, 1.2, .16, .08, md);
      }
      for (const z of [-8.6, 8.6]) { bx(0, .62, z, .95, .16, 1.5, dk); for (const s of [-1, 1]) { bx(s * 1.02, .6, z, .09, .14, 1.6, md); for (const e of [-1.25, 1.25]) { const w = 12; for (let i = 0; i < w; i++) { const a = i / w * 6.2832, b = (i + 1) / w * 6.2832, r = .43; for (const xx of [s * .72, s * .82]) K.tri(V(xx, .43, z + e), V(xx, .43 + Math.sin(a) * r, z + e + Math.cos(a) * r), V(xx, .43 + Math.sin(b) * r, z + e + Math.cos(b) * r), C('#6d5f55')); } } } }
      for (const z of [-4.6, 0, 4.6]) bx(0, .62, z, 1.18, .28, 1.9, C('#3b4046')); for (const z of [-6, -1, 4]) bx(0, 4.18, z, .75, .14, 1.7, C('#a4abaf'));
      if (k === 1) for (const z of [9]) { const c = C('#8a2f28'); bx(0, 4.3, z, .6, .05, .7, c); for (const x of [-.45, .45]) { K.beam(V(x, 4.35, z - .5), V(x * .7, 5.0, z + .9), .03, c); K.beam(V(x * .7, 5.0, z + .9), V(x * .8, 5.52, z - .1), .025, c); } K.beam(V(-.8, 5.54, z - .1), V(.8, 5.54, z - .1), .035, dk); }
      const K2 = new THREE.Mesh(K.build(), Object.assign(M, { side: THREE.DoubleSide })); K2.castShadow = true; g.add(K2); g.userData.body = [body, K2]; scene.add(g); this.cars.push(g);
    }
  }
  place(world, s, dir) { // s = poloha čela
    for (let k = 0; k < 3; k++) {
      const c = s - dir * (CAR * (k + .5)), a = world.at(c + dir * 8.6), b = world.at(c - dir * 8.6), g = this.cars[k], Z = a.clone().sub(b).normalize(); if (k === 2) Z.negate();
      const X = UP.clone().cross(Z).normalize(), Y = Z.clone().cross(X); g.position.copy(a).add(b).multiplyScalar(.5); g.quaternion.setFromRotationMatrix(_m.makeBasis(X, Y, Z));
    }
  }
}
const _m = new THREE.Matrix4();

// ---------- jízda ----------
export const LIMITS = [[0, 60], [1950, 100], [5950, 120], [11050, 100], [17900, 60]]; // traťové rychlosti: 100/120/100 dle OSM, stanice odhad
export const limitAt = s => { let v = 60; for (const [a, l] of LIMITS) if (s >= a) v = l; return v; };
export class Drive {
  constructor(world, dir) {
    this.w = world; this.dir = dir; const st = world.D.stations; this.stops = (dir > 0 ? st : [...st].reverse()).map(q => ({ ...q, ref: q, stop: q.s + dir * LEN / 2 }));
    this.k = 0; this.s = this.stops[0].stop; this.v = 0; this.a = 0; this.lever = -.5; this.eff = -.5; this.emerg = false; this.doors = 1; this.wantDoors = true; this.board = 0; this.t = 0; this.phase = 'stop'; this.done = false; this.auto = false; this.log = []; this.over = 0; this.jerk = 0; this.boardT = 16;
  }
  get next() { return this.stops[Math.min(this.k + (this.phase === 'stop' ? 1 : 0), this.stops.length - 1)]; }
  dist(x) { return (x - this.s) * this.dir; }
  // omezení platí, dokud ho neopustí celý vlak
  limit() { return Math.min(limitAt(this.s), limitAt(this.s - this.dir * LEN)); }
  nextLimit() { let b = null; for (let i = 1; i < LIMITS.length; i++) { const d = this.dist(LIMITS[i][0]); if (d <= 0 || d > 2500) continue; const v = this.dir > 0 ? LIMITS[i][1] : LIMITS[i - 1][1]; if (!b || d < b.d) b = { d, v }; } return b; }
  autoLever() {
    if (this.phase === 'stop') { if (this.doors > 0 || this.wantDoors) return -.5; }
    let vt = this.limit() / 3.6 - .6; const nl = this.nextLimit(); if (nl && nl.v / 3.6 < vt) vt = Math.min(vt, Math.sqrt((nl.v / 3.6 - .6) ** 2 + 2 * .5 * Math.max(0, nl.d - 25)));
    const d = this.dist(this.next.stop); vt = Math.min(vt, d > .25 ? Math.sqrt(2 * .55 * Math.max(0, d - .15)) : 0); if (d < .3 && this.v < 1) return -.55;
    const aim = d < 1200 && vt < Math.sqrt(2 * .55 * d) + .05 ? -.55 : 0, e = vt - this.v; return Math.max(-1, Math.min(1, e * .9 + (this.v > vt - 1 ? aim * .95 : 0)));
  }
  step(dt) {
    if (this.done) { this.v = 0; return; } this.t += dt; const lv = this.auto ? (this.lever = this.autoLever()) : this.lever, rate = 1.4; this.eff += Math.max(-rate * dt, Math.min(rate * dt, (this.emerg ? -1.35 : lv) - this.eff));
    const kmh = this.v * 3.6, res = MASS * 9.81 * (1.5 + .006 * kmh + .00022 * kmh * kmh) / 1000, gr = MASS * 9.81 * this.w.grade(this.s - this.dir * LEN / 2) * this.dir; let F = this.eff > 0 ? (this.doors > .02 ? 0 : this.eff * Math.min(FMAX, POWER / Math.max(1, this.v))) : 0, B = this.eff < 0 ? -this.eff * MASS * 1.0 : 0;
    let a = (F - gr) / (MASS * 1.08); const stop = (B + res) / (MASS * 1.08); if (this.v > .01 || Math.abs(a) > stop) a -= Math.sign(this.v || a) * stop; else a = 0;
    const v0 = this.v; this.v = Math.max(0, this.v + a * dt); if (v0 > 0 && this.v === 0 && B > 0) this.v = 0; this.jerk = Math.max(this.jerk * .98, Math.abs(a - this.a) / Math.max(dt, .001)); this.a = this.v === 0 ? 0 : a; this.s += this.v * this.dir * dt; if (this.v < .02) this.emerg = false;
    if (kmh > this.limit() + 5) this.over += dt;
    this.logic(dt);
  }
  exitS(st) { return st.big ? (this.dir > 0 ? st.b + 32 : st.a - 32) : null; }
  toggleDoors() { if (this.v > .3) return 'Dveře nelze otevřít za jízdy'; if (this.phase === 'stop') { if (this.doors > .5 && this.board < this.boardT && this.k > 0 && !this.last) return 'Ještě probíhá nástup'; this.wantDoors = !this.wantDoors; return null; } const st = this.stops[this.k], tail = this.s - this.dir * LEN; const lo = Math.min(this.s, tail), hi = Math.max(this.s, tail); if (lo < st.a - 4 || hi > st.b + 4) return 'Vlak nestojí celý u nástupiště'; this.arrive(st); return null; }
  arrive(st) { this.phase = 'stop'; this.wantDoors = true; this.board = 0; this.last = this.k === this.stops.length - 1; this.log.push({ name: st.name, t: this.t, plan: st.arr, err: Math.abs(this.dist(st.stop)) }); this.ev?.('arrive', st); }
  logic(dt) {
    this.doors = Math.max(0, Math.min(1, this.doors + (this.wantDoors ? 1 : -1) * dt / 2.4)); const cur = this.stops[this.k];
    if (this.phase === 'stop') {
      if (this.doors > .9) { const b = this.board; this.board += dt; if (b < this.boardT && this.board >= this.boardT) this.ev?.(this.last ? 'end' : 'boarded', cur); }
      if (this.last) { if (this.board > this.boardT + 2) { this.done = true; this.ev?.('finish', cur); } return; }
      if (this.auto && this.board > this.boardT + 1 && this.t >= (cur.dep || 0) && this.wantDoors) { this.wantDoors = false; }
      if (!this.wantDoors && this.doors === 0 && this.v > .4) { this.phase = 'run'; this.k++; this.ev?.('depart', cur); }
    } else { const d = this.dist(cur.stop); if (this.auto && this.v < .05 && Math.abs(d) < 4) this.toggleDoors(); if (d < -(cur.b - cur.a) / 2 - 45) { this.log.push({ name: cur.name, missed: true }); this.ev?.('missed', cur); if (this.k === this.stops.length - 1) { this.done = true; this.ev?.('finish', cur); } else this.k++; } }
  }
}
export function timetable(world, dir) { // jízdní řád spočtený z jízdy automatu s rezervou
  const d = new Drive(world, dir); d.auto = true; const arr = [], out = []; d.ev = (e, st) => { if (e === 'arrive') arr.push(d.t); if (e === 'depart') out.push(d.t); }; let n = 0; while (!d.done && n++ < 40000) d.step(.1);
  let add = 0; return d.stops.map((s, i) => { if (!i) return { arr: 0, dep: 30 }; const run = arr[i - 1] - out[i - 1]; add = i === 1 ? 30 + run * 1.07 : add; const a = i === 1 ? add : (out._d + run * 1.07); const r = { arr: Math.round(a / 5) * 5 + 5, dep: 0 }; r.dep = r.arr + (s.big ? 35 : 25); out._d = r.dep; return r; });
}

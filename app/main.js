import * as THREE from './three.module.min.js';
import { World, V, C, Geo, canvas, tex, rng } from './world.js';
import { Train, Drive, timetable, LEN, LIMITS, limitAt } from './train.js';
const $ = q => document.querySelector(q), UP = V(0, 1, 0), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const phone = matchMedia('(max-width:760px),(pointer:coarse)').matches;
const opt = { dir: 1, sky: 'den', auto: 0, q: phone ? 'lo' : 'hi' };
const Q = { lo: { px: 512, radius: 650, pr: 1, sh: 0 }, hi: { px: 1024, radius: 950, pr: 1.75, sh: 2048 } }, q = { ...Q[opt.q] };

// ---------- vykreslování ----------
const ren = new THREE.WebGLRenderer({ canvas: $('#c'), antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: false });
ren.toneMapping = THREE.ACESFilmicToneMapping; ren.shadowMap.enabled = true; ren.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, .25, 12000); scene.fog = new THREE.FogExp2(0xffffff, .0002);
const hemi = new THREE.HemisphereLight(), sun = new THREE.DirectionalLight(); scene.add(hemi, sun, sun.target); sun.castShadow = true; sun.shadow.bias = -.0004; sun.shadow.normalBias = .12; Object.assign(sun.shadow.camera, { left: -95, right: 95, top: 95, bottom: -95, near: 1, far: 700 });
const skyU = { a: { value: C('#fff') }, b: { value: C('#fff') }, s: { value: V(0, 1, 0) }, sc: { value: C('#fff') }, cl: { value: .5 }, t: { value: 0 } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: skyU, vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.);gl_Position=p;}', fragmentShader: `varying vec3 d;uniform vec3 a,b,s,sc;uniform float cl,t;
 float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
 float f(vec2 p){float v=0.,k=.5;for(int i=0;i<5;i++){v+=k*n(p);p=p*2.03+7.1;k*=.5;}return v;}
 void main(){vec3 r=normalize(d);float y=max(r.y,0.);vec3 c=mix(b,a,pow(y,.45));float m=max(dot(r,s),0.);c+=sc*(pow(m,900.)*4.+pow(m,40.)*.22+pow(m,5.)*.12);
 vec2 p=r.xz/(r.y+.09)*1.25+t*.0022;float v=f(p);float k=smoothstep(1.-cl,1.32-cl,v)*smoothstep(.01,.16,r.y);float li=clamp(.72+(v-f(p+s.xz*.12))*3.2,0.,1.25);vec3 cc=mix(b*.82,vec3(1.)*mix(vec3(1.),sc,.55),li);c=mix(c,cc,k*.92);gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }` })); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
const SKIES = { den: { a: '#3f78c0', b: '#c4d9ea', sun: [.55, .72, .42], sc: '#fff3dc', si: 3.0, hi: 1.5, hs: '#cfe2f5', hg: '#7c7a5c', fog: .000155, cl: .52, ex: .92 }, vecer: { a: '#48659c', b: '#f2c49a', sun: [-.78, .36, .35], sc: '#ffbe7e', si: 4.0, hi: 1.9, hs: '#b9c3e0', hg: '#7d6750', fog: .0002, cl: .56, ex: .95 }, mlha: { a: '#a9b8c4', b: '#d4dadd', sun: [.75, .4, -.3], sc: '#fff0dc', si: 1.3, hi: 1.75, hs: '#e2e9ee', hg: '#8a8a78', fog: .0026, cl: .15, ex: .95 } };
let W; const sunDir = V(0, 1, 0);
function setSky() { const k = SKIES[opt.sky]; skyU.a.value.set(k.a); skyU.b.value.set(k.b); sunDir.set(...k.sun).normalize(); skyU.s.value.copy(sunDir); skyU.sc.value.set(k.sc); skyU.cl.value = k.cl; scene.fog.color.set(k.b); scene.fog.density = k.fog; hemi.color.set(k.hs); hemi.groundColor.set(k.hg); hemi.intensity = k.hi; sun.color.set(k.sc); sun.intensity = k.si; ren.toneMappingExposure = k.ex; if (W) { W.uSky.value.set(k.b).lerp(C(k.a), .65); W.uSun.value.copy(sunDir).multiplyScalar(1e6); } }
function setQ() { Object.assign(q, Q[opt.q]); ren.setPixelRatio(Math.min(devicePixelRatio, q.pr)); sun.castShadow = !!q.sh; if (q.sh) sun.shadow.mapSize.set(q.sh, q.sh); size(); }
function size() { const w = innerWidth, h = innerHeight; ren.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); } addEventListener('resize', size);

// ---------- načtení dat ----------
const SIZES = { meta: 1.75, land: .49, roads: .41, buildings: 1.82, img: .75 }, got = {}; const prog = f => $('#bar i').style.width = clamp(f * 100, 0, 100) + '%';
async function grab(name, url) { const r = await fetch(url); if (!r.ok) throw Error(url + ' ' + r.status); const rd = r.body.getReader(), parts = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; got[name] = Math.min(n / 1e6, SIZES[name]); prog(Object.values(got).reduce((a, b) => a + b, 0) / 5.22 * .6); } return new Blob(parts, { type: url.endsWith('webp') ? 'image/webp' : 'application/json' }); }
let train, D, state = 'menu', view = 0, sig = {}, paused = false;

async function boot() {
  setQ(); setSky();
  const js = async n => JSON.parse(await (await grab(n, `./data/${n}.json`)).text()); const im = async () => { const b = await grab('img', './data/sentinel.webp'); const i = new Image(); i.src = URL.createObjectURL(b); await i.decode(); return i; };
  const [meta, land, roads, buildings, img] = await Promise.all([js('meta'), js('land'), js('roads'), js('buildings'), im()]);
  try { await document.fonts.load('600 20px "Barlow Semi Condensed"'); } catch { }
  W = new World({ meta, land, roads, buildings, img }, scene, q); await W.init(f => prog(.6 + f * .1)); setSky(); buildSignals(); buildCab(); train = new Train(scene); demo(); place(true);
  const total = W.jobs.length; while (W.jobs.length) { W.work(40); prog(.7 + .3 * (1 - W.jobs.length / total)); await new Promise(r => setTimeout(r)); }
  $('#go').disabled = false; $('#go').textContent = 'Vyjet'; $('#bar').hidden = true; window.SIM = { W, get D() { return D; }, cam, opt, setSky, start, view: v => view = v, jump, scene, ren, frame };
  const h = window.claude?.hot; h?.snapshot?.(() => state === 'run' ? { opt, s: D.s, k: D.k, t: D.t, phase: D.phase } : {}); h?.ready?.(d => { if (d?.opt) { Object.assign(opt, d.opt); start(); if (d.phase === 'run') jump(d.s, d.k, d.t); } });
  requestAnimationFrame(loop);
}
function newRun() { D = new Drive(W, +opt.dir); const t = timetable(W, D.dir); D.stops.forEach((s, i) => Object.assign(s, t[i])); D.auto = !!+opt.auto; D.ev = event; for (const s of W.D.stations) { s.done = false; s.meshes?.forEach(m => { m.userData.off = false; }); } setSignals(); $('#line').innerHTML = D.stops.map(s => `<i style="left:${pos(s.stop)}%"></i>`).join('') + '<b></b>'; }
function demo() { newRun(); D.auto = true; D.ev = null; Object.assign(D, { s: DEMO, k: 3, phase: 'run', doors: 0, wantDoors: false, v: 27, eff: 0 }); setSignals(); }
const DEMO = 8350;
const pos = s => clamp((s - D.stops[0].stop) / (D.stops[D.stops.length - 1].stop - D.stops[0].stop) * 100, 0, 100);
function jump(s, k, t) { D.s = s; D.k = k; D.t = t; D.phase = 'run'; D.doors = 0; D.wantDoors = false; D.v = 0; W.lx = 0; place(true); while (W.jobs.length) W.work(100); }

// ---------- návěstidla ----------
function buildSignals() {
  W.signals = []; const st = W.D.stations;
  for (const dir of [1, -1]) for (const s of st) if (s.big) {
    const ex = dir > 0 ? s.b + 32 : s.a - 32, first = st[dir > 0 ? 0 : st.length - 1] === s, last = st[dir > 0 ? st.length - 1 : 0] === s, home = dir > 0 ? s.sw[0] - 90 : s.sw[1] + 90;
    W.signals.push({ dir, s: ex, st: s, type: 'exit', last }); if (!first) { W.signals.push({ dir, s: home, st: s, type: 'home', last }); W.signals.push({ dir, s: home - dir * 900, st: s, type: 'dist' }); }
  }
  for (const g of W.signals) { const m = W.at(g.s); W.chunk(m.x, m.z, 5, G => {
    G.position.set(m.x, 0, m.z); const f = W.frame(g.s, 0, 0), K = new Geo(), l = -g.dir * 2.75, Z = f.Z.clone().multiplyScalar(-g.dir), X = UP.clone().cross(Z), p = h => W.at(g.s, l, h).sub(G.position); K.beam(p(-1), p(5.4), .07, C('#9a9d9c')); K.box(p(4.7), X, UP, Z, .24, .85, .1, C('#121314')); for (let h = .8; h < 3.4; h += 1.3) K.box(p(h + .3), X, UP, Z, .1, .33, .075, C(g.type === 'dist' ? '#111' : h > 1.5 && h < 2.5 ? '#e8e8e4' : '#c8281f'));
    W.mesh(G, K, W.M.plain); g.lamps = [0, 1, 2].map(i => { const o = new THREE.Mesh(W.lampG ||= new THREE.SphereGeometry(.12, 10, 8), new THREE.MeshBasicMaterial({ color: 0x151515, fog: false })); o.position.copy(p(5.25 - i * .52)).addScaledVector(Z, .1); G.add(o); return o; }); paintSig(g); }); }
  // rychlostníky
  LIMITS.slice(1).forEach(([s, v], i) => { for (const dir of [1, -1]) { const val = dir > 0 ? v : LIMITS[i][1], m = W.at(s); W.chunk(m.x, m.z, 5, G => { G.position.set(m.x, 0, m.z); const b = W.sign(String(val / 10), .7, .7, '#f4f4ef', '#111', 128), f = W.frame(s, 0, 0), l = -dir * 2.7; b.position.copy(W.at(s, l, 2.3).sub(G.position)); b.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(UP.clone().cross(f.Z).multiplyScalar(-dir), UP, f.Z.clone().multiplyScalar(-dir))); G.add(b); const K = new Geo(); K.beam(W.at(s, l, -1).sub(G.position), W.at(s, l, 2).sub(G.position), .04, C('#8a8d8c')); W.mesh(G, K, W.M.plain); }); } });
}
const LAMP = { off: 0x141414, Z: 0x2bff6a, Y: 0xffb01c, R: 0xff2a1a };
function paintSig(g) { if (!g.lamps) return; const i = { Y: 0, Z: 1, R: 2 }[g.c ?? 'R']; g.lamps.forEach((o, k) => o.material.color.set(k === i ? LAMP[g.c ?? 'R'] : LAMP.off)); }
function setSignals() {
  for (const g of W.signals) {
    let c = 'R'; if (g.dir === D.dir) { const k = D.stops.findIndex(s => s.ref === g.st), cur = D.phase === 'stop' ? D.k : D.k - 1, gone = D.dist(g.s) < 0; if (g.type === 'exit') c = !g.last && !gone && (cur === k && D.board >= D.boardT - 6) ? 'Z' : 'R'; else if (g.type === 'home') c = gone ? 'R' : 'Y'; else c = 'Y'; if (g.type === 'dist' && gone) c = 'Y'; }
    if (g.c !== c) { g.c = c; paintSig(g); }
  }
}
function checkSignals(s0) { for (const g of W.signals) if (g.dir === D.dir && g.type === 'exit' && (g.s - s0) * D.dir > 0 && D.dist(g.s) <= 0 && g.c === 'R' && !D.auto) { D.emerg = true; D.spad = (D.spad || 0) + 1; say('Projeli jste návěst Stůj! Rychlobrzda.', 1); } }

// ---------- kabina ----------
const cab = new THREE.Group(); let desk, dctx, dtex, handle;
function buildCab() {
  const K = new Geo(), dk = C('#59636c'), md = C('#7f8a94'), X = V(1, 0, 0), Z = V(0, 0, 1), bx = (x, y, z, a, b, c, col) => K.box(V(x, y, z), X, UP, Z, a, b, c, col);
  for (const s of [-1, 1]) { K.beam(V(s * 1.18, 1.75, -1.05), V(s * 1.0, 3.55, -.1), .075, dk); K.beam(V(s * 1.18, 1.75, -1.05), V(s * 1.38, 1.8, 0), .06, md); K.beam(V(s * 1.36, 1.8, -.1), V(s * 1.22, 3.5, .15), .06, dk); bx(s * 1.4, 1.2, .5, .04, .6, 1.5, md); }
  bx(0, 3.5, -.35, 1.3, .1, .3, dk); bx(0, 1.8, -.98, 1.25, .1, .1, dk); // horní a dolní rám okna
  const dY = V(0, .94, .34), dZ = V(0, -.34, .94); K.box(V(0, 1.72, -.5), X, dY.clone().normalize(), dZ.clone().normalize(), 1.36, .05, .42, md); bx(-.2, 1.98, -1.0, .72, .16, .05, dk);
  const m = new THREE.Mesh(K.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); cab.add(m);
  desk = canvas(1024, 256, () => { }); dctx = desk.getContext('2d'); dtex = tex(desk, false); const p = new THREE.Mesh(new THREE.PlaneGeometry(1.5, .375), new THREE.MeshBasicMaterial({ map: dtex, toneMapped: false })); p.position.set(-.2, 2.07, -.86); p.scale.setScalar(.88); p.rotation.x = -.42; cab.add(p);
  const H = new Geo(); H.beam(V(0, 0, 0), V(0, .16, 0), .014, C('#aeb4ba')); H.box(V(0, .18, 0), X, UP, Z, .05, .025, .025, C('#d23a2a')); handle = new THREE.Mesh(H.build(), new THREE.MeshLambertMaterial({ vertexColors: true })); handle.position.set(-.93, 1.82, -.62); cab.add(handle);
  // stěrač
  const w = new Geo(); w.beam(V(-.35, 1.8, -1.0), V(.25, 2.0, -.94), .012, C('#0c0d0e')); cab.add(new THREE.Mesh(w.build(), new THREE.MeshBasicMaterial({ color: 0x0c0d0e }))); scene.add(cab);
}
const mmss = t => { const a = 8 * 3600 + 12 * 60 + t; return [a / 3600 | 0, (a / 60 | 0) % 60, a % 60 | 0].map(v => String(v).padStart(2, '0')).join(':'); };
function speedo(g, cx, cy, R, v, lim) { const A = x => Math.PI * (.8 + 1.4 * x / 140); g.lineCap = 'butt'; g.lineWidth = R * .07; g.strokeStyle = '#4a5562'; g.beginPath(); g.arc(cx, cy, R, A(0), A(140)); g.stroke(); g.strokeStyle = '#e5402f'; g.beginPath(); g.arc(cx, cy, R, A(lim), A(140)); g.stroke(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let k = 0; k <= 140; k += 10) { const a = A(k), b = k % 20 ? .87 : .8; g.strokeStyle = '#dfe6ee'; g.lineWidth = R * .025; g.beginPath(); g.moveTo(cx + Math.cos(a) * R * .94, cy + Math.sin(a) * R * .94); g.lineTo(cx + Math.cos(a) * R * b, cy + Math.sin(a) * R * b); g.stroke(); if (!(k % 20)) { g.font = `500 ${R * .16}px "Barlow Semi Condensed",Arial`; g.fillText(k, cx + Math.cos(a) * R * .64, cy + Math.sin(a) * R * .64); } } const a = A(Math.min(v, 142)); g.strokeStyle = '#ffd23c'; g.lineWidth = R * .05; g.beginPath(); g.moveTo(cx - Math.cos(a) * R * .12, cy - Math.sin(a) * R * .12); g.lineTo(cx + Math.cos(a) * R * .84, cy + Math.sin(a) * R * .84); g.stroke(); g.beginPath(); g.arc(cx, cy, R * .08, 0, 7); g.fillStyle = '#ffd23c'; g.fill(); g.fillStyle = v > lim + 3 ? '#ff6a55' : '#fff'; g.font = `700 ${R * .36}px "Barlow Semi Condensed",Arial`; g.fillText(Math.round(v), cx, cy + R * .56); g.font = `500 ${R * .14}px "Barlow Semi Condensed",Arial`; g.fillStyle = '#b9c4d2'; g.fillText('km/h', cx, cy + R * .8); }
function drawDesk() {
  const g = dctx, v = D.v * 3.6, lim = D.limit(); g.fillStyle = '#0a0d11'; g.fillRect(0, 0, 1024, 256); speedo(g, 512, 138, 112, v, lim); g.textAlign = 'left'; g.textBaseline = 'alphabetic'; const t = (x, y, s, f = 28, c = '#fff', w = 500) => { g.fillStyle = c; g.font = `${w} ${f}px "Barlow Semi Condensed",Arial`; g.fillText(s, x, y); };
  const n = D.next, from = Math.max(0, D.k - (D.phase === 'stop' ? 0 : 1)); t(28, 38, mmss(D.t), 30, '#7cc4ec', 600); D.stops.slice(from, from + 5).forEach((s, i) => t(28, 82 + i * 38, `${mmss(s.arr).slice(0, 5)}  ${s.name}`, 27, s === n ? '#ffd23c' : '#c3ccd6', s === n ? 700 : 500));
  t(690, 38, 'Tah / brzda', 24, '#b9c4d2'); g.fillStyle = '#2a323b'; g.fillRect(690, 52, 300, 26); const e = D.eff; g.fillStyle = e > 0 ? '#49b06a' : '#d9702f'; g.fillRect(840, 52, e * 150 / (e < -1 ? 1.35 : 1), 26); g.fillStyle = '#fff'; g.fillRect(839, 48, 2, 34);
  t(690, 124, `Dveře ${D.doors > .02 ? 'otevřené' : 'zavřené'}`, 28, D.doors > .02 ? '#ffd23c' : '#7fe09c'); t(690, 162, 'Trolej 3 kV', 28, '#c3ccd6'); const L = D.nextLimit(); t(690, 200, L ? `Za ${Math.max(0, Math.round(L.d / 10) * 10)} m: ${L.v} km/h` : `Traťová ${lim} km/h`, 28, L && L.v < lim ? '#ffd23c' : '#c3ccd6'); t(690, 238, `Sklon ${(W.grade(D.s) * D.dir * 1000).toFixed(1).replace('.', ',')} ‰`, 28, '#c3ccd6'); dtex.needsUpdate = true;
}

// ---------- kamera ----------
let yaw = 0, pitch = 0, zoom = 26, fly = null, drone = null; const eye = V(0, 0, 0), look = V(0, 0, 0);
function camera(dt, now) {
  const s = D.s, dir = D.dir; let fov = 62; const inCab = state === 'run' && view === 0; cab.visible = inCab; train.cars[0].visible = !inCab; const vib = Math.min(1, D.v / 25);
  if (state === 'menu' || state === 'prep') { const T = W.dirAt(s), h = Math.atan2(T.x * dir, T.z * dir) + 2.75 + Math.sin(now * .00006) * .25, p = W.at(s - dir * 14, 0, 2), R = 34; eye.set(p.x - Math.sin(h) * R, p.y + 5.5, p.z - Math.cos(h) * R); eye.y = Math.max(eye.y, W.height(eye.x, eye.z) + 2.5); cam.position.copy(eye); cam.up.copy(UP); cam.lookAt(p); if (innerWidth > 900) cam.setViewOffset(innerWidth, innerHeight, -220, 0, innerWidth, innerHeight); cam.fov = 50; cam.updateProjectionMatrix(); return; } if (cam.view) cam.clearViewOffset();
  if (view === 0 || view === 3) {
    const back = view === 0 ? 1.95 : LEN * .42, lat = view === 0 ? 0 : -1.12 * dir; const a = W.at(s - dir * back), b = W.at(s - dir * (back + 14)), Z = b.clone().sub(a).normalize(), X = UP.clone().cross(Z).normalize(), Y = Z.clone().cross(X); const m = new THREE.Matrix4().makeBasis(X, Y, Z), sh = Math.sin(now * .011) * .004 * vib + Math.sin(now * .0043) * .006 * vib, sy = Math.sin(now * .017) * .003 * vib;
    if (view === 0) { cab.position.copy(a).addScaledVector(X, 0); cab.position.addScaledVector(Z, 0); cab.quaternion.setFromRotationMatrix(m); cam.position.copy(a).addScaledVector(Y, 2.72 + sy).addScaledVector(X, sh).addScaledVector(Z, .55); }
    else cam.position.copy(a).addScaledVector(Y, 2.35 + sy).addScaledVector(X, -1.75);
    cam.quaternion.setFromRotationMatrix(m).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(clamp(pitch - (view ? .03 : .07), -1.2, 1.2), yaw + (view ? 1.15 : 0), 0, 'YXZ'))); if (view === 0) fov = innerWidth < innerHeight ? 78 : 60;
  } else if (view === 1) { const T = W.dirAt(s), h = Math.atan2(T.x * dir, T.z * dir) + yaw + .35, el = clamp(.2 - pitch, .03, 1.45), p = W.at(s - dir * 22, 0, 2.2); eye.set(p.x - Math.sin(h) * Math.cos(el) * zoom, p.y + Math.sin(el) * zoom, p.z - Math.cos(h) * Math.cos(el) * zoom); eye.y = Math.max(eye.y, W.height(eye.x, eye.z) + 1.2); cam.position.copy(eye); cam.up.copy(UP); cam.lookAt(p); }
  else if (view === 2) { if (!fly || (fly.s - s) * dir < -LEN - 70 || Math.abs(fly.s - s) > 420) { const sd = Math.random() < .5 ? 1 : -1, fs = clamp(s + dir * (D.v > 3 ? 190 : 35), 20, W.len - 20); fly = { s: fs, p: W.at(fs, sd * (6.5 + Math.random() * 5), 1.6 + Math.random() * 2.5) }; fly.p.y = Math.max(fly.p.y, W.height(fly.p.x, fly.p.z) + 1.6); } cam.position.copy(fly.p); cam.up.copy(UP); const c = W.at(s - dir * 12, 0, 2); cam.lookAt(c); fov = clamp(62 - fly.p.distanceTo(c) * .18, 24, 62); }
  else { const T = W.dirAt(s), h = Math.atan2(T.x * dir, T.z * dir) + yaw, el = clamp(.42 - pitch, .08, 1.5), p = W.at(s + dir * 60, 0, 0), r = zoom * 7.5; eye.set(p.x - Math.sin(h) * Math.cos(el) * r, p.y + Math.sin(el) * r, p.z - Math.cos(h) * Math.cos(el) * r); cam.position.copy(eye); cam.up.copy(UP); cam.lookAt(p); }
  if (Math.abs(cam.fov - fov) > .1) { cam.fov = fov; cam.updateProjectionMatrix(); }
}
function place(force) { train.place(W, D.s, D.dir); const p = W.at(D.s); W.update(p.x, p.z, force); }

// ---------- zvuk ----------
let au; function audio() {
  if (au) { au.ctx.resume(); return; } try {
    const x = new (window.AudioContext || window.webkitAudioContext)(), out = x.createGain(); out.gain.value = .5; out.connect(x.destination); const nb = x.createBuffer(1, x.sampleRate * 2, x.sampleRate), d = nb.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; l = (l + .03 * w) / 1.03; d[i] = l * 9 + w * .1; }
    const noise = (type, f, Qv) => { const s = x.createBufferSource(); s.buffer = nb; s.loop = true; const fl = x.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = Qv; const g = x.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(out); s.start(); return { fl, g }; }, osc = (type) => { const o = x.createOscillator(); o.type = type; const g = x.createGain(); g.gain.value = 0; o.connect(g).connect(out); o.start(); return { o, g }; };
    au = { ctx: x, out, roll: noise('lowpass', 300, .5), wind: noise('bandpass', 900, .6), brake: noise('bandpass', 3100, 9), m1: osc('triangle'), m2: osc('sine'), hum: osc('sine'), horn: [osc('sawtooth'), osc('sawtooth')], dist: 0 }; au.hum.o.frequency.value = 100; au.horn[0].o.frequency.value = 370; au.horn[1].o.frequency.value = 311;
  } catch { au = null; }
}
function chime(a) { if (!au) return; a.forEach((f, i) => { const o = au.ctx.createOscillator(), g = au.ctx.createGain(), t = au.ctx.currentTime + i * .28; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .5); o.connect(g).connect(au.out); o.start(t); o.stop(t + .6); }); }
let horn = false; function sound() {
  if (!au) return; const t = au.ctx.currentTime, v = D.v, on = state === 'run' && !paused ? 1 : 0, S = (p, x) => p.setTargetAtTime(x, t, .08), ins = view === 0 || view === 3 ? .55 : 1; S(au.out.gain, on * .55); S(au.roll.g.gain, Math.min(.55, v / 45) * ins); S(au.roll.fl.frequency, 120 + v * 16 * ins); S(au.wind.g.gain, Math.min(.16, v * v / 7000)); const e = Math.abs(D.eff), f = v < 6 ? 260 + v * 34 : v < 15 ? 210 + v * 21 : 150 + v * 18; S(au.m1.o.frequency, f); S(au.m2.o.frequency, f * 2.01); const mg = v > .1 || D.eff > 0 ? e * .05 : 0; S(au.m1.g.gain, mg); S(au.m2.g.gain, mg * .5); S(au.hum.g.gain, .012); S(au.brake.g.gain, D.eff < -.2 && v > .3 && v < 7 ? .05 * (1 - v / 7) : 0); for (const h of au.horn) S(h.g.gain, horn ? .1 : 0);
  if (au.dist !== undefined && on) { const n = Math.floor(D.s / 25); if (n !== au.jt && v > 2) { au.jt = n; const b = au.ctx.createBufferSource(), g = au.ctx.createGain(), fl = au.ctx.createBiquadFilter(); b.buffer = au.roll.fl && (au.nb ||= (() => { const z = au.ctx.createBuffer(1, 2400, au.ctx.sampleRate), d = z.getChannelData(0); for (let i = 0; i < 2400; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / 400); return z; })()); fl.type = 'lowpass'; fl.frequency.value = 420; g.gain.value = .22 * ins; b.connect(fl).connect(g).connect(au.out); b.start(t); const b2 = au.ctx.createBufferSource(); b2.buffer = au.nb; b2.connect(fl); b2.start(t + 2.5 / v); } }
}

// ---------- hlášky a HUD ----------
let msgT = 0; function say(t, bad = 0, d = 4500) { const m = $('#msg'); m.textContent = t; m.className = 'on' + (bad ? ' bad' : ''); msgT = performance.now() + d; }
function event(e, st) {
  if (e === 'boarded') { say(D.auto ? 'Nástup dokončen' : 'Nástup dokončen. Zavřete dveře a odjeďte.'); if (D.auto) return; }
  if (e === 'depart') { say(`Příští zastávka: ${D.stops[D.k].name}`); st.ref.done = true; chime([660, 520]); }
  if (e === 'arrive') { const er = Math.abs(D.dist(st.stop)), dl = D.t - st.arr; say(`${st.name}. ${er < 2 ? 'Přesné zastavení' : `Odchylka ${er.toFixed(0)} m od značky`}, ${dl > 30 ? `zpoždění ${Math.round(dl / 60 * 10) / 10} min`.replace('.', ',') : 'včas'}.`); chime([520, 660, 780]); }
  if (e === 'missed') say(`${st.name}: zastávka projeta!`, 1);
  if (e === 'finish') finish();
}
function finish() {
  state = 'end'; let pts = 100; const rows = D.stops.slice(1).map(s => { const l = D.log.find(x => x.name === s.name); if (!l || l.missed) { pts -= 14; return `<tr><td>${s.name}</td><td>${mmss(s.arr).slice(0, 5)}</td><td colspan="2">projeto</td></tr>`; } const dl = l.t - s.arr; if (dl > 30) pts -= Math.min(8, (dl - 30) / 20); if (l.err > 3) pts -= Math.min(4, (l.err - 3) / 5); return `<tr><td>${s.name}</td><td>${mmss(s.arr).slice(0, 5)}</td><td>${dl > 30 ? '+' + Math.ceil(dl / 60) + ' min' : 'včas'}</td><td>${l.err.toFixed(1).replace('.', ',')} m</td></tr>`; });
  pts -= Math.min(25, D.over * .8) + (D.spad || 0) * 20; pts = Math.max(0, Math.round(pts)); const n = D.stops[D.stops.length - 1].name; $('#end h2').textContent = `Konečná: ${n}`; $('#end .lead').textContent = D.wasAuto ? 'Vlak (aspoň zčásti) řídil automat.' : `Hodnocení ${pts} ze 100. Nad povolenou rychlostí ${Math.round(D.over)} s${D.spad ? `, projetá návěst Stůj: ${D.spad}` : ''}.`; $('#end table').innerHTML = '<tr><th>Stanice</th><th>Řád</th><th>Příjezd</th><th>Od značky</th></tr>' + rows.join(''); $('#end').hidden = false;
}
const dial = $('#dial').getContext('2d'), mapc = $('#map').getContext('2d'); let hudT = 0;
function hud(now) {
  if (now > msgT) $('#msg').classList.remove('on'); if (now - hudT < 100) return; hudT = now; const n = D.next, d = Math.max(0, D.dist(n.stop)), stop = D.phase === 'stop';
  $('#nx').innerHTML = `<small>${stop && D.last ? 'Konečná' : 'Příští zastávka'}</small>`; $('#nx').append(stop && D.last ? D.stops[D.k].name : `${n.name}, ${d > 1000 ? (d / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(d / (d < 100 ? 1 : 10)) * (d < 100 ? 1 : 10) + ' m'}`);
  const cur = D.stops[D.k]; $('#tm').innerHTML = `<b>${mmss(D.t)}</b> ${stop && !D.last ? 'odjezd ' + mmss(cur.dep) : 'řád ' + mmss(n.arr)}`; $('#line b').style.left = pos(D.s) + '%';
  dial.clearRect(0, 0, 336, 300); speedo(dial, 168, 160, 130, D.v * 3.6, D.limit()); const L = D.nextLimit(), g = D.a;
  $('#lev b').style.top = 6 + (1 - D.lever) / 2 * ($('#lev').clientHeight - 32) + 6 + 'px'; $('#lev span').textContent = D.emerg ? 'nouze' : Math.abs(D.lever) < .06 ? 'výběh' : (D.lever > 0 ? 'tah ' : 'brzda ') + Math.round(Math.abs(D.lever) * 100); $('#lev').setAttribute('aria-valuenow', Math.round(D.lever * 100));
  $('#bAuto').setAttribute('aria-pressed', D.auto); $('#bDoor').setAttribute('aria-pressed', D.doors > .02); $('#bPause').setAttribute('aria-pressed', paused);
  $('#info').innerHTML = `Povoleno<b>${D.limit()} km/h</b>${L ? `za ${Math.round(L.d / 50) * 50} m<b>${L.v} km/h</b>` : `Sklon<b>${(W.grade(D.s) * D.dir * 1000).toFixed(1).replace('.', ',')} ‰</b>`}Zrychlení<b>${(g).toFixed(2).replace('.', ',')} m/s²</b>`;
  // mapka
  const p = W.at(D.s), R = 1100, B = W.D.box, k = W.img.width / (B[2] - B[0]), m = mapc, S = 340 / (2 * R); m.imageSmoothingEnabled = true; m.drawImage(W.img, (p.x - R - B[0]) * k, (p.z - R - B[1]) * k, 2 * R * k, 2 * R * k, 0, 0, 340, 340); m.strokeStyle = '#fff'; m.lineWidth = 7; const path = () => { m.beginPath(); for (let i = Math.max(0, (D.s / W.step | 0) - 400), e = Math.min(W.R.length, i + 800), a = 1; i < e; i += 4) { const q = W.R[i], x = (q[0] - p.x + R) * S, y = (q[1] - p.z + R) * S; a ? m.moveTo(x, y) : m.lineTo(x, y); a = 0; } m.stroke(); }; path(); m.strokeStyle = '#173a86'; m.lineWidth = 3; path();
  for (const s of D.stops) { const q = W.at(s.s), x = (q.x - p.x + R) * S, y = (q.z - p.z + R) * S; m.fillStyle = '#fff'; m.beginPath(); m.arc(x, y, 9, 0, 7); m.fill(); m.fillStyle = '#173a86'; m.beginPath(); m.arc(x, y, 5, 0, 7); m.fill(); } m.fillStyle = '#ffd23c'; m.strokeStyle = '#111'; m.lineWidth = 2; const T = W.dirAt(D.s), an = Math.atan2(T.z * D.dir, T.x * D.dir); m.save(); m.translate(170, 170); m.rotate(an); m.beginPath(); m.moveTo(16, 0); m.lineTo(-10, 10); m.lineTo(-5, 0); m.lineTo(-10, -10); m.closePath(); m.fill(); m.stroke(); m.restore();
  $('#hud').classList.toggle('cab', view === 0); if (view === 0) { drawDesk(); handle.rotation.x = -D.lever * .55; }
}

// ---------- ovládání ----------
const keys = {}; const setLever = v => { if (D.auto) { D.auto = false; say('Automat vypnut, řídíte vy'); } D.lever = Math.abs(v) < .04 ? 0 : clamp(v, -1, 1); if (!D.emerg || v > -.9) D.emerg = D.emerg && D.v > .1; };
const act = { door() { const r = D.toggleDoors(); if (r) say(r, 1, 2500); }, cam() { view = (view + 1) % 5; yaw = pitch = 0; fly = null; say(['Kabina', 'Pohled zvenku', 'Kamera u trati', 'Z okna vagonu', 'Letmo nad tratí'][view], 0, 1400); }, auto() { D.auto = !D.auto; if (D.auto) D.wasAuto = true; say(D.auto ? 'Řídí automat' : 'Řídíte vy', 0, 1800); }, pause() { paused = !paused; say(paused ? 'Pauza' : 'Pokračujeme', 0, paused ? 1e9 : 900); }, brake() { D.auto = false; D.emerg = true; D.lever = -1; say('Rychlobrzda', 1, 1500); } };
addEventListener('keydown', e => { if (state !== 'run' || e.ctrlKey || e.metaKey) return; const k = e.code; keys[k] = 1; if (k === 'KeyH') horn = true; if (e.repeat) { if (k.startsWith('Arrow') || k === 'Space') e.preventDefault(); return; } const m = { KeyD: 'door', KeyC: 'cam', KeyA: 'auto', KeyP: 'pause', Space: 'brake' }[k]; if (m) act[m](); if (m || k.startsWith('Arrow')) e.preventDefault(); if (k === 'KeyX') setLever(0); });
addEventListener('keyup', e => { keys[e.code] = 0; if (e.code === 'KeyH') horn = false; }); addEventListener('blur', () => { for (const k in keys) keys[k] = 0; horn = false; });
for (const [id, a] of [['bDoor', 'door'], ['bCam', 'cam'], ['bAuto', 'auto'], ['bPause', 'pause'], ['brk', 'brake']]) $('#' + id).onclick = e => { act[a](); e.currentTarget.blur(); };
$('#bHorn').onpointerdown = () => horn = true; for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => horn = false);
{ const L = $('#lev'), mv = e => { const r = L.getBoundingClientRect(); setLever(1 - 2 * clamp((e.clientY - r.top - 14) / (r.height - 28), 0, 1)); }; L.onpointerdown = e => { L.setPointerCapture(e.pointerId); mv(e); }; L.onpointermove = e => { if (L.hasPointerCapture(e.pointerId)) mv(e); }; }
{ const c = $('#c'), pt = new Map(); let pd = 0; c.onpointerdown = e => { pt.set(e.pointerId, [e.clientX, e.clientY]); c.setPointerCapture(e.pointerId); pd = 0; }; c.onpointermove = e => { const p = pt.get(e.pointerId); if (!p) return; if (pt.size === 1) { yaw -= (e.clientX - p[0]) * .004 * (view === 0 || view === 3 ? -1 : 1); pitch -= (e.clientY - p[1]) * .003 * (view === 0 || view === 3 ? -1 : 1); if (view === 0 || view === 3) pitch = clamp(pitch, -1, 1); else pitch = clamp(pitch, -1.3, .4); } pt.set(e.pointerId, [e.clientX, e.clientY]); if (pt.size === 2) { const [a, b] = [...pt.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pd) zoom = clamp(zoom * pd / d, 9, 90); pd = d; } }; c.onpointerup = c.onpointercancel = e => pt.delete(e.pointerId); c.addEventListener('wheel', e => { zoom = clamp(zoom * Math.exp(e.deltaY * .001), 9, 90); e.preventDefault(); }, { passive: false }); }
for (const [id, key] of [['mDir', 'dir'], ['mSky', 'sky'], ['mAuto', 'auto'], ['mQ', 'q']]) { const s = $('#' + id), upd = () => { for (const b of s.children) b.setAttribute('aria-pressed', b.dataset.v === String(opt[key])); }; upd(); s.onclick = e => { const b = e.target.closest('button'); if (!b) return; opt[key] = b.dataset.v; upd(); if (key === 'sky') setSky(); if (key === 'q') setQ(); }; }
function start() { newRun(); state = 'run'; paused = false; view = 0; yaw = pitch = 0; D.wasAuto = D.auto; $('#menu').hidden = true; $('#end').hidden = true; $('#hud').hidden = false; W.lx = 0; place(true); audio(); say(D.auto ? 'Veze vás automat. Klávesou C měníte pohled.' : phone ? 'Cestující nastupují. Pak zavřete dveře a posuňte páku nahoru.' : 'Cestující nastupují. Pak zavřete dveře (D) a přidejte (W).', 0, 6500); }
$('#go').onclick = () => { const b = $('#go'); b.textContent = 'Připravuji nádraží…'; audio(); newRun(); W.lx = 0; place(true); const f = () => { W.work(60); if (W.jobs.length) setTimeout(f); else start(); }; state = 'prep'; setTimeout(f, 30); }; $('#again').onclick = () => { $('#end').hidden = true; $('#hud').hidden = true; $('#menu').hidden = false; state = 'menu'; $('#go').textContent = 'Vyjet'; demo(); W.lx = 0; place(true); };

// ---------- smyčka ----------
let last = 0; function crossings(now, dt) { for (const x of W.crossings) { const d = (x.s - D.s) * D.dir, near = d > -LEN - 12 && d < Math.max(140, D.v * 28) && state !== 'prep'; x.on = near; x.closed = clamp(x.closed + (near ? 1 : -1) * dt / 5, 0, 1); if (x.lamps) { const f = near && Math.floor(now / 500) % 2; x.lamps.forEach((l, i) => l.material.color.set(near && (i % 2 === f) ? 0xff2a18 : 0x3a0d0a)); x.arms.forEach(a => a.rotation.z = (1 - x.closed) * 1.45); } } }
function people() { for (const s of W.D.stations) { if (!s.meshes) continue; const cur = D.phase === 'stop' && D.stops[D.k].ref === s, f = cur ? clamp((D.board - 3) / (D.boardT - 5), 0, 1) : s.done ? 1 : 0; const lastS = D.stops[D.stops.length - 1].ref === s; s.meshes.forEach((m, i) => { m.userData.off = !lastS && i < f * s.meshes.length; if (m.userData.off) m.visible = false; }); } }
function frame(dt, now) {
  if (state === 'menu' && W) { D.step(dt); if (D.k > 3) { demo(); W.lx = 0; } }
  if (state === 'run' && !paused) { const dl = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0); if (dl) setLever(D.lever + dl * dt * .8); const s0 = D.s; let r = dt; while (r > 0) { D.step(Math.min(r, .05)); r -= .05; } setSignals(); checkSignals(s0); }
  place(); W.work(state === 'run' ? 5 : 12); camera(dt, now); W.uCam.value.copy(cam.position); W.uT.value = skyU.t.value = now / 1000; W.lod(cam.position); people(); crossings(now, dt);
  const f = view === 1 || view === 4 || state === 'menu' ? W.at(D.s - D.dir * 30) : cam.position.clone().addScaledVector(cam.getWorldDirection(look), 55), sn = 190 / 2048 * 8; sun.target.position.set(Math.round(f.x / sn) * sn, Math.round(f.y / sn) * sn, Math.round(f.z / sn) * sn); sun.position.copy(sun.target.position).addScaledVector(sunDir, 320); sound(); if (state === 'run') hud(now); ren.render(scene, cam);
}
function loop(now) { requestAnimationFrame(loop); const dt = Math.min(.1, (now - last) / 1000 || .016); last = now; frame(dt, now); }
boot().catch(e => { console.error(e); $('#go').textContent = 'Krajinu se nepodařilo načíst'; $('#bar').hidden = true; });

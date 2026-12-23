// Svět: terén, budovy, stromy, silnice, koleje a trakční vedení z otevřených dat.
import * as THREE from './three.module.min.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

async function inflate(b64) {
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i);
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
}
async function heights(b64, n) { // rozdílově kódované výšky po 2 cm
  const d = new Int16Array(await inflate(b64)), h = new Float32Array(d.length), w = n;
  let row = 0;
  for (let j = 0; j * w < d.length; j++) { row += d[j * w]; let v = row; h[j * w] = v / 50; for (let i = 1; i < w; i++) { v += d[j * w + i]; h[j * w + i] = v / 50; } }
  return h;
}

// ---------- skládání geometrie ----------
export class Geo {
  constructor(uv = false) { this.p = []; this.n = []; this.c = []; this.u = uv ? [] : null; }
  tri(a, b, c, col, ua, ub, uc) {
    const x1 = b.x - a.x, y1 = b.y - a.y, z1 = b.z - a.z, x2 = c.x - a.x, y2 = c.y - a.y, z2 = c.z - a.z;
    let nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let i = 0; i < 3; i++) { this.n.push(nx, ny, nz); this.c.push(col.r, col.g, col.b); }
    if (this.u) this.u.push(...(ua || [0, 0]), ...(ub || [0, 0]), ...(uc || [0, 0]));
  }
  quad(a, b, c, d, col, ua, ub, uc, ud) { this.tri(a, b, c, col, ua, ub, uc); this.tri(a, c, d, col, ua, uc, ud); }
  // kvádr: střed, osy x (vpravo), y (nahoru), z a poloviční rozměry
  box(o, X, Y, Z, hx, hy, hz, col, bottom = true) {
    const q = (a, b, c) => V(o.x + X.x * a * hx + Y.x * b * hy + Z.x * c * hz, o.y + X.y * a * hx + Y.y * b * hy + Z.y * c * hz, o.z + X.z * a * hx + Y.z * b * hy + Z.z * c * hz);
    const v = [q(-1, -1, -1), q(1, -1, -1), q(1, 1, -1), q(-1, 1, -1), q(-1, -1, 1), q(1, -1, 1), q(1, 1, 1), q(-1, 1, 1)];
    this.quad(v[4], v[5], v[6], v[7], col); this.quad(v[1], v[0], v[3], v[2], col); this.quad(v[5], v[1], v[2], v[6], col); this.quad(v[0], v[4], v[7], v[3], col); this.quad(v[7], v[6], v[2], v[3], col);
    if (bottom) this.quad(v[0], v[1], v[5], v[4], col);
  }
  beam(a, b, r, col) { // tenký hranol mezi dvěma body
    const Z = b.clone().sub(a), l = Z.length(); if (l < 1e-3) return; Z.divideScalar(l);
    const X = Math.abs(Z.y) > .95 ? V(1, 0, 0) : V(0, 1, 0).cross(Z).normalize(), Y = Z.clone().cross(X).normalize(); X.copy(Y).cross(Z);
    this.box(a.clone().add(b).multiplyScalar(.5), X, Y, Z, r, r, l / 2, col);
  }
  get empty() { return !this.p.length; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.u) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.computeBoundingSphere(); return g;
  }
}
export const C = h => new THREE.Color(h);
const UP = V(0, 1, 0);

// ---------- textury kreslené v prohlížeči ----------
export function canvas(w, h, f) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; }
export function tex(c, rep = true, aniso = 8) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; return t; }
function noiseTile(n, base, amp, seed, dots) {
  const r = rng(seed);
  return canvas(n, n, g => {
    g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, n, n);
    for (let i = 0; i < dots; i++) {
      const x = r() * n, y = r() * n, s = .6 + r() * 2.2, v = (r() - .5) * 2 * amp, c = base.map(b => clamp(b + v, 0, 255) | 0);
      g.fillStyle = `rgba(${c},.55)`; for (const dx of [0, -n, n]) for (const dy of [0, -n, n]) if (x + dx > -4 && x + dx < n + 4 && y + dy > -4 && y + dy < n + 4) g.fillRect(x + dx, y + dy, s, s);
    }
  });
}
function facade(kind) {
  const r = rng(kind + 5);
  return tex(canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(90,80,70,${r() * .05})`; g.fillRect(r() * w, r() * h, 3, 3); }
    const win = (x, y, a, b) => {
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x - 5, y - 4, a + 12, b + 12); g.fillStyle = '#f4f2ec'; g.fillRect(x - 4, y - 4, a + 8, b + 8);
      const q = g.createLinearGradient(0, y, 0, y + b); q.addColorStop(0, '#5b6f7e'); q.addColorStop(.5, '#36434d'); q.addColorStop(1, '#222b32'); g.fillStyle = q; g.fillRect(x, y, a, b);
      g.fillStyle = '#efede6'; g.fillRect(x + a / 2 - 2, y, 4, b);
    };
    if (kind === 1) win(82, 74, 92, 104);
    if (kind === 2) { g.fillStyle = 'rgba(0,0,0,.13)'; g.fillRect(0, 0, w, 4); g.fillRect(0, 0, 3, h); win(36, 66, 184, 112); }
    if (kind === 3) { for (let x = 0; x < w; x += 16) { g.fillStyle = 'rgba(0,0,0,.05)'; g.fillRect(x, 0, 5, h); g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(x + 5, 0, 3, h); } }
    if (kind === 4) { g.fillStyle = '#3d5564'; g.fillRect(0, 60, w, 130); g.fillStyle = '#dfe3e4'; for (let x = 0; x < w; x += 64) g.fillRect(x, 60, 6, 130); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(0, 60, w, 50); }
    if (kind === 5) { g.fillStyle = '#3a4048'; g.beginPath(); g.roundRect(104, 40, 48, 170, [24, 24, 0, 0]); g.fill(); }
  }));
}
function treeAtlas() { // čtyři druhy: dva listnáče, keř, smrk
  const S = 256;
  return canvas(S * 4, S, g => {
    for (let k = 0; k < 4; k++) {
      const r = rng(k * 77 + 3), ox = k * S;
      const pal = [[92, 122, 52], [74, 108, 50], [104, 128, 66], [44, 76, 46]][k];
      const dab = (x, y, s, l) => { g.fillStyle = `rgb(${pal.map(v => clamp(v * l, 0, 255) | 0)})`; g.beginPath(); g.ellipse(ox + x, y, s, s * .7, r() * 3, 0, 7); g.fill(); };
      if (k !== 2) { g.fillStyle = '#4c4034'; g.beginPath(); g.moveTo(ox + 121, 256); g.lineTo(ox + 125, 120); g.lineTo(ox + 131, 120); g.lineTo(ox + 136, 256); g.fill(); }
      if (k === 3) {
        for (let y = 6; y < 236; y += 2.2) { const w = 6 + (y / 236) * 66 * (0.82 + .18 * Math.sin(y * .55)); for (let i = 0; i < 9; i++) { const x = (r() * 2 - 1) * w; dab(128 + x, y + Math.abs(x) * .22 + r() * 5, 3 + r() * 4, .55 + .5 * (.5 - x / w * .4) + r() * .3 - (y / 236) * .15); } }
      } else {
        const blobs = []; const n = k === 2 ? 7 : 13;
        for (let i = 0; i < n; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * (k === 2 ? 62 : 58); blobs.push([128 + Math.cos(a) * d * (k === 1 ? .8 : 1.1), (k === 2 ? 178 : k === 1 ? 94 : 102) + Math.sin(a) * d * (k === 2 ? .7 : k === 1 ? 1.15 : .95), 26 + r() * 20]); }
        blobs.sort((a, b) => b[1] - a[1]);
        for (const [bx, by, br] of blobs) for (let i = 0; i < 260; i++) {
          const a = r() * 6.28, d = Math.sqrt(r()) * br, x = Math.cos(a) * d, y = Math.sin(a) * d; const l = .72 - y / br * .33 - x / br * .16 + (r() - .5) * .34 - (by - 60) / 700;
          if (by + y < 254) dab(clamp(bx + x, 6, 250), Math.max(5, by + y), 2 + r() * 3.4, l);
        }
      }
    }
  });
}

// ---------- svět ----------
export class World {
  constructor(D, scene, q) {
    Object.assign(this, { D: D.meta, land: D.land, roads: D.roads, blds: D.buildings, img: D.img, scene, q });
    this.X0 = D.meta.box[0]; this.Z0 = D.meta.box[1]; this.T = D.meta.T; this.nx = (D.meta.box[2] - this.X0) / this.T; this.nz = (D.meta.box[3] - this.Z0) / this.T;
    this.R = D.meta.route.map(a => a.map(v => v / 100)); this.step = D.meta.step; this.len = this.step * (this.R.length - 1);
    this.tan = this.R.map((_, i) => { const a = this.R[Math.max(0, i - 1)], b = this.R[Math.min(this.R.length - 1, i + 1)]; return V(b[0] - a[0], b[1] === undefined ? 0 : b[2] - a[2], b[1] - a[1]).normalize(); });
    this.uCam = { value: V(0, 0, 0) }; this.uSun = { value: V(0, 1, 0) }; this.uSky = { value: C('#9fb9cf') }; this.uT = { value: 0 };
    this.tiles = new Map(); this.chunks = []; this.jobs = []; this.crossings = []; this.signals = [];
  }
  // bod na trati: s = staničení, lat = odsazení doleva, h = výška nad temenem kolejnice
  at(s, lat = 0, h = 0, out = V(0, 0, 0)) {
    const f = clamp(s / this.step, 0, this.R.length - 1.001), i = f | 0, t = f - i, a = this.R[i], b = this.R[i + 1], T = this.dirAt(s, _t);
    const l = Math.hypot(T.x, T.z); return out.set(a[0] + (b[0] - a[0]) * t + T.z / l * lat, a[2] + (b[2] - a[2]) * t + h, a[1] + (b[1] - a[1]) * t - T.x / l * lat);
  }
  dirAt(s, out = V(0, 0, 0)) { const f = clamp(s / this.step, 0, this.R.length - 1.001), i = f | 0; return out.copy(this.tan[i]).lerp(this.tan[i + 1], f - i).normalize(); }
  frame(s, lat, h) { const Z = this.dirAt(s), X = V(0, 1, 0).cross(Z).normalize(), Y = Z.clone().cross(X); return { o: this.at(s, lat, h), X, Y, Z }; } // X = vlevo
  grade(s) { return this.dirAt(s, _t).y; }

  async init(progress) {
    const D = this.D;
    this.farN = this.nx * 8 + 1; this.farH = await heights(D.far, this.farN);
    const keys = Object.keys(D.tiles); let k = 0;
    for (const key of keys) { const t = D.tiles[key]; t.H = await heights(t.h, t.n + 1); delete t.h; if (t.t) { t.M = new Uint8Array(await inflate(t.t)); delete t.t; } if (++k % 30 === 0) progress(k / keys.length); }
    this.index(); this.materials(); this.buildFar(await inflate(D.farTrees)); this.buildChunks();
  }
  index() { // rozdělení objektů do dlaždic
    const put = (name, pts, o, pad) => {
      let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < pts.length; i += 2) { a = Math.min(a, pts[i]); c = Math.max(c, pts[i]); b = Math.min(b, pts[i + 1]); d = Math.max(d, pts[i + 1]); }
      const f = (v, o) => Math.floor((v / 10 - o) / this.T);
      for (let i = f(a - pad, this.X0); i <= f(c + pad, this.X0); i++) for (let j = f(b - pad, this.Z0); j <= f(d + pad, this.Z0); j++) { const t = this.D.tiles[i + '_' + j]; if (t) (t[name] ||= []).push(o); }
    };
    for (const l of this.land) put('land', l[3], l, 0); for (const r of this.roads) put('road', r[2], r, 60); for (const s of this.D.streams) put('stream', s[1], s, 30);
    this.farB = [];
    for (const b of this.blds) { const i = Math.floor((b[3][0] / 10 - this.X0) / this.T), j = Math.floor((b[3][1] / 10 - this.Z0) / this.T), t = this.D.tiles[i + '_' + j]; if (b[5] > 1050 || !t) this.farB.push(b); else (t.bld ||= []).push(b); }
    this.tracksDm = this.D.tracks.map(t => { const o = []; for (let i = 0; i < t.length; i += 3) o.push(t[i] / 10, t[i + 1] / 10); return o; }); this.tracksDm.push(this.R.flatMap(a => [a[0] * 10, a[1] * 10]));
    for (const t of this.tracksDm) put('rail', t, t, 40);
  }
  height(x, z) {
    const i = Math.floor((x - this.X0) / this.T), j = Math.floor((z - this.Z0) / this.T), t = this.D.tiles[i + '_' + j]; let H, n, u, v;
    if (t) { H = t.H; n = t.n; u = (x - this.X0 - i * this.T) / this.T * n; v = (z - this.Z0 - j * this.T) / this.T * n; n++; } else { H = this.farH; n = this.farN; u = clamp((x - this.X0) / 64, 0, n - 1.01); v = clamp((z - this.Z0) / 64, 0, this.nz * 8 - .01); }
    const a = Math.min(u | 0, n - 2), b = v | 0, p = u - a, q = v - b, k = b * n + a, k2 = Math.min(k + n, H.length - 2);
    return (H[k] * (1 - p) + H[k + 1] * p) * (1 - q) + (H[k2] * (1 - p) + H[k2 + 1] * p) * q;
  }
  materials() {
    const M = this.M = {}, L = o => new THREE.MeshLambertMaterial(o);
    const grain = tex(noiseTile(256, [128, 128, 128], 100, 4, 26000)); grain.colorSpace = THREE.NoColorSpace; M.grain = grain;
    this.ground = map => {
      const m = L({ map }); m.onBeforeCompile = s => {
        s.uniforms.gr = { value: grain }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=position;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;uniform sampler2D gr;').replace('#include <map_fragment>', `#include <map_fragment>
          float dst=length(vViewPosition);float g1=texture2D(gr,vL.xz/8.).r,g2=texture2D(gr,vL.zx/51.2).r,g3=texture2D(gr,vL.xz/2.).r;
          float d=1.+(g1-.5)*1.1*smoothstep(260.,20.,dst)+(g2-.5)*.7*smoothstep(1500.,150.,dst)+(g3-.5)*.9*smoothstep(45.,4.,dst);diffuseColor.rgb*=d;`).replace('#include <common>', '#include <common>');
      }; m.customProgramCacheKey = () => 'ground'; return m;
    };
    M.wall = [0, 1, 2, 3, 4, 5].map(k => L({ map: facade(k), vertexColors: true }));
    M.roof = L({ vertexColors: true, map: tex(canvas(128, 128, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 16) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, y, w, 3); for (let x = (y / 16 % 2) * 8; x < w; x += 16) { g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(x, y, 2, 16); } } })) });
    M.plain = L({ vertexColors: true }); M.steel = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, specular: 0x555555 });
    M.ballast = L({ vertexColors: true, map: tex(canvas(256, 256, (g, w, h) => {
      g.drawImage(noiseTile(256, [142, 132, 122], 95, 9, 9000), 0, 0);
      for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(176,170,160,.9)'; g.fillRect(34, i * 64 + 20, 188, 26); g.fillStyle = 'rgba(60,50,42,.5)'; g.fillRect(34, i * 64 + 46, 188, 4); }
      g.fillStyle = 'rgba(96,64,44,.35)'; g.fillRect(64, 0, 26, h); g.fillRect(166, 0, 26, h);
    }), true, 16) });
    M.pave = L({ vertexColors: true, map: tex(canvas(128, 128, (g, w, h) => { g.fillStyle = '#d6d2ca'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(70,64,56,.4)'; for (let x = 0; x <= w; x += 32) { g.strokeRect(x, -2, 32, h + 4); g.strokeRect(-2, x, w + 4, 32); } })) });
    M.wire = new THREE.LineBasicMaterial({ color: 0x2b2a28, transparent: true, opacity: .8 });
    M.water = new THREE.MeshPhongMaterial({ color: 0x2f4a4d, specular: 0x99aabb, shininess: 90, side: THREE.DoubleSide });
    M.water.onBeforeCompile = s => {
      s.uniforms.uT = this.uT; s.uniforms.uSky = this.uSky; s.uniforms.gr = { value: grain };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;uniform float uT;uniform vec3 uSky;uniform sampler2D gr;').replace('#include <opaque_fragment>', `
        float a=texture2D(gr,mod(vW.xz,512.)/16.+uT*.012).r+texture2D(gr,mod(vW.zx,512.)/9.-uT*.017).r-1.;vec3 vv=normalize(cameraPosition-vW);
        float fr=.1+.8*pow(1.-clamp(vv.y+a*.12,0.,1.),3.);outgoingLight=mix(outgoingLight,uSky*vec3(.5,.56,.6),clamp(fr,0.,.85));\n#include <opaque_fragment>`);
    };
    // stromy: čtverce natočené ke kameře
    const atlas = tex(treeAtlas(), false, 4);
    const bill = (m, face, key) => {
      m.onBeforeCompile = s => {
        s.uniforms.uF = face; s.uniforms.uC = this.uCam; s.uniforms.uT = this.uT;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iP;attribute vec4 iS;uniform vec3 uF;uniform vec3 uC;uniform float uT;varying float vS;')
          .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv=vec2((uv.x*.98+.01+iS.x)*.25,uv.y);\n#endif\nvS=iS.w;')
          .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normalize(vec3(0.,1.,0.));')
          .replace('#include <begin_vertex>', `vec3 w0=modelMatrix[3].xyz+iP.xyz;vec2 dd=normalize(uF.xz-w0.xz);
            float hide=(iS.z>0.&&distance(uC.xz,w0.xz)<iS.z)?0.:1.;
            vec3 transformed=iP.xyz+vec3(dd.y,0.,-dd.x)*position.x*iS.y*hide+vec3(0.,position.y*iP.w*hide,0.);transformed.x+=sin(uT*1.3+w0.x*.3)*.05*position.y*position.y;`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vS;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=vS;');
      }; m.customProgramCacheKey = () => key; return m;
    };
    M.tree = bill(L({ map: atlas, alphaTest: .4, side: THREE.DoubleSide }), this.uCam, 'tree');
    M.treeD = bill(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlas, alphaTest: .4, side: THREE.DoubleSide }), this.uSun, 'treeD');
    M.sent = new THREE.Texture(this.img); M.sent.colorSpace = THREE.SRGBColorSpace; M.sent.anisotropy = 8; M.sent.needsUpdate = true;
  }
  treeMesh(list, r) { // [x,y,z,výška, druh,šířka,skrýt do,jas]
    const q = new THREE.PlaneGeometry(1, 1); q.translate(0, .5, 0); const g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.attributes.position = q.attributes.position; g.attributes.uv = q.attributes.uv; g.attributes.normal = q.attributes.normal;
    const n = list.length / 8, a = new Float32Array(n * 4), b = new Float32Array(n * 4); for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { a[i * 4 + k] = list[i * 8 + k]; b[i * 4 + k] = list[i * 8 + 4 + k]; }
    g.setAttribute('iP', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iS', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = n; g.boundingSphere = r; const m = new THREE.Mesh(g, this.M.tree); m.customDepthMaterial = this.M.treeD; return m;
  }
  buildFar(ft) {
    const n = this.farN, m = this.nz * 8 + 1, g = this.farG = new THREE.BufferGeometry(), p = new Float32Array(n * m * 3), u = new Float32Array(n * m * 2), N = new Float32Array(n * m * 3), H = this.farH;
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i; p.set([i * 64, H[k], j * 64], k * 3); u.set([i / (n - 1), 1 - j / (m - 1)], k * 2);
      const a = H[j * n + Math.min(n - 1, i + 1)] - H[j * n + Math.max(0, i - 1)], b = H[Math.min(m - 1, j + 1) * n + i] - H[Math.max(0, j - 1) * n + i], l = Math.hypot(a, 128, b); N.set([-a / l, 128 / l, -b / l], k * 3);
    }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    this.farI = new Uint32Array(this.nx * this.nz * 384); g.setIndex(new THREE.BufferAttribute(this.farI, 1)); this.far = new THREE.Mesh(g, this.ground(this.M.sent)); this.far.position.set(this.X0, 0, this.Z0); this.far.frustumCulled = false; this.far.receiveShadow = true; this.scene.add(this.far); this.refreshFar();
    // vzdálené lesy
    const a = new Uint8Array(ft), [w, h] = this.D.farTreeSize, r = rng(3), parts = new Map();
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const t = a[j * w + i]; if (!t) continue; const key = (i >> 6) + '_' + (j >> 6); let l = parts.get(key); if (!l) parts.set(key, l = { x: this.X0 + ((i >> 6) * 64 + 32) * 32, z: this.Z0 + ((j >> 6) * 64 + 32) * 32, l: [] });
      for (let k = 0; k < 2; k++) { const x = this.X0 + (i + r()) * 32, z = this.Z0 + (j + r()) * 32; l.l.push(x - l.x, this.height(x, z) - 1.5, z - l.z, 13 + r() * 7, t === 2 ? 3 : r() * 2 | 0, 22 + r() * 8, 960, .85 + r() * .25); } }
    for (const { x, z, l } of parts.values()) { const m = this.treeMesh(l, new THREE.Sphere(V(0, 250, 0), 1600)); m.position.set(x, 0, z); this.scene.add(m); }
    const fb = new THREE.Group(); this.buildings(this.farB, 0, 0, fb); this.scene.add(fb);
    // vodní hladiny
    const wg = new Map();
    for (const [pt, zs, holes] of this.D.water) { const k = Math.floor(pt[0] / 20480) + '_' + Math.floor(pt[1] / 20480); let G = wg.get(k); if (!G) { G = new Geo(); G.ox = Math.floor(pt[0] / 20480) * 2048; G.oz = Math.floor(pt[1] / 20480) * 2048; wg.set(k, G); }
      const cnt = [], hs = holes.map(h => { const o = []; for (let i = 0; i < h.length; i += 2) o.push(new THREE.Vector2(h[i] / 10, h[i + 1] / 10)); return o; }); for (let i = 0; i < pt.length; i += 2) cnt.push(new THREE.Vector2(pt[i] / 10, pt[i + 1] / 10)); const all = cnt.concat(...hs);
      for (const t of THREE.ShapeUtils.triangulateShape(cnt, hs)) { const v = t.map(i => V(all[i].x - G.ox, (zs[i] ?? zs[0]) / 100, all[i].y - G.oz)); if ((v[1].x - v[0].x) * (v[2].z - v[0].z) - (v[1].z - v[0].z) * (v[2].x - v[0].x) > 0) v.reverse(); G.tri(...v, C('#fff')); } }
    for (const G of wg.values()) { const m = new THREE.Mesh(G.build(), this.M.water); m.position.set(G.ox, 0, G.oz); this.scene.add(m); }
  }
  refreshFar() {
    const I = this.farI, n = this.farN; let o = 0;
    for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) { if (this.tiles.get(i + '_' + j)?.ready) continue; for (let b = 0; b < 8; b++) for (let a = 0; a < 8; a++) { const k = (j * 8 + b) * n + i * 8 + a; I[o++] = k; I[o++] = k + n; I[o++] = k + 1; I[o++] = k + 1; I[o++] = k + n; I[o++] = k + n + 1; } }
    this.farG.setDrawRange(0, o); this.farG.index.needsUpdate = true;
  }

  // ---------- povrch dlaždice ----------
  paint(t, x0, z0, px) {
    const S = px / this.T, D = this.D;
    return canvas(px, px, g => {
      const iw = this.img.width / (D.box[2] - D.box[0]), ih = this.img.height / (D.box[3] - D.box[1]); g.imageSmoothingQuality = 'high';
      const m = 20; g.drawImage(this.img, (x0 - m - this.X0) * iw, (z0 - m - this.Z0) * ih, (this.T + 2 * m) * iw, (this.T + 2 * m) * ih, -m * S, -m * S, px + 2 * m * S, px + 2 * m * S);
      g.setTransform(S / 10, 0, 0, S / 10, -x0 * S, -z0 * S); // dále kreslíme v decimetrech
      const poly = p => { g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); };
      for (const [k, al, col, p, holes] of t.land || []) {
        g.beginPath(); poly(p); g.closePath(); for (const h of holes) { poly(h); g.closePath(); }
        if (col) { g.globalAlpha = k === 3 || k === 5 ? al * .4 : al; g.fillStyle = `rgb(${col})`; g.fill('evenodd'); }
        const over = { 2: ['#7f9a4a', .16], 3: ['#7d9150', .3], 4: ['#6c9a4c', .55], 5: ['#a8a59c', .22], 6: ['#8b8072', .45], 7: ['#3d5228', .22], 8: ['#b9a47e', .4] }[k];
        if (over) { g.globalAlpha = over[1]; g.fillStyle = over[0]; g.fill('evenodd'); }
        if (k === 1) { // řádky na poli podél nejdelší hrany
          let b = 0, an = 0; for (let i = 0; i + 3 < p.length; i += 2) { const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], l = dx * dx + dy * dy; if (l > b) { b = l; an = Math.atan2(dy, dx); } }
          const pt = g.createPattern(this.rows ||= canvas(8, 96, q => { for (let y = 0; y < 96; y += 6) { q.fillStyle = y % 12 ? 'rgba(20,24,8,.30)' : 'rgba(255,248,214,.18)'; q.fillRect(0, y, 8, 3); } q.fillStyle = 'rgba(96,76,50,.55)'; q.fillRect(0, 40, 8, 3); q.fillRect(0, 52, 8, 3); }), 'repeat'); pt.setTransform(new DOMMatrix().rotate(an * 57.2958).scale(2)); g.globalAlpha = .38; g.fillStyle = pt; g.fill('evenodd');
        }
      }
      g.lineJoin = g.lineCap = 'round'; const line = (p, w, c, a = 1) => { g.globalAlpha = a; g.strokeStyle = c; g.lineWidth = w; g.beginPath(); poly(p); g.stroke(); };
      for (const [w, p] of t.stream || []) { line(p, w + 40, '#566b34', .5); line(p, w, '#34474a', .9); }
      if (t.M) this.eachTree(t, x0, z0, (x, z, k) => { g.globalAlpha = .3; g.fillStyle = '#1f2a14'; g.beginPath(); g.arc(x * 10, z * 10, k === 2 ? 16 : 46, 0, 7); g.fill(); });
      const road = [...(t.road || [])].sort((a, b) => b[0] - a[0]);
      for (const [k, w, p] of road) if (k < 5) line(p, w + (k < 3 ? 16 : 9), k < 3 ? '#8f8a74' : '#8a866f', .75);
      for (const [k, w, p] of road) {
        if (k === 5) { line(p, 26, '#8d7c5c', .55); g.setLineDash([]); line(p, 9, '#7f8a4c', .6); } else if (k === 6) line(p, 12, '#a08c68', .8); else if (k === 7) line(p, w, '#a9a59d', .95); else line(p, w, k === 4 ? '#807d78' : k === 3 ? '#74726f' : '#66666a', 1);
        if (k < 3) { g.lineCap = 'butt'; g.setLineDash([30, 45]); line(p, 1.6, '#e9e7df', .9); g.setLineDash([]); g.lineCap = 'round'; }
      }
      for (const p of t.rail || []) line(p, 62, '#8c8171', .8); for (const p of t.rail || []) line(p, 44, '#7d7265', .9);
      g.globalAlpha = .28; g.strokeStyle = '#4a463c'; g.lineWidth = 22; for (const b of t.bld || []) { g.beginPath(); poly(b[3]); g.closePath(); g.stroke(); }
    });
  }
  eachTree(t, x0, z0, f) { const r = rng(x0 * 31 + z0 * 17), M = t.M; for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) { const k = M[j * 16 + (i >> 2)] >> ((i & 3) * 2) & 3, a = r(), b = r(); if (k) f(x0 + (i + .12 + a * .76) * 8, z0 + (j + .12 + b * .76) * 8, k, a, b); } }
  *tileJob(key) {
    const t = this.D.tiles[key], [i, j] = key.split('_').map(Number), T = this.T, x0 = this.X0 + i * T, z0 = this.Z0 + j * T, G = new THREE.Group(), e = this.tiles.get(key); e.group = G; G.position.set(x0, 0, z0);
    const n = t.n, w = n + 1, sk = 4 * n, vn = w * w + sk, P = new Float32Array(vn * 3), U = new Float32Array(vn * 2), N = new Float32Array(vn * 3), H = t.H, d = T / n;
    const h = (a, b) => a < 0 || b < 0 || a > n || b > n ? this.height(x0 + a * d, z0 + b * d) : H[b * w + a];
    for (let b = 0; b < w; b++) for (let a = 0; a < w; a++) { const k = b * w + a; P[k * 3] = a * d; P[k * 3 + 1] = H[k]; P[k * 3 + 2] = b * d; U[k * 2] = a / n; U[k * 2 + 1] = 1 - b / n; const nx = h(a - 1, b) - h(a + 1, b), nz = h(a, b - 1) - h(a, b + 1), l = Math.hypot(nx, 2 * d, nz); N[k * 3] = nx / l; N[k * 3 + 1] = 2 * d / l; N[k * 3 + 2] = nz / l; }
    const I = []; for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const k = b * w + a; I.push(k, k + w, k + 1, k + 1, k + w, k + w + 1); }
    const rim = []; for (let a = 0; a < n; a++) rim.push(a); for (let b = 0; b < n; b++) rim.push(b * w + n); for (let a = n; a > 0; a--) rim.push(n * w + a); for (let b = n; b > 0; b--) rim.push(b * w);
    rim.forEach((k, q) => { const s = w * w + q; P.set([P[k * 3], P[k * 3 + 1] - 7, P[k * 3 + 2]], s * 3); U.set([U[k * 2], U[k * 2 + 1]], s * 2); N.set([0, 1, 0], s * 3); const k2 = rim[(q + 1) % sk], s2 = w * w + (q + 1) % sk; I.push(k, k2, s, k2, s2, s); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(I), 1)); yield;
    const cv = this.paint(t, x0, z0, n === 128 ? this.q.px : this.q.px / 2); yield;
    const tx = tex(cv, false, 16); const m = new THREE.Mesh(g, this.ground(tx)); m.receiveShadow = true; G.add(m);
    if (t.M) { const l = [], r = rng(i * 91 + j); this.eachTree(t, x0, z0, (x, z, k, a, b) => { const big = k === 2 ? 2 + a * 2.6 : k === 3 ? 13 + b * 9 : 8 + (a * 7 + b * 5); l.push(x - x0, this.height(x, z) - .25, z - z0, big, k === 2 ? 2 : k === 3 ? 3 : r() * 2 | 0, big * (k === 3 ? .62 : k === 2 ? 1.2 : .95), 0, .98 + r() * .5); });
      const tm = this.treeMesh(l, new THREE.Sphere(V(T / 2, H[0] + 8, T / 2), 390)); tm.castShadow = true; G.add(tm); } yield;
    if (t.bld) { yield* this.buildings(t.bld, x0, z0, G, true); }
    this.scene.add(G); e.ready = true; this.farDirty = true;
  }
  buildings(list, x0, z0, group, gen = false) { const it = this._bld(list, x0, z0, group); if (gen) return it; for (const _ of it); }
  *_bld(list, x0, z0, group) {
    const W = this.M.wall.map(() => new Geo(true)), RF = new Geo(true), cap = new Geo(); let cnt = 0;
    const wallP = { 0: ['#cfc6b4', '#b9ada0', '#d8cfbf', '#a89a88'], 1: ['#efe6d2', '#e9d9b0', '#f3efe6', '#dcc9a4', '#e6cdb4', '#d9dccb', '#cfd6d8', '#e8c9a0'], 2: ['#e6dfcd', '#d9c9a6', '#dcd9d2', '#cfd8d2', '#e3c7a5', '#d6b9a3'], 3: ['#c9cdd0', '#aeb8bf', '#d6d3c8', '#b8a896', '#9fb0bb'], 4: ['#dcdad2', '#cfc7b8', '#e2ddd0', '#c2c8cb'], 5: ['#efe3c4', '#f1ead8'] };
    const roofP = ['#a4553a', '#8f4a35', '#b0634a', '#7b4636', '#6a5148', '#8a5a48', '#5b5654', '#9c5a40'], flat = ['#8d8a85', '#77756f', '#a09c94', '#6e6f70'];
    for (const [kind, h10, rh10, p, rects] of list) {
      const n = p.length / 2, pts = [], r = rng(p[0] * 13 + p[1] * 7); let mn = 1e9, mean = 0; for (let i = 0; i < n; i++) { const x = p[2 * i] / 10, z = p[2 * i + 1] / 10, y = this.height(x, z); mn = Math.min(mn, y); mean += y / n; pts.push(V(x - x0, 0, z - z0)); }
      if (kind === 6) {
        const top = mean + Math.max(3.6, h10 / 10), q = pts.map(v => new THREE.Vector2(v.x, v.z)), c1 = C('#8f9aa0'), c2 = C('#d9dcda');
        for (const t of THREE.ShapeUtils.triangulateShape(q, [])) { const v = t.map(i => V(q[i].x, top, q[i].y)); if ((v[1].x - v[0].x) * (v[2].z - v[0].z) - (v[1].z - v[0].z) * (v[2].x - v[0].x) > 0) v.reverse(); cap.tri(...v, c1); cap.tri(...v.reverse().map(a => V(a.x, top - .3, a.z)), c2); }
        let ed = [0, 0]; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], l = Math.hypot(b.x - a.x, b.z - a.z); if (l > ed[0]) ed = [l, i]; cap.quad(V(a.x, top - .3, a.z), V(b.x, top - .3, b.z), V(b.x, top, b.z), V(a.x, top, a.z), c1); }
        const a = pts[ed[1]], b = pts[(ed[1] + 1) % n], o = pts.reduce((s, v) => s.add(v), V(0, 0, 0)).divideScalar(n), m = a.clone().add(b).multiplyScalar(.5), sh = o.sub(m); if (n > 8) sh.setLength(Math.min(2.5, sh.length()));
        for (let k = 6; k < Math.max(7, ed[0]); k += 12) { const p1 = a.clone().lerp(b, Math.min(.9, k / ed[0])).add(sh); cap.box(V(p1.x, (top + mn) / 2, p1.z), V(1, 0, 0), UP, V(0, 0, 1), .13, (top - mn) / 2, .13, C('#5d6a72')); } continue;
      }
      const pick = a => C(a[r() * a.length | 0]), wc = pick(wallP[kind]).multiplyScalar(.86 + r() * .16), rc = pick(rh10 ? roofP : flat), H = h10 / 10, rh = rh10 / 10, eave = mean + H - rh, y0 = mn - .6, fl = Math.max(1, Math.round((H - rh) / (kind === 5 ? 9 : kind === 3 ? 5 : 3))), G = W[kind];
      for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], l = Math.hypot(b.x - a.x, b.z - a.z); if (l < .1) continue; const u = kind === 3 || kind === 0 ? l / 4 : l < 2 ? .15 : Math.max(1, Math.round(l / (kind === 5 ? 5 : 3.2))), v0 = (y0 - mean) / (H - rh) * fl;
        G.quad(V(a.x, y0, a.z), V(b.x, y0, b.z), V(b.x, eave, b.z), V(a.x, eave, a.z), wc, [0, v0], [u, v0], [u, fl], [0, fl]); }
      if (!rects || rects.length > 1) { const q = pts.map(v => new THREE.Vector2(v.x, v.z)), top = eave + (rects ? .05 : 0); for (const t of THREE.ShapeUtils.triangulateShape(q, [])) { const v = t.map(i => V(q[i].x, top, q[i].y)); if ((v[1].x - v[0].x) * (v[2].z - v[0].z) - (v[1].z - v[0].z) * (v[2].x - v[0].x) > 0) v.reverse(); cap.tri(...v, rc); } }
      for (const [cx, cz, w10, d10, a] of rects || []) {
        const ca = Math.cos(a / 1000), sa = Math.sin(a / 1000), w = w10 / 20 + .35, d = d10 / 20 + .45, ry = eave + rh * (d10 / rects.reduce((m, q) => Math.max(m, q[3]), 0)), ey = eave - .18, X = V(ca, 0, -sa), Y = V(sa, 0, ca), o = V(cx / 10 - x0, 0, cz / 10 - z0);
        const q = (i, j, y) => V(o.x + X.x * i + Y.x * j, y, o.z + X.z * i + Y.z * j), A = q(-w, d, ey), B = q(w, d, ey), D = q(w, -d, ey), E = q(-w, -d, ey), r1 = q(-w, 0, ry), r2 = q(w, 0, ry), ul = w * 2 / 2.4, vl = Math.hypot(d, ry - ey) / 2.4;
        RF.quad(A, B, r2, r1, rc, [0, 0], [ul, 0], [ul, vl], [0, vl]); RF.quad(D, E, r1, r2, rc, [0, 0], [ul, 0], [ul, vl], [0, vl]);
        const wi = w - .35, di = d - .45, gy = ry - .12; W[0].tri(q(wi, di, eave - .1), q(wi, -di, eave - .1), q(wi, 0, gy), wc); W[0].tri(q(-wi, -di, eave - .1), q(-wi, di, eave - .1), q(-wi, 0, gy), wc);
        if (kind === 1 && r() < .7 && w > 4) cap.box(q(w * .35, d * .25, ry), X, UP, Y, .28, .9, .35, C('#8c5a48'), false);
      }
      if (kind === 5 && H > 18) { const o = pts.reduce((a, v) => a.add(v), V(0, 0, 0)).divideScalar(n), t = eave + rh; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, b = a + Math.PI / 4; cap.tri(V(o.x + 3 * Math.cos(b), t, o.z + 3 * Math.sin(b)), V(o.x + 3 * Math.cos(a), t, o.z + 3 * Math.sin(a)), V(o.x, t + 9, o.z), C('#5d7f74')); } }
      if (++cnt % 60 === 0) yield;
    }
    const add = (g, m) => { if (!g.empty) { const o = new THREE.Mesh(g.build(), m); o.castShadow = o.receiveShadow = true; group.add(o); } }; W.forEach((g, i) => add(g, this.M.wall[i])); add(RF, this.M.roof); add(cap, this.M.plain); yield;
  }

  // ---------- trať po úsecích ----------
  chunk(x, z, r, build) { this.chunks.push({ x, z, r, build, g: null }); }
  mesh(group, geo, mat, cast = true) { if (geo.empty) return; const m = new THREE.Mesh(geo.build(), mat); m.castShadow = cast; m.receiveShadow = true; group.add(m); return m; }
  railStrip(group, P, near = true) { // P: body [x,y,z] temena kolejnice v místních souřadnicích
    const B = new Geo(true), S = new Geo(), wh = C('#fff'), top = C('#b9bcc0'), side = C('#6b4a38'), n = P.length, L = []; let u = 0;
    for (let i = 0; i < n; i++) { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; L.push([-(b.z - a.z) / l, (b.x - a.x) / l]); }
    const at = (i, o, h) => V(P[i].x + L[i][0] * o, P[i].y + h, P[i].z + L[i][1] * o), mats = [];
    for (let i = 0; i + 1 < n; i++) {
      const d = P[i].distanceTo(P[i + 1]), u2 = u + d / 2.4, prof = [[2.9, -1.05, 0], [1.68, -.21, .17], [-1.68, -.21, .83], [-2.9, -1.05, 1]];
      for (let k = 0; k < 3; k++) { const a = prof[k], b = prof[k + 1], m = k === 1; B.quad(at(i, a[0], a[1]), at(i + 1, a[0], a[1]), at(i + 1, b[0], b[1]), at(i, b[0], b[1]), wh, [m ? .0 : a[2] * .02, u], [m ? .0 : a[2] * .02, u2], [m ? 1 : b[2] * .02 + .08, u2], [m ? 1 : b[2] * .02 + .08, u]); }
      for (const c of [.755, -.755]) { const q = (i, o, h) => at(i, c + o, h); S.quad(q(i, .036, 0), q(i + 1, .036, 0), q(i + 1, -.036, 0), q(i, -.036, 0), top); S.quad(q(i, .06, -.2), q(i + 1, .06, -.2), q(i + 1, .036, 0), q(i, .036, 0), side); S.quad(q(i, -.036, 0), q(i + 1, -.036, 0), q(i + 1, -.06, -.2), q(i, -.06, -.2), side); }
      if (near) for (let s = (.3 - (u * 2.4 % .6) + .6) % .6; s < d; s += .6) { const t = s / d, m = new THREE.Matrix4(), X = V(-L[i][0], 0, -L[i][1]), Z = P[i + 1].clone().sub(P[i]).normalize(); m.makeBasis(X, UP, Z); m.setPosition(P[i].x + (P[i + 1].x - P[i].x) * t, P[i].y + (P[i + 1].y - P[i].y) * t - .245, P[i].z + (P[i + 1].z - P[i].z) * t); mats.push(m); }
      u = u2;
    }
    this.mesh(group, B, this.M.ballast, false); this.mesh(group, S, this.M.steel, false);
    if (mats.length) { const im = new THREE.InstancedMesh(this.slGeo ||= new THREE.BoxGeometry(2.5, .16, .27), this.slMat ||= new THREE.MeshLambertMaterial({ color: 0xa9a297 }), mats.length); mats.forEach((m, i) => im.setMatrixAt(i, m)); im.computeBoundingSphere(); im.receiveShadow = true; im.userData.near = 260; group.add(im); }
  }
  buildChunks() {
    const D = this.D, grey = C('#8f9894'), dark = C('#5b625f'), conc = C('#bdb8ad');
    // hlavní kolej po 250 m se stožáry a vedením
    const per = 50;
    for (let i = 0; i < this.R.length - 1; i += per) {
      const j = Math.min(this.R.length - 1, i + per), m = this.R[(i + j) >> 1], s0 = i * this.step, s1 = j * this.step;
      this.chunk(m[0], m[1], 130, g => {
        g.position.set(m[0], 0, m[1]); const loc = (s, l, h) => this.at(s, l, h).sub(g.position); this.railStrip(g, this.R.slice(i, j + 1).map(a => V(a[0] - m[0], a[2], a[1] - m[1])));
        const K = new Geo(), wire = [];
        D.frames.forEach((f, fi) => {
          const [s, off, lo, hi] = f; if (s < s0 || s >= s1) return; const o = off.map(v => v / 10), { X, Z } = this.frame(s, 0, 0);
          const col = (l, hh) => { K.box(loc(s, l, hh / 2 - 1), X, UP, Z, .13, hh / 2 + 1, .15, grey, false); K.box(loc(s, l, -.75), X, UP, Z, .4, .45, .4, conc, false); };
          const zz = fi % 2 ? .22 : -.22;
          if (o.length === 1) {
            const st = D.stations.find(q => s > q.a - 15 && s < q.b + 15), sd = st ? -st.side : -1, l = sd * 3; col(l, 7.6);
            K.beam(loc(s, l, 6.95), loc(s, 0, 7.0), .035, dark); K.beam(loc(s, l, 5.9), loc(s, sd * .7, 6.95), .03, dark); K.beam(loc(s, sd * 2.2, 6.2), loc(s, zz, 5.62), .02, dark);
          } else {
            const a = lo / 10, b = hi / 10; col(a, 7.9); col(b, 7.9); for (const h of [7.35, 7.95]) K.beam(loc(s, a, h), loc(s, b, h), .06, grey); const nn = Math.max(2, Math.round((b - a) / 1.2)); for (let k = 0; k < nn; k++) K.beam(loc(s, a + (b - a) * k / nn, k % 2 ? 7.35 : 7.95), loc(s, a + (b - a) * (k + 1) / nn, k % 2 ? 7.95 : 7.35), .03, grey);
            for (const v of o) { K.beam(loc(s, v, 7.35), loc(s, v, 6.95), .05, dark); K.beam(loc(s, v + .9, 7.35), loc(s, v + .9, 6.0), .03, dark); K.beam(loc(s, v + .9, 6.0), loc(s, v + zz, 5.62), .02, dark); }
          }
          const nx = D.frames[fi + 1]; if (!nx || nx[0] - s > 100) return; const z2 = -zz, cnt = 10;
          for (const v of o) { let b = null; for (const w of nx[1]) if (Math.abs(w / 10 - v) < 2.6 && (b === null || Math.abs(w / 10 - v) < Math.abs(b - v))) b = w / 10; if (b === null) continue; let pc, pm;
            for (let k = 0; k <= cnt; k++) { const t = k / cnt, q = s + (nx[0] - s) * t, lat = v + (b - v) * t, c = loc(q, lat + zz + (z2 - zz) * t, 5.6), me = loc(q, lat, 7 - 3.2 * t * (1 - t)); if (k) { wire.push(pc, c, pm, me); if (k < cnt) wire.push(c, me); } pc = c; pm = me; } }
        });
        this.mesh(g, K, this.M.plain); if (wire.length) { const w = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wire), this.M.wire); w.userData.near = 520; g.add(w); }
      });
    }
    // ostatní koleje
    const cum = this.D.tracks;
    cum.forEach((t, ti) => {
      const P = []; for (let i = 0; i < t.length; i += 3) P.push(V(t[i] / 100, t[i + 2] / 100 - .012 * (1 + ti % 3), t[i + 1] / 100));
      for (let i = 0; i < P.length - 1;) { let j = i + 1, l = P[i].distanceTo(P[j]); while (j < P.length - 1 && l < 250) { l += P[j].distanceTo(P[j + 1]); j++; } const a = P.slice(i, j + 1), m = a[a.length >> 1]; this.chunk(m.x, m.z, l / 2, g => { g.position.set(m.x, 0, m.z); this.railStrip(g, a.map(v => V(v.x - m.x, v.y, v.z - m.z))); }); i = j; }
      this.parked(P, ti);
    });
    this.structures();
  }
  nearRoute(x, z) { let b = 1e9, k = 0; for (let i = 0; i < this.R.length; i += 4) { const d = (this.R[i][0] - x) ** 2 + (this.R[i][1] - z) ** 2; if (d < b) { b = d; k = i; } } for (let i = Math.max(0, k - 4); i <= Math.min(this.R.length - 1, k + 4); i++) { const d = (this.R[i][0] - x) ** 2 + (this.R[i][1] - z) ** 2; if (d < b) { b = d; k = i; } } return [Math.sqrt(b), k * this.step]; }
  parked(P, ti) { // odstavené vozy na staničních kolejích
    let L = 0; const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(L += P[i].distanceTo(P[i - 1])); if (L < 330) return; const r = rng(ti * 7 + 11), mid = P[P.length >> 1], [d, s] = this.nearRoute(mid.x, mid.z);
    if (d < 8 || d > 110 || !this.D.stations.some(q => Math.abs(q.s - s) < 900) || r() < .35) return; const n = Math.min(14, (L - 260) / 16 | 0, 4 + r() * 11 | 0), type = r() * 4 | 0; if (n < 1) return;
    const pt = q => { let i = 1; while (i < P.length - 1 && cum[i] < q) i++; const t = (q - cum[i - 1]) / (cum[i] - cum[i - 1]); return P[i - 1].clone().lerp(P[i], t); }, s0 = 130 + r() * (L - 260 - n * 16);
    for (let k = 0; k < n; k++) { const a = pt(s0 + k * 16 + 2), b = pt(s0 + k * 16 + 13); if (this.nearRoute(a.x, a.z)[0] < 4.2 || this.nearRoute(b.x, b.z)[0] < 4.2) return; }
    this.chunk(mid.x, mid.z, L / 2, g => {
      g.position.copy(mid).setY(0); const K = new Geo(), q = rng(ti);
      for (let k = 0; k < n; k++) {
        const a = pt(s0 + k * 16 + 2).sub(g.position), b = pt(s0 + k * 16 + 13).sub(g.position), Z = b.clone().sub(a).normalize(), X = UP.clone().cross(Z).normalize(), c = a.clone().add(b).multiplyScalar(.5), bx = (x, y, z, hx, hy, hz, col) => K.box(c.clone().addScaledVector(X, x).addScaledVector(Z, z).add(V(0, y, 0)), X, UP, Z, hx, hy, hz, col), dk = C('#2e2c2a');
        bx(0, 1.1, 0, 1.25, .12, 7.2, dk); for (const w of [-5, 5]) { bx(0, .55, w, 1, .3, 1.3, dk); for (const e of [-.9, .9]) for (const x of [-.75, .75]) bx(x, .45, w + e, .06, .45, .45, C('#4a3c34')); }
        if (type === 0) { const cc = C(['#7c3a2c', '#5e4036', '#6a7073'][q() * 3 | 0]); bx(0, 2.4, 0, 1.4, 1.2, 6.9, cc); for (let e = -6; e <= 6; e += 1.5) bx(0, 2.4, e, 1.46, 1.2, .07, cc.clone().multiplyScalar(.8)); bx(0, 3.61, 0, 1.25, .03, 6.7, C('#39332c')); }
        if (type === 1) { for (let e = 0; e < 6; e++) { const an = e * Math.PI / 6; K.box(c.clone().add(V(0, 2.7, 0)), X.clone().multiplyScalar(Math.cos(an)).add(V(0, Math.sin(an), 0)), X.clone().multiplyScalar(-Math.sin(an)).add(V(0, Math.cos(an), 0)), Z, 1.42, .38, 6.6, C('#a9adae')); } bx(0, 4.25, 0, .4, .15, .4, C('#777')); }
        if (type === 2) for (const e of [-3.5, 3.5]) bx(0, 2.55, e, 1.22, 1.3, 3.1, C(['#1f5c8a', '#a23a2a', '#3c7a4c', '#c7c3b8', '#d08a2c'][q() * 5 | 0]));
        if (type === 3) { bx(0, 2.75, 0, 1.4, 1.5, 7.6, C('#3f6f9d')); bx(0, 3.15, 0, 1.42, .42, 7, C('#1f2a33')); bx(0, 4.3, 0, 1.2, .16, 7.5, C('#8d9396')); }
      } this.mesh(g, K, this.M.plain);
    });
  }
  sign(text, w, h, bg = '#1c3f94', fg = '#fff', px = 64) {
    const c = canvas(Math.round(w * px), Math.round(h * px), (g, W, H) => { g.fillStyle = bg; g.fillRect(0, 0, W, H); g.strokeStyle = fg; g.lineWidth = H * .04; g.strokeRect(H * .07, H * .07, W - H * .14, H - H * .14); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; let f = H * .6; do { g.font = `600 ${f}px "Barlow Semi Condensed",Arial,sans-serif`; f -= 2; } while (g.measureText(text).width > W * .88); g.fillText(text, W / 2, H * .54); });
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex(c, false), side: THREE.DoubleSide, emissive: 0x222222 }));
  }
  structures() {
    const D = this.D, conc = C('#b5b0a5'), cd = C('#8f8b82'), rail = C('#7c8a8c');
    const strip = (K, P, w, thick, col, side) => { // deska mostu / panel přejezdu
      const L = P.map((_, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return V(-(b.z - a.z) / l, 0, (b.x - a.x) / l); }), q = (i, o, h) => P[i].clone().addScaledVector(L[i], o).add(V(0, h, 0));
      for (let i = 0; i + 1 < P.length; i++) { K.quad(q(i, w, 0), q(i + 1, w, 0), q(i + 1, -w, 0), q(i, -w, 0), col); for (const s of [1, -1]) { const a = q(i, w * s, 0), b = q(i + 1, w * s, 0), a2 = q(i, w * s, -thick), b2 = q(i + 1, w * s, -thick); s > 0 ? K.quad(a2, b2, b, a, side) : K.quad(b2, a2, a, b, side); } K.quad(q(i, -w, -thick), q(i + 1, -w, -thick), q(i + 1, w, -thick), q(i, w, -thick), side); }
      return q;
    };
    for (const [p, w10, over] of D.decks) {
      const P = []; for (let i = 0; i < p.length; i += 3) P.push(V(p[i] / 100, p[i + 2] / 100, p[i + 1] / 100)); const m = P[P.length >> 1]; if (this.nearRoute(m.x, m.z)[0] > 1300) continue;
      this.chunk(m.x, m.z, 60, g => {
        g.position.set(m.x, 0, m.z); const L = P.map(v => v.clone().sub(g.position)), K = new Geo(), w = w10 / 20 + .5, q = strip(K, L, w, w > 2 ? 1 : .5, C('#76757a'), conc);
        for (let i = 0; i < L.length; i++) for (const s of [1, -1]) { K.beam(q(i, w * s, 0), q(i, w * s, 1.1), .04, rail); if (i) for (const h of [.55, 1.1]) K.beam(q(i - 1, w * s, h), q(i, w * s, h), .035, rail); }
        for (let i = 0; i < L.length; i++) { const x = P[i].x, z = P[i].z, gy = this.height(x, z), end = i === 0 || i === L.length - 1; if (P[i].y - gy < 1.5 && !end) continue; if ((end || i % 3 === 0) && !this.tracksDm.some(t => { for (let k = 0; k < t.length; k += 2) if (Math.abs(t[k] / 10 - x) < 14 && Math.abs(t[k + 1] / 10 - z) < 14 && Math.hypot(t[k] / 10 - x, t[k + 1] / 10 - z) < 4.6) return true; })) { const a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)], Z = V(b.x - a.x, 0, b.z - a.z).normalize(), X = UP.clone().cross(Z), hh = (P[i].y - gy + 2) / 2; K.box(V(L[i].x, P[i].y - .6 - hh, L[i].z), X, UP, Z, w * (end ? 1 : .75), hh, end ? .5 : .4, cd); } }
        this.mesh(g, K, this.M.plain);
      });
    }
    for (const [p, len] of D.railBridges) {
      const P = []; for (let i = 0; i < p.length; i += 3) P.push(V(p[i] / 100, p[i + 2] / 100, p[i + 1] / 100)); const m = P[P.length >> 1];
      this.chunk(m.x, m.z, 60, g => {
        g.position.set(m.x, 0, m.z); const L = P.map(v => v.clone().sub(g.position)), K = new Geo(), steel = C('#6f8482'), a = L[0], b = L[L.length - 1], Z = b.clone().sub(a).normalize(), X = UP.clone().cross(Z).normalize();
        const q = strip(K, L.map(v => v.clone().add(V(0, -.75, 0))), 2.7, .5, conc, conc);
        for (let i = 1; i < L.length; i++) for (const s of [1, -1]) { const u = q(i - 1, 2.7 * s, 0), v = q(i, 2.7 * s, 0), c = u.clone().add(v).multiplyScalar(.5), ll = u.distanceTo(v) / 2; if (len > 14) { K.box(c.clone().add(V(0, .1, 0)), X, UP, Z, .14, 1, ll, steel); K.box(c.clone().add(V(0, 1.1, 0)), X, UP, Z, .26, .05, ll, steel); } else { K.beam(u.clone().add(V(0, 1.75, 0)), v.clone().add(V(0, 1.75, 0)), .035, rail); K.beam(u, u.clone().add(V(0, 1.75, 0)), .035, rail); K.beam(v, v.clone().add(V(0, 1.75, 0)), .035, rail); } }
        for (const e of [a, b]) K.box(e.clone().add(V(0, -3.1, 0)), X, UP, Z, 2.9, 2.2, .8, cd); if (len > 40) for (let t = 1; t < Math.round(len / 28); t++) { const c = a.clone().lerp(b, t / Math.round(len / 28)); K.box(c.add(V(0, -5, 0)), X, UP, Z, 2.4, 3.9, .7, cd); }
        this.mesh(g, K, this.M.plain);
      });
    }
    // nástupiště
    const rnd = rng(12);
    for (const [p, y] of D.platforms) { const m = V(p[0] / 10, 0, p[1] / 10);
      this.chunk(m.x, m.z, 150, g => { g.position.copy(m); const K = new Geo(true), q = [], top = y / 100 + .55; for (let i = 0; i < p.length; i += 2) q.push(new THREE.Vector2(p[i] / 10 - m.x, p[i + 1] / 10 - m.z)); const cl = C('#d9d4c8');
        for (const t of THREE.ShapeUtils.triangulateShape(q, [])) { const v = t.map(i => V(q[i].x, top, q[i].y)); if ((v[1].x - v[0].x) * (v[2].z - v[0].z) - (v[1].z - v[0].z) * (v[2].x - v[0].x) > 0) v.reverse(); K.tri(...v, cl, ...v.map(a => [a.x / 2, a.z / 2])); }
        const ar = THREE.ShapeUtils.area(q); for (let i = 0; i < q.length; i++) { let a = q[i], b = q[(i + 1) % q.length]; if (ar > 0) [a, b] = [b, a]; K.quad(V(a.x, top - 1.6, a.y), V(b.x, top - 1.6, b.y), V(b.x, top, b.y), V(a.x, top, a.y), C('#a7a297')); } this.mesh(g, K, this.M.pave); }); }
    this.people = [];
    for (const st of D.stations) {
      const c = this.at(st.s, st.side * 3.2, 0), n = st.big ? 16 : 7, ppl = []; for (let i = 0; i < n; i++) ppl.push([st.s + (rnd() - .5) * 60, st.side * (2.6 + rnd() * 1.3), rnd() * 6.28, rnd()]);
      this.chunk(c.x, c.z, 130, g => {
        g.position.copy(c).setY(0); const K = new Geo(), loc = (s, l, h) => this.at(s, l, h).sub(g.position), e = st.side;
        for (let s = st.a + 6; s < st.b; s += 27) { const f = this.frame(s, 0, 0), l = e * 4.5; K.beam(loc(s, l, .4), loc(s, l, 5), .06, C('#58636a')); K.box(loc(s, l - e * .4, 5), f.X, UP, f.Z, .5, .05, .13, C('#d8dcdc')); }
        if (!st.big || st.b - st.a < 230) { const s = st.s + 14, f = this.frame(s, 0, 0); K.box(loc(s, e * 5, 1.75), f.X, UP, f.Z, .06, 1.2, 2.6, C('#9fb6bd')); for (const o of [-2.6, 2.6]) K.box(loc(s + o, e * 4.3, 1.75), f.X, UP, f.Z, .7, 1.2, .05, C('#9fb6bd')); K.box(loc(s, e * 4.2, 3), f.X, UP, f.Z, 1.1, .06, 2.9, C('#2c4f74')); K.box(loc(s, e * 4.7, 1), f.X, UP, f.Z, .2, .05, 1.9, C('#9a6b3c')); }
        this.mesh(g, K, this.M.plain);
        for (const s of [st.s - 32, st.s + 40]) { const b = this.sign(st.name, Math.max(3, st.name.length * .24), .62), f = this.frame(s, 0, 0); b.position.copy(loc(s, e * 4.9, 3.1)); b.lookAt(b.position.clone().addScaledVector(f.X, -e).add(g.position)); g.add(b); const P2 = new Geo(); for (const o of [-1.2, 1.2]) P2.beam(loc(s + o, e * 4.95, .4), loc(s + o, e * 4.95, 3.4), .04, C('#58636a')); this.mesh(g, P2, this.M.plain); }
        const cols = ['#2f4a6b', '#7a2f35', '#3e5a3c', '#c2a15a', '#4a4a52', '#a85a7a', '#e0ddd4']; st.meshes = ppl.map(([s, l, a, r]) => { const Q = new Geo(), o = V(0, 0, 0), X = V(1, 0, 0), Z = V(0, 0, 1), cc = C(cols[r * 7 | 0]); for (const x of [-.09, .09]) Q.box(V(x, .42, 0), X, UP, Z, .075, .42, .09, C('#2b2d36')); Q.box(V(0, 1.14, 0), X, UP, Z, .21, .32, .13, cc); for (const x of [-.27, .27]) Q.box(V(x, 1.1, 0), X, UP, Z, .05, .3, .07, cc); Q.box(V(0, 1.6, 0), X, UP, Z, .095, .12, .1, C('#d8a987')); Q.box(V(0, 1.7, -.02), X, UP, Z, .105, .05, .11, C(r < .5 ? '#3a2a1e' : '#8a6a3c')); const m = this.mesh(g, Q, this.M.plain); m.position.copy(loc(s, l, .55)); m.rotation.y = a; m.scale.setScalar(.93 + r * .12); m.visible = !st.done; m.userData.near = 220; return m; });
      });
    }
    // přejezdy
    for (const [p, z, w10, type, s, name] of D.crossings) {
      const P = []; for (let i = 0; i < p.length; i += 2) P.push(V(p[i] / 10, z / 100 + .015, p[i + 1] / 10)); const m = P[P.length >> 1], x = { s, type, name, closed: 0, on: false }; if (type) this.crossings.push(x);
      this.chunk(m.x, m.z, 20, g => {
        g.position.set(m.x, 0, m.z); const L = P.map(v => v.clone().sub(g.position)), K = new Geo(), w = w10 / 20 + .2; strip(K, L, w, 1, C(type ? '#5f5d5c' : '#87837b'), cd); x.lamps = []; x.arms = [];
        if (type) for (const e of [0, 1]) {
          const a = e ? L[L.length - 1] : L[0], b = e ? L[L.length - 2] : L[1], Z = V(a.x - b.x, 0, a.z - b.z).normalize(), X = UP.clone().cross(Z), o = a.clone().addScaledVector(Z, 2.2).addScaledVector(X, w + .9); o.y = this.height(o.x + m.x, o.z + m.z); const at = (l, h, f) => o.clone().addScaledVector(X, l).addScaledVector(Z, f).add(V(0, h, 0));
          K.beam(o.clone().add(V(0, -.5, 0)), at(0, 3.1, 0), .05, C('#d8d8d4')); K.box(at(0, 2.15, 0), X, UP, Z, .42, .3, .06, C('#17181a')); for (const t of [.6, -.6]) { const d = X.clone().multiplyScalar(Math.cos(t)).add(V(0, Math.sin(t), 0)); K.beam(at(0, 2.9, .02).addScaledVector(d, -.65), at(0, 2.9, .02).addScaledVector(d, .65), .05, C('#e9e4da')); K.beam(at(0, 2.9, .05).addScaledVector(d, -.2), at(0, 2.9, .05).addScaledVector(d, .2), .052, C('#c22a22')); }
          for (const l of [-.2, .2]) { const c = new THREE.Mesh(this.lampG ||= new THREE.SphereGeometry(.12, 10, 8), new THREE.MeshBasicMaterial({ color: 0x3a0d0a })); c.position.copy(at(l, 2.15, .08)); g.add(c); x.lamps.push(c); }
          if (type === 2) { const A = new THREE.Group(), Q = new Geo(), n = 6, len = w * 1.05 + .6; for (let k = 0; k < n; k++) Q.box(V(len * 1.0 * (k + .5) / n, 0, 0), V(1, 0, 0), UP, V(0, 0, 1), len / n / 2, .06, .03, C(k % 2 ? '#e8e6e0' : '#c8281f')); this.mesh(A, Q, this.M.plain); A.position.copy(at(-.1, 1, .25)); const hold = new THREE.Group(); hold.position.copy(A.position); A.position.set(0, 0, 0); hold.rotation.y = Math.atan2(X.z, -X.x); hold.add(A); K.box(at(0, .5, .25), X, UP, Z, .16, .55, .16, C('#d8d8d4')); g.add(hold); x.arms.push(A); }
        } this.mesh(g, K, this.M.plain);
      });
    }
    // rychlostníky a kilometrovníky, elektrické vedení
    for (const [cx, cz, big] of D.poles) { const x = cx / 10, z = cz / 10; (this.poleB ||= new Map()); const k = Math.round(x / 400) + '_' + Math.round(z / 400); if (!this.poleB.has(k)) this.poleB.set(k, []); this.poleB.get(k).push([x, z, big]); }
    for (const [k, l] of this.poleB || []) { const [a, b] = k.split('_').map(v => v * 400); this.chunk(a, b, 280, g => { g.position.set(a, 0, b); const K = new Geo(); for (const [x, z, big] of l) { const y = this.height(x, z), H = big ? 26 : 8.5, o = V(x - a, y, z - b); if (!big) { K.beam(o, o.clone().add(V(0, H, 0)), .12, C('#8f8a80')); K.beam(o.clone().add(V(-.9, H - .3, 0)), o.clone().add(V(.9, H - .3, 0)), .05, C('#6a665e')); } else { const cc = C('#8b9390'); for (const e of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) K.beam(o.clone().add(V(e[0] * 1.6, -1, e[1] * 1.6)), o.clone().add(V(e[0] * .3, H, e[1] * .3)), .07, cc); for (let h = 0; h < H; h += 4) { const r = 1.6 - 1.3 * h / H, r2 = 1.6 - 1.3 * (h + 4) / H; for (const e of [1, -1]) { K.beam(o.clone().add(V(-r, h, r * e)), o.clone().add(V(r2, h + 4, r2 * e)), .04, cc); K.beam(o.clone().add(V(r * e, h, -r)), o.clone().add(V(r2 * e, h + 4, r2)), .04, cc); } } for (const h of [18, 22]) K.beam(o.clone().add(V(-4.5, h, 0)), o.clone().add(V(4.5, h, 0)), .12, cc); } } this.mesh(g, K, this.M.plain); }); }
    for (const [big, p] of D.lines) { for (let i = 0; i + 3 < p.length; i += 2) { const a = V(p[i] / 10, 0, p[i + 1] / 10), b = V(p[i + 2] / 10, 0, p[i + 3] / 10), m = a.clone().add(b).multiplyScalar(.5), d = a.distanceTo(b); if (d < 15 || d > 600) continue; this.chunk(m.x, m.z, d / 2, g => { g.position.copy(m); const h = big ? 21 : 8.4, w = [], X = V(b.z - a.z, 0, a.x - b.x).normalize(); const A = this.height(a.x, a.z) + h, B = this.height(b.x, b.z) + h; for (const o of big ? [-4.4, 0, 4.4] : [-.8, 0, .8]) for (let k = 0; k < 10; k++) for (const t of [k / 10, (k + 1) / 10]) w.push(a.clone().lerp(b, t).sub(m).addScaledVector(X, o).setY(A + (B - A) * t - (big ? 5 : 1.6) * 4 * t * (1 - t) * (d / (big ? 250 : 50)) ** 1.2 * .6)); g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(w), this.M.wire)); }); } }
  }

  // ---------- načítání podle polohy ----------
  update(x, z, all = false) {
    const R = this.q.radius, T = this.T, want = new Set();
    if (all || !this.lx || Math.hypot(x - this.lx, z - this.lz) > 40) {
      this.lx = x; this.lz = z; const list = [];
      for (const key in this.D.tiles) { const [i, j] = key.split('_').map(Number), cx = this.X0 + (i + .5) * T, cz = this.Z0 + (j + .5) * T, d = Math.hypot(Math.max(0, Math.abs(cx - x) - T / 2), Math.max(0, Math.abs(cz - z) - T / 2)); if (d < R) list.push([d, key]); if (d < R + 200) want.add(key); }
      list.sort((a, b) => a[0] - b[0]); for (const [d, key] of list) if (!this.tiles.has(key)) { this.tiles.set(key, {}); this.jobs.push({ d, it: this.tileJob(key), key }); }
      for (const [key, e] of this.tiles) if (!want.has(key) && e.ready) { this.drop(e.group); this.tiles.delete(key); this.farDirty = true; }
      for (const c of this.chunks) { const d = Math.hypot(c.x - x, c.z - z) - c.r; if (d < R && !c.g && !c.q) { c.q = true; this.jobs.push({ d: d + 1, it: this.chunkJob(c) }); } else if (d > R + 250 && c.g) { this.drop(c.g); c.g = null; } }
      this.jobs.sort((a, b) => a.d - b.d);
    }
  }
  *chunkJob(c) { const g = new THREE.Group(); c.build(g); this.scene.add(g); c.g = g; c.q = false; yield; }
  drop(g) { this.scene.remove(g); g.traverse(o => { if (o.geometry && o.geometry !== this.slGeo && o.geometry !== this.lampG) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); const m = o.material; if (m?.map && m.map !== this.M.sent && !Object.values(this.M).flat().includes(m)) { m.map.dispose(); m.dispose(); } }); }
  work(ms) { const t = performance.now(); while (this.jobs.length && performance.now() - t < ms) { const j = this.jobs[0]; if (j.it.next().done) this.jobs.splice(this.jobs.indexOf(j), 1); } if (this.farDirty) { this.farDirty = false; this.refreshFar(); } return this.jobs.length; }
  lod(cam) { // drobnosti jen zblízka
    for (const c of this.chunks) if (c.g) { const d = Math.hypot(c.x - cam.x, c.z - cam.z) - c.r; for (const o of c.g.children) if (o.userData.near) o.visible = d < o.userData.near && !o.userData.off; }
  }
}
const _t = new THREE.Vector3();

// Земля королевства: форма острова, высоты, краска, вода. Единица длины примерно метр в игрушечном мире.
import * as THREE from 'three';
export const R3 = THREE;
export const cl = (v, a, b) => Math.max(a, Math.min(b, v)), ss = (a, b, v) => { const t = cl((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
export function rng(s) { return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const P = new Float32Array(65536); { const r = rng(7); for (let i = 0; i < 65536; i++) P[i] = r(); }
export function noise(x, y) { const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y, f = (a, b) => P[(((X + a) & 255) << 8) | ((Y + b) & 255)], s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return mix(mix(f(0, 0), f(1, 0), s), mix(f(0, 1), f(1, 1), s), t); }
const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1 + 9, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3 + 5) * 0.15;

const rad = d => d * Math.PI / 180;
// восемь домов дугой по краю и два ближе к площади. Середина острова ничья: там общие места
export const VILLAGES = [-13, 17, 46, 76, 104, 134, 163, 193].map(a => ({ x: Math.cos(rad(a)) * 47, z: -Math.sin(rad(a)) * 41 })).concat([{ x: -22, z: -5 }, { x: 22, z: -5 }]);
export const HUB = { x: 0, z: 5 }, SKULL = { x: 40, z: 88, y: 1.1 }, LAKE = { x: -2, z: -17, r: 5.6 };
export const SPOTS = [
  { id: 'wood1', r: 'wood', name: 'Старый лес', x: -34, z: -17.5 }, { id: 'wood2', r: 'wood', name: 'Южная вырубка', x: 33, z: 25 }, { id: 'stone1', r: 'stone', name: 'Белый карьер', x: 24.5, z: -42 }, { id: 'stone2', r: 'stone', name: 'Морской карьер', x: -33, z: 25 },
  { id: 'iron1', r: 'iron', name: 'Железная жила', x: -24.5, z: -42 }, { id: 'grain1', r: 'grain', name: 'Общее поле', x: 12.5, z: -19 }, { id: 'fish', r: 'grain', name: 'Озеро', x: -2, z: -10.2 },
  { id: 'barrow', kind: 'barrow', name: 'Курган', x: 34, z: -17.5 }, { id: 'light', kind: 'light', name: 'Маяк', x: 25.5, z: 41 }, { id: 'ring', kind: 'ring', name: 'Круг поединков', x: -25, z: 40 },
];
const ISLETS = [[SKULL.x, SKULL.z, 13], [-76, 14, 5], [-83, 21, 3], [77, 16, 4], [-52, 74, 4], [-58, 69, 2.4], [-94, 60, 6], [92, -22, 5.5], [84, 58, 4], [8, 100, 3.4]];
// сколько до берега: больше нуля суша, меньше нуля вода
export function shore(x, z) {
  const a = Math.atan2(z, x), p = Math.hypot(x, z * (z < 0 ? mix(1.12, 0.92, ss(0, -26, z)) : 1.12)), R = 61.5 + 2.4 * Math.sin(3 * a + 1) + 1.6 * Math.sin(5 * a + 2.2) + 1.1 * Math.sin(11 * a) + 0.6 * Math.sin(23 * a);
  const far = Math.max(0, z - 27), b = Math.hypot(x * 0.92, Math.min(0, z - 27)) - (14.2 + far * 0.17 + 0.8 * Math.sin(z * 0.45 + x * 0.3));
  let d = Math.min(R - p, b, Math.hypot(x - LAKE.x, (z - LAKE.z) * 1.15) - LAKE.r - 0.5 * Math.sin(3 * Math.atan2(z - LAKE.z, x - LAKE.x))); for (const [ix, iz, q] of ISLETS) d = Math.max(d, q - Math.hypot(x - ix, z - iz) + 0.5 * Math.sin(3 * Math.atan2(z - iz, x - ix) + ix)); return d;
}
const ridge = (x, y) => { let a = 0, w = 0.55, f = 1, p = 1; for (let i = 0; i < 4; i++) { const n = 1 - Math.abs(noise(x * f + i * 17, y * f) * 2 - 1); a += n * n * w * p; p = cl(n * 1.6, 0, 1); f *= 2.05; w *= 0.5; } return a; };
function raw(x, z) {
  const d = shore(x, z); if (d < 0) return Math.max(-2.6, d * 0.42 - 0.04);
  const beach = ss(0, 1.6, d) * 0.28, up = ss(1.5, 3.1, d) * 1.05, roll = ss(3, 9, d) * (fbm(x * 0.07 + 3, z * 0.07) - 0.35) * 2.6, rim = Math.max(ss(-52, -60, z), ss(-38, -50, z) * ss(0.75, 1.1, Math.abs(x) / 44)), back = rim * ss(0.3, 4.5, d) * (1.5 + ridge(x * 0.06 + 4, z * 0.075 + 2) * 12);
  if (z > 66 && x > 18) return d < 0 ? Math.max(-2.6, d * 0.42) : ss(0, 2, d) * 0.45 + ss(2.6, 5, d) * 0.65 + ss(3, 9, d) * (ridge(x * 0.16, z * 0.16) - 0.3) * 0.7;
  return beach + up + roll + back;
}
for (const v of [...VILLAGES, ...SPOTS]) { let s = 0; for (let i = 0; i < 8; i++) s += raw(v.x + Math.cos(i * 0.785) * 3, v.z + Math.sin(i * 0.785) * 3); v.y = Math.max(1.35, s / 8); }
HUB.y = 1.32;
const FLAT = [...VILLAGES.map(v => Object.assign(v, { R: 9.2 })), Object.assign(HUB, { R: 5.4 }), ...SPOTS.map(v => Object.assign(v, { R: 3 }))];
export function height(x, z) {
  let h = raw(x, z); const d = shore(x, z); if (d < 1.4) return h;
  for (const v of FLAT) { const dx = x - v.x, dz = z - v.z; if (dx > 12 || dx < -12 || dz > 12 || dz < -12) continue; const r = Math.hypot(dx, dz), k = ss(v.R + 2.6, v.R, r) * ss(1.4, 3, d); if (k > 0) h = mix(h, v.y, k); } return h;
}

const NOISE = `varying vec3 gw; varying vec3 gn;
float gh(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float gx(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(gh(i),gh(i+vec3(1,0,0)),f.x),mix(gh(i+vec3(0,1,0)),gh(i+vec3(1,1,0)),f.x),f.y),mix(mix(gh(i+vec3(0,0,1)),gh(i+vec3(1,0,1)),f.x),mix(gh(i+vec3(0,1,1)),gh(i+vec3(1,1,1)),f.x),f.y),f.z); }
float gf(vec3 p){ return gx(p)*.55+gx(p*2.3+3.)*.3+gx(p*5.1+7.)*.15; }`;
// «грязь»: сколы, копоть и мазки поверх гладких моделей, чтобы ничего не выглядело пластмассой
export function grit(m, kind = 'prop', k = 1) {
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 gw; varying vec3 gn;').replace('#include <project_vertex>', `#include <project_vertex>\n { vec4 q=vec4(transformed,1.); vec3 nn=objectNormal;\n#ifdef USE_INSTANCING\n q=instanceMatrix*q; nn=mat3(instanceMatrix)*nn;\n#endif\n gw=(modelMatrix*q).xyz; gn=normalize(mat3(modelMatrix)*nn); }`);
    const body = kind === 'land' ? `float sl=1.-normalize(gn).y, a=gf(gw*vec3(.9,2.6,.9)), b=gf(gw*3.1); vec3 rk=mix(vec3(.075,.068,.064),vec3(.24,.21,.185),a*a*1.5+.1*sin(gw.y*7.+a*5.)); float hi=smoothstep(3.4,6.,gw.y+b*1.6);
      vec3 col=diffuseColor.rgb*mix(.62,1.22,b); col=mix(col,rk,max(smoothstep(.16,.38,sl+(a-.5)*.2),hi*.85)); float sn=smoothstep(7.4,9.8,gw.y+(a-.5)*3.)*smoothstep(.62,.3,sl+(b-.5)*.3); col=mix(col,vec3(.72,.76,.82),sn); diffuseColor.rgb=col;`
      : `float a=gf(gw*${(4.2 * k).toFixed(2)}), b=gx(gw*vec3(2.,11.,2.)*${k.toFixed(2)}); vec3 col=diffuseColor.rgb; float up=clamp(normalize(gn).y,0.,1.); col*=mix(.5,1.28,a)*mix(.86,1.1,b); col=mix(col,col*vec3(.55,.5,.44),smoothstep(.55,.2,a)*.6); col=mix(col,vec3(.11,.12,.06),up*smoothstep(.62,.8,gf(gw*2.1+9.))*.45); diffuseColor.rgb=col;`;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE).replace('#include <color_fragment>', '#include <color_fragment>\n{' + body + '}').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n { vec3 p=gw*${kind === 'land' ? '1.9' : (6.5 * k).toFixed(2)}; float e=.12, o=gf(p); vec3 g=vec3(gf(p+vec3(e,0,0))-o,gf(p+vec3(0,e,0))-o,gf(p+vec3(0,0,e))-o)/e; normal=normalize(normal-mat3(viewMatrix)*g*${kind === 'land' ? '.42' : '.3'}); }`);
  }; m.customProgramCacheKey = () => kind + k; return m;
}

export const SIZE = 216, W0 = SIZE / 2;
export const ROADS = [];
export const onRoad = ([a, b, k], t) => { const mx = (a.x + b.x) / 2 + (b.z - a.z) * k, mz = (a.z + b.z) / 2 - (b.x - a.x) * k, u = 1 - t; return [u * u * a.x + 2 * u * t * mx + t * t * b.x, u * u * a.z + 2 * u * t * mz + t * t * b.z]; };
function paint(low) {
  const S = low ? 2048 : 4096, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), k = S / SIZE, X = x => (x + W0) * k, r = rng(3);
  const n = 640, im = g.createImageData(n, n), hex = h => [h >> 16, (h >> 8) & 255, h & 255], A = hex(0x8f8a48), B = hex(0x6a7236), D = hex(0x47562a), SA = hex(0xb3a07a), SW = hex(0x7d6e54), RK = hex(0x6f6255), RD = hex(0x4c443d), mx = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / n * SIZE - W0, z = (j + 0.5) / n * SIZE - W0, d = shore(x, z), f = fbm(x * 0.13, z * 0.13), f2 = noise(x * 0.9, z * 0.9); let q = mx(mx(B, A, ss(0.4, 0.72, f)), D, ss(0.45, 0.2, f)); q = mx(q, D, (f2 - 0.5) * 0.25 + 0.05);
    const e = d + (f2 - 0.5) * 0.5; q = mx(q, mx(RK, RD, ss(0.35, 0.75, noise(x * 1.7, z * 1.7))), ss(3, 2.5, e)); q = mx(q, SA, ss(1.75, 1.45, e)); q = mx(q, SW, ss(0.35, -0.1, d)); q = mx(q, hex(0x6b5334), ss(0.62, 0.8, noise(x * 0.35 + 40, z * 0.35)) * 0.6 * ss(3, 4, d)); if (z > 66 && x > 18) q = mx(q, mx(hex(0x4a4440), hex(0x2f2b2c), f2), ss(1.2, 3, d) * 0.92);
    const o = (j * n + i) * 4; im.data[o] = q[0]; im.data[o + 1] = q[1]; im.data[o + 2] = q[2]; im.data[o + 3] = 255;
  }
  const t = document.createElement('canvas'); t.width = t.height = n; t.getContext('2d').putImageData(im, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, S, S);
  // мазки травы: видно руку, а не заливку
  const q = S / 2048 * 0.72; for (let i = 0; i < 62000; i++) { const x = (r() - 0.5) * 130, z = -72 + r() * 128, d = shore(x, z); if (d < 2.9) continue; const l = r(); g.fillStyle = l < 0.45 ? 'rgba(168,160,86,.20)' : l < 0.85 ? 'rgba(44,58,26,.22)' : 'rgba(120,88,48,.22)'; g.beginPath(); g.ellipse(X(x), X(z), (3 + r() * 9) * q, (1.6 + r() * 3.4) * q, -0.5 + r() * 0.6, 0, 6.3); g.fill(); }
  for (let i = 0; i < 9000; i++) { const x = (r() - 0.5) * 140, z = (r() - 0.5) * 140, d = shore(x, z); if (d < 0.1 || d > 1.5) continue; g.fillStyle = r() < 0.5 ? 'rgba(214,200,164,.35)' : 'rgba(84,70,52,.35)'; g.beginPath(); g.ellipse(X(x), X(z), (2 + r() * 7) * q, (1 + r() * 2) * q, 0, 0, 6.3); g.fill(); }
  // тропы от каждой деревни к площади
  g.lineCap = g.lineJoin = 'round'; const road = (a, b, w, bend) => { ROADS.push([a, b, bend]); const mxx = (a.x + b.x) / 2 + (b.z - a.z) * bend, mz = (a.z + b.z) / 2 - (b.x - a.x) * bend; for (const [col, dw, o] of [['rgba(38,28,18,.5)', 1.4, 0.12], ['#59452f', 1.12, 0], ['#7d6547', 0.86, -0.03], ['rgba(48,36,24,.55)', 0.12, -0.25], ['rgba(48,36,24,.55)', 0.12, 0.2]]) { g.strokeStyle = col; g.lineWidth = w * dw * k; g.beginPath(); g.moveTo(X(a.x), X(a.z + o)); g.quadraticCurveTo(X(mxx), X(mz + o), X(b.x), X(b.z + o)); g.stroke(); } };
  const V = VILLAGES, P = Object.fromEntries(SPOTS.map(p => [p.id, p])); ROADS.length = 0; road(V[8], HUB, 1.7, 0.08); road(V[9], HUB, 1.7, -0.08); road(HUB, { x: 0, z: 13.4 }, 2.6, 0);
  for (const [a, b, w, k] of [[V[1], V[9], 1.4, 0.06], [V[6], V[8], 1.4, -0.06], [V[2], P.barrow, 1.2, 0.05], [P.barrow, V[9], 1.2, 0.1], [V[5], P.wood1, 1.2, -0.05], [P.wood1, V[8], 1.2, -0.1], [V[3], P.grain1, 1.4, 0.06], [P.grain1, HUB, 1.5, -0.12], [V[4], P.fish, 1.4, 0.32], [P.fish, HUB, 1.5, 0.05], [V[3], P.stone1, 1.1, 0.08], [V[2], P.stone1, 1.1, -0.08], [V[4], P.iron1, 1.1, -0.08], [V[5], P.iron1, 1.1, 0.08], [V[0], P.wood2, 1.3, 0.08], [V[9], P.wood2, 1.3, -0.1], [P.wood2, P.light, 1.2, -0.12], [V[7], P.stone2, 1.3, -0.08], [V[8], P.stone2, 1.3, 0.1], [P.stone2, P.ring, 1.2, 0.12]]) road(a, b, w, k);
  const plaza = (v, R, a, b) => { for (const [rr, col] of [[R * 1.12, 'rgba(38,28,18,.4)'], [R, a], [R * 0.84, b]]) { g.fillStyle = col; g.beginPath(); for (let i = 0; i <= 40; i++) { const q = i / 40 * 6.283, w = rr * (1 + 0.07 * Math.sin(q * 5 + v.x)) * k; g.lineTo(X(v.x) + Math.cos(q) * w, X(v.z) + Math.sin(q) * w); } g.fill(); } };
  for (const p of SPOTS) if (p.id !== 'fish') plaza(p, p.kind === 'ring' ? 3.6 : 3, '#54432f', p.r === 'stone' ? '#8a8478' : '#66533b'); for (const v of V) plaza(v, 5.6, '#594936', '#6f5b43'); plaza(HUB, 5.2, '#4c4842', '#6a645a');
  for (let i = 0; i < 900; i++) { const a = r() * 6.28, q = Math.sqrt(r()) * 4.7; g.fillStyle = ['rgba(132,126,114,.4)', 'rgba(62,57,51,.35)', 'rgba(104,98,88,.5)'][i % 3]; g.beginPath(); g.ellipse(X(HUB.x + Math.cos(a) * q), X(HUB.z + Math.sin(a) * q), (3.5 + r() * 2.5) * k * 0.075, (2.6 + r() * 1.6) * k * 0.075, r(), 0, 6.3); g.fill(); }
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; return tx;
}
export function makeLand(low) {
  const n = low ? 270 : 400, g = new THREE.PlaneGeometry(SIZE, SIZE, n, n); g.rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i))); g.computeVertexNormals();
  const uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + W0) / SIZE, 1 - (p.getZ(i) + W0) / SIZE);
  const m = new THREE.Mesh(g, grit(new THREE.MeshStandardMaterial({ map: paint(low), roughness: 1 }), 'land')); m.receiveShadow = true; m.castShadow = false; return m;
}
export function makeSea(fog) {
  const n = 640, d = new Uint8Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d[j * n + i] = cl(128 + shore((i + 0.5) / n * SIZE - W0, (j + 0.5) / n * SIZE - W0) * 10, 0, 255);
  const t = new THREE.DataTexture(d, n, n, THREE.RedFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  const m = new THREE.ShaderMaterial({ transparent: true, uniforms: { t: { value: 0 }, sd: { value: t }, fc: { value: new THREE.Color(fog.color) }, fn: { value: fog.near }, ff: { value: fog.far }, b1: { value: new THREE.Vector4(0, 9, 0, 0) }, b2: { value: new THREE.Vector4(999, 999, 0, 0) } },
    vertexShader: 'varying vec3 w; varying float z; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; vec4 v=viewMatrix*p; z=-v.z; gl_Position=projectionMatrix*v; }',
    fragmentShader: `precision highp float; varying vec3 w; varying float z; uniform float t,fn,ff; uniform sampler2D sd; uniform vec3 fc; uniform vec4 b1,b2;
    vec2 h(vec2 p){ p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))); return fract(sin(p)*43758.5453); }
    float vor(vec2 p){ vec2 i=floor(p),f=fract(p); float a=8.,b=8.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),o=h(i+g); o=.5+.38*sin(t*.7+6.28*o); float d=length(g+o-f); if(d<a){b=a;a=d;}else if(d<b)b=d; } return b-a; }
    float wake(vec4 b){ vec2 d=vec2(cos(b.z),sin(b.z)), q=w.xz-b.xy; float l=dot(q,d), s=abs(dot(q,vec2(-d.y,d.x))); float a=smoothstep(4.6,3.9,length(vec2(l,s*2.1))); float tr=smoothstep(0.,-2.,l)*smoothstep(-20.,-3.,l)*smoothstep(.9,.0,abs(s-(.5-l*.16)))*b.w; return max(a*(.1+.6*b.w),tr); }
    void main(){ vec2 uv=w.xz/${SIZE.toFixed(1)}+.5; float d=-12.8; if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.) d=(texture2D(sd,uv).r*255.-128.)/10.; float o=-d;
      vec2 wp=w.xz+vec2(sin(w.z*.7+t*.5),cos(w.x*.6-t*.4))*.35; float c1=vor(wp*.95+vec2(t*.05,0.)), ln=smoothstep(.16,.0,c1)*smoothstep(7.5,.5,o);
      vec3 c=mix(vec3(.47,.55,.47),vec3(.22,.36,.38),smoothstep(0.,3.,o)); c=mix(c,vec3(.115,.205,.255),smoothstep(2.2,10.,o)); c+=ln*.055; float rp=sin(dot(wp,vec2(.9,1.5))+t*1.3)*.5+sin(dot(wp,vec2(-1.6,1.1))-t*1.1)*.3+sin(dot(wp,vec2(2.7,-.6))+t*1.7)*.2; c*=1.+rp*.10; c+=vec3(.30,.19,.09)*pow(clamp(.5+.55*rp,0.,1.),5.)*.6; c+=.03*sin(w.x*.22+w.z*.13+t*.5)*sin(w.z*.2-t*.3);
      float wob=.35*sin(w.x*1.1+t*.8)+.3*sin(w.z*1.3-t*.6); float f1=smoothstep(.34,.0,abs(o-.25-.18*sin(t*.9)+wob*.35)); float f2=smoothstep(.16,.0,abs(o-1.5-.35*sin(t*.9+.7)+wob*.6))*.55*smoothstep(.02,.2,c1); float fo=clamp(f1+f2,0.,1.);
      fo=max(fo,wake(b1)); fo=max(fo,wake(b2)); c=mix(c,vec3(.86,.87,.84),fo*.72);
      c=mix(c,fc,smoothstep(fn,ff,z)); gl_FragColor=vec4(c,mix(.72,1.,smoothstep(-.2,1.6,o)));
#include <tonemapping_fragment>
#include <colorspace_fragment>
    }` });
  // цвета в шейдере заданы на глаз, поэтому переводим их в линейные сами
  m.fragmentShader = m.fragmentShader.replace('c=mix(c,fc,', 'c=pow(max(c,0.),vec3(2.2)); c=mix(c,fc,');
  const s = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), m); s.rotation.x = -Math.PI / 2; s.renderOrder = 1; return s;
}

export function trail(a, b, skip) {
  const n = 46, p = []; for (let i = 0; i <= n; i++) p.push([mix(a[0], b[0], i / n), mix(a[1], b[1], i / n)]); if (p.some(([x, z]) => z > 6 && shore(x, z) < 1.5)) for (let i = 0; i <= n; i++) { const t = i / n; p[i] = t < 0.5 ? [mix(a[0], 0, t * 2), mix(a[1], 1, t * 2)] : [mix(0, b[0], t * 2 - 1), mix(1, b[1], t * 2 - 1)]; }
  const O = [...VILLAGES.map((v, i) => [v.x, v.z, 10, i]), [LAKE.x, LAKE.z, LAKE.r + 1.6, -1], [HUB.x, HUB.z, 2.2, -1]].filter(o => o[3] !== skip);
  for (let k = 0; k < 60; k++) for (let i = 1; i < n; i++) { let x = (p[i - 1][0] + p[i + 1][0]) / 2, z = (p[i - 1][1] + p[i + 1][1]) / 2; for (const [ox, oz, r] of O) { const dx = x - ox, dz = z - oz, d = Math.hypot(dx, dz) || 1; if (d < r) { x = ox + dx / d * r; z = oz + dz / d * r; } } const s = shore(x, z); if (s < 3) { const e = 0.6, gx = shore(x + e, z) - shore(x - e, z), gz = shore(x, z + e) - shore(x, z - e), l = Math.hypot(gx, gz) || 1; x += gx / l * (3 - s) * 0.7; z += gz / l * (3 - s) * 0.7; } p[i] = [x, z]; }
  const L = [0]; for (let i = 1; i <= n; i++) L.push(L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); const len = L[n];
  return { len, at(d) { d = cl(d, 0, len); let i = 1; while (i < n && L[i] < d) i++; const t = (d - L[i - 1]) / (L[i] - L[i - 1] || 1), q = p[i - 1], w = p[i]; return [mix(q[0], w[0], t), mix(q[1], w[1], t), Math.atan2(w[0] - q[0], w[1] - q[1])]; } };
}

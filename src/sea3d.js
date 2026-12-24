// 3D-поле морского боя на Three.js. Собирается в public/sea3d.js командой npm run build.
// Одно поле = один холст. Данные те же, что у 2D-поля: строка выстрелов и корабли.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Vector2, Vector3, Plane, Raycaster, Group, Mesh, Points,
  PlaneGeometry, BoxGeometry, CylinderGeometry, RingGeometry, ShapeGeometry, ExtrudeGeometry, Shape, BufferGeometry,
  Float32BufferAttribute, BufferAttribute, LineSegments, LineBasicMaterial, MeshStandardMaterial, MeshBasicMaterial,
  ShaderMaterial, CanvasTexture, HemisphereLight, DirectionalLight, PointLight, AdditiveBlending, NormalBlending,
  SRGBColorSpace, DoubleSide,
} from 'three';

const N = 8, LET = globalThis.I18N?.letters || 'АБВГДЕЖЗ';
const at = i => new Vector3((i % N) - 3.5, 0, Math.floor(i / N) - 3.5);
const cssVar = (n, d) => { try { return getComputedStyle(document.documentElement).getPropertyValue(n).trim() || d; } catch { return d; } };

export function ok() {
  try { const c = document.createElement('canvas'); return !!c.getContext('webgl2'); } catch { return false; }
}

// ---------- вода ----------
function water(accent, fade) {
  const geo = new PlaneGeometry(30, 30, 90, 90);
  geo.rotateX(-Math.PI / 2);
  const mat = new ShaderMaterial({
    uniforms: { t: { value: 0 }, deep: { value: new Color('#051524') }, shallow: { value: new Color('#0f3d66') }, glow: { value: new Color(accent) }, fade: { value: new Color(fade) } },
    vertexShader: `uniform float t; varying vec3 vP; varying float vH; varying vec3 vN;
      void main(){ vec3 p=position; float k=1.0-0.45*(1.0-smoothstep(3.8,5.0,max(abs(p.x),abs(p.z))));
        float a1=p.x*1.25+t*1.1, a2=p.z*1.6-t*0.85, a3=(p.x+p.z)*2.7+t*1.9;
        float h=(sin(a1)*0.045+sin(a2)*0.035+sin(a3)*0.016)*k;
        float dx=(cos(a1)*0.056+cos(a3)*0.043)*k, dz=(cos(a2)*0.056+cos(a3)*0.043)*k;
        vN=normalize(vec3(-dx,1.0,-dz));
        p.y+=h; vH=h; vec4 w=modelMatrix*vec4(p,1.0); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 deep; uniform vec3 shallow; uniform vec3 glow; uniform vec3 fade; uniform float t; varying vec3 vP; varying float vH; varying vec3 vN;
      void main(){
        vec2 q=vP.xz;
        vec3 n=normalize(vN+vec3(sin(dot(q,vec2(6.1,2.3))+t*2.4)*0.05,0.0,sin(dot(q,vec2(-1.9,6.7))-t*2.0)*0.05));
        vec3 V=normalize(cameraPosition-vP);
        float fr=pow(1.0-max(dot(n,V),0.0),3.0);
        vec3 L=normalize(vec3(0.35,1.0,0.25)); vec3 H=normalize(L+V);
        float sp=pow(max(dot(n,H),0.0),90.0);
        float board=1.0-smoothstep(3.7,5.2,max(abs(vP.x),abs(vP.z)));
        vec3 c=mix(deep,shallow,clamp(0.32+vH*3.0+board*0.28,0.0,1.0));
        c+=glow*board*0.05;
        float r=sin(dot(q,vec2(5.3,3.1))+t*2.1)*0.5+sin(dot(q,vec2(-2.7,6.1))-t*1.7)*0.35+sin(dot(q,vec2(8.9,-4.3))+t*2.9)*0.15;
        c+=vec3(0.025,0.05,0.075)*r*board+vec3(0.18,0.3,0.4)*pow(max(r,0.0),6.0)*board*0.35;
        c+=vec3(0.55,0.7,0.95)*fr*0.28+vec3(1.0)*sp*0.55;
        c=mix(c,fade,smoothstep(6.0,12.0,length(vP.xz)));
        gl_FragColor=vec4(c,1.0);
      }`,
  });
  return new Mesh(geo, mat);
}

// ---------- сетка и подписи ----------
function gridLines(color) {
  const p = [];
  for (let k = 0; k <= N; k++) {
    const v = k - 4;
    p.push(-4, 0, v, 4, 0, v, v, 0, -4, v, 0, 4);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(p, 3));
  const m = new LineSegments(g, new LineBasicMaterial({ color, transparent: true, opacity: 0.4, depthWrite: false }));
  m.position.y = 0.075;
  return m;
}
function frameRim() {
  const g = new Group(), mat = new MeshStandardMaterial({ color: '#1d242d', metalness: 0.6, roughness: 0.4, flatShading: true });
  for (const [w, d, x, z] of [[8.5, 0.25, 0, -4.13], [8.5, 0.25, 0, 4.13], [0.25, 8.5, -4.13, 0], [0.25, 8.5, 4.13, 0]]) {
    const m = new Mesh(new BoxGeometry(w, 0.12, d), mat); m.position.set(x, 0.02, z); g.add(m);
  }
  return g;
}
function labels(color) {
  const S = 1024, U = S / 10, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `800 ${Math.round(U * 0.5)}px Onest, system-ui, sans-serif`;
  for (let k = 0; k < N; k++) {
    x.fillText(LET[k], (k + 1.5) * U, 0.55 * U);
    x.fillText(String(k + 1), 0.5 * U, (k + 1.5) * U);
  }
  const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace; tex.anisotropy = 4;
  const m = new Mesh(new PlaneGeometry(10, 10), new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(0, 0.09, 0);
  return m;
}

// ---------- корабли: корпус по контуру, палуба, надстройки, башни ----------
const MAT = {
  hull: new MeshStandardMaterial({ color: '#3d4754', metalness: 0.35, roughness: 0.55, flatShading: true }),
  deck: new MeshStandardMaterial({ color: '#8d99a6', metalness: 0.1, roughness: 0.8, flatShading: true }),
  top: new MeshStandardMaterial({ color: '#d5dbe2', metalness: 0.15, roughness: 0.6, flatShading: true }),
  gun: new MeshStandardMaterial({ color: '#5a6573', metalness: 0.5, roughness: 0.45, flatShading: true }),
  belt: new MeshStandardMaterial({ color: '#a8322a', roughness: 0.7, flatShading: true }),
  wreck: new MeshStandardMaterial({ color: '#25282d', roughness: 0.95, flatShading: true, emissive: '#2a0d04', emissiveIntensity: 0.6 }),
};
function outline(L, w) {
  const a = -L / 2, b = L / 2, s = new Shape();
  s.moveTo(a + 0.06, -w * 0.82); s.lineTo(b - 0.42, -w);
  s.quadraticCurveTo(b - 0.06, -w * 0.62, b, 0);
  s.quadraticCurveTo(b - 0.06, w * 0.62, b - 0.42, w);
  s.lineTo(a + 0.06, w * 0.82); s.quadraticCurveTo(a, 0, a + 0.06, -w * 0.82);
  return s;
}
function turret(x, rot = 0) {
  const g = new Group();
  const base = new Mesh(new CylinderGeometry(0.1, 0.12, 0.07, 10), MAT.gun); base.position.y = 0.035; g.add(base);
  for (const z of [-0.035, 0.035]) { const b = new Mesh(new BoxGeometry(0.22, 0.025, 0.025), MAT.gun); b.position.set(0.12, 0.05, z); g.add(b); }
  g.position.set(x, 0.17, 0); g.rotation.y = rot;
  return g;
}
function box(w, h, d, x, y, z, m = MAT.top) { const b = new Mesh(new BoxGeometry(w, h, d), m); b.position.set(x, y, z); return b; }
function funnel(x) { const f = new Mesh(new CylinderGeometry(0.05, 0.065, 0.2, 8), MAT.gun); f.position.set(x, 0.3, 0); f.rotation.z = 0.15; return f; }

function shipModel(len, wreck = false) {
  const L = len - 0.14, w = len === 1 ? 0.2 : 0.29, g = new Group();
  const hull = new ExtrudeGeometry(outline(L, w), { depth: 0.2, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 1, curveSegments: 5 });
  hull.rotateX(-Math.PI / 2); hull.translate(0, -0.06, 0);
  g.add(new Mesh(hull, wreck ? MAT.wreck : MAT.hull));
  const belt = new ExtrudeGeometry(outline(L * 1.005, w * 1.02), { depth: 0.035, bevelEnabled: false, curveSegments: 5 });
  belt.rotateX(-Math.PI / 2); belt.translate(0, -0.03, 0);
  g.add(new Mesh(belt, wreck ? MAT.wreck : MAT.belt));
  const deck = new ShapeGeometry(outline(L * 0.9, w * 0.82), 5); deck.rotateX(-Math.PI / 2); deck.translate(0, 0.168, 0);
  g.add(new Mesh(deck, wreck ? MAT.wreck : MAT.deck));
  const T = wreck ? MAT.wreck : MAT.top;
  if (len === 1) { g.add(box(0.26, 0.12, 0.2, -0.05, 0.22, 0, T)); g.add(box(0.06, 0.16, 0.06, -0.05, 0.34, 0, T)); }
  if (len === 2) { g.add(turret(0.45)); g.add(box(0.34, 0.16, 0.3, -0.05, 0.25, 0, T)); g.add(box(0.16, 0.12, 0.22, -0.08, 0.38, 0, T)); g.add(funnel(-0.35)); }
  if (len === 3) { g.add(turret(0.85)); g.add(turret(-0.95, Math.PI)); g.add(box(0.5, 0.18, 0.34, 0.15, 0.26, 0, T)); g.add(box(0.24, 0.16, 0.26, 0.2, 0.42, 0, T)); g.add(funnel(-0.3)); }
  if (len === 4) { g.add(turret(1.3)); g.add(turret(0.85)); g.add(turret(-1.35, Math.PI)); g.add(box(0.8, 0.2, 0.38, 0.0, 0.27, 0, T)); g.add(box(0.36, 0.22, 0.3, 0.15, 0.46, 0, T)); g.add(box(0.08, 0.3, 0.08, 0.2, 0.7, 0, T)); g.add(funnel(-0.25)); g.add(funnel(-0.55)); }
  return g;
}
function placeShip(m, cells) {
  const c = cells.map(at), mid = c.reduce((s, v) => s.add(v), new Vector3()).multiplyScalar(1 / c.length);
  m.position.copy(mid);
  if (cells.length > 1 && cells[1] - cells[0] === N) m.rotation.y = -Math.PI / 2;
  return m;
}
// связные группы клеток «убит»: так на чужом поле видно потопленные корабли
function sunkGroups(shot) {
  const seen = new Set(), out = [];
  for (let i = 0; i < N * N; i++) {
    if (shot[i] !== '3' || seen.has(i)) continue;
    const g = [], st = [i]; seen.add(i);
    while (st.length) {
      const j = st.pop(); g.push(j);
      const x = j % N, y = (j / N) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = x + dx, b = y + dy, k = b * N + a;
        if (a >= 0 && a < N && b >= 0 && b < N && shot[k] === '3' && !seen.has(k)) { seen.add(k); st.push(k); }
      }
    }
    out.push(g.sort((p, q) => p - q));
  }
  return out;
}

// ---------- частицы: огонь, дым, брызги ----------
let DOT = null;
function dotTex() {
  if (DOT) return DOT;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  DOT = new CanvasTexture(c);
  return DOT;
}
class Particles {
  constructor(n, additive) {
    this.n = n; this.list = [];
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.size = new Float32Array(n);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('color', new BufferAttribute(this.col, 4));
    g.setAttribute('size', new BufferAttribute(this.size, 1));
    this.mat = new ShaderMaterial({
      uniforms: { map: { value: dotTex() }, scale: { value: 400 } },
      vertexShader: `attribute float size; attribute vec4 color; uniform float scale; varying vec4 vC;
        void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=size*scale/-mv.z; gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec4 vC; void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vC.rgb,vC.a*t.a); }`,
      transparent: true, depthWrite: false, blending: additive ? AdditiveBlending : NormalBlending,
    });
    this.obj = new Points(g, this.mat); this.obj.frustumCulled = false;
  }
  add(p) { if (this.list.length < this.n) this.list.push(p); }
  step(dt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i]; p.age += dt;
      if (p.age >= p.life) { L[i] = L[L.length - 1]; L.pop(); continue; }
      p.v.y -= (p.g || 0) * dt; p.p.addScaledVector(p.v, dt);
    }
    for (let i = 0; i < this.n; i++) {
      const p = L[i];
      if (!p) { this.col[i * 4 + 3] = 0; this.size[i] = 0; continue; }
      const u = p.age / p.life, c0 = p.c0, c1 = p.c1;
      this.pos.set([p.p.x, p.p.y, p.p.z], i * 3);
      this.col[i * 4] = c0.r + (c1.r - c0.r) * u; this.col[i * 4 + 1] = c0.g + (c1.g - c0.g) * u; this.col[i * 4 + 2] = c0.b + (c1.b - c0.b) * u;
      this.col[i * 4 + 3] = p.a * (u < 0.15 ? u / 0.15 : 1 - (u - 0.15) / 0.85);
      this.size[i] = p.s0 + (p.s1 - p.s0) * u;
    }
    const g = this.obj.geometry;
    g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = g.attributes.size.needsUpdate = true;
  }
}
const C = { fire0: new Color('#fff1a8'), fire1: new Color('#ff3c00'), smoke0: new Color('#5a5f66'), smoke1: new Color('#1c1e22'), white: new Color('#ffffff'), foam: new Color('#b9dcff') };
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- поле ----------
export class Board3D {
  constructor(host, { pick = null, mini = false, aspect = 1, cam = null, bg = null } = {}) {
    this.host = host; this.pick = pick; this.mini = mini; this.aspect = aspect;
    this.accent = cssVar('--acc', '#9147ff');
    const fade = bg || cssVar('--bg2', '#18181b');
    this.r = new WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    this.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.r.setClearColor(fade);
    this.r.domElement.className = 'b3c';
    host.append(this.r.domElement);
    const S = this.scene = new Scene();
    this.cam = new PerspectiveCamera(mini ? 33 : 35, aspect, 0.1, 80);
    const cp = cam || (mini ? [0, 16.4, 3.3] : [0, 14.2, 7.2]);
    this.cam.position.set(...cp); this.cam.lookAt(0, 0, mini ? 0.12 : 0.32);
    this.camBase = this.cam.position.clone();
    S.add(new HemisphereLight('#a9c7ff', '#0a0f18', 1.25));
    const sun = new DirectionalLight('#fff6e8', 2.4); sun.position.set(4, 9, 5); S.add(sun);
    this.flash = new PointLight('#ff8a3c', 0, 6, 2); S.add(this.flash);
    this.water = water(this.accent, fade); S.add(this.water);
    S.add(frameRim());
    this.grid = gridLines(new Color(this.accent).lerp(new Color('#9fdcff'), 0.55)); S.add(this.grid);
    S.add(labels(mini ? '#7f93ab' : '#a9bbd0'));
    // прицел
    this.aimG = new Group();
    const sq = new Mesh(new PlaneGeometry(0.94, 0.94), new MeshBasicMaterial({ color: this.accent, transparent: true, opacity: 0.32, blending: AdditiveBlending, depthWrite: false }));
    sq.rotation.x = -Math.PI / 2;
    const ring = new Mesh(new RingGeometry(0.28, 0.36, 28), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false, side: DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.01;
    this.aimG.add(sq, ring); this.aimG.position.y = 0.1; this.aimG.visible = false; this.aimRing = ring;
    this.hover = new Mesh(new PlaneGeometry(0.94, 0.94), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.1, depthWrite: false }));
    this.hover.rotation.x = -Math.PI / 2; this.hover.position.y = 0.095; this.hover.visible = false;
    this.lastM = new Mesh(new RingGeometry(0.4, 0.46, 4, 1), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false }));
    this.lastM.rotation.set(-Math.PI / 2, 0, Math.PI / 4); this.lastM.position.y = 0.1; this.lastM.visible = false;
    S.add(this.aimG, this.hover, this.lastM);
    this.fx = new Particles(500, true); this.smoke = new Particles(420, false);
    S.add(this.smoke.obj, this.fx.obj);
    this.ships = new Map(); this.marks = new Map(); this.fires = new Map(); this.rings = [];
    this.shot = null; this.shipsSig = ''; this.t = 0; this.shake = 0; this.active = false; this.aim = -1;
    // касания: тап по клетке
    this.ray = new Raycaster(); this.plane = new Plane(new Vector3(0, 1, 0), -0.075);
    const cell = e => {
      const b = this.r.domElement.getBoundingClientRect(), v = new Vector2(((e.clientX - b.left) / b.width) * 2 - 1, -((e.clientY - b.top) / b.height) * 2 + 1);
      this.ray.setFromCamera(v, this.cam);
      const p = this.ray.ray.intersectPlane(this.plane, new Vector3());
      if (!p) return -1;
      const x = Math.floor(p.x + 4), z = Math.floor(p.z + 4);
      return x >= 0 && x < N && z >= 0 && z < N ? z * N + x : -1;
    };
    const el = this.r.domElement;
    if (pick) {
      el.style.touchAction = 'manipulation';
      el.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; const i = cell(e); this.hoverAt(this.active && i >= 0 && this.shot?.[i] === '0' ? i : -1); el.style.cursor = this.hover.visible ? 'pointer' : 'default'; });
      el.addEventListener('pointerleave', () => this.hoverAt(-1));
      el.addEventListener('click', e => { const i = cell(e); if (i >= 0) pick(i); });
    }
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    this.vis = true;
    this.io = new IntersectionObserver(es => { this.vis = es[0].isIntersecting; }); this.io.observe(host);
    this.resize();
    this.prev = performance.now();
    const loop = now => { this.raf = requestAnimationFrame(loop); if (!this.vis || document.hidden) { this.prev = now; return; } this.frame(Math.min(0.05, (now - this.prev) / 1000)); this.prev = now; };
    this.raf = requestAnimationFrame(loop);
  }
  resize() {
    const w = this.host.clientWidth || 300, h = Math.round(w / this.aspect);
    this.r.setSize(w, h, false);
    this.r.domElement.style.width = '100%'; this.r.domElement.style.height = 'auto'; this.r.domElement.style.aspectRatio = `${this.aspect}`;
    this.cam.aspect = this.aspect; this.cam.updateProjectionMatrix();
    const s = h * this.r.getPixelRatio() * 0.9;
    this.fx.mat.uniforms.scale.value = s; this.smoke.mat.uniforms.scale.value = s;
  }
  hoverAt(i) { this.hover.visible = i >= 0 && i !== this.aim; if (i >= 0) this.hover.position.set(at(i).x, 0.095, at(i).z); }

  // данные поля: shot — 64 символа (0 пусто, 1 мимо, 2 ранил, 3 убит), ships — корабли (только своё поле)
  set({ shot, ships = null, last = -1, active = false, aim = -1, sinkOwn = true }) {
    const first = this.shot == null, prev = this.shot || '0'.repeat(N * N);
    this.active = active; this.aim = active ? aim : -1;
    this.grid.material.opacity = active ? 0.65 : this.mini ? 0.28 : 0.38;
    this.aimG.visible = this.aim >= 0;
    if (this.aim >= 0) { const p = at(this.aim); this.aimG.position.set(p.x, 0.1, p.z); this.hover.visible = false; }
    this.lastM.visible = last >= 0;
    if (last >= 0) { const p = at(last); this.lastM.position.set(p.x, 0.1, p.z); }
    // свои корабли
    const sig = ships ? JSON.stringify(ships) : '';
    if (sig !== this.shipsSig) {
      for (const m of this.ships.values()) this.scene.remove(m.g);
      this.ships.clear(); this.shipsSig = sig;
      (ships || []).forEach((cells, k) => { const g = placeShip(shipModel(cells.length), cells); this.scene.add(g); this.ships.set('s' + k, { g, cells, phase: Math.random() * 6, sunk: false, sink: 0 }); });
    }
    // потопленные на чужом поле: обломки
    if (!ships) {
      for (const grp of sunkGroups(shot)) {
        const key = 'w' + grp[0];
        if (this.ships.has(key)) continue;
        const g = placeShip(shipModel(grp.length, true), grp); this.scene.add(g);
        this.ships.set(key, { g, cells: grp, phase: Math.random() * 6, sunk: true, sink: first ? 1 : 0, wreck: true });
      }
    }
    for (const s of this.ships.values()) if (!s.wreck && s.cells.every(c => shot[c] === '3') && !s.sunk) { s.sunk = true; if (first) s.sink = 1; }
    // отметки и эффекты по каждой клетке
    const fresh = [];
    for (let i = 0; i < N * N; i++) {
      const a = prev[i], b = shot[i];
      if (a === b) continue;
      this.mark(i, b);
      if (!first) fresh.push([i, a, b]);
    }
    if (!first) {
      const shots = fresh.filter(([, a]) => a === '0');
      const hits = fresh.filter(([, , b]) => b === '2' || b === '3');
      const boom = fresh.filter(([, a, b]) => (b === '2' || b === '3') && (a === '0' || a === '1'));
      if (boom.length) { for (const [i] of boom) this.explode(i, fresh.some(f => f[2] === '3')); }
      else if (shots.length === 1 && shots[0][2] === '1') this.splash(shots[0][0]);
      else if (hits.length) this.explode(hits[0][0], true);
    }
    this.shot = shot;
  }
  mark(i, s) {
    const old = this.marks.get(i); if (old) { this.scene.remove(old); this.marks.delete(i); }
    const f = this.fires.get(i); if (f && s !== '2' && s !== '3') this.fires.delete(i);
    const p = at(i);
    if (s === '1') {
      const g = new Group();
      const buoy = new Mesh(new CylinderGeometry(0.07, 0.1, 0.16, 8), new MeshStandardMaterial({ color: '#e8eef5', roughness: 0.6, flatShading: true }));
      buoy.position.y = 0.06; g.add(buoy);
      const ring = new Mesh(new RingGeometry(0.15, 0.2, 20), new MeshBasicMaterial({ color: '#cfe6ff', transparent: true, opacity: 0.45, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.08; g.add(ring);
      g.position.set(p.x, 0, p.z); g.userData.bob = Math.random() * 6;
      this.scene.add(g); this.marks.set(i, g);
    } else if (s === '2' || s === '3') {
      const g = new Group(); g.position.set(p.x, 0, p.z);
      const glow = new Mesh(new PlaneGeometry(1.1, 1.1), new MeshBasicMaterial({ map: dotTex(), color: s === '2' ? '#ff6a1a' : '#7a2a10', transparent: true, opacity: s === '2' ? 0.9 : 0.5, blending: AdditiveBlending, depthWrite: false }));
      glow.rotation.x = -Math.PI / 2; glow.position.y = 0.11; g.add(glow); g.userData.glow = glow;
      const ring = new Mesh(new RingGeometry(0.36, 0.45, 4, 1), new MeshBasicMaterial({ color: s === '2' ? '#ff5a3d' : '#8a2416', transparent: true, opacity: 0.85, depthWrite: false }));
      ring.rotation.set(-Math.PI / 2, 0, Math.PI / 4); ring.position.y = 0.1; g.add(ring);
      if (!this.shipsSig) for (let k = 0; k < 4; k++) { const d = new Mesh(new BoxGeometry(rnd(0.08, 0.16), 0.04, rnd(0.05, 0.1)), MAT.wreck); d.position.set(rnd(-0.25, 0.25), 0.04, rnd(-0.25, 0.25)); d.rotation.y = rnd(0, 3); g.add(d); }
      g.userData.bob = Math.random() * 6; g.userData.burn = s === '2';
      this.scene.add(g); this.marks.set(i, g);
      this.fires.set(i, { big: s === '2' });
    }
  }
  splash(i) {
    const p = at(i);
    for (let k = 0; k < 46; k++) this.smoke.add({ p: new Vector3(p.x + rnd(-0.12, 0.12), 0.05, p.z + rnd(-0.12, 0.12)), v: new Vector3(rnd(-0.6, 0.6), rnd(2.2, 4.2), rnd(-0.6, 0.6)), g: 9, age: 0, life: rnd(0.6, 1.0), c0: C.white, c1: C.foam, a: 0.9, s0: rnd(0.12, 0.2), s1: 0.05 });
    const ring = new Mesh(new RingGeometry(0.2, 0.28, 32), new MeshBasicMaterial({ color: '#dff0ff', transparent: true, opacity: 0.8, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(p.x, 0.09, p.z); this.scene.add(ring);
    this.rings.push({ m: ring, age: 0, life: 1.1 });
  }
  explode(i, big) {
    const p = at(i);
    for (let k = 0; k < (big ? 90 : 60); k++) {
      const dir = new Vector3(rnd(-1, 1), rnd(0.4, 1.6), rnd(-1, 1)).normalize().multiplyScalar(rnd(1.2, big ? 4 : 3));
      this.fx.add({ p: new Vector3(p.x, 0.2, p.z), v: dir, g: 3, age: 0, life: rnd(0.4, 0.9), c0: C.fire0, c1: C.fire1, a: 1, s0: rnd(0.35, 0.6), s1: 0.1 });
    }
    for (let k = 0; k < 24; k++) this.smoke.add({ p: new Vector3(p.x + rnd(-0.2, 0.2), 0.3, p.z + rnd(-0.2, 0.2)), v: new Vector3(rnd(-0.4, 0.4), rnd(0.6, 1.4), rnd(-0.4, 0.4)), g: -0.2, age: 0, life: rnd(1.2, 2.2), c0: C.smoke0, c1: C.smoke1, a: 0.75, s0: 0.3, s1: 0.9 });
    this.flash.position.set(p.x, 0.8, p.z); this.flash.intensity = big ? 40 : 26;
    this.shake = this.mini ? 0.05 : big ? 0.22 : 0.14;
  }
  frame(dt) {
    this.t += dt;
    const t = this.t;
    this.water.material.uniforms.t.value = t;
    for (const s of this.ships.values()) {
      if (s.sunk) s.sink = Math.min(1, s.sink + dt * 0.6);
      const k = s.sink;
      s.g.position.y = Math.sin(t * 1.3 + s.phase) * 0.025 * (1 - k) - 0.2 * k;
      s.g.rotation.x = Math.sin(t * 1.1 + s.phase) * 0.03 * (1 - k) + 0.22 * k;
      s.g.rotation.z = Math.sin(t * 0.9 + s.phase * 2) * 0.02 * (1 - k) + 0.12 * k;
    }
    for (const m of this.marks.values()) {
      if (m.userData.bob != null) m.position.y = Math.sin(t * 2 + m.userData.bob) * 0.02;
      if (m.userData.glow) m.userData.glow.material.opacity = (m.userData.burn ? 0.75 : 0.4) + Math.sin(t * 9 + m.userData.bob) * 0.12 + Math.sin(t * 23 + m.userData.bob) * 0.06;
    }
    // огонь на раненых клетках, дым над потопленными
    for (const [i, f] of this.fires) {
      const p = at(i);
      const sm = this.mini ? 0.7 : 1;
      if (Math.random() < dt * (f.big ? 34 : 10)) this.fx.add({ p: new Vector3(p.x + rnd(-0.16, 0.16), 0.18, p.z + rnd(-0.16, 0.16)), v: new Vector3(rnd(-0.12, 0.12), rnd(0.7, 1.3), rnd(-0.12, 0.12)), g: 0, age: 0, life: rnd(0.4, 0.8), c0: C.fire0, c1: C.fire1, a: f.big ? 1 : 0.55, s0: (f.big ? 0.62 : 0.34) * sm, s1: 0.1 });
      if (Math.random() < dt * (f.big ? 6 : 8)) this.smoke.add({ p: new Vector3(p.x, 0.5, p.z), v: new Vector3(rnd(-0.1, 0.2), rnd(0.5, 0.9), rnd(-0.1, 0.1)), g: -0.05, age: 0, life: rnd(1.6, 2.8), c0: C.smoke0, c1: C.smoke1, a: 0.55, s0: 0.3 * sm, s1: 1.0 * sm });
    }
    for (let k = this.rings.length - 1; k >= 0; k--) {
      const r = this.rings[k]; r.age += dt; const u = r.age / r.life;
      r.m.scale.setScalar(1 + u * 3); r.m.material.opacity = 0.8 * (1 - u);
      if (u >= 1) { this.scene.remove(r.m); r.m.geometry.dispose(); r.m.material.dispose(); this.rings.splice(k, 1); }
    }
    this.fx.step(dt); this.smoke.step(dt);
    this.flash.intensity = Math.max(0, this.flash.intensity - dt * 70);
    if (this.aimG.visible) { const u = (Math.sin(t * 6) + 1) / 2; this.aimRing.scale.setScalar(0.9 + u * 0.25); }
    this.shake = Math.max(0, this.shake - dt * 0.6);
    this.cam.position.set(this.camBase.x + rnd(-1, 1) * this.shake, this.camBase.y + rnd(-1, 1) * this.shake * 0.5, this.camBase.z);
    this.r.render(this.scene, this.cam);
  }
  // один кадр без анимации: для проверок и скриншотов
  still(sec = 0.5) { for (let k = 0; k < Math.round(sec * 30); k++) this.frame(1 / 30); }
  destroy() {
    cancelAnimationFrame(this.raf); this.ro.disconnect(); this.io.disconnect();
    this.scene.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    this.r.dispose(); this.r.forceContextLoss?.(); this.r.domElement.remove();
  }
}

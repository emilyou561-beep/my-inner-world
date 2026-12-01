import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Batch, tex, aoComposer } from './kit';
import { addSnow } from './snow';
import './style.css';

// Scene 006: THE BLUE HOUR.
// A loft in an old brick mill, one floor above a snowy street. Floor-to-ceiling steel windows wrap
// the corner of the living room; outside it is the blue moment after sunset, snow falling, street
// lamps coming on. Inside: exposed red brick, a concrete ceiling on black steel beams, a cognac
// leather sectional, a fig tree in the window corner, warm lamps. Through a steel-and-glass
// partition you can see into the bedroom.
// Plan (metres, x east, z south): living room x 0..5.2, z 0..6.4, windows on the north (4 bays) and west (3 bays);
// bathroom to the south-west, corridor in the middle, bedroom to the south-east.

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('App root was not found.');
app.innerHTML = `
  <div id="scene" aria-label="Brick loft at dusk with snow falling outside the windows"></div>
  <header><div class="eyebrow">CONCRETE WORLD / 006</div><h1>THE BLUE HOUR</h1></header>
  <aside aria-label="Scene controls">
    <button id="prev" type="button">SCENE 005</button>
    <button id="first" type="button">SCENE 001</button>
    <button id="hide" type="button">HIDE UI</button>
  </aside>
  <button id="show" type="button" hidden>SHOW UI</button>`;

const W = 5.2, L = 6.4, H = 3.9, T = 0.32;        // living room width, length, ceiling height, wall thickness
const WEST_LEN = 3.9;                              // the west windows (three bays), brick beyond
const GY = -8.6;                                    // street level: the loft is on the third floor
const BW = 2.6, PX = 3.9, BATHZ = L + 3.2;          // bathroom east wall, bedroom partition, bathroom south wall
const BX = 8.4, BZ = L + 4.6, CZ = L + 5.8;         // bedroom east wall, bedroom south wall, corridor end

// ---------------------------------------------------------------- renderer
const DUSK = new THREE.Color(0x2b4aa0);
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(DUSK, 0.0065);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.05, 900);
camera.position.set(3.25, 1.62, 5.95);
camera.rotation.order = 'YXZ';
let yaw = 0.5, pitch = 0.02;
camera.rotation.set(pitch, yaw, 0);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.querySelector('#scene')!.appendChild(renderer.domElement);
RectAreaLightUniformsLib.init();

let seed = 11;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, color = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c); if (color) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function noise(g: CanvasRenderingContext2D, w: number, h: number, n: number, rgb: string, a0: number, a1: number, s0 = 1, s1 = 3) {
  for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${rgb},${a0 + rnd() * (a1 - a0)})`; const s = s0 + rnd() * (s1 - s0); g.fillRect(rnd() * w, rnd() * h, s, s); }
}

// ---------------------------------------------------------------- textures
// Old mill brick, 1.2 m x 1.2 m per tile: 16 courses of five bricks in running bond, with a header
// course every sixth row (American bond). Each brick gets its own fired colour, burnt ends,
// speckle, chipped arrises; a few are sooty or have white salt bloom. A matching bump map.
const BRICK_COLS = ['#8e3b2a', '#9a4430', '#a34e36', '#86372a', '#7a3326', '#a95a3e', '#913f2c', '#6e2e24', '#b0613f', '#83402f'];
const brickLayout: { x: number; y: number; w: number; h: number }[] = [];
{
  const course = 64, mortar = 7;
  for (let r = 0; r < 24; r++) {
    const header = r % 6 === 5;
    const bw = header ? 1536 / 16 : 1536 / 8;
    const off = header ? bw / 2 : (r % 2) * bw / 2;
    for (let x = -off; x < 1536; x += bw) brickLayout.push({ x: x + mortar / 2, y: r * course + mortar / 2, w: bw - mortar, h: course - mortar });
  }
}
const brickMap = canvasTex(1536, 1536, (g) => {
  g.fillStyle = '#7d756b'; g.fillRect(0, 0, 1536, 1536);                         // old lime mortar
  noise(g, 1536, 1536, 20000, '70,64,58', 0.1, 0.35, 1, 3);
  for (const b of brickLayout) {
    const base = pick(BRICK_COLS);
    g.fillStyle = base; g.fillRect(b.x, b.y, b.w, b.h);
    const gr = g.createLinearGradient(b.x, 0, b.x + b.w, 0);                     // burnt / pale ends
    const e = rnd() < 0.5 ? '40,18,14' : '190,120,90';
    gr.addColorStop(0, `rgba(${e},${rnd() * 0.35})`); gr.addColorStop(0.3, 'rgba(0,0,0,0)'); gr.addColorStop(0.7, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(${e},${rnd() * 0.35})`);
    g.fillStyle = gr; g.fillRect(b.x, b.y, b.w, b.h);
    g.save(); g.beginPath(); g.rect(b.x, b.y, b.w, b.h); g.clip();
    for (let i = 0; i < 140; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '30,12,8' : '210,150,120'},${0.08 + rnd() * 0.18})`; g.fillRect(b.x + rnd() * b.w, b.y + rnd() * b.h, 1 + rnd() * 3, 1 + rnd() * 2); }
    if (rnd() < 0.12) { g.fillStyle = `rgba(25,18,16,${0.25 + rnd() * 0.35})`; g.fillRect(b.x, b.y, b.w, b.h); }      // soot
    if (rnd() < 0.07) { const rg = g.createRadialGradient(b.x + b.w * rnd(), b.y + b.h, 2, b.x + b.w / 2, b.y + b.h, b.w * 0.6); rg.addColorStop(0, 'rgba(235,230,220,0.55)'); rg.addColorStop(1, 'rgba(235,230,220,0)'); g.fillStyle = rg; g.fillRect(b.x, b.y, b.w, b.h); } // efflorescence
    g.restore();
    g.fillStyle = 'rgba(255,220,190,0.10)'; g.fillRect(b.x, b.y, b.w, 3);          // top arris catches light
    g.fillStyle = 'rgba(20,8,6,0.25)'; g.fillRect(b.x, b.y + b.h - 3, b.w, 3);
  }
});
const brickBump = canvasTex(1536, 1536, (g) => {
  g.fillStyle = '#262626'; g.fillRect(0, 0, 1536, 1536);
  noise(g, 1536, 1536, 12000, '0,0,0', 0.2, 0.5, 1, 4);
  for (const b of brickLayout) {
    const v = 175 + Math.floor(rnd() * 50);
    g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(b.x + 2, b.y + 2, b.w - 4, b.h - 4);
    for (let i = 0; i < 90; i++) { const d = Math.floor(rnd() * 90); g.fillStyle = `rgba(${d},${d},${d},0.5)`; g.fillRect(b.x + rnd() * b.w, b.y + rnd() * b.h, 1 + rnd() * 4, 1 + rnd() * 3); }
    for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(40,40,40,0.9)'; const ex = rnd() < 0.5 ? b.x : b.x + b.w - 10; g.fillRect(ex + rnd() * 6, b.y + rnd() * b.h, 4 + rnd() * 8, 3 + rnd() * 8); } // chips
  }
}, false);
const brick = new THREE.MeshStandardMaterial({ map: brickMap, bumpMap: brickBump, bumpScale: 2.2, roughness: 0.9, color: 0xc4b2a6 });
// break up the tiling: broad world-space patches of soot and wear, darker toward the old ceiling
brick.onBeforeCompile = (sh) => {
  sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
  sh.fragmentShader = 'varying vec3 vWp;\nfloat bH(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }\nfloat bN(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(bH(i),bH(i+vec3(1,0,0)),f.x),mix(bH(i+vec3(0,1,0)),bH(i+vec3(1,1,0)),f.x),f.y),mix(mix(bH(i+vec3(0,0,1)),bH(i+vec3(1,0,1)),f.x),mix(bH(i+vec3(0,1,1)),bH(i+vec3(1,1,1)),f.x),f.y),f.z); }\n'
    + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
    float n = bN(vWp * 0.55) * 0.6 + bN(vWp * 1.7) * 0.4;
    diffuseColor.rgb *= mix(0.72, 1.12, n) * mix(1.0, 0.78, smoothstep(2.4, 3.9, vWp.y)) * mix(0.9, 1.0, smoothstep(0.0, 0.5, vWp.y));`);
};

// Concrete: the project's scanned concrete, lighter for the polished floor, darker for the slab above.
const cDiff = tex('./textures/concrete_diff_2k.jpg', true), cNor = tex('./textures/concrete_nor_gl_2k.jpg'), cRough = tex('./textures/concrete_rough_2k.jpg');
const ceilingMat = new THREE.MeshStandardMaterial({ map: cDiff, normalMap: cNor, normalScale: new THREE.Vector2(0.8, 0.8), roughnessMap: cRough, roughness: 1, color: 0x9d9a95 });
const floorDiff = canvasTex(1024, 1024, (g) => {
  g.fillStyle = '#9d9a95'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 120; i++) { const x = rnd() * 1024, y = rnd() * 1024, r = 60 + rnd() * 220; const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, `rgba(${rnd() < 0.5 ? '120,116,110' : '178,175,170'},${0.12 + rnd() * 0.14})`); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2); }
  noise(g, 1024, 1024, 26000, '70,68,64', 0.05, 0.18, 1, 2); noise(g, 1024, 1024, 9000, '220,218,212', 0.2, 0.5, 1, 2);
  g.strokeStyle = 'rgba(60,58,55,0.35)'; g.lineWidth = 1.5;                       // a hairline crack
  g.beginPath(); let cx = 100, cy = 300; g.moveTo(cx, cy); for (let i = 0; i < 40; i++) { cx += 12 + rnd() * 10; cy += (rnd() - 0.45) * 14; g.lineTo(cx, cy); } g.stroke();
});
floorDiff.repeat.set(0.25, 0.25);
const floorMat = new THREE.MeshStandardMaterial({ map: floorDiff, roughness: 0.3, metalness: 0, color: 0xe4ddd6, envMapIntensity: 1.0 });

const steel = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.48, metalness: 0.6 });
const galv = new THREE.MeshStandardMaterial({ color: 0x6d7175, roughness: 0.5, metalness: 0.8 });
const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.1, depthWrite: false, envMapIntensity: 0.6, side: THREE.DoubleSide });
const woodMap = canvasTex(512, 512, (g) => {
  g.fillStyle = '#8a6440'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 160; i++) { const y = rnd() * 512; g.strokeStyle = `rgba(${rnd() < 0.5 ? '60,38,20' : '170,130,90'},${0.15 + rnd() * 0.25})`; g.lineWidth = 0.5 + rnd() * 2; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 4 + (rnd() - 0.5) * 2); g.stroke(); }
  for (let i = 0; i < 6; i++) { const x = rnd() * 512, y = rnd() * 512; g.fillStyle = 'rgba(50,30,15,0.5)'; g.beginPath(); g.ellipse(x, y, 10, 4, 0, 0, Math.PI * 2); g.fill(); }
});
const wood = new THREE.MeshStandardMaterial({ map: woodMap, roughness: 0.55, color: 0xf0e0d0 });
const darkWood = new THREE.MeshStandardMaterial({ map: woodMap, roughness: 0.5, color: 0x6a5040 });
const leatherBump = canvasTex(512, 512, (g) => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 512);
  noise(g, 512, 512, 30000, '0,0,0', 0.05, 0.25, 1, 2); noise(g, 512, 512, 20000, '255,255,255', 0.05, 0.2, 1, 2);
  for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(40,40,40,${0.2 + rnd() * 0.3})`; g.lineWidth = 1 + rnd() * 2; g.beginPath(); const x = rnd() * 512, y = rnd() * 512; g.moveTo(x, y); g.quadraticCurveTo(x + (rnd() - 0.5) * 80, y + (rnd() - 0.5) * 30, x + (rnd() - 0.5) * 140, y + (rnd() - 0.5) * 40); g.stroke(); }
}, false);
const leatherMap = canvasTex(512, 512, (g) => {
  g.fillStyle = '#6e4628'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 60; i++) { const rg = g.createRadialGradient(rnd() * 512, rnd() * 512, 0, rnd() * 512, rnd() * 512, 60 + rnd() * 120); rg.addColorStop(0, `rgba(${rnd() < 0.5 ? '150,90,50' : '60,30,15'},0.25)`); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(0, 0, 512, 512); }
});
void leatherMap; void leatherBump;
// white boucle: tiny loops of yarn (bump + speckle) and a soft fabric sheen at grazing angles
const boucleBump = canvasTex(512, 512, (g) => {
  g.fillStyle = '#5a5a5a'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) { const v = 150 + Math.floor(rnd() * 105); g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 1 + rnd() * 1.5; g.beginPath(); g.arc(rnd() * 512, rnd() * 512, 1.5 + rnd() * 3, 0, Math.PI * 2); g.stroke(); }
}, false);
boucleBump.repeat.set(5, 5);
const boucleMap = canvasTex(512, 512, (g) => { g.fillStyle = '#efebe4'; g.fillRect(0, 0, 512, 512); noise(g, 512, 512, 30000, '205,198,186', 0.2, 0.6, 1, 3); noise(g, 512, 512, 15000, '255,255,252', 0.3, 0.7, 1, 2); });
boucleMap.repeat.set(5, 5);
const leather = new THREE.MeshPhysicalMaterial({ map: boucleMap, bumpMap: boucleBump, bumpScale: 3.5, roughness: 1, color: 0xffffff, sheen: 1, sheenColor: new THREE.Color(0xffffff), sheenRoughness: 0.75 });
const knitBump = canvasTex(256, 256, (g) => {
  g.fillStyle = '#404040'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) for (let x = 0; x < 256; x += 16) {
    g.fillStyle = '#d0d0d0'; g.beginPath(); g.ellipse(x + 4, y + 8, 3.5, 7, 0.5, 0, Math.PI * 2); g.fill(); g.beginPath(); g.ellipse(x + 12, y + 8, 3.5, 7, -0.5, 0, Math.PI * 2); g.fill();
  }
}, false);
knitBump.repeat.set(6, 6);
const knit = new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 0.95, bumpMap: knitBump, bumpScale: 1.2 });
const velvetRust = new THREE.MeshStandardMaterial({ color: 0x9a4a22, roughness: 0.8 });
const velvetCamel = new THREE.MeshStandardMaterial({ color: 0xa57a4c, roughness: 0.85 });
const velvetSage = new THREE.MeshStandardMaterial({ color: 0x6f7a5e, roughness: 0.85 });
const linen = new THREE.MeshStandardMaterial({ color: 0xd9d2c6, roughness: 0.95 });
const linenGrey = new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: 0.95 });
const rugMap = canvasTex(512, 512, (g) => {
  g.fillStyle = '#d8ccb6'; g.fillRect(0, 0, 512, 512);
  noise(g, 512, 512, 40000, '255,250,240', 0.1, 0.4, 1, 3); noise(g, 512, 512, 30000, '120,105,85', 0.08, 0.3, 1, 3);
});
const rugMat = new THREE.MeshStandardMaterial({ map: rugMap, bumpMap: rugMap, bumpScale: 4, roughness: 1 });
const ceramic = new THREE.MeshStandardMaterial({ color: 0xe9e5dc, roughness: 0.35 });
const potMat = new THREE.MeshStandardMaterial({ color: 0x5a5651, roughness: 0.85 });
const soil = new THREE.MeshStandardMaterial({ color: 0x2b2018, roughness: 1 });
const warmGlow = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffb15e, emissiveIntensity: 2.6 });
const warmShade = new THREE.MeshStandardMaterial({ color: 0xe9dcc4, emissive: 0xffa95c, emissiveIntensity: 0.35, roughness: 0.9, side: THREE.DoubleSide });

// ---------------------------------------------------------------- helpers
const b = new Batch(1.8);                // brick, world-UV'd so every wall shares one bond
const misc = new Batch(1);               // everything else that is a plain box
const m = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, shadow = true, parent: THREE.Object3D = scene) => {
  const mesh = new THREE.Mesh(geo, mat); mesh.position.set(x, y, z); mesh.castShadow = shadow; mesh.receiveShadow = true; parent.add(mesh); return mesh;
};
// box by its min/max corners
const bb = (batch: Batch, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, mat: THREE.Material) =>
  batch.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), mat);
const rbox = (w: number, h: number, d: number, r: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = scene) =>
  m(new RoundedBoxGeometry(w, h, d, 3, r), mat, x, y, z, true, parent);

// ---------------------------------------------------------------- shell
// floor (one slab under every room) and the concrete ceiling: cast panels with dark joints
m(new THREE.PlaneGeometry(BX + 1, CZ + 1).rotateX(-Math.PI / 2).translate((BX + 1) / 2 - 0.5, 0, (CZ + 1) / 2 - 0.5), floorMat, 0, 0, 0, false);
{
  const geos: THREE.BufferGeometry[] = [];
  const PW = 1.7, PD = 1.3;
  for (let x = 0; x < BX; x += PW) for (let z = 0; z < CZ; z += PD) {
    const w = Math.min(PW, BX - x) - 0.025, d = Math.min(PD, CZ - z) - 0.025;
    const g = new THREE.BoxGeometry(w, 0.3, d).rotateX(0);
    const uv = g.attributes.uv as THREE.BufferAttribute; const ox = rnd(), oz = rnd();
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * 0.25 + ox, uv.getY(i) * d * 0.25 + oz);
    g.translate(x + w / 2 + 0.0125, H + 0.15 + (rnd() - 0.5) * 0.012, z + d / 2 + 0.0125);
    geos.push(g);
  }
  const ceil = m(mergeGeometries(geos)!, ceilingMat, 0, 0, 0);
  ceil.castShadow = true;
  m(new THREE.BoxGeometry(BX + 2, 0.4, CZ + 2), new THREE.MeshStandardMaterial({ color: 0x050505 }), BX / 2, H + 0.5, CZ / 2);   // backing (no light leaks)
}
// steel I-beams spanning east-west under the slab, and one north-south over the bedroom
function iBeam(x0: number, x1: number, z: number, along: 'x' | 'z' = 'x') {
  const d = 0.42, f = 0.2, tw = 0.025;
  const parts: [number, number, number, number][] = [[0, d - 0.02, f, 0.025], [0, 0.0125, f, 0.025], [0, d / 2, tw, d]];
  for (const [, yy, w, h] of parts) {
    if (along === 'x') bb(misc, x0, H - d + yy - h / 2, z - w / 2, x1, H - d + yy + h / 2, z + w / 2, steel);
    else bb(misc, z - w / 2, H - d + yy - h / 2, x0, z + w / 2, H - d + yy + h / 2, x1, steel);
  }
}
for (const z of [1.6, 3.2, 4.8]) iBeam(0, W, z);
iBeam(L, BZ, 6.2, 'z');
// galvanised duct along the brick wall, with hangers
m(new THREE.CylinderGeometry(0.15, 0.15, CZ - 0.6, 24).rotateX(Math.PI / 2), galv, W - 0.4, H - 0.32, (CZ - 0.6) / 2 + 0.3, true);
for (let z = 0.8; z < CZ - 0.6; z += 1.6) { bb(misc, W - 0.42, H - 0.17, z, W - 0.38, H, z + 0.04, steel); m(new THREE.TorusGeometry(0.16, 0.01, 6, 24), steel, W - 0.4, H - 0.32, z + 0.02); }

// brick walls (the window walls are glass; see below)
bb(b, -T, -0.3, WEST_LEN, 0, H, CZ, brick);                         // west wall south of the windows, past the bathroom
bb(b, W, -0.3, -T, W + T, H, L, brick);                            // living room east wall
bb(b, 0, 0, L, BW, H, L + T, brick);                               // bathroom north wall
bb(b, BW, 0, L, BW + 0.16, H, BATHZ, brick);                       // bathroom east wall
bb(b, BW, 0, BATHZ, BW + 0.16, H, CZ, brick);                      // corridor west wall
bb(b, 0, 0, BATHZ, BW, H, BATHZ + T, brick);                       // bathroom south wall
bb(b, BW, 0, CZ, PX + 0.16, H, CZ + T, brick);                     // corridor end wall
bb(b, PX, 0, BZ, BX + T, H, BZ + T, brick);                        // bedroom south wall
bb(b, PX, 0, BZ - 0.01, PX + 0.16, H, CZ, brick);                  // corridor east wall past the bedroom
bb(b, W, 0, L - 0.3, BX + T, H, L, brick);                         // bedroom north wall (outside wall)
// building face below the windows, seen when looking down at the street
bb(b, -T, GY, -T, 0, -0.3, WEST_LEN, brick);
bb(b, -T, GY, -T, BX + T, -0.3, 0, brick);
bb(b, -T - 0.05, -0.32, -T - 0.05, W + T, 0, 0, new THREE.MeshStandardMaterial({ color: 0x6b6863, roughness: 0.9 }));   // stone sill band
bb(b, -T - 0.05, -0.32, 0, 0, 0, WEST_LEN, new THREE.MeshStandardMaterial({ color: 0x6b6863, roughness: 0.9 }));

// bedroom east wall: brick with a tall segmental-arched window (cut with a shape hole)
const ARCH = { z0: L + 1.3, z1: L + 3.3, y0: 0.5, y1: 2.65, rise: 0.4 };
{
  const s = new THREE.Shape(); s.moveTo(L, 0); s.lineTo(BZ, 0); s.lineTo(BZ, H); s.lineTo(L, H); s.lineTo(L, 0);
  const hole = new THREE.Path();
  const cz = (ARCH.z0 + ARCH.z1) / 2, half = (ARCH.z1 - ARCH.z0) / 2;
  const R = (half * half + ARCH.rise * ARCH.rise) / (2 * ARCH.rise), cy = ARCH.y1 + ARCH.rise - R, a0 = Math.asin(half / R);
  hole.moveTo(ARCH.z0, ARCH.y0); hole.lineTo(ARCH.z1, ARCH.y0); hole.lineTo(ARCH.z1, ARCH.y1);
  for (let i = 1; i <= 24; i++) { const a = -a0 + (2 * a0 * i) / 24; hole.lineTo(cz + Math.sin(-a) * R + 0 * a, cy + Math.cos(a) * R); }
  hole.lineTo(ARCH.z0, ARCH.y0);
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: T, bevelEnabled: false });
  const uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 1.8, uv.getY(i) / 1.8);
  g.rotateY(-Math.PI / 2);
  m(g, brick, BX + T, 0, 0);
  // rowlock arch of headers over the opening
  for (let i = 0; i <= 18; i++) {
    const a = -a0 * 1.05 + (2.1 * a0 * i) / 18;
    const r = R + 0.11;
    const bk = new THREE.Mesh(new THREE.BoxGeometry(T + 0.02, 0.22, 0.075), new THREE.MeshStandardMaterial({ color: pick([0x7d3426, 0x8e3f2c, 0x6c2c22]), roughness: 0.9 }));
    bk.position.set(BX + T / 2 - 0.005, cy + Math.cos(a) * r, cz - Math.sin(a) * r); bk.rotation.x = -a; bk.castShadow = true; scene.add(bk);
  }
  // steel window in the arch: frame, grid, glass
  const fr = (y0: number, y1: number, z0: number, z1: number) => bb(misc, BX + 0.05, y0, z0, BX + 0.12, y1, z1, steel);
  fr(ARCH.y0, ARCH.y0 + 0.07, ARCH.z0, ARCH.z1);
  for (const z of [ARCH.z0, cz - 0.03, ARCH.z1 - 0.06]) fr(ARCH.y0, ARCH.y1 + (z === cz - 0.03 ? ARCH.rise : 0.06), z, z + 0.06);
  for (let y = ARCH.y0 + 0.74; y < ARCH.y1; y += 0.74) fr(y, y + 0.035, ARCH.z0, ARCH.z1);
  fr(ARCH.y1, ARCH.y1 + 0.06, ARCH.z0, ARCH.z1);
  m(new THREE.PlaneGeometry(ARCH.z1 - ARCH.z0, ARCH.y1 + ARCH.rise - ARCH.y0).rotateY(-Math.PI / 2), glass, BX + 0.09, (ARCH.y0 + ARCH.y1 + ARCH.rise) / 2, cz, false);
  bb(misc, BX - 0.06, ARCH.y0 - 0.06, ARCH.z0 - 0.08, BX + 0.06, ARCH.y0, ARCH.z1 + 0.08, new THREE.MeshStandardMaterial({ color: 0xcfcac2, roughness: 0.7 }));  // sill
}

// ---------------------------------------------------------------- the corner windows
// Floor-to-ceiling steel windows on the north and west: black mullions every 1.1 m, a transom
// band, a fine glazing-bar grid, a cast-iron heating pipe along the floor.
function windowWall(len: number, place: (a: number, b: number, y0: number, y1: number, depth: number) => void) {
  const bays = Math.round(len / 1.3), bay = len / bays;
  for (let i = 0; i <= bays; i++) place(i * bay - 0.04, i * bay + 0.04, 0, H, 0.14);               // mullions
  for (const y of [0, 2.4, H - 0.08]) place(0, len, y, y + 0.08, 0.12);                     // transoms
  for (const y of [1.2, 3.15]) place(0, len, y, y + 0.025, 0.05);                            // glazing bars
  for (let i = 0; i < bays; i++) place(i * bay + bay / 2 - 0.0125, i * bay + bay / 2 + 0.0125, 0, H, 0.05);
}
windowWall(WEST_LEN, (a, c, y0, y1, d) => bb(misc, -d / 2, y0, a, d / 2, y1, c, steel));
windowWall(W, (a, c, y0, y1, d) => bb(misc, a, y0, -d / 2, c, y1, d / 2, steel));
bb(misc, -0.1, 0, -0.1, 0.1, H, 0.1, steel);                                    // corner post
m(new THREE.PlaneGeometry(WEST_LEN, H).rotateY(Math.PI / 2), glass, 0, H / 2, WEST_LEN / 2, false);
m(new THREE.PlaneGeometry(W, H), glass, W / 2, H / 2, 0, false);
const pipe = new THREE.MeshStandardMaterial({ color: 0x9a9690, roughness: 0.5, metalness: 0.6 });
m(new THREE.CylinderGeometry(0.035, 0.035, WEST_LEN, 10).rotateX(Math.PI / 2), pipe, 0.22, 0.14, WEST_LEN / 2);
m(new THREE.CylinderGeometry(0.035, 0.035, W, 10).rotateZ(Math.PI / 2), pipe, W / 2, 0.14, 0.22);

// ---------------------------------------------------------------- glass partition into the bedroom
// North side (x PX..W, facing the living room) and west side (x = PX, along the corridor),
// black steel grid like the windows, with a glazed door.
function partition(len: number, place: (a: number, c: number, y0: number, y1: number) => void, door?: [number, number]) {
  const n = Math.max(2, Math.round(len / 0.62)), bay = len / n;
  for (let i = 0; i <= n; i++) place(i * bay - 0.025, i * bay + 0.025, 0, H);
  for (const y of [0, 0.95, 2.2, 3.05, H - 0.05]) place(0, len, y, y + (y === 0 ? 0.06 : 0.035));
  if (door) { place(door[0] - 0.03, door[0] + 0.03, 0, 2.2); place(door[1] - 0.03, door[1] + 0.03, 0, 2.2); }
}
partition(W - PX, (a, c, y0, y1) => bb(misc, PX + a, y0, L - 0.03, PX + c, y1, L + 0.03, steel));
partition(BZ - L, (a, c, y0, y1) => bb(misc, PX - 0.03, y0, L + a, PX + 0.03, y1, L + c, steel), [1.0, 1.95]);
m(new THREE.PlaneGeometry(W - PX, H), glass, (W + PX) / 2, H / 2, L, false);
m(new THREE.PlaneGeometry(BZ - L, H).rotateY(Math.PI / 2), glass, PX, H / 2, (L + BZ) / 2, false);
bb(misc, PX - 0.08, 1.0, L + 1.06, PX - 0.04, 1.25, L + 1.09, galv);                // door pull

// doors: bathroom (black, closed) and the flat's front door at the end of the corridor
const doorMat = new THREE.MeshStandardMaterial({ color: 0x1d1e1f, roughness: 0.6 });
bb(misc, BW - 0.02, 0, L + 1.4, BW + 0.18, 2.25, L + 2.35, doorMat);
bb(misc, BW + 0.18, 1.0, L + 2.22, BW + 0.21, 1.04, L + 2.28, galv);
bb(misc, BW + 0.3, 0, CZ - 0.02, PX - 0.1, 2.3, CZ + 0.02, doorMat);
m(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 8).rotateZ(Math.PI / 2), galv, PX - 0.25, 1.05, CZ - 0.09);
// coat hooks, a bench and boots in the corridor
for (let i = 0; i < 4; i++) bb(misc, BW + 0.16, 1.75, CZ - 2.0 + i * 0.35, BW + 0.24, 1.78, CZ - 1.97 + i * 0.35, steel);
rbox(0.38, 0.06, 1.1, 0.02, wood, BW + 0.36, 0.44, CZ - 1.3); bb(misc, BW + 0.2, 0, CZ - 1.8, BW + 0.5, 0.42, CZ - 1.75, steel); bb(misc, BW + 0.2, 0, CZ - 0.85, BW + 0.5, 0.42, CZ - 0.8, steel);
const coat = new THREE.MeshStandardMaterial({ color: 0x3a3e46, roughness: 0.95 });
m(new THREE.CylinderGeometry(0.12, 0.24, 1.05, 12, 1, true), coat, BW + 0.38, 1.25, CZ - 1.98).scale.set(0.6, 1, 1);
m(new THREE.CylinderGeometry(0.1, 0.22, 0.9, 12, 1, true), new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.95, side: THREE.DoubleSide }), BW + 0.36, 1.32, CZ - 1.3).scale.set(0.6, 1, 1);

// ---------------------------------------------------------------- living room
// white boucle sectional: three seats along the west windows, a chaise returning along the north
const sofa = new THREE.Group(); scene.add(sofa);
{
  const X0 = 0.7, X1 = 1.72, Z0 = 1.45, Z1 = 4.75, CX = 3.0, CZ1 = 2.5;
  rbox(X1 - X0, 0.26, Z1 - Z0, 0.04, leather, (X0 + X1) / 2, 0.19, (Z0 + Z1) / 2, sofa);              // plinth
  rbox(CX - X1 + 0.02, 0.26, CZ1 - Z0, 0.04, leather, (X1 + CX) / 2, 0.19, (Z0 + CZ1) / 2, sofa);
  bb(misc, X0 + 0.05, 0, Z0 + 0.05, X1 - 0.05, 0.06, Z1 - 0.05, steel);
  bb(misc, X1 - 0.05, 0, Z0 + 0.05, CX - 0.05, 0.06, CZ1 - 0.05, steel);                               // recessed base shadow
  const sz = (Z1 - 0.2 - (Z0 + 0.22)) / 3;
  for (let i = 0; i < 3; i++) {
    const z0 = Z0 + 0.22 + i * sz, z1 = z0 + sz;
    const c = rbox(X1 - X0 - 0.24, 0.22, z1 - z0 - 0.02, 0.1, leather, (X0 + X1) / 2 + 0.1, 0.42, (z0 + z1) / 2, sofa);
    c.rotation.z = 0.02 * (rnd() - 0.5);
    const bk = rbox(0.28, 0.5, z1 - z0 - 0.03, 0.13, leather, X0 + 0.17, 0.72, (z0 + z1) / 2, sofa); bk.rotation.z = -0.16;
  }
  rbox(CX - X1 - 0.2, 0.2, CZ1 - Z0 - 0.24, 0.07, leather, (X1 + CX) / 2 - 0.08, 0.42, (Z0 + CZ1) / 2 + 0.1, sofa);   // chaise seat
  const cb = rbox(CX - X1 + 0.15, 0.5, 0.26, 0.1, leather, (X1 + CX) / 2 - 0.1, 0.72, Z0 + 0.17, sofa); cb.rotation.x = 0.16;
  rbox(X1 - X0 + 0.02, 0.62, 0.22, 0.08, leather, (X0 + X1) / 2, 0.36, Z0 + 0.1, sofa);                // back behind the corner
  rbox(0.22, 0.62, Z1 - Z0, 0.08, leather, X0 + 0.08, 0.36, (Z0 + Z1) / 2, sofa);
  rbox(X1 - X0, 0.58, 0.22, 0.08, leather, (X0 + X1) / 2, 0.38, Z1 - 0.09, sofa);                      // arm at the south end
  rbox(0.22, 0.58, CZ1 - Z0, 0.08, leather, CX - 0.09, 0.38, (Z0 + CZ1) / 2, sofa);                    // arm at the chaise end
  // cushions
  const cush = (mat: THREE.Material, x: number, z: number, ry: number, rx = 0) => { const c = rbox(0.48, 0.46, 0.15, 0.07, mat, x, 0.78, z, sofa); c.rotation.set(rx, ry, 0, 'YXZ'); c.scale.set(1, 1, 1 + rnd() * 0.15); };
  cush(velvetCamel, 1.0, Z0 + 0.43, Math.PI / 4, -0.2);
  cush(velvetRust, 1.02, 2.75, Math.PI / 2 - 0.15, -0.25);
  cush(velvetSage, 1.0, 3.95, Math.PI / 2 + 0.1, -0.22);
  cush(velvetRust, 2.2, Z0 + 0.33, 0.08, -0.25);
  // knitted throw over the south arm: a sheet bent over the arm and falling to the floor
  const len = 1.5, wid = 0.95, seg = 60;
  const g = new THREE.PlaneGeometry(wid, len, 16, seg); const p = g.attributes.position as THREE.BufferAttribute;
  const path = (s: number): [number, number] => {           // (z, y) along the drape, s in metres from the seat end
    if (s < 0.35) return [Z1 - 0.62 + s, 0.53 + s * 0.12];
    const a = Math.min(1, (s - 0.35) / 0.45);
    if (s < 0.8) return [Z1 - 0.27 + Math.sin(a * Math.PI / 2) * 0.27, 0.57 + Math.sin(a * Math.PI) * 0.1];
    return [Z1 + 0.04 + (s - 0.8) * 0.08, 0.6 - (s - 0.8) * 0.9];
  };
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), s = (p.getY(i) + len / 2);
    const [zz, yy] = path(s);
    const wr = Math.sin(u * 9 + s * 3) * 0.015 + Math.sin(u * 23) * 0.006;
    p.setXYZ(i, (X0 + X1) / 2 + 0.05 + u, Math.max(0.01, yy + wr + 0.07), zz + (s > 0.8 ? wr * 2 : 0));
  }
  g.computeVertexNormals();
  const throwMat = knit.clone(); throwMat.side = THREE.DoubleSide; throwMat.color.set(0x8c6a4e);
  m(g, throwMat, 0, 0, 0, true, sofa);
}

// rug, coffee table, things on it
m(new RoundedBoxGeometry(2.6, 0.03, 2.7, 2, 0.01), rugMat, 2.9, 0.015, 3.35, false);
{
  const tx = 2.55, tz = 3.35;
  rbox(1.5, 0.06, 0.85, 0.012, darkWood, tx, 0.4, tz);
  for (const [dx, dz] of [[-0.7, -0.38], [0.7, -0.38], [-0.7, 0.38], [0.7, 0.38]]) bb(misc, tx + dx - 0.02, 0, tz + dz - 0.02, tx + dx + 0.02, 0.37, tz + dz + 0.02, steel);
  bb(misc, tx - 0.66, 0.14, tz - 0.36, tx + 0.66, 0.16, tz + 0.36, darkWood);
  const books = [0x2d3a3a, 0xc9b994, 0x7d2e22];
  books.forEach((c, i) => { const bk = rbox(0.32 - i * 0.03, 0.04, 0.24 - i * 0.01, 0.005, new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }), tx - 0.35, 0.455 + i * 0.042, tz + 0.1); bk.rotation.y = 0.2 - i * 0.15; });
  m(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 20), ceramic, tx + 0.25, 0.48, tz - 0.12);
  m(new THREE.TorusGeometry(0.03, 0.008, 8, 16), ceramic, tx + 0.3, 0.48, tz - 0.12).rotation.y = Math.PI / 2;
  m(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 20), new THREE.MeshStandardMaterial({ color: 0x3a3a38, roughness: 0.4, metalness: 0.4 }), tx + 0.45, 0.47, tz + 0.18);
  m(new THREE.CylinderGeometry(0.042, 0.042, 0.06, 20), new THREE.MeshStandardMaterial({ color: 0xf2e8d5, roughness: 0.9 }), tx + 0.45, 0.52, tz + 0.18);
  m(new THREE.SphereGeometry(0.012, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), tx + 0.45, 0.575, tz + 0.18, false);
}
// low black sideboard on the brick wall with a warm strip under it, open shelves and a mirror above
{
  bb(misc, W - 0.46, 0.12, 1.1, W - 0.01, 0.78, 4.3, steel);
  rbox(0.5, 0.04, 3.25, 0.01, wood, W - 0.25, 0.8, 2.7);
  bb(misc, W - 0.42, 0.115, 1.12, W - 0.4, 0.12, 4.28, warmGlow);
  for (const z of [2.15, 3.25]) bb(misc, W - 0.465, 0.15, z - 0.003, W - 0.455, 0.75, z + 0.003, new THREE.MeshStandardMaterial({ color: 0x2a2b2d, roughness: 0.5 }));
  for (const y of [1.75, 2.35]) { rbox(0.3, 0.045, 1.9, 0.008, wood, W - 0.15, y, 2.4); bb(misc, W - 0.3, y - 0.05, 1.7, W - 0.02, y - 0.022, 1.72, steel); bb(misc, W - 0.3, y - 0.05, 3.1, W - 0.02, y - 0.022, 3.12, steel); }
  bb(misc, W - 0.09, 1.73, 1.5, W - 0.08, 1.735, 3.3, warmGlow);
  // things on the shelves and sideboard
  const vases = [[W - 0.15, 1.85, 1.7, 0.06, 0.18, ceramic], [W - 0.15, 1.82, 2.3, 0.05, 0.12, potMat], [W - 0.15, 2.45, 2.0, 0.07, 0.16, ceramic], [W - 0.25, 0.92, 3.95, 0.09, 0.22, potMat], [W - 0.2, 0.9, 1.8, 0.07, 0.18, ceramic]] as const;
  for (const [x, y, z, r, h, mat] of vases) m(new THREE.CylinderGeometry(r * 0.8, r, h, 24), mat as THREE.Material, x, y + h / 2 - 0.08, z);
  for (let i = 0; i < 7; i++) bb(misc, W - 0.25, 2.375, 2.6 + i * 0.045, W - 0.07, 2.375 + 0.2 + rnd() * 0.06, 2.64 + i * 0.045, new THREE.MeshStandardMaterial({ color: pick([0x31413c, 0xa8936c, 0x6b2c24, 0x1f2a3a, 0xc8bfae]), roughness: 0.85 }));
  // a framed print leaning on the sideboard (green mount, like the post) and a mirror
  bb(misc, W - 0.12, 0.82, 2.85, W - 0.09, 1.75, 3.7, new THREE.MeshStandardMaterial({ color: 0x2f6d3f, roughness: 0.7 }));
  bb(misc, W - 0.125, 0.98, 3.0, W - 0.115, 1.55, 3.55, new THREE.MeshStandardMaterial({ map: canvasTex(128, 128, (g) => { g.fillStyle = '#d8d2c5'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 60; i++) { g.strokeStyle = pick(['#2f5f8f', '#1f7a6a', '#e0b050', '#3a8f9f']); g.lineWidth = 2 + rnd() * 5; g.beginPath(); g.moveTo(20 + rnd() * 88, 20 + rnd() * 88); g.quadraticCurveTo(rnd() * 128, rnd() * 128, 20 + rnd() * 88, 20 + rnd() * 88); g.stroke(); } }), roughness: 0.8 }));
  bb(misc, W - 0.05, 1.35, 4.55, W - 0.01, 2.55, 5.75, steel);                 // a big dark painting: snow field at night
  m(new THREE.PlaneGeometry(1.12, 1.12).rotateY(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.85, map: canvasTex(256, 256, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#1c2638'); gr.addColorStop(0.62, '#33415a'); gr.addColorStop(0.64, '#b9c0c8'); gr.addColorStop(1, '#8e97a3'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${rnd() * 0.25})`; g.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 3, 1 + rnd() * 2); }
    g.fillStyle = '#e8b866'; g.fillRect(170, 150, 4, 4);
  }) }), W - 0.055, 1.95, 5.15, false);
}
// wall sconces (warm, on the brick), floor lamp by the sofa, a black dome pendant over the table
const sconces: [number, number, number][] = [[W - 0.12, 2.6, 0.75], [W - 0.12, 2.6, 6.05]];
for (const [x, y, z] of sconces) {
  bb(misc, W - 0.03, y - 0.08, z - 0.04, W, y + 0.08, z + 0.04, steel);
  m(new THREE.CylinderGeometry(0.075, 0.075, 0.12, 20, 1, true), steel, x, y, z);
  m(new THREE.CircleGeometry(0.07, 20).rotateX(Math.PI / 2), warmGlow, x, y - 0.059, z, false);
  m(new THREE.CircleGeometry(0.07, 20).rotateX(-Math.PI / 2), warmGlow, x, y + 0.059, z, false);
}
{
  const fx = 0.95, fz = 5.35;
  for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + 0.4; const leg = m(new THREE.CylinderGeometry(0.012, 0.012, 1.4, 6), darkWood, fx + Math.cos(a) * 0.17, 0.68, fz + Math.sin(a) * 0.17); leg.rotation.set(Math.sin(a) * 0.14, 0, -Math.cos(a) * 0.14); }
  m(new THREE.CylinderGeometry(0.17, 0.22, 0.3, 32, 1, true), warmShade, fx, 1.5, fz, false);
}
const pend = new THREE.Group(); pend.position.set(2.55, 2.45, 3.35); scene.add(pend);
m(new THREE.CylinderGeometry(0.006, 0.006, H - 2.45, 6), steel, 0, (H - 2.45) / 2, 0, false, pend);
m(new THREE.SphereGeometry(0.3, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.35, metalness: 0.3, side: THREE.DoubleSide }), 0, -0.25, 0, true, pend);
m(new THREE.CircleGeometry(0.27, 32).rotateX(Math.PI / 2), warmGlow, 0, -0.24, 0, false, pend);

// the fig tree in the window corner: crooked trunk, branches, big fiddle-shaped leaves
const leaves: THREE.InstancedMesh[] = [];
function plantTree(px: number, pz: number, height: number, potR: number, leafCount: number, leafSize: number) {
  m(new THREE.CylinderGeometry(potR, potR * 0.82, potR * 1.6, 32), potMat, px, potR * 0.8, pz);
  m(new THREE.CircleGeometry(potR * 0.95, 24).rotateX(-Math.PI / 2), soil, px, potR * 1.55, pz, false);
  const bark = new THREE.MeshStandardMaterial({ color: 0x6b5d4c, roughness: 0.9 });
  const tips: THREE.Vector3[] = [];
  const branch = (from: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, depth: number) => {
    const pts = [from.clone()]; const d = dir.clone();
    for (let i = 1; i <= 4; i++) { d.x += (rnd() - 0.5) * 0.25; d.z += (rnd() - 0.5) * 0.25; d.normalize(); pts.push(pts[i - 1].clone().addScaledVector(d, len / 4)); }
    m(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, r, 6), bark, 0, 0, 0);
    const end = pts[4];
    if (depth === 0) { tips.push(...pts.slice(1)); return; }
    const k = depth === 2 ? 4 : 2 + Math.floor(rnd() * 2);
    for (let i = 0; i < k; i++) {
      const nd = new THREE.Vector3((rnd() - 0.5) * 1.6, 0.6 + rnd() * 0.6, (rnd() - 0.5) * 1.6).normalize();
      const at = depth === 2 ? pts[2 + Math.floor(rnd() * 3)] : end;
      branch(at, nd, len * (0.55 + rnd() * 0.2), r * 0.6, depth - 1);
    }
  };
  branch(new THREE.Vector3(px, potR * 1.5, pz), new THREE.Vector3(0.1, 1, 0.08).normalize(), height * 0.55, 0.035 * height / 2.8, 2);
  // fiddle-leaf outline
  const s = new THREE.Shape(); s.moveTo(0, 0);
  s.bezierCurveTo(0.35, 0.05, 0.3, 0.45, 0.42, 0.75); s.bezierCurveTo(0.5, 1.0, 0.2, 1.08, 0, 1.0);
  s.bezierCurveTo(-0.2, 1.08, -0.5, 1.0, -0.42, 0.75); s.bezierCurveTo(-0.3, 0.45, -0.35, 0.05, 0, 0);
  const lg = new THREE.ShapeGeometry(s, 8); const lp = lg.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < lp.count; i++) { const x = lp.getX(i), y = lp.getY(i); lp.setZ(i, -x * x * 0.6 - Math.sin(y * 3) * 0.04); }   // cupped and wavy
  lg.computeVertexNormals(); lg.scale(leafSize, leafSize, leafSize);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, side: THREE.DoubleSide });
  const inst = new THREE.InstancedMesh(lg, leafMat, leafCount);
  const o = new THREE.Object3D(), col = new THREE.Color();
  for (let i = 0; i < leafCount; i++) {
    const t = tips[Math.floor(rnd() * tips.length)];
    o.position.copy(t).add(new THREE.Vector3((rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.12));
    o.rotation.set(-0.6 - rnd() * 0.9, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.8, 'YXZ');
    o.scale.setScalar(0.7 + rnd() * 0.5); o.updateMatrix(); inst.setMatrixAt(i, o.matrix);
    inst.setColorAt(i, col.setHSL(0.27 + rnd() * 0.05, 0.45 + rnd() * 0.2, 0.17 + rnd() * 0.1));
  }
  inst.castShadow = true; inst.receiveShadow = true; scene.add(inst); leaves.push(inst);
}
plantTree(0.5, 0.6, 2.7, 0.27, 140, 0.32);
plantTree(W - 0.45, 0.55, 1.6, 0.2, 60, 0.26);              // a smaller one in the other window corner
plantTree(BX - 0.45, L + 0.55, 1.5, 0.19, 55, 0.25);       // and one in the bedroom

// ---------------------------------------------------------------- bedroom
{
  const bx0 = 5.45, bx1 = 7.35, bz0 = BZ - 2.2, bz1 = BZ - 0.06;
  rbox(bx1 - bx0 + 0.1, 1.15, 0.1, 0.03, darkWood, (bx0 + bx1) / 2, 0.58, bz1 - 0.02);          // headboard
  rbox(bx1 - bx0, 0.28, bz1 - bz0, 0.02, darkWood, (bx0 + bx1) / 2, 0.2, (bz0 + bz1) / 2);       // frame
  rbox(bx1 - bx0 - 0.06, 0.24, bz1 - bz0 - 0.12, 0.08, linen, (bx0 + bx1) / 2, 0.44, (bz0 + bz1) / 2 - 0.03);  // mattress
  const duvet = rbox(bx1 - bx0 + 0.08, 0.14, 1.45, 0.07, linenGrey, (bx0 + bx1) / 2, 0.6, bz0 + 0.68); duvet.rotation.z = 0.01;
  for (const dx of [-0.45, 0.45]) { const p = rbox(0.68, 0.16, 0.42, 0.08, linen, (bx0 + bx1) / 2 + dx, 0.66, bz1 - 0.35); p.rotation.x = -0.35; }
  const th = rbox(bx1 - bx0 + 0.14, 0.03, 0.5, 0.015, velvetRust, (bx0 + bx1) / 2, 0.69, bz0 + 0.35); th.rotation.z = 0.004;
  for (const x of [bx0 - 0.4, bx1 + 0.4]) {
    rbox(0.5, 0.5, 0.42, 0.02, wood, x, 0.25, bz1 - 0.25);
    m(new THREE.CylinderGeometry(0.08, 0.1, 0.03, 20), steel, x, 0.515, bz1 - 0.25);
    m(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 8), steel, x, 0.67, bz1 - 0.25);
    m(new THREE.CylinderGeometry(0.11, 0.15, 0.2, 24, 1, true), warmShade, x, 0.88, bz1 - 0.25, false);
  }
  m(new RoundedBoxGeometry(2.6, 0.025, 1.8, 2, 0.01), rugMat, (bx0 + bx1) / 2, 0.012, bz0 + 0.3, false);
  // a clothes rail and a bench under the window
  bb(misc, BX - 0.55, 0.38, ARCH.z0 + 0.1, BX - 0.15, 0.44, ARCH.z1 - 0.1, darkWood);
  for (const z of [ARCH.z0 + 0.15, ARCH.z1 - 0.2]) bb(misc, BX - 0.5, 0, z, BX - 0.2, 0.38, z + 0.05, steel);
  m(new THREE.CylinderGeometry(0.012, 0.012, 1.8, 8).rotateX(Math.PI / 2), steel, PX + 0.55, 1.75, BZ - 1.4);
  for (const z of [BZ - 2.2, BZ - 0.6]) bb(misc, PX + 0.54, 0, z, PX + 0.56, 1.75, z + 0.02, steel);
  for (let i = 0; i < 7; i++) { const c = m(new THREE.BoxGeometry(0.42, 0.85 + rnd() * 0.25, 0.04), new THREE.MeshStandardMaterial({ color: pick([0x22252a, 0xb9ae9c, 0x5b4b3c, 0x7a7f86, 0x2d3b33]), roughness: 0.95 }), PX + 0.55, 1.25, BZ - 2.0 + i * 0.2); c.position.y = 1.72 - (c.geometry as THREE.BoxGeometry).parameters.height / 2; c.rotation.y = (rnd() - 0.5) * 0.3; }
}
// bedroom pendant
m(new THREE.CylinderGeometry(0.006, 0.006, H - 2.7, 6), steel, 6.4, (H + 2.7) / 2, BZ - 2.4, false);
m(new THREE.SphereGeometry(0.2, 24, 16), warmShade, 6.4, 2.6, BZ - 2.4, false);

misc.flush(scene);
b.flush(scene);

// ---------------------------------------------------------------- outside: a snowy street at dusk
const outside = new THREE.Group(); scene.add(outside);
const om = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.receiveShadow = true; outside.add(o); return o; };
// sky dome: deep saturated blue overhead, paler toward the horizon
{
  const sky = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { top: { value: new THREE.Color(0x0b1f62) }, mid: { value: new THREE.Color(0x1d43a2) }, hor: { value: new THREE.Color(0x4d76c6) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top, mid, hor; varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 c = mix(hor, mid, smoothstep(0.0, 0.18, h)); c = mix(c, top, smoothstep(0.18, 0.75, h)); if (h < 0.0) c = hor * 0.7; gl_FragColor = vec4(pow(c, vec3(1.0)), 1.); }',
  }));
  outside.add(sky);
}
const snowTex = canvasTex(512, 512, (g) => { g.fillStyle = '#e6ebf2'; g.fillRect(0, 0, 512, 512); noise(g, 512, 512, 20000, '150,160,180', 0.05, 0.2, 1, 4); noise(g, 512, 512, 8000, '255,255,255', 0.3, 0.7, 1, 2); });
snowTex.repeat.set(60, 60);
const snowMat = new THREE.MeshStandardMaterial({ map: snowTex, roughness: 0.92, color: 0xffffff });
om(new THREE.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), snowMat, 0, GY, 0);
// trampled sidewalks and the roads: wet asphalt with slush in the wheel tracks
const walkTex = canvasTex(256, 1024, (g) => {
  g.fillStyle = '#c9ced8'; g.fillRect(0, 0, 256, 1024);
  for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(${rnd() < 0.6 ? '90,95,105' : '240,244,250'},${0.15 + rnd() * 0.3})`; g.beginPath(); g.ellipse(40 + rnd() * 176, rnd() * 1024, 5, 11, rnd() * 0.6, 0, Math.PI * 2); g.fill(); }
  noise(g, 256, 1024, 6000, '255,255,255', 0.2, 0.5, 1, 3);
});
walkTex.repeat.set(1, 40);
const walkMat = new THREE.MeshStandardMaterial({ map: walkTex, roughness: 0.85 });
const roadTex = canvasTex(512, 512, (g) => {
  g.fillStyle = '#25272c'; g.fillRect(0, 0, 512, 512); noise(g, 512, 512, 16000, '60,62,68', 0.2, 0.5, 1, 3);
  for (const x of [0, 30, 482, 512]) { const gr = g.createLinearGradient(x - 40, 0, x + 40, 0); gr.addColorStop(0, 'rgba(200,205,215,0)'); gr.addColorStop(0.5, 'rgba(200,205,215,0.7)'); gr.addColorStop(1, 'rgba(200,205,215,0)'); g.fillStyle = gr; g.fillRect(x - 40, 0, 80, 512); }
  for (const x of [150, 362]) { g.fillStyle = 'rgba(150,155,165,0.25)'; g.fillRect(x - 25, 0, 50, 512); }
  g.fillStyle = 'rgba(220,220,210,0.55)'; g.fillRect(253, 0, 6, 300);
});
roadTex.repeat.set(1, 20);
const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.28, metalness: 0.1 });
const ROAD = { x0: -14.5, x1: -5.2 }, NROAD = { z0: -16, z1: -7 };
om(new THREE.PlaneGeometry(ROAD.x1 - ROAD.x0, 900).rotateX(-Math.PI / 2), roadMat, (ROAD.x0 + ROAD.x1) / 2, GY + 0.03, 0);
const nr = roadTex.clone(); nr.repeat.set(1, 30);
om(new THREE.PlaneGeometry(NROAD.z1 - NROAD.z0, 900).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), new THREE.MeshStandardMaterial({ map: nr, roughness: 0.28, metalness: 0.1 }), 300, GY + 0.035, (NROAD.z0 + NROAD.z1) / 2);
om(new THREE.PlaneGeometry(4.8, 900).rotateX(-Math.PI / 2), walkMat, -2.6, GY + 0.02, 0);
om(new THREE.PlaneGeometry(4, 900).rotateX(-Math.PI / 2), walkMat, ROAD.x0 - 2.2, GY + 0.02, 0);
// lumpy ploughed snowbanks along the kerbs
function snowbank(x0: number, z0: number, x1: number, z1: number, h: number, w: number) {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(len * 2);
  const g = new THREE.PlaneGeometry(w, len, 8, n); const p = g.attributes.position as THREE.BufferAttribute;
  const ph = rnd() * 100;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / w * 2, v = p.getY(i);
    const lump = 0.65 + 0.35 * Math.sin(v * 0.9 + ph) * Math.sin(v * 2.3 + ph * 2) + 0.15 * Math.sin(v * 5.1);
    p.setZ(i, Math.max(0, (1 - u * u)) * h * lump + Math.sin(u * 7 + v * 3) * 0.03);
  }
  g.computeVertexNormals(); g.rotateX(-Math.PI / 2);
  const o = om(g, snowMat, (x0 + x1) / 2, GY + 0.02, (z0 + z1) / 2); o.rotation.y = Math.atan2(x1 - x0, z1 - z0); o.castShadow = true;
}
for (const [a, c] of [[-300, NROAD.z0 - 1.5], [NROAD.z1 + 2, 300]] as const) { snowbank(ROAD.x1 + 0.4, a, ROAD.x1 + 0.4, c, 0.9, 1.5); snowbank(ROAD.x0 - 0.4, a, ROAD.x0 - 0.4, c, 0.75, 1.4); }
for (const [a, c] of [[-300, ROAD.x0 - 2], [ROAD.x1 + 2, 300]] as const) { snowbank(a, NROAD.z1 + 0.4, c, NROAD.z1 + 0.4, 0.8, 1.4); snowbank(a, NROAD.z0 - 0.4, c, NROAD.z0 - 0.4, 0.8, 1.4); }

// bare street trees: recursive twigs, black against the blue
const barkOut = new THREE.MeshStandardMaterial({ color: 0x1d1b1d, roughness: 1 });
function bareTree(x: number, z: number, h: number) {
  const geos: THREE.BufferGeometry[] = [];
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, depth: number) => {
    const to = from.clone().addScaledVector(dir, len);
    const g = new THREE.CylinderGeometry(r * 0.7, r, len, 5, 1, false); g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)); g.translate(from.x, from.y, from.z);
    geos.push(g);
    if (depth === 0) return;
    const k = depth > 3 ? 2 : 3;
    for (let i = 0; i < k; i++) {
      const nd = dir.clone().add(new THREE.Vector3((rnd() - 0.5) * 1.1, 0.25 + rnd() * 0.3, (rnd() - 0.5) * 1.1)).normalize();
      grow(to, nd, len * (0.62 + rnd() * 0.18), r * 0.62, depth - 1);
    }
  };
  grow(new THREE.Vector3(x, GY, z), new THREE.Vector3(0, 1, 0), h * 0.32, h * 0.03, 6);
  const t = om(mergeGeometries(geos)!, barkOut, 0, 0, 0); t.castShadow = true;
}
for (let z = -140; z < 160; z += 11 + rnd() * 3) { bareTree(-3.4 + (rnd() - 0.5) * 0.3, z, 9 + rnd() * 3); }
for (let z = -150; z < 170; z += 13 + rnd() * 4) bareTree(ROAD.x0 - 2.6, z, 8 + rnd() * 4);
for (let x = 4; x < 120; x += 12 + rnd() * 4) bareTree(x, NROAD.z0 - 2.4, 8 + rnd() * 3);
for (const [x, z] of [[15, 6], [17, 14], [22, 9], [14, 22]]) bareTree(x, z, 10 + rnd() * 3);

// street lamps: tall poles, warm heads, a warm pool of light on the snow under each
const lampHead = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffc27e, emissiveIntensity: 3 });
const poolTex = canvasTex(128, 128, (g) => { const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64); rg.addColorStop(0, 'rgba(255,190,120,0.85)'); rg.addColorStop(0.5, 'rgba(255,170,100,0.3)'); rg.addColorStop(1, 'rgba(255,160,90,0)'); g.fillStyle = rg; g.fillRect(0, 0, 128, 128); });
const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });
function streetLamp(x: number, z: number, armDir: number) {
  const hgt = 7.5;
  om(new THREE.CylinderGeometry(0.08, 0.12, hgt, 8), steel, x, GY + hgt / 2, z);
  om(new THREE.BoxGeometry(1.4, 0.07, 0.07), steel, x + armDir * 0.7, GY + hgt - 0.1, z);
  om(new THREE.BoxGeometry(0.55, 0.12, 0.25), steel, x + armDir * 1.35, GY + hgt - 0.12, z);
  om(new THREE.BoxGeometry(0.5, 0.03, 0.2), lampHead, x + armDir * 1.35, GY + hgt - 0.19, z);
  const pool = om(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), poolMat, x + armDir * 1.35, GY + 0.06, z); pool.renderOrder = 2;
}
for (let z = -260; z < 260; z += 28) { streetLamp(-4.6, z, -1); streetLamp(ROAD.x0 - 0.8, z + 14, 1); }
for (let x = 20; x < 260; x += 30) streetLamp(x, NROAD.z1 + 0.7, 0);

// utility poles and sagging wires along the far kerb
{
  const pts: THREE.Vector3[] = [];
  for (let z = -200; z <= 200; z += 32) { om(new THREE.CylinderGeometry(0.13, 0.16, 11, 8), barkOut, ROAD.x0 - 1.2, GY + 5.5, z); om(new THREE.BoxGeometry(0.1, 0.1, 1.6).rotateY(Math.PI / 2), barkOut, ROAD.x0 - 1.2, GY + 10.2, z); pts.push(new THREE.Vector3(ROAD.x0 - 1.2, GY + 10.2, z)); }
  const wireMat = new THREE.LineBasicMaterial({ color: 0x0a0c14 });
  for (const dx of [-0.7, 0, 0.7]) {
    const v: number[] = [];
    for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k <= 12; k++) { const t = k / 12; v.push(pts[i].x + dx, pts[i].y - Math.sin(t * Math.PI) * 0.7, pts[i].z + (pts[i + 1].z - pts[i].z) * t); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); outside.add(new THREE.Line(lg, wireMat));
  }
  // and two crossing over the street toward our building
  for (const z of [-24, 40]) { const lg = new THREE.BufferGeometry(); const v: number[] = []; for (let k = 0; k <= 20; k++) { const t = k / 20; v.push(ROAD.x0 - 1.2 + (12.8) * t, GY + 10.2 - Math.sin(t * Math.PI) * 1.2 - t * 2, z); } lg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); outside.add(new THREE.Line(lg, wireMat)); }
}

// buildings across the streets: offices and flats with lit windows (warm and cool), dark balconies
function windowsTex(cols: number, rows: number, lit: number) {
  return canvasTex(cols * 32, rows * 32, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, cols * 32, rows * 32);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = c * 32 + 7, y = r * 32 + 9;
      if (rnd() > lit) { g.fillStyle = '#121a30'; g.fillRect(x, y, 18, 15); continue; }
      const col = pick(['#ffe3b0', '#ffd08a', '#fff1d6', '#d9e8ff', '#c4dcff', '#ffe9c9']);
      const gr = g.createLinearGradient(0, y, 0, y + 15); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(120,90,60,1)');
      g.fillStyle = gr; g.fillRect(x, y, 18, 15);
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x + 8, y, 2, 15); g.fillRect(x, y + 6, 18, 1);
      if (rnd() < 0.35) { g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x + rnd() * 10, y, 6, 15); }
    }
  });
}
const facadeCols = [0x2a2f3a, 0x34363c, 0x3c3733, 0x262b35, 0x403c3a, 0x30343c];
function building(x0: number, z0: number, x1: number, z1: number, h: number, lit = 0.45) {
  const w = x1 - x0, d = z1 - z0, floors = Math.max(2, Math.round(h / 3.2));
  const front = windowsTex(Math.max(2, Math.round(Math.max(w, d) / 2.4)), floors, lit);
  const side = windowsTex(Math.max(2, Math.round(Math.min(w, d) / 2.4)), floors, lit * 0.8);
  const base = { color: pick(facadeCols), roughness: 0.9 } as const;
  const fm = (t: THREE.Texture) => new THREE.MeshStandardMaterial({ ...base, map: null, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.9 });
  const roof = new THREE.MeshStandardMaterial({ color: 0xdfe5ee, roughness: 0.9 });
  const long = w > d ? 'x' : 'z';
  const mats = long === 'z' ? [fm(front), fm(front), roof, roof, fm(side), fm(side)] : [fm(side), fm(side), roof, roof, fm(front), fm(front)];
  const o = om(new THREE.BoxGeometry(w, h, d), mats as unknown as THREE.Material, (x0 + x1) / 2, GY + h / 2, (z0 + z1) / 2); o.castShadow = true;
  // a lit shopfront along the street
  if (rnd() < 0.6) om(new THREE.BoxGeometry(long === 'z' ? 0.1 : w * 0.7, 2.6, long === 'z' ? d * 0.7 : 0.1), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: pick([0xfff0d8, 0xd8ecff, 0xffe0b0]), emissiveIntensity: 1.4 }), long === 'z' ? x1 + 0.06 : (x0 + x1) / 2, GY + 1.6, long === 'z' ? (z0 + z1) / 2 : z1 + 0.06);
}
{
  let z = -200;
  while (z < 200) {                                                    // across the street: low near us, taller further off
    const d = 14 + rnd() * 26, near = Math.abs(z + d / 2 - 4) < 35;
    const h = near ? pick([6.5, 9.5]) : pick([12, 16, 22, 28, 34]) + rnd() * 4;
    building(-48 - rnd() * 10, z, ROAD.x0 - (near ? 14 : 6), z + d, h, 0.35 + rnd() * 0.4); z += d + 3 + rnd() * 5;
  }
  let x = -60;
  while (x < 220) {                                                    // north side: low houses near us, a taller block further east
    const w = 12 + rnd() * 22, near = x < 40;
    const h = near ? pick([6.5, 8, 9.5]) : pick([12, 18, 24]) + rnd() * 4;
    building(x, -60 - rnd() * 20, x + w, NROAD.z0 - (near ? 16 : 6), h, 0.3 + rnd() * 0.4); x += w + 4 + rnd() * 8;
  }
  for (const [x, z] of [[-2, -26], [8, -30], [20, -24], [30, -34]]) bareTree(x, z, 11 + rnd() * 3);
  for (let i = 0; i < 60; i++) {                                         // distant skyline, all around
    const a = rnd() * Math.PI * 2, r = 160 + rnd() * 220, s = 15 + rnd() * 30;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r; if (cx > -20 && cz > -20) continue;
    building(cx - s / 2, cz - s / 2, cx + s / 2, cz + s / 2, 15 + rnd() * 60, 0.25);
  }
  // low snowy houses to the east, beyond the bedroom
  for (const [x, z] of [[26, 0], [26, 16], [40, 8], [24, 32]]) { building(x - 5, z - 4, x + 5, z + 4, 6, 0.25); const rf = om(new THREE.CylinderGeometry(0.01, 6.4, 3, 4, 1).rotateY(Math.PI / 4), new THREE.MeshStandardMaterial({ color: 0xe9eef5, roughness: 0.9 }), x, GY + 7.5, z); rf.scale.set(1, 1, 0.8); }
}
// a footbridge over the street further down (a far echo of the photo)
{
  const zb = -95, y = GY + 5.4, bm = new THREE.MeshStandardMaterial({ color: 0x3e7f74, roughness: 0.6, metalness: 0.3 });
  om(new THREE.BoxGeometry(ROAD.x1 - ROAD.x0 + 10, 0.5, 2.4), bm, (ROAD.x0 + ROAD.x1) / 2, y, zb);
  om(new THREE.BoxGeometry(ROAD.x1 - ROAD.x0 + 10, 1.1, 0.06), bm, (ROAD.x0 + ROAD.x1) / 2, y + 0.8, zb - 1.15);
  om(new THREE.BoxGeometry(ROAD.x1 - ROAD.x0 + 10, 1.1, 0.06), bm, (ROAD.x0 + ROAD.x1) / 2, y + 0.8, zb + 1.15);
  for (const x of [ROAD.x0 - 4, ROAD.x1 + 4]) { const st = om(new THREE.BoxGeometry(2, 0.3, 12), bm, x, GY + 2.7, zb + 6.4); st.rotation.x = -0.42; om(new THREE.BoxGeometry(0.3, 5.4, 0.3), bm, x, GY + 2.7, zb); }
  om(new THREE.BoxGeometry(ROAD.x1 - ROAD.x0 + 10, 0.05, 0.05), new THREE.MeshStandardMaterial({ color: 0, emissive: 0x9ff0e0, emissiveIntensity: 2 }), (ROAD.x0 + ROAD.x1) / 2, y - 0.27, zb);
}
// cars: dark bodies with headlights and tail lights, driving the long street both ways
const cars: { o: THREE.Group; z: number; v: number; x: number }[] = [];
const headM = new THREE.MeshBasicMaterial({ color: 0xfff3dc }), tailM = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
for (let i = 0; i < 6; i++) {
  const g = new THREE.Group(); const dir = i % 2 ? 1 : -1;
  const body = new THREE.MeshStandardMaterial({ color: pick([0x202226, 0x6a6e74, 0x2c3a52, 0xd0d3d8, 0x5a1c1c]), roughness: 0.35, metalness: 0.5 });
  const bdy = new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.75, 4.4, 2, 0.15), body); bdy.position.y = 0.55; g.add(bdy);
  const cab = new THREE.Mesh(new RoundedBoxGeometry(1.6, 0.6, 2.3, 2, 0.15), new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.1, metalness: 0.6 })); cab.position.set(0, 1.15, 0.2); g.add(cab);
  const roofSnow = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.08, 2.0, 2, 0.04), snowMat); roofSnow.position.set(0, 1.47, 0.2); g.add(roofSnow);
  for (const sx of [-0.62, 0.62]) {
    const h = new THREE.Mesh(new THREE.CircleGeometry(0.13, 12), headM); h.position.set(sx, 0.62, -2.21); h.rotation.y = Math.PI; g.add(h);
    const t2 = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.1), tailM); t2.position.set(sx, 0.7, 2.21); g.add(t2);
  }
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(3, 12).rotateX(-Math.PI / 2), poolMat); beam.position.set(0, 0.05, -8); beam.renderOrder = 2; g.add(beam);
  g.rotation.y = dir < 0 ? 0 : Math.PI;
  g.position.y = GY;
  const x = dir < 0 ? -7.6 : -12.1;
  outside.add(g); cars.push({ o: g, z: -300 + rnd() * 600, v: (7 + rnd() * 5) * dir, x });
}

// ---------------------------------------------------------------- light
// cold dusk from the sky (shadowed by the slab, so it stays outside), blue window light pouring in,
// and the warm lamps of the flat
const hemi = new THREE.HemisphereLight(0x6d8fe0, 0x1a2140, 0.22); scene.add(hemi);
const sky = new THREE.DirectionalLight(0x8aa6ec, 1.1);
sky.position.set(-8, 120, -4); sky.target.position.set(0, 0, 0); scene.add(sky.target);
sky.castShadow = true; sky.shadow.mapSize.set(4096, 4096); sky.shadow.bias = -0.0005; sky.shadow.normalBias = 0.05;
Object.assign(sky.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 10, far: 400 });
scene.add(sky);
const winW = new THREE.RectAreaLight(0x6e92ea, 0.95, WEST_LEN, H); winW.position.set(0.02, H / 2, WEST_LEN / 2); winW.lookAt(5, H / 2, WEST_LEN / 2); scene.add(winW);
const winN = new THREE.RectAreaLight(0x6e92ea, 0.95, W, H); winN.position.set(W / 2, H / 2, 0.02); winN.lookAt(W / 2, H / 2, 5); scene.add(winN);
const winB = new THREE.RectAreaLight(0x6e92ea, 1.2, ARCH.z1 - ARCH.z0, 3); winB.position.set(BX - 0.05, 2.2, (ARCH.z0 + ARCH.z1) / 2); winB.lookAt(0, 2.2, (ARCH.z0 + ARCH.z1) / 2); scene.add(winB);

const WARM = 0xffb469;
const pt = (x: number, y: number, z: number, i: number, d = 0) => { const l = new THREE.PointLight(WARM, i, d, 2); l.position.set(x, y, z); scene.add(l); return l; };
pt(2.55, 2.05, 3.35, 7);                     // pendant over the table
pt(0.95, 1.5, 5.35, 5);                     // floor lamp
for (const [x, y, z] of sconces) { pt(x - 0.12, y + 0.25, z, 2.2, 5); pt(x - 0.12, y - 0.25, z, 2.2, 5); }
pt(W - 0.35, 0.2, 2.7, 0.9, 3);            // strip under the sideboard
const candle = pt(2.55 + 0.45, 0.65, 3.35 + 0.18, 0.5, 3);
pt(5.05, 0.95, BZ - 0.25, 3, 6); pt(7.75, 0.95, BZ - 0.25, 2.2, 6);   // bedside lamps
pt(6.4, 2.4, BZ - 2.4, 3);                    // bedroom pendant
function spot(px: number, pz: number, tx: number, ty: number, tz: number, i: number, angle: number, shadow: boolean) {
  const s = new THREE.SpotLight(WARM, i, 14, angle, 0.6, 2); s.position.set(px, H - 0.5, pz); s.target.position.set(tx, ty, tz); scene.add(s.target); scene.add(s);
  if (shadow) { s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.02; }
  // the track head itself
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 16), steel); head.position.set(px, H - 0.5, pz); head.lookAt(tx, ty, tz); head.rotateX(Math.PI / 2); scene.add(head);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.035, 16), warmGlow); lens.position.copy(head.position).add(new THREE.Vector3(tx - px, ty - head.position.y, tz - pz).normalize().multiplyScalar(0.101)); lens.lookAt(tx, ty, tz); scene.add(lens);
  return s;
}
// track rails under two beams, heads aimed at the sofa, the table, and grazing the brick
for (const z of [1.6, 3.2]) bb(misc, 0.5, H - 0.47, z - 0.02, W - 0.8, H - 0.43, z + 0.02, steel);
spot(1.6, 3.2, 1.1, 0.4, 2.8, 18, 0.5, true);
spot(3.0, 3.2, 2.55, 0.4, 3.35, 14, 0.45, false);
spot(W - 0.8, 1.6, W, 1.5, 2.0, 20, 0.42, true);
spot(W - 0.8, 3.2, W, 1.4, 4.6, 18, 0.42, false);
spot(1.8, 1.6, 0.5, 1.0, 0.6, 14, 0.4, false);      // up into the fig tree
spot(6.4, BZ - 1.0, 6.4, 0.5, BZ - 0.8, 12, 0.5, false);   // over the bed
misc.flush(scene);

// falling snow outside the windows (three volumes that hug the glass but never come in)
const snowfall = [
  addSnow(scene, camera, renderer, { box: [30, 70], center: new THREE.Vector3(-16, 2, 10), height: 26, count: 26000, size: 0.03, speed: 0.9, innerRadius: 0.6, opacity: 0.9, spread: 2, fog: 0.012 }),
  addSnow(scene, camera, renderer, { box: [60, 26], center: new THREE.Vector3(10, 2, -14), height: 26, count: 18000, size: 0.03, speed: 0.9, innerRadius: 0.6, opacity: 0.9, spread: 2, fog: 0.012 }),
  addSnow(scene, camera, renderer, { box: [12, 14], center: new THREE.Vector3(BX + 7, 2, (L + BZ) / 2), height: 20, count: 4000, size: 0.03, speed: 0.9, innerRadius: 0.6, opacity: 0.9, spread: 1, fog: 0.012 }),
];

// reflections: capture the finished room once into an environment map (the polished floor and the
// leather pick up the windows and the warm lamps)
{
  const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
  const cc = new THREE.CubeCamera(0.1, 800, rt); cc.position.set(2.6, 1.5, 3.3); scene.add(cc);
  snowfall.forEach((s) => { s.points.visible = false; });
  cc.update(renderer, scene);
  snowfall.forEach((s) => { s.points.visible = !location.search.includes('nosnow'); });
  scene.environment = new THREE.PMREMGenerator(renderer).fromCubemap(rt.texture).texture;
  scene.environmentIntensity = 0.55;
}

const composer = aoComposer(renderer, scene, camera, 0.7, 0.9, { strength: 0.45, radius: 0.55, threshold: 0.92 });

// ---------------------------------------------------------------- interaction
let dragging = false, lastX = 0, lastY = 0;
const canvas = renderer.domElement;
canvas.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointerup', () => { dragging = false; });
canvas.addEventListener('pointercancel', () => { dragging = false; });
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  yaw -= (e.clientX - lastX) * 0.004;
  pitch = THREE.MathUtils.clamp(pitch - (e.clientY - lastY) * 0.004, -Math.PI / 2 + 0.05, Math.PI / 2 - 0.05);
  lastX = e.clientX; lastY = e.clientY;
  camera.rotation.set(pitch, yaw, 0);
});
(window as unknown as { __setView: (y: number, p: number, f?: number) => void }).__setView = (y, p, f) => { yaw = y; pitch = p; camera.rotation.set(pitch, yaw, 0); if (f) { camera.fov = f; camera.updateProjectionMatrix(); } };
document.querySelector<HTMLButtonElement>('#prev')!.addEventListener('click', () => { window.location.href = './classic-005.html'; });
document.querySelector<HTMLButtonElement>('#first')!.addEventListener('click', () => { window.location.href = './classic-001.html'; });
const panel = document.querySelector<HTMLElement>('aside')!;
const show = document.querySelector<HTMLButtonElement>('#show')!;
document.querySelector<HTMLButtonElement>('#hide')!.addEventListener('click', () => { panel.hidden = true; show.hidden = false; });
show.addEventListener('click', () => { panel.hidden = false; show.hidden = true; });
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// ---------------------------------------------------------------- animation
const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
  for (const c of cars) {
    c.z += c.v * dt; if (c.z > 320) c.z -= 640; if (c.z < -320) c.z += 640;
    c.o.position.set(c.x, GY, c.z);
  }
  candle.intensity = 0.45 + Math.sin(t * 11) * 0.05 + Math.sin(t * 23.7) * 0.04 + (Math.random() - 0.5) * 0.04;
  snowfall.forEach((s) => s.update());
  composer.render();
}
animate();

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PHRASES } from './phrases.js';
import { canvasTex, heartTexture, Bursts } from './util.js';

export const TOTAL = 50000;
const SLOW = 1.6; // stretches the bloom animation
const NAME_T = 4.2; // seconds the words spend spelling her name before they bloom

import { rng } from './util.js';

// Draw every phrase once into a texture atlas; each word quad samples its own cell.
function buildAtlas(maxAniso) {
  const cols = 4, cellW = 512, cellH = 64, W = 2048;
  const rows = Math.ceil(PHRASES.length / cols);
  const H = THREE.MathUtils.ceilPowerOfTwo(rows * cellH);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.font = '600 40px "Noto Sans", "Segoe UI", system-ui, sans-serif';
  const rects = PHRASES.map(([, txt], i) => {
    const x0 = (i % cols) * cellW + 8, y0 = Math.floor(i / cols) * cellH;
    const w = g.measureText(txt).width, sx = Math.min(1, (cellW - 16) / w), dw = w * sx;
    g.save(); g.translate(x0, y0 + cellH / 2); g.scale(sx, 1); g.fillText(txt, 0, 0); g.restore();
    return { u: x0 / W, v: 1 - (y0 + cellH) / H, uw: dw / W, vh: cellH / H, aspect: dw / cellH };
  });
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = Math.min(8, maxAniso);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return { tex, rects };
}

function nameTexture(text) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = '700 120px "Playfair Display", "Amiri", serif';
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 120;
  c.width = Math.min(4096, w); c.height = 220;
  g.font = font;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = 'rgba(255,150,190,.9)'; g.shadowBlur = 30;
  const grad = g.createLinearGradient(0, 40, 0, 180);
  grad.addColorStop(0, '#fff4d6'); grad.addColorStop(1, '#ffc56b');
  g.fillStyle = grad;
  g.fillText(text, c.width / 2, 112);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { t, aspect: c.width / c.height };
}

export function createFlower(renderer, { onBloom } = {}) {
  const scene = new THREE.Scene();
  scene.background = canvasTex(512, 1024, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h * 0.38, 0, w / 2, h * 0.45, h * 0.75);
    r.addColorStop(0, '#4a1233'); r.addColorStop(0.45, '#22081a'); r.addColorStop(1, '#0b0310');
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  });
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
  camera.position.set(0, 2.6, 6.2);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, -0.7, 0);
  controls.enableDamping = true;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.6;
  controls.minDistance = 1.2;
  controls.maxDistance = 11;
  controls.enablePan = false;
  controls.enabled = false;

  const { tex, rects } = buildAtlas(renderer.capabilities.getMaxAnisotropy());
  const rand = rng(1437);
  const items = []; // {p, x, y, z, h, col, delay, k}
  const col = new THREE.Color();
  const V = () => new THREE.Vector3();

  const headTilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.3);
  const push = (p, along, normalHint, h, color, delay, tilt = false) => {
    if (tilt) { p.applyQuaternion(headTilt); along.applyQuaternion(headTilt); normalHint.applyQuaternion(headTilt); }
    const k = Math.floor(rand() * PHRASES.length);
    const x = along.clone().normalize();
    let z = normalHint.clone().sub(x.clone().multiplyScalar(normalHint.dot(x)));
    if (z.lengthSq() < 1e-6) z = new THREE.Vector3(0, 0, 1);
    z.normalize();
    const y = new THREE.Vector3().crossVectors(z, x);
    items.push({ p, x, y, z, h, color: color.clone(), delay: delay * SLOW, k });
  };

  // Petals: five layers, inner ones upright, outer ones open and curled.
  const layers = [
    { n: 5, len: 0.55, tilt: 1.25, curl: 0.15, count: 4545 },
    { n: 6, len: 0.85, tilt: 1.0, curl: 0.3, count: 6818 },
    { n: 7, len: 1.15, tilt: 0.75, curl: 0.45, count: 8182 },
    { n: 8, len: 1.45, tilt: 0.5, curl: 0.5, count: 9091 },
    { n: 9, len: 1.75, tilt: 0.28, curl: 0.45, count: 8864 },
  ];
  const petalPoint = (L, phi, s, t) => {
    const prof = Math.pow(Math.sin(Math.PI * Math.min(1, Math.pow(s, 0.75))), 0.6);
    const a = phi + t * (Math.PI / L.n) * 1.15 * prof;
    const e = L.tilt - L.curl * s * s;
    const r = 0.1 + s * L.len;
    return new THREE.Vector3(r * Math.cos(e) * Math.cos(a), r * Math.sin(e) - 0.15, r * Math.cos(e) * Math.sin(a));
  };
  layers.forEach((L, li) => {
    const off = li * 0.7;
    for (let i = 0; i < L.count; i++) {
      const phi = off + (Math.floor(rand() * L.n) / L.n) * Math.PI * 2;
      const s = 0.06 + 0.94 * Math.sqrt(rand());
      const t = rand() * 2 - 1;
      const p = petalPoint(L, phi, s, t);
      const along = petalPoint(L, phi, Math.min(1, s + 0.01), t).sub(petalPoint(L, phi, Math.max(0, s - 0.01), t));
      const across = petalPoint(L, phi, s, Math.min(1, t + 0.05)).sub(petalPoint(L, phi, s, Math.max(-1, t - 0.05)));
      const nrm = new THREE.Vector3().crossVectors(along, across).normalize();
      p.addScaledVector(nrm, (rand() - 0.5) * 0.03);
      col.setHSL((342 + rand() * 14) / 360, 0.85, 0.34 + 0.24 * s + li * 0.025);
      push(p, along, nrm, 0.02 + rand() * 0.01, col, 0.9 + li * 0.35 + s * 0.8 + rand() * 0.3, true);
    }
  });

  // Golden heart of the flower.
  for (let i = 0; i < 3409; i++) {
    const d = V().randomDirection();
    const p = d.clone().multiplyScalar(0.14 * Math.cbrt(rand()));
    p.y = p.y * 0.6 - 0.02;
    col.setHSL((40 + rand() * 12) / 360, 0.95, 0.55 + rand() * 0.15);
    push(p, V().randomDirection(), d, 0.011 + rand() * 0.005, col, 0.6 + rand() * 0.6, true);
  }

  // Stem.
  const stem = new THREE.CatmullRomCurve3([
    V().set(0, -0.15, 0), V().set(0.06, -1.1, 0.04), V().set(-0.1, -2.2, 0), V().set(0.1, -3.4, 0.02),
  ]);
  for (let i = 0; i < 4091; i++) {
    const u = rand();
    const c = stem.getPointAt(u), tg = stem.getTangentAt(u);
    const side = V().crossVectors(tg, V().set(0, 0, 1)).normalize();
    const bin = V().crossVectors(tg, side).normalize();
    const ang = rand() * Math.PI * 2;
    const out = side.clone().multiplyScalar(Math.cos(ang)).addScaledVector(bin, Math.sin(ang));
    const p = c.clone().addScaledVector(out, 0.055);
    col.setHSL((115 + rand() * 25) / 360, 0.6, 0.3 + rand() * 0.15);
    push(p, tg, out, 0.015 + rand() * 0.005, col, (1 - u) * 0.6);
  }

  // Two leaves.
  [[0.45, 1], [0.7, -1]].forEach(([u, sgn]) => {
    const base = stem.getPointAt(u);
    const dir = V().set(sgn * 0.9, 0.45, 0.25 * sgn).normalize();
    const side = V().crossVectors(dir, V().set(0, 1, 0)).normalize();
    const up = V().crossVectors(side, dir).normalize();
    const len = 1.2;
    const leafPt = (s, t) => base.clone()
      .addScaledVector(dir, s * len)
      .addScaledVector(side, t * Math.sin(Math.PI * s) * 0.3 * len)
      .addScaledVector(up, (0.22 * s - 0.35 * s * s) * len + t * t * 0.06);
    for (let i = 0; i < 2500; i++) {
      const s = rand(), t = rand() * 2 - 1;
      const p = leafPt(s, t);
      const along = leafPt(Math.min(1, s + 0.01), t).sub(leafPt(Math.max(0, s - 0.01), t));
      col.setHSL((105 + rand() * 30) / 360, 0.55, 0.28 + 0.18 * (1 - Math.abs(t)));
      push(p, along, up, 0.017 + rand() * 0.007, col, 0.5 + s * 0.6 + rand() * 0.2);
    }
  });

  // Build the instanced mesh: one quad per word.
  const geo = new THREE.PlaneGeometry(1, 1);
  const n = items.length;
  const aRect = new Float32Array(n * 4), aColor = new Float32Array(n * 3), aDelay = new Float32Array(n);
  const mesh = new THREE.InstancedMesh(geo, null, n);
  const m = new THREE.Matrix4();
  items.forEach((it, i) => {
    const r = rects[it.k];
    m.makeBasis(it.x.multiplyScalar(it.h * r.aspect), it.y.multiplyScalar(it.h), it.z);
    m.setPosition(it.p);
    mesh.setMatrixAt(i, m);
    aRect.set([r.u, r.v, r.uw, r.vh], i * 4);
    aColor.set([it.color.r, it.color.g, it.color.b], i * 3);
    aDelay[i] = it.delay;
  });
  geo.setAttribute('aRect', new THREE.InstancedBufferAttribute(aRect, 4));
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(aColor, 3));
  geo.setAttribute('aDelay', new THREE.InstancedBufferAttribute(aDelay, 1));
  // Where each word sits while spelling her name, and where it flies in from.
  const aName = new Float32Array(n * 3), aFrom = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const d = new THREE.Vector3().randomDirection().multiplyScalar(6 + rand() * 5); aFrom.set([d.x, d.y + 1, d.z - 3], i * 3); }
  const nameAttr = new THREE.InstancedBufferAttribute(aName, 3);
  geo.setAttribute('aName', nameAttr);
  geo.setAttribute('aFrom', new THREE.InstancedBufferAttribute(aFrom, 3));
  const uniforms = { uMap: { value: tex }, uTime: { value: 0 }, uNameT: { value: NAME_T } };
  mesh.material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aRect;
      attribute vec3 aColor;
      attribute float aDelay;
      attribute vec3 aName;
      attribute vec3 aFrom;
      uniform float uTime;
      uniform float uNameT;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vA;
      void main() {
        // 1) words fly in and spell her name, 2) then each one flies to its place in the flower.
        float inP = smoothstep(0.0, 1.8, uTime - fract(aDelay * 7.31) * 0.6);
        vec3 namePt = mix(aFrom, aName, 1.0 - pow(1.0 - inP, 3.0));
        namePt.y += sin(uTime * 2.0 + aName.x * 3.0) * 0.02;
        float p = clamp((uTime - uNameT - aDelay * 0.85) / 1.4, 0.0, 1.0);
        p = p * p * (3.0 - 2.0 * p);
        vUv = aRect.xy + uv * aRect.zw;
        float sx = length(instanceMatrix[0].xyz), sy = length(instanceMatrix[1].xyz);
        vec3 nameV = namePt + vec3(position.x * sx, position.y * sy, 0.0) * 0.34;
        vec4 ip = instanceMatrix * vec4(position, 1.0);
        vec3 c = instanceMatrix[3].xyz;
        ip.x += sin(uTime * 0.9 + c.y * 2.5) * 0.012 * (c.y + 3.5) / 3.5 * p;
        vec3 pos = mix(nameV, ip.xyz, p);
        pos += vec3(0.0, sin(p * 3.14159) * 0.6, sin(p * 3.14159) * 0.4); // a little arc on the way
        vec3 nameCol = vec3(1.0, 0.5, 0.7);
        vColor = mix(nameCol, aColor * (0.95 + 0.25 * sin(uTime * 1.6 + aDelay * 37.0)), p) * (1.0 + 0.6 * (1.0 - inP));
        vA = mix(inP * 0.4, 1.0, p);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vA;
      void main() {
        float a = texture2D(uMap, vUv).a * vA;
        if (a < 0.03) discard;
        gl_FragColor = vec4(vColor, a * 0.8);
        #include <colorspace_fragment>
      }`,
  });
  mesh.frustumCulled = false;
  mesh.computeBoundingSphere();
  scene.add(mesh);

  const sorted = Float32Array.from(aDelay).sort();
  const maxDelay = NAME_T + sorted[sorted.length - 1] * 0.85 + 1.4;

  // Soft glow and drifting sparkles.
  const dot = document.createElement('canvas');
  dot.width = dot.height = 64;
  const dg = dot.getContext('2d');
  const rg = dg.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
  dg.fillStyle = rg; dg.fillRect(0, 0, 64, 64);
  const dotTex = new THREE.CanvasTexture(dot);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, color: 0xff3d7f, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.scale.set(6, 6, 1);
  glow.position.set(0, 0, -0.5);
  scene.add(glow);

  const SP = 260;
  const spPos = new Float32Array(SP * 3), spCol = new Float32Array(SP * 3), spSeed = [];
  for (let i = 0; i < SP; i++) {
    spSeed.push([rand() * Math.PI * 2, 0.6 + rand() * 2.8, -3.5 + rand() * 5, 0.2 + rand() * 0.6]);
    col.setHSL(rand() < 0.5 ? 0.95 : 0.12, 0.9, 0.7);
    spCol.set([col.r, col.g, col.b], i * 3);
  }
  const spGeo = new THREE.BufferGeometry();
  spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
  spGeo.setAttribute('color', new THREE.BufferAttribute(spCol, 3));
  const sparkles = new THREE.Points(spGeo, new THREE.PointsMaterial({ size: 0.06, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(sparkles);

  // Starfield.
  const ST = 1400, stPos = new Float32Array(ST * 3), stCol = new Float32Array(ST * 3);
  for (let i = 0; i < ST; i++) {
    const d = new THREE.Vector3().randomDirection().multiplyScalar(40 + rand() * 40);
    stPos.set([d.x, d.y, d.z], i * 3);
    col.setHSL(rand() < 0.3 ? 0.95 : 0.1, 0.5, 0.6 + rand() * 0.4).multiplyScalar(0.6 + rand());
    stCol.set([col.r, col.g, col.b], i * 3);
  }
  const stGeo = new THREE.BufferGeometry();
  stGeo.setAttribute('position', new THREE.BufferAttribute(stPos, 3));
  stGeo.setAttribute('color', new THREE.BufferAttribute(stCol, 3));
  const stars = new THREE.Points(stGeo, new THREE.PointsMaterial({ size: 0.25, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(stars);

  // Hearts drifting upwards.
  const heartTex = heartTexture();
  const HR = 40, hrPos = new Float32Array(HR * 3), hrSeed = [];
  for (let i = 0; i < HR; i++) hrSeed.push([(rand() - 0.5) * 7, rand() * 8 - 4, (rand() - 0.5) * 5, 0.2 + rand() * 0.4, rand() * 6]);
  const hrGeo = new THREE.BufferGeometry();
  hrGeo.setAttribute('position', new THREE.BufferAttribute(hrPos, 3));
  const floaters = new THREE.Points(hrGeo, new THREE.PointsMaterial({ size: 0.16, map: heartTex, transparent: true, opacity: 0.85, depthWrite: false }));
  scene.add(floaters);

  const bursts = new Bursts(scene);
  let burstDone = false;

  const nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
  nameSprite.position.set(0, 1.25, 0);
  scene.add(nameSprite);

  let time = 0, intro = 0, camEnd = new THREE.Vector3(0, 2.6, 6.2);
  controls.addEventListener('start', () => { intro = 1; });
  const ray = new THREE.Raycaster();

  return {
    scene, camera, controls,
    count: n,
    setName(text) {
      // Sample her name's letters so the words can spell it.
      const cv = document.createElement('canvas');
      cv.width = 1024; cv.height = 256;
      const g = cv.getContext('2d');
      let size = 190;
      g.font = `800 ${size}px "Playfair Display", "Amiri", serif`;
      while (g.measureText(text).width > 980 && size > 60) { size -= 10; g.font = `800 ${size}px "Playfair Display", "Amiri", serif`; }
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
      g.fillText(text, 512, 132);
      const px = g.getImageData(0, 0, 1024, 256).data, pts = [];
      for (let y = 0; y < 256; y += 1) for (let x = 0; x < 1024; x += 1) if (px[(y * 1024 + x) * 4 + 3] > 160) pts.push(x, y);
      const W = 3.4, H = W / 4;
      for (let i = 0; i < n; i++) {
        const k = Math.floor(rand() * (pts.length / 2)) * 2;
        const x = pts.length ? (pts[k] / 1024 - 0.5) * W : 0, y = pts.length ? (0.5 - pts[k + 1] / 256) * H : 0;
        aName.set([x, y + 0.35, 1.2 + (rand() - 0.5) * 0.06], i * 3);
      }
      nameAttr.needsUpdate = true;
      const { t, aspect } = nameTexture(text);
      nameSprite.material.map?.dispose();
      nameSprite.material.map = t;
      nameSprite.material.needsUpdate = true;
      const h = 0.42;
      nameSprite.scale.set(h * aspect, h, 1);
    },
    // A tap on a word: a little puff of petals and hearts where she touched.
    burstAt(point) {
      bursts.add(point, { n: 26, colors: [0xff6fa0, 0xffb3cf, 0xffd166], speed: 2.2, up: 1.2, gravity: 0.6, size: 0.14, life: 1.6, map: heartTex });
      bursts.add(point, { n: 30, colors: [new THREE.Color(2.4, 1.3, 1.7)], speed: 2.5, up: 0.5, gravity: 0.2, size: 0.06, life: 1.2, map: dotTex, additive: true });
    },
    restart() { time = 0; intro = 0; burstDone = false; controls.autoRotate = false; camera.position.set(0, 0.35, 9.5); },
    shown() {
      if (time < NAME_T) return Math.round(n * THREE.MathUtils.clamp(time / 1.8, 0, 1));
      if (time >= maxDelay) return n;
      let lo = 0, hi = sorted.length;
      return n;
    },
    pick(ndc) {
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObject(mesh)[0];
      return hit ? [...PHRASES[items[hit.instanceId].k], hit.point] : null;
    },
    resize(w, h) { camera.aspect = w / h; camEnd.set(0, w < h ? 2.9 : 2.6, w < h ? 7.8 : 6.2); if (intro >= 1) camera.position.copy(camEnd); camera.updateProjectionMatrix(); },
    update(dt) {
      time += dt;
      uniforms.uTime.value = time;
      const na = THREE.MathUtils.clamp((time - maxDelay + 0.5) / 1.5, 0, 1);
      nameSprite.material.opacity = na;
      nameSprite.position.y = 1.25 + (1 - na) * -0.3 + Math.sin(time * 1.2) * 0.04;
      if (intro < 1) {
        // Hold in front while her name is spelled, then glide in as the flower blooms.
        if (time > NAME_T - 0.3) intro = Math.min(1, intro + dt / 4.5);
        const k = intro < 0.5 ? 4 * intro ** 3 : 1 - (-2 * intro + 2) ** 3 / 2;
        const ang = Math.sin(k * Math.PI) * 0.5;
        const r = THREE.MathUtils.lerp(9.5, Math.hypot(camEnd.x, camEnd.z), k);
        camera.position.set(Math.sin(ang) * r, THREE.MathUtils.lerp(0.35, camEnd.y, k), Math.cos(ang) * r);
        if (intro >= 1) controls.autoRotate = true;
      }
      if (!burstDone && time > maxDelay - 0.6) {
        burstDone = true;
        const c0 = new THREE.Vector3(0, 0.1, 0);
        bursts.add(c0, { n: 120, colors: [0xff4f8b, 0xff8fb8, 0xffd166, 0xffffff], speed: 5, up: 1.5, gravity: 0.8, size: 0.22, life: 3, map: heartTex });
        bursts.add(c0, { n: 200, colors: [new THREE.Color(2.5, 1.2, 1.6), new THREE.Color(2.4, 2, 1.1)], speed: 7, up: 0.5, gravity: 0.3, size: 0.1, life: 2.4, map: dotTex, additive: true });
        onBloom?.();
      }
      bursts.update(dt);
      for (let i = 0; i < HR; i++) {
        const sd = hrSeed[i];
        sd[1] += dt * sd[3];
        if (sd[1] > 4) sd[1] = -4;
        hrPos.set([sd[0] + Math.sin(time + sd[4]) * 0.3, sd[1], sd[2]], i * 3);
      }
      hrGeo.attributes.position.needsUpdate = true;
      stars.rotation.y = time * 0.01;
      for (let i = 0; i < SP; i++) {
        const [a, r, y, sp] = spSeed[i];
        const ang = a + time * sp * 0.15;
        spPos[i * 3] = Math.cos(ang) * r;
        spPos[i * 3 + 1] = y + Math.sin(time * sp + a) * 0.2;
        spPos[i * 3 + 2] = Math.sin(ang) * r;
      }
      spGeo.attributes.position.needsUpdate = true;
      controls.update();
    },
  };
}

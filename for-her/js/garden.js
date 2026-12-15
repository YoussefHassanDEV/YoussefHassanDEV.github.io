import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, canvasTex, dotTexture, heartTexture, heartGeometry, Bursts } from './util.js';
import { sfx } from './audio.js';
import { createCats } from './cats.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';

const WORLD = 58; // walkable radius
const HEARTS = 30;

export function createGarden(renderer, { count, onFind, onHeart, onEvent, lite, physics: P, catModel, you = {}, her = {}, story = [], onStory }) {
  const rand = rng(520);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 500);
  scene.fog = new THREE.FogExp2(0xe9b79e, 0.008);
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...o });

  // ---------- Sky with a glowing sun ----------
  const sunDir = V(-0.62, 0.16, -0.77).normalize();
  // Physically based sky (Preetham scattering); the sun sinks below the horizon as night falls.
  const atmo = new Sky();
  atmo.scale.setScalar(450);
  Object.assign(atmo.material.uniforms, {});
  atmo.material.uniforms.turbidity.value = 7;
  atmo.material.uniforms.rayleigh.value = 1.8;
  atmo.material.uniforms.mieCoefficient.value = 0.004;
  atmo.material.uniforms.mieDirectionalG.value = 0.86;
  atmo.material.depthWrite = false;
  // Tame the raw sky radiance so the tone mapper keeps the sunset colours instead of white glare.
  atmo.material.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb *= 0.42;\n\t#include <tonemapping_fragment>'); };
  atmo.frustumCulled = false;
  scene.add(atmo);
  const sunAzimuth = Math.atan2(sunDir.x, sunDir.z);
  const setSun = (elevDeg) => {
    const el = THREE.MathUtils.degToRad(elevDeg);
    sunDir.set(Math.sin(sunAzimuth) * Math.cos(el), Math.sin(el), Math.cos(sunAzimuth) * Math.cos(el)).normalize();
    atmo.material.uniforms.sunPosition.value.copy(sunDir);
  };
  setSun(6);
  // Stars and the moon fade in over the sky at night.
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, transparent: true, blending: THREE.AdditiveBlending,
    uniforms: { moonDir: { value: V(0.45, 0.42, 0.78).normalize() }, uNight: { value: 0 }, uTime: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 moonDir; uniform float uNight; uniform float uTime; varying vec3 vP;
      void main(){
        float h = vP.y;
        vec3 c = vec3(0.0);
        float mo = max(dot(vP, moonDir), 0.0);
        c += vec3(0.92, 0.95, 1.0) * (smoothstep(0.99935, 0.99955, mo) * 4.0 + pow(mo, 80.0) * 0.25);
        vec2 g = vec2(atan(vP.z, vP.x) * 90.0, vP.y * 180.0);
        vec2 id = floor(g);
        float hs = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
        float st = step(0.972, hs) * smoothstep(0.42, 0.0, length(fract(g) - 0.5));
        c += vec3(1.0, 0.95, 0.9) * st * smoothstep(0.04, 0.3, h) * (1.4 + sin(hs * 90.0 + uTime * 2.5)) * 1.2;
        c += mix(vec3(0.26, 0.12, 0.3), vec3(0.015, 0.03, 0.12), smoothstep(-0.05, 0.55, h));
        c *= smoothstep(0.25, 0.9, uNight);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), skyMat);
  sky.renderOrder = 1;
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xffe6d4, 0x46633a, 0.35);
  scene.add(hemi);
  const sunDay = new THREE.Color(0xffc690), sunNight = new THREE.Color(0x8fa6ff), hemiDay = new THREE.Color(0xffe6d4), hemiNight = new THREE.Color(0x7d86d6);
  const fogDay = new THREE.Color(0xe9b79e), fogNight = new THREE.Color(0x1d1a38);
  const sun = new THREE.DirectionalLight(0xffc690, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lite ? 1024 : 2048, lite ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 120 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 4;
  sun.shadow.blurSamples = 12;
  scene.add(sun, sun.target);
  // A visible sun disc that the god-ray effect shines from.
  const sunMesh = new THREE.Mesh(new THREE.SphereGeometry(16, 24, 12), new THREE.MeshBasicMaterial({ color: 0xffd7a0, fog: false, transparent: true }));
  sunMesh.frustumCulled = false;
  scene.add(sunMesh);

  // ---------- Ground with rolling hills at the edge ----------
  const groundGeo = new THREE.PlaneGeometry(320, 320, lite ? 110 : 160, lite ? 110 : 160).rotateX(-Math.PI / 2);
  const gp = groundGeo.attributes.position, gc = [], c = new THREE.Color();
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i), r = Math.hypot(x, z);
    const k = Math.min(1, Math.max(0, (r - 66) / 30));
    gp.setY(i, k * k * (5 + 4 * Math.sin(x * 0.06) * Math.cos(z * 0.05)));
    const n = Math.sin(x * 0.15) * Math.cos(z * 0.13) + Math.sin((x + z) * 0.05) * 0.6;
    c.setHSL((70 + n * 10 + k * 15) / 360, 0.25, 0.8 + n * 0.06 + rand() * 0.04);
    gc.push(c.r, c.g, c.b);
  }
  groundGeo.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3));
  groundGeo.computeVertexNormals();
  const grassTex = new THREE.TextureLoader().load('textures/grass.jpg');
  grassTex.colorSpace = THREE.SRGBColorSpace;
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
  grassTex.repeat.set(64, 64);
  grassTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({ map: grassTex, vertexColors: true, roughness: 1, metalness: 0 }));
  ground.receiveShadow = true;
  scene.add(ground);

  // ---------- Layout: hidden flowers, pond ----------
  const spots = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rand() * 0.5;
    const r = 11 + ((i * 7) % 4) * 10 + rand() * 5;
    spots.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r));
  }
  // Flower variety: some float on islands, some hide behind rose gates.
  const ISLAND = 4.4;
  const gateNeeds = [4, 9, 14];
  let gi = 0;
  const kinds = spots.map((_, i) => (count >= 4 && i % 7 === 2) || (count >= 6 && i % 7 === 5) ? 'island' : (count >= 3 && (i % 7 === 1 || i % 7 === 4)) ? 'gate' : 'plain');
  const needs = kinds.map((k) => (k === 'gate' ? gateNeeds[Math.min(gi++, gateNeeds.length - 1)] : 0));
  let pond = null;
  for (let tries = 0; tries < 200 && !pond; tries++) {
    const a = rand() * Math.PI * 2, r = 14 + rand() * 12;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (spots.every((s) => Math.hypot(s.x - x, s.y - z) > 10)) pond = new THREE.Vector2(x, z);
  }
  const POND_R = 5.5;
  const colliders = [];
  // The big tree where he waits, close to the middle of the garden.
  let meetAt = null;
  for (let tries = 0; tries < 300 && !meetAt; tries++) {
    const a = rand() * Math.PI * 2, r = 8.5 + rand() * 2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (spots.every((s) => Math.hypot(s.x - x, s.y - z) > 6) && (!pond || Math.hypot(pond.x - x, pond.y - z) > POND_R + 5)) meetAt = new THREE.Vector2(x, z);
  }
  meetAt ??= new THREE.Vector2(0, -9);
  // Egypt corner sits around the pond; Ukraine's sunflower field is on the opposite side.
  const egA = pond ? Math.atan2(pond.y, pond.x) : 0.6;
  const uaA = egA + Math.PI;
  const field = new THREE.Vector2(Math.cos(uaA) * 44, Math.sin(uaA) * 44);
  const oasis = new THREE.Vector2(Math.cos(egA) * 40, Math.sin(egA) * 40);
  const clear = (x, z, d) => Math.hypot(x, z) > 7
    && spots.every((s) => Math.hypot(s.x - x, s.y - z) > d)
    && (!pond || Math.hypot(pond.x - x, pond.y - z) > POND_R + d * 0.6)
    && Math.hypot(meetAt.x - x, meetAt.y - z) > d + 3
    && Math.hypot(field.x - x, field.y - z) > 10
    && Math.hypot(oasis.x - x, oasis.y - z) > 8;

  // ---------- Stone path rings and lanterns ----------
  const stones = [];
  [16, 34].forEach((R) => {
    const n = Math.floor((Math.PI * 2 * R) / 1.05);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, x = Math.cos(a) * R, z = Math.sin(a) * R;
      if (pond && Math.hypot(pond.x - x, pond.y - z) < POND_R + 0.6) continue;
      stones.push([x + (rand() - 0.5) * 0.25, z + (rand() - 0.5) * 0.25]);
    }
  });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V(), p = V(), e = new THREE.Euler();
  const stoneMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.42, 0.48, 0.1, 7), std(0xd9c9c0, { flatShading: true }), stones.length);
  stones.forEach(([x, z], i) => {
    q.setFromAxisAngle(V(0, 1, 0), rand() * 6);
    m.compose(p.set(x, 0.03, z), q, s.set(0.8 + rand() * 0.4, 1, 0.8 + rand() * 0.4));
    stoneMesh.setMatrixAt(i, m);
    stoneMesh.setColorAt(i, c.setHSL(0.05, 0.15, 0.72 + rand() * 0.1));
  });
  stoneMesh.receiveShadow = true;
  scene.add(stoneMesh);

  const lanternSpots = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.13, x = Math.cos(a) * 17.2, z = Math.sin(a) * 17.2;
    if (clear(x, z, 2.5)) lanternSpots.push([x, z]);
  }
  const postGeo = new THREE.CylinderGeometry(0.06, 0.09, 1.7, 6).translate(0, 0.85, 0);
  const lampGeo = new THREE.SphereGeometry(0.2, 12, 10).translate(0, 1.85, 0);
  const capGeo = new THREE.ConeGeometry(0.28, 0.22, 6).translate(0, 2.12, 0);
  const posts = new THREE.InstancedMesh(mergeGeometries([postGeo, capGeo]), std(0x3b2b30), lanternSpots.length);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffd08a, emissive: 0xffa040, emissiveIntensity: 3.2 });
  const lamps = new THREE.InstancedMesh(lampGeo, lampMat, lanternSpots.length);
  lanternSpots.forEach(([x, z], i) => {
    m.makeTranslation(x, 0, z);
    posts.setMatrixAt(i, m); lamps.setMatrixAt(i, m);
    colliders.push([x, z, 0.2]);
    P.cylinder(x, z, 0.12, 2.2);
  });
  posts.castShadow = true;
  scene.add(posts, lamps);

  // ---------- Trees ----------
  const treeSpots = [];
  for (let tries = 0; treeSpots.length < (lite ? 55 : 75) && tries < 4000; tries++) {
    const a = rand() * Math.PI * 2, r = 9 + rand() * 48;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(r - 16) < 1.6 || Math.abs(r - 34) < 1.6) continue;
    if (clear(x, z, 5) && treeSpots.every((t) => Math.hypot(t[0] - x, t[1] - z) > 4)) treeSpots.push([x, z, 0.8 + rand() * 0.6]);
  }
  for (let i = 0; i < 110; i++) {
    const a = (i / 110) * Math.PI * 2, r = 62 + rand() * 18;
    treeSpots.push([Math.cos(a) * r, Math.sin(a) * r, 1 + rand() * 0.7]);
  }
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.3, 2, 7).translate(0, 1, 0);
  // Trunks with a few branches, and crowns made of thousands of leaf / blossom cards.
  const branchGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.05, 0.1, 1.2, 5).translate(0, 0.6, 0).rotateZ(0.8).translate(0, 1.7, 0),
    new THREE.CylinderGeometry(0.05, 0.1, 1.1, 5).translate(0, 0.55, 0).rotateZ(-0.7).rotateY(2.1).translate(0, 1.9, 0),
    new THREE.CylinderGeometry(0.04, 0.08, 1.0, 5).translate(0, 0.5, 0).rotateZ(0.6).rotateY(4.2).translate(0, 2.1, 0),
  ]);
  const trunkAll = mergeGeometries([trunkGeo, branchGeo]);
  const barkTex = canvasTex(64, 256, (g2, w, h) => {
    g2.fillStyle = '#7a5a45'; g2.fillRect(0, 0, w, h);
    for (let k = 0; k < 140; k++) { g2.fillStyle = `rgba(${40 + rand() * 30},${25 + rand() * 20},${15 + rand() * 15},${0.25 + rand() * 0.4})`; g2.fillRect(rand() * w, rand() * h, 2 + rand() * 4, 10 + rand() * 40); }
  });
  barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping;
  const trunks = new THREE.InstancedMesh(trunkAll, std(0xffffff, { map: barkTex, roughness: 0.95 }), treeSpots.length);
  // Leaf card texture: a cluster of soft leaves/petals, white so instances can tint it.
  const leafTex = canvasTex(128, 128, (g2, w, h) => {
    for (let k = 0; k < 9; k++) {
      const a = rand() * Math.PI * 2, r = 10 + rand() * 34;
      const x = w / 2 + Math.cos(a) * r, y = h / 2 + Math.sin(a) * r;
      g2.save(); g2.translate(x, y); g2.rotate(a + rand());
      const l = 16 + rand() * 12;
      const gr = g2.createLinearGradient(-l, 0, l, 0);
      gr.addColorStop(0, '#dcdcdc'); gr.addColorStop(1, '#ffffff');
      g2.fillStyle = gr;
      g2.beginPath(); g2.ellipse(0, 0, l, l * 0.45, 0, 0, Math.PI * 2); g2.fill();
      g2.strokeStyle = 'rgba(0,0,0,.12)'; g2.lineWidth = 1.5; g2.beginPath(); g2.moveTo(-l, 0); g2.lineTo(l, 0); g2.stroke();
      g2.restore();
    }
  });
  const perTree = (i) => (i < treeSpots.length - 110 ? (lite ? 140 : 260) : (lite ? 70 : 130));
  let leafCount = 0;
  treeSpots.forEach((_, i) => (leafCount += perTree(i)));
  const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 });
  const leafU = { uTime: { value: 0 } };
  leafMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = leafU.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 lp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float sway = sin(uTime * 1.3 + lp.x * 0.4 + lp.z * 0.3) * 0.06 + sin(uTime * 3.1 + lp.y * 2.0 + lp.x) * 0.02;
      transformed.x += sway * 4.0; transformed.z += sway * 2.5;`);
  };
  const leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.7, 0.7), leafMat, leafCount);
  const blobs = [[0, 2.75, 0, 1.4], [0.9, 2.35, 0.3, 1.0], [-0.8, 2.45, -0.35, 0.95], [0.1, 3.5, -0.2, 0.85], [-0.2, 2.2, 0.85, 0.8]];
  const nrm = V(), yAxis = V(0, 1, 0), lq = new THREE.Quaternion(), tq = new THREE.Quaternion(), local = V();
  let li = 0;
  treeSpots.forEach(([x, z, sc], i) => {
    q.setFromAxisAngle(yAxis, rand() * 6);
    const sy = sc * (0.9 + rand() * 0.3);
    m.compose(p.set(x, 0, z), q, s.set(sc, sy, sc));
    trunks.setMatrixAt(i, m);
    const blossom = rand() < 0.55;
    const hue = blossom ? (335 + rand() * 15) / 360 : (95 + rand() * 30) / 360;
    for (let k = 0, n = perTree(i); k < n; k++) {
      const [bx, by, bz, br] = blobs[k % blobs.length];
      nrm.randomDirection();
      const rr = br * Math.cbrt(0.35 + rand() * 0.65);
      local.set(bx + nrm.x * rr, by + nrm.y * rr * 0.85, bz + nrm.z * rr).applyQuaternion(q);
      p.set(x + local.x * sc, local.y * sy, z + local.z * sc);
      tq.setFromUnitVectors(V(0, 0, 1), nrm.applyQuaternion(q));
      lq.setFromAxisAngle(V(0, 0, 1), rand() * 6.28);
      tq.multiply(lq);
      m.compose(p, tq, s.setScalar(sc * (0.8 + rand() * 0.5)));
      leaves.setMatrixAt(li, m);
      const shade = 0.55 + 0.45 * Math.max(0, (local.y / 3.6)) * (0.6 + 0.4 * rr / br); // darker deep inside and low
      if (blossom) c.setHSL(hue, 0.7, Math.min(0.93, 0.62 + 0.25 * shade + rand() * 0.05));
      else c.setHSL(hue, 0.55, 0.2 + 0.22 * shade + rand() * 0.04);
      leaves.setColorAt(li, c);
      li++;
    }
    colliders.push([x, z, 0.45 * sc]);
    if (Math.hypot(x, z) < 70) P.cylinder(x, z, 0.3 * sc, 2.6 * sc);
  });
  trunks.castShadow = leaves.castShadow = true;
  trunks.receiveShadow = leaves.receiveShadow = true;
  scene.add(trunks, leaves);

  // ---------- Little flowers and grass ----------
  const palette = [0xff8fb1, 0xffffff, 0xffd166, 0xc39bff, 0xff6b6b, 0x9ad0ff];
  const FL = lite ? 700 : 1100;
  const flowerHead = mergeGeometries([0, 1, 2, 3, 4].map((k) => new THREE.SphereGeometry(0.09, 6, 4).scale(1, 0.4, 1).translate(Math.cos(k * 1.256) * 0.1, 0.42, Math.sin(k * 1.256) * 0.1)));
  const heads = new THREE.InstancedMesh(flowerHead, std(0xffffff), FL);
  const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.02, 0.02, 0.42, 4).translate(0, 0.21, 0), std(0x3e7a35), FL);
  for (let i = 0; i < FL; i++) {
    const a = rand() * Math.PI * 2, r = 3 + Math.sqrt(rand()) * 58;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (pond && Math.hypot(pond.x - x, pond.y - z) < POND_R + 0.5) { i--; continue; }
    m.compose(p.set(x, 0, z), q.setFromAxisAngle(V(0, 1, 0), rand() * 6), s.setScalar(0.8 + rand() * 0.8));
    heads.setMatrixAt(i, m); stems.setMatrixAt(i, m);
    heads.setColorAt(i, c.set(palette[Math.floor(rand() * palette.length)]));
  }
  scene.add(heads, stems);

  const GR = lite ? 6000 : 14000;
  const grassMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const grassU = { uTime: { value: 0 }, uHer: { value: new THREE.Vector3(0, -99, 0) } };
  grassMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = grassU.uTime;
    sh.uniforms.uHer = grassU.uHer;
    sh.vertexShader = 'uniform float uTime;\nuniform vec3 uHer;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      transformed.x += sin(uTime * 1.8 + wp.x * 0.35 + wp.z * 0.2) * 0.12 * position.y;
      transformed.z += cos(uTime * 1.4 + wp.z * 0.3) * 0.06 * position.y;
      // Blades lean away from her feet as she walks through.
      vec2 away = wp.xz - uHer.xz;
      float dh = length(away);
      float push = (1.0 - smoothstep(0.2, 1.1, dh)) * step(uHer.y, 0.6) * position.y * 1.3;
      vec3 pushW = vec3(away.x, 0.0, away.y) / max(dh, 0.001) * push;
      transformed += (inverse(mat3(instanceMatrix)) * pushW);
      transformed.y -= push * 0.35;`);
  };
  const bladeGeo = new THREE.ConeGeometry(0.035, 0.6, 3, 2).translate(0, 0.3, 0);
  { // darker at the root, sunlit at the tip
    const bp = bladeGeo.attributes.position, bc = [];
    for (let k = 0; k < bp.count; k++) { const t = bp.getY(k) / 0.6; const v = 0.35 + 0.75 * t; bc.push(v, v, v * 0.9); }
    bladeGeo.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
  }
  const grass = new THREE.InstancedMesh(bladeGeo, grassMat, GR);
  for (let i = 0; i < GR; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 64;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (pond && Math.hypot(pond.x - x, pond.y - z) < POND_R) { i--; continue; }
    q.setFromEuler(e.set((rand() - 0.5) * 0.4, rand() * 6, (rand() - 0.5) * 0.4));
    m.compose(p.set(x, 0, z), q, s.setScalar(0.6 + rand() * 0.9));
    grass.setMatrixAt(i, m);
    grass.setColorAt(i, c.setHSL((78 + rand() * 30) / 360, 0.55, 0.32 + rand() * 0.16));
  }
  scene.add(grass);

  // ---------- Pond ----------
  const water = { uTime: { value: 0 }, uNight: { value: 0 } };
  if (pond) {
    // Real-time reflective water.
    const normals = new THREE.TextureLoader().load('textures/waternormals.jpg', (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });
    const wm = new Water(new THREE.CircleGeometry(POND_R, 48), {
      textureWidth: lite ? 256 : 512, textureHeight: lite ? 256 : 512,
      waterNormals: normals, sunDirection: sunDir.clone(), sunColor: 0xffe2c0, waterColor: 0x1e4d5c, distortionScale: 1.6, fog: true, alpha: 1,
    });
    wm.rotation.x = -Math.PI / 2;
    // The mirror re-renders the scene: only when the pond is near, and every 2nd/3rd frame on phones.
    const mirror = wm.onBeforeRender;
    let wf = 0;
    wm.onBeforeRender = function (...a) {
      wf++;
      if (camera.position.distanceTo(wm.position) > 45) return;
      if (wf % (lite ? 3 : 2)) return;
      mirror.apply(this, a);
    };
    water.mesh = wm;
    wm.position.set(pond.x, 0.06, pond.y);
    scene.add(wm);
    const rimN = 40;
    const rim = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.42, 0), std(0xbfb3ad, { flatShading: true }), rimN);
    for (let i = 0; i < rimN; i++) {
      const a = (i / rimN) * Math.PI * 2;
      q.setFromEuler(e.set(rand() * 3, rand() * 3, rand() * 3));
      m.compose(p.set(pond.x + Math.cos(a) * POND_R, 0.05, pond.y + Math.sin(a) * POND_R), q, s.set(1 + rand() * 0.5, 0.6, 1 + rand() * 0.5));
      rim.setMatrixAt(i, m);
    }
    rim.castShadow = rim.receiveShadow = true;
    scene.add(rim);
    for (let i = 0; i < 6; i++) {
      const a = rand() * Math.PI * 2, r = 1 + rand() * (POND_R - 2);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.03, 16, 1, false, 0.3, Math.PI * 1.8), std(0x4f9a4a));
      pad.position.set(pond.x + Math.cos(a) * r, 0.09, pond.y + Math.sin(a) * r);
      pad.rotation.y = rand() * 6;
      if (i % 2 === 0) {
        // Lotus: two rings of pointed petals around a golden centre.
        const lotus = new THREE.Group();
        const pg = new THREE.SphereGeometry(0.09, 10, 8).scale(0.55, 0.3, 1.5).translate(0, 0, 0.12);
        const pm = std(0xffa8c8, { emissive: 0xff5c96, emissiveIntensity: 0.35, roughness: 0.5 });
        [[8, 0.7, 0], [6, 1.15, 0.35]].forEach(([n, tilt, off]) => {
          for (let k = 0; k < n; k++) { const pt = new THREE.Mesh(pg, pm); pt.rotation.set(-tilt, (k / n) * Math.PI * 2 + off, 0, 'YXZ'); lotus.add(pt); }
        });
        const cen = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.05, 10), std(0xffd166, { emissive: 0xffb020, emissiveIntensity: 0.6 }));
        cen.position.y = 0.04;
        lotus.add(cen);
        lotus.position.y = 0.04;
        pad.add(lotus);
      }
      scene.add(pad);
    }
    colliders.push([pond.x, pond.y, POND_R - 0.1]);
    P.cylinder(pond.x, pond.y, POND_R - 0.15, 3.5);
  }

  // ---------- The hidden glowing flowers ----------
  const heartTex = heartTexture();
  const dotTex = dotTexture();
  const petalGeo = new THREE.SphereGeometry(0.3, 16, 10).scale(1.25, 0.18, 0.62).translate(0.36, 0, 0);
  const hues = [0xff6fa0, 0xc58cff, 0xffa36c, 0xff5f7e, 0x7fb6ff, 0xffd166, 0xff8fd8];
  const magic = spots.map((spot, i) => {
    const hue = new THREE.Color(hues[i % hues.length]);
    const g = new THREE.Group();
    const base = kinds[i] === 'island' ? ISLAND : 0;
    g.position.set(spot.x, base, spot.y);
    const stemM = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 1.3, 7).translate(0, 0.65, 0), std(0x3e7a35));
    stemM.castShadow = true;
    g.add(stemM);
    [-1, 1].forEach((sd) => {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 6).scale(1.4, 0.12, 0.55).translate(0.3, 0, 0), std(0x4f9a4a));
      leaf.position.y = 0.45 + sd * 0.1;
      leaf.rotation.set(0, sd > 0 ? 0 : Math.PI, 0.4);
      g.add(leaf);
    });
    const mat = new THREE.MeshStandardMaterial({ color: hue, emissive: hue, emissiveIntensity: 1.5, roughness: 0.45 });
    const head = new THREE.Group();
    head.position.y = 1.35;
    const pivots = [];
    for (let k = 0; k < 10; k++) {
      const pv = new THREE.Group();
      const pm = new THREE.Mesh(petalGeo, mat);
      pm.castShadow = true;
      pv.add(pm);
      pv.rotation.set(0, (k / 10) * Math.PI * 2 + (k % 2) * 0.2, 1.15);
      head.add(pv);
      pivots.push(pv);
    }
    head.add(new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffe08a, emissive: 0xffb020, emissiveIntensity: 2.2 })));
    g.add(head);
    const beamMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: { value: 0 }, uColor: { value: hue.clone() }, uFade: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; uniform vec3 uColor; uniform float uFade; varying vec2 vUv;
        void main(){
          float a = pow(1.0 - vUv.y, 1.6) * (0.4 + 0.15 * sin(uTime * 3.0 + vUv.y * 12.0)) * uFade;
          a *= 0.7 + 0.3 * sin(vUv.x * 6.2832 * 4.0 + uTime * 2.0);
          gl_FragColor = vec4(uColor * a * 1.6, a);
          #include <colorspace_fragment>
        }`,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 1.0, 16, 32, 1, true).translate(0, 8, 0), beamMat);
    g.add(beam);
    const heart = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthWrite: false }));
    heart.position.y = 2.7;
    heart.scale.setScalar(0.85);
    g.add(heart);
    // Orbiting sparkles.
    const SPK = 26, spPos = new Float32Array(SPK * 3);
    const spGeo = new THREE.BufferGeometry();
    spGeo.setAttribute('position', new THREE.BufferAttribute(spPos, 3));
    const sparkle = new THREE.Points(spGeo, new THREE.PointsMaterial({ map: dotTex, color: hue.clone().multiplyScalar(2), size: 0.22, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    g.add(sparkle);
    scene.add(g);
    if (!base) { colliders.push([spot.x, spot.y, 0.22]); P.cylinder(spot.x, spot.y, 0.12, 1.3); }
    return { g, head, pivots, beam, beamMat, heart, mat, sparkle, spPos, spGeo, hue, found: false, open: 0, base, kind: kinds[i], need: needs[i], told: false };
  });

  // ---------- Floating islands, stepping stones, bouncy mushrooms ----------
  const platforms = []; // { x, z, r, top, thick, bounce, cap, squash }
  const addMushroom = (x, z, sc, col) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.2 * sc, 0.3 * sc, 0.75 * sc, 10).translate(0, 0.375 * sc, 0), std(0xfff1e0));
    const capG = new THREE.Group();
    capG.position.y = 0.72 * sc;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.78 * sc, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1), std(col, { emissive: col, emissiveIntensity: 0.35, roughness: 0.45 }));
    capG.add(cap);
    for (let k = 0; k < 8; k++) {
      const a = k * 0.85 + rand(), el = 0.3 + rand() * 0.6;
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.1 * sc, 8, 6).scale(1, 0.35, 1), std(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.3 }));
      dot.position.set(Math.cos(a) * 0.78 * sc * Math.cos(el), Math.sin(el) * 0.43 * sc, Math.sin(a) * 0.78 * sc * Math.cos(el));
      capG.add(dot);
    }
    stem.castShadow = cap.castShadow = true;
    g.add(stem, capG);
    scene.add(g);
    const pl = { x, z, r: 0.78 * sc, top: 1.12 * sc, thick: 1.12 * sc, bounce: true, cap: capG, squash: 0 };
    platforms.push(pl);
    P.cylinder(x, z, 0.28 * sc, 0.8 * sc);
    P.slab(x, z, 0.78 * sc, 1.12 * sc, 0.38 * sc, pl);
  };
  const islandRock = std(0x8a7468, { flatShading: true, roughness: 0.95 });
  const islandGrass = std(0x5f9e4b, { flatShading: true });
  kinds.forEach((k, i) => {
    if (k !== 'island') return;
    const sp = spots[i];
    const isl = new THREE.Group();
    isl.position.set(sp.x, ISLAND, sp.y);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 1.6, 0.4, 14).translate(0, -0.2, 0), islandGrass);
    const rock = new THREE.Mesh(new THREE.ConeGeometry(1.6, 2.2, 9).rotateX(Math.PI).translate(0, -1.5, 0), islandRock);
    top.castShadow = rock.castShadow = true; top.receiveShadow = true;
    isl.add(top, rock);
    for (let f = 0; f < 6; f++) {
      const a = rand() * 6.28, r = 0.6 + rand() * 1.1;
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), std(palette[f % palette.length]));
      fl.position.set(Math.cos(a) * r, 0.08, Math.sin(a) * r);
      isl.add(fl);
    }
    scene.add(isl);
    platforms.push({ x: sp.x, z: sp.y, r: 1.85, top: ISLAND, thick: 3.6 });
    P.slab(sp.x, sp.y, 1.9, ISLAND, 0.4);
    P.coneDown(sp.x, sp.y, 1.6, ISLAND - 0.4, 2.2);
    // Stepping stones spiralling up, approached from the garden's centre.
    const a0 = Math.atan2(-sp.y, -sp.x);
    [1.05, 2.15, 3.25].forEach((h, n) => {
      const a = a0 + (n - 0.2) * 0.95, x = sp.x + Math.cos(a) * 3.4, z = sp.y + Math.sin(a) * 3.4;
      const st = new THREE.Group();
      st.position.set(x, h, z);
      const slab = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.6, 0.3, 9).translate(0, -0.15, 0), std(0xe8cfc8, { flatShading: true }));
      const under = new THREE.Mesh(new THREE.ConeGeometry(0.58, 0.7, 7).rotateX(Math.PI).translate(0, -0.65, 0), islandRock);
      slab.castShadow = under.castShadow = true; slab.receiveShadow = true;
      st.add(slab, under);
      scene.add(st);
      platforms.push({ x, z, r: 0.78, top: h, thick: 1.0 });
      P.slab(x, z, 0.75, h, 0.3);
      P.coneDown(x, z, 0.56, h - 0.3, 0.7);
    });
    const am = a0 - 1.2;
    addMushroom(sp.x + Math.cos(am) * 3.3, sp.y + Math.sin(am) * 3.3, 1, 0xff6b8b);
  });
  const mushCols = [0xff6b8b, 0xffb347, 0xb48cff, 0x7fd1ff, 0xff8fd8];
  for (let n = 0, tries = 0; n < (lite ? 8 : 12) && tries < 3000; tries++) {
    const a = rand() * Math.PI * 2, r = 6 + rand() * 48;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (!clear(x, z, 4.5)) continue;
    if (colliders.some(([cx, cz, cr]) => Math.hypot(cx - x, cz - z) < cr + 2)) continue;
    if (platforms.some((pl) => Math.hypot(pl.x - x, pl.z - z) < pl.r + 3)) continue;
    addMushroom(x, z, 0.8 + rand() * 0.5, mushCols[n % mushCols.length]);
    n++;
  }

  // ---------- Rose gates that open with hearts ----------
  const gates = [];
  magic.forEach((f) => {
    if (f.kind !== 'gate') return;
    const x = f.g.position.x, z = f.g.position.z, R = 2.4;
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    const barMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      uniforms: { uTime: { value: 0 }, uFade: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; uniform float uFade; varying vec2 vUv;
        void main(){
          float a = (0.12 + 0.35 * pow(1.0 - vUv.y, 2.0)) * (0.55 + 0.45 * sin(vUv.x * 6.2832 * 14.0 + uTime * 2.0 + vUv.y * 6.0)) * uFade;
          gl_FragColor = vec4(vec3(1.0, 0.32, 0.58) * 1.8 * a, a);
          #include <colorspace_fragment>
        }`,
    });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 2.6, 56, 1, true).translate(0, 1.3, 0), barMat);
    grp.add(wall);
    const bushes = [];
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), std(k % 3 ? 0x2f6b35 : 0x3c7f3f, { flatShading: true }));
      b.position.set(Math.cos(a) * (R + 0.15), 0.3, Math.sin(a) * (R + 0.15));
      b.scale.set(1, 0.85, 1);
      b.castShadow = true;
      const rose = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), std(k % 2 ? 0xd81b4a : 0xff5d8f, { emissive: 0xc2185b, emissiveIntensity: 0.5 }));
      rose.position.set(0.1, 0.33, 0.12);
      b.add(rose);
      grp.add(b);
      bushes.push(b);
    }
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(256, 128, (g2) => {
      g2.fillStyle = 'rgba(30,8,22,.72)';
      g2.beginPath(); g2.roundRect(14, 22, 228, 84, 42); g2.fill();
      g2.fillStyle = '#fff'; g2.font = '800 56px Nunito, system-ui, sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
      g2.fillText(`♥ ${f.need}`, 128, 66);
    }), transparent: true, depthWrite: false, fog: false }));
    label.position.y = 3.5;
    label.scale.set(1.7, 0.85, 1);
    grp.add(label);
    scene.add(grp);
    const coll = [x, z, R];
    colliders.push(coll);
    const pc = P.cylinder(x, z, R, 4);
    gates.push({ f, grp, barMat, bushes, label, coll, pc, open: false, fade: 1, bumped: 0, x, z, R });
  });

  // ---------- Ukraine: a sunflower field facing the sun ----------
  const SF = lite ? 120 : 220;
  const sfStem = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.05, 1.5, 5).translate(0, 0.75, 0), std(0x4b7a2e), SF);
  const petalRing = mergeGeometries(Array.from({ length: 16 }, (_, k) => new THREE.SphereGeometry(0.06, 6, 4).scale(0.7, 0.18, 2.2).translate(0, 0, 0.27).rotateY((k / 16) * Math.PI * 2)));
  petalRing.rotateX(Math.PI / 2).translate(0, 1.55, 0.03);
  const sfPetals = new THREE.InstancedMesh(petalRing, std(0xffc61a, { roughness: 0.6 }), SF);
  const sfCenter = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 14).rotateX(Math.PI / 2).translate(0, 1.55, 0.05), std(0x4a2a12, { roughness: 1 }), SF);
  const faceSun = Math.atan2(sunDir.x, sunDir.z);
  for (let i = 0, tries = 0; i < SF && tries < 6000; tries++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 9.5;
    const x = field.x + Math.cos(a) * r, z = field.y + Math.sin(a) * r;
    if (Math.hypot(x, z) > WORLD - 1 || spots.some((sp) => Math.hypot(sp.x - x, sp.y - z) < 3)) continue;
    q.setFromEuler(e.set((rand() - 0.5) * 0.15, faceSun + (rand() - 0.5) * 0.6, (rand() - 0.5) * 0.1));
    m.compose(p.set(x, 0, z), q, s.setScalar(0.85 + rand() * 0.35));
    sfStem.setMatrixAt(i, m); sfPetals.setMatrixAt(i, m); sfCenter.setMatrixAt(i, m);
    sfPetals.setColorAt(i, c.setHSL((44 + rand() * 6) / 360, 0.95, 0.5 + rand() * 0.06));
    i++;
  }
  [sfStem, sfPetals, sfCenter].forEach((im) => { im.castShadow = true; scene.add(im); });

  const signTex = (text) => canvasTex(512, 160, (g2) => {
    g2.fillStyle = '#7b5133'; g2.beginPath(); g2.roundRect(8, 16, 496, 128, 24); g2.fill();
    g2.strokeStyle = '#5a3a22'; g2.lineWidth = 8; g2.stroke();
    g2.fillStyle = '#fff6e0'; g2.font = '800 72px Nunito, Cairo, "Noto Color Emoji", system-ui, sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
    g2.fillText(text, 256, 84);
  });
  const addSign = (x, z, text, face) => {
    const g2 = new THREE.Group();
    g2.position.set(x, 0, z);
    g2.rotation.y = face;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.9, 6).translate(0, 0.95, 0), std(0x5a3a22));
    const bm = new THREE.MeshStandardMaterial({ map: signTex(text), roughness: 0.9 });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.53), bm);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.53), bm);
    board.position.set(0, 1.75, 0.01); back.position.set(0, 1.75, -0.01); back.rotation.y = Math.PI;
    post.castShadow = board.castShadow = true;
    g2.add(post, board, back);
    scene.add(g2);
    colliders.push([x, z, 0.12]);
    P.cylinder(x, z, 0.1, 1.9);
  };
  const toCenter = (v) => Math.atan2(-v.x, -v.y);
  const uaSign = field.clone().multiplyScalar(0.74);
  addSign(uaSign.x, uaSign.y, 'Україна 🌻', toCenter(uaSign));

  // ---------- Egypt: palms around a little oasis, pyramids on the horizon ----------
  const sandTex = canvasTex(256, 256, (g2, w, h) => {
    const rg = g2.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    rg.addColorStop(0, 'rgba(228,196,140,1)'); rg.addColorStop(0.65, 'rgba(222,188,130,.95)'); rg.addColorStop(1, 'rgba(222,188,130,0)');
    g2.fillStyle = rg; g2.fillRect(0, 0, w, h);
    for (let k = 0; k < 900; k++) { g2.fillStyle = `rgba(${150 + rand() * 60},${120 + rand() * 50},${80 + rand() * 40},${rand() * 0.25})`; g2.fillRect(rand() * w, rand() * h, 2, 2); }
  });
  const sand = new THREE.Mesh(new THREE.CircleGeometry(11, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: sandTex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
  sand.position.set(oasis.x, 0.02, oasis.y);
  sand.receiveShadow = true;
  scene.add(sand);
  const palmTrunk = mergeGeometries(Array.from({ length: 7 }, (_, k) => new THREE.CylinderGeometry(0.16 - k * 0.012, 0.2 - k * 0.012, 0.62, 7).translate(k * 0.07, 0.31 + k * 0.58, 0)));
  const fronds = mergeGeometries(Array.from({ length: 9 }, (_, k) => new THREE.SphereGeometry(0.5, 8, 4).scale(0.42, 0.05, 2.6).translate(0, 0, 1.25).rotateX(0.38 + (k % 2) * 0.18).rotateY((k / 9) * Math.PI * 2).translate(0.49, 4.1, 0)));
  const palmSpots = [];
  for (let tries = 0; palmSpots.length < 9 && tries < 2000; tries++) {
    const a = rand() * Math.PI * 2, r = 2 + rand() * 8.5;
    const x = oasis.x + Math.cos(a) * r, z = oasis.y + Math.sin(a) * r;
    if (Math.hypot(x, z) > WORLD - 1 || spots.some((sp) => Math.hypot(sp.x - x, sp.y - z) < 3.5) || palmSpots.some(([px, pz]) => Math.hypot(px - x, pz - z) < 2.8)) continue;
    if (pond && Math.hypot(pond.x - x, pond.y - z) < POND_R + 1) continue;
    palmSpots.push([x, z]);
  }
  const palmT = new THREE.InstancedMesh(palmTrunk, std(0x8a6a48, { roughness: 1 }), palmSpots.length);
  const palmF = new THREE.InstancedMesh(fronds, std(0x3f8a3a, { side: THREE.DoubleSide, roughness: 0.8 }), palmSpots.length);
  palmSpots.forEach(([x, z], i) => {
    m.compose(p.set(x, 0, z), q.setFromAxisAngle(V(0, 1, 0), rand() * 6), s.setScalar(0.85 + rand() * 0.4));
    palmT.setMatrixAt(i, m); palmF.setMatrixAt(i, m);
    colliders.push([x, z, 0.25]);
    P.cylinder(x, z, 0.2, 4);
  });
  palmT.castShadow = palmF.castShadow = true;
  scene.add(palmT, palmF);
  const egSign = oasis.clone().multiplyScalar(0.72);
  addSign(egSign.x, egSign.y, 'مصر 🌴', toCenter(egSign));
  [[0, 150, 30], [0.12, 165, 40], [-0.11, 158, 24]].forEach(([da, r, h]) => {
    const pyr = new THREE.Mesh(new THREE.ConeGeometry(h * 0.85, h, 4).rotateY(Math.PI / 4).translate(0, h / 2 - 1, 0), std(0xd8b07a, { flatShading: true, roughness: 1 }));
    pyr.position.set(Math.cos(egA + da) * r, 0, Math.sin(egA + da) * r);
    scene.add(pyr);
  });

  // ---------- The big tree, and him waiting beneath it ----------
  const bigTree = new THREE.Group();
  bigTree.position.set(meetAt.x - Math.cos(Math.atan2(meetAt.y, meetAt.x)) * 1.6, 0, meetAt.y - Math.sin(Math.atan2(meetAt.y, meetAt.x)) * 1.6);
  const bt = new THREE.Mesh(mergeGeometries([
    new THREE.CylinderGeometry(0.32, 0.55, 3.4, 9).translate(0, 1.7, 0),
    new THREE.CylinderGeometry(0.1, 0.2, 2.2, 6).translate(0, 1.1, 0).rotateZ(0.9).translate(0, 2.6, 0),
    new THREE.CylinderGeometry(0.1, 0.2, 2.0, 6).translate(0, 1.0, 0).rotateZ(-0.8).rotateY(2).translate(0, 2.8, 0),
    new THREE.CylinderGeometry(0.08, 0.16, 1.8, 6).translate(0, 0.9, 0).rotateZ(0.7).rotateY(4).translate(0, 3.0, 0),
  ]), std(0x6b4a36, { roughness: 1 }));
  bt.castShadow = bt.receiveShadow = true;
  bigTree.add(bt);
  const BL = lite ? 520 : 900;
  const bigLeaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.8, 0.8), leafMat, BL);
  const lights = [];
  for (let k = 0; k < BL; k++) {
    nrm.randomDirection();
    const rr = 2.6 * Math.cbrt(0.4 + rand() * 0.6);
    local.set(nrm.x * rr * 1.15, 4.4 + nrm.y * rr * 0.75, nrm.z * rr * 1.15);
    tq.setFromUnitVectors(V(0, 0, 1), nrm.clone());
    tq.multiply(lq.setFromAxisAngle(V(0, 0, 1), rand() * 6.28));
    m.compose(local, tq, s.setScalar(0.9 + rand() * 0.6));
    bigLeaves.setMatrixAt(k, m);
    bigLeaves.setColorAt(k, c.setHSL((338 + rand() * 12) / 360, 0.75, Math.min(0.92, 0.66 + 0.2 * Math.max(0, local.y - 3.2) / 2.5 + rand() * 0.06)));
    if (k % 9 === 0 && nrm.y < 0.4) lights.push(local.x * 1.02, local.y - 0.15, local.z * 1.02);
  }
  bigLeaves.castShadow = true;
  bigTree.add(bigLeaves);
  const fairyGeo = new THREE.BufferGeometry();
  fairyGeo.setAttribute('position', new THREE.Float32BufferAttribute(lights, 3));
  const fairy = new THREE.Points(fairyGeo, new THREE.PointsMaterial({ color: new THREE.Color(2.4, 1.9, 1.0), size: 0.16, map: dotTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  bigTree.add(fairy);
  scene.add(bigTree);
  colliders.push([bigTree.position.x, bigTree.position.z, 0.6]);
  P.cylinder(bigTree.position.x, bigTree.position.z, 0.5, 3.4);

  const him = new THREE.Group();
  {
    const ys = (k, d) => (you[k] || d);
    const skinM = std(ys('skin', '#c9946b'), { roughness: 0.6 }), shirtM = std(ys('shirt', '#f4f1ea')), pantsM = std(ys('trousers', '#2b3a55')), hairM2 = std(ys('hair', '#1c1310'), { roughness: 0.85 }), shoeM = std(ys('shoes', '#3a2a22'));
    const limb2 = (len, r, mat) => { const pv = new THREE.Group(); const mm = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 8), mat); mm.position.y = -len / 2 - r * 0.3; mm.castShadow = true; pv.add(mm); return pv; };
    const lL = limb2(0.55, 0.085, pantsM), lR = limb2(0.55, 0.085, pantsM);
    lL.position.set(-0.11, 0.78, 0); lR.position.set(0.11, 0.78, 0);
    [lL, lR].forEach((lg) => { const f = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8).scale(1, 0.6, 1.6), shoeM); f.position.set(0, -0.72, 0.05); lg.add(f); });
    const torso2 = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.42, 6, 12).scale(1.05, 1, 0.75), shirtM);
    torso2.position.y = 1.1; torso2.castShadow = true;
    const aL = limb2(0.42, 0.065, shirtM), aR = limb2(0.42, 0.065, shirtM);
    aL.position.set(-0.28, 1.36, 0); aR.position.set(0.28, 1.36, 0);
    [aL, aR].forEach((a) => { const hnd = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), skinM); hnd.position.y = -0.58; a.add(hnd); });
    const head2 = new THREE.Group();
    head2.position.y = 1.66;
    const hm = new THREE.Mesh(new THREE.SphereGeometry(0.24, 22, 16), skinM); hm.castShadow = true;
    const hair2 = new THREE.Mesh(new THREE.SphereGeometry(0.255, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.45), hairM2);
    hair2.position.set(0, 0.02, -0.02); hair2.rotation.x = -0.25;
    head2.add(hm, hair2);
    if (you.beard !== false) {
      // Short beard and moustache.
      const beard = new THREE.Mesh(new THREE.SphereGeometry(0.258, 22, 10, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.5, Math.PI * 0.33), hairM2);
      const stache = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.09, 3, 6).rotateZ(Math.PI / 2), hairM2);
      stache.position.set(0, -0.075, 0.232);
      head2.add(beard, stache);
    }
    [-0.08, 0.08].forEach((x) => { const ey = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), std(0x1a1210)); ey.position.set(x, 0.01, 0.22); head2.add(ey); });
    // A bouquet of red roses in his right hand.
    const bouquet = new THREE.Group();
    const wrap = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.36, 10, 1, true).rotateX(Math.PI), std(0xfff3f6, { side: THREE.DoubleSide }));
    bouquet.add(wrap);
    for (let k = 0; k < 7; k++) { const rs = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), std(0xc8102e, { emissive: 0x7a0018, emissiveIntensity: 0.3 })); rs.position.set(Math.cos(k * 0.9) * 0.07 * (k ? 1 : 0), 0.2 + (k % 3) * 0.02, Math.sin(k * 0.9) * 0.07 * (k ? 1 : 0)); bouquet.add(rs); }
    bouquet.position.set(0, -0.62, 0.1);
    bouquet.rotation.x = 0.5;
    aR.add(bouquet);
    him.add(lL, lR, torso2, aL, aR, head2);
    him.userData = { lL, lR, aL, aR, head2, bouquet };
  }
  him.position.set(meetAt.x, 0, meetAt.y);
  him.rotation.y = Math.atan2(-meetAt.x, -meetAt.y);
  him.visible = false;
  scene.add(him);

  // ---------- Our story: memory stops on a winding path from the start to the big tree ----------
  const stoneM = std(0xe6d9cf, { roughness: 0.9 });
  const ringOff = new THREE.Color(2.0, 1.2, 1.6), ringOn = new THREE.Color(2.6, 2.0, 0.8);
  const miniature = (icon) => {
    const g2 = new THREE.Group();
    if (icon === 'plane') {
      const pm = std(0xf4f6fb, { roughness: 0.4, metalness: 0.2 }), am = std(0x2f6fd6);
      const fus = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.42, 4, 10).rotateX(Math.PI / 2), pm);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.015, 0.11), pm);
      const tailW = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.012, 0.07), pm); tailW.position.z = -0.24;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.13, 0.09), am); fin.position.set(0, 0.07, -0.25);
      const stripe = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.3, 4, 10).rotateX(Math.PI / 2).scale(1, 0.25, 1), am); stripe.position.y = -0.01;
      const plane = new THREE.Group(); plane.add(fus, wing, tailW, fin, stripe);
      plane.position.set(0.32, 0, 0);
      plane.rotation.z = -0.25;
      g2.add(plane);
      g2.userData.spin = 1.2;
    } else if (icon === 'pyramids') {
      const sm = std(0xd8b07a, { flatShading: true, roughness: 1 });
      [[0, 0, 0.42], [0.36, 0.18, 0.3], [-0.3, 0.2, 0.24]].forEach(([x, z, hgt]) => { const p2 = new THREE.Mesh(new THREE.ConeGeometry(hgt * 0.8, hgt, 4).rotateY(Math.PI / 4).translate(0, hgt / 2 - 0.2, 0), sm); p2.position.set(x, 0, z); g2.add(p2); });
      const sandB = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.03, 24).translate(0, -0.2, 0), std(0xe8c88f)); g2.add(sandB);
    } else {
      // Qaitbay Citadel: square keep with crenellations, round corner towers, on the blue sea.
      const lm = std(0xe2cfa6, { roughness: 0.95 });
      const sea = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.03, 28).translate(0, -0.2, 0), std(0x2f7fb6, { roughness: 0.2, metalness: 0.2 })); g2.add(sea);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.16, 0.62).translate(0, -0.11, 0), lm); g2.add(base);
      const keep = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.34, 0.3).translate(0, 0.14, 0), lm); g2.add(keep);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => {
        const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.36, 10).translate(0, 0.15, 0), lm); tw.position.set(a * 0.15, 0, b * 0.15); g2.add(tw);
        const tw2 = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.24, 10).translate(0, 0.03, 0), lm); tw2.position.set(a * 0.29, 0, b * 0.29); g2.add(tw2);
      });
      for (let k = 0; k < 8; k++) { const cr = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), lm); const a = k < 4 ? -0.12 + k * 0.08 : -0.12 + (k - 4) * 0.08; cr.position.set(k < 4 ? a : 0.14, 0.33, k < 4 ? 0.14 : a); g2.add(cr); }
    }
    return g2;
  };
  const storyStops = story.map((st, i) => {
    const n = story.length, t = (i + 1) / (n + 1);
    const side = (i % 2 ? 1 : -1) * 2.2;
    const dir = V(meetAt.x, 0, meetAt.y).normalize(), perp = V(-dir.z, 0, dir.x);
    const pos = dir.clone().multiplyScalar(2.5 + t * (Math.hypot(meetAt.x, meetAt.y) - 3.5)).addScaledVector(perp, side);
    const g2 = new THREE.Group();
    g2.position.copy(pos);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 0.5, 14).translate(0, 0.25, 0), stoneM);
    ped.castShadow = ped.receiveShadow = true;
    const ringMat = new THREE.MeshBasicMaterial({ color: ringOff.clone(), transparent: true, opacity: 0.8, fog: false, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 0.95, 40).rotateX(-Math.PI / 2), ringMat);
    ring.position.y = 0.03;
    const mini = miniature(st.icon);
    mini.position.y = 0.72;
    g2.add(ped, ring, mini);
    scene.add(g2);
    colliders.push([pos.x, pos.z, 0.45]);
    P.cylinder(pos.x, pos.z, 0.45, 0.5);
    return { g: g2, ring, ringMat, mini, visited: false, i };
  });

  // ---------- Rain shower, then a rainbow ----------
  const rainbowMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uFade: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uFade; varying vec2 vP;
      vec3 hue(float h){ return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
      void main(){
        float r = length(vP);
        float k = clamp((r - 52.0) / 8.0, 0.0, 1.0);
        float edge = smoothstep(0.0, 0.15, k) * smoothstep(1.0, 0.85, k);
        vec3 c = hue(0.78 * (1.0 - k));
        float a = edge * 0.38 * uFade * smoothstep(-2.0, 10.0, vP.y);
        gl_FragColor = vec4(c * a, a);
        #include <colorspace_fragment>
      }`,
  });
  const rainbow = new THREE.Mesh(new THREE.RingGeometry(52, 60, 96, 1, 0, Math.PI), rainbowMat);
  rainbow.visible = false;
  scene.add(rainbow);
  let weather = { stage: 'none', t: 0 }; // none -> rain -> rainbow -> done

  // ---------- Hide and seek with the cats ----------
  let hide = null; // { spots: [Vector3], found: [bool], hint }

  // ---------- Collectible hearts ----------
  const heartSpots = [];
  for (let tries = 0; heartSpots.length < HEARTS && tries < 5000; tries++) {
    const a = rand() * Math.PI * 2, r = 5 + Math.sqrt(rand()) * 50;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (colliders.every(([cx, cz, cr]) => Math.hypot(cx - x, cz - z) > cr + 1.4) && platforms.every((pl) => Math.hypot(pl.x - x, pl.z - z) > pl.r + 1.2) && heartSpots.every((h) => Math.hypot(h.x - x, h.z - z) > 4)) {
      heartSpots.push({ x, z, y: 0.9 + rand() * 0.5 });
    }
  }
  // Bonus hearts above the stepping stones and mushrooms reward climbing.
  platforms.forEach((pl) => { if (heartSpots.length < HEARTS + 10 && pl.top < ISLAND) heartSpots.push({ x: pl.x, z: pl.z, y: pl.top + (pl.bounce ? 3.2 : 1.0) }); });
  heartSpots.forEach((h) => Object.assign(h, { ox: h.x, oz: h.z, oy: h.y, got: false, pop: 0, ph: rand() * 6, mag: false }));
  const hearts = new THREE.InstancedMesh(heartGeometry(), new THREE.MeshStandardMaterial({ color: 0xff3d7f, emissive: 0xff1a5e, emissiveIntensity: 2.4, roughness: 0.3, metalness: 0.1 }), heartSpots.length);
  hearts.castShadow = true;
  hearts.frustumCulled = false;
  scene.add(hearts);
  let heartsGot = 0;

  // ---------- Butterflies ----------
  const wingTex = canvasTex(128, 128, (g2) => {
    g2.fillStyle = '#fff';
    g2.beginPath(); g2.ellipse(70, 46, 50, 36, -0.4, 0, Math.PI * 2); g2.fill();
    g2.beginPath(); g2.ellipse(56, 92, 34, 26, 0.5, 0, Math.PI * 2); g2.fill();
    g2.fillStyle = 'rgba(0,0,0,.25)';
    g2.beginPath(); g2.arc(88, 40, 10, 0, Math.PI * 2); g2.fill();
  }, false);
  const wingGeo = new THREE.PlaneGeometry(0.42, 0.42).translate(0.21, 0, 0).rotateX(-Math.PI / 2);
  const butterflies = [];
  const bfCols = [0xffb3d9, 0xa6d8ff, 0xffe08a, 0xd7b3ff, 0xffffff, 0xff9f80];
  for (let i = 0; i < (lite ? 10 : 16); i++) {
    const bf = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ map: wingTex, color: bfCols[i % bfCols.length], transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, fog: true });
    const wR = new THREE.Mesh(wingGeo, mat), wL = new THREE.Mesh(wingGeo, mat);
    wL.scale.x = -1;
    bf.add(wR, wL);
    const a = rand() * Math.PI * 2, r = rand() * 45;
    scene.add(bf);
    butterflies.push({ bf, wR, wL, cx: Math.cos(a) * r, cz: Math.sin(a) * r, R: 2 + rand() * 4, sp: 0.4 + rand() * 0.5, ph: rand() * 6, follow: i < 3 });
  }

  // ---------- Falling blossom petals & fireflies ----------
  const PT = lite ? 260 : 480;
  const ptPos = new Float32Array(PT * 3), ptSeed = [];
  for (let i = 0; i < PT; i++) ptSeed.push([(rand() - 0.5) * 50, rand() * 14, (rand() - 0.5) * 50, 0.5 + rand() * 0.8, rand() * 6]);
  const petalTex = canvasTex(64, 64, (g2) => {
    g2.fillStyle = '#ffc1d6';
    g2.beginPath(); g2.ellipse(32, 32, 26, 14, 0.6, 0, Math.PI * 2); g2.fill();
  });
  const ptGeo = new THREE.BufferGeometry();
  ptGeo.setAttribute('position', new THREE.BufferAttribute(ptPos, 3));
  const petals = new THREE.Points(ptGeo, new THREE.PointsMaterial({ map: petalTex, size: 0.22, transparent: true, depthWrite: false, alphaTest: 0.1 }));
  petals.frustumCulled = false;
  scene.add(petals);

  const FF = lite ? 160 : 280;
  const ffPos = new Float32Array(FF * 3), ffSeed = [];
  for (let i = 0; i < FF; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 58;
    ffSeed.push([Math.cos(a) * r, Math.sin(a) * r, 0.5 + rand() * 2.8, rand() * 6]);
  }
  const ffGeo = new THREE.BufferGeometry();
  ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
  const fireflies = new THREE.Points(ffGeo, new THREE.PointsMaterial({ color: new THREE.Color(2, 1.9, 1.1), size: 0.28, map: dotTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  fireflies.frustumCulled = false;
  scene.add(fireflies);

  // ---------- Her: a little figure in a pink dress, flower crown and ribbons ----------
  const rig = new THREE.Group();
  const body = new THREE.Group();
  rig.add(body);
  const skin = std(her.skin || 0xf3c9a8, { roughness: 0.6 }), dressM = std(her.dress || 0xe0457b, { roughness: 0.55 }), hairM = std(her.hair || 0x8a3b1f, { roughness: 0.75 });
  // Ukrainian-style cross-stitch embroidery (red and black on white) for the hem and sleeves.
  const stitch = canvasTex(256, 64, (g2, w, h) => {
    g2.fillStyle = '#fbf6ee'; g2.fillRect(0, 0, w, h);
    const px = 4;
    const cell = (x, y, col) => { g2.fillStyle = col; g2.fillRect(x * px, y * px, px - 0.6, px - 0.6); };
    for (let x = 0; x < w / px; x++) { cell(x, 1, '#1d1414'); cell(x, 14, '#1d1414'); }
    for (let k = 0; k < w / px / 16; k++) {
      const ox = k * 16;
      for (let d = 0; d <= 5; d++) for (let e = -d; e <= d; e++) { const col = (Math.abs(e) + d) % 2 ? '#c81d3f' : '#e23b52'; cell(ox + 8 + e, 2 + 5 + d - 5 + (5 - d), col); }
      for (let d = 0; d < 5; d++) { cell(ox + 8 - d, 7 + d, '#1d1414'); cell(ox + 8 + d, 7 + d, '#1d1414'); cell(ox + 1, 6 + (d % 3), '#c81d3f'); cell(ox + 15, 6 + (d % 3), '#c81d3f'); }
    }
  });
  stitch.wrapS = THREE.RepeatWrapping;
  stitch.repeat.set(3, 1);
  const white = std(0xfff3f6), shoe = std(0x5a2a3a);
  const limb = (len, r, mat) => {
    const pv = new THREE.Group();
    const mm = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 8), mat);
    mm.position.y = -len / 2 - r * 0.3;
    mm.castShadow = true;
    pv.add(mm);
    return pv;
  };
  const legL = limb(0.3, 0.065, skin), legR = limb(0.3, 0.065, skin);
  legL.position.set(-0.11, 0.44, 0); legR.position.set(0.11, 0.44, 0);
  [legL, legR].forEach((lg) => { const f = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8).scale(1, 0.7, 1.4), shoe); f.position.set(0, -0.42, 0.04); f.castShadow = true; lg.add(f); });
  const dress = new THREE.Mesh(new THREE.ConeGeometry(0.47, 0.74, 28), dressM);
  dress.position.y = 0.72;
  const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.405, 0.478, 0.13, 40, 1, true), std(0xffffff, { map: stitch, side: THREE.DoubleSide }));
  hem.position.y = 0.415;
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.018, 6, 40).rotateX(Math.PI / 2), std(0x1d1414));
  band.position.y = 0.55;
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12).scale(1.05, 0.85, 0.9), dressM);
  torso.position.y = 1.05;
  const armL = limb(0.28, 0.05, skin), armR = limb(0.28, 0.05, skin);
  armL.position.set(-0.2, 1.08, 0); armR.position.set(0.2, 1.08, 0);
  const sleeveM = std(0xffffff, { map: stitch });
  [armL, armR].forEach((a) => { const sl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), sleeveM); a.add(sl); });
  const headG = new THREE.Group();
  headG.position.y = 1.34;
  const headM = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 18), skin);
  headM.castShadow = true;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.28, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.62), hairM);
  hair.position.set(0, 0.03, -0.02); hair.rotation.x = -0.4;
  headG.add(headM, hair);
  [-0.09, 0.09].forEach((x) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), std(0x2a1a1a, { roughness: 0.3 }));
    eye.position.set(x, -0.01, 0.235); headG.add(eye);
    const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8).scale(1, 0.6, 0.3), std(0xff8fa8));
    cheek.position.set(x * 1.6, -0.08, 0.21); headG.add(cheek);
  });
  const crownCols = [0xff4f6d, 0xffd166, 0x5bc0eb, 0xff8fb1, 0x9bde7e, 0xffffff];
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    const b = new THREE.Mesh(new THREE.SphereGeometry(k % 2 ? 0.05 : 0.065, 8, 6), std(crownCols[k % crownCols.length], { emissive: crownCols[k % crownCols.length], emissiveIntensity: 0.15 }));
    b.position.set(Math.cos(a) * 0.235, 0.17, Math.sin(a) * 0.235);
    headG.add(b);
  }
  // Braid
  const braid = new THREE.Group();
  braid.position.set(0, -0.02, -0.22);
  [0.085, 0.078, 0.07, 0.062, 0.055, 0.05].forEach((r, k) => {
    const bb = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), hairM);
    bb.position.set(0, -k * 0.09, -k * 0.012);
    bb.castShadow = true;
    braid.add(bb);
  });
  headG.add(braid);
  // Ribbons from the crown
  const ribbons = [];
  [0xc81d3f, 0x2f6fd6, 0xffc93c, 0x3aa35b].forEach((col, k) => {
    const rb = new THREE.Group();
    rb.position.set((k - 1.5) * 0.06, 0.14, -0.2);
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.55).translate(0, -0.27, 0), std(col, { side: THREE.DoubleSide }));
    rb.add(strip);
    headG.add(rb);
    ribbons.push(rb);
  });
  body.add(legL, legR, dress, hem, band, torso, armL, armR, headG);
  [dress, torso].forEach((mm) => (mm.castShadow = true));
  scene.add(rig);
  const cats = createCats(scene, undefined, catModel, P);
  cats.cats.forEach((c) => (c.onBat = () => { if (Math.random() < 0.4) sfx.meow(1.1 + Math.random() * 0.3); }));
  // Invisible hit spheres make the cats easy to tap.
  const catHit = cats.cats.map((c) => { const h = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 6), new THREE.MeshBasicMaterial({ visible: false })); h.position.y = 0.35; c.root.add(h); return h; });

  // ---------- Guide chevrons ----------
  const arrow = new THREE.Group();
  const chev = [];
  for (let k = 0; k < 3; k++) {
    const cm = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 3).rotateX(Math.PI / 2).scale(1, 0.25, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.7, 0.7), transparent: true, fog: false, depthWrite: false }));
    cm.position.set(0, 0.12, 1.25 + k * 0.48);
    arrow.add(cm);
    chev.push(cm);
  }
  scene.add(arrow);
  // Ring that marks where she's walking to.
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.4, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.6, 0.8), transparent: true, opacity: 0.9, depthWrite: false, fog: false }));
  marker.visible = false;
  scene.add(marker);
  let autoTarget = null; // { pos, kind: 'tap' | 'guide' }

  // ---------- Particles ----------
  const bursts = new Bursts(scene);
  // Sparkle trail behind her feet (emitted per distance walked).
  const trail = bursts.loop(rig, { rate: 0, perDistance: 5, colors: [new THREE.Color(2.4, 1.1, 1.6), new THREE.Color(2.4, 2.0, 1.0)], speed: 0.3, size: 0.16, life: 1.1, map: dotTex, radius: 0.22, rise: 0.6, offset: V(0, 0.12, 0) });
  // Soft snow once night falls (it's December).
  const snow = bursts.loop(rig, { rate: 0, colors: [new THREE.Color(1.6, 1.6, 1.7)], speed: 0.15, size: 0.09, life: 9, map: dotTex, additive: false, radius: 18, rise: -0.25, offset: V(0, 10, 0) });
  let snowRate = 0;
  const rain = bursts.loop(rig, { rate: 0, colors: [new THREE.Color(0.75, 0.85, 1.0)], speed: 1, size: 0.05, life: 1.1, map: dotTex, additive: true, radius: 14, rise: -26, offset: V(0, 9, 0), stretch: true });
  // Glittering aura around each hidden flower.
  magic.forEach((f) => { f.aura = bursts.loop(f.head, { rate: lite ? 8 : 14, colors: [f.hue.clone().multiplyScalar(2.6), new THREE.Color(2.4, 2.2, 1.4)], speed: 0.25, size: 0.16, life: 1.6, map: dotTex, radius: 0.7, rise: 0.7 }); });

  // ---------- Yarn balls for the cats (real physics) ----------
  const yarnTex = canvasTex(128, 64, (g2, w, h) => {
    g2.fillStyle = '#fff'; g2.fillRect(0, 0, w, h);
    g2.strokeStyle = 'rgba(0,0,0,.28)'; g2.lineWidth = 3;
    for (let k = -h; k < w; k += 7) { g2.beginPath(); g2.moveTo(k, 0); g2.lineTo(k + h, h); g2.stroke(); }
    for (let k = 0; k < w + h; k += 11) { g2.beginPath(); g2.moveTo(k, 0); g2.lineTo(k - h * 0.7, h); g2.stroke(); }
  });
  const yarn = [0xff5d8f, 0x7fb6ff, 0xffd166, 0xb48cff, 0x8fe3a0, 0xff9f6b].slice(0, lite ? 4 : 6).map((col, k) => {
    const r = 0.26;
    const a = (k / 6) * Math.PI * 2 + 0.4, x = Math.cos(a) * (3 + k * 0.6), z = Math.sin(a) * (3 + k * 0.6);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), std(col, { map: yarnTex, roughness: 0.95 }));
    mesh.castShadow = true;
    scene.add(mesh);
    const body = P.addBall(x, r + 0.2, z, r);
    return { mesh, body, x0: x, z0: z, r };
  });

  // ---------- Input ----------
  const keys = new Set();
  const joy = new THREE.Vector2();
  let jumpBuf = 0, jumpHeld = false;
  addEventListener('keydown', (ev) => {
    if (!active) return;
    const k = ev.key.toLowerCase();
    if (k === ' ') { if (!ev.repeat) jumpBuf = 0.15; jumpHeld = true; ev.preventDefault(); return; }
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) { keys.add(k); ev.preventDefault(); }
  });
  addEventListener('keyup', (ev) => { const k = ev.key.toLowerCase(); keys.delete(k); if (k === ' ') jumpHeld = false; });
  // Drag anywhere on the scene to turn the camera; wheel or pinch to zoom.
  const el = renderer.domElement;
  const touches = new Map();
  let pinch0 = 0;
  el.addEventListener('pointerdown', (ev) => { if (active) { touches.set(ev.pointerId, [ev.clientX, ev.clientY]); if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); } } });
  el.addEventListener('pointermove', (ev) => {
    if (!active || !touches.has(ev.pointerId)) return;
    const prev = touches.get(ev.pointerId);
    if (touches.size === 1) {
      yawT -= (ev.clientX - prev[0]) * 0.006;
      pitchT = THREE.MathUtils.clamp(pitchT + (ev.clientY - prev[1]) * 0.003, 0.18, 1.1);
    }
    touches.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (touches.size === 2) {
      const [a, b] = [...touches.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch0) distT = THREE.MathUtils.clamp(distT * (pinch0 / d), 6, 20);
      pinch0 = d;
    }
  });
  const tapRay = new THREE.Raycaster();
  let tapStart = null;
  el.addEventListener('pointerdown', (ev) => { tapStart = [ev.clientX, ev.clientY, performance.now()]; });
  el.addEventListener('pointerup', (ev) => {
    if (!active || !tapStart || Math.hypot(ev.clientX - tapStart[0], ev.clientY - tapStart[1]) > 8 || performance.now() - tapStart[2] > 400) return;
    const r = el.getBoundingClientRect();
    tapRay.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
    const hits = tapRay.intersectObjects(catHit, false);
    if (!hits.length) {
      // Tap the ground: she walks there.
      const hit = new THREE.Vector3();
      if (tapRay.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit) && hit.distanceTo(rig.position) < 40) {
        autoTarget = { pos: hit.setY(0), kind: 'tap' };
        marker.position.set(hit.x, 0.05, hit.z); marker.visible = true; marker.scale.setScalar(1.4);
      }
      return;
    }
    const i = catHit.indexOf(hits[0].object);
    const cp0 = cats.cats[i].root.position;
    if (Math.hypot(cp0.x - rig.position.x, cp0.z - rig.position.z) < 2.6) {
      // Close enough to pet: she gives a treat and the cat purrs.
      cats.pet(i);
      sfx.purr();
      bursts.add(V(cp0.x, 0.7, cp0.z), { n: 16, colors: [0xff4f8b, 0xff8fb8, 0xffd166], speed: 1.2, up: 2, gravity: 0.6, size: 0.3, life: 1.6, map: heartTex });
      onEvent?.('pet', i);
      return;
    }
    if (hide && hide.found[i] === false) return;
    cats.call(i);
    sfx.meow([1, 0.85, 1.2][i] || 1);
    const cp = cats.cats[i].root.position;
    bursts.add(V(cp.x, 0.9, cp.z), { n: 10, colors: [0xff4f8b, 0xff8fb8], speed: 1.2, up: 1.6, gravity: 1, size: 0.25, life: 1, map: heartTex });
  });
  const up = (ev) => { touches.delete(ev.pointerId); pinch0 = 0; };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (ev) => { if (active) distT = THREE.MathUtils.clamp(distT + ev.deltaY * 0.01, 6, 20); }, { passive: true });

  P.sync(); // all garden colliders exist now

  // ---------- State ----------
  let active = false, paused = false, time = 0, heading = 0, speed = 0, phase = 0;
  let autoHop = 0, shadowTick = 0, photoMode = false;
  let vy = 0, grounded = true, coyote = 0, squash = 0, idle = 0, night = 0, fallStart = 0;
  const vel = V();
  let yaw = 0, yawT = 0, pitch = 0.5, pitchT = 0.5, dist = 10, distT = 10, baseDist = 10;
  let intro = 1, finale = null, lift = 0, liftT = 0, meet = null;
  const camTarget = V(), desired = V(), tmp = V();
  const foundCount = () => magic.filter((f) => f.found).length;

  const placeCamera = (k) => {
    camTarget.set(rig.position.x, rig.position.y * 0.85 + 1.1 + lift, rig.position.z);
    desired.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist).add(camTarget);
    if (intro < 1) {
      const ease = 1 - Math.pow(1 - intro, 3);
      tmp.set(Math.sin(yaw + 1.2) * 34, 26, Math.cos(yaw + 1.2) * 34).add(camTarget);
      desired.lerpVectors(tmp, desired, ease);
    }
    k >= 1 ? camera.position.copy(desired) : camera.position.lerp(desired, k);
    camera.lookAt(camTarget);
  };

  function firework() {
    const a = Math.random() * Math.PI * 2, r = 8 + Math.random() * 18;
    const fwd = Math.atan2(-camera.position.x + rig.position.x, -camera.position.z + rig.position.z) + (Math.random() - 0.5) * 1.6;
    const at = V(rig.position.x + Math.sin(fwd) * r, 8 + Math.random() * 8, rig.position.z + Math.cos(fwd) * r);
    const set = [[0xff4f8b, 0xffb3cf], [0xffd166, 0xfff3b0], [0x9ad0ff, 0xffffff], [0xc58cff, 0xff8fd8]][Math.floor(Math.random() * 4)];
    bursts.add(at, { n: lite ? 90 : 160, colors: set.map((x) => new THREE.Color(x).multiplyScalar(2.4)), speed: 10, up: 0, gravity: 3, size: 0.5, life: 2.2, map: dotTex, additive: true, stretch: true });
    bursts.add(at, { n: lite ? 40 : 70, colors: [new THREE.Color(2.5, 2.3, 1.6)], speed: 4, up: 0, gravity: 1.5, size: 0.25, life: 2.8, map: dotTex, additive: true });
    bursts.add(at, { n: 24, colors: [0xff4f8b], speed: 5, up: 0, gravity: 1.5, size: 0.9, life: 2.4, map: heartTex });
    sfx.firework();
  }

  return {
    scene, camera, sunMesh, rig,
    setEnvironment(tex) { scene.environment = tex; },
    _view(yaw, pitch, dist) { yawT = yaw; pitchT = pitch; if (dist) distT = dist; },
    foundCount,
    heartsTotal: heartSpots.length,
    _debug: { rig, magic, heartSpots, platforms, gates, cats, yarn, P, him, field, oasis, bigTree, storyStops, getHide: () => hide, isPaused: () => paused, getWeather: () => weather, teleport: (x, y, z) => { P.her.teleport(x, y, z); rig.position.set(x, y, z); vy = 0; } },
    heartsGot: () => heartsGot,
    setJoystick(x, y) { joy.set(x, y); },
    // The compass button: walk her to the next flower she can reach (or to him at the end).
    guide() {
      if (paused) return;
      let best = null, bd = Infinity;
      if (hide) { hide.spots.forEach((p2, k) => { if (hide.found[k]) return; const d = p2.distanceTo(rig.position); if (d < bd) { bd = d; best = { g: { position: p2 } }; } }); }
      else if (meet) best = him.position;
      if (!best && !meet) magic.forEach((f) => { if (f.found || (f.kind === 'gate' && heartsGot < f.need)) return; const d = f.g.position.distanceTo(rig.position); if (d < bd) { bd = d; best = f; } });
      if (!best) heartSpots.forEach((h) => { if (h.got) return; const d = Math.hypot(h.x - rig.position.x, h.z - rig.position.z); if (d < bd) { bd = d; best = { g: { position: new THREE.Vector3(h.x, 0, h.z) } }; } });
      if (!best) return;
      const f = best.g ? best : null;
      const pos = (f ? f.g.position : best).clone().setY(0);
      autoTarget = { pos, kind: 'guide', flower: f && f.kind === 'island' ? f : null, stage: 0 };
      marker.position.set(pos.x, 0.05, pos.z); marker.visible = true;
    },
    jump(down = true) { if (down) { jumpBuf = 0.15; jumpHeld = true; } else jumpHeld = false; },
    enter(fresh) {
      active = true; keys.clear();
      if (fresh) intro = 0;
      placeCamera(1);
    },
    exit() { active = false; keys.clear(); joy.set(0, 0); touches.clear(); },
    resume() { paused = false; },
    setCatNames(names) { cats.setNames(names); },
    hideAndSeek() {
      if (paused || meet || hide) return false;
      const spotsH = [];
      const cand = treeSpots.filter(([x, z]) => Math.hypot(x, z) < 55).map(([x, z]) => V(x, 0, z));
      cand.push(...palmSpots.map(([x, z]) => V(x, 0, z)), V(field.x, 0, field.y));
      for (let k = 0; k < 3; k++) {
        const ok = cand.filter((c2) => { const d = c2.distanceTo(rig.position); return d > 9 && d < 26 && spotsH.every((p2) => p2.distanceTo(c2) > 7); });
        const c2 = ok.length ? ok[Math.floor(Math.random() * ok.length)] : V(rig.position.x + Math.cos(k * 2.1) * 12, 0, rig.position.z + Math.sin(k * 2.1) * 12);
        const away = V(c2.x - rig.position.x, 0, c2.z - rig.position.z).normalize().multiplyScalar(0.9);
        spotsH.push(c2.clone().add(away));
      }
      hide = { spots: spotsH, found: [false, false, false], hint: 2 };
      cats.hideAt(spotsH);
      sfx.meow(1.2);
      onEvent?.('hide');
      return true;
    },
    hiding: () => !!hide,
    setPhoto(on) { photoMode = on; paused = on; arrow.visible = false; marker.visible = false; keys.clear(); joy.set(0, 0); },
    meeting: () => !!meet,
    // After the last flower: he appears under the big tree and she walks to him.
    startMeet(cb) {
      meet = { phase: 'walk', t: 0, cb };
      him.visible = true;
      him.scale.setScalar(0.01);
      paused = false;
      bursts.add(V(him.position.x, 1, him.position.z), { n: 80, colors: [new THREE.Color(2.4, 1.4, 1.8), new THREE.Color(2.4, 2.1, 1.2)], speed: 4, up: 2.5, gravity: 1, size: 0.25, life: 1.8, map: dotTex, additive: true });
      sfx.chime();
      onEvent?.('meet');
    },
    getState() {
      return { found: magic.map((f, i) => (f.found ? i : -1)).filter((i) => i >= 0), hearts: heartSpots.map((h, i) => (h.got ? i : -1)).filter((i) => i >= 0), story: storyStops.map((st, i) => (st.visited ? i : -1)).filter((i) => i >= 0), weather: weather.stage === 'none' ? 0 : 1 };
    },
    restore(st) {
      (st.found || []).forEach((i) => { const f = magic[i]; if (!f) return; f.found = true; f.open = 1; f.beam.visible = false; f.heart.visible = false; f.sparkle.visible = false; f.mat.emissiveIntensity = 0.9; bursts.setRate(f.aura, 0); });
      (st.hearts || []).forEach((i) => { const h = heartSpots[i]; if (!h || h.got) return; h.got = true; h.pop = 1; heartsGot++; });
      (st.story || []).forEach((i) => { const sp = storyStops[i]; if (sp) { sp.visited = true; sp.ringMat.color.copy(ringOn); } });
      if (st.weather) weather.stage = 'done';
      night = (foundCount() / magic.length) * 0.85;
    },
    finale(cb) {
      paused = true;
      finale = { t: 0, next: 0, cb };
      magic.forEach((f) => { f.beam.visible = true; f.beamMat.uniforms.uColor.value.set(0xffd166); });
      sfx.fanfare();
    },
    reset() {
      rig.position.set(0, 0, 0);
      P.her.teleport(0, 0, 0);
      heading = 0; yaw = yawT = 0; vy = 0; vel.set(0, 0, 0); grounded = true; night = 0;
      cats.reset(rig.position);
      gates.forEach((gt) => { gt.open = false; gt.fade = 1; gt.coll[2] = gt.R; if (!gt.pc) gt.pc = P.cylinder(gt.x, gt.z, gt.R, 4); gt.grp.visible = true; gt.label.visible = true; gt.bushes.forEach((b) => b.scale.set(1, 0.85, 1)); gt.f.told = false; });
      magic.forEach((f) => { bursts.setRate(f.aura, lite ? 8 : 14); f.found = false; f.open = 0; f.beam.visible = true; f.beamMat.uniforms.uFade.value = 1; f.beamMat.uniforms.uColor.value.copy(f.hue); f.heart.visible = true; f.heart.material.opacity = 1; f.mat.emissiveIntensity = 1.5; f.sparkle.visible = true; });
      heartSpots.forEach((h) => { h.got = false; h.pop = 0; h.mag = false; h.x = h.ox; h.z = h.oz; h.y = h.oy; });
      heartsGot = 0;
      autoTarget = null; marker.visible = false;
      hide = null; cats.hideAt(null);
      storyStops.forEach((sp) => { sp.visited = false; sp.ringMat.color.copy(ringOff); });
      weather = { stage: 'none', t: 0 }; rainbow.visible = false; bursts.setRate(rain, 0);
      paused = false; finale = null; meet = null; him.visible = false; cats.gather(null); lift = liftT = 0; pitchT = 0.5; distT = baseDist;
      magic.forEach((f) => { f.heart.visible = true; });
    },
    resize(w, h) {
      camera.aspect = w / h;
      camera.fov = w < h ? 62 : 55;
      baseDist = w < h ? 12 : 10;
      distT = dist = baseDist;
      camera.updateProjectionMatrix();
    },
    update(dt) {
      time += dt;
      grassU.uTime.value = time;
      leafU.uTime.value = time;
      water.uTime.value = time;
      sky.position.copy(camera.position);
      sunMesh.position.copy(camera.position).addScaledVector(sunDir, 300);

      // ---- Input → desired velocity (relative to the camera) ----
      let ix = joy.x, iz = joy.y;
      if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
      if (keys.has('d') || keys.has('arrowright')) ix += 1;
      if (keys.has('w') || keys.has('arrowup')) iz -= 1;
      if (keys.has('s') || keys.has('arrowdown')) iz += 1;
      let mag = Math.min(1, Math.hypot(ix, iz));
      if (paused) mag = 0;
      if (mag > 0.08) { autoTarget = null; marker.visible = false; } // her own steering always wins
      const run = keys.has('shift') || Math.hypot(joy.x, joy.y) > 0.85;
      let wx = 0, wz = 0;
      if (autoTarget && !paused && mag <= 0.08) {
        let tp = autoTarget.pos;
        // Island flowers: head for the mushroom first, then steer onto the island mid-air.
        if (autoTarget.flower) {
          const isl = autoTarget.flower.g.position;
          const mush = platforms.filter((pl) => pl.bounce).reduce((a, pl) => (!a || Math.hypot(pl.x - isl.x, pl.z - isl.z) < Math.hypot(a.x - isl.x, a.z - isl.z) ? pl : a), null);
          if (rig.position.y > 1.5 || !mush) tp = isl; else tp = new THREE.Vector3(mush.x, 0, mush.z);
        }
        const dx = tp.x - rig.position.x, dz = tp.z - rig.position.z, dd = Math.hypot(dx, dz);
        const arrive = autoTarget.flower && rig.position.y <= 1.5 ? 0.05 : autoTarget.kind === 'tap' ? 0.35 : 1.2;
        if (dd < arrive && !autoTarget.flower) { autoTarget = null; marker.visible = false; }
        else {
          const sp = Math.min(dd > 6 ? 7 : 4.6, dd * 3 + 1);
          wx = (dx / dd) * sp; wz = (dz / dd) * sp;
          mag = 1;
        }
        if (autoTarget && autoTarget.flower && autoTarget.flower.found) { autoTarget = null; marker.visible = false; }
      }
      marker.material.opacity = 0.5 + 0.4 * Math.sin(time * 6);
      marker.scale.setScalar(Math.max(1, marker.scale.x - dt * 2));
      if (wx || wz) {
        // auto-walk velocity already set in world space
      } else if (mag > 0.08) {
        const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
        const mx = rx * ix - fx * iz, mz = rz * ix - fz * iz, ml = Math.hypot(mx, mz);
        const top = (run ? 7.4 : 4.6) * mag;
        wx = (mx / ml) * top; wz = (mz / ml) * top;
      }
      // Momentum: accelerate towards the desired velocity; less control in the air.
      const acc = (grounded ? (mag > 0.08 ? 30 : 24) : 10) * dt;
      const dvx = wx - vel.x, dvz = wz - vel.z, dl = Math.hypot(dvx, dvz);
      if (dl <= acc) { vel.x = wx; vel.z = wz; } else { vel.x += (dvx / dl) * acc; vel.z += (dvz / dl) * acc; }
      speed = Math.hypot(vel.x, vel.z);
      if (speed > 0.25 || mag > 0.08) {
        const want = mag > 0.08 ? Math.atan2(wx, wz) : Math.atan2(vel.x, vel.z);
        let d = want - heading;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        heading += d * Math.min(1, dt * 14);
      }
      rig.rotation.y = heading;
      // ---- Rapier character controller: collisions, slopes, steps, platforms ----
      coyote = grounded ? 0.12 : Math.max(0, coyote - dt);
      jumpBuf = Math.max(0, jumpBuf - dt);
      if (jumpBuf > 0 && (grounded || coyote > 0) && !paused) {
        vy = 7.6; grounded = false; coyote = 0; jumpBuf = 0; squash = -0.22;
        sfx.jump();
      }
      const g = vy > 0 && jumpHeld ? 15 : 26;
      vy = Math.max(-30, vy - g * dt);
      // Keep her inside the garden.
      const nx = rig.position.x + vel.x * dt, nz = rig.position.z + vel.z * dt, nr = Math.hypot(nx, nz);
      let mx = vel.x * dt, mz = vel.z * dt;
      if (nr > WORLD) { mx += (nx * WORLD / nr) - nx; mz += (nz * WORLD / nr) - nz; }
      const wasGrounded = grounded;
      const impact = -vy;
      // Auto-hop: walking into a low step or stone, she jumps up by herself.
      if (grounded && !paused && Math.hypot(vel.x, vel.z) > 1.5 && jumpBuf === 0) {
        const fx = rig.position.x + (vel.x / Math.hypot(vel.x, vel.z)) * 0.7, fz = rig.position.z + (vel.z / Math.hypot(vel.x, vel.z)) * 0.7;
        for (const pl of platforms) {
          const rise = pl.top - rig.position.y;
          if (rise > 0.3 && rise < 1.5 && Math.hypot(fx - pl.x, fz - pl.z) < pl.r + 0.15 && Math.hypot(rig.position.x - pl.x, rig.position.z - pl.z) > pl.r - 0.1) { jumpBuf = 0.15; jumpHeld = true; autoHop = 0.25; break; }
        }
      }
      if (autoHop > 0) { autoHop -= dt; if (autoHop <= 0) jumpHeld = false; }
      const res = P.her.move(mx, vy * dt, mz);
      rig.position.set(res.x, res.y, res.z);
      // Slide: keep only the velocity that actually happened (walls take the rest).
      if (dt > 0 && Math.hypot(mx, mz) > 1e-4) {
        const kx = res.mx / dt, kz = res.mz / dt;
        if (Math.abs(kx) < Math.abs(vel.x)) vel.x = kx;
        if (Math.abs(kz) < Math.abs(vel.z)) vel.z = kz;
      }
      if (vy > 0 && res.my < vy * dt * 0.5) vy = 0; // bumped her head
      const bounce = res.hits.find((h) => h.tag && h.tag.bounce && h.normal && h.normal.y > 0.5);
      if (bounce && vy <= 0) {
        vy = 13.6; grounded = false; bounce.tag.squash = 1; squash = 0.3;
        sfx.boing();
        bursts.add(V(rig.position.x, rig.position.y + 0.1, rig.position.z), { n: 30, colors: [new THREE.Color(2, 1.4, 1.8), new THREE.Color(2.2, 2, 1)], speed: 3, up: 1, gravity: 2, size: 0.18, life: 0.8, map: dotTex, additive: true });
      } else if (res.grounded && vy <= 0) {
        if (!wasGrounded) {
          squash = Math.min(0.32, impact * 0.028);
          if (impact > 6) {
            bursts.add(V(rig.position.x, rig.position.y + 0.08, rig.position.z), { n: Math.min(30, Math.round(impact * 2.5)), colors: [0xffffff, 0xffe3ec], speed: 1 + impact * 0.2, up: 0.5, gravity: 2.5, size: 0.16, life: 0.7, map: dotTex });
            sfx.land();
          }
        }
        grounded = true; vy = -1; // keep pressing down so slopes and steps stay snapped
      } else if (!res.grounded) {
        grounded = false;
        if (wasGrounded && vy < 0) vy = 0;
      }
      // Yarn balls follow their physics bodies.
      yarn.forEach((y) => {
        const t = y.body.translation(), r = y.body.rotation();
        if (t.y < -5 || Math.hypot(t.x, t.z) > WORLD + 4) { y.body.setTranslation({ x: y.x0, y: 1, z: y.z0 }, true); y.body.setLinvel({ x: 0, y: 0, z: 0 }, true); }
        y.mesh.position.set(t.x, t.y, t.z);
        y.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      });
      // Squash & stretch spring.
      squash += (0 - squash) * Math.min(1, dt * 12);
      rig.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
      platforms.forEach((pl) => {
        if (!pl.cap) return;
        pl.squash = Math.max(0, pl.squash - dt * 3);
        const w = Math.sin(pl.squash * Math.PI * 3) * pl.squash * 0.35;
        pl.cap.scale.set(1 + w, 1 - w * 1.4, 1 + w);
      });
      idle = speed < 0.2 && grounded ? idle + dt : 0;
      cats.update(dt, time, rig.position, heading, speed, idle, colliders, yarn);
      P.step(dt);

      // ---- Character animation ----
      const sn = Math.min(1, speed / 7);
      phase += dt * (5 + 9 * sn) * (speed > 0.2 ? 1 : 0);
      const swing = Math.sin(phase);
      if (grounded) {
        legL.rotation.x = swing * 0.85 * sn;
        legR.rotation.x = -swing * 0.85 * sn;
        armL.rotation.set(-swing * 0.8 * sn, 0, -0.25);
        armR.rotation.set(swing * 0.8 * sn, 0, 0.25);
        body.position.y = Math.abs(Math.sin(phase)) * 0.07 * sn + Math.sin(time * 2.2) * 0.008;
      } else {
        legL.rotation.x = -0.6; legR.rotation.x = 0.35;
        armL.rotation.set(0, 0, -2.3); armR.rotation.set(0, 0, 2.3);
        body.position.y = 0;
      }
      body.rotation.x = sn * 0.12;
      dress.rotation.z = Math.sin(phase) * 0.05 * sn;
      headG.rotation.y = speed < 0.2 ? Math.sin(time * 0.7) * 0.25 : 0;
      braid.rotation.x = 0.15 + sn * 0.6 + Math.sin(phase) * 0.12 * sn + (grounded ? 0 : 0.5);
      ribbons.forEach((rb, k) => { rb.rotation.x = 0.25 + sn * 1.0 + Math.sin(time * 7 + k) * (0.08 + 0.12 * sn) + (grounded ? 0 : 0.6); rb.rotation.z = Math.sin(time * 3 + k) * 0.1; });


      if (meet && meet.phase === 'hug') { armL.rotation.set(-1.35, 0, -0.5); armR.rotation.set(-1.35, 0, 0.5); headG.rotation.x = -0.15; } else headG.rotation.x = 0;

      // ---- Hidden flowers ----
      let nearest = null, nd = Infinity;
      magic.forEach((f, i) => {
        f.head.rotation.y += dt * (f.found ? 0.25 : 0.6);
        f.beamMat.uniforms.uTime.value = time;
        f.heart.position.y = 2.7 + Math.sin(time * 2 + i) * 0.15 + (f.found ? f.open * 3 : 0);
        const tilt = f.found ? 1.15 - 0.95 * (1 - Math.pow(1 - f.open, 3)) + Math.sin(f.open * Math.PI) * 0.15 : 1.15 + Math.sin(time * 2 + i) * 0.06;
        f.pivots.forEach((pv) => (pv.rotation.z = tilt));
        for (let k = 0; k < 26; k++) {
          const a = time * (0.8 + (k % 3) * 0.3) + k * 0.97;
          const r = 0.75 + 0.25 * Math.sin(k * 3.1 + time);
          f.spPos.set([Math.cos(a) * r, 1.0 + ((k * 0.37 + time * 0.4) % 1.6), Math.sin(a) * r], k * 3);
        }
        f.spGeo.attributes.position.needsUpdate = true;
        if (f.found) {
          f.open = Math.min(1, f.open + dt * 0.8);
          f.heart.material.opacity = 1 - f.open;
          if (!finale) f.beamMat.uniforms.uFade.value = 1 - f.open;
          return;
        }
        const d = Math.hypot(rig.position.x - f.g.position.x, rig.position.z - f.g.position.z);
        f.mat.emissiveIntensity = 1.5 + Math.max(0, 1 - d / 8) * (1 + Math.sin(time * 6));
        const locked = f.kind === 'gate' && heartsGot < f.need;
        if (!locked && d < nd) { nd = d; nearest = f; }
        if (f.kind === 'island' && !f.told && d < 7 && rig.position.y < 1) { f.told = true; onEvent?.('island'); }
        if (!paused && !locked && d < 2.4 && Math.abs(rig.position.y - f.base) < 1.6) {
          f.found = true;
          f.sparkle.visible = false;
          bursts.setRate(f.aura, 0);
          f.mat.emissiveIntensity = 0.9;
          const at = V(f.g.position.x, f.base + 1.4, f.g.position.z);
          cats.celebrate();
          setTimeout(() => sfx.meow(1 + Math.random() * 0.2), 700);
          bursts.add(at, { n: 60, colors: [0xff4f8b, 0xff8fb8, 0xffd166], speed: 4, up: 3, gravity: 3.5, size: 0.45, life: 1.8, map: heartTex });
          bursts.add(at, { n: 80, colors: [f.hue.clone().multiplyScalar(2.5)], speed: 6, up: 1, gravity: 1, size: 0.25, life: 1.4, map: dotTex, additive: true });
          sfx.chime();
          paused = true;
          keys.clear();
          onFind(i, foundCount() === magic.length);
        }
      });
      if (meet) {
        meet.t += dt;
        him.scale.setScalar(Math.min(1, him.scale.x + dt * 1.5));
        const d = Math.hypot(rig.position.x - him.position.x, rig.position.z - him.position.z);
        nearest = { g: him }; nd = d;
        const ud = him.userData;
        if (meet.phase === 'walk') {
          // He waves when she gets close, and turns to watch her come.
          { let dh = Math.atan2(rig.position.x - him.position.x, rig.position.z - him.position.z) - him.rotation.y; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); him.rotation.y += dh * Math.min(1, dt * 3); }
          ud.aL.rotation.z = d < 9 ? -2.4 + Math.sin(time * 9) * 0.35 : -0.15;
          ud.head2.rotation.y = 0;
          if (d < 1.9 && Math.abs(rig.position.y) < 0.3 && grounded) {
            meet.phase = 'hug'; meet.t = 0; paused = true; keys.clear(); joy.set(0, 0);
            const mid = rig.position.clone().add(him.position).multiplyScalar(0.5);
            cats.gather(mid);
            sfx.fanfare();
            setTimeout(() => sfx.meow(1.1), 900); setTimeout(() => sfx.meow(0.9), 1300);
          }
        } else if (meet.phase === 'hug') {
          const dir = V(rig.position.x - him.position.x, 0, rig.position.z - him.position.z).normalize();
          him.rotation.y = Math.atan2(dir.x, dir.z);
          heading = Math.atan2(-dir.x, -dir.z); rig.rotation.y = heading;
          const want = V(him.position.x + dir.x * 0.55, rig.position.y, him.position.z + dir.z * 0.55);
          rig.position.lerp(want, Math.min(1, dt * 3));
          ud.aL.rotation.set(-1.25, 0, 0.55); ud.aR.rotation.set(-1.25, 0, -0.55);
          ud.bouquet.visible = meet.t < 0.4;
          if (meet.t > 0.4 && !meet.gave) { meet.gave = true; bursts.add(V(rig.position.x, 1.4, rig.position.z), { n: 70, colors: [0xff4f8b, 0xff8fb8, 0xffd166], speed: 3, up: 2.5, gravity: 1.5, size: 0.4, life: 2.2, map: heartTex }); }
          if (Math.random() < dt * 4) bursts.add(V(rig.position.x, 2.1, rig.position.z), { n: 4, colors: [0xff4f8b], speed: 0.6, up: 1.2, gravity: -0.2, size: 0.3, life: 1.6, map: heartTex });
          distT = 5.2; pitchT = 0.28; yawT += dt * 0.35; liftT = 0;
          if (meet.t > 4.2) {
            const cb = meet.cb;
            meet = null;
            P.her.teleport(rig.position.x, rig.position.y, rig.position.z);
            this.finale(cb);
          }
        }
      }
      // Story stops: walk up to one to see the memory.
      storyStops.forEach((sp) => {
        sp.mini.rotation.y += dt * (sp.mini.userData.spin || 0.35);
        sp.mini.position.y = 0.72 + Math.sin(time * 1.5 + sp.i) * 0.05;
        sp.ringMat.opacity = sp.visited ? 0.9 : 0.45 + 0.35 * Math.sin(time * 3 + sp.i);
        // Opens once per visit: she has to step off the stop before it can open again.
        const inside = Math.hypot(rig.position.x - sp.g.position.x, rig.position.z - sp.g.position.z) < (sp.near ? 2.2 : 1.6) && rig.position.y < 1;
        if (!inside) sp.near = false;
        else if (!paused && !meet) {
          if (!sp.near) {
            sp.near = true;
            if (!sp.visited) { sp.visited = true; sp.ringMat.color.copy(ringOn); sfx.chime(); bursts.add(V(sp.g.position.x, 1.2, sp.g.position.z), { n: 40, colors: [new THREE.Color(2.4, 2.0, 1.0), new THREE.Color(2.4, 1.3, 1.7)], speed: 3, up: 2, gravity: 1.5, size: 0.2, life: 1.4, map: dotTex, additive: true }); }
            paused = true; keys.clear(); autoTarget = null; marker.visible = false;
            onStory?.(sp.i);
          }
        }
      });
      // Hide and seek: find the cats.
      if (hide) {
        let nearestCat = Infinity;
        const spots2 = hide.spots;
        spots2.forEach((p2, k) => {
          if (!hide || hide.found[k]) return;
          const d = Math.hypot(rig.position.x - p2.x, rig.position.z - p2.z);
          nearestCat = Math.min(nearestCat, d);
          if (d < 2.6 && !paused) {
            hide.found[k] = true;
            cats.unhide(k);
            sfx.meow([1, 0.85, 1.2][k]);
            bursts.add(V(p2.x, 0.8, p2.z), { n: 30, colors: [0xff4f8b, 0xff8fb8, 0xffd166], speed: 2.5, up: 2.5, gravity: 1.2, size: 0.35, life: 1.6, map: heartTex });
            if (hide.found.every(Boolean)) { onEvent?.('allCats'); sfx.fanfare(); hide = null; } else onEvent?.('foundCat', k);
          }
        });
        if (hide) {
          hide.hint -= dt;
          if (hide.hint <= 0 && nearestCat < 14) { sfx.meow(1.4 - nearestCat * 0.03); hide.hint = 3 + nearestCat * 0.2; }
          // The guide arrow points to the closest hidden cat.
          let bd = Infinity, bp = null;
          hide.spots.forEach((p2, k) => { if (hide.found[k]) return; const d = Math.hypot(rig.position.x - p2.x, rig.position.z - p2.z); if (d < bd) { bd = d; bp = p2; } });
          if (bp) { nearest = { g: { position: bp } }; nd = bd; }
        }
      }
      // Weather: after the second flower a short spring shower, then a rainbow.
      if (weather.stage === 'none' && foundCount() >= 2 && !paused && !meet) { weather = { stage: 'rain', t: 0 }; onEvent?.('rain'); sfx.rain(true); }
      if (weather.stage === 'rain') {
        weather.t += dt;
        bursts.setRate(rain, weather.t < 16 ? Math.round((lite ? 160 : 320) * Math.min(1, weather.t / 2)) : 0);
        if (weather.t > 16) { sfx.rain(false); weather = { stage: 'rainbow', t: 0 }; rainbow.visible = true; onEvent?.('rainbow'); }
      } else if (weather.stage === 'rainbow') {
        weather.t += dt;
        rainbowMat.uniforms.uFade.value = Math.min(1, weather.t / 3) * Math.min(1, Math.max(0, (45 - weather.t) / 5));
        const away = V(-sunDir.x, 0, -sunDir.z).normalize();
        rainbow.position.set(rig.position.x + away.x * 95, -6, rig.position.z + away.z * 95);
        rainbow.lookAt(rig.position.x, -6, rig.position.z);
        if (weather.t > 45) { weather = { stage: 'done', t: 0 }; rainbow.visible = false; }
      }
      if (!nearest) heartSpots.forEach((h) => { if (h.got) return; const d = Math.hypot(rig.position.x - h.x, rig.position.z - h.z); if (d < nd) { nd = d; nearest = { g: { position: h } }; } });
      arrow.visible = !!nearest && nd > 4 && !paused && !photoMode;
      if (nearest) {
        arrow.position.set(rig.position.x, rig.position.y, rig.position.z);
        arrow.rotation.y = Math.atan2(nearest.g.position.x - rig.position.x, nearest.g.position.z - rig.position.z);
        chev.forEach((cm, k) => (cm.material.opacity = 0.25 + 0.75 * Math.max(0, Math.sin(time * 5 - k * 0.9))));
      }

      // ---- Rose gates ----
      gates.forEach((gt) => {
        gt.barMat.uniforms.uTime.value = time;
        if (!gt.open && heartsGot >= gt.f.need) {
          gt.open = true;
          gt.coll[2] = -1;
          if (gt.pc) { P.remove(gt.pc); gt.pc = null; }
          gt.label.visible = false;
          bursts.add(V(gt.x, 1.2, gt.z), { n: 90, colors: [0xd81b4a, 0xff5d8f, 0xffb3cf], speed: 6, up: 2, gravity: 2.5, size: 0.4, life: 2, map: heartTex });
          sfx.gate();
          onEvent?.('gate');
        }
        if (gt.open && gt.fade > 0) {
          gt.fade = Math.max(0, gt.fade - dt * 0.8);
          gt.barMat.uniforms.uFade.value = gt.fade;
          gt.bushes.forEach((b) => b.scale.setScalar(Math.max(0.001, gt.fade)));
          if (gt.fade === 0) gt.grp.visible = false;
        }
        if (!gt.open) {
          const d = Math.hypot(rig.position.x - gt.x, rig.position.z - gt.z);
          gt.label.position.y = 3.5 + Math.sin(time * 2) * 0.1;
          if (d < gt.R + 0.7 && time - gt.bumped > 4) { gt.bumped = time; onEvent?.('need', gt.f.need - heartsGot); }
        }
      });

      // ---- Hearts (they fly to her when she's close) ----
      heartSpots.forEach((h, i) => {
        if (h.got) {
          h.pop = Math.min(1, h.pop + dt * 3);
          const sc = h.pop < 1 ? 0.62 * (1 + h.pop * 0.8) * (1 - h.pop) : 0;
          m.compose(p.set(h.x, h.y + h.pop * 1.2, h.z), q.setFromAxisAngle(V(0, 1, 0), time * 8), s.setScalar(sc));
        } else {
          const y = h.y + (h.mag ? 0 : Math.sin(time * 2 + h.ph) * 0.15);
          const d3 = Math.hypot(rig.position.x - h.x, rig.position.z - h.z, rig.position.y + 0.9 - y);
          if (!paused && d3 < 3.4) h.mag = true;
          if (h.mag) {
            const k = Math.min(1, dt * 10);
            h.x += (rig.position.x - h.x) * k; h.z += (rig.position.z - h.z) * k; h.y += (rig.position.y + 0.9 - h.y) * k;
          }
          m.compose(p.set(h.x, y, h.z), q.setFromAxisAngle(V(0, 1, 0), time * (h.mag ? 10 : 1.6) + h.ph), s.setScalar(h.mag ? 0.45 : 0.62));
          if (!paused && h.mag && d3 < 0.7) {
            h.got = true;
            heartsGot++;
            sfx.pop(heartsGot);
            bursts.add(V(h.x, y, h.z), { n: 24, colors: [new THREE.Color(2.2, 0.8, 1.3)], speed: 3, up: 1.5, gravity: 2, size: 0.2, life: 0.9, map: dotTex, additive: true });
            onHeart?.(heartsGot, heartSpots.length);
          }
        }
        hearts.setMatrixAt(i, m);
      });
      hearts.instanceMatrix.needsUpdate = true;

      // ---- Butterflies ----
      butterflies.forEach((b, i) => {
        if (b.follow) { b.cx += (rig.position.x - b.cx) * dt * 0.6; b.cz += (rig.position.z - b.cz) * dt * 0.6; }
        const a = time * b.sp + b.ph;
        const x = b.cx + Math.cos(a) * b.R, z = b.cz + Math.sin(a * 2) * b.R * 0.5;
        const y = 1.3 + Math.sin(time * 1.7 + i) * 0.5 + (b.follow ? 0.6 : 0);
        const nx = b.cx + Math.cos(a + 0.05) * b.R, nz = b.cz + Math.sin((a + 0.05) * 2) * b.R * 0.5;
        b.bf.position.set(x, y, z);
        b.bf.rotation.y = Math.atan2(nx - x, nz - z);
        const flap = Math.sin(time * 16 + i) * 0.9;
        b.wR.rotation.z = flap; b.wL.rotation.z = -flap;
      });

      // ---- Petals & fireflies ----
      for (let i = 0; i < PT; i++) {
        const sd = ptSeed[i];
        sd[1] -= dt * sd[3];
        if (sd[1] < 0) sd[1] += 14;
        ptPos.set([sd[0] + Math.sin(time * 0.8 + sd[4]) * 0.8, sd[1], sd[2] + Math.cos(time * 0.6 + sd[4]) * 0.8], i * 3);
      }
      petals.position.set(rig.position.x, 0, rig.position.z);
      ptGeo.attributes.position.needsUpdate = true;
      for (let i = 0; i < FF; i++) {
        const [x, z, y, ph] = ffSeed[i];
        ffPos.set([x + Math.sin(time * 0.5 + ph) * 1.2, y + Math.sin(time * 1.3 + ph) * 0.4, z + Math.cos(time * 0.4 + ph) * 1.2], i * 3);
      }
      ffGeo.attributes.position.needsUpdate = true;

      bursts.update(dt);

      // ---- Sunset turns into a starry night as she finds flowers ----
      const nightT = finale ? 1 : (foundCount() / magic.length) * 0.85;
      night += (nightT - night) * Math.min(1, dt * 0.5);
      skyMat.uniforms.uNight.value = night;
      skyMat.uniforms.uTime.value = time;
      setSun(6 - 16 * night);
      atmo.position.copy(camera.position);
      scene.environmentIntensity = 0.55 - 0.4 * night;
      if (water.mesh) {
        water.mesh.material.uniforms.time.value = time * 0.5;
        water.mesh.material.uniforms.sunDirection.value.copy(sunDir);
      }
      const rainDim = weather.stage === 'rain' ? Math.min(1, weather.t / 2) * Math.min(1, Math.max(0, (17 - weather.t) / 2)) : 0;
      sun.intensity = (2.6 - 2.15 * night) * (1 - 0.55 * rainDim);
      sun.color.copy(sunDay).lerp(sunNight, night);
      hemi.intensity = 0.35 + 0.1 * night;
      hemi.color.copy(hemiDay).lerp(hemiNight, night);
      scene.fog.color.copy(fogDay).lerp(fogNight, night);
      scene.fog.density = 0.008 + 0.006 * night;
      lampMat.emissiveIntensity = 3.2 + 6 * night;
      sunMesh.material.opacity = Math.max(0, 1 - night * 1.6);
      sunMesh.visible = night < 0.62;
      const wantSnow = night > 0.35 ? Math.round((lite ? 70 : 140) * Math.min(1, (night - 0.35) / 0.4)) : 0;
      if (wantSnow !== snowRate) { snowRate = wantSnow; bursts.setRate(snow, snowRate); }
      fairy.material.opacity = 0.35 + 0.65 * night;
      fireflies.material.size = 0.28 + 0.22 * night;

      grassU.uHer.value.copy(rig.position);
      // Phones: refresh shadows every other frame.
      shadowTick++;
      renderer.shadowMap.autoUpdate = !lite;
      if (lite) renderer.shadowMap.needsUpdate = shadowTick % 2 === 0;

      // ---- Shadow camera follows her ----
      sun.position.copy(rig.position).addScaledVector(sunDir, 60);
      sun.target.position.copy(rig.position);

      // ---- Camera ----
      if (finale) {
        finale.t += dt;
        distT = 15; pitchT = 0.12; liftT = 6; yawT += dt * 0.2;
        finale.next -= dt;
        if (finale.next <= 0 && finale.t < 4.5) { firework(); finale.next = 0.3 + Math.random() * 0.25; }
        if (finale.t > 5.2) { const cb = finale.cb; finale = null; distT = baseDist; pitchT = 0.5; liftT = 0; cb?.(); }
      }
      lift += (liftT - lift) * Math.min(1, dt * 2);
      intro = Math.min(1, intro + dt / 2.4);
      yaw += (yawT - yaw) * Math.min(1, dt * 8);
      pitch += (pitchT - pitch) * Math.min(1, dt * 6);
      dist += (distT - dist) * Math.min(1, dt * 3);
      placeCamera(intro < 1 ? 1 : 1 - Math.exp(-dt * 7));
    },
  };
}

import * as THREE from 'three';
import { canvasTex } from './util.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

// Her three cats: cow-patterned, black and orange.
function cowTexture() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#f7f4ef'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1b1b1f';
    const blobs = [[40, 30, 34, 22], [150, 80, 40, 26], [215, 28, 26, 20], [95, 100, 22, 14], [190, 112, 18, 12], [8, 90, 20, 16]];
    blobs.forEach(([x, y, rx, ry]) => {
      g.beginPath();
      for (let k = 0; k <= 16; k++) {
        const a = (k / 16) * Math.PI * 2, r = 1 + Math.sin(a * 3 + x) * 0.18;
        g.lineTo(x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r);
      }
      g.fill();
    });
  });
}
function tabbyTexture() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#f39a3d'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#c96a1c'; g.lineWidth = 9; g.lineCap = 'round';
    for (let x = 6; x < w; x += 26) { g.beginPath(); g.moveTo(x, 10); g.quadraticCurveTo(x + 10, h / 2, x - 2, h - 10); g.stroke(); }
  });
}

const COATS = {
  cow: () => { const t = cowTexture(); return { body: { map: t }, head: { map: t }, ear: 0x1b1b1f, tailTip: 0x1b1b1f, tail: 0xf7f4ef, eye: 0x3b8f4a, legs: [0xf7f4ef, 0x1b1b1f, 0xf7f4ef, 0xf7f4ef] }; },
  black: () => ({ body: { color: 0x1d1c22, roughness: 0.45 }, head: { color: 0x1d1c22, roughness: 0.45 }, ear: 0x1d1c22, tailTip: 0x1d1c22, tail: 0x1d1c22, eye: 0xd8e04a, eyeGlow: true, legs: [0x1d1c22, 0x1d1c22, 0x1d1c22, 0x1d1c22] }),
  orange: () => { const t = tabbyTexture(); return { body: { map: t }, head: { color: 0xf39a3d }, ear: 0xe0802a, tailTip: 0xc96a1c, tail: 0xf39a3d, eye: 0x6aa84f, legs: [0xf6b26b, 0xf6b26b, 0xf6b26b, 0xf6b26b] }; },
};

function makeCat(kind) {
  const coat = COATS[kind]();
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.7, ...o });
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 14).scale(0.85, 0.75, 1.4), std(coat.body));
  torso.position.y = 0.3;
  torso.castShadow = true;
  body.add(torso);
  const head = new THREE.Group();
  head.position.set(0, 0.5, 0.3);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 14).scale(1.05, 0.95, 1), std(coat.head));
  skull.castShadow = true;
  head.add(skull);
  [-1, 1].forEach((sd) => {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.13, 4), std({ color: coat.ear }));
    ear.position.set(sd * 0.09, 0.15, -0.01); ear.rotation.z = -sd * 0.25;
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.08, 4), std({ color: 0xffb3c1 }));
    inner.position.set(0, -0.01, 0.02);
    ear.add(inner);
    head.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), std(coat.eyeGlow ? { color: coat.eye, emissive: coat.eye, emissiveIntensity: 0.8 } : { color: coat.eye, roughness: 0.2 }));
    eye.position.set(sd * 0.07, 0.03, 0.145);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6).scale(0.5, 1.2, 0.5), std({ color: 0x050505 }));
    pupil.position.z = 0.025;
    eye.add(pupil);
    head.add(eye);
    for (let k = -1; k <= 1; k += 2) {
      const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.16, 3), std({ color: 0xffffff }));
      wh.rotation.z = Math.PI / 2 + k * 0.15; wh.position.set(sd * 0.1, -0.03, 0.14);
      head.add(wh);
    }
  });
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), std({ color: 0xff8fa3 }));
  nose.position.set(0, -0.015, 0.17);
  head.add(nose);
  body.add(head);
  const legs = [[-0.1, 0.18], [0.1, 0.18], [-0.1, -0.2], [0.1, -0.2]].map(([x, z], i) => {
    const pv = new THREE.Group();
    pv.position.set(x, 0.22, z);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.14, 4, 6), std({ color: coat.legs[i] }));
    leg.position.y = -0.12;
    leg.castShadow = true;
    pv.add(leg);
    body.add(pv);
    return pv;
  });
  const tail = new THREE.Group();
  tail.position.set(0, 0.36, -0.3);
  let parent = tail;
  const segs = [];
  for (let k = 0; k < 6; k++) {
    const sg = new THREE.Group();
    sg.position.set(0, k === 0 ? 0 : 0.07, k === 0 ? 0 : -0.02);
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.045 - k * 0.003, 8, 6), std({ color: k === 5 ? coat.tailTip : coat.tail }));
    sg.add(m);
    parent.add(sg);
    parent = sg;
    segs.push(sg);
  }
  body.add(tail);
  return { root, body, head, legs, segs };
}

// ---------- Animated model cats (Quaternius, CC0), recoloured per coat ----------
const COAT_ID = { cow: 0, black: 1, orange: 2 };
function coatMaterial(base, kind) {
  const m = base.clone();
  m.roughness = kind === 'black' ? 0.45 : 0.8;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uCoat = { value: COAT_ID[kind] };
    sh.vertexShader = 'varying vec3 vObj;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vObj = position;');
    sh.fragmentShader = 'uniform int uCoat;\nvarying vec3 vObj;\nfloat gEye = 0.0;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 bc = diffuseColor.rgb;
          float L = dot(bc, vec3(0.2126, 0.7152, 0.0722));
          float mx = max(bc.r, max(bc.g, bc.b)), mn = min(bc.r, min(bc.g, bc.b));
          float sat = mx > 0.0001 ? (mx - mn) / mx : 0.0;
          gEye = (L < 0.006) ? 1.0 : 0.0;
          if (sat < 0.25 && L >= 0.006) {
            bool fur = L < 0.3;
            vec3 p = vObj;
            if (uCoat == 0) {
              float n = sin(p.x * 3.3 + 1.3) * sin(p.z * 2.4 + 0.4) + sin(p.y * 2.9 + p.z * 1.7) * 0.6 + sin(p.x * 5.3 - p.y * 4.1) * 0.3;
              diffuseColor.rgb = (fur && n > 0.35) ? vec3(0.012) : vec3(0.86, 0.84, 0.8);
            } else if (uCoat == 1) {
              diffuseColor.rgb = fur ? vec3(0.008, 0.008, 0.011) : vec3(0.03, 0.03, 0.035);
            } else {
              float st = smoothstep(0.25, 0.65, sin(p.z * 9.0 + sin(p.x * 4.0) * 0.8 + p.y * 2.0) * 0.5 + 0.5);
              diffuseColor.rgb = fur ? mix(vec3(0.95, 0.36, 0.07), vec3(0.55, 0.15, 0.02), st) : vec3(1.0, 0.8, 0.58);
            }
          }
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uCoat == 1) totalEmissiveRadiance += gEye * vec3(0.55, 0.7, 0.05);`);
  };
  m.customProgramCacheKey = () => 'coat' + kind;
  return m;
}

function modelCat(gltf, kind) {
  const root = new THREE.Group();
  const inner = cloneSkinned(gltf.scene);
  inner.scale.setScalar(0.36);
  inner.traverse((o) => {
    if (o.isMesh) { o.material = coatMaterial(o.material, kind); o.castShadow = true; o.frustumCulled = false; }
  });
  root.add(inner);
  const mixer = new THREE.AnimationMixer(inner);
  const clip = (name) => gltf.animations.find((a) => a.name.endsWith('|' + name));
  const actions = {};
  ['Idle', 'Idle_Eating', 'Walk', 'Run', 'Jump_Loop', 'Headbutt'].forEach((n) => { const c = clip(n); if (c) actions[n] = mixer.clipAction(c); });
  if (actions.Headbutt) { actions.Headbutt.setLoop(THREE.LoopOnce, 1); actions.Headbutt.clampWhenFinished = false; }
  let current = null;
  const play = (name, fade = 0.25) => {
    const a = actions[name];
    if (!a || current === a) return;
    a.reset().fadeIn(fade).play();
    if (current) current.fadeOut(fade);
    current = a;
  };
  play('Idle', 0);
  return { root, inner, mixer, actions, play, model: true };
}

function nameTag(text) {
  const g = document.createElement('canvas').getContext('2d');
  const font = '800 44px Nunito, Cairo, system-ui, sans-serif';
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 56;
  g.canvas.width = w; g.canvas.height = 76;
  g.font = font;
  g.fillStyle = 'rgba(30,8,22,.72)';
  g.beginPath(); g.roundRect(2, 4, w - 4, 68, 34); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2, 40);
  const t = new THREE.CanvasTexture(g.canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  const h = 0.24;
  sp.scale.set((h * w) / 76, h, 1);
  return sp;
}

export function createCats(scene, kinds = ['cow', 'black', 'orange'], gltf = null, physics = null) {
  // Each cat keeps a slot around her and has its own personality.
  const slots = [[-0.9, -1.0], [0.9, -1.1], [0, -1.8]];
  const temper = [{ speed: 6.5, hop: 0.06, lazy: 0.4, play: 0.5 }, { speed: 8.5, hop: 0.04, lazy: 0.1, play: 0.8 }, { speed: 7.5, hop: 0.12, lazy: 0, play: 1 }];
  const cats = kinds.map((k, i) => {
    const c = gltf ? modelCat(gltf, k) : makeCat(k);
    c.root.position.set(slots[i][0], 0, slots[i][1] - 1);
    scene.add(c.root);
    const pb = physics ? physics.addCat() : null;
    return { ...c, kind: k, tag: null, come: 0, gatherAt: null, slot: slots[i], t: temper[i], pb, vel: new THREE.Vector3(), phase: Math.random() * 6, heading: 0, vy: 0, y: 0, sit: 0, wait: 0, ph2: Math.random() * 6, chase: null, chaseT: 0, bat: 0, eatT: 0 };
  });
  const tmp = new THREE.Vector3();
  const turn = (c, target, k) => { let d = target - c.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); c.heading += d * k; };
  return {
    cats,
    setNames(names) {
      cats.forEach((c, i) => {
        if (c.tag) { c.root.remove(c.tag); c.tag.material.map.dispose(); c.tag.material.dispose(); }
        c.tag = nameTag(names[i] || '');
        c.tag.position.y = c.model ? 0.98 : 0.95;
        c.root.add(c.tag);
      });
    },
    // Tap a cat: it comes running to her.
    call(i) { const c = cats[i]; if (!c) return; c.come = 3; c.chase = null; c.hopIn = 0; },
    // Petting: the cat stops, sits and looks up at her for a moment.
    pet(i) { const c = cats[i]; if (!c) return; c.petT = 2.5; c.chase = null; c.come = 0; },
    // Hide and seek: each cat runs to its hiding spot and waits there quietly.
    hideAt(spots) { cats.forEach((c, i) => { c.hideSpot = spots ? spots[i].clone() : null; c.chase = null; c.come = 0; if (c.tag) c.tag.visible = !spots; }); },
    unhide(i) { const c = cats[i]; if (!c) return; c.hideSpot = null; c.come = 2.5; c.hopIn = 0; if (c.tag) c.tag.visible = true; },
    gather(point) { cats.forEach((c, i) => { c.gatherAt = point ? point.clone().add(new THREE.Vector3(Math.cos(i * 2.1 + 0.6) * 1.3, 0, Math.sin(i * 2.1 + 0.6) * 1.3)) : null; c.chase = null; }); },
    celebrate() { cats.forEach((c, i) => { c.hopIn = i * 0.18; c.chase = null; }); },
    reset(at) { cats.forEach((c) => { c.root.position.set(at.x + c.slot[0], 0, at.z + c.slot[1]); c.vel.set(0, 0, 0); c.y = 0; c.vy = 0; c.hopIn = null; c.chase = null; c.gatherAt = null; c.come = 0; }); },
    // yarn: [{ body, mesh }] dynamic balls the cats like to chase when she rests.
    update(dt, time, her, heading, herSpeed, idleTime, colliders, yarn = []) {
      cats.forEach((c, i) => {
        const sh = Math.sin(heading), ch = Math.cos(heading);
        const sx = c.slot[0], sz = c.slot[1];
        tmp.set(her.x + sx * ch + sz * sh, 0, her.z - sx * sh + sz * ch);
        // Playtime: while she rests, cats go after the nearest yarn ball.
        if (!c.chase && !c.gatherAt && !c.hideSpot && c.come === 0 && idleTime > 2.5 + i * 0.7 && yarn.length && Math.random() < dt * c.t.play) {
          let best = null, bd = 12;
          yarn.forEach((y) => { const p = y.body.translation(); const d = Math.hypot(p.x - c.root.position.x, p.z - c.root.position.z); if (d < bd) { bd = d; best = y; } });
          if (best) { c.chase = best; c.chaseT = 6 + Math.random() * 4; }
        }
        c.come = Math.max(0, c.come - dt);
        c.petT = Math.max(0, (c.petT || 0) - dt);
        if (c.hideSpot) tmp.copy(c.hideSpot);
        else if (c.petT > 0) tmp.copy(c.root.position);
        else if (c.gatherAt) tmp.copy(c.gatherAt);
        else if (c.come > 0) { tmp.set(her.x, 0, her.z); if (Math.hypot(her.x - c.root.position.x, her.z - c.root.position.z) < 0.9) c.come = 0; }
        else if (c.chase) {
          c.chaseT -= dt;
          const p = c.chase.body.translation();
          if (herSpeed > 1.5 || c.chaseT <= 0 || Math.hypot(p.x - her.x, p.z - her.z) > 14) c.chase = null;
          else tmp.set(p.x, 0, p.z);
        }
        const dx = tmp.x - c.root.position.x, dz = tmp.z - c.root.position.z, d = Math.hypot(dx, dz);
        const lagging = d > 6;
        const stop = c.chase ? 0.45 : 0.35;
        const want = d > stop ? Math.min(c.t.speed * (lagging || c.come > 0 || c.hideSpot ? 1.4 : 1) * (c.chase ? 0.8 : 1), d * 3) : 0;
        const ax = d > 1e-3 ? (dx / d) * want : 0, az = d > 1e-3 ? (dz / d) * want : 0;
        const k = Math.min(1, dt * (6 - c.t.lazy * 4));
        c.vel.x += (ax - c.vel.x) * k;
        c.vel.z += (az - c.vel.z) * k;
        c.root.position.x += c.vel.x * dt;
        c.root.position.z += c.vel.z * dt;
        for (const [x, z, r] of colliders) {
          if (r <= 0) continue;
          const ex = c.root.position.x - x, ez = c.root.position.z - z, ed = Math.hypot(ex, ez), min = r + 0.25;
          if (ed < min && ed > 1e-4) { c.root.position.x = x + (ex / ed) * min; c.root.position.z = z + (ez / ed) * min; }
        }
        if (d > 25 && !c.chase && !c.gatherAt && !c.hideSpot) c.root.position.set(tmp.x, 0, tmp.z); // catch up if left far behind
        // Bat the yarn when close.
        c.bat = Math.max(0, c.bat - dt);
        if (c.chase && d < 0.6 && c.bat === 0) {
          const a = c.heading + (Math.random() - 0.5) * 1.6;
          c.chase.body.applyImpulse({ x: Math.sin(a) * 0.9, y: 0.6, z: Math.cos(a) * 0.9 }, true);
          c.bat = 0.9 + Math.random() * 0.8;
          if (c.model) c.play('Headbutt', 0.1);
          c.onBat?.();
        }
        const sp = Math.hypot(c.vel.x, c.vel.z);
        if (sp > 0.3) turn(c, Math.atan2(c.vel.x, c.vel.z), Math.min(1, dt * 10));
        else {
          const look = c.petT > 0 ? her : c.hideSpot ? her : c.chase ? c.chase.body.translation() : c.gatherAt ? c.gatherAt.clone().sub(new THREE.Vector3(Math.cos(i * 2.1 + 0.6), 0, Math.sin(i * 2.1 + 0.6))) : her;
          turn(c, Math.atan2(look.x - c.root.position.x, look.z - c.root.position.z), Math.min(1, dt * 3));
        }
        c.root.rotation.y = c.heading;
        // A pending happy hop (from celebrate/call); only launches from the ground.
        if (c.hopIn != null) { c.hopIn -= dt; if (c.hopIn <= 0 && c.y === 0) { c.vy = 4.5; c.hopIn = null; } }
        if (c.vy > 0 || c.y > 0) {
          c.y += c.vy * dt; c.vy -= 16 * dt;
          if (c.y <= 0) { c.y = 0; c.vy = 0; }
        }
        const sn = Math.min(1, sp / 6);
        if (c.model) {
          // Animation states from the model's own clips.
          c.root.position.y = c.y;
          const batting = c.actions.Headbutt && c.actions.Headbutt.isRunning() && c.bat > 0.5;
          if (!batting) {
            if (c.y > 0.02) c.play('Jump_Loop', 0.1);
            else if (sp > 3.6) { c.play('Run'); c.actions.Run.timeScale = 0.6 + sp / 8; }
            else if (sp > 0.3) { c.play('Walk'); c.actions.Walk.timeScale = 0.5 + sp / 2.5; }
            else {
              c.eatT -= dt;
              if (c.eatT < -8 - i * 3 && (idleTime > 3 || c.petT > 0 || c.hideSpot)) c.eatT = 3.3;
              c.play(c.eatT > 0 ? 'Idle_Eating' : 'Idle', 0.4);
            }
          }
          c.mixer.update(dt);
        } else {
          c.phase += dt * (8 + 10 * sn) * (sp > 0.3 ? 1 : 0);
          c.root.position.y = c.y + Math.abs(Math.sin(c.phase)) * c.t.hop * sn;
          c.legs.forEach((lg, j) => (lg.rotation.x = Math.sin(c.phase + (j % 2 ? Math.PI : 0) + (j > 1 ? Math.PI / 2 : 0)) * 0.9 * sn));
          const sitT = idleTime > 1.5 + i * 0.4 && sp < 0.3 && !c.chase ? 1 : 0;
          c.sit += (sitT - c.sit) * Math.min(1, dt * 4);
          c.body.rotation.x = -0.45 * c.sit;
          c.body.position.y = -0.06 * c.sit;
          c.legs[0].rotation.x += 0.45 * c.sit; c.legs[1].rotation.x += 0.45 * c.sit;
          c.legs[2].rotation.x -= 1.1 * c.sit; c.legs[3].rotation.x -= 1.1 * c.sit;
          c.head.rotation.x = 0.4 * c.sit + Math.sin(time * 0.8 + c.ph2) * 0.08;
          c.head.rotation.z = Math.sin(time * 0.5 + c.ph2) * 0.12 * c.sit;
          c.segs.forEach((sg, j) => {
            sg.rotation.x = -0.25 - sn * 0.15 + (j === 0 ? -0.5 : 0);
            sg.rotation.z = Math.sin(time * (2.5 + 3 * c.sit) - j * 0.6 + c.ph2) * (0.12 + 0.12 * c.sit);
          });
        }
        if (c.pb) c.pb.setNextKinematicTranslation({ x: c.root.position.x, y: c.root.position.y, z: c.root.position.z });
      });
    },
  };
}

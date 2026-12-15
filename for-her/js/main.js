import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect, VignetteEffect, ToneMappingEffect, ToneMappingMode, SMAAEffect, SMAAPreset, GodRaysEffect, NormalPass, SSAOEffect, DepthOfFieldEffect, BrightnessContrastEffect, HueSaturationEffect } from 'postprocessing';
import { CONFIG } from './config.js';
import { STRINGS, LOCALES } from './i18n.js';
import { PHRASES } from './phrases.js';
import { createFlower } from './flower.js';
import { sfx } from './audio.js';

const $ = (s) => document.querySelector(s);
const pick = (v, lang) => (v == null ? '' : typeof v === 'string' ? v : v[lang] ?? v.en ?? '');
const touch = matchMedia('(pointer: coarse)').matches;
// Phones and small or older machines get a lighter graphics setting.
const lite = touch || Math.min(screen.width, screen.height) < 700 || (navigator.hardwareConcurrency || 4) <= 4;

let lang = CONFIG.defaultLanguage || 'en';
try { lang = localStorage.getItem('gift-lang') || lang; } catch {}
if (!STRINGS[lang]) lang = 'en';
const t = (key, vars = {}) => (STRINGS[lang][key] || STRINGS.en[key]).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
const num = (n) => n.toLocaleString(LOCALES[lang]);

$('#loading p').textContent = t('loading');
// Wait briefly for the pretty fonts, but never hold the page hostage to a slow font server.
await Promise.race([document.fonts.ready.catch(() => {}), new Promise((r) => setTimeout(r, 1200))]);

// ---------- Renderer & post-processing ----------
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, lite ? 1.5 : 2));
renderer.toneMapping = THREE.NoToneMapping; // tone mapping happens in the effect chain
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const messages = CONFIG.messages || [];
const flower = createFlower(renderer, { onBloom: () => sfx.chime() });
// The garden (physics engine, cat model, lighting) is big, so it loads in the background
// after the home screen is already showing.
let garden = null;

// Cinematic effects (pmndrs postprocessing): effects are merged into as few passes as possible.
// Computers also get ambient occlusion and depth of field; phones keep the lighter chain.
const dofTarget = new THREE.Vector3();
function composerFor(scene, camera, { bloom, threshold, rays, ao, dof }) {
  const c = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType });
  c.addPass(new RenderPass(scene, camera));
  const fx = [];
  if (ao && !lite) {
    const normals = new NormalPass(scene, camera);
    c.addPass(normals);
    fx.push(new SSAOEffect(camera, normals.texture, { samples: 12, rings: 4, worldDistanceThreshold: 18, worldDistanceFalloff: 4, worldProximityThreshold: 0.5, worldProximityFalloff: 0.4, luminanceInfluence: 0.6, radius: 0.08, intensity: 2.2, resolutionScale: 0.5, color: new THREE.Color(0x1a1020) }));
  }
  if (rays) fx.push(new GodRaysEffect(camera, rays, { density: 0.94, decay: 0.92, weight: 0.2, exposure: 0.24, samples: lite ? 30 : 60, clampMax: 1, resolutionScale: 0.5, blur: true }));
  fx.push(new BloomEffect({ mipmapBlur: true, intensity: bloom, luminanceThreshold: threshold, luminanceSmoothing: 0.25, radius: 0.7 }));
  c.addPass(new EffectPass(camera, ...fx));
  if (dof && !lite) {
    const d = new DepthOfFieldEffect(camera, { worldFocusRange: 9, bokehScale: 2.2, resolutionScale: 0.5 });
    d.target = dofTarget;
    c.addPass(new EffectPass(camera, d));
  }
  c.addPass(new EffectPass(camera,
    new BrightnessContrastEffect({ contrast: 0.06 }),
    new HueSaturationEffect({ saturation: 0.06 }),
    new VignetteEffect({ offset: 0.28, darkness: 0.5 }),
    new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })));
  if (!lite) c.addPass(new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.MEDIUM })));
  return c;
}
const flowerFX = composerFor(flower.scene, flower.camera, { bloom: 0.85, threshold: 0.55 });
let gardenFX = null;

let gardenProgress = 0, wantGarden = false;
const setGardenBtn = () => {
  const b = $('#goGarden');
  if (garden) { b.textContent = t('garden'); b.classList.remove('loading'); b.style.removeProperty('--p'); }
  else { b.textContent = `${t('garden')} · ${num(Math.round(gardenProgress * 100))}%`; b.classList.add('loading'); b.style.setProperty('--p', `${Math.round(gardenProgress * 100)}%`); }
};
async function loadGarden() {
  const steps = 5;
  let done = 0;
  const tick = (x) => { done++; gardenProgress = Math.min(0.99, done / steps); setGardenBtn(); return x; };
  const [{ createGarden }, { createPhysics }, { GLTFLoader }, { MeshoptDecoder }, { HDRLoader }] = await Promise.all([
    import('./garden.js'), import('./physics.js'),
    import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js'), import('three/addons/loaders/HDRLoader.js'),
  ]).then(tick);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const [physics, catModel, sunsetHDR] = await Promise.all([
    createPhysics().then(tick),
    loader.loadAsync('models/cat.glb').catch((e) => { console.warn('Cat model failed to load, using built-in cats', e); return null; }).then(tick),
    new HDRLoader().loadAsync('textures/sunset_env.hdr').catch(() => null).then(tick),
  ]);
  const g = createGarden(renderer, {
    count: messages.length,
    lite,
    physics,
    catModel,
    you: CONFIG.you,
    her: CONFIG.her,
    story: CONFIG.story || [],
    onStory: (i) => showStory(i),
    onFind: (i) => { saveProgress(); setTimeout(() => showCard(i), 650); },
    onEvent: (type, n) => {
      const catName = (k) => pick(CONFIG.cats?.[['cow', 'black', 'orange'][k]], lang);
      const text = { gate: () => t('gateOpen'), island: () => t('island'), meet: () => t('meet'), hide: () => t('hide'), allCats: () => t('allCats'),
        foundCat: () => t('foundCat', { name: catName(n) }), pet: () => t('pet', { name: catName(n) }), rain: () => t('rain'), rainbow: () => t('rainbow') }[type];
      gameToast(text ? text() : t('gateNeed', { n: num(n) }));
      if (navigator.vibrate && ['gate', 'foundCat', 'allCats', 'pet'].includes(type)) navigator.vibrate(30);
    },
    onHeart: (n, total) => { saveProgress(); $('#heartCount').textContent = `♥ ${num(n)} / ${num(total)}`; $('#heartCount').classList.remove('bump'); void $('#heartCount').offsetWidth; $('#heartCount').classList.add('bump'); },
  });
  // Image-based lighting from a real sunset photo (HDR), so materials pick up natural light.
  if (sunsetHDR) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    g.setEnvironment(pmrem.fromEquirectangular(sunsetHDR).texture);
    sunsetHDR.dispose();
    pmrem.dispose();
  }
  gardenFX = composerFor(g.scene, g.camera, { bloom: 0.8, threshold: 0.82, rays: g.sunMesh, ao: true, dof: true });
  try {
    const saved = JSON.parse(localStorage.getItem('gift-progress') || 'null');
    if (saved) g.restore(saved);
  } catch {}
  // Compile the garden's shaders ahead of time so entering it doesn't stutter.
  try { await renderer.compileAsync(g.scene, g.camera); } catch {}
  garden = g;
  window.__gift.garden = g;
  resize();
  applyLang();
  setGardenBtn();
  if (wantGarden) go('garden');
}

// ---------- Language ----------
function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.querySelectorAll('[data-t]').forEach((el) => (el.textContent = t(el.dataset.t)));
  document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  const name = pick(CONFIG.herName, lang);
  $('#title').textContent = t('title', { name });
  document.title = t('title', { name });
  flower.setName(name);
  $('#hint').textContent = `${t('hint', { n: num(messages.length) })} ${touch ? t('touch') : t('keys')}`;
  if (garden) {
    garden.setCatNames(['cow', 'black', 'orange'].map((k) => pick(CONFIG.cats?.[k], lang)));
    $('#heartCount').textContent = `♥ ${num(garden.heartsGot())} / ${num(garden.heartsTotal)}`;
    updateProgress();
  }
  setGardenBtn();
  lastShown = -1;
  if (!$('#card').hidden) $('#cardText').textContent = pick(messages[openCard], lang);
  if (!$('#letter').hidden) fillLetter();
}
document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => {
  lang = b.dataset.lang;
  try { localStorage.setItem('gift-lang', lang); } catch {}
  applyLang();
}));

// ---------- Sound ----------
let audio = null, soundOn = true;
if (CONFIG.music) {
  audio = new Audio(CONFIG.music);
  audio.loop = true;
  audio.volume = 0.55;
  audio.addEventListener('error', () => { audio = null; });
  audio.load();
}
const startSound = () => { sfx.unlock(); if (audio && soundOn && audio.paused) audio.play().catch(() => {}); };
$('#musicBtn').addEventListener('click', () => {
  soundOn = !soundOn;
  sfx.on = soundOn;
  $('#musicBtn').classList.toggle('off', !soundOn);
  $('#musicBtn').setAttribute('aria-pressed', String(soundOn));
  if (audio) soundOn ? audio.play().catch(() => {}) : audio.pause();
});

// ---------- Modes with a soft fade between scenes ----------
let mode = 'home';
let lastShown = -1;
let hintTimer;
let gardenStarted = false;
function setMode(m) {
  mode = m;
  document.body.dataset.mode = m;
  $('#home').hidden = m !== 'home';
  $('#homeBtn').hidden = m === 'home';
  $('#gardenHud').hidden = m !== 'garden';
  $('#flowerHud').hidden = m !== 'flower';
  $('#toast').hidden = true;
  $('#photoBtn').hidden = m === 'home';
  if (photoOn) setPhoto(false);
  flower.controls.enabled = m === 'flower';
  if (m === 'garden') {
    $('#gardenHud').hidden = false;
    garden.enter(!gardenStarted);
    // Returning after finding every flower: he is waiting for her again.
    if (garden.foundCount() === messages.length && !garden.meeting()) setTimeout(() => garden.startMeet(showLetter), 1200);
    gardenStarted = true;
    $('#hint').classList.remove('gone');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => $('#hint').classList.add('gone'), 8000);
  } else {
    garden?.exit();
  }
}
function go(m, before) {
  const f = $('#fade');
  f.classList.add('on');
  setTimeout(() => { before?.(); setMode(m); requestAnimationFrame(() => f.classList.remove('on')); }, 450);
}
$('#goGarden').addEventListener('click', () => { startSound(); if (garden) go('garden'); else wantGarden = true; });
$('#goFlower').addEventListener('click', () => { startSound(); go('flower', () => flower.restart()); });
$('#homeBtn').addEventListener('click', () => go('home'));

// ---------- Garden cards, finale and letter ----------
function updateProgress() {
  const f = garden.foundCount(), n = messages.length;
  $('#progressText').textContent = t('found', { f: num(f), n: num(n) });
  $('#dots').innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i < f ? 'on' : ''}"></i>`).join('');
}
let openCard = 0;
function showCard(i) {
  openCard = i;
  updateProgress();
  const msg = messages[i] || {};
  const img = $('#cardImg');
  $('#cardPhoto').hidden = !msg.photo;
  if (msg.photo) { img.onerror = () => ($('#cardPhoto').hidden = true); img.src = msg.photo; }
  $('#cardText').textContent = pick(msg, lang);
  $('#cardNum').textContent = `${num(i + 1)} / ${num(messages.length)}`;
  $('#card').hidden = false;
}
$('#cardNext').addEventListener('click', () => {
  $('#card').hidden = true;
  if (storyOpen) { storyOpen = false; saveProgress(); garden.resume(); return; }
  if (garden.foundCount() === messages.length) garden.startMeet(showLetter);
  else garden.resume();
});
function showStory(i) {
  const st = (CONFIG.story || [])[i] || {};
  const img = $('#cardImg');
  $('#cardPhoto').hidden = !st.photo;
  if (st.photo) { img.onerror = () => ($('#cardPhoto').hidden = true); img.src = st.photo; }
  $('#cardText').textContent = pick(st, lang);
  $('#cardNum').textContent = `${t('story')} · ${num(i + 1)} / ${num(CONFIG.story.length)}${st.date ? ' · ' + st.date : ''}`;
  storyOpen = true;
  $('#card').hidden = false;
}
let storyOpen = false;
function showLetter() {
  $('#gardenHud').hidden = true;
  fillLetter();
  $('#letter').hidden = false;
  try { localStorage.setItem('gift-letter', '1'); } catch {}
}
function fillLetter() {
  $('#letterText').textContent = pick(CONFIG.letter, lang);
  $('#letterFrom').textContent = pick(CONFIG.from, lang);
}
$('#letterFlower').addEventListener('click', () => {
  $('#letter').hidden = true;
  go('flower', () => flower.restart());
});
$('#letterAgain').addEventListener('click', () => {
  $('#letter').hidden = true;
  garden.reset();
  try { localStorage.removeItem('gift-progress'); localStorage.removeItem('gift-letter'); } catch {}
  updateProgress();
  $('#heartCount').textContent = `♥ ${num(0)} / ${num(garden.heartsTotal)}`;
  gardenStarted = false;
  go('garden');
});

// ---------- Joystick & jump ----------
const joy = $('#joy'), knob = $('#knob');
let joyId = null;
const moveJoy = (ev) => {
  const r = joy.getBoundingClientRect();
  let x = ev.clientX - (r.left + r.width / 2), y = ev.clientY - (r.top + r.height / 2);
  const max = r.width / 2 - 8, d = Math.hypot(x, y);
  if (d > max) { x *= max / d; y *= max / d; }
  knob.style.transform = `translate(${x}px, ${y}px)`;
  garden?.setJoystick(x / max, y / max);
};
const startJoy = (ev, el) => { ev.preventDefault(); joyId = ev.pointerId; el.setPointerCapture(joyId); joy.classList.add('held'); moveJoy(ev); };
joy.addEventListener('pointerdown', (ev) => startJoy(ev, joy));
// Floating joystick: touch anywhere in the lower corner and the stick appears under her thumb.
const zone = $('#joyZone');
zone.addEventListener('pointerdown', (ev) => {
  const r = joy.getBoundingClientRect();
  joy.classList.add('floating');
  joy.style.left = `${ev.clientX - r.width / 2}px`; joy.style.right = 'auto';
  joy.style.top = `${ev.clientY - r.height / 2}px`; joy.style.bottom = 'auto';
  startJoy(ev, zone);
});
const endJoy = () => {
  joyId = null; joy.classList.remove('held', 'floating'); knob.style.transform = '';
  ['left', 'right', 'top', 'bottom'].forEach((k) => joy.style.removeProperty(k));
  garden?.setJoystick(0, 0);
};
[joy, zone].forEach((el) => {
  el.addEventListener('pointermove', (ev) => ev.pointerId === joyId && moveJoy(ev));
  el.addEventListener('pointerup', endJoy);
  el.addEventListener('pointercancel', endJoy);
});
$('#guideBtn').addEventListener('click', () => { startSound(); garden?.guide(); });
$('#hideBtn').addEventListener('click', () => { startSound(); garden?.hideAndSeek(); });

// ---------- Photo mode ----------
let photoOn = false, photoBlob = null;
function setPhoto(on) {
  photoOn = on;
  document.body.dataset.photo = on ? '1' : '';
  $('#photoUI').hidden = !on;
  if (mode === 'garden') garden?.setPhoto(on);
}
$('#photoBtn').addEventListener('click', () => setPhoto(true));
$('#photoClose').addEventListener('click', () => setPhoto(false));
$('#shutter').addEventListener('click', () => {
  // Take the picture at full sharpness even if quality was lowered for speed.
  const prBefore = renderer.getPixelRatio();
  if (prBefore < maxPR) { renderer.setPixelRatio(maxPR); resize(); }
  frame(0); // render, then read the picture before the browser clears it
  canvas.toBlob((b) => {
    if (!b) return;
    photoBlob = b;
    $('#photoImg').src = URL.createObjectURL(b);
    $('#photoPreview').hidden = false;
  }, 'image/jpeg', 0.92);
  if (prBefore < maxPR) { renderer.setPixelRatio(prBefore); resize(); }
  const fl = document.createElement('div'); fl.className = 'flash'; document.body.appendChild(fl); setTimeout(() => fl.remove(), 500);
  sfx.tone(1800, 0, 0.08, 'square', 0.05);
});
$('#photoSave').addEventListener('click', async () => {
  if (!photoBlob) return;
  const file = new File([photoBlob], `for-vladislava-${Date.now()}.jpg`, { type: 'image/jpeg' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
  } catch {}
  const a = document.createElement('a');
  a.href = URL.createObjectURL(photoBlob); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
});
$('#photoDone').addEventListener('click', () => { $('#photoPreview').hidden = true; });
$('#jumpBtn').addEventListener('pointerdown', (ev) => { ev.preventDefault(); $('#jumpBtn').setPointerCapture(ev.pointerId); garden?.jump(true); });
['pointerup', 'pointercancel'].forEach((e) => $('#jumpBtn').addEventListener(e, () => garden?.jump(false)));
let gToastTimer;
function gameToast(text) {
  const el = $('#gtoast');
  el.textContent = text;
  el.hidden = false;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(gToastTimer);
  gToastTimer = setTimeout(() => (el.hidden = true), 3200);
}

// ---------- Tap a word on the flower ----------
let down = null, toastTimer;
canvas.addEventListener('pointerdown', (ev) => (down = [ev.clientX, ev.clientY]));
canvas.addEventListener('pointerup', (ev) => {
  if (mode !== 'flower' || !down || Math.hypot(ev.clientX - down[0], ev.clientY - down[1]) > 6) return;
  const ndc = new THREE.Vector2((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
  const hit = flower.pick(ndc);
  if (!hit) return;
  if (hit[2]) flower.burstAt(hit[2]);
  sfx.pop(Math.floor(Math.random() * 8));
  const toast = $('#toast');
  toast.replaceChildren(document.createTextNode(hit[1]), Object.assign(document.createElement('small'), { textContent: hit[0] }));
  toast.hidden = false;
  toast.classList.remove('show'); void toast.offsetWidth; toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.hidden = true), 2600);
});

// ---------- Saved progress (stays on her phone) ----------
function saveProgress() {
  try { if (garden) localStorage.setItem('gift-progress', JSON.stringify(garden.getState())); } catch {}
}

// ---------- Installable app (home screen, works offline) ----------
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
let installEvt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('#installBtn').hidden = false; });
$('#installBtn').addEventListener('click', async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; $('#installBtn').hidden = true; });

// ---------- Resize & loop ----------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  flowerFX.setSize(w, h);
  gardenFX?.setSize(w, h);
  flower.resize(w, h);
  garden?.resize(w, h);
}
addEventListener('resize', resize);
resize();
applyLang();

let last = performance.now();
// Adaptive quality: if her phone can't keep up, lower the render resolution a little (and raise it back when it can).
const maxPR = Math.min(devicePixelRatio, lite ? 1.5 : 2);
let fpsT = 0, fpsN = 0, prNow = maxPR;
let adaptOff = false;
function adapt(dt) {
  if (adaptOff || document.hidden || dt <= 0) return;
  fpsT += dt; fpsN++;
  if (fpsT < 2) return;
  const fps = fpsN / fpsT;
  fpsT = 0; fpsN = 0;
  let next = prNow;
  if (fps < 40 && prNow > 0.75) next = Math.max(0.75, prNow - 0.25);
  else if (fps > 57 && prNow < maxPR) next = Math.min(maxPR, prNow + 0.25);
  if (next !== prNow) { prNow = next; renderer.setPixelRatio(prNow); resize(); }
}
function frame(dt) {
  adapt(dt);
  if (mode === 'garden' && garden) {
    garden.update(dt);
    dofTarget.copy(garden.rig.position).y += 1;
    gardenFX.render(dt);
  } else {
    flower.update(dt);
    flowerFX.render(dt);
    if (mode === 'flower') {
      const s = flower.shown();
      if (s !== lastShown) { lastShown = s; $('#caption').textContent = t('caption', { n: num(s), l: num(PHRASES.length) }); }
    }
  }
}
renderer.setAnimationLoop((now) => { const t = now ?? performance.now(); const dt = Math.min((t - last) / 1000, 0.05); last = t; frame(Math.max(0, dt)); });
document.addEventListener('visibilitychange', () => { if (audio && soundOn && gardenStarted) document.hidden ? audio.pause() : audio.play().catch(() => {}); });

$('#loading').classList.add('done');
setTimeout(() => ($('#loading').hidden = true), 800);
setMode('home');

// Test hook: lets a script step frames and reach the scenes.
window.__gift = { flower, garden, setMode, frame, renderer, showLetter: () => showLetter(), lockPixelRatio: (pr) => { adaptOff = true; renderer.setPixelRatio(pr); resize(); } };
loadGarden().catch((e) => { window.__gerr = String(e && e.stack || e); console.error('Garden failed to load', e); $('#goGarden').textContent = t('garden') + ' ⚠'; });

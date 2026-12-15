import * as THREE from 'three';
import * as Q from 'three.quarks';

export function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const dotTexture = () => canvasTex(64, 64, (g) => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.35, 'rgba(255,255,255,.55)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
}, false);

function heartPath(g, cx, cy, s) {
  g.beginPath();
  g.moveTo(cx, cy + 0.42 * s);
  g.bezierCurveTo(cx - 0.95 * s, cy - 0.15 * s, cx - 0.48 * s, cy - 0.85 * s, cx, cy - 0.38 * s);
  g.bezierCurveTo(cx + 0.48 * s, cy - 0.85 * s, cx + 0.95 * s, cy - 0.15 * s, cx, cy + 0.42 * s);
}

export const heartTexture = (color = '#ff4f8b') => canvasTex(128, 128, (g) => {
  g.shadowColor = '#ff9ec0'; g.shadowBlur = 16;
  g.fillStyle = color;
  heartPath(g, 64, 64, 56);
  g.fill();
});

// White heart for tinting with vertex colours.
export const whiteHeartTexture = () => canvasTex(64, 64, (g) => {
  g.fillStyle = '#fff';
  heartPath(g, 32, 32, 28);
  g.fill();
}, false);

export function heartGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.45);
  s.bezierCurveTo(-0.35, -0.27, -0.55, -0.05, -0.55, 0.15);
  s.bezierCurveTo(-0.55, 0.42, -0.3, 0.52, -0.2, 0.52);
  s.bezierCurveTo(-0.08, 0.52, 0, 0.42, 0, 0.3);
  s.bezierCurveTo(0, 0.42, 0.08, 0.52, 0.2, 0.52);
  s.bezierCurveTo(0.3, 0.52, 0.55, 0.42, 0.55, 0.15);
  s.bezierCurveTo(0.55, -0.05, 0.35, -0.27, 0, -0.45);
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 3, curveSegments: 12 });
  geo.center();
  return geo;
}

// Particle effects powered by three.quarks: one batched renderer per scene,
// short bursts (hearts, sparkles, fireworks) and looping emitters (trails, auras).
export class Bursts {
  constructor(scene) {
    this.scene = scene;
    this.batch = new Q.BatchedRenderer();
    scene.add(this.batch);
    this.mats = new Map();
  }
  material(map, additive) {
    const key = (map ? map.uuid : 'none') + additive;
    if (!this.mats.has(key)) this.mats.set(key, new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide }));
    return this.mats.get(key);
  }
  colorRange(colors) {
    const cs = colors.map((x) => (x instanceof THREE.Color ? x : new THREE.Color(x)));
    const a = cs[0], b = cs[cs.length > 1 ? 1 : 0];
    return new Q.RandomColor(new Q.Vector4(a.r, a.g, a.b, 1), new Q.Vector4(b.r, b.g, b.b, 1));
  }
  // One-shot burst at a point.
  add(at, { n = 60, colors = [0xff6fa0], speed = 4, up = 2, gravity = 3, size = 0.4, life = 1.8, map, additive = false, stretch = false, spread = 1 }) {
    const coneUp = up > speed * 0.6;
    const sys = new Q.ParticleSystem({
      duration: 0.2,
      looping: false,
      autoDestroy: true,
      worldSpace: true,
      shape: coneUp ? new Q.ConeEmitter({ radius: 0.2, angle: 0.55 * spread }) : new Q.SphereEmitter({ radius: 0.15 }),
      startLife: new Q.IntervalValue(life * 0.55, life),
      startSpeed: new Q.IntervalValue((coneUp ? up : speed) * 0.45, coneUp ? up + speed * 0.4 : speed),
      startSize: new Q.IntervalValue(size * 0.55, size),
      startColor: this.colorRange(colors),
      startRotation: new Q.IntervalValue(-0.6, 0.6),
      emissionOverTime: new Q.ConstantValue(0),
      emissionBursts: [{ time: 0, count: new Q.ConstantValue(n), cycle: 1, interval: 0.01, probability: 1 }],
      material: this.material(map, additive),
      renderMode: stretch ? Q.RenderMode.StretchedBillBoard : Q.RenderMode.BillBoard,
      rendererEmitterSettings: stretch ? { speedFactor: 0.06, lengthFactor: 0 } : undefined,
      behaviors: [
        new Q.ApplyForce(new Q.Vector3(0, -1, 0), new Q.ConstantValue(gravity)),
        new Q.ColorOverLife(new Q.Gradient([[new Q.Vector3(1, 1, 1), 0], [new Q.Vector3(1, 1, 1), 1]], [[1, 0], [1, 0.6], [0, 1]])),
        new Q.SizeOverLife(new Q.PiecewiseBezier([[new Q.Bezier(1, 1, 0.8, 0.2), 0]])),
        new Q.SpeedOverLife(new Q.PiecewiseBezier([[new Q.Bezier(1, 0.7, 0.5, 0.35), 0]])),
      ],
    });
    sys.emitter.position.copy(at);
    if (coneUp) sys.emitter.rotation.x = -Math.PI / 2;
    this.scene.add(sys.emitter);
    this.batch.addSystem(sys);
    return sys;
  }
  // Looping emitter attached to an object (trails, auras).
  loop(parent, { rate = 20, perDistance = 0, colors = [0xffffff], speed = 0.4, size = 0.2, life = 1.2, map, additive = true, radius = 0.3, rise = 0.4, offset = new THREE.Vector3(), stretch = false, fade = true }) {
    const sys = new Q.ParticleSystem({
      duration: 1,
      looping: true,
      worldSpace: true,
      shape: new Q.SphereEmitter({ radius }),
      startLife: new Q.IntervalValue(life * 0.6, life),
      startSpeed: new Q.IntervalValue(speed * 0.3, speed),
      startSize: new Q.IntervalValue(size * 0.5, size),
      startColor: this.colorRange(colors),
      emissionOverTime: new Q.ConstantValue(rate),
      emissionOverDistance: new Q.ConstantValue(perDistance),
      material: this.material(map, additive),
      renderMode: stretch ? Q.RenderMode.StretchedBillBoard : Q.RenderMode.BillBoard,
      rendererEmitterSettings: stretch ? { speedFactor: 0.04, lengthFactor: 0 } : undefined,
      behaviors: [
        new Q.ApplyForce(new Q.Vector3(0, 1, 0), new Q.ConstantValue(rise)),
        new Q.ColorOverLife(new Q.Gradient([[new Q.Vector3(1, 1, 1), 0], [new Q.Vector3(1, 1, 1), 1]], [[0, 0], [1, 0.15], [0, 1]])),
        new Q.SizeOverLife(new Q.PiecewiseBezier([[new Q.Bezier(0.6, 1, 0.8, 0), 0]])),
      ],
    });
    sys.emitter.position.copy(offset);
    parent.add(sys.emitter);
    this.batch.addSystem(sys);
    return sys;
  }
  setRate(sys, rate) { sys.emissionOverTime = new Q.ConstantValue(rate); }
  update(dt) { this.batch.update(dt); }
}

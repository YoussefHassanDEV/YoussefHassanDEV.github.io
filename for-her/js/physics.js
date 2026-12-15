import RAPIER from '@dimforge/rapier3d-compat';

// Rapier world with a kinematic character controller for her,
// static colliders for the garden and dynamic yarn balls to play with.
export async function createPhysics() {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -20, z: 0 });
  const tags = new Map(); // collider handle -> tag object
  // Collision groups: (membership << 16) | filter. Cats only touch yarn, so they never block her.
  const WORLD = 1, HER = 2, CAT = 4, YARN = 8;
  const G = (member, filter) => (member << 16) | filter;
  const G_WORLD = G(WORLD, 0xffff), G_HER = G(HER, WORLD | YARN), G_CAT = G(CAT, YARN), G_YARN = G(YARN, WORLD | HER | CAT | YARN);

  const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const add = (desc, x, y, z, tag) => {
    desc.setTranslation(x, y, z).setCollisionGroups(G_WORLD);
    const c = world.createCollider(desc, fixed);
    if (tag) tags.set(c.handle, tag);
    return c;
  };

  // Flat ground.
  add(RAPIER.ColliderDesc.cuboid(90, 0.5, 90).setFriction(0.9), 0, -0.5, 0);

  const api = {
    RAPIER, world, tags,
    cylinder(x, z, r, h, y0 = 0, tag) { return add(RAPIER.ColliderDesc.cylinder(h / 2, r), x, y0 + h / 2, z, tag); },
    slab(x, z, r, top, thick, tag) { return add(RAPIER.ColliderDesc.cylinder(thick / 2, r).setFriction(1), x, top - thick / 2, z, tag); },
    coneDown(x, z, r, top, h) {
      const d = RAPIER.ColliderDesc.cone(h / 2, r).setRotation({ x: 1, y: 0, z: 0, w: 0 });
      return add(d, x, top - h / 2, z);
    },
    remove(collider) { world.removeCollider(collider, true); },
  };

  // ---- Her: capsule driven by the character controller ----
  const R = 0.3, HALF = 0.42, FOOT = HALF + R; // capsule centre sits FOOT above her feet
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, FOOT + 0.02, 0));
  const capsule = world.createCollider(RAPIER.ColliderDesc.capsule(HALF, R).setFriction(0).setCollisionGroups(G_HER), body);
  const ctl = world.createCharacterController(0.02);
  ctl.enableAutostep(0.32, 0.15, true);
  ctl.enableSnapToGround(0.25);
  ctl.setMaxSlopeClimbAngle((55 * Math.PI) / 180);
  ctl.setMinSlopeSlideAngle((40 * Math.PI) / 180);
  ctl.setApplyImpulsesToDynamicBodies(true);
  ctl.setCharacterMass(40);

  api.her = {
    body, capsule, FOOT,
    // Move by (dx, dy, dz); returns { x, y, z, grounded, hits } with feet position.
    move(dx, dy, dz) {
      ctl.computeColliderMovement(capsule, { x: dx, y: dy, z: dz }, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, G_HER);
      const mv = ctl.computedMovement();
      const t = body.translation();
      const nx = t.x + mv.x, ny = t.y + mv.y, nz = t.z + mv.z;
      body.setNextKinematicTranslation({ x: nx, y: ny, z: nz });
      const hits = [];
      for (let i = 0; i < ctl.numComputedCollisions(); i++) {
        const c = ctl.computedCollision(i);
        if (c && c.collider) hits.push({ tag: tags.get(c.collider.handle), normal: c.normal1 });
      }
      return { x: nx, y: ny - FOOT, z: nz, mx: mv.x, my: mv.y, mz: mv.z, grounded: ctl.computedGrounded(), hits };
    },
    teleport(x, y, z) { body.setTranslation({ x, y: y + FOOT, z }, true); body.setNextKinematicTranslation({ x, y: y + FOOT, z }); api.sync(); },
  };

  // ---- Cats: kinematic balls so they can nudge yarn ----
  api.addCat = () => {
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    world.createCollider(RAPIER.ColliderDesc.ball(0.26).setTranslation(0, 0.26, 0).setCollisionGroups(G_CAT), b);
    return b;
  };

  // ---- Yarn balls ----
  api.addBall = (x, y, z, r) => {
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinearDamping(0.6).setAngularDamping(0.8).setCcdEnabled(true));
    world.createCollider(RAPIER.ColliderDesc.ball(r).setRestitution(0.55).setFriction(0.8).setDensity(0.6).setCollisionGroups(G_YARN), b);
    return b;
  };

  // Bring colliders and scene queries up to date (call after adding colliders or teleporting).
  api.sync = () => { world.timestep = 1 / 240; world.step(); };

  let acc = 0;
  api.step = (dt) => {
    acc = Math.min(acc + dt, 0.1);
    let n = 0;
    while (acc >= 1 / 60 && n < 4) { world.timestep = 1 / 60; world.step(); acc -= 1 / 60; n++; }
    if (n === 0) { world.timestep = dt; world.step(); acc = 0; }
  };
  return api;
}

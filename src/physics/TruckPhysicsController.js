import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

/**
 * Free-roam 60FPS Rapier3D + Arcade Pickup Physics Controller for the Red Ford F-150.
 * Handles suburban street driving, curb hopping, wooden ramp launches, progressive
 * tire blowouts (1..4 popped tires slowing speed & degrading steering), gas can
 * +25% speed boosts (30-60s), and building/traffic collision resolution.
 */
export async function createTruckPhysicsController(neighborhood) {
  await RAPIER.init();

  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

  // Ground plane collider
  const groundBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.02, -0.5));
  world.createCollider(RAPIER.ColliderDesc.cuboid(2.5, 0.02, 2.5), groundBody);

  // Register static colliders from NeighborhoodBuilder for houses, garages, trees, lamps, bonus walls
  const colliders = neighborhood.staticColliders || [];
  for (const c of colliders) {
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(c.x, c.y, c.z));
    world.createCollider(RAPIER.ColliderDesc.cuboid(c.hx, c.hy, c.hz), b);
  }

  // Kinematic truck collider in Rapier
  const START_POS = new THREE.Vector3(0.0, 0.0, 0.78);
  const START_YAW = Math.PI; // Facing North (-Z) up central avenue

  const truckBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      START_POS.x,
      START_POS.y + 0.008,
      START_POS.z
    )
  );
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(0.0095, 0.0075, 0.0205),
    truckBody
  );

  // Controls
  const keys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    brake: false,
  };
  const touchKeys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    brake: false,
  };
  let gyroSteerVal = 0;

  function handleKey(code, isDown) {
    switch (code) {
      case 'KeyW':
      case 'ArrowUp':
        keys.forward = isDown;
        break;
      case 'KeyS':
      case 'ArrowDown':
        keys.backward = isDown;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        keys.left = isDown;
        break;
      case 'KeyD':
      case 'ArrowRight':
        keys.right = isDown;
        break;
      case 'Space':
        keys.brake = isDown;
        break;
      default:
        break;
    }
  }

  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName) && !e.target.readOnly) return;
    handleKey(e.code, true);
  });
  window.addEventListener('keyup', (e) => handleKey(e.code, false));
  window.addEventListener('blur', () => {
    keys.forward = keys.backward = keys.left = keys.right = keys.brake = false;
  });

  // Vehicle & Damage State
  const state = {
    position: START_POS.clone(),
    quaternion: new THREE.Quaternion(),
    tangent: new THREE.Vector3(0, 0, -1),
    normal: new THREE.Vector3(0, 1, 0),
    right: new THREE.Vector3(1, 0, 0),
    yaw: START_YAW,
    speed: 0,
    isReversing: false,
    steerInput: 0,
    steerAngle: 0,
    driftAngle: 0,
    isDrifting: false,
    hopHeight: 0,
    hopVel: 0,
    groundY: 0,
    curbRumble: 0,
    boostActive: 0,
    gasBoostTimer: 0,
    nosBoostTimer: 0,
    padBoostTimer: 0,
    slope: 0,
    health: 20,
    maxHealth: 25,
    poppedTires: 0,
    brokenDown: false,
    countdownLocked: false,
    autopilot: false,
    bonusUnlocked: false,
    inBonusCourse: false,
    invulnTimer: 0,
  };

  let upgradeProfile = {
    maxHealthTier: 0,
    steerTier: 0,
    speedTier: 0,
    runFlatTier: 0,
    bullbarUnlocked: 0,
    solidTiresUnlocked: 0,
  };

  let yaw = START_YAW;
  let speed = 0;
  let hopHeight = 0;
  let hopVel = 0;
  let prevSurfaceOnRamp = false;
  let prevRampHeight = 0;
  let damageCooldown = 0;
  let onCrashCallback = null;
  let onGateBlockedCallback = null;

  const TRUCK_HALF_W = 0.010;
  const TRUCK_HALF_L = 0.019;
  const TRUCK_RADIUS = 0.0145;

  function computePoppedTiresFromHp(hp) {
    if (upgradeProfile.solidTiresUnlocked) return 0;
    const rf = upgradeProfile.runFlatTier || 0;
    const shift = rf * 2;
    if (hp <= 0) return 4;
    if (hp <= Math.max(1, 2 - shift)) return 4;
    if (hp <= Math.max(2, 6 - shift)) return 3;
    if (hp <= Math.max(4, 11 - shift)) return 2;
    if (hp <= Math.max(7, 16 - shift)) return 1;
    return 0;
  }

  function applyDamage(amount, sourceTag = 'impact') {
    if (state.brokenDown || state.invulnTimer > 0) return false;
    let finalDmg = amount;
    if (upgradeProfile.bullbarUnlocked && amount > 1) {
      finalDmg = Math.max(1, Math.floor(amount * 0.5));
    }
    state.health = Math.max(0, state.health - finalDmg);
    state.poppedTires = computePoppedTiresFromHp(state.health);
    if (state.health <= 0) {
      state.brokenDown = true;
      speed = 0;
    }
    if (sourceTag === 'crash') {
      state.invulnTimer = 0.65;
    }
    return true;
  }

  function healHealth(amount) {
    if (state.brokenDown) return 0;
    const before = state.health;
    state.health = Math.min(state.maxHealth, state.health + amount);
    state.poppedTires = computePoppedTiresFromHp(state.health);
    return state.health - before;
  }

  function activateGasBoost(durationSec) {
    state.gasBoostTimer = Math.max(state.gasBoostTimer, durationSec);
  }

  function activateNosBoost(durationSec = 15.0) {
    state.nosBoostTimer = durationSec;
  }

  function applyUpgradeProfile(upgrades, repairDelta = 0) {
    upgradeProfile = {
      maxHealthTier: upgrades.maxHealthTier || 0,
      steerTier: upgrades.steerTier || 0,
      speedTier: upgrades.speedTier || 0,
      runFlatTier: upgrades.runFlatTier || 0,
      bullbarUnlocked: upgrades.bullbarUnlocked || 0,
      solidTiresUnlocked: upgrades.solidTiresUnlocked || 0,
    };
    state.maxHealth = 25 + upgradeProfile.maxHealthTier * 5;
    if (repairDelta > 0) {
      state.health = Math.min(state.maxHealth, state.health + repairDelta);
    }
    state.poppedTires = computePoppedTiresFromHp(state.health);
  }

  function resetToStart(preserveHealth = false) {
    state.position.copy(START_POS);
    yaw = START_YAW;
    state.yaw = START_YAW;
    speed = 0;
    hopHeight = 0;
    hopVel = 0;
    prevSurfaceOnRamp = false;
    prevRampHeight = 0;
    damageCooldown = 0;
    state.invulnTimer = 0;
    state.steerInput = 0;
    state.steerAngle = 0;
    state.isReversing = false;
    state.driftAngle = 0;
    state.isDrifting = false;
    state.inBonusCourse = false;
    state.nosBoostTimer = 0;
    if (!preserveHealth) {
      state.maxHealth = 25 + (upgradeProfile.maxHealthTier || 0) * 5;
      state.health = Math.min(state.maxHealth, 20 + (upgradeProfile.maxHealthTier || 0) * 5);
      state.poppedTires = 0;
      state.brokenDown = false;
      state.gasBoostTimer = 0;
    } else {
      state.poppedTires = computePoppedTiresFromHp(state.health);
    }
    state.padBoostTimer = 0;
    syncOrientation();
  }

  function syncOrientation() {
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    state.tangent.set(fx, 0, fz).normalize();
    state.normal.set(0, 1, 0);
    // In MicroKartBuilder, +Z is forward and +X is left: X = normal x tangent
    const localX = new THREE.Vector3().crossVectors(state.normal, state.tangent).normalize();
    state.right.copy(state.tangent).cross(state.normal).normalize();
    const m = new THREE.Matrix4().makeBasis(localX, state.normal, state.tangent);
    state.quaternion.setFromRotationMatrix(m);
  }
  syncOrientation();

  function resolveStaticCollisions(pos) {
    let hitSeverity = 0;
    let hitTag = null;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      // Broadphase check
      if (Math.abs(pos.x - c.x) > c.hx + TRUCK_RADIUS + 0.02) continue;
      if (Math.abs(pos.z - c.z) > c.hz + TRUCK_RADIUS + 0.02) continue;

      const closestX = THREE.MathUtils.clamp(pos.x, c.x - c.hx, c.x + c.hx);
      const closestZ = THREE.MathUtils.clamp(pos.z, c.z - c.hz, c.z + c.hz);
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < TRUCK_RADIUS * TRUCK_RADIUS) {
        const d = Math.sqrt(d2);
        let nx = 0;
        let nz = 0;
        if (d > 1e-6) {
          nx = dx / d;
          nz = dz / d;
        } else {
          // Inside box center fallback
          const ox = c.hx + TRUCK_RADIUS - Math.abs(pos.x - c.x);
          const oz = c.hz + TRUCK_RADIUS - Math.abs(pos.z - c.z);
          if (ox < oz) nx = pos.x >= c.x ? 1 : -1;
          else nz = pos.z >= c.z ? 1 : -1;
        }
        const pen = TRUCK_RADIUS - d;
        pos.x += nx * pen;
        pos.z += nz * pen;

        const impactSpeed = Math.abs(speed);
        const approach = state.tangent.x * nx + state.tangent.z * nz;
        if (impactSpeed > 0.06 && (speed >= 0 ? approach < -0.15 : approach > 0.15)) {
          hitSeverity = Math.max(hitSeverity, Math.min(1.0, impactSpeed / 0.25));
          hitTag = c.tag;
          speed *= -0.32;
        } else {
          speed *= 0.85;
        }
      }
    }
    return { hitSeverity, hitTag };
  }

  function stepPhysics(rawDt) {
    const dt = Math.min(0.05, Math.max(0.001, rawDt || 1 / 60));

    if (damageCooldown > 0) damageCooldown -= dt;
    if (state.invulnTimer > 0) state.invulnTimer -= dt;
    if (state.gasBoostTimer > 0) state.gasBoostTimer = Math.max(0, state.gasBoostTimer - dt);
    if (state.nosBoostTimer > 0) state.nosBoostTimer = Math.max(0, state.nosBoostTimer - dt);
    if (state.padBoostTimer > 0) state.padBoostTimer = Math.max(0, state.padBoostTimer - dt);

    const activeFwd = keys.forward || touchKeys.forward;
    const activeBack = keys.backward || touchKeys.backward;
    const activeLeft = keys.left || touchKeys.left;
    const activeRight = keys.right || touchKeys.right;
    const activeBrake = keys.brake || touchKeys.brake;

    state.poppedTires = computePoppedTiresFromHp(state.health);

    // Base F-150 top speed & handling penalties per popped tire (mitigated by Run-Flat & Steering upgrades)
    const rfMit = 1.0 - (upgradeProfile.runFlatTier || 0) * 0.25;
    const rawSpeedDrop = [0.0, 0.16, 0.32, 0.48, 0.64][state.poppedTires] || 0.64;
    const rawSteerDrop = [0.0, 0.18, 0.36, 0.52, 0.66][state.poppedTires] || 0.66;
    const tireSpeedFactor = 1.0 - rawSpeedDrop * rfMit;
    const tireSteerFactor = 1.0 - rawSteerDrop * rfMit;

    const upgSpeedMult = 1.0 + (upgradeProfile.speedTier || 0) * 0.09;
    const upgSteerMult = 1.0 + (upgradeProfile.steerTier || 0) * 0.12;
    const gasMult = state.gasBoostTimer > 0 ? 1.25 : 1.0; // +25% faster from Gas Can!
    const nosMult = state.nosBoostTimer > 0 ? 1.42 : 1.0; // +42% faster from 15s NOS!
    const padMult = state.padBoostTimer > 0 ? 1.35 : 1.0;

    const maxFwdSpeed = 0.30 * upgSpeedMult * tireSpeedFactor * gasMult * nosMult * padMult;
    const maxRevSpeed = -0.18 * upgSpeedMult * tireSpeedFactor;

    let rawSteer = (activeLeft ? 1 : 0) - (activeRight ? 1 : 0) + gyroSteerVal;
    // Blown tire wobble/pull on steering (reduced by Steering Rack upgrade)
    if (state.poppedTires > 0 && Math.abs(speed) > 0.03) {
      const steerStabilize = Math.max(0.20, 1.0 - (upgradeProfile.steerTier || 0) * 0.16);
      const wobble = Math.sin(performance.now() * 0.008) * 0.14 * state.poppedTires * steerStabilize;
      rawSteer += ((state.poppedTires % 2 === 1 ? -0.10 : 0.08) * steerStabilize) + wobble;
    }

    state.steerInput = THREE.MathUtils.lerp(
      state.steerInput,
      THREE.MathUtils.clamp(rawSteer, -1.2, 1.2),
      Math.min(1, dt * (11 + (upgradeProfile.steerTier || 0) * 1.4))
    );

    if (state.countdownLocked || state.brokenDown) {
      speed = THREE.MathUtils.lerp(speed, 0, Math.min(1, dt * 8));
    } else if (state.autopilot) {
      // Gentle showcase cruise around central block loop
      speed = THREE.MathUtils.lerp(speed, 0.14, Math.min(1, dt * 3));
      yaw += 0.38 * dt;
    } else {
      const accelRate = 0.46 * upgSpeedMult * gasMult * nosMult * (0.55 + 0.45 * tireSpeedFactor);
      const brakeDecel = 1.05;
      if (activeFwd) {
        if (speed < -0.015) {
          speed += brakeDecel * dt;
        } else {
          speed += accelRate * dt;
        }
      } else if (activeBack) {
        if (speed > 0.015) {
          speed -= brakeDecel * dt;
        } else {
          speed -= accelRate * 0.88 * dt;
        }
      } else {
        // Natural rolling resistance
        const drag = activeBrake ? 0.95 : 0.24 + state.poppedTires * 0.06;
        if (Math.abs(speed) < drag * dt) speed = 0;
        else speed -= Math.sign(speed) * drag * dt;
      }

      if (activeBrake && Math.abs(speed) > 0.01) {
        speed -= Math.sign(speed) * Math.min(Math.abs(speed), 0.95 * dt);
      }

      speed = THREE.MathUtils.clamp(speed, maxRevSpeed, maxFwdSpeed);

      // Steering turn rate proportional to forward/reverse speed
      const speedNorm = Math.min(1.0, Math.abs(speed) / 0.065);
      const reverseSign = speed >= -0.004 ? 1 : -1;
      const turnRate = 2.65 * upgSteerMult * tireSteerFactor * (activeBrake && Math.abs(speed) > 0.10 ? 1.28 : 1.0);
      yaw += state.steerInput * turnRate * speedNorm * reverseSign * dt;
    }

    state.yaw = yaw;
    state.speed = speed;
    state.isReversing = speed < -0.005 || (activeBack && speed <= 0.005 && !activeFwd);
    state.steerAngle = state.steerInput * 0.44;
    state.boostActive = (state.gasBoostTimer > 0 || state.nosBoostTimer > 0 || state.padBoostTimer > 0) ? 1.0 : 0.0;

    // Drift visuals during sharp high-speed turns
    const isHardTurn = Math.abs(state.steerInput) > 0.45 && Math.abs(speed) > 0.15;
    state.isDrifting = isHardTurn || (activeBrake && Math.abs(speed) > 0.12 && Math.abs(state.steerInput) > 0.25);
    const targetDrift = state.isDrifting ? state.steerInput * 0.18 : 0.0;
    state.driftAngle = THREE.MathUtils.lerp(state.driftAngle, targetDrift, Math.min(1, dt * 10));

    syncOrientation();

    // Integrate horizontal motion
    state.position.x += state.tangent.x * speed * dt;
    state.position.z += state.tangent.z * speed * dt;

    // Enforce North Bonus Gate boundary until unlocked
    if (!state.bonusUnlocked && state.position.z < -0.92 && Math.abs(state.position.x) < 0.14) {
      state.position.z = -0.92;
      if (speed > 0.04) {
        speed = -0.06;
        if (onGateBlockedCallback) onGateBlockedCallback();
      }
    }
    state.inBonusCourse = state.position.z < -0.96;

    // Clamp outer playable grid
    state.position.x = THREE.MathUtils.clamp(state.position.x, -0.93, 0.93);
    state.position.z = THREE.MathUtils.clamp(state.position.z, -2.16, 0.93);

    // Resolve collisions against buildings/walls/lamps/trees
    const colRes = resolveStaticCollisions(state.position);
    if (colRes.hitSeverity > 0.35 && damageCooldown <= 0) {
      damageCooldown = 0.70;
      const isHeavyWall = colRes.hitSeverity > 0.62 && (colRes.hitTag === 'house' || colRes.hitTag === 'garage' || colRes.hitTag === 'parked_car');
      const dmg = isHeavyWall ? 5 : 1;
      applyDamage(dmg, 'crash');
      if (onCrashCallback) {
        onCrashCallback(dmg, colRes.hitSeverity, colRes.hitTag);
      }
    }

    // Check Bonus Boost Pads
    if (neighborhood.boostPads) {
      for (const pad of neighborhood.boostPads) {
        const d = Math.hypot(state.position.x - pad.x, state.position.z - pad.z);
        if (d < pad.radius) {
          state.padBoostTimer = 1.6;
          speed = Math.max(speed, maxFwdSpeed * 1.15);
        }
      }
    }

    // Surface elevation (streets, raised sidewalks, bonus wooden ramps) + airborne jump physics
    const surf = neighborhood.sampleSurfaceHeight(state.position.x, state.position.z);
    if (prevSurfaceOnRamp && !surf.onRamp && speed > 0.12 && state.tangent.z < -0.3) {
      // Launched off top lip of wooden ramp!
      hopVel = Math.max(hopVel, 0.22 * (Math.abs(speed) / 0.22));
      hopHeight = Math.max(hopHeight, prevRampHeight);
    }
    prevSurfaceOnRamp = surf.onRamp;
    prevRampHeight = surf.y;

    if (hopHeight > surf.y || hopVel > 0) {
      hopHeight += hopVel * dt;
      hopVel -= 1.35 * dt;
      if (hopHeight <= surf.y) {
        hopHeight = surf.y;
        hopVel = 0;
      }
    } else {
      // Small curb hop impulse when crossing onto sidewalk
      if (surf.y > state.groundY + 0.0005 && Math.abs(speed) > 0.04) {
        hopVel = 0.055;
      }
      hopHeight = surf.y;
    }

    state.groundY = surf.y;
    state.position.y = hopHeight;
    state.hopHeight = 0; // position.y already holds exact surface+jump height
    state.curbRumble = surf.onCurb && Math.abs(speed) > 0.03 ? Math.min(1.0, Math.abs(speed) / 0.18) : 0.0;
    state.slope = surf.onRamp ? surf.rampSlope * (-state.tangent.z) : 0.0;

    // Step Rapier world & sync truck rigid body
    truckBody.setNextKinematicTranslation({
      x: state.position.x,
      y: state.position.y + 0.008,
      z: state.position.z,
    });
    world.step();

    return state;
  }

  function setTouchKey(dir, isDown) {
    if (dir in touchKeys) touchKeys[dir] = Boolean(isDown);
  }
  function clearTouchKeys() {
    for (const k of Object.keys(touchKeys)) touchKeys[k] = false;
  }
  function setGyroSteer(val) {
    const n = Number(val);
    gyroSteerVal = Number.isFinite(n) ? THREE.MathUtils.clamp(n, -1.4, 1.4) : 0;
  }

  function applyRamImpulse(nx, nz, knockStrength = 0.024) {
    if (state.brokenDown) return;
    const len = Math.hypot(nx, nz) || 1;
    const dx = (nx / len) * knockStrength;
    const dz = (nz / len) * knockStrength;
    state.position.x = THREE.MathUtils.clamp(state.position.x + dx, -0.92, 0.92);
    state.position.z = THREE.MathUtils.clamp(state.position.z + dz, -2.14, 0.92);
    resolveStaticCollisions(state.position);
    // Nudge yaw slightly to simulate being pit-maneuvered/rammed off road
    yaw += (Math.random() < 0.5 ? -1 : 1) * 0.24;
    speed *= 0.65;
    hopVel = Math.max(hopVel, 0.06);
    syncOrientation();
  }

  function haltTruck() {
    speed = 0;
    state.speed = 0;
    state.isReversing = false;
    keys.forward = false;
    keys.backward = false;
    keys.left = false;
    keys.right = false;
    keys.brake = false;
    clearTouchKeys();
  }

  return {
    state,
    keys,
    stepPhysics,
    resetToStart,
    haltTruck,
    applyDamage,
    healHealth,
    activateGasBoost,
    activateNosBoost,
    applyUpgradeProfile,
    applyRamImpulse,
    setTouchKey,
    clearTouchKeys,
    setGyroSteer,
    setAutopilot: (on) => {
      state.autopilot = Boolean(on);
    },
    onCrash: (cb) => {
      onCrashCallback = cb;
    },
    onGateBlocked: (cb) => {
      onGateBlockedCallback = cb;
    },
    getTruckDims: () => ({ halfW: TRUCK_HALF_W, halfL: TRUCK_HALF_L }),
  };
}

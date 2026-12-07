import * as THREE from 'three';
import {
  BatchedRenderer,
  ParticleSystem,
  ConstantValue,
  IntervalValue,
  ConstantColor,
  ColorRange,
  SphereEmitter,
  ConeEmitter,
  SizeOverLife,
  PiecewiseBezier,
  Bezier,
  RenderMode,
  Vector4,
} from 'three.quarks';
import { Text as TroikaText } from 'troika-three-text';
import { Group as TweenGroup, Tween, Easing } from '@tweenjs/tween.js';
import confetti from 'canvas-confetti';

function createSoftParticleTexture(innerHex = '#ffffff', outerHex = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, innerHex);
  grad.addColorStop(0.5, innerHex);
  grad.addColorStop(1, outerHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Unified VFX, 3D World-Space SDF Text, Tweening & Celebration Confetti Manager
 * Stacks:
 *  - three.quarks (GPU batched 3D particle bursts, NOS exhaust plumes, tire smoke)
 *  - troika-three-text (crisp SDF 3D score/status popups)
 *  - @tweenjs/tween.js (smooth easing curves)
 *  - canvas-confetti (2D HUD celebration bursts)
 */
export function createVfxAndTextManager(scene) {
  const batchSystem = new BatchedRenderer();
  batchSystem.name = 'ThreeQuarksBatchRenderer';
  scene.add(batchSystem);

  const tweenGroup = new TweenGroup();
  const softTex = createSoftParticleTexture('#ffffff', 'rgba(255,255,255,0)');

  const activeBurstSystems = [];
  const troikaPopups = [];

  // Continuous GPU-batched NOS Blue Flame emitter (attached in world space at exhaust)
  const nosFlameMat = new THREE.MeshBasicMaterial({
    map: softTex,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const nosFlameSystem = new ParticleSystem({
    duration: 1,
    looping: true,
    startLife: new IntervalValue(0.14, 0.28),
    startSpeed: new IntervalValue(0.16, 0.34),
    startSize: new IntervalValue(0.014, 0.026),
    startColor: new ColorRange(new Vector4(0.15, 0.92, 1.0, 0.95), new Vector4(0.05, 0.45, 1.0, 0.65)),
    worldSpace: true,
    maxParticle: 180,
    emissionOverTime: new ConstantValue(0),
    shape: new ConeEmitter({ radius: 0.006, angle: 0.28, thickness: 1 }),
    material: nosFlameMat,
    renderMode: RenderMode.BillBoard,
    behaviors: [
      new SizeOverLife(new PiecewiseBezier([[new Bezier(1, 0.72, 0.28, 0), 0]])),
    ],
  });
  batchSystem.addSystem(nosFlameSystem);
  scene.add(nosFlameSystem.emitter);

  // Continuous GPU-batched Blown-Tire Smoke emitter
  const smokeMat = new THREE.MeshBasicMaterial({
    map: softTex,
    transparent: true,
    depthWrite: false,
  });

  const tireSmokeSystem = new ParticleSystem({
    duration: 1,
    looping: true,
    startLife: new IntervalValue(0.35, 0.65),
    startSpeed: new IntervalValue(0.04, 0.11),
    startSize: new IntervalValue(0.016, 0.032),
    startColor: new ColorRange(new Vector4(0.45, 0.47, 0.52, 0.45), new Vector4(0.22, 0.24, 0.28, 0.25)),
    worldSpace: true,
    maxParticle: 140,
    emissionOverTime: new ConstantValue(0),
    shape: new SphereEmitter({ radius: 0.014, thickness: 1 }),
    material: smokeMat,
    renderMode: RenderMode.BillBoard,
    behaviors: [
      new SizeOverLife(new PiecewiseBezier([[new Bezier(0.6, 1.15, 1.4, 0), 0]])),
    ],
  });
  batchSystem.addSystem(tireSmokeSystem);
  scene.add(tireSmokeSystem.emitter);

  function spawnQuarksBurst(worldPos, isSuccess) {
    const burstMat = new THREE.MeshBasicMaterial({
      map: softTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const c1 = isSuccess
      ? new Vector4(0.22, 1.0, 0.25, 1.0)
      : new Vector4(1.0, 0.18, 0.12, 1.0);
    const c2 = isSuccess
      ? new Vector4(0.0, 0.95, 0.72, 0.85)
      : new Vector4(1.0, 0.48, 0.05, 0.85);

    const ps = new ParticleSystem({
      duration: 0.85,
      looping: false,
      autoDestroy: false,
      startLife: new IntervalValue(0.36, 0.74),
      startSpeed: new IntervalValue(0.14, 0.34),
      startSize: new IntervalValue(0.016, 0.032),
      startColor: new ColorRange(c1, c2),
      worldSpace: true,
      maxParticle: 48,
      emissionOverTime: new ConstantValue(0),
      emissionBursts: [
        { time: 0, count: new ConstantValue(28), cycle: 1, interval: 0.01, probability: 1 },
      ],
      shape: new SphereEmitter({ radius: 0.015, thickness: 1 }),
      material: burstMat,
      renderMode: RenderMode.BillBoard,
      behaviors: [
        new SizeOverLife(new PiecewiseBezier([[new Bezier(1.0, 0.85, 0.35, 0.0), 0]])),
      ],
    });
    ps.emitter.position.set(worldPos.x, (worldPos.y || 0.02) + 0.025, worldPos.z);
    scene.add(ps.emitter);
    batchSystem.addSystem(ps);
    activeBurstSystems.push({ ps, burstMat, age: 0, maxAge: 1.05 });
  }

  function spawnTroikaPopup(worldPos, label, colorHex = 0x39ff14) {
    const txt = new TroikaText();
    txt.text = String(label || '');
    txt.fontSize = 0.024;
    txt.color = colorHex;
    txt.outlineWidth = 0.0028;
    txt.outlineColor = 0x050811;
    txt.anchorX = 'center';
    txt.anchorY = 'middle';
    txt.position.set(worldPos.x, (worldPos.y || 0.03) + 0.048, worldPos.z);
    txt.scale.setScalar(0.35);
    txt.sync();
    scene.add(txt);

    const state = {
      y: txt.position.y,
      scale: 0.35,
      opacity: 1.0,
    };

    const riseTween = new Tween(state, tweenGroup)
      .to({ y: state.y + 0.075, scale: 1.08, opacity: 0.0 }, 1050)
      .easing(Easing.Cubic.Out)
      .start();

    troikaPopups.push({ txt, state, tween: riseTween, alive: true });
  }

  function fireCelebrationConfetti(kind = 'level') {
    try {
      if (kind === 'top20') {
        confetti({
          particleCount: 65,
          spread: 70,
          origin: { y: 0.55 },
          colors: ['#00e8ff', '#39ff14', '#ffb800', '#ffffff'],
        });
      } else if (kind === 'upgrade') {
        confetti({
          particleCount: 28,
          spread: 45,
          origin: { y: 0.7 },
          colors: ['#39ff14', '#00e8ff', '#ffe066'],
        });
      } else {
        confetti({
          particleCount: 48,
          spread: 60,
          origin: { y: 0.6 },
          colors: ['#39ff14', '#ffb800', '#ff3b30'],
        });
      }
    } catch {
      // Safe no-op in headless environments
    }
  }

  const _exhaustOffset = new THREE.Vector3();
  const _backQuat = new THREE.Quaternion();

  function update(dt, camera, truckState) {
    tweenGroup.update();

    // Update NOS exhaust emitter & Blown-Tire smoke emitter
    if (truckState && truckState.position && truckState.quaternion) {
      const nosActive = (truckState.nosBoostTimer || 0) > 0;
      nosFlameSystem.emissionOverTime = new ConstantValue(nosActive ? 95 : 0);
      if (nosActive) {
        _exhaustOffset.set(0.016, 0.008, -0.055).applyQuaternion(truckState.quaternion);
        nosFlameSystem.emitter.position.copy(truckState.position).add(_exhaustOffset);
        _backQuat.copy(truckState.quaternion);
        nosFlameSystem.emitter.quaternion.copy(_backQuat);
      }

      const smoking = (truckState.poppedTires || 0) > 0 && Math.abs(truckState.speed || 0) > 0.025;
      tireSmokeSystem.emissionOverTime = new ConstantValue(
        smoking ? 16 * Math.min(4, truckState.poppedTires) : 0
      );
      if (smoking) {
        _exhaustOffset.set(0, 0.007, -0.036).applyQuaternion(truckState.quaternion);
        tireSmokeSystem.emitter.position.copy(truckState.position).add(_exhaustOffset);
      }
    }

    batchSystem.update(dt);

    for (let i = activeBurstSystems.length - 1; i >= 0; i--) {
      const rec = activeBurstSystems[i];
      rec.age += dt;
      if (rec.age >= rec.maxAge) {
        batchSystem.deleteSystem(rec.ps);
        scene.remove(rec.ps.emitter);
        rec.burstMat.dispose();
        activeBurstSystems.splice(i, 1);
      }
    }

    for (let i = troikaPopups.length - 1; i >= 0; i--) {
      const p = troikaPopups[i];
      p.txt.position.y = p.state.y;
      p.txt.scale.setScalar(p.state.scale);
      p.txt.fillOpacity = Math.max(0, Math.min(1, p.state.opacity * 1.4));
      p.txt.outlineOpacity = Math.max(0, Math.min(1, p.state.opacity * 1.4));
      if (camera) {
        p.txt.quaternion.copy(camera.quaternion);
      }
      if (!p.tween.isPlaying()) {
        scene.remove(p.txt);
        p.txt.dispose();
        troikaPopups.splice(i, 1);
      }
    }
  }

  return {
    tweenGroup,
    spawnQuarksBurst,
    spawnTroikaPopup,
    fireCelebrationConfetti,
    update,
  };
}

import * as THREE from 'three';
import * as YUKA from 'yuka';
import {
  TRUCK_COLORS,
  UPGRADE_CATALOG,
  createInitialUpgrades,
} from './UpgradeManager.js';
import { createVfxAndTextManager } from './VfxAndTextManager.js';

const DAYS_OF_WEEK = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
];

/**
 * Red Truck Dealer — Neighborhood Pudding Delivery & Campaign Upgrade System
 * - Clear ziplock bags half-filled with light yellow pudding (Q/Left-Click left, E/Right-Click right)
 * - 4-tier house scoring (Open Window 1000, Open Door 750, Outside 500, Porch 250)
 * - Sidewalk BBR signs (+300), Foot Cops (+400), Bike Cops (+500), Vandalism penalties (-150/-250)
 * - 5-O Cruiser 8s ramming pursuit (-3 HP/ram) + Donut Decoy pacification (5/level)
 * - 15s NOS Nitrous Boost (5/level) + Campaign End-of-Level Upgrade Garage
 */
export function createPaperboySystem(scene, neighborhood, physics, audioSynth) {
  const gameplayRoot = new THREE.Group();
  gameplayRoot.name = 'PaperboyGameplayRoot';
  scene.add(gameplayRoot);

  const vfx = createVfxAndTextManager(scene);

  // Yuka Steering AI for Police Cruisers (Pursuit + House Obstacle Avoidance + Donut Seek)
  const yukaManager = new YUKA.EntityManager();
  const yukaPlayerProxy = new YUKA.MovingEntity();
  yukaPlayerProxy.boundingRadius = 0.022;
  yukaManager.add(yukaPlayerProxy);

  const yukaObstacles = [];
  for (const col of neighborhood.staticColliders) {
    if (col.tag !== 'house' && col.tag !== 'garage') continue;
    const obs = new YUKA.GameEntity();
    obs.position.set(col.x, 0, col.z);
    obs.boundingRadius = Math.max(col.hx, col.hz) + 0.014;
    yukaObstacles.push(obs);
    yukaManager.add(obs);
  }
  const yukaDonutTarget = new YUKA.Vector3();

  const BASE_MAX_BAGS = 24;
  const CHASE_GIVEUP_DIST = 0.36; // ~1.5-2 houses away

  const gameState = {
    dayIndex: 0, // 0 = Monday
    level: 1,
    dayName: 'MONDAY',
    score: 0,
    bankPoints: 0,
    highScore: Number(localStorage.getItem('red_truck_dealer_highscore') || '0'),
    bags: BASE_MAX_BAGS,
    maxBags: BASE_MAX_BAGS,
    servedCount: 0,
    servedTotal: 0,
    totalCustomers: 0,
    furiousEscapeCount: 0,
    vandalismCount: 0,
    bonusTargetsHit: 0,
    bonusUnlocked: false,
    dayComplete: false,
    gameOver: false,
    activeThrowCooldown: 0,
    lastHitReason: '',
    nosCharges: 0,
    donutCharges: 0,
    upgrades: createInitialUpgrades(),
  };

  let onToastCallback = null;
  let onDayEndCallback = null;
  let onGameOverCallback = null;
  let onUpgradesChangedCallback = null;
  let onDeliveryResultCallback = null;

  let coopManager = null;
  let aiNpcManager = null;
  let convoyMultiplayer = null;
  let localDriverNameGetter = () => 'AGENT-X';

  function setCoopContext({ coop, aiManager, convoy, getDriverName } = {}) {
    if (coop) coopManager = coop;
    if (aiManager) aiNpcManager = aiManager;
    if (convoy) convoyMultiplayer = convoy;
    if (getDriverName) localDriverNameGetter = getDriverName;
  }

  function emitToast(text, tone = 'cyan') {
    if (onToastCallback) onToastCallback(text, tone);
  }

  // -------------------------------------------------------------------------
  // 1. FLOATING ! / ? ANGER SPRITE TEXTURE & PUDDING SPLATTER TEXTURE
  // -------------------------------------------------------------------------
  function createSymbolTexture(symbol, bgHex, fgHex) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = bgHex;
    ctx.beginPath();
    ctx.arc(64, 64, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.fillStyle = fgHex;
    ctx.font = '900 74px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol, 64, 68);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const exclSpriteMat = new THREE.SpriteMaterial({
    map: createSymbolTexture('!', '#e61c24', '#ffffff'),
    transparent: true,
    depthTest: true,
  });
  const questSpriteMat = new THREE.SpriteMaterial({
    map: createSymbolTexture('?', '#ff9500', '#10141c'),
    transparent: true,
    depthTest: true,
  });
  const readySpriteMat = new THREE.SpriteMaterial({
    map: createSymbolTexture('$', '#00c8ff', '#04121c'),
    transparent: true,
    depthTest: true,
  });
  const servedSpriteMat = new THREE.SpriteMaterial({
    map: createSymbolTexture('✓', '#1f9d3a', '#ffffff'),
    transparent: true,
    depthTest: true,
  });

  function createPuddingSplatTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    // Irregular organic light-yellow pudding splatter blob + droplets
    ctx.fillStyle = '#f6e27a';
    ctx.beginPath();
    for (let a = 0; a < 24; a++) {
      const ang = (a / 24) * Math.PI * 2;
      const rad = 58 + (a % 3 === 0 ? 34 : (a % 2 === 0 ? 18 : 6)) + Math.sin(a * 3.7) * 14;
      const px = 128 + Math.cos(ang) * rad;
      const py = 128 + Math.sin(ang) * rad;
      if (a === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // Lighter creamy highlight core
    ctx.fillStyle = '#fff3a8';
    ctx.beginPath();
    ctx.arc(124, 122, 38, 0, Math.PI * 2);
    ctx.fill();

    // Satellite splatter droplets
    for (let d = 0; d < 14; d++) {
      const ang = (d / 14) * Math.PI * 2 + 0.3;
      const dist = 86 + (d % 4) * 10;
      const r = 6 + (d % 3) * 4;
      ctx.fillStyle = d % 2 === 0 ? '#f6e27a' : '#ecd45d';
      ctx.beginPath();
      ctx.arc(128 + Math.cos(ang) * dist, 128 + Math.sin(ang) * dist, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const splatTex = createPuddingSplatTexture();
  const splatMat = new THREE.MeshBasicMaterial({
    map: splatTex,
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });

  // Pooled light-yellow splatter decals on ground/porches
  const MAX_SPLATS = 56;
  const splatDecals = [];
  function spawnPuddingSplatter(x, y, z, scaleMult = 1.0) {
    if (splatDecals.length >= MAX_SPLATS) {
      const oldest = splatDecals.shift();
      gameplayRoot.remove(oldest);
      oldest.geometry.dispose();
    }
    const size = (0.036 + Math.random() * 0.018) * scaleMult; // Medium-to-large splatter!
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(size, size), splatMat);
    decal.rotation.x = -Math.PI / 2;
    decal.rotation.z = Math.random() * Math.PI * 2;
    decal.position.set(x, y + 0.0014, z);
    gameplayRoot.add(decal);
    splatDecals.push(decal);
  }

  // Shared 3D materials for flying pudding bags & rocks
  const bagPlasticMat = new THREE.MeshStandardMaterial({
    color: 0xf4faff,
    roughness: 0.14,
    metalness: 0.10,
    transparent: true,
    opacity: 0.48,
  });
  const bagZipMat = new THREE.MeshBasicMaterial({ color: 0x2a88ff });
  const bagPuddingMat = new THREE.MeshStandardMaterial({
    color: 0xf7e47c,
    emissive: new THREE.Color(0x88721a),
    emissiveIntensity: 0.45,
    roughness: 0.32,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x7a7670,
    roughness: 0.9,
  });

  function createThrownBagMesh() {
    const g = new THREE.Group();
    const fill = new THREE.Mesh(new THREE.BoxGeometry(0.0044, 0.0022, 0.0048), bagPuddingMat);
    fill.position.y = -0.0005;
    g.add(fill);
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.0049, 0.0038, 0.0052), bagPlasticMat);
    g.add(pouch);
    const zip = new THREE.Mesh(new THREE.BoxGeometry(0.0050, 0.0004, 0.0004), bagZipMat);
    zip.position.set(0, 0.0020, 0.0022);
    g.add(zip);
    return g;
  }

  const activeBags = [];
  const deliveredBagMeshes = [];
  const activeRocks = [];
  const activeDonuts = [];
  const resultBurstParticles = [];

  const burstGeo = new THREE.BoxGeometry(0.0024, 0.0024, 0.0024);
  const successBurstMat = new THREE.MeshBasicMaterial({ color: 0x39ff14, transparent: true, opacity: 0.95 });
  const missBurstMat = new THREE.MeshBasicMaterial({ color: 0xff2a1e, transparent: true, opacity: 0.95 });

  function spawnHouseResultBurst(pos, isSuccess) {
    const mat = isSuccess ? successBurstMat : missBurstMat;
    for (let i = 0; i < 16; i++) {
      const mesh = new THREE.Mesh(burstGeo, mat);
      const ang = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 0.045 + Math.random() * 0.065;
      mesh.position.set(pos.x, Math.max(0.006, pos.y + 0.008), pos.z);
      gameplayRoot.add(mesh);
      resultBurstParticles.push({
        mesh,
        vel: new THREE.Vector3(
          Math.cos(ang) * spd,
          0.06 + Math.random() * 0.075,
          Math.sin(ang) * spd
        ),
        age: 0,
        maxAge: 0.55 + Math.random() * 0.25,
      });
    }
  }

  const donutDoughMat = new THREE.MeshStandardMaterial({
    color: 0xd99b52,
    roughness: 0.65,
  });
  const donutIcingMat = new THREE.MeshStandardMaterial({
    color: 0xff78b8,
    emissive: new THREE.Color(0x6e1842),
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });

  function createDonutDecoyMesh() {
    const g = new THREE.Group();
    const dough = new THREE.Mesh(new THREE.TorusGeometry(0.0056, 0.0024, 8, 16), donutDoughMat);
    dough.rotation.x = Math.PI / 2;
    dough.position.y = 0.0024;
    g.add(dough);
    const icing = new THREE.Mesh(new THREE.TorusGeometry(0.0056, 0.0019, 8, 16), donutIcingMat);
    icing.rotation.x = Math.PI / 2;
    icing.position.y = 0.0033;
    g.add(icing);
    return g;
  }

  function getTruckColorObj() {
    return TRUCK_COLORS.find((c) => c.id === gameState.upgrades.truckColorId) || TRUCK_COLORS[0];
  }

  function syncUpgradesToSystems(repairDelta = 0) {
    gameState.maxBags = BASE_MAX_BAGS + (gameState.upgrades.cargoTier || 0) * 6;
    gameState.bags = Math.min(gameState.maxBags, gameState.bags);
    if (physics.applyUpgradeProfile) {
      physics.applyUpgradeProfile(gameState.upgrades, repairDelta);
    }
    if (onUpgradesChangedCallback) {
      onUpgradesChangedCallback(gameState.upgrades, getTruckColorObj());
    }
  }

  // -------------------------------------------------------------------------
  // 2. CUSTOMER NPCs (WITH NORMAL/FURIOUS RED FACE & FLOATING ! / ? SYMBOLS)
  // -------------------------------------------------------------------------
  const customerNpcs = [];
  const shirtPalette = [0x3b78b8, 0x3b8e64, 0xc27e38, 0x8056a8, 0x5d7a8a, 0xa86478];
  const calmSkinMat = new THREE.MeshStandardMaterial({ color: 0xebc19e, roughness: 0.7 });
  const darkPantsMat = new THREE.MeshStandardMaterial({ color: 0x222834, roughness: 0.85 });

  function buildCustomerNpcMesh(shirtColor) {
    const npc = new THREE.Group();
    const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.72 });
    const faceMat = calmSkinMat.clone();

    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.0026, 0.0068, 0.0026), darkPantsMat);
    legL.position.set(-0.0017, 0.0034, 0);
    npc.add(legL);

    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.0026, 0.0068, 0.0026), darkPantsMat);
    legR.position.set(0.0017, 0.0034, 0);
    npc.add(legR);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.0064, 0.0072, 0.0036), shirtMat);
    torso.position.y = 0.0104;
    torso.castShadow = true;
    npc.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.0030, 10, 8), faceMat);
    head.position.y = 0.0166;
    head.castShadow = true;
    npc.add(head);

    // Floating ! and ? symbols above head (hidden unless furious!)
    const excl = new THREE.Sprite(exclSpriteMat);
    excl.scale.set(0.009, 0.009, 0.009);
    excl.position.set(-0.0045, 0.0265, 0);
    excl.visible = false;
    npc.add(excl);

    const quest = new THREE.Sprite(questSpriteMat);
    quest.scale.set(0.009, 0.009, 0.009);
    quest.position.set(0.0045, 0.0265, 0);
    quest.visible = false;
    npc.add(quest);

    const readyIcon = new THREE.Sprite(readySpriteMat);
    readyIcon.scale.set(0.0075, 0.0075, 0.0075);
    readyIcon.position.set(0, 0.0245, 0);
    readyIcon.visible = false;
    npc.add(readyIcon);

    const servedIcon = new THREE.Sprite(servedSpriteMat);
    servedIcon.scale.set(0.0085, 0.0085, 0.0085);
    servedIcon.position.set(0, 0.0255, 0);
    servedIcon.visible = false;
    npc.add(servedIcon);

    return { npc, head, faceMat, legL, legR, excl, quest, readyIcon, servedIcon };
  }

  // -------------------------------------------------------------------------
  // 3. MOVING STREET TRAFFIC (COMMUTER CARS + 5-O CRUISERS), COPS & HAZARDS
  // -------------------------------------------------------------------------
  const trafficCars = [];
  const footCops = [];
  const bikeCops = [];
  const streetHazards = [];

  function getPatrolPose(loopHalf, t) {
    const u = t % 1;
    const seg = Math.floor(t) % 4;
    const laneOff = 0.024;
    if (seg === 0) return { x: -loopHalf + u * 2 * loopHalf, z: loopHalf + laneOff, yaw: Math.PI / 2 };
    if (seg === 1) return { x: loopHalf + laneOff, z: loopHalf - u * 2 * loopHalf, yaw: Math.PI };
    if (seg === 2) return { x: loopHalf - u * 2 * loopHalf, z: -loopHalf - laneOff, yaw: -Math.PI / 2 };
    return { x: -loopHalf - laneOff, z: -loopHalf + u * 2 * loopHalf, yaw: 0 };
  }

  function createTrafficVehicle(isPolice, colorHex, loopRadius, speed, startAngle) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: isPolice ? 0x10141c : colorHex,
      roughness: 0.25,
      metalness: 0.45,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.0062, 0.036), mat);
    body.position.y = 0.0046;
    body.castShadow = true;
    g.add(body);

    const cabMat = new THREE.MeshStandardMaterial({
      color: isPolice ? 0xe8edf5 : colorHex,
      roughness: 0.25,
      metalness: 0.35,
    });
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.0052, 0.018), cabMat);
    cab.position.set(0, 0.010, -0.001);
    cab.castShadow = true;
    g.add(cab);

    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff5d6 });
    for (const sx of [-0.0055, 0.0055]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.0032, 0.0020, 0.0015), hlMat);
      hl.position.set(sx, 0.0052, 0.0182);
      g.add(hl);
    }

    let redBar = null;
    let blueBar = null;
    if (isPolice) {
      // Dark unlit lightbar housing (always visible) + glowing strobe lights (ON only during pursuit!)
      const barBase = new THREE.Mesh(
        new THREE.BoxGeometry(0.0115, 0.0018, 0.0038),
        new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.35 })
      );
      barBase.position.set(0, 0.0133, 0.0);
      g.add(barBase);

      const rMat = new THREE.MeshBasicMaterial({ color: 0xff1e1e });
      const bMat = new THREE.MeshBasicMaterial({ color: 0x0090ff });
      redBar = new THREE.Mesh(new THREE.BoxGeometry(0.0056, 0.0024, 0.0040), rMat);
      redBar.position.set(-0.003, 0.0138, 0.0);
      redBar.visible = false;
      g.add(redBar);
      blueBar = new THREE.Mesh(new THREE.BoxGeometry(0.0056, 0.0024, 0.0040), bMat);
      blueBar.position.set(0.003, 0.0138, 0.0);
      blueBar.visible = false;
      g.add(blueBar);
    }

    gameplayRoot.add(g);
    const initPose = getPatrolPose(loopRadius, startAngle);
    g.position.set(initPose.x, 0, initPose.z);
    g.rotation.y = initPose.yaw;

    let yukaVehicle = null;
    let pursuitBehavior = null;
    let donutSeekBehavior = null;
    if (isPolice) {
      yukaVehicle = new YUKA.Vehicle();
      yukaVehicle.position.set(initPose.x, 0, initPose.z);
      yukaVehicle.maxSpeed = 0.26;
      yukaVehicle.maxForce = 1.65;
      yukaVehicle.mass = 0.85;
      yukaVehicle.boundingRadius = 0.018;

      pursuitBehavior = new YUKA.PursuitBehavior(yukaPlayerProxy, 0.25);
      pursuitBehavior.weight = 1.0;

      donutSeekBehavior = new YUKA.SeekBehavior(yukaDonutTarget);
      donutSeekBehavior.weight = 0.0;

      const avoidBehavior = new YUKA.ObstacleAvoidanceBehavior(yukaObstacles);
      avoidBehavior.dBoxMinLength = 0.06;
      avoidBehavior.weight = 1.85;

      yukaVehicle.steering.add(pursuitBehavior);
      yukaVehicle.steering.add(donutSeekBehavior);
      yukaVehicle.steering.add(avoidBehavior);
      yukaManager.add(yukaVehicle);
    }

    trafficCars.push({
      mesh: g,
      isPolice,
      redBar,
      blueBar,
      loopHalf: loopRadius,
      speed,
      startT: startAngle,
      t: startAngle,
      x: initPose.x,
      z: initPose.z,
      yaw: initPose.yaw,
      hitCooldown: 0,
      ramCooldown: 0,
      pursuitTimer: 0,
      sirenCooldown: 0,
      postPursuitGrace: 0,
      returningToPatrol: false,
      yukaVehicle,
      pursuitBehavior,
      donutSeekBehavior,
    });
  }

  const THREE_CAR_LENGTHS = 0.125; // ~3x 0.041m F-150 length

  // Keep 2 commuter cars permanently; Police Cruisers scale cleanly by level (2 for levels 1-5, more after level 5!)
  createTrafficVehicle(false, 0x326296, 0.78, 0.125, 1.1);
  createTrafficVehicle(false, 0xd4962a, 0.78, 0.115, 3.4);

  function syncCruisersForLevel(level) {
    // Remove existing police cruisers so each level spawns the exact spread-out cruiser count
    for (let i = trafficCars.length - 1; i >= 0; i--) {
      if (trafficCars[i].isPolice) {
        if (trafficCars[i].yukaVehicle) {
          yukaManager.remove(trafficCars[i].yukaVehicle);
        }
        gameplayRoot.remove(trafficCars[i].mesh);
        trafficCars.splice(i, 1);
      }
    }

    const cruiserCount = level <= 5 ? 2 : Math.min(8, 2 + (level - 5));
    if (cruiserCount === 2) {
      // Levels 1-5: Always 2 cruisers well spread out on inner & outer street loops
      createTrafficVehicle(true, 0x10141c, 0.26, 0.145, 0.35);
      createTrafficVehicle(true, 0x10141c, 0.78, 0.140, 2.35);
      return;
    }

    // Level 6+: Add more cruisers spread across inner (0.26) and outer (0.78) street loops
    const innerCount = Math.floor(cruiserCount / 2);
    const outerCount = cruiserCount - innerCount;
    for (let i = 0; i < innerCount; i++) {
      const startAngle = (i / innerCount) * 4.0 + 0.25;
      createTrafficVehicle(true, 0x10141c, 0.26, 0.145 + (i % 2) * 0.008, startAngle);
    }
    for (let i = 0; i < outerCount; i++) {
      const startAngle = (i / outerCount) * 4.0 + 0.85;
      createTrafficVehicle(true, 0x10141c, 0.78, 0.138 + (i % 2) * 0.008, startAngle);
    }
  }

  // Patrolling Police Officers on Foot (+400 bonus pts when hit by thrown bag)
  const copNavyMat = new THREE.MeshStandardMaterial({ color: 0x173164, roughness: 0.68 });
  const copPantsMat = new THREE.MeshStandardMaterial({ color: 0x0f192d, roughness: 0.82 });
  const badgeSilverMat = new THREE.MeshStandardMaterial({
    color: 0xe6eef8,
    emissive: new THREE.Color(0x223344),
    metalness: 0.8,
    roughness: 0.2,
  });
  const copVestMat = new THREE.MeshStandardMaterial({
    color: 0xbef527,
    emissive: new THREE.Color(0x3a4d08),
    roughness: 0.45,
  });

  function createFootOfficer(baseX, baseZ, spanX, spanZ, speed) {
    const g = new THREE.Group();
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.0025, 0.0068, 0.0025), copPantsMat);
    legL.position.set(-0.0017, 0.0034, 0);
    g.add(legL);
    const legR = new THREE.Mesh(new THREE.BoxGeometry(0.0025, 0.0068, 0.0025), copPantsMat);
    legR.position.set(0.0017, 0.0034, 0);
    g.add(legR);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.0066, 0.0074, 0.0038), copNavyMat);
    torso.position.y = 0.0105;
    torso.castShadow = true;
    g.add(torso);

    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.0016, 0.0018, 0.0008), badgeSilverMat);
    badge.position.set(0.0016, 0.0118, 0.0021);
    g.add(badge);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.0029, 10, 8), calmSkinMat);
    head.position.y = 0.0168;
    head.castShadow = true;
    g.add(head);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0034, 0.0032, 0.0022, 10), copNavyMat);
    cap.position.y = 0.0195;
    g.add(cap);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.0042, 0.0007, 0.0028), darkPantsMat);
    visor.position.set(0, 0.0186, 0.0025);
    g.add(visor);

    gameplayRoot.add(g);
    footCops.push({
      mesh: g,
      legL,
      legR,
      baseX,
      baseZ,
      spanX,
      spanZ,
      speed,
      phase: Math.random() * Math.PI * 2,
      x: baseX,
      z: baseZ,
      y: 0,
      hitCooldown: 0,
      stunTimer: 0,
    });
  }

  createFootOfficer(-0.52, -0.34, 0.14, 0.0, 0.95);
  createFootOfficer(0.52, 0.34, 0.14, 0.0, 1.05);
  createFootOfficer(-0.34, 0.52, 0.0, 0.14, 0.90);
  createFootOfficer(0.34, -0.52, 0.0, 0.14, 1.00);

  // Patrolling Police Officers Riding Bicycles (+500 bonus pts when hit by thrown bag)
  function createBicycleCop(baseX, baseZ, spanX, spanZ, speed) {
    const g = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xd0dae8, metalness: 0.65, roughness: 0.25 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.85 });

    const wheelF = new THREE.Mesh(new THREE.TorusGeometry(0.0038, 0.0009, 6, 14), tireMat);
    wheelF.rotation.y = Math.PI / 2;
    wheelF.position.set(0, 0.0042, 0.0068);
    g.add(wheelF);

    const wheelR = new THREE.Mesh(new THREE.TorusGeometry(0.0038, 0.0009, 6, 14), tireMat);
    wheelR.rotation.y = Math.PI / 2;
    wheelR.position.set(0, 0.0042, -0.0068);
    g.add(wheelR);

    const frameBar = new THREE.Mesh(new THREE.BoxGeometry(0.0014, 0.0018, 0.0135), frameMat);
    frameBar.position.set(0, 0.0068, 0);
    g.add(frameBar);

    const fork = new THREE.Mesh(new THREE.BoxGeometry(0.0014, 0.0062, 0.0014), frameMat);
    fork.position.set(0, 0.0076, 0.0058);
    fork.rotation.x = -0.22;
    g.add(fork);

    const handleBar = new THREE.Mesh(new THREE.BoxGeometry(0.0065, 0.0012, 0.0012), frameMat);
    handleBar.position.set(0, 0.0108, 0.0052);
    g.add(handleBar);

    const riderTorso = new THREE.Mesh(new THREE.BoxGeometry(0.0058, 0.0068, 0.0038), copVestMat);
    riderTorso.position.set(0, 0.0132, -0.0012);
    riderTorso.rotation.x = 0.28;
    riderTorso.castShadow = true;
    g.add(riderTorso);

    const riderHead = new THREE.Mesh(new THREE.SphereGeometry(0.0027, 10, 8), calmSkinMat);
    riderHead.position.set(0, 0.0185, 0.0005);
    g.add(riderHead);

    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.0031, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.6), copNavyMat);
    helmet.position.set(0, 0.0190, 0.0005);
    g.add(helmet);

    gameplayRoot.add(g);
    bikeCops.push({
      mesh: g,
      wheelF,
      wheelR,
      baseX,
      baseZ,
      spanX,
      spanZ,
      speed,
      phase: Math.random() * Math.PI * 2,
      x: baseX,
      z: baseZ,
      y: 0,
      hitCooldown: 0,
      stunTimer: 0,
    });
  }

  createBicycleCop(-0.78, 0.0, 0.0, 0.48, 0.72);
  createBicycleCop(0.78, 0.0, 0.0, 0.48, 0.68);
  createBicycleCop(0.0, -0.26, 0.46, 0.0, 0.75);

  // 3 Sidewalk / Street Paperboy Hazards (Dog, Lawnmower, Skateboarder)
  function createHazard(type, baseX, baseZ, spanX, spanZ, speed) {
    const g = new THREE.Group();
    if (type === 'dog') {
      const fur = new THREE.MeshStandardMaterial({ color: 0x9c6234, roughness: 0.85 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.0055, 0.0050, 0.010), fur);
      b.position.y = 0.0045;
      g.add(b);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.0044, 0.0044, 0.0048), fur);
      head.position.set(0, 0.0072, 0.006);
      g.add(head);
    } else if (type === 'lawnmower') {
      const red = new THREE.MeshStandardMaterial({ color: 0xd92424, roughness: 0.4 });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(0.010, 0.004, 0.011), red);
      deck.position.y = 0.0035;
      g.add(deck);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.010, 0.002), darkPantsMat);
      handle.position.set(0, 0.010, -0.005);
      handle.rotation.x = -0.35;
      g.add(handle);
    } else {
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(0.0045, 0.0014, 0.013),
        new THREE.MeshStandardMaterial({ color: 0x00d8ff, roughness: 0.4 })
      );
      board.position.y = 0.002;
      g.add(board);
      const rider = new THREE.Mesh(
        new THREE.BoxGeometry(0.0055, 0.012, 0.004),
        new THREE.MeshStandardMaterial({ color: 0xf4a236, roughness: 0.7 })
      );
      rider.position.y = 0.0095;
      g.add(rider);
    }
    gameplayRoot.add(g);
    streetHazards.push({
      type,
      mesh: g,
      baseX,
      baseZ,
      spanX,
      spanZ,
      speed,
      phase: Math.random() * Math.PI * 2,
      x: baseX,
      z: baseZ,
      hitCooldown: 0,
    });
  }

  createHazard('dog', -0.52, 0.26, 0.16, 0.0, 2.2);
  createHazard('lawnmower', 0.52, -0.26, 0.15, 0.0, 1.5);
  createHazard('skateboarder', -0.26, -0.02, 0.0, 0.20, 2.5);

  // -------------------------------------------------------------------------
  // 4. DAILY CUSTOMER SETUP & RESET
  // -------------------------------------------------------------------------
  function setupDay(dayIdx) {
    gameState.dayIndex = dayIdx;
    gameState.level = dayIdx + 1;
    gameState.dayName = DAYS_OF_WEEK[dayIdx % DAYS_OF_WEEK.length];
    gameState.maxBags = BASE_MAX_BAGS + (gameState.upgrades.cargoTier || 0) * 6;
    gameState.bags = gameState.maxBags;
    gameState.nosCharges = gameState.upgrades.nosUnlocked ? 5 : 0;
    gameState.donutCharges = gameState.upgrades.donutUnlocked ? 5 : 0;
    gameState.servedCount = 0;
    gameState.furiousEscapeCount = 0;
    gameState.bonusTargetsHit = 0;
    gameState.bonusUnlocked = false;
    gameState.dayComplete = false;
    gameState.gameOver = false;

    // Clear active projectiles, donuts, decals & old customer NPCs
    for (const b of activeBags) gameplayRoot.remove(b.mesh);
    activeBags.length = 0;
    for (const r of activeRocks) gameplayRoot.remove(r.mesh);
    activeRocks.length = 0;
    for (const d of activeDonuts) gameplayRoot.remove(d.mesh);
    activeDonuts.length = 0;
    for (const s of splatDecals) {
      gameplayRoot.remove(s);
      s.geometry.dispose();
    }
    splatDecals.length = 0;
    for (const db of deliveredBagMeshes) gameplayRoot.remove(db);
    deliveredBagMeshes.length = 0;
    for (const bp of resultBurstParticles) gameplayRoot.remove(bp.mesh);
    resultBurstParticles.length = 0;
    for (const c of customerNpcs) gameplayRoot.remove(c.visual.npc);
    customerNpcs.length = 0;

    syncCruisersForLevel(gameState.level);

    for (const car of trafficCars) {
      car.pursuitTimer = 0;
      car.sirenCooldown = 0;
      car.postPursuitGrace = 0;
      car.hitCooldown = 0;
      car.ramCooldown = 0;
      car.returningToPatrol = false;
      car.t = car.startT;
      const pose = getPatrolPose(car.loopHalf, car.t);
      car.x = pose.x;
      car.z = pose.z;
      car.yaw = pose.yaw;
      car.mesh.position.set(pose.x, 0, pose.z);
      car.mesh.rotation.y = pose.yaw;
      if (car.redBar) car.redBar.visible = false;
      if (car.blueBar) car.blueBar.visible = false;
    }
    for (const fc of footCops) {
      fc.hitCooldown = 0;
      fc.stunTimer = 0;
      fc.mesh.rotation.x = 0;
    }
    for (const bc of bikeCops) {
      bc.hitCooldown = 0;
      bc.stunTimer = 0;
      bc.mesh.rotation.z = 0;
    }

    neighborhood.resetRoundProps();

    // Decrement cooldownDays on blacklisted houses; select active customers for today
    const eligible = [];
    for (const h of neighborhood.houseRecords) {
      if (h.cooldownDays > 0) {
        h.cooldownDays = Math.max(0, h.cooldownDays - 1);
      }
      h.isCustomer = false;
      h.servedToday = false;
      h.furiousToday = false;
      h.porchBeaconMat.opacity = 0.0;
      h.porchBeacon.visible = false;
      if (h.cooldownDays === 0) {
        eligible.push(h);
      }
    }

    // Shuffle eligible houses deterministically-ish and pick target customer count (8 on Day 1, +1/day up to 14)
    const desiredCount = Math.min(eligible.length, 8 + Math.min(6, dayIdx));
    for (let i = eligible.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [eligible[i], eligible[j]] = [eligible[j], eligible[i]];
    }
    const chosen = eligible.slice(0, desiredCount);
    gameState.totalCustomers = chosen.length;

    chosen.forEach((h, idx) => {
      h.isCustomer = true;
      h.porchBeacon.visible = true;
      h.porchBeaconMat.color.setHex(0x39ff14);
      h.porchBeaconMat.opacity = 0.72;

      // Pick spawn behavior covering all 4 house delivery target types:
      // openWindow (1000), openDoor (750), outside yard/garage/parkedCar (500), porch (250)
      const modes = ['openWindow', 'openDoor', 'frontDoor', 'sideDoor', 'garage'];
      if (h.spawnPoints.parkedCar) modes.push('parkedCar');
      const spawnMode = modes[idx % modes.length];
      const homePos = (h.spawnPoints[spawnMode] || h.porchPos).clone();
      const emergeTarget =
        spawnMode === 'openWindow' || spawnMode === 'openDoor'
          ? homePos.clone()
          : h.porchPos.clone().lerp(h.streetFrontPos, 0.38);

      const visual = buildCustomerNpcMesh(shirtPalette[idx % shirtPalette.length]);
      visual.npc.position.copy(homePos);
      // Customers in openWindow, openDoor, or parkedCar are visible at their post right away
      visual.npc.visible =
        spawnMode === 'openWindow' || spawnMode === 'openDoor' || spawnMode === 'parkedCar';
      if (spawnMode === 'openWindow' || spawnMode === 'openDoor') {
        visual.npc.rotation.y = h.facingYaw;
      }
      gameplayRoot.add(visual.npc);

      customerNpcs.push({
        house: h,
        visual,
        spawnMode,
        homePos,
        emergeTarget,
        pos: homePos.clone(),
        state: 'waiting', // 'waiting' | 'emerging' | 'ready' | 'furious' | 'served' | 'escaped'
        emergeSpeed: Math.random() < 0.5 ? 0.032 : 0.074, // Sometimes slow, sometimes quick!
        rockCooldown: 0.7 + Math.random() * 0.5,
      });
    });
  }

  function startNewGame() {
    gameState.score = 0;
    gameState.bankPoints = 0;
    gameState.servedTotal = 0;
    gameState.vandalismCount = 0;
    gameState.upgrades = createInitialUpgrades();
    syncUpgradesToSystems(0);
    for (const h of neighborhood.houseRecords) {
      h.cooldownDays = 0;
    }
    physics.resetToStart(false);
    setupDay(0);
  }

  function startNextDay() {
    syncUpgradesToSystems(0);
    physics.resetToStart(true); // Preserve remaining health/tires across days unless repaired!
    setupDay(gameState.dayIndex + 1);
  }

  function activateNos() {
    if (gameState.dayComplete || gameState.gameOver || physics.state.countdownLocked) return false;
    if (!gameState.upgrades.nosUnlocked) {
      emitToast('UNLOCK NOS AT LEVEL 2 UPGRADE SHOP!', 'amber');
      return false;
    }
    if (gameState.nosCharges <= 0) {
      emitToast('OUT OF NOS CHARGES FOR THIS LEVEL!', 'amber');
      return false;
    }
    if (physics.state.nosBoostTimer > 0.25) {
      emitToast(`NOS ALREADY ACTIVE (${Math.ceil(physics.state.nosBoostTimer)}s)!`, 'cyan');
      return false;
    }
    gameState.nosCharges -= 1;
    physics.activateNosBoost(15.0);
    if (audioSynth.playGasBoost) audioSynth.playGasBoost();
    emitToast(`NOS INJECTED! +42% SPEED FOR 15s (${gameState.nosCharges}/5 LEFT)`, 'cyan');
    return true;
  }

  function dropDonutDecoy() {
    if (gameState.dayComplete || gameState.gameOver || physics.state.countdownLocked) return false;
    if (!gameState.upgrades.donutUnlocked) {
      emitToast('UNLOCK DONUT DECOY AT LEVEL 3 UPGRADE SHOP!', 'amber');
      return false;
    }
    if (gameState.donutCharges <= 0) {
      emitToast('OUT OF EXHAUST DONUTS FOR THIS LEVEL!', 'amber');
      return false;
    }
    const st = physics.state;
    const dropPos = st.position
      .clone()
      .addScaledVector(st.tangent, -0.024)
      .addScaledVector(st.normal, 0.002);
    const surf = neighborhood.sampleSurfaceHeight(dropPos.x, dropPos.z);
    dropPos.y = surf.y;

    const mesh = createDonutDecoyMesh();
    mesh.position.copy(dropPos);
    gameplayRoot.add(mesh);

    activeDonuts.push({
      mesh,
      pos: dropPos,
      age: 0,
    });
    gameState.donutCharges -= 1;
    if (audioSynth.playBagThrow) audioSynth.playBagThrow();
    emitToast(`DONUT DROPPED FROM EXHAUST! (${gameState.donutCharges}/5 LEFT)`, 'amber');
    return true;
  }

  function purchaseUpgrade(id) {
    const item = UPGRADE_CATALOG.find((u) => u.id === id);
    if (!item) return { ok: false, reason: 'Unknown upgrade' };
    if (gameState.level < item.minLevel) {
      return { ok: false, reason: `Requires Level ${item.minLevel}` };
    }
    const curTier = gameState.upgrades[id] || 0;
    if (curTier >= item.maxTier) {
      return { ok: false, reason: 'Maxed out' };
    }
    const cost = item.costs[curTier];
    if (gameState.bankPoints < cost) {
      return { ok: false, reason: 'Not enough upgrade points' };
    }
    gameState.bankPoints -= cost;
    gameState.upgrades[id] = curTier + 1;

    let repairDelta = 0;
    if (id === 'maxHealthTier') {
      repairDelta = 5;
    } else if (id === 'cargoTier') {
      gameState.bags = Math.min(BASE_MAX_BAGS + gameState.upgrades.cargoTier * 6, gameState.bags + 6);
    } else if (id === 'nosUnlocked') {
      gameState.nosCharges = 5;
    } else if (id === 'donutUnlocked') {
      gameState.donutCharges = 5;
    }
    syncUpgradesToSystems(repairDelta);
    if (audioSynth.playDeliveryChime) audioSynth.playDeliveryChime();
    return { ok: true, tier: gameState.upgrades[id] };
  }

  function purchaseColor(colorId) {
    const col = TRUCK_COLORS.find((c) => c.id === colorId);
    if (!col) return { ok: false, reason: 'Unknown color' };
    const unlocked = gameState.upgrades.unlockedColors;
    if (!unlocked.includes(colorId)) {
      if (gameState.bankPoints < col.cost) {
        return { ok: false, reason: 'Not enough upgrade points' };
      }
      gameState.bankPoints -= col.cost;
      unlocked.push(colorId);
    }
    gameState.upgrades.truckColorId = colorId;
    syncUpgradesToSystems(0);
    if (audioSynth.playDeliveryChime) audioSynth.playDeliveryChime();
    return { ok: true, color: col };
  }

  function repairTruckPatch() {
    const REPAIR_COST = 200;
    if (physics.state.health >= physics.state.maxHealth) {
      return { ok: false, reason: 'Truck already at max HP' };
    }
    if (gameState.bankPoints < REPAIR_COST) {
      return { ok: false, reason: 'Need 200 PTS' };
    }
    gameState.bankPoints -= REPAIR_COST;
    const healed = physics.healHealth(5);
    if (audioSynth.playPickupHealth) audioSynth.playPickupHealth();
    return { ok: true, healed };
  }

  startNewGame();

  // -------------------------------------------------------------------------
  // 5. SMART BALLISTIC PUDDING BAG THROWING (AUTO-PORCH, STRAIGHT-LINE & AIM)
  // -------------------------------------------------------------------------
  function computeBallisticVelocity(startPos, targetPos, gravity = 1.05) {
    const dx = targetPos.x - startPos.x;
    const dy = targetPos.y - startPos.y;
    const dz = targetPos.z - startPos.z;
    const horizDist = Math.hypot(dx, dz);
    const cargoSpeedScale = 1.0 - Math.min(0.24, (gameState.upgrades.cargoTier || 0) * 0.07);
    const flightT = THREE.MathUtils.clamp((0.16 + horizDist * 1.25) * cargoSpeedScale, 0.18, 0.72);
    return new THREE.Vector3(
      dx / flightT,
      (dy + 0.5 * gravity * flightT * flightT) / flightT,
      dz / flightT
    );
  }

  function findSmartDriveByTarget(windowPos, throwDir, tangent) {
    // 1) Check straight-line alignment out Driver's or Passenger's side window
    //    with any Open Window, Open Door, or Homeowner NPC in the yard!
    let bestAligned = null;
    let bestAlignedScore = Infinity;

    for (const npcRec of customerNpcs) {
      if (npcRec.state === 'served' || npcRec.state === 'escaped') continue;
      const candidates = [];

      if (npcRec.visual.npc.visible || npcRec.state === 'waiting') {
        candidates.push({
          targetType: 'npc',
          pos: npcRec.pos.clone().add(new THREE.Vector3(0, 0.011, 0)),
          npcRec,
        });
      }
      if (npcRec.state !== 'furious') {
        for (const ot of npcRec.house.openTargets) {
          candidates.push({
            targetType: ot.type,
            pos: ot.worldPos.clone(),
            npcRec,
          });
        }
      }

      for (const cand of candidates) {
        const rx = cand.pos.x - windowPos.x;
        const rz = cand.pos.z - windowPos.z;
        const lateralDist = rx * throwDir.x + rz * throwDir.z;
        const forwardOffset = rx * tangent.x + rz * tangent.z;
        if (lateralDist < 0.018 || lateralDist > 0.36) continue;

        // Pretty darn close to a straight perpendicular line from the truck side window!
        const straightTol = Math.max(0.038, lateralDist * 0.25);
        if (Math.abs(forwardOffset) <= straightTol) {
          const priorityBias =
            cand.targetType === 'open_window'
              ? 0.0
              : cand.targetType === 'open_door'
              ? 0.004
              : 0.008;
          const rankScore = Math.abs(forwardOffset) + lateralDist * 0.08 + priorityBias;
          if (rankScore < bestAlignedScore) {
            bestAlignedScore = rankScore;
            bestAligned = {
              kind: 'straight_line',
              targetType: cand.targetType,
              targetPos: cand.pos,
              npcRec: cand.npcRec,
            };
          }
        }
      }
    }

    if (bestAligned) return bestAligned;

    // 2) Otherwise (driving by a house without aiming), auto-target onto the House Porch!
    let bestPorch = null;
    let bestPorchScore = Infinity;

    // Prefer active unserved customer houses first, then any nearby house porch
    const pools = [
      customerNpcs.filter((c) => c.state !== 'served' && c.state !== 'escaped' && c.state !== 'furious'),
      neighborhood.houseRecords.map((h) => ({ house: h, npcRec: null })),
    ];

    for (const pool of pools) {
      for (const entry of pool) {
        const h = entry.house;
        const npcRec = entry.npcRec || (entry.state !== undefined ? entry : null);
        const rx = h.porchPos.x - windowPos.x;
        const rz = h.porchPos.z - windowPos.z;
        const lateralDist = rx * throwDir.x + rz * throwDir.z;
        const forwardOffset = rx * tangent.x + rz * tangent.z;
        if (lateralDist < 0.016 || lateralDist > 0.36 || Math.abs(forwardOffset) > 0.26) continue;

        const score = Math.abs(forwardOffset) * 1.4 + Math.abs(lateralDist - 0.14) * 0.45;
        if (score < bestPorchScore) {
          bestPorchScore = score;
          bestPorch = {
            kind: 'porch_auto',
            targetType: 'porch',
            targetPos: h.porchPos.clone().add(new THREE.Vector3(0, 0.006, 0)),
            house: h,
            npcRec,
          };
        }
      }
      if (bestPorch) return bestPorch;
    }

    return null;
  }

  function throwPuddingBag(side, opts = {}) {
    if (gameState.dayComplete || gameState.gameOver || physics.state.countdownLocked) return false;
    if (gameState.activeThrowCooldown > 0) return false;
    if (gameState.bags <= 0) {
      emitToast('OUT OF PUDDING BAGS! HIT A SUPPLY CRATE!', 'amber');
      return false;
    }

    const st = physics.state;
    let effectiveSide = side === 'left' ? 'left' : 'right';
    const hasManualAim = Boolean(opts && opts.aimPoint);
    if (hasManualAim) {
      const toAimX = opts.aimPoint.x - st.position.x;
      const toAimZ = opts.aimPoint.z - st.position.z;
      const sideDot = toAimX * st.right.x + toAimZ * st.right.z;
      effectiveSide = sideDot >= 0 ? 'right' : 'left';
    }

    const dirSign = effectiveSide === 'left' ? -1 : 1;
    // st.right points to Passenger side (+1), -st.right points to Driver side (-1)
    const throwDir = st.right.clone().multiplyScalar(dirSign);

    const mesh = createThrownBagMesh();
    const startPos = st.position
      .clone()
      .addScaledVector(st.normal, 0.015)
      .addScaledVector(st.tangent, 0.004)
      .addScaledVector(throwDir, 0.010);
    mesh.position.copy(startPos);
    gameplayRoot.add(mesh);

    let velocity;
    let autoTarget = null;
    let aimPoint = null;

    if (hasManualAim) {
      aimPoint = opts.aimPoint.clone();
      velocity = computeBallisticVelocity(startPos, aimPoint, 1.05);
    } else {
      autoTarget = findSmartDriveByTarget(startPos, throwDir, st.tangent);
      if (autoTarget) {
        velocity = computeBallisticVelocity(startPos, autoTarget.targetPos, 1.05);
      } else {
        const cargoBoost = (gameState.upgrades.cargoTier || 0) * 0.035;
        velocity = st.tangent
          .clone()
          .multiplyScalar(st.speed * 0.72)
          .addScaledVector(throwDir, 0.34 + cargoBoost)
          .addScaledVector(st.normal, 0.19);
      }
    }

    activeBags.push({
      mesh,
      pos: startPos,
      vel: velocity,
      age: 0,
      spinX: (Math.random() - 0.5) * 18,
      spinZ: (Math.random() - 0.5) * 18,
      manualAim: hasManualAim,
      aimPoint,
      autoTarget,
    });

    gameState.bags -= 1;
    gameState.activeThrowCooldown = Math.max(
      0.09,
      0.18 - (gameState.upgrades.magnetThrowTier || 0) * 0.04
    );
    if (audioSynth.playBagThrow) audioSynth.playBagThrow();
    return true;
  }

  function checkDayResolution() {
    if (gameState.bonusUnlocked || gameState.gameOver) return;
    const allResolved = customerNpcs.every(
      (c) => c.state === 'served' || c.state === 'escaped'
    );
    if (allResolved && customerNpcs.length > 0) {
      gameState.bonusUnlocked = true;
      physics.state.bonusUnlocked = true;
      neighborhood.setBonusGateOpen(true);
      emitToast('SHIFT SERVED! DRIVE NORTH TO BONUS COURSE!', 'cyan');
      if (audioSynth.playLapChime) audioSynth.playLapChime();
    }
  }

  function makeCustomerFurious(npcRec, reasonText) {
    if (npcRec.state === 'furious' || npcRec.state === 'served' || npcRec.state === 'escaped') return;
    npcRec.state = 'furious';
    npcRec.house.furiousToday = true;
    npcRec.house.porchBeaconMat.color.setHex(0xff2a1e);
    npcRec.house.porchBeaconMat.opacity = 0.85;
    npcRec.visual.npc.visible = true;
    npcRec.visual.faceMat.color.setHex(0xff1818);
    npcRec.visual.faceMat.emissive.setHex(0x660000);
    npcRec.visual.readyIcon.visible = false;
    npcRec.visual.excl.visible = true;
    npcRec.visual.quest.visible = true;
    npcRec.rockCooldown = 0.45;
    spawnHouseResultBurst(npcRec.house.porchPos, false);
    vfx.spawnQuarksBurst(npcRec.house.porchPos, false);
    vfx.spawnTroikaPopup(npcRec.house.porchPos, 'MISSED!', 0xff3b30);
    if (onDeliveryResultCallback) {
      onDeliveryResultCallback({ house: npcRec.house, success: false, reasonText });
    }
    if (audioSynth.playAngryShout) audioSynth.playAngryShout();
    emitToast(reasonText || `${npcRec.house.name.toUpperCase()} IS FURIOUS!`, 'red');
  }

  function serveCustomer(npcRec, points, label) {
    const wasFurious = npcRec.state === 'furious';
    npcRec.state = 'served';
    npcRec.house.servedToday = true;
    npcRec.house.furiousToday = false;
    npcRec.house.porchBeaconMat.opacity = 0.0;
    npcRec.house.porchBeacon.visible = false;
    npcRec.visual.npc.visible = true;
    npcRec.visual.faceMat.color.setHex(0xebc19e);
    npcRec.visual.faceMat.emissive.setHex(0x000000);
    npcRec.visual.excl.visible = false;
    npcRec.visual.quest.visible = false;
    npcRec.visual.readyIcon.visible = false;
    npcRec.visual.servedIcon.visible = true;

    // Leave a neat delivered pudding bag sitting on the customer's porch as visual proof
    const porchBag = createThrownBagMesh();
    const pSurf = neighborhood.sampleSurfaceHeight(npcRec.house.porchPos.x, npcRec.house.porchPos.z);
    porchBag.position.set(
      npcRec.house.porchPos.x,
      Math.max(npcRec.house.porchPos.y, pSurf.y) + 0.0020,
      npcRec.house.porchPos.z
    );
    porchBag.rotation.y = npcRec.house.facingYaw + (Math.random() - 0.5) * 0.6;
    porchBag.scale.setScalar(1.25);
    gameplayRoot.add(porchBag);
    deliveredBagMeshes.push(porchBag);

    spawnHouseResultBurst(npcRec.house.porchPos, true);
    vfx.spawnQuarksBurst(npcRec.house.porchPos, true);
    vfx.spawnTroikaPopup(npcRec.house.porchPos, `+${points}`, 0x39ff14);
    if (onDeliveryResultCallback) {
      onDeliveryResultCallback({ house: npcRec.house, success: true, points, label });
    }

    gameState.servedCount += 1;
    gameState.servedTotal += 1;
    addScore(points);
    if (audioSynth.playDeliveryChime) audioSynth.playDeliveryChime();
    emitToast(
      wasFurious ? `PACIFIED ${npcRec.house.name.toUpperCase()}! +${points}` : `${label} +${points}`,
      'green'
    );
    checkDayResolution();
  }

  function serveCustomerByAi(npcRec, aiAgent, points = 500) {
    if (!npcRec || npcRec.state === 'served' || npcRec.state === 'escaped') return false;
    npcRec.state = 'served';
    npcRec.house.servedToday = true;
    npcRec.house.furiousToday = false;
    npcRec.house.porchBeaconMat.opacity = 0.0;
    npcRec.house.porchBeacon.visible = false;
    npcRec.visual.npc.visible = true;
    npcRec.visual.faceMat.color.setHex(0xebc19e);
    npcRec.visual.faceMat.emissive.setHex(0x000000);
    npcRec.visual.excl.visible = false;
    npcRec.visual.quest.visible = false;
    npcRec.visual.readyIcon.visible = false;
    npcRec.visual.servedIcon.visible = true;

    const porchBag = createThrownBagMesh();
    const pSurf = neighborhood.sampleSurfaceHeight(npcRec.house.porchPos.x, npcRec.house.porchPos.z);
    porchBag.position.set(
      npcRec.house.porchPos.x,
      Math.max(npcRec.house.porchPos.y, pSurf.y) + 0.0020,
      npcRec.house.porchPos.z
    );
    porchBag.rotation.y = npcRec.house.facingYaw + (Math.random() - 0.5) * 0.6;
    porchBag.scale.setScalar(1.25);
    gameplayRoot.add(porchBag);
    deliveredBagMeshes.push(porchBag);

    spawnHouseResultBurst(npcRec.house.porchPos, true);
    vfx.spawnQuarksBurst(npcRec.house.porchPos, true);
    vfx.spawnTroikaPopup(npcRec.house.porchPos, `${aiAgent.callsign} +${points}`, aiAgent.colorNum || 0x00e5ff);
    if (onDeliveryResultCallback) {
      onDeliveryResultCallback({ house: npcRec.house, success: true, points, label: aiAgent.callsign });
    }

    gameState.servedCount += 1;
    if (coopManager?.isTeammate(aiAgent.id)) {
      addScore(points);
      emitToast(`CO-OP ALLY ${aiAgent.callsign} SERVED ${npcRec.house.name.toUpperCase()}! +${points}`, 'green');
    } else {
      emitToast(`${aiAgent.callsign} SERVED ${npcRec.house.name.toUpperCase()}! (+${points})`, 'cyan');
    }
    checkDayResolution();
    return true;
  }

  function spawnAiPuddingThrow(startPos, targetPos, npcRec, aiAgent, points = 500) {
    const mesh = createThrownBagMesh();
    mesh.position.copy(startPos);
    gameplayRoot.add(mesh);
    const vel = computeBallisticVelocity(startPos, targetPos, 1.05);
    activeBags.push({
      mesh,
      pos: startPos.clone(),
      vel,
      age: 0,
      spinX: (Math.random() - 0.5) * 16,
      spinZ: (Math.random() - 0.5) * 16,
      manualAim: false,
      aimPoint: null,
      autoTarget: null,
      aiOwner: aiAgent,
      aiNpcRec: npcRec,
      aiPoints: points,
    });
    if (audioSynth.playBagThrow) audioSynth.playBagThrow();
  }

  function spawnAiCombatBagThrow(startPos, targetPos, attackerAgent) {
    const mesh = createThrownBagMesh();
    mesh.position.copy(startPos);
    gameplayRoot.add(mesh);
    const vel = computeBallisticVelocity(startPos, targetPos, 1.05);
    activeBags.push({
      mesh,
      pos: startPos.clone(),
      vel,
      age: 0,
      spinX: (Math.random() - 0.5) * 16,
      spinZ: (Math.random() - 0.5) * 16,
      manualAim: false,
      aimPoint: null,
      autoTarget: null,
      aiCombatOwner: attackerAgent,
    });
    if (audioSynth.playBagThrow) audioSynth.playBagThrow();
  }

  function awardTruckDestroyBounty(victimName, droppedBags, worldPos = null) {
    const bagGain = Math.max(1, Math.round(Number(droppedBags) || 1));
    const ptsBonus = 2000; // Double open window delivery (2 x 1000)
    gameState.maxBags = Math.max(gameState.maxBags, gameState.bags + bagGain);
    gameState.bags += bagGain;
    addScore(ptsBonus);
    if (worldPos) {
      vfx.spawnQuarksBurst(worldPos, true);
      vfx.spawnTroikaPopup(worldPos, `KO +${ptsBonus} +${bagGain} BAGS`, 0xffcc00);
    }
    if (audioSynth.playDeliveryChime) audioSynth.playDeliveryChime();
    emitToast(
      `DESTROYED ${String(victimName || 'RIVAL').toUpperCase()}! +${ptsBonus} PTS & +${bagGain} BAGS (25% LOOT)!`,
      'green'
    );
  }

  function addScore(pts, { fromCoopSync = false } = {}) {
    if (coopManager?.active) {
      const updatedGroup = coopManager.addGroupPoints(pts);
      gameState.score = updatedGroup;
      if (!fromCoopSync && !coopManager.partnerIsAi && convoyMultiplayer?.isActive?.() && coopManager.partnerId) {
        convoyMultiplayer.sendCoopSignal(
          { kind: 'scoreSync', groupScore: updatedGroup },
          coopManager.partnerId
        );
      }
    } else {
      gameState.score = Math.max(0, gameState.score + pts);
    }
    if (pts > 0) {
      gameState.bankPoints += pts;
    }
    if (gameState.score > gameState.highScore) {
      gameState.highScore = gameState.score;
      try {
        localStorage.setItem('red_truck_dealer_highscore', String(gameState.highScore));
      } catch (_) {}
    }
  }

  function triggerDamage(amount, reason) {
    const applied = physics.applyDamage(amount, amount >= 3 ? 'crash' : 'rock');
    if (applied) {
      gameState.lastHitReason = reason;
      if (physics.state.brokenDown && !gameState.gameOver) {
        gameState.gameOver = true;
        if (onGameOverCallback) onGameOverCallback(getSummary());
      }
    }
    return applied;
  }

  function triggerPolicePursuit(car, byBag = false, reasonText = null) {
    gameState.vandalismCount += 1;
    addScore(-250);
    if (audioSynth.playVandalismPenalty) audioSynth.playVandalismPenalty();

    const chaseDur = 8.0;
    if (car.pursuitTimer <= 0) {
      car.pursuitTimer = chaseDur;
      car.sirenCooldown = 0.0;
      car.postPursuitGrace = 0;
      car.returningToPatrol = false;
      emitToast(
        reasonText ||
          (byBag
            ? 'VANDALISM! PELTED 5-O -250 · 8s PURSUIT!'
            : 'VANDALISM! HIT 5-O CRUISER -250 · 8s PURSUIT!'),
        'red'
      );
    } else {
      emitToast('VANDALISM! HIT 5-O AGAIN -250', 'red');
    }
  }

  function triggerNearbyCruisersOnOfficerRunOver(truckPos, officerLabel) {
    let alertedCount = 0;
    for (const car of trafficCars) {
      if (!car.isPolice) continue;
      const dist = Math.hypot(car.x - truckPos.x, car.z - truckPos.z);
      if (dist < THREE_CAR_LENGTHS) {
        alertedCount += 1;
        car.pursuitTimer = 8.0;
        car.sirenCooldown = 0.0;
        car.postPursuitGrace = 0;
        car.returningToPatrol = false;
      }
    }
    if (alertedCount > 0) {
      if (audioSynth.playVandalismPenalty) audioSynth.playVandalismPenalty();
      emitToast(`RAN OVER ${officerLabel}! 5-O WITHIN 3 CAR LENGTHS CHARGING 8s!`, 'red');
    }
    return alertedCount > 0;
  }

  function getSummary() {
    return {
      level: gameState.level,
      dayName: gameState.dayName,
      dayNumber: gameState.dayIndex + 1,
      score: gameState.score,
      bankPoints: gameState.bankPoints,
      highScore: gameState.highScore,
      servedCount: gameState.servedCount,
      servedTotal: gameState.servedTotal,
      totalCustomers: gameState.totalCustomers,
      furiousEscapeCount: gameState.furiousEscapeCount,
      vandalismCount: gameState.vandalismCount,
      bonusTargetsHit: gameState.bonusTargetsHit,
      health: physics.state.health,
      maxHealth: physics.state.maxHealth,
      poppedTires: physics.state.poppedTires,
      brokenDown: physics.state.brokenDown,
      truckColorHex: getTruckColorObj().hex,
      upgrades: { ...gameState.upgrades, unlockedColors: [...gameState.upgrades.unlockedColors] },
      nosCharges: gameState.nosCharges,
      donutCharges: gameState.donutCharges,
    };
  }

  // -------------------------------------------------------------------------
  // 6. MAIN GAMEPLAY UPDATE LOOP
  // -------------------------------------------------------------------------
  function update(dt, elapsedTime, activeCamera = null) {
    if (gameState.activeThrowCooldown > 0) {
      gameState.activeThrowCooldown = Math.max(0, gameState.activeThrowCooldown - dt);
    }

    const st = physics.state;
    const truckPos = st.position;
    vfx.update(dt, activeCamera, st);

    // Sync Yuka player proxy + obstacle-aware steering manager
    yukaPlayerProxy.position.set(truckPos.x, 0, truckPos.z);
    if (st.tangent) {
      const spd = st.speed || 0;
      yukaPlayerProxy.velocity.set(st.tangent.x * spd, 0, st.tangent.z * spd);
    }
    if (activeDonuts.length > 0) {
      yukaDonutTarget.set(activeDonuts[0].pos.x, 0, activeDonuts[0].pos.z);
    }
    yukaManager.update(dt);

    // Update 3D delivery result burst particles
    for (let i = resultBurstParticles.length - 1; i >= 0; i--) {
      const bp = resultBurstParticles[i];
      bp.age += dt;
      if (bp.age >= bp.maxAge) {
        gameplayRoot.remove(bp.mesh);
        resultBurstParticles.splice(i, 1);
        continue;
      }
      bp.vel.y -= 0.24 * dt;
      bp.mesh.position.addScaledVector(bp.vel, dt);
      bp.mesh.rotation.x += 9 * dt;
      bp.mesh.rotation.y += 11 * dt;
      const sc = Math.max(0.05, 1 - bp.age / bp.maxAge);
      bp.mesh.scale.setScalar(sc);
    }

    if (gameState.gameOver || gameState.dayComplete) {
      return;
    }

    // A. Update thrown pudding bag projectiles & check hits / splatters
    for (let i = activeBags.length - 1; i >= 0; i--) {
      const b = activeBags[i];
      b.age += dt;
      b.vel.y -= 1.05 * dt;
      b.pos.addScaledVector(b.vel, dt);
      b.mesh.position.copy(b.pos);
      b.mesh.rotation.x += b.spinX * dt;
      b.mesh.rotation.z += b.spinZ * dt;

      let resolved = false;

      const catchMult =
        (1 + (gameState.upgrades.magnetThrowTier || 0) * 0.28) *
        (b.manualAim ? 1.18 : 1.0);

      // 0) Direct AI throw target check
      if (!resolved && b.aiOwner && b.aiNpcRec) {
        if (b.pos.distanceTo(b.aiNpcRec.house.porchPos) < 0.032) {
          if (serveCustomerByAi(b.aiNpcRec, b.aiOwner, b.aiPoints || 500)) {
            b.aiOwner.score += (b.aiPoints || 500);
            b.aiOwner.servedCount += 1;
          }
          resolved = true;
        }
      }

      // 0A) PvP Delivery Bag Hits on Player, AI NPCs, and WebRTC Peers
      if (!resolved && b.aiCombatOwner) {
        const dPlayer = Math.hypot(b.pos.x - truckPos.x, b.pos.z - truckPos.z);
        if (dPlayer < 0.030 && Math.abs(b.pos.y - (truckPos.y + 0.012)) < 0.025) {
          if (!coopManager?.isTeammate(b.aiCombatOwner.id)) {
            spawnPuddingSplatter(truckPos.x, truckPos.y + 0.002, truckPos.z, 1.0);
            if (audioSynth.playPuddingSplat) audioSynth.playPuddingSplat();
            if (triggerDamage(1, `${b.aiCombatOwner.callsign} BAG HIT!`)) {
              emitToast(`${b.aiCombatOwner.callsign} PELTED YOUR TRUCK! -1 HP`, 'red');
            }
          }
          resolved = true;
        }
      }

      if (!resolved && !b.aiOwner && !b.aiCombatOwner) {
        // Player thrown bag hitting AI NPC Truck
        if (aiNpcManager) {
          const agents = aiNpcManager.getActiveAgents();
          for (const ag of agents) {
            if (ag.brokenDown) continue;
            const dAi = Math.hypot(b.pos.x - ag.position.x, b.pos.z - ag.position.z);
            if (dAi < 0.032 && Math.abs(b.pos.y - (ag.position.y + 0.012)) < 0.026) {
              if (coopManager?.isTeammate(ag.id)) {
                emitToast(`FRIENDLY SHIELD — ${ag.callsign} IS ON YOUR CO-OP TEAM!`, 'cyan');
                resolved = true;
                break;
              }
              spawnPuddingSplatter(ag.position.x, ag.position.y + 0.002, ag.position.z, 1.0);
              if (audioSynth.playPuddingSplat) audioSynth.playPuddingSplat();
              const res = aiNpcManager.damageAgent(
                ag,
                1,
                ag.position.x - b.pos.x,
                ag.position.z - b.pos.z,
                'player'
              );
              if (res.destroyed) {
                awardTruckDestroyBounty(ag.callsign, res.droppedBags, ag.position);
              } else if (res.damaged) {
                emitToast(`PELTED ${ag.callsign}! (-1 HP · ${ag.health}/${ag.maxHealth})`, 'amber');
              }
              resolved = true;
              break;
            }
          }
        }

        // Player thrown bag hitting Real WebRTC Multiplayer Peer Truck
        if (!resolved && convoyMultiplayer?.getPeersList) {
          const peers = convoyMultiplayer.getPeersList();
          for (const peer of peers) {
            if (peer.brokenDown) continue;
            const dPeer = Math.hypot(b.pos.x - peer.mesh.position.x, b.pos.z - peer.mesh.position.z);
            if (dPeer < 0.034 && Math.abs(b.pos.y - (peer.mesh.position.y + 0.012)) < 0.026) {
              if (coopManager?.isTeammate(peer.peerId)) {
                emitToast(`FRIENDLY SHIELD — ${peer.name} IS YOUR CO-OP ALLY!`, 'cyan');
                resolved = true;
                break;
              }
              spawnPuddingSplatter(peer.mesh.position.x, peer.mesh.position.y + 0.002, peer.mesh.position.z, 1.0);
              if (audioSynth.playPuddingSplat) audioSynth.playPuddingSplat();
              convoyMultiplayer.sendPvpEvent(
                {
                  kind: 'bagHit',
                  dmg: 1,
                  nx: peer.mesh.position.x - b.pos.x,
                  nz: peer.mesh.position.z - b.pos.z,
                  attackerName: localDriverNameGetter(),
                },
                peer.peerId
              );
              emitToast(`PELTED ${peer.name}! -1 HP`, 'amber');
              resolved = true;
              break;
            }
          }
        }
      }

      // 0B) Direct straight-line / auto-target arrival check (ensures crisp lock hits!)
      if (!resolved && b.autoTarget && b.autoTarget.kind === 'straight_line') {
        const at = b.autoTarget;
        if (b.pos.distanceTo(at.targetPos) < 0.026 * catchMult) {
          if (at.npcRec && at.npcRec.state !== 'served' && at.npcRec.state !== 'escaped') {
            let pts = 500;
            let label = 'OUTSIDE CUSTOMER!';
            if (at.npcRec.state === 'furious') {
              pts = 400;
              label = 'PACIFIED CUSTOMER!';
            } else if (at.targetType === 'open_window') {
              pts = 1000;
              label = 'OPEN WINDOW HOMEOWNER!';
            } else if (at.targetType === 'open_door') {
              pts = 750;
              label = 'OPEN DOOR HOMEOWNER!';
            }
            serveCustomer(at.npcRec, pts, label);
            resolved = true;
          }
        }
      }

      // 1) Check direct hit on Customer NPC (4-tier delivery points based on where homeowner is!)
      if (!resolved && !b.aiOwner) {
        for (const npcRec of customerNpcs) {
          if (npcRec.state === 'served' || npcRec.state === 'escaped') continue;
          const dNpc = Math.hypot(b.pos.x - npcRec.pos.x, b.pos.z - npcRec.pos.z);
          if (dNpc < 0.026 * catchMult && Math.abs(b.pos.y - (npcRec.pos.y + 0.012)) < 0.028 * catchMult) {
            let pts = 500;
            let label = 'OUTSIDE CUSTOMER!';
            if (npcRec.state === 'furious') {
              pts = 400;
              label = 'PACIFIED CUSTOMER!';
            } else if (npcRec.spawnMode === 'openWindow') {
              pts = 1000;
              label = 'OPEN WINDOW HOMEOWNER!';
            } else if (npcRec.spawnMode === 'openDoor') {
              pts = 750;
              label = 'OPEN DOOR HOMEOWNER!';
            }
            serveCustomer(npcRec, pts, label);
            resolved = true;
            break;
          }
        }
      }

      // 2) Check Open Windows (1st Highest: 1000) & Open Doors (2nd Highest: 750) on Customer Houses
      if (!resolved) {
        for (const npcRec of customerNpcs) {
          if (npcRec.state === 'served' || npcRec.state === 'escaped' || npcRec.state === 'furious') continue;
          for (const ot of npcRec.house.openTargets) {
            const dOpen = b.pos.distanceTo(ot.worldPos);
            if (dOpen < ot.radius * catchMult) {
              const isWin = ot.type === 'open_window';
              serveCustomer(
                npcRec,
                isWin ? 1000 : 750,
                isWin ? 'OPEN WINDOW HOMEOWNER!' : 'OPEN DOOR HOMEOWNER!'
              );
              resolved = true;
              break;
            }
          }
          if (resolved) break;
        }
      }

      // 3) Check Closed Windows on ALL Houses -> VANDALISM PENALTY (-150 pts)!
      //    (Auto-targeted drive-by bags fly cleanly to their locked porch/window/door without false-shattering!)
      if (!resolved && !b.autoTarget) {
        for (const h of neighborhood.houseRecords) {
          for (const cw of h.closedWindows) {
            if (cw.broken) continue;
            if (b.pos.distanceTo(cw.worldPos) < cw.radius) {
              cw.broken = true;
              cw.paneMesh.material = neighborhood.brokenWindowMat;
              gameState.vandalismCount += 1;
              addScore(-150);
              if (audioSynth.playGlassShatter) audioSynth.playGlassShatter();
              if (audioSynth.playVandalismPenalty) audioSynth.playVandalismPenalty();
              emitToast('VANDALISM! BROKEN WINDOW -150', 'red');
              spawnPuddingSplatter(cw.worldPos.x, 0.0022, cw.worldPos.z, 1.1);
              if (h.isCustomer) {
                const owner = customerNpcs.find((c) => c.house === h);
                if (owner) makeCustomerFurious(owner, `${h.name.toUpperCase()} HEARD GLASS SHATTER!`);
              }
              resolved = true;
              break;
            }
          }
          if (resolved) break;
        }
      }

      // 4) Check Throwing Bag Hit on Police Cruiser -> VANDALISM (-250) + 8-Second Ramming Pursuit!
      if (!resolved) {
        for (const car of trafficCars) {
          if (!car.isPolice) continue;
          const dPolice = Math.hypot(b.pos.x - car.x, b.pos.z - car.z);
          if (dPolice < 0.026 && Math.abs(b.pos.y - 0.010) < 0.022) {
            spawnPuddingSplatter(car.x, 0.0020, car.z, 1.0);
            if (audioSynth.playPuddingSplat) audioSynth.playPuddingSplat();
            triggerPolicePursuit(car, true);
            resolved = true;
            break;
          }
        }
      }

      // 5) Check Bonus Target: Police Officers on Foot (+400 pts)
      if (!resolved) {
        for (const fc of footCops) {
          if (fc.hitCooldown > 0) continue;
          const dFc = Math.hypot(b.pos.x - fc.x, b.pos.z - fc.z);
          if (dFc < 0.024 && Math.abs(b.pos.y - (fc.y + 0.012)) < 0.024) {
            fc.hitCooldown = 4.0;
            fc.stunTimer = 1.4;
            addScore(400);
            spawnPuddingSplatter(fc.x, fc.y, fc.z, 0.9);
            if (audioSynth.playDeliveryChime) audioSynth.playDeliveryChime();
            emitToast('OFFICER ON FOOT SPLAT! +400', 'cyan');
            resolved = true;
            break;
          }
        }
      }

      // 6) Check Bonus Target: Police Officers Riding Bicycles (+500 pts)
      if (!resolved) {
        for (const bc of bikeCops) {
          if (bc.hitCooldown > 0) continue;
          const dBc = Math.hypot(b.pos.x - bc.x, b.pos.z - bc.z);
          if (dBc < 0.026 && Math.abs(b.pos.y - (bc.y + 0.012)) < 0.024) {
            bc.hitCooldown = 4.0;
            bc.stunTimer = 1.4;
            addScore(500);
            spawnPuddingSplatter(bc.x, bc.y, bc.z, 0.95);
            if (audioSynth.playDeliveryChime) audioSynth.playDeliveryChime();
            emitToast('BICYCLE COP BONUS! +500', 'cyan');
            resolved = true;
            break;
          }
        }
      }

      // 7) Check Bonus Target: Sidewalk A-Frame Signs with "BBR" Logo (+300 pts)
      if (!resolved && neighborhood.bbrSigns) {
        for (const sign of neighborhood.bbrSigns) {
          if (sign.hit) continue;
          if (b.pos.distanceTo(sign.worldPos) < sign.radius) {
            sign.hit = true;
            sign.pivot.rotation.x = Math.PI * 0.46;
            addScore(300);
            spawnPuddingSplatter(sign.x, 0.0025, sign.z, 0.9);
            if (audioSynth.playDeliveryChime) audioSynth.playDeliveryChime();
            emitToast('BBR A-FRAME SIGN BONUS! +300', 'cyan');
            resolved = true;
            break;
          }
        }
      }

      // 8) Check Bonus Course Target Cutouts
      if (!resolved && st.inBonusCourse) {
        for (const bt of neighborhood.bonusTargets) {
          if (bt.hit) continue;
          if (b.pos.distanceTo(bt.worldPos) < bt.radius) {
            bt.hit = true;
            bt.boardMat.color.setHex(0x32d74b);
            bt.boardMat.emissive.setHex(0x32d74b);
            bt.mesh.rotation.x = Math.PI * 0.42;
            gameState.bonusTargetsHit += 1;
            addScore(250);
            if (audioSynth.playDeliveryChime) audioSynth.playDeliveryChime();
            emitToast('BONUS TARGET NAILED! +250', 'cyan');
            resolved = true;
            break;
          }
        }
      }

      // 9) Check Ground / Porch landing (Porch = lowest house delivery tier: +250 pts)
      if (!resolved) {
        const surf = neighborhood.sampleSurfaceHeight(b.pos.x, b.pos.z);
        if (b.pos.y <= surf.y + 0.004 || b.age > 2.2) {
          // Did it land on an active customer's porch?
          let porchServed = false;
          const porchCatchMult = 1 + (gameState.upgrades.magnetThrowTier || 0) * 0.25;
          for (const npcRec of customerNpcs) {
            if (npcRec.state === 'served' || npcRec.state === 'escaped' || npcRec.state === 'furious') continue;
            const dPorch = Math.hypot(b.pos.x - npcRec.house.porchPos.x, b.pos.z - npcRec.house.porchPos.z);
            if (dPorch < npcRec.house.porchRadius * porchCatchMult * 1.15) {
              serveCustomer(npcRec, 250, 'PORCH DELIVERY!');
              porchServed = true;
              break;
            }
          }

          if (!porchServed && b.autoTarget && b.autoTarget.kind === 'porch_auto') {
            // Landed cleanly on a non-customer neighbor's porch
            spawnPuddingSplatter(b.pos.x, surf.y, b.pos.z, 0.85);
            if (audioSynth.playPuddingSplat) audioSynth.playPuddingSplat();
          } else if (!porchServed) {
            // Missed bag breaks apart & leaves light-yellow splatter!
            spawnPuddingSplatter(b.pos.x, surf.y, b.pos.z, 1.0);
            if (audioSynth.playPuddingSplat) audioSynth.playPuddingSplat();

            // Any active unserved customer near this missed splatter becomes FURIOUS!
            for (const npcRec of customerNpcs) {
              if (npcRec.state === 'served' || npcRec.state === 'escaped' || npcRec.state === 'furious') continue;
              const dHouse = Math.hypot(
                b.pos.x - npcRec.house.lotCenterX,
                b.pos.z - npcRec.house.lotCenterZ
              );
              const dNpc = Math.hypot(b.pos.x - npcRec.pos.x, b.pos.z - npcRec.pos.z);
              if (dHouse < 0.14 || dNpc < 0.12) {
                makeCustomerFurious(npcRec, `${npcRec.house.name.toUpperCase()} MISSED! CHASE!`);
              }
            }
          }
          resolved = true;
        }
      }

      if (resolved) {
        gameplayRoot.remove(b.mesh);
        activeBags.splice(i, 1);
      }
    }

    // B. Update Customer NPC AI (emerge, check truck hurt proximity, furious chase & rock throws)
    for (const npcRec of customerNpcs) {
      if (npcRec.state === 'served' || npcRec.state === 'escaped') continue;

      const dTruckToHouse = Math.hypot(
        truckPos.x - npcRec.house.lotCenterX,
        truckPos.z - npcRec.house.lotCenterZ
      );
      const dTruckToNpc = Math.hypot(
        truckPos.x - npcRec.pos.x,
        truckPos.z - npcRec.pos.z
      );

      if (npcRec.state === 'waiting') {
        if (dTruckToHouse < 0.36) {
          npcRec.state = 'emerging';
          npcRec.visual.npc.visible = true;
          npcRec.visual.readyIcon.visible = true;
        }
      } else if (npcRec.state === 'emerging') {
        const dx = npcRec.emergeTarget.x - npcRec.pos.x;
        const dz = npcRec.emergeTarget.z - npcRec.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.004) {
          npcRec.pos.x += (dx / dist) * npcRec.emergeSpeed * dt;
          npcRec.pos.z += (dz / dist) * npcRec.emergeSpeed * dt;
          npcRec.visual.npc.rotation.y = Math.atan2(dx, dz);
          npcRec.visual.legL.rotation.x = Math.sin(elapsedTime * 14) * 0.45;
          npcRec.visual.legR.rotation.x = -Math.sin(elapsedTime * 14) * 0.45;
        } else {
          npcRec.state = 'ready';
          npcRec.visual.legL.rotation.x = 0;
          npcRec.visual.legR.rotation.x = 0;
        }
      }

      // Check if truck gets too close & bumps/hurts waiting/emerging homeowner BEFORE serving
      if (
        (npcRec.state === 'waiting' || npcRec.state === 'emerging' || npcRec.state === 'ready') &&
        npcRec.visual.npc.visible &&
        dTruckToNpc < 0.027
      ) {
        makeCustomerFurious(npcRec, `ALMOST RAN OVER ${npcRec.house.name.toUpperCase()}!`);
      }

      if (npcRec.state === 'furious') {
        // Bob ! and ? symbols overhead
        npcRec.visual.excl.position.y = 0.0265 + Math.sin(elapsedTime * 10) * 0.0022;
        npcRec.visual.quest.position.y = 0.0265 + Math.cos(elapsedTime * 10) * 0.0022;

        // If player escaped >= 1.5-2 houses away from the customer's house, they give up & blacklist 2-3 days
        if (dTruckToHouse >= CHASE_GIVEUP_DIST) {
          npcRec.state = 'escaped';
          npcRec.house.cooldownDays = 2 + Math.floor(Math.random() * 2); // 2-3 days!
          npcRec.house.porchBeaconMat.opacity = 0.0;
          npcRec.house.porchBeacon.visible = false;
          npcRec.visual.npc.visible = false;
          npcRec.visual.excl.visible = false;
          npcRec.visual.quest.visible = false;
          gameState.furiousEscapeCount += 1;
          emitToast(
            `${npcRec.house.name.toUpperCase()} GAVE UP! BLACKLISTED ${npcRec.house.cooldownDays} DAYS!`,
            'amber'
          );
          checkDayResolution();
          continue;
        }

        // Sprint after the F-150!
        const chaseDx = truckPos.x - npcRec.pos.x;
        const chaseDz = truckPos.z - npcRec.pos.z;
        const chaseDist = Math.hypot(chaseDx, chaseDz);
        const chaseSpeed = 0.098;
        if (chaseDist > 0.024) {
          npcRec.pos.x += (chaseDx / chaseDist) * chaseSpeed * dt;
          npcRec.pos.z += (chaseDz / chaseDist) * chaseSpeed * dt;
          npcRec.visual.npc.rotation.y = Math.atan2(chaseDx, chaseDz);
          npcRec.visual.legL.rotation.x = Math.sin(elapsedTime * 18) * 0.65;
          npcRec.visual.legR.rotation.x = -Math.sin(elapsedTime * 18) * 0.65;
        }

        // Chuck rocks at the F-150! (Scrambler slows rock throws by +45%)
        npcRec.rockCooldown -= dt;
        if (npcRec.rockCooldown <= 0 && chaseDist < 0.34) {
          const spamSlow = gameState.upgrades.scramblerUnlocked ? 1.45 : 1.0;
          npcRec.rockCooldown = (1.05 + Math.random() * 0.45) * spamSlow;
          const rockMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.0032, 0), rockMat);
          const startR = npcRec.pos.clone().add(new THREE.Vector3(0, 0.014, 0));
          rockMesh.position.copy(startR);
          gameplayRoot.add(rockMesh);

          const leadTarget = truckPos.clone().addScaledVector(st.tangent, st.speed * 0.25);
          const toTruck = leadTarget.sub(startR);
          const flightT = 0.48;
          const rVel = new THREE.Vector3(
            toTruck.x / flightT,
            (toTruck.y + 0.008) / flightT + 0.5 * 0.85 * flightT,
            toTruck.z / flightT
          );
          activeRocks.push({ mesh: rockMesh, pos: startR, vel: rVel, age: 0 });
        }
      }

      const surf = neighborhood.sampleSurfaceHeight(npcRec.pos.x, npcRec.pos.z);
      npcRec.pos.y = surf.y;
      npcRec.visual.npc.position.copy(npcRec.pos);
    }

    // C. Update Thrown Rock Projectiles (-1 HP on F-150 hit!)
    for (let i = activeRocks.length - 1; i >= 0; i--) {
      const r = activeRocks[i];
      r.age += dt;
      r.vel.y -= 0.85 * dt;
      r.pos.addScaledVector(r.vel, dt);
      r.mesh.position.copy(r.pos);
      r.mesh.rotation.x += 12 * dt;

      const dTruck = Math.hypot(r.pos.x - truckPos.x, r.pos.z - truckPos.z);
      if (dTruck < 0.022 && Math.abs(r.pos.y - (truckPos.y + 0.008)) < 0.020) {
        const prevPop = st.poppedTires;
        if (triggerDamage(1, 'ROCK HIT!')) {
          if (audioSynth.playRockHit) audioSynth.playRockHit();
          if (st.poppedTires > prevPop) {
            emitToast(`TIRE BLOWN OUT! (${st.poppedTires}/4 FLAT)`, 'red');
          } else {
            emitToast(`ROCK HIT TRUCK! (${st.health}/${st.maxHealth} HP)`, 'red');
          }
        }
        gameplayRoot.remove(r.mesh);
        activeRocks.splice(i, 1);
      } else if (r.pos.y <= 0 || r.age > 2.0) {
        gameplayRoot.remove(r.mesh);
        activeRocks.splice(i, 1);
      }
    }

    // D. Update Pickups (Cigs +1, Pack +5, Bubble Stem +10, Gas Can +25% speed, Pudding Crate)
    const pickupRadius = gameState.upgrades.scramblerUnlocked ? 0.088 : 0.028;
    for (const p of neighborhood.pickups) {
      if (!p.active) continue;
      const d = Math.hypot(truckPos.x - p.x, truckPos.z - p.z);
      if (d < pickupRadius) {
        p.active = false;
        p.respawnTimer = p.type === 'pudding_crate' ? 14.0 : 28.0;
        if (p.type === 'cigarette_single') {
          const healed = physics.healHealth(1);
          addScore(50);
          if (audioSynth.playPickupHealth) audioSynth.playPickupHealth();
          emitToast(`SINGLE CIGARETTE! +${healed} HP (MAX ${st.maxHealth})`, 'green');
        } else if (p.type === 'cigarette_pack') {
          const healed = physics.healHealth(5);
          addScore(120);
          if (audioSynth.playPickupHealth) audioSynth.playPickupHealth();
          emitToast(`CIGARETTE PACK! +${healed} HP`, 'green');
        } else if (p.type === 'glass_bubble') {
          const healed = physics.healHealth(10);
          addScore(250);
          if (audioSynth.playPickupHealth) audioSynth.playPickupHealth();
          emitToast(`GLASS BUBBLE STEM! +${healed} HP`, 'cyan');
        } else if (p.type === 'gas_can') {
          const dur = 30 + Math.random() * 30; // 30-60s!
          physics.activateGasBoost(dur);
          addScore(150);
          if (audioSynth.playGasBoost) audioSynth.playGasBoost();
          emitToast(`GAS CAN! +25% SPEED FOR ${Math.round(dur)}s!`, 'amber');
        } else if (p.type === 'pudding_crate') {
          gameState.bags = gameState.maxBags;
          addScore(100);
          if (audioSynth.playPickupHealth) audioSynth.playPickupHealth();
          emitToast(`PUDDING RESTOCKED! ${gameState.maxBags} BAGS LOADED`, 'cyan');
        }
      }
    }

    // D2. Update Active Exhaust Donut Decoys (Spin + Instant 5-O Cruiser Pacification!)
    for (let i = activeDonuts.length - 1; i >= 0; i--) {
      const don = activeDonuts[i];
      don.age += dt;
      don.mesh.rotation.y += 3.2 * dt;
      don.mesh.position.y = don.pos.y + Math.sin(elapsedTime * 5 + i) * 0.0012;

      let eaten = false;
      for (const car of trafficCars) {
        if (!car.isPolice || car.pursuitTimer <= 0) continue;
        const dDonut = Math.hypot(car.x - don.pos.x, car.z - don.pos.z);
        if (dDonut < 0.040) {
          car.pursuitTimer = 0;
          car.postPursuitGrace = 2.6;
          car.returningToPatrol = true;
          car.ramCooldown = 2.0;
          if (car.redBar) car.redBar.visible = false;
          if (car.blueBar) car.blueBar.visible = false;
          if (audioSynth.playPickupHealth) audioSynth.playPickupHealth();
          addScore(350);
          emitToast('5-O ATE YOUR DONUT! CRUISER DRIVING AWAY! +350', 'cyan');
          eaten = true;
          break;
        }
      }
      if (eaten || don.age > 35.0) {
        gameplayRoot.remove(don.mesh);
        activeDonuts.splice(i, 1);
      }
    }

    // E. Knockable Hydrants, Trash Cans & BBR A-Frame Signs
    for (const prop of neighborhood.hydrantsAndCans) {
      if (prop.knocked) continue;
      const d = Math.hypot(truckPos.x - prop.x, truckPos.z - prop.z);
      if (d < 0.022 && Math.abs(st.speed) > 0.02) {
        prop.knocked = true;
        prop.vx = st.tangent.x * Math.max(0.18, Math.abs(st.speed)) * 1.4 + (Math.random() - 0.5) * 0.1;
        prop.vy = 0.24;
        prop.vz = st.tangent.z * Math.max(0.18, Math.abs(st.speed)) * 1.4 + (Math.random() - 0.5) * 0.1;
        addScore(50);
        if (audioSynth.playRailImpact) audioSynth.playRailImpact(0.6);
        emitToast(`${prop.type === 'hydrant' ? 'HYDRANT' : 'TRASH CAN'} SMASH! +50`, 'amber');
      }
    }

    if (neighborhood.bbrSigns) {
      for (const sign of neighborhood.bbrSigns) {
        if (sign.hit) continue;
        const dSign = Math.hypot(truckPos.x - sign.x, truckPos.z - sign.z);
        if (dSign < 0.023 && Math.abs(st.speed) > 0.015) {
          sign.hit = true;
          sign.pivot.rotation.x = Math.PI * 0.46;
          addScore(300);
          if (audioSynth.playDeliveryChime) audioSynth.playDeliveryChime();
          emitToast('BBR A-FRAME SIGN SMASH! +300', 'cyan');
        }
      }
    }

    // F. Moving Traffic Cars + 5-O Police Cruisers (8-second Ramming Pursuit when hit!)
    for (const car of trafficCars) {
      if (car.hitCooldown > 0) car.hitCooldown -= dt;
      if (car.ramCooldown > 0) car.ramCooldown -= dt;
      if (car.postPursuitGrace > 0) car.postPursuitGrace -= dt;

      if (car.isPolice && car.pursuitTimer > 0) {
        car.pursuitTimer -= dt;
        car.sirenCooldown -= dt;
        if (car.sirenCooldown <= 0) {
          car.sirenCooldown = 0.62;
          if (audioSynth.playSpatialSiren) audioSynth.playSpatialSiren(car.mesh.position);
          else if (audioSynth.playPoliceSirenPulse) audioSynth.playPoliceSirenPulse();
        }

        // Flash roof lights brightly while chasing!
        if (car.redBar && car.blueBar) {
          const flash = Math.floor(elapsedTime * 14) % 2 === 0;
          car.redBar.visible = flash;
          car.blueBar.visible = !flash;
        }

        if (car.pursuitTimer <= 0) {
          // Survived 8 seconds! Shut off lights/siren & drive away back to patrol
          car.pursuitTimer = 0;
          car.postPursuitGrace = 2.0;
          car.returningToPatrol = true;
          if (car.redBar) car.redBar.visible = false;
          if (car.blueBar) car.blueBar.visible = false;
          emitToast('SURVIVED 8s CHASE! 5-O DRIVING AWAY!', 'cyan');
        } else {
          // Yuka predictive Pursuit + ObstacleAvoidance + Donut attraction
          if (car.yukaVehicle && car.pursuitBehavior && car.donutSeekBehavior) {
            const hasNearbyDonut = activeDonuts.some(
              (d) => Math.hypot(d.pos.x - car.x, d.pos.z - car.z) < 0.42
            );
            car.donutSeekBehavior.weight = hasNearbyDonut ? 2.4 : 0.0;
            car.pursuitBehavior.weight = hasNearbyDonut ? 0.15 : 1.0;

            const yv = car.yukaVehicle;
            const dYuka = Math.hypot(yv.position.x - car.x, yv.position.z - car.z);
            if (dYuka > 0.12) {
              yv.position.set(car.x, 0, car.z);
            }
            const vx = yv.velocity.x;
            const vz = yv.velocity.z;
            if (Math.hypot(vx, vz) > 0.005) {
              car.x = THREE.MathUtils.clamp(yv.position.x, -0.90, 0.90);
              car.z = THREE.MathUtils.clamp(yv.position.z, -0.90, 0.90);
              car.yaw = Math.atan2(vx, vz);
            } else {
              const dx = truckPos.x - car.x;
              const dz = truckPos.z - car.z;
              car.yaw = Math.atan2(dx, dz);
              car.x = THREE.MathUtils.clamp(car.x + Math.sin(car.yaw) * 0.255 * dt, -0.90, 0.90);
              car.z = THREE.MathUtils.clamp(car.z + Math.cos(car.yaw) * 0.255 * dt, -0.90, 0.90);
              yv.position.set(car.x, 0, car.z);
            }
          } else {
            const dx = truckPos.x - car.x;
            const dz = truckPos.z - car.z;
            const targetYaw = Math.atan2(dx, dz);
            let diff = targetYaw - car.yaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const maxTurn = 4.4 * dt;
            car.yaw += THREE.MathUtils.clamp(diff, -maxTurn, maxTurn);
            const pursuitSpeed = 0.255;
            car.x = THREE.MathUtils.clamp(car.x + Math.sin(car.yaw) * pursuitSpeed * dt, -0.90, 0.90);
            car.z = THREE.MathUtils.clamp(car.z + Math.cos(car.yaw) * pursuitSpeed * dt, -0.90, 0.90);
          }

          // Keep cruiser outside house/garage solid boxes so it slides cleanly around blocks
          for (const col of neighborhood.staticColliders) {
            if (col.tag !== 'house' && col.tag !== 'garage') continue;
            if (Math.abs(car.x - col.x) > col.hx + 0.020 || Math.abs(car.z - col.z) > col.hz + 0.020) continue;
            const cx = THREE.MathUtils.clamp(car.x, col.x - col.hx, col.x + col.hx);
            const cz = THREE.MathUtils.clamp(car.z, col.z - col.hz, col.z + col.hz);
            const ox = car.x - cx;
            const oz = car.z - cz;
            const d2 = ox * ox + oz * oz;
            if (d2 < 0.016 * 0.016 && d2 > 1e-8) {
              const d = Math.sqrt(d2);
              car.x += (ox / d) * (0.016 - d);
              car.z += (oz / d) * (0.016 - d);
              if (car.yukaVehicle) car.yukaVehicle.position.set(car.x, 0, car.z);
            }
          }

          car.mesh.position.set(car.x, 0, car.z);
          car.mesh.rotation.y = car.yaw;

          // Ramming check: 3 HP damage per successful ram!
          const dRam = Math.hypot(truckPos.x - car.x, truckPos.z - car.z);
          if (dRam < 0.029 && car.ramCooldown <= 0) {
            car.ramCooldown = 1.15;
            car.hitCooldown = 1.15;
            if (physics.applyRamImpulse) {
              physics.applyRamImpulse(truckPos.x - car.x, truckPos.z - car.z, 0.028);
            }
            if (triggerDamage(3, '5-O RAM!')) {
              if (audioSynth.playHeavyCrash) audioSynth.playHeavyCrash();
              const prevRem = Math.max(0, Math.ceil(car.pursuitTimer));
              emitToast(
                `5-O RAMMED TRUCK! -3 HP (${st.health}/${st.maxHealth} HP · ${prevRem}s)`,
                'red'
              );
            }
          }
          continue;
        }
      }

      // Normal street patrol (or smooth return to street ring after pursuit ends)
      const perim = car.loopHalf * 8;
      car.t = (car.t + (car.speed / perim) * dt * 4) % 4;
      const pose = getPatrolPose(car.loopHalf, car.t);

      if (car.returningToPatrol) {
        const rx = pose.x - car.x;
        const rz = pose.z - car.z;
        const dist = Math.hypot(rx, rz);
        if (dist < 0.025) {
          car.returningToPatrol = false;
          car.x = pose.x;
          car.z = pose.z;
          car.yaw = pose.yaw;
        } else {
          const step = Math.min(dist, 0.19 * dt);
          car.x += (rx / dist) * step;
          car.z += (rz / dist) * step;
          car.yaw = Math.atan2(rx, rz);
        }
      } else {
        car.x = pose.x;
        car.z = pose.z;
        car.yaw = pose.yaw;
      }

      car.mesh.position.set(car.x, 0, car.z);
      car.mesh.rotation.y = car.yaw;
      if (car.yukaVehicle) {
        car.yukaVehicle.position.set(car.x, 0, car.z);
        car.yukaVehicle.velocity.set(0, 0, 0);
      }

      if (car.isPolice && car.redBar && car.blueBar) {
        car.redBar.visible = false;
        car.blueBar.visible = false;
      }

      const dCar = Math.hypot(truckPos.x - car.x, truckPos.z - car.z);
      if (dCar < 0.028 && car.hitCooldown <= 0) {
        car.hitCooldown = 1.2;
        if (car.isPolice) {
          if (car.postPursuitGrace <= 0) {
            // Hitting a Police Cruiser with your truck -> Vandalism (-250) + 8-second ramming pursuit + 3 HP hit!
            triggerPolicePursuit(car, false);
            car.ramCooldown = 1.15;
            if (physics.applyRamImpulse) {
              physics.applyRamImpulse(truckPos.x - car.x, truckPos.z - car.z, 0.024);
            }
            if (triggerDamage(3, '5-O COLLISION!')) {
              if (audioSynth.playHeavyCrash) audioSynth.playHeavyCrash();
            }
          }
        } else {
          if (triggerDamage(5, 'TRAFFIC CRASH!')) {
            if (audioSynth.playHeavyCrash) audioSynth.playHeavyCrash();
            emitToast('TRAFFIC CRASH! -5 HP', 'red');
          }
        }
      }
    }

    // G. Update Patrolling Police Officers on Foot & Police Officers Riding Bicycles
    //    Running over an officer only alerts police cruisers within < 3 car lengths!
    for (const fc of footCops) {
      if (fc.hitCooldown > 0) fc.hitCooldown -= dt;
      if (fc.stunTimer > 0) {
        fc.stunTimer -= dt;
        fc.mesh.rotation.y += 10 * dt;
        fc.mesh.rotation.x = Math.sin(elapsedTime * 16) * 0.25;
      } else {
        fc.mesh.rotation.x = 0;
        const s = Math.sin(elapsedTime * fc.speed + fc.phase);
        fc.x = fc.baseX + s * fc.spanX;
        fc.z = fc.baseZ + s * fc.spanZ;
        const dirSign = Math.cos(elapsedTime * fc.speed + fc.phase) >= 0 ? 1 : -1;
        fc.mesh.rotation.y = Math.atan2(fc.spanX * dirSign, fc.spanZ * dirSign);
        fc.legL.rotation.x = Math.sin(elapsedTime * 10) * 0.42;
        fc.legR.rotation.x = -Math.sin(elapsedTime * 10) * 0.42;
      }
      const surf = neighborhood.sampleSurfaceHeight(fc.x, fc.z);
      fc.y = surf.y;
      fc.mesh.position.set(fc.x, fc.y, fc.z);

      const dCop = Math.hypot(truckPos.x - fc.x, truckPos.z - fc.z);
      if (dCop < 0.022 && fc.hitCooldown <= 0 && Math.abs(st.speed) > 0.01) {
        fc.hitCooldown = 3.5;
        fc.stunTimer = 2.6;
        if (audioSynth.playRailImpact) audioSynth.playRailImpact(0.7);
        const alerted = triggerNearbyCruisersOnOfficerRunOver(truckPos, 'FOOT OFFICER');
        if (!alerted) {
          emitToast('RAN OVER FOOT OFFICER! (NO 5-O WITHIN 3 CAR LENGTHS)', 'amber');
        }
      }
    }

    for (const bc of bikeCops) {
      if (bc.hitCooldown > 0) bc.hitCooldown -= dt;
      if (bc.stunTimer > 0) {
        bc.stunTimer -= dt;
        bc.mesh.rotation.z = Math.sin(elapsedTime * 18) * 0.42;
      } else {
        bc.mesh.rotation.z = 0;
        const s = Math.sin(elapsedTime * bc.speed + bc.phase);
        bc.x = bc.baseX + s * bc.spanX;
        bc.z = bc.baseZ + s * bc.spanZ;
        const dirSign = Math.cos(elapsedTime * bc.speed + bc.phase) >= 0 ? 1 : -1;
        bc.mesh.rotation.y = Math.atan2(bc.spanX * dirSign, bc.spanZ * dirSign);
        bc.wheelF.rotation.x += 12 * dt;
        bc.wheelR.rotation.x += 12 * dt;
      }
      const surf = neighborhood.sampleSurfaceHeight(bc.x, bc.z);
      bc.y = surf.y;
      bc.mesh.position.set(bc.x, bc.y, bc.z);

      const dCop = Math.hypot(truckPos.x - bc.x, truckPos.z - bc.z);
      if (dCop < 0.023 && bc.hitCooldown <= 0 && Math.abs(st.speed) > 0.01) {
        bc.hitCooldown = 3.5;
        bc.stunTimer = 2.8;
        if (audioSynth.playRailImpact) audioSynth.playRailImpact(0.75);
        const alerted = triggerNearbyCruisersOnOfficerRunOver(truckPos, 'BICYCLE OFFICER');
        if (!alerted) {
          emitToast('RAN OVER BICYCLE COP! (NO 5-O WITHIN 3 CAR LENGTHS)', 'amber');
        }
      }
    }

    // H. Moving Sidewalk / Street Hazards
    for (const haz of streetHazards) {
      if (haz.hitCooldown > 0) haz.hitCooldown -= dt;
      const s = Math.sin(elapsedTime * haz.speed + haz.phase);
      haz.x = haz.baseX + s * haz.spanX;
      haz.z = haz.baseZ + s * haz.spanZ;
      const surf = neighborhood.sampleSurfaceHeight(haz.x, haz.z);
      haz.mesh.position.set(haz.x, surf.y, haz.z);
      const dirSign = Math.cos(elapsedTime * haz.speed + haz.phase) >= 0 ? 1 : -1;
      haz.mesh.rotation.y = Math.atan2(haz.spanX * dirSign, haz.spanZ * dirSign);

      const dHaz = Math.hypot(truckPos.x - haz.x, truckPos.z - haz.z);
      if (dHaz < 0.022 && haz.hitCooldown <= 0) {
        haz.hitCooldown = 1.1;
        if (gameState.upgrades.bullbarUnlocked) {
          addScore(100);
          if (audioSynth.playRailImpact) audioSynth.playRailImpact(0.75);
          emitToast(`BULLBAR SMASHED ${haz.type.toUpperCase()}! 0 DMG +100`, 'cyan');
        } else if (triggerDamage(2, `${haz.type.toUpperCase()} HIT!`)) {
          if (audioSynth.playRockHit) audioSynth.playRockHit();
          emitToast(`HIT ${haz.type.toUpperCase()}! -2 HP`, 'red');
        }
      }
    }

    // I. Check Bonus Course Finish Line!
    if (gameState.bonusUnlocked && truckPos.z <= neighborhood.bonusFinishZ) {
      gameState.dayComplete = true;
      const healthBonus = st.health * 25;
      addScore(1000 + healthBonus);
      let coopSplit = null;
      if (coopManager?.active) {
        coopSplit = coopManager.computeLevelSplit5050();
        if (coopSplit) {
          gameState.score = coopSplit.splitScore;
          if (coopSplit.partnerIsAi && aiNpcManager) {
            const ally = aiNpcManager.getActiveAgents().find((a) => a.id === coopSplit.partnerId);
            if (ally) ally.score = coopSplit.splitScore;
          }
        }
      }
      vfx.fireCelebrationConfetti('level');
      if (audioSynth.playRaceFinishFanfare) audioSynth.playRaceFinishFanfare();
      const summary = getSummary();
      summary.coopSplit = coopSplit;
      if (onDayEndCallback) onDayEndCallback(summary);
    }
  }

  return {
    gameState,
    vfx,
    customerNpcs,
    trafficCars,
    footCops,
    bikeCops,
    streetHazards,
    activeBags,
    activeDonuts,
    setCoopContext,
    throwPuddingBag,
    spawnAiPuddingThrow,
    spawnAiCombatBagThrow,
    serveCustomerByAi,
    awardTruckDestroyBounty,
    triggerDamage,
    addScore,
    activateNos,
    dropDonutDecoy,
    purchaseUpgrade,
    purchaseColor,
    repairTruckPatch,
    startNewGame,
    startNextDay,
    update,
    getSummary,
    onToast: (cb) => {
      onToastCallback = cb;
    },
    onDeliveryResult: (cb) => {
      onDeliveryResultCallback = cb;
    },
    onDayEnd: (cb) => {
      onDayEndCallback = cb;
    },
    onGameOver: (cb) => {
      onGameOverCallback = cb;
    },
    onUpgradesChanged: (cb) => {
      onUpgradesChangedCallback = cb;
      cb(gameState.upgrades, getTruckColorObj());
    },
  };
}

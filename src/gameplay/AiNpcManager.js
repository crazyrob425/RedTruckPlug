import * as THREE from 'three';
import { buildMicroKart } from '../scene/MicroKartBuilder.js';
import { gameStore } from '../core/TelemetryAndStore.js';

export const AI_TRUCK_ROSTER = [
  {
    id: 'ai_1',
    callsign: 'VIPER-2',
    colorName: 'COBALT BLUE',
    colorHex: '#1458d4',
    colorNum: 0x1458d4,
    persona: 'paranoid ex-telemetry operative who trusts nobody and cracks dark jokes under sirens',
    voicePrefs: { pitch: 0.96, rate: 1.06, genderHint: 'male' },
    laneOffset: 0.018,
    baseSpeed: 0.205,
  },
  {
    id: 'ai_2',
    callsign: 'GHOST-3',
    colorName: 'TOXIC EMERALD',
    colorHex: '#28a848',
    colorNum: 0x28a848,
    persona: 'nocturnal street phantom with ice-cold gallows humor and zero fear of 5-O',
    voicePrefs: { pitch: 1.08, rate: 1.02, genderHint: 'female' },
    laneOffset: -0.018,
    baseSpeed: 0.215,
  },
  {
    id: 'ai_3',
    callsign: 'BLAZE-4',
    colorName: 'NIGHT AMBER',
    colorHex: '#e28816',
    colorNum: 0xe28816,
    persona: 'adrenaline-addled getaway driver who treats subpoenas like confetti',
    voicePrefs: { pitch: 0.88, rate: 1.10, genderHint: 'male' },
    laneOffset: 0.022,
    baseSpeed: 0.222,
  },
  {
    id: 'ai_4',
    callsign: 'SHADOW-5',
    colorName: 'PHANTOM VIOLET',
    colorHex: '#a855f7',
    colorNum: 0xa855f7,
    persona: 'deadpan blackhat tactician scanning police frequencies while slinging pudding',
    voicePrefs: { pitch: 1.14, rate: 0.99, genderHint: 'female' },
    laneOffset: -0.022,
    baseSpeed: 0.198,
  },
];

function createCallsignSprite(text, colorHex) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 64);

  ctx.fillStyle = 'rgba(6, 10, 18, 0.84)';
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(12, 8, 232, 48, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 24px Orbitron, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 33);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.036, 0.009, 1);
  sprite.position.set(0, 0.026, 0);
  return sprite;
}

function computePoppedTires(hp) {
  if (hp <= 0) return 4;
  if (hp <= 2) return 4;
  if (hp <= 6) return 3;
  if (hp <= 11) return 2;
  if (hp <= 16) return 1;
  return 0;
}

/**
 * Manages 0-4 AI NPC F-150 trucks that join the session as authentic multiplayer rivals or Co-Op teammates.
 * Features street-grid A* pathfinding, obstacle avoidance, pudding bag PvP combat, truck ramming with HP/tire
 * degradation, truck destruction bounties (+25% bags & 2000 pts), gas/crate pickups, and Co-Op team sync.
 */
export class AiNpcManager {
  constructor(
    scene,
    neighborhood,
    paperboy,
    audioSynth,
    { onEventCallout, coopManager, onPlayerRamHit, onAiDestroyed, onAiCoopInvite } = {}
  ) {
    this.scene = scene;
    this.neighborhood = neighborhood;
    this.paperboy = paperboy;
    this.audioSynth = audioSynth;
    this.onEventCallout = onEventCallout || null;
    this.coopManager = coopManager || null;
    this.onPlayerRamHit = onPlayerRamHit || null;
    this.onAiDestroyed = onAiDestroyed || null;
    this.onAiCoopInvite = onAiCoopInvite || null;

    this.root = new THREE.Group();
    this.root.name = 'AiNpcConvoyRoot';
    this.scene.add(this.root);

    this.agents = [];
    this.targetCount = 0;

    // Build 4x4 intersection graph from neighborhood street lines
    this.streetLines = neighborhood.streetLines || [-0.78, -0.26, 0.26, 0.78];
    this.nodes = [];
    for (let ix = 0; ix < this.streetLines.length; ix++) {
      for (let iz = 0; iz < this.streetLines.length; iz++) {
        this.nodes.push({
          id: ix * 4 + iz,
          ix,
          iz,
          x: this.streetLines[ix],
          z: this.streetLines[iz],
        });
      }
    }
  }

  setCoopManager(coopManager) {
    this.coopManager = coopManager;
  }

  nearestStreetNode(x, z) {
    let best = this.nodes[0];
    let bestD2 = Infinity;
    for (const n of this.nodes) {
      const d2 = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = n;
      }
    }
    return best;
  }

  findStreetPath(startX, startZ, goalX, goalZ) {
    const startNode = this.nearestStreetNode(startX, startZ);
    const goalNode = this.nearestStreetNode(goalX, goalZ);
    if (startNode.id === goalNode.id) {
      return [{ x: goalNode.x, z: goalNode.z }];
    }

    const open = [startNode];
    const cameFrom = new Map();
    const gScore = new Map([[startNode.id, 0]]);
    const fScore = new Map([
      [startNode.id, Math.abs(startNode.x - goalNode.x) + Math.abs(startNode.z - goalNode.z)],
    ]);
    const visited = new Set();

    while (open.length > 0) {
      open.sort((a, b) => (fScore.get(a.id) ?? Infinity) - (fScore.get(b.id) ?? Infinity));
      const cur = open.shift();
      if (cur.id === goalNode.id) {
        const path = [];
        let trace = cur;
        while (trace) {
          path.unshift({ x: trace.x, z: trace.z });
          trace = cameFrom.get(trace.id);
        }
        return path;
      }
      visited.add(cur.id);

      const neighbors = [];
      if (cur.ix > 0) neighbors.push(this.nodes[(cur.ix - 1) * 4 + cur.iz]);
      if (cur.ix < 3) neighbors.push(this.nodes[(cur.ix + 1) * 4 + cur.iz]);
      if (cur.iz > 0) neighbors.push(this.nodes[cur.ix * 4 + (cur.iz - 1)]);
      if (cur.iz < 3) neighbors.push(this.nodes[cur.ix * 4 + (cur.iz + 1)]);

      for (const nb of neighbors) {
        if (visited.has(nb.id)) continue;
        const stepDist = Math.hypot(nb.x - cur.x, nb.z - cur.z);
        const tentG = (gScore.get(cur.id) ?? Infinity) + stepDist;
        if (tentG < (gScore.get(nb.id) ?? Infinity)) {
          cameFrom.set(nb.id, cur);
          gScore.set(nb.id, tentG);
          const h = Math.abs(nb.x - goalNode.x) + Math.abs(nb.z - goalNode.z);
          fScore.set(nb.id, tentG + h);
          if (!open.includes(nb)) open.push(nb);
        }
      }
    }

    return [{ x: goalNode.x, z: goalNode.z }];
  }

  setAiCount(count) {
    const clamped = Math.max(0, Math.min(4, Math.round(Number(count) || 0)));
    this.targetCount = clamped;

    for (const agent of this.agents) {
      this.root.remove(agent.kart.kartRoot);
    }
    this.agents = [];

    const spawnSlots = [
      { x: -0.028, z: 0.80, yaw: Math.PI },
      { x: 0.028, z: 0.83, yaw: Math.PI },
      { x: -0.26, z: 0.78, yaw: Math.PI * 0.5 },
      { x: 0.26, z: 0.78, yaw: -Math.PI * 0.5 },
    ];

    for (let i = 0; i < clamped; i++) {
      const spec = AI_TRUCK_ROSTER[i];
      const kart = buildMicroKart();
      kart.kartRoot.scale.setScalar(2.0);
      kart.setTruckColor(spec.colorNum);
      if (kart.setBedBagRatio) kart.setBedBagRatio(0.95);

      const badge = createCallsignSprite(spec.callsign, spec.colorHex);
      kart.kartRoot.add(badge);
      this.root.add(kart.kartRoot);

      const sp = spawnSlots[i];
      const pos = new THREE.Vector3(sp.x, 0, sp.z);
      const agent = {
        ...spec,
        baseColorNum: spec.colorNum,
        baseColorHex: spec.colorHex,
        index: i,
        kart,
        badge,
        position: pos,
        quaternion: new THREE.Quaternion(),
        tangent: new THREE.Vector3(Math.sin(sp.yaw), 0, Math.cos(sp.yaw)),
        normal: new THREE.Vector3(0, 1, 0),
        right: new THREE.Vector3(Math.cos(sp.yaw), 0, -Math.sin(sp.yaw)),
        yaw: sp.yaw,
        speed: 0,
        steerInput: 0,
        steerAngle: 0,
        driftAngle: 0,
        isDrifting: false,
        hopHeight: 0,
        boostActive: 0,
        nosBoostTimer: 0,
        gasBoostTimer: 0,
        health: 20,
        maxHealth: 25,
        poppedTires: 0,
        brokenDown: false,
        respawnTimer: 0,
        bags: 24,
        maxBags: 24,
        hitCooldown: 0,
        ramCooldown: 0,
        curbRumble: 0,
        isReversing: false,
        score: 0,
        servedCount: 0,
        mode: 'deliver',
        path: [],
        pathRefreshTimer: 0.1 + i * 0.15,
        throwCooldown: 1.0 + i * 0.4,
        hostileBagCooldown: 4.5 + i * 1.4,
        inviteCooldown: 20.0 + i * 11.0,
        targetHouse: null,
        targetNpc: null,
        calloutCooldown: 4.0 + i * 2.0,
      };
      this.syncAgentTransform(agent);
      this.agents.push(agent);
    }

    this.syncStore();
    return this.agents;
  }

  setAgentColor(agentId, colorHex, colorNum) {
    const a = this.agents.find((ag) => ag.id === agentId);
    if (!a) return false;
    a.colorHex = colorHex;
    a.colorNum = colorNum;
    if (a.kart?.setTruckColor) a.kart.setTruckColor(colorNum);
    return true;
  }

  restoreBaseColors() {
    for (const a of this.agents) {
      a.colorHex = a.baseColorHex;
      a.colorNum = a.baseColorNum;
      if (a.kart?.setTruckColor) a.kart.setTruckColor(a.baseColorNum);
    }
  }

  damageAgent(agent, amount = 1, knockX = 0, knockZ = 0, attackerTag = 'player') {
    if (!agent || agent.brokenDown) {
      return { damaged: false, destroyed: false, droppedBags: 0, pointsBonus: 0 };
    }
    if (attackerTag === 'player' && this.coopManager?.isTeammate(agent.id)) {
      return { damaged: false, destroyed: false, droppedBags: 0, pointsBonus: 0, friendlyBlocked: true };
    }

    const dmg = Math.max(1, Math.round(amount));
    agent.health = Math.max(0, agent.health - dmg);
    agent.poppedTires = computePoppedTires(agent.health);
    if (agent.kart?.setPoppedTires) {
      agent.kart.setPoppedTires(agent.poppedTires);
    }

    const len = Math.hypot(knockX, knockZ) || 1;
    agent.position.x = THREE.MathUtils.clamp(agent.position.x + (knockX / len) * 0.014, -0.90, 0.90);
    agent.position.z = THREE.MathUtils.clamp(agent.position.z + (knockZ / len) * 0.014, -2.04, 0.90);
    agent.yaw += (Math.random() < 0.5 ? -1 : 1) * 0.22;
    agent.speed *= 0.62;

    if (agent.health <= 0) {
      agent.brokenDown = true;
      agent.respawnTimer = 6.5;
      agent.speed = 0;
      const droppedBags = Math.max(1, Math.round(agent.bags * 0.25));
      agent.bags = 0;
      if (agent.kart?.setBedBagRatio) agent.kart.setBedBagRatio(0);
      if (this.onAiDestroyed) {
        this.onAiDestroyed(agent, attackerTag, droppedBags, 2000);
      }
      this.syncStore();
      return { damaged: true, destroyed: true, droppedBags, pointsBonus: 2000 };
    }

    this.syncStore();
    return { damaged: true, destroyed: false, droppedBags: 0, pointsBonus: 0 };
  }

  resetForRound() {
    const spawnSlots = [
      { x: -0.028, z: 0.80, yaw: Math.PI },
      { x: 0.028, z: 0.83, yaw: Math.PI },
      { x: -0.26, z: 0.78, yaw: Math.PI * 0.5 },
      { x: 0.26, z: 0.78, yaw: -Math.PI * 0.5 },
    ];
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      const sp = spawnSlots[i % spawnSlots.length];
      a.position.set(sp.x, 0, sp.z);
      a.yaw = sp.yaw;
      a.speed = 0;
      a.path = [];
      a.targetHouse = null;
      a.targetNpc = null;
      a.nosBoostTimer = 0;
      a.gasBoostTimer = 0;
      a.health = a.maxHealth - 5;
      a.poppedTires = 0;
      a.brokenDown = false;
      a.respawnTimer = 0;
      a.bags = a.maxBags;
      a.hitCooldown = 0;
      a.ramCooldown = 0;
      if (a.kart?.setPoppedTires) a.kart.setPoppedTires(0);
      if (a.kart?.setBedBagRatio) a.kart.setBedBagRatio(1);
      a.throwCooldown = 0.8 + i * 0.3;
      this.syncAgentTransform(a);
    }
    this.syncStore();
  }

  resetCampaignScores() {
    this.restoreBaseColors();
    for (const a of this.agents) {
      a.score = 0;
      a.servedCount = 0;
      a.mode = 'deliver';
    }
    this.resetForRound();
  }

  setTacticalOrder(mode, targetCallsign = null) {
    const validModes = ['deliver', 'follow', 'hunt_cops', 'garage', 'hold', 'boost'];
    if (!validModes.includes(mode)) return [];
    const affected = [];
    for (const a of this.agents) {
      if (targetCallsign && !a.callsign.toLowerCase().includes(targetCallsign.toLowerCase())) {
        continue;
      }
      if (mode === 'boost') {
        a.nosBoostTimer = Math.max(a.nosBoostTimer, 8.0);
        a.boostActive = 1.0;
      } else {
        a.mode = mode;
        a.pathRefreshTimer = 0;
      }
      affected.push(a);
    }
    return affected;
  }

  syncAgentTransform(agent) {
    const fwdX = Math.sin(agent.yaw);
    const fwdZ = Math.cos(agent.yaw);
    agent.tangent.set(fwdX, 0, fwdZ).normalize();
    agent.right.set(-fwdZ, 0, fwdX).normalize();
    agent.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), agent.yaw);
    agent.kart.kartRoot.position.copy(agent.position);
    agent.kart.kartRoot.quaternion.copy(agent.quaternion);
  }

  chooseTargetForAgent(agent, playerPos) {
    if (agent.mode === 'follow' && playerPos) {
      const escortPos = playerPos.clone().add(
        new THREE.Vector3((agent.index % 2 === 0 ? -1 : 1) * 0.055, 0, (Math.floor(agent.index / 2) + 1) * 0.06)
      );
      return { x: escortPos.x, z: escortPos.z, npcRec: null, house: null };
    }

    if (agent.mode === 'hunt_cops') {
      let bestCop = null;
      let bestD2 = Infinity;
      for (const c of this.paperboy.trafficCars) {
        if (!c.isPolice) continue;
        const d2 = (c.x - agent.position.x) ** 2 + (c.z - agent.position.z) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestCop = c;
        }
      }
      if (bestCop) {
        return { x: bestCop.x, z: bestCop.z, npcRec: null, house: null };
      }
    }

    if (agent.mode === 'garage') {
      let bestPortal = null;
      let bestD2 = Infinity;
      for (const h of this.neighborhood.houseRecords) {
        if (!h.hasGreenPortal) continue;
        const gx = h.spawnPoints.garage.x;
        const gz = h.spawnPoints.garage.z;
        const d2 = (gx - agent.position.x) ** 2 + (gz - agent.position.z) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestPortal = { x: gx, z: gz, npcRec: null, house: h };
        }
      }
      if (bestPortal) return bestPortal;
    }

    const candidates = this.paperboy.customerNpcs.filter(
      (c) => c.state !== 'served' && c.state !== 'escaped'
    );
    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        const da = (a.house.streetFrontPos.x - agent.position.x) ** 2 + (a.house.streetFrontPos.z - agent.position.z) ** 2;
        const db = (b.house.streetFrontPos.x - agent.position.x) ** 2 + (b.house.streetFrontPos.z - agent.position.z) ** 2;
        return da - db;
      });
      const pick = candidates[Math.min(candidates.length - 1, agent.index % Math.min(2, candidates.length))];
      return {
        x: pick.house.streetFrontPos.x,
        z: pick.house.streetFrontPos.z,
        npcRec: pick,
        house: pick.house,
      };
    }

    if (this.paperboy.gameState.bonusUnlocked) {
      return { x: (agent.index - 1.5) * 0.03, z: -1.8, npcRec: null, house: null };
    }

    const n = this.nodes[(agent.index * 5 + Math.floor(performance.now() * 0.0002)) % this.nodes.length];
    return { x: n.x, z: n.z, npcRec: null, house: null };
  }

  update(dt, elapsedTime, playerState, isPaused = false) {
    if (this.agents.length === 0) return;

    const playerPos = playerState?.position || null;

    for (const agent of this.agents) {
      if (agent.throwCooldown > 0) agent.throwCooldown -= dt;
      if (agent.hostileBagCooldown > 0) agent.hostileBagCooldown -= dt;
      if (agent.pathRefreshTimer > 0) agent.pathRefreshTimer -= dt;
      if (agent.hitCooldown > 0) agent.hitCooldown -= dt;
      if (agent.ramCooldown > 0) agent.ramCooldown -= dt;
      if (agent.nosBoostTimer > 0) {
        agent.nosBoostTimer = Math.max(0, agent.nosBoostTimer - dt);
        agent.boostActive = agent.nosBoostTimer > 0 ? 1.0 : 0;
      }
      if (agent.gasBoostTimer > 0) agent.gasBoostTimer = Math.max(0, agent.gasBoostTimer - dt);
      if (agent.calloutCooldown > 0) agent.calloutCooldown -= dt;

      if (isPaused || this.paperboy.gameState.gameOver || this.paperboy.gameState.dayComplete) {
        agent.speed = THREE.MathUtils.lerp(agent.speed, 0, Math.min(1, dt * 6));
        agent.kart.updateKartVisuals(dt, agent);
        continue;
      }

      // Wrecked / destroyed AI cooldown before tow-truck respawn
      if (agent.brokenDown) {
        agent.respawnTimer -= dt;
        agent.speed = 0;
        agent.kart.updateKartVisuals(dt, agent);
        if (agent.respawnTimer <= 0) {
          agent.brokenDown = false;
          agent.health = 20;
          agent.poppedTires = 0;
          agent.bags = agent.maxBags;
          if (agent.kart?.setPoppedTires) agent.kart.setPoppedTires(0);
          if (agent.kart?.setBedBagRatio) agent.kart.setBedBagRatio(1);
        }
        continue;
      }

      // Organic AI Co-Op Invite on Player's Pager (only when not already teamed)
      if (!this.coopManager?.active && this.onAiCoopInvite) {
        agent.inviteCooldown -= dt;
        if (agent.inviteCooldown <= 0) {
          agent.inviteCooldown = 36 + Math.random() * 24;
          if (Math.random() < 0.45) {
            this.onAiCoopInvite(agent);
          }
        }
      }

      if (agent.mode === 'hold') {
        agent.speed = THREE.MathUtils.lerp(agent.speed, 0, Math.min(1, dt * 7));
        agent.kart.updateKartVisuals(dt, agent);
        continue;
      }

      if (agent.pathRefreshTimer <= 0 || !agent.path || agent.path.length === 0) {
        agent.pathRefreshTimer = 0.75 + Math.random() * 0.35;
        const goal = this.chooseTargetForAgent(agent, playerPos);
        agent.targetHouse = goal.house;
        agent.targetNpc = goal.npcRec;
        const gridPath = this.findStreetPath(agent.position.x, agent.position.z, goal.x, goal.z);
        gridPath.push({ x: goal.x, z: goal.z });
        agent.path = gridPath;
      }

      let wp = agent.path[0];
      if (wp) {
        const dWp = Math.hypot(wp.x - agent.position.x, wp.z - agent.position.z);
        if (dWp < 0.055 && agent.path.length > 1) {
          agent.path.shift();
          wp = agent.path[0];
        }
      }

      const tireDrop = [1.0, 0.86, 0.72, 0.56, 0.40][agent.poppedTires] || 0.40;
      let desiredYaw = agent.yaw;
      let targetSpeed = agent.baseSpeed * tireDrop;
      if (this.coopManager?.isTeammate(agent.id)) targetSpeed *= 1.08;
      if (agent.nosBoostTimer > 0 || agent.gasBoostTimer > 0) {
        targetSpeed *= 1.32;
      }

      if (wp) {
        const dx = wp.x - agent.position.x;
        const dz = wp.z - agent.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.01) {
          desiredYaw = Math.atan2(dx, dz);
        }
        if (agent.mode === 'follow' && dist < 0.06) {
          targetSpeed = Math.max(0.02, Math.abs(playerState?.speed || 0) * 0.9);
        }
      }

      let yawDiff = desiredYaw - agent.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

      const steerRate = 4.6;
      const clampedTurn = THREE.MathUtils.clamp(yawDiff, -steerRate * dt, steerRate * dt);
      agent.yaw += clampedTurn;
      agent.steerInput = THREE.MathUtils.lerp(
        agent.steerInput,
        THREE.MathUtils.clamp(yawDiff * 1.8, -1, 1),
        Math.min(1, dt * 10)
      );
      agent.steerAngle = agent.steerInput * 0.44;
      agent.isDrifting = Math.abs(yawDiff) > 0.42 && agent.speed > 0.14;
      agent.driftAngle = THREE.MathUtils.lerp(
        agent.driftAngle,
        agent.isDrifting ? -Math.sign(yawDiff) * 0.14 : 0,
        Math.min(1, dt * 8)
      );

      const cornerFactor = Math.abs(yawDiff) > 0.65 ? 0.68 : 1.0;
      agent.speed = THREE.MathUtils.lerp(agent.speed, targetSpeed * cornerFactor, Math.min(1, dt * 4.5));

      agent.position.x = THREE.MathUtils.clamp(
        agent.position.x + Math.sin(agent.yaw) * agent.speed * dt,
        -0.91,
        0.91
      );
      agent.position.z = THREE.MathUtils.clamp(
        agent.position.z + Math.cos(agent.yaw) * agent.speed * dt,
        -2.05,
        0.91
      );

      for (const col of this.neighborhood.staticColliders) {
        if (col.tag !== 'house' && col.tag !== 'garage') continue;
        if (Math.abs(agent.position.x - col.x) > col.hx + 0.022 || Math.abs(agent.position.z - col.z) > col.hz + 0.022) {
          continue;
        }
        const cx = THREE.MathUtils.clamp(agent.position.x, col.x - col.hx, col.x + col.hx);
        const cz = THREE.MathUtils.clamp(agent.position.z, col.z - col.hz, col.z + col.hz);
        const ox = agent.position.x - cx;
        const oz = agent.position.z - cz;
        const d2 = ox * ox + oz * oz;
        if (d2 < 0.016 * 0.016 && d2 > 1e-8) {
          const d = Math.sqrt(d2);
          agent.position.x += (ox / d) * (0.016 - d);
          agent.position.z += (oz / d) * (0.016 - d);
        }
      }

      // Truck-to-truck separation & PvP ramming (between AI peers)
      for (const other of this.agents) {
        if (other === agent || other.brokenDown) continue;
        const ox = agent.position.x - other.position.x;
        const oz = agent.position.z - other.position.z;
        const d = Math.hypot(ox, oz);
        if (d < 0.029 && d > 1e-5) {
          const push = (0.029 - d) * 0.55;
          agent.position.x += (ox / d) * push;
          agent.position.z += (oz / d) * push;
          if (agent.ramCooldown <= 0 && other.ramCooldown <= 0 && agent.speed + other.speed > 0.18) {
            agent.ramCooldown = 1.4;
            other.ramCooldown = 1.4;
            // Friendly-fire check: teammates on same team do not hurt each other
            const bothSameCoop =
              this.coopManager?.isTeammate(agent.id) && this.coopManager?.isTeammate(other.id);
            if (!bothSameCoop) {
              this.damageAgent(other, 1, -ox, -oz, agent.callsign);
              this.damageAgent(agent, 1, ox, oz, other.callsign);
            }
          }
        }
      }

      // Truck-to-truck separation & PvP ramming with Player Truck
      if (playerPos && !playerState?.brokenDown) {
        const px = agent.position.x - playerPos.x;
        const pz = agent.position.z - playerPos.z;
        const pd = Math.hypot(px, pz);
        if (pd < 0.031 && pd > 1e-5) {
          const push = 0.031 - pd;
          agent.position.x += (px / pd) * push;
          agent.position.z += (pz / pd) * push;

          const relSpd = Math.abs(playerState.speed || 0) + Math.abs(agent.speed || 0);
          if (agent.ramCooldown <= 0 && relSpd > 0.14) {
            agent.ramCooldown = 1.15;
            const isTeammate = this.coopManager?.isTeammate(agent.id);
            if (!isTeammate) {
              const dmgToAi = Math.abs(playerState.speed || 0) > 0.19 ? 3 : 1;
              const dmgToPlayer = Math.abs(agent.speed || 0) > 0.18 ? 3 : 1;
              this.damageAgent(agent, dmgToAi, px, pz, 'player');
              if (this.onPlayerRamHit) {
                this.onPlayerRamHit(dmgToPlayer, -px, -pz, agent);
              }
            }
          }
        }
      }

      const surf = this.neighborhood.sampleSurfaceHeight(agent.position.x, agent.position.z);
      agent.position.y = surf.y;
      agent.curbRumble = surf.onCurb ? 0.45 : 0;

      this.syncAgentTransform(agent);
      agent.kart.updateKartVisuals(dt, agent);

      // AI Pickup interaction (Gas cans, Crates, Glass Bubbles)
      for (const p of this.neighborhood.pickups) {
        if (!p.active) continue;
        if (Math.hypot(p.x - agent.position.x, p.z - agent.position.z) < 0.026) {
          if (p.type === 'gas_can') {
            p.active = false;
            p.respawnTimer = 14.0;
            agent.gasBoostTimer = 12.0;
          } else if (p.type === 'pudding_crate') {
            p.active = false;
            p.respawnTimer = 16.0;
            agent.bags = Math.min(agent.maxBags, agent.bags + 12);
            if (agent.kart?.setBedBagRatio) agent.kart.setBedBagRatio(agent.bags / agent.maxBags);
          } else if (p.type === 'glass_bubble') {
            p.active = false;
            p.respawnTimer = 18.0;
            agent.health = Math.min(agent.maxHealth, agent.health + 4);
            agent.poppedTires = computePoppedTires(agent.health);
            if (agent.kart?.setPoppedTires) agent.kart.setPoppedTires(agent.poppedTires);
          }
        }
      }

      // AI Hostile PvP Bag Throw against rival trucks (player or other AIs if not Co-Op teammates!)
      if (
        agent.hostileBagCooldown <= 0 &&
        agent.bags > 0 &&
        agent.mode !== 'follow' &&
        !this.paperboy.gameState.dayComplete &&
        this.paperboy.spawnAiCombatBagThrow
      ) {
        let combatTarget = null;
        let combatTargetDist = 0.18;

        if (playerPos && !playerState?.brokenDown && !this.coopManager?.isTeammate(agent.id)) {
          const dp = Math.hypot(playerPos.x - agent.position.x, playerPos.z - agent.position.z);
          if (dp < combatTargetDist && dp > 0.032) {
            combatTargetDist = dp;
            combatTarget = playerPos.clone().add(new THREE.Vector3(0, 0.010, 0));
          }
        }
        if (combatTarget) {
          agent.hostileBagCooldown = 5.2 + Math.random() * 3.0;
          agent.bags = Math.max(0, agent.bags - 1);
          if (agent.kart?.setBedBagRatio) agent.kart.setBedBagRatio(agent.bags / agent.maxBags);
          const startPos = agent.position.clone().add(new THREE.Vector3(0, 0.015, 0));
          this.paperboy.spawnAiCombatBagThrow(startPos, combatTarget, agent);
        }
      }

      // AI Competitive Pudding Delivery Throw when passing an unserved customer house
      if (agent.throwCooldown <= 0 && agent.bags > 0 && !this.paperboy.gameState.dayComplete) {
        for (const npcRec of this.paperboy.customerNpcs) {
          if (npcRec.state === 'served' || npcRec.state === 'escaped') continue;
          const distPorch = Math.hypot(
            npcRec.house.porchPos.x - agent.position.x,
            npcRec.house.porchPos.z - agent.position.z
          );
          if (distPorch < 0.165) {
            agent.throwCooldown = 4.2 + Math.random() * 2.4;
            agent.bags = Math.max(0, agent.bags - 1);
            if (agent.kart?.setBedBagRatio) agent.kart.setBedBagRatio(agent.bags / agent.maxBags);
            const startPos = agent.position.clone().add(new THREE.Vector3(0, 0.015, 0));
            const targetPos = npcRec.house.porchPos.clone().add(new THREE.Vector3(0, 0.006, 0));
            const tierPts = Math.random() < 0.25 ? 750 : 500;
            this.paperboy.spawnAiPuddingThrow(startPos, targetPos, npcRec, agent, tierPts);
            if (agent.calloutCooldown <= 0 && this.onEventCallout) {
              agent.calloutCooldown = 18.0;
              this.onEventCallout(agent, 'delivery', npcRec.house.name);
            }
            break;
          }
        }
      }

      // AI Cruiser interaction when hunting cops
      if (agent.mode === 'hunt_cops') {
        for (const car of this.paperboy.trafficCars) {
          if (!car.isPolice) continue;
          const dCop = Math.hypot(car.x - agent.position.x, car.z - agent.position.z);
          if (dCop < 0.030 && car.pursuitTimer > 0) {
            car.pursuitTimer = 0;
            car.returningToPatrol = true;
            if (agent.calloutCooldown <= 0 && this.onEventCallout) {
              agent.calloutCooldown = 14.0;
              this.onEventCallout(agent, 'cop_ram');
            }
          }
        }
      }
    }

    this.syncStore();
  }

  syncStore() {
    const board = this.agents.map((a) => ({
      id: a.id,
      callsign: a.callsign,
      colorHex: a.colorHex,
      score: a.score,
      health: a.health,
      maxHealth: a.maxHealth,
      bags: a.bags,
      brokenDown: a.brokenDown,
      servedCount: a.servedCount,
      mode: a.mode,
    }));
    gameStore.getState().setSnapshot({
      aiNpcCount: this.agents.length,
      aiScoreboard: board,
    });
  }

  getActiveAgents() {
    return this.agents;
  }

  getMinimapPeers() {
    return this.agents.map((a) => ({
      x: a.position.x,
      z: a.position.z,
      yaw: a.yaw,
      color: a.colorHex,
      name: a.callsign,
    }));
  }

  dispose() {
    for (const agent of this.agents) {
      this.root.remove(agent.kart.kartRoot);
    }
    this.agents = [];
    this.scene.remove(this.root);
  }
}

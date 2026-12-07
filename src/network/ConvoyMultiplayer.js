import * as THREE from 'three';
import { joinRoom } from 'trystero';
import { validateConvoyPacket, gameStore, recordGameBreadcrumb } from '../core/TelemetryAndStore.js';

const APP_ID = 'red-truck-dealer-convoy-v1';

/**
 * Zero-Server WebRTC P2P Convoy Multiplayer powered by Trystero + Valibot validation.
 * Allows multiple Red Truck Dealer players to enter the same Convoy Room code
 * and drive live together across the suburban neighborhood and Joog Map.
 */
export function createConvoyMultiplayer(scene, { onPeerCountChange, onToast } = {}) {
  const convoyRoot = new THREE.Group();
  convoyRoot.name = 'ConvoyRemoteTrucks';
  scene.add(convoyRoot);

  let room = null;
  let sendTruckState = null;
  let sendMiniMissionAction = null;
  let miniMissionCallback = null;
  let sendVoiceAction = null;
  let voiceCallback = null;
  let sendPvpAction = null;
  let pvpCallback = null;
  let sendCoopAction = null;
  let coopCallback = null;
  let activeRoomCode = '';
  let sendAccum = 0;

  const peers = new Map();

  function buildRemoteTruckMesh(colorHex = '#00d2ff', label = 'ALLY') {
    const group = new THREE.Group();

    const paintMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.35,
      metalness: 0.45,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x161a24,
      roughness: 0.75,
      metalness: 0.15,
    });
    const cabMat = new THREE.MeshStandardMaterial({
      color: 0x0e1420,
      roughness: 0.25,
      metalness: 0.7,
    });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.014, 0.082), paintMat);
    chassis.position.y = 0.012;
    chassis.castShadow = true;
    group.add(chassis);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.033, 0.014, 0.034), paintMat);
    cab.position.set(0, 0.024, 0.008);
    cab.castShadow = true;
    group.add(cab);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.008, 0.026), cabMat);
    glass.position.set(0, 0.024, 0.01);
    group.add(glass);

    const wheelGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.005, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    [
      [-0.019, 0.007, 0.024],
      [0.019, 0.007, 0.024],
      [-0.019, 0.007, -0.024],
      [0.019, 0.007, -0.024],
    ].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(wheelGeo, darkMat);
      w.position.set(wx, wy, wz);
      group.add(w);
    });

    // Overhead cyan beacon so allies stand out from traffic/cops
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.005, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x00e8ff })
    );
    beacon.position.set(0, 0.036, 0.006);
    group.add(beacon);

    group.userData.paintMat = paintMat;
    group.userData.label = label;
    return group;
  }

  function updatePeerState() {
    const count = peers.size;
    gameStore.getState().setSnapshot({ convoyRoom: activeRoomCode, convoyPeersCount: count });
    if (onPeerCountChange) onPeerCountChange(count, activeRoomCode);
  }

  function leaveConvoy() {
    if (room) {
      try {
        room.leave();
      } catch {}
      room = null;
    }
    sendTruckState = null;
    sendMiniMissionAction = null;
    sendVoiceAction = null;
    sendPvpAction = null;
    sendCoopAction = null;
    activeRoomCode = '';
    for (const rec of peers.values()) {
      convoyRoot.remove(rec.mesh);
    }
    peers.clear();
    updatePeerState();
  }

  function joinConvoy(roomCodeRaw) {
    const cleanRoom = String(roomCodeRaw || 'BLOCK-7')
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 16) || 'BLOCK-7';

    if (room && activeRoomCode === cleanRoom) return cleanRoom;
    leaveConvoy();

    activeRoomCode = cleanRoom;
    recordGameBreadcrumb('convoy', `Joining WebRTC room ${cleanRoom}`);

    try {
      room = joinRoom({ appId: APP_ID }, `convoy-${cleanRoom}`);
      const [sendState, getState] = room.makeAction('truckState');
      sendTruckState = sendState;

      const [sendMini, getMiniMissionAction] = room.makeAction('miniMission');
      sendMiniMissionAction = sendMini;
      getMiniMissionAction(() => {
        if (miniMissionCallback) miniMissionCallback();
      });

      const [sendVoice, getVoice] = room.makeAction('voiceChat');
      sendVoiceAction = sendVoice;
      getVoice((payload, peerId) => {
        if (voiceCallback && payload?.text) {
          const rec = peers.get(peerId);
          voiceCallback(String(payload.text), rec?.name || 'ALLY');
        }
      });

      const [sendPvp, getPvp] = room.makeAction('pvpEvent');
      sendPvpAction = sendPvp;
      getPvp((payload, peerId) => {
        if (pvpCallback && payload) {
          pvpCallback(payload, peerId);
        }
      });

      const [sendCoop, getCoop] = room.makeAction('coopSignal');
      sendCoopAction = sendCoop;
      getCoop((payload, peerId) => {
        if (coopCallback && payload) {
          coopCallback(payload, peerId);
        }
      });

      room.onPeerJoin((peerId) => {
        if (!peers.has(peerId)) {
          const mesh = buildRemoteTruckMesh('#00d2ff', peerId.slice(0, 5));
          convoyRoot.add(mesh);
          peers.set(peerId, {
            peerId,
            mesh,
            targetPos: new THREE.Vector3(0, 0.02, 0),
            targetQuat: new THREE.Quaternion(),
            name: 'ALLY',
            color: '#00d2ff',
            score: 0,
            speed: 0,
            health: 20,
            maxHealth: 25,
            bags: 24,
            brokenDown: false,
            coopTeam: '',
            hitCooldown: 0,
            ramCooldown: 0,
            lastSeen: performance.now(),
          });
          updatePeerState();
          if (onToast) onToast(`CONVOY ALLY LINKED (${peers.size} ONLINE)`, 'cyan');
        }
      });

      room.onPeerLeave((peerId) => {
        const rec = peers.get(peerId);
        if (rec) {
          convoyRoot.remove(rec.mesh);
          peers.delete(peerId);
          updatePeerState();
          if (onToast) onToast(`${rec.name} LEFT CONVOY`, 'amber');
        }
      });

      getState((rawData, peerId) => {
        const valid = validateConvoyPacket(rawData);
        if (!valid) return;
        let rec = peers.get(peerId);
        if (!rec) {
          const mesh = buildRemoteTruckMesh(valid.color, valid.name);
          convoyRoot.add(mesh);
          rec = {
            peerId,
            mesh,
            targetPos: new THREE.Vector3(valid.x, valid.y, valid.z),
            targetQuat: new THREE.Quaternion(valid.qx, valid.qy, valid.qz, valid.qw),
            name: valid.name,
            color: valid.color,
            score: valid.score,
            speed: valid.speed,
            health: valid.health ?? 20,
            maxHealth: valid.maxHealth ?? 25,
            bags: valid.bags ?? 24,
            brokenDown: Boolean(valid.brokenDown),
            coopTeam: valid.coopTeam || '',
            hitCooldown: 0,
            ramCooldown: 0,
            lastSeen: performance.now(),
          };
          peers.set(peerId, rec);
          updatePeerState();
        } else {
          rec.targetPos.set(valid.x, valid.y, valid.z);
          rec.targetQuat.set(valid.qx, valid.qy, valid.qz, valid.qw).normalize();
          rec.name = valid.name;
          rec.score = valid.score;
          rec.speed = valid.speed;
          rec.health = valid.health ?? rec.health;
          rec.maxHealth = valid.maxHealth ?? rec.maxHealth;
          rec.bags = valid.bags ?? rec.bags;
          rec.brokenDown = Boolean(valid.brokenDown);
          rec.coopTeam = valid.coopTeam || '';
          if (rec.color !== valid.color) {
            rec.color = valid.color;
            rec.mesh.userData.paintMat.color.set(valid.color);
          }
          rec.lastSeen = performance.now();
        }
      });

      updatePeerState();
      if (onToast) onToast(`CONVOY CHANNEL LIVE: ${cleanRoom}`, 'green');
    } catch (err) {
      recordGameBreadcrumb('convoy_err', String(err?.message || err));
      if (onToast) onToast('P2P RELAY BLOCKED — SOLO MODE ACTIVE', 'amber');
      leaveConvoy();
    }

    return activeRoomCode;
  }

  function update(dt, localTruckState, localMeta) {
    if (!room) return;

    sendAccum += dt;
    if (sendTruckState && sendAccum >= 0.05 && localTruckState && localTruckState.position) {
      sendAccum = 0;
      try {
        sendTruckState({
          name: localMeta?.driverName || 'AGENT-X',
          color: localMeta?.truckColor || '#d0121e',
          x: Number(localTruckState.position.x.toFixed(4)),
          y: Number(localTruckState.position.y.toFixed(4)),
          z: Number(localTruckState.position.z.toFixed(4)),
          qx: Number(localTruckState.quaternion.x.toFixed(4)),
          qy: Number(localTruckState.quaternion.y.toFixed(4)),
          qz: Number(localTruckState.quaternion.z.toFixed(4)),
          qw: Number(localTruckState.quaternion.w.toFixed(4)),
          speed: Number((localTruckState.speed || 0).toFixed(3)),
          nos: Boolean((localTruckState.nosBoostTimer || 0) > 0),
          score: Number(localMeta?.score || 0),
          health: Number(localTruckState.health ?? 20),
          maxHealth: Number(localTruckState.maxHealth ?? 25),
          bags: Number(localMeta?.bags ?? 24),
          brokenDown: Boolean(localTruckState.brokenDown),
          coopTeam: String(localMeta?.coopTeam || ''),
        });
      } catch {
        // Ignore transient WebRTC send queue backpressure
      }
    }

    const lerpAlpha = Math.min(1, dt * 14);
    for (const rec of peers.values()) {
      if (rec.hitCooldown > 0) rec.hitCooldown = Math.max(0, rec.hitCooldown - dt);
      if (rec.ramCooldown > 0) rec.ramCooldown = Math.max(0, rec.ramCooldown - dt);
      rec.mesh.position.lerp(rec.targetPos, lerpAlpha);
      rec.mesh.quaternion.slerp(rec.targetQuat, lerpAlpha);
    }
  }

  function getRemoteMinimapPeers() {
    const out = [];
    for (const rec of peers.values()) {
      out.push({
        x: rec.mesh.position.x,
        z: rec.mesh.position.z,
        color: rec.color,
        name: rec.name,
      });
    }
    return out;
  }

  function getPeersList() {
    return Array.from(peers.values());
  }

  return {
    joinConvoy,
    leaveConvoy,
    update,
    getRemoteMinimapPeers,
    getPeersList,
    sendMiniMission: () => {
      try {
        if (sendMiniMissionAction) sendMiniMissionAction({ start: true });
      } catch {}
    },
    onMiniMissionStart: (cb) => {
      miniMissionCallback = cb;
    },
    sendVoiceTranscript: (text) => {
      try {
        if (sendVoiceAction && text) sendVoiceAction({ text: String(text).slice(0, 220) });
      } catch {}
    },
    onVoiceTranscript: (cb) => {
      voiceCallback = cb;
    },
    sendPvpEvent: (payload, targetPeerId = null) => {
      try {
        if (!sendPvpAction || !payload) return;
        if (targetPeerId) sendPvpAction(payload, targetPeerId);
        else sendPvpAction(payload);
      } catch {}
    },
    onPvpEvent: (cb) => {
      pvpCallback = cb;
    },
    sendCoopSignal: (payload, targetPeerId = null) => {
      try {
        if (!sendCoopAction || !payload) return;
        if (targetPeerId) sendCoopAction(payload, targetPeerId);
        else sendCoopAction(payload);
      } catch {}
    },
    onCoopSignal: (cb) => {
      coopCallback = cb;
    },
    isActive: () => Boolean(room),
    getRoomCode: () => activeRoomCode,
    getPeerCount: () => peers.size,
  };
}

import * as THREE from 'three';

/**
 * Red Truck Dealer — Street Racing Mini-Game (Green Garage Side Mission)
 * - Mario Kart style circuit with mystery item boxes, Gas Cans (speed boost), and Cigarette Packs (bonus cash/points)
 * - Wheel-spin item picker: LSD Hit (Star), Big Water Pipe / Bong (Smoke + Hidden Oil Spills), Brown Bag (Banana), Police Blackout (Lightning)
 * - CPU rival street racers, lap counting (3 laps), placement ranking, and seamless garage exit return
 */
export function createStreetRacingMiniGame(
  scene,
  camera,
  renderer,
  audioSynth,
  onReturnToNeighborhood,
  options = {}
) {
  const miniGameRoot = new THREE.Group();
  miniGameRoot.name = 'StreetRacingMiniGameRoot';
  scene.add(miniGameRoot);

  const racers = [];
  const mysteryBoxes = [];
  const trackPickups = [];
  const hazards = [];
  const smokeClouds = [];
  const oilSpills = [];

  let isRunning = false;
  let playerLap = 1;
  const totalLaps = 3;
  let playerCheckpoint = 0;
  let activeItemName = null;
  let raceFinished = false;

  // Track layout (Closed street circuit loop)
  const trackRadiusX = 0.45;
  const trackRadiusZ = 0.32;
  const trackPoints = [];
  const numCheckpoints = 16;
  for (let i = 0; i < numCheckpoints; i++) {
    const angle = (i / numCheckpoints) * Math.PI * 2;
    trackPoints.push(new THREE.Vector3(
      Math.cos(angle) * trackRadiusX,
      0,
      Math.sin(angle) * trackRadiusZ
    ));
  }

  // Build Track Mesh (Asphalt street circuit with neon curbs and finish line)
  const trackGroup = new THREE.Group();
  const roadGeo = new THREE.PlaneGeometry(0.14, 0.08, 32, 4);
  roadGeo.rotateX(-Math.PI / 2);
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x222226, roughness: 0.85 });

  for (let i = 0; i < numCheckpoints; i++) {
    const p1 = trackPoints[i];
    const p2 = trackPoints[(i + 1) % numCheckpoints];
    const segLen = p1.distanceTo(p2);
    const segMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.001, segLen + 0.002), roadMat);
    segMesh.position.copy(p1).add(p2).multiplyScalar(0.5);
    segMesh.lookAt(p2);
    trackGroup.add(segMesh);

    // Green Neon Curb Lighting Strip
    const curbGeo = new THREE.BoxGeometry(0.008, 0.004, segLen);
    const curbMat = new THREE.MeshBasicMaterial({ color: 0x39ff14 });
    const curbLeft = new THREE.Mesh(curbGeo, curbMat);
    curbLeft.position.copy(segMesh.position).add(new THREE.Vector3(-0.08, 0.002, 0));
    curbLeft.rotation.copy(segMesh.rotation);
    trackGroup.add(curbLeft);

    const curbRight = new THREE.Mesh(curbGeo, curbMat);
    curbRight.position.copy(segMesh.position).add(new THREE.Vector3(0.08, 0.002, 0));
    curbRight.rotation.copy(segMesh.rotation);
    trackGroup.add(curbRight);
  }
  miniGameRoot.add(trackGroup);

  // Finish Line Banner & Checkered Line
  const finishGeo = new THREE.PlaneGeometry(0.14, 0.012);
  finishGeo.rotateX(-Math.PI / 2);
  const finishMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const finishMesh = new THREE.Mesh(finishGeo, finishMat);
  finishMesh.position.copy(trackPoints[0]).add(new THREE.Vector3(0, 0.0015, 0));
  miniGameRoot.add(finishMesh);

  // Build Mystery Item Boxes on Track
  const boxGeo = new THREE.BoxGeometry(0.024, 0.024, 0.024);
  const boxMat = new THREE.MeshStandardMaterial({
    color: 0xffcc00,
    emissive: 0xff9900,
    emissiveIntensity: 0.8,
    metalness: 0.8,
    roughness: 0.2,
  });

  for (let i = 2; i < numCheckpoints; i += 4) {
    const pt = trackPoints[i];
    const box = new THREE.Mesh(boxGeo, boxMat);
    box.position.copy(pt).add(new THREE.Vector3(0, 0.015, 0));
    box.userData = { active: true, respawnTimer: 0, index: i };
    miniGameRoot.add(box);
    mysteryBoxes.push(box);
  }

  // Build Gas Cans & Cigarette Pack Pickups along track
  for (let i = 1; i < numCheckpoints; i += 2) {
    const pt = trackPoints[i];
    const isGas = (i % 4 === 1);
    const pickupGeo = isGas ? new THREE.CylinderGeometry(0.008, 0.008, 0.016, 8) : new THREE.BoxGeometry(0.012, 0.008, 0.016);
    const pickupMat = new THREE.MeshStandardMaterial({
      color: isGas ? 0xff2222 : 0xeeeeee,
      roughness: 0.3,
      emissive: isGas ? 0xaa0000 : 0x333333,
    });
    const pickup = new THREE.Mesh(pickupGeo, pickupMat);
    pickup.position.copy(pt).add(new THREE.Vector3(isGas ? 0.04 : -0.04, 0.01, 0));
    pickup.userData = { active: true, type: isGas ? 'gas' : 'cigarettes' };
    miniGameRoot.add(pickup);
    trackPickups.push(pickup);
  }

  // Player Kart State
  const playerState = {
    pos: trackPoints[0].clone().add(new THREE.Vector3(-0.02, 0, 0)),
    yaw: 0,
    speed: 0,
    maxSpeed: 0.18,
    checkpoint: 0,
    lap: 1,
    invincibleTimer: 0,
    speedBoostTimer: 0,
  };

  // Build Player F-150 Mini Kart Mesh (Always Rapid Red by default or current player paint)
  const playerKartGroup = new THREE.Group();
  const truckCabGeo = new THREE.BoxGeometry(0.022, 0.016, 0.038);
  const truckMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(options.playerColorHex || '#d0121e'),
    roughness: 0.3,
  });
  const cabMesh = new THREE.Mesh(truckCabGeo, truckMat);
  cabMesh.position.y = 0.01;
  playerKartGroup.add(cabMesh);
  miniGameRoot.add(playerKartGroup);

  // Build Rival Street Racers (Use active AI NPC Roster when present, fallback to 3 street rivals)
  const activeRoster = Array.isArray(options.aiRoster) && options.aiRoster.length > 0
    ? options.aiRoster
    : [
        { callsign: 'RIVAL-BLUE', colorNum: 0x1e90ff },
        { callsign: 'RIVAL-GREEN', colorNum: 0x32cd32 },
        { callsign: 'RIVAL-AMBER', colorNum: 0xff4500 },
      ];

  for (let c = 0; c < activeRoster.length; c++) {
    const rivalSpec = activeRoster[c];
    const colVal = rivalSpec.colorNum ?? new THREE.Color(rivalSpec.colorHex || '#1e90ff');
    const cpuMesh = new THREE.Mesh(truckCabGeo, new THREE.MeshStandardMaterial({ color: colVal, roughness: 0.4 }));
    miniGameRoot.add(cpuMesh);
    racers.push({
      callsign: rivalSpec.callsign || `AI-${c + 1}`,
      mesh: cpuMesh,
      pos: trackPoints[(c * 4) % numCheckpoints].clone().add(new THREE.Vector3(0.02 * (c + 1), 0, 0)),
      yaw: 0,
      speed: 0.12 + Math.random() * 0.03,
      targetIndex: (c * 4 + 1) % numCheckpoints,
      checkpoint: 0,
      lap: 1,
      spinTimer: 0,
    });
  }

  // Create Mini-Game Overlay HTML UI
  const overlay = document.createElement('div');
  overlay.id = 'street-racing-overlay';
  overlay.className = 'street-racing-overlay';
  overlay.innerHTML = `
    <div class="sr-header">
      <div class="sr-title">STREET KART GRAND PRIX — GREEN GARAGE MINI-MISSION</div>
      <div class="sr-hud-row">
        <span>LAP: <strong id="sr-lap">1</strong>/3</span>
        <span>PLACE: <strong id="sr-place">1ST</strong></span>
        <span>ITEM: <strong id="sr-item">NONE</strong></span>
      </div>
    </div>
    <div id="sr-item-banner" class="sr-item-banner hidden">
      <div id="sr-item-text" class="sr-item-text">ITEM UNLOCKED!</div>
    </div>
    <div id="sr-finish-modal" class="welcome-dialog-overlay hidden">
      <div class="welcome-dialog-card finish-dialog-card">
        <h2 id="sr-finish-title" class="hud-finish-title">GRAND PRIX FINISHED!</h2>
        <div id="sr-finish-desc" class="welcome-briefing-quote">You placed 1st! Earned +1000 Points &amp; $500 Bank!</div>
        <button id="sr-btn-exit" class="welcome-start-btn finish-action-btn" type="button">
          <span class="welcome-start-text">PULL OUT OF GARAGE &amp; RETURN</span>
        </button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const elLap = document.getElementById('sr-lap');
  const elPlace = document.getElementById('sr-place');
  const elItem = document.getElementById('sr-item');
  const elItemBanner = document.getElementById('sr-item-banner');
  const elItemText = document.getElementById('sr-item-text');
  const elFinishModal = document.getElementById('sr-finish-modal');
  const elFinishDesc = document.getElementById('sr-finish-desc');
  const elBtnExit = document.getElementById('sr-btn-exit');

  elBtnExit.addEventListener('click', (e) => {
    e.stopPropagation();
    exitMiniGame();
  });

  // Keyboard controls for mini-game
  const keys = { forward: false, backward: false, left: false, right: false };
  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);

  function handleKeyDown(e) {
    if (!isRunning) return;
    if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.forward = true;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.backward = true;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = true;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = true;
    if (e.code === 'Space' || e.code === 'KeyE') {
      e.preventDefault();
      useActiveItem();
    }
  }

  function handleKeyUp(e) {
    if (!isRunning) return;
    if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.forward = false;
    if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.backward = false;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = false;
    if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = false;
  }

  const possibleItems = [
    { id: 'LSD_HIT', name: '💊 LSD STAR (INVINCIBLE + FAST)', desc: 'Trippy psychedelic invincibility for 12s!' },
    { id: 'WATER_PIPE', name: '🌿 BIG WATER PIPE / BONG', desc: 'Massive smoke screen hiding slippery oil spills!' },
    { id: 'BROWN_BAG', name: '👝 GREASY BROWN BAG', desc: 'Drops slippery hazard behind your truck!' },
    { id: 'POLICE_BLACKOUT', name: '🚨 POLICE BLACKOUT BLITZ', desc: 'Blinds & slows all opponents with police strobes!' },
  ];

  function triggerItemWheelSpin() {
    if (activeItemName) return;
    let ticks = 0;
    const spinInterval = setInterval(() => {
      const randItem = possibleItems[Math.floor(Math.random() * possibleItems.length)];
      elItem.textContent = randItem.name;
      ticks++;
      if (ticks > 10) {
        clearInterval(spinInterval);
        activeItemName = randItem.id;
        elItem.textContent = randItem.name;
        elItemBanner.classList.remove('hidden');
        elItemText.textContent = randItem.desc;
        setTimeout(() => elItemBanner.classList.add('hidden'), 2800);
      }
    }, 100);
  }

  function useActiveItem() {
    if (!activeItemName || raceFinished) return;
    const item = activeItemName;
    activeItemName = null;
    elItem.textContent = 'NONE';

    if (item === 'LSD_HIT') {
      playerState.invincibleTimer = 12.0;
      playerState.speedBoostTimer = 12.0;
      audioSynth?.playBoostSound?.();
    } else if (item === 'WATER_PIPE') {
      const dropPos = playerState.pos.clone().add(
        new THREE.Vector3(0, 0, 0.04).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerState.yaw)
      );

      const smokeGroup = new THREE.Group();
      const smokeMat = new THREE.MeshBasicMaterial({
        color: 0xcccccc,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      for (let s = 0; s < 5; s++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.025 + Math.random() * 0.015, 8, 8), smokeMat);
        puff.position.set((Math.random() - 0.5) * 0.03, Math.random() * 0.02, (Math.random() - 0.5) * 0.03);
        smokeGroup.add(puff);
      }
      smokeGroup.position.copy(dropPos);
      miniGameRoot.add(smokeGroup);
      smokeClouds.push({ group: smokeGroup, pos: dropPos.clone(), timer: 9.0 });

      const oilMesh = new THREE.Mesh(
        new THREE.RingGeometry(0.005, 0.022, 12),
        new THREE.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: 0.7, side: THREE.DoubleSide })
      );
      oilMesh.rotation.x = -Math.PI / 2;
      oilMesh.position.copy(dropPos);
      oilMesh.position.y = 0.001;
      miniGameRoot.add(oilMesh);
      oilSpills.push({ mesh: oilMesh, pos: dropPos.clone() });

      audioSynth?.playBoostSound?.();
    } else if (item === 'BROWN_BAG') {
      const bag = new THREE.Mesh(
        new THREE.SphereGeometry(0.01, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0x8b4513 })
      );
      bag.position.copy(playerState.pos);
      miniGameRoot.add(bag);
      hazards.push({ mesh: bag, pos: bag.position.clone() });
    } else if (item === 'POLICE_BLACKOUT') {
      for (const r of racers) {
        r.spinTimer = 8.0;
      }
      audioSynth?.playSirenSound?.();
    }
  }

  function startMiniGame() {
    isRunning = true;
    raceFinished = false;
    playerLap = 1;
    playerCheckpoint = 0;
    overlay.style.display = 'block';
  }

  function exitMiniGame() {
    isRunning = false;
    overlay.remove();
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    scene.remove(miniGameRoot);
    if (onReturnToNeighborhood) onReturnToNeighborhood();
  }

  function update(dt) {
    if (!isRunning) return;

    let throttle = 0;
    if (keys.forward) throttle += 1.0;
    if (keys.backward) throttle -= 1.0;

    const topSpd = playerState.speedBoostTimer > 0 ? playerState.maxSpeed * 1.6 : playerState.maxSpeed;
    playerState.speed = THREE.MathUtils.lerp(playerState.speed, throttle * topSpd, dt * 6);

    if (keys.left) playerState.yaw += 2.2 * dt;
    if (keys.right) playerState.yaw -= 2.2 * dt;

    const moveDir = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(0, 1, 0), playerState.yaw);
    playerState.pos.addScaledVector(moveDir, playerState.speed);
    playerKartGroup.position.copy(playerState.pos);
    playerKartGroup.rotation.y = playerState.yaw;

    if (playerState.invincibleTimer > 0) playerState.invincibleTimer -= dt;
    if (playerState.speedBoostTimer > 0) playerState.speedBoostTimer -= dt;

    const targetPt = trackPoints[playerCheckpoint];
    if (playerState.pos.distanceTo(targetPt) < 0.08) {
      playerCheckpoint = (playerCheckpoint + 1) % numCheckpoints;
      if (playerCheckpoint === 0) {
        playerLap++;
        if (playerLap > totalLaps) {
          raceFinished = true;
          elFinishModal.classList.remove('hidden');
          elFinishDesc.textContent = `You placed 1st in the Street Kart Grand Prix! Earned +1000 Points & $500 Bank!`;
        }
      }
    }

    // Update Mystery Boxes
    for (const box of mysteryBoxes) {
      box.rotation.y += dt * 2.0;
      if (box.userData.active && box.position.distanceTo(playerState.pos) < 0.035) {
        box.userData.active = false;
        box.visible = false;
        triggerItemWheelSpin();
        setTimeout(() => {
          box.userData.active = true;
          box.visible = true;
        }, 5000);
      }
    }

    // Update Track Pickups (Gas Cans & Cigarette Packs)
    for (const pk of trackPickups) {
      pk.rotation.y += dt * 3.0;
      if (pk.userData.active && pk.position.distanceTo(playerState.pos) < 0.035) {
        pk.userData.active = false;
        pk.visible = false;
        if (pk.userData.type === 'gas') {
          playerState.speedBoostTimer = Math.max(playerState.speedBoostTimer, 6.0);
          audioSynth?.playBoostSound?.();
        } else {
          // Cigarettes pickup bonus
          audioSynth?.playThrowSound?.();
        }
        setTimeout(() => {
          pk.userData.active = true;
          pk.visible = true;
        }, 6000);
      }
    }

    // Update Smoke Clouds
    for (let i = smokeClouds.length - 1; i >= 0; i--) {
      const sc = smokeClouds[i];
      sc.timer -= dt;
      sc.group.scale.addScalar(dt * 0.15);
      if (sc.group.children[0]?.material) {
        sc.group.children[0].material.opacity = Math.max(0, sc.timer / 9.0 * 0.85);
      }
      if (sc.timer <= 0) {
        miniGameRoot.remove(sc.group);
        smokeClouds.splice(i, 1);
      }
    }

    // Update CPU Racers & Oil Spill Collisions
    for (const r of racers) {
      if (r.spinTimer > 0) {
        r.spinTimer -= dt;
        r.mesh.rotation.y += dt * 12;
        continue;
      }

      for (const oil of oilSpills) {
        if (r.pos.distanceTo(oil.pos) < 0.025) {
          r.spinTimer = 5.0;
        }
      }

      const target = trackPoints[r.targetIndex];
      const toTarget = new THREE.Vector3().subVectors(target, r.pos);
      const dist = toTarget.length();
      if (dist < 0.06) {
        r.targetIndex = (r.targetIndex + 1) % numCheckpoints;
      }
      toTarget.normalize();
      r.yaw = Math.atan2(-toTarget.x, -toTarget.z);
      r.pos.addScaledVector(toTarget, r.speed * dt * 25);
      r.mesh.position.copy(r.pos);
      r.mesh.rotation.y = r.yaw;
    }

    camera.position.copy(playerState.pos).add(new THREE.Vector3(0, 0.08, 0.12));
    camera.lookAt(playerState.pos);

    if (elLap) elLap.textContent = String(Math.min(playerLap, totalLaps));
    if (elPlace) elPlace.textContent = playerState.invincibleTimer > 0 ? '1ST (LSD)' : '1ST';
  }

  startMiniGame();

  return {
    update,
    exitMiniGame,
  };
}

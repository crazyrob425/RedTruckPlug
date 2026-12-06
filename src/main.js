import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { buildSuburbanNeighborhood } from './scene/NeighborhoodBuilder.js';
import { buildMicroKart } from './scene/MicroKartBuilder.js';
import { createTruckPhysicsController } from './physics/TruckPhysicsController.js';
import { createPaperboySystem } from './gameplay/PaperboySystem.js';
import { createWebAudioSynth } from './audio/WebAudioSynth.js';
import { TRUCK_COLORS, UPGRADE_CATALOG } from './gameplay/UpgradeManager.js';
import {
  fetchTop20Leaderboard,
  submitLeaderboardScore,
  getSavedDriverName,
  setSavedDriverName,
} from './network/LeaderboardClient.js';

async function initApp() {
  const container = document.getElementById('canvas-container');

  // -------------------------------------------------------------------------
  // 1. THREE.JS SCENE, RENDERER & ACES FILMIC + BOKEH + BLOOM POST-PROCESSING
  // -------------------------------------------------------------------------
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c101c);
  scene.fog = new THREE.FogExp2(0x0c101c, 0.36);

  const camera = new THREE.PerspectiveCamera(
    46,
    window.innerWidth / window.innerHeight,
    0.008,
    14.0
  );

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2.0);
  renderer.setPixelRatio(pixelRatio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  container.appendChild(renderer.domElement);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.24;

  const composer = new EffectComposer(renderer);
  const rtSize = renderer.getDrawingBufferSize(new THREE.Vector2());
  composer.renderTarget1.depthTexture = new THREE.DepthTexture(rtSize.x, rtSize.y, THREE.FloatType);
  composer.renderTarget2.depthTexture = new THREE.DepthTexture(rtSize.x, rtSize.y, THREE.FloatType);

  composer.addPass(new RenderPass(scene, camera));

  const bokehPass = new BokehPass(scene, camera, {
    focus: 0.11,
    aperture: 0.0018,
    maxblur: 0.0018,
  });
  const unusedDepthTarget = bokehPass._renderTargetDepth || bokehPass.renderTargetDepth;
  if (unusedDepthTarget) unusedDepthTarget.dispose();
  bokehPass.setSize = function (width, height) {
    this.materialBokeh.uniforms['aspect'].value = width / height;
  };
  bokehPass.materialBokeh.defines.DEPTH_PACKING = 0;
  bokehPass.materialBokeh.fragmentShader = /* glsl */ `
    #include <common>
    varying vec2 vUv;
    uniform sampler2D tColor;
    uniform sampler2D tDepth;
    uniform float maxblur;
    uniform float aperture;
    uniform float nearClip;
    uniform float farClip;
    uniform float focus;
    uniform float aspect;
    #include <packing>

    float getDepth( const in vec2 screenPosition ) {
      return texture2D( tDepth, screenPosition ).x;
    }

    float getViewZ( const in float depth ) {
      #if PERSPECTIVE_CAMERA == 1
        return perspectiveDepthToViewZ( depth, nearClip, farClip );
      #else
        return orthographicDepthToViewZ( depth, nearClip, farClip );
      #endif
    }

    void main() {
      vec2 aspectcorrect = vec2( 1.0, aspect );
      float viewZ = getViewZ( getDepth( vUv ) );
      float rawFactor = focus + viewZ;
      float deadzone = max( 0.045, focus * 0.24 );
      float absDiff = max( 0.0, abs( rawFactor ) - deadzone );
      float normScale = 1.0 / max( 0.25, focus * 1.15 );
      float signedFactor = sign( rawFactor ) * absDiff * ( 0.35 + 0.14 * normScale );
      vec2 dofblur = vec2( clamp( signedFactor * aperture, -maxblur, maxblur ) );
      vec2 radius = dofblur * aspectcorrect;

      vec4 col = texture2D( tColor, vUv );
      if ( abs( dofblur.x ) < 0.00018 ) {
        gl_FragColor = vec4( col.rgb, 1.0 );
        return;
      }

      vec4 acc = col;
      float totalWeight = 1.0;
      for ( int i = 1; i <= 24; i++ ) {
        float fi = float( i );
        float r = sqrt( fi / 24.5 );
        float theta = fi * 2.39996323;
        vec2 offset = vec2( cos( theta ), sin( theta ) ) * r;
        vec2 sampleUv = vUv + offset * radius;
        float w = 1.0 - 0.25 * r * r;
        acc += texture2D( tColor, sampleUv ) * w;
        totalWeight += w;
      }
      gl_FragColor = vec4( acc.rgb / totalWeight, 1.0 );
    }
  `;
  bokehPass.materialBokeh.needsUpdate = true;
  composer.addPass(bokehPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.22,
    0.34,
    0.96
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  const fxaaPass = new ShaderPass(FXAAShader);
  const drawSize = renderer.getDrawingBufferSize(new THREE.Vector2());
  fxaaPass.material.uniforms['resolution'].value.set(1.0 / drawSize.x, 1.0 / drawSize.y);
  composer.addPass(fxaaPass);

  // -------------------------------------------------------------------------
  // 2. BUILD NIGHT-AMBER NEIGHBORHOOD, RED FORD F-150 & SPARK SCENE
  // -------------------------------------------------------------------------
  const neighborhood = buildSuburbanNeighborhood();
  scene.add(neighborhood.root);
  scene.add(neighborhood.nightGlowGroup);

  const microKart = buildMicroKart();
  microKart.kartRoot.scale.setScalar(2.0);
  scene.add(microKart.kartRoot);

  const sparkScene = new THREE.Scene();
  sparkScene.add(microKart.sparkPoints);

  const renderBokehFullscreenQuad = (pass, rendererArg, mat) => {
    const fsQuad = pass._fsQuad || pass.fsQuad;
    if (fsQuad) {
      fsQuad.material = mat;
      fsQuad.render(rendererArg);
    } else if (pass.quad2 && pass.scene2 && pass.camera2) {
      pass.quad2.material = mat;
      rendererArg.render(pass.scene2, pass.camera2);
    }
  };

  bokehPass.render = function (rendererArg, writeBuffer, readBuffer) {
    this.uniforms['tColor'].value = readBuffer.texture;
    this.uniforms['tDepth'].value = readBuffer.depthTexture;
    this.uniforms['nearClip'].value = this.camera.near;
    this.uniforms['farClip'].value = this.camera.far;

    if (this.renderToScreen) {
      rendererArg.setRenderTarget(null);
      renderBokehFullscreenQuad(this, rendererArg, this.materialBokeh);
    } else {
      rendererArg.setRenderTarget(writeBuffer);
      if (this.clear) rendererArg.clear();
      renderBokehFullscreenQuad(this, rendererArg, this.materialBokeh);
    }

    if (microKart && microKart.sparkPoints && microKart.sparkPoints.visible) {
      const sMat = microKart.sparkPoints.material;
      if (sMat && sMat.uniforms) {
        sMat.uniforms.tSceneDepth.value = readBuffer.depthTexture;
        sMat.uniforms.uNearClip.value = this.camera.near;
        sMat.uniforms.uFarClip.value = this.camera.far;
        sMat.uniforms.uFocus.value = this.uniforms['focus'].value;
        sMat.uniforms.uAperture.value = this.uniforms['aperture'].value;
        sMat.uniforms.uMaxBlur.value = this.uniforms['maxblur'].value;
        sMat.uniforms.uResolution.value.set(readBuffer.width, readBuffer.height);
      }
      const prevAutoClear = rendererArg.autoClear;
      rendererArg.autoClear = false;
      rendererArg.render(sparkScene, this.camera);
      rendererArg.autoClear = prevAutoClear;
    }
  };

  // -------------------------------------------------------------------------
  // 3. AUDIO, TRUCK PHYSICS & PAPERBOY DELIVERY GAMEPLAY
  // -------------------------------------------------------------------------
  const audioSynth = createWebAudioSynth();
  if (audioSynth.preload) audioSynth.preload();

  const physics = await createTruckPhysicsController(neighborhood);
  const paperboy = createPaperboySystem(scene, neighborhood, physics, audioSynth);

  paperboy.onUpgradesChanged((upgrades, colorObj) => {
    if (microKart.setTruckColor && colorObj) {
      microKart.setTruckColor(colorObj.num);
    }
    if (microKart.setUpgradeVisuals) {
      microKart.setUpgradeVisuals(upgrades);
    }
  });

  let camShakeTimer = 0;
  let camShakeIntensity = 0;

  physics.onCrash((dmg, severity) => {
    if (audioSynth.playHeavyCrash) audioSynth.playHeavyCrash();
    camShakeTimer = 0.24;
    camShakeIntensity = Math.min(1.0, 0.4 + severity * 0.6);
    showHudToast(`CRASH! -${dmg} HP (${physics.state.health}/${physics.state.maxHealth})`, 'red');
  });

  physics.onGateBlocked(() => {
    showHudToast('SERVE ALL CUSTOMERS TO UNLOCK BONUS COURSE!', 'amber');
  });

  // -------------------------------------------------------------------------
  // 4. CAMERA MODES (1: CHASE, 2: HOOD, 3: BLOCK ORBIT, 4: DRONE)
  // -------------------------------------------------------------------------
  const orbitControls = new OrbitControls(camera, renderer.domElement);
  orbitControls.enableDamping = true;
  orbitControls.dampingFactor = 0.07;
  orbitControls.minDistance = 0.06;
  orbitControls.maxDistance = 2.6;
  orbitControls.maxPolarAngle = Math.PI * 0.47;
  orbitControls.enabled = false;

  let activeCameraMode = 1;
  const camCurrentPos = new THREE.Vector3(0, 0.055, 0.88);
  const camCurrentLookAt = new THREE.Vector3(0, 0.015, 0.70);
  const _camDesiredPos = new THREE.Vector3();
  const _camDesiredLook = new THREE.Vector3();

  const camButtons = document.querySelectorAll('.cam-pill');

  function setCameraMode(mode) {
    activeCameraMode = mode;
    if (microKart.setCockpitRoadOnly) {
      microKart.setCockpitRoadOnly(false);
    }
    camButtons.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.cam) === mode);
    });
    if (mode === 3) {
      orbitControls.enabled = true;
      orbitControls.target.copy(physics.state.position).add(new THREE.Vector3(0, 0.02, 0));
      camera.position.copy(orbitControls.target).add(new THREE.Vector3(0.24, 0.28, 0.28));
      orbitControls.update();
    } else {
      orbitControls.enabled = false;
    }
  }

  camButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setCameraMode(Number(btn.dataset.cam));
      hideWelcomeDialog();
    });
  });

  // -------------------------------------------------------------------------
  // 4B. TOGGLEABLE FLOATING FLUORESCENT GREEN 3D GPS ARROW (DEFAULT: ON)
  // -------------------------------------------------------------------------
  let gpsEnabled = true;
  const btnToggleGps = document.getElementById('btn-toggle-gps');
  const elGpsToggleState = document.getElementById('gps-toggle-state');

  const gpsArrowGroup = new THREE.Group();
  gpsArrowGroup.name = 'FloatingGpsArrow';
  gpsArrowGroup.renderOrder = 25;

  // Size = ~85% of F-150 cab footprint (~0.014 world units -> ~0.012 arrow)
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(0, 0.0060);
  arrowShape.lineTo(0.0053, -0.0005);
  arrowShape.lineTo(0.0020, -0.0005);
  arrowShape.lineTo(0.0020, -0.0060);
  arrowShape.lineTo(-0.0020, -0.0060);
  arrowShape.lineTo(-0.0020, -0.0005);
  arrowShape.lineTo(-0.0053, -0.0005);
  arrowShape.closePath();

  const gpsArrowGeo = new THREE.ExtrudeGeometry(arrowShape, {
    depth: 0.0018,
    bevelEnabled: true,
    bevelThickness: 0.00025,
    bevelSize: 0.00022,
    bevelSegments: 2,
  });
  gpsArrowGeo.rotateX(Math.PI / 2); // +Y in 2D shape becomes +Z forward
  gpsArrowGeo.translate(0, 0.0009, 0);

  const gpsArrowMat = new THREE.MeshBasicMaterial({
    color: 0x39ff14,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const gpsArrowMesh = new THREE.Mesh(gpsArrowGeo, gpsArrowMat);
  gpsArrowMesh.renderOrder = 25;
  gpsArrowGroup.add(gpsArrowMesh);

  const gpsEdgesGeo = new THREE.EdgesGeometry(gpsArrowGeo, 25);
  const gpsEdgesMat = new THREE.LineBasicMaterial({
    color: 0xa6ff80,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const gpsArrowOutline = new THREE.LineSegments(gpsEdgesGeo, gpsEdgesMat);
  gpsArrowOutline.renderOrder = 26;
  gpsArrowGroup.add(gpsArrowOutline);
  scene.add(gpsArrowGroup);

  let gpsCurrentYaw = Math.PI;

  function setGpsEnabled(on) {
    gpsEnabled = Boolean(on);
    if (btnToggleGps) {
      btnToggleGps.classList.toggle('is-enabled', gpsEnabled);
      btnToggleGps.setAttribute('aria-pressed', gpsEnabled ? 'true' : 'false');
    }
    if (elGpsToggleState) {
      elGpsToggleState.textContent = gpsEnabled ? 'ON' : 'OFF';
    }
    if (!gpsEnabled) {
      gpsArrowGroup.visible = false;
    }
  }

  if (btnToggleGps) {
    btnToggleGps.addEventListener('click', (e) => {
      e.stopPropagation();
      setGpsEnabled(!gpsEnabled);
    });
  }
  setGpsEnabled(true);

  function findNearestGpsTarget(truckPos) {
    let bestHouse = null;
    let bestDistSq = Infinity;
    for (const h of neighborhood.houseRecords) {
      if (!h.isCustomer || h.servedToday || h.furiousToday) continue;
      const dx = h.lotCenterX - truckPos.x;
      const dz = h.lotCenterZ - truckPos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestHouse = h;
      }
    }
    if (bestHouse) {
      return { x: bestHouse.lotCenterX, z: bestHouse.lotCenterZ };
    }
    if (paperboy.gameState.bonusUnlocked) {
      return { x: 0, z: neighborhood.bonusFinishZ };
    }
    return null;
  }

  function updateGpsArrow(dt, st, elapsedTime) {
    if (!gpsEnabled || paperboy.gameState.gameOver || paperboy.gameState.dayComplete) {
      gpsArrowGroup.visible = false;
      return;
    }
    const target = findNearestGpsTarget(st.position);
    if (!target) {
      gpsArrowGroup.visible = false;
      return;
    }

    gpsArrowGroup.visible = true;
    const bob = Math.sin(elapsedTime * 4.5) * 0.0010;
    gpsArrowGroup.position
      .copy(st.position)
      .addScaledVector(st.tangent, 0.036)
      .addScaledVector(st.normal, 0.0185 + bob);

    const dx = target.x - gpsArrowGroup.position.x;
    const dz = target.z - gpsArrowGroup.position.z;
    const desiredYaw = Math.atan2(dx, dz);
    const diff = ((desiredYaw - gpsCurrentYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    gpsCurrentYaw += diff * Math.min(1, dt * 12.0);
    gpsArrowGroup.rotation.set(0, gpsCurrentYaw, 0);

    const pulse = 1.0 + Math.sin(elapsedTime * 6.0) * 0.05;
    gpsArrowGroup.scale.setScalar(pulse);
  }

  function updateCamera(dt) {
    const st = physics.state;
    if (camShakeTimer > 0) camShakeTimer = Math.max(0, camShakeTimer - dt);

    if (activeCameraMode === 3) {
      orbitControls.target.lerp(st.position, Math.min(1, dt * 6));
      orbitControls.update();
      return;
    }

    if (activeCameraMode === 4) {
      // Drone aerial view following truck across suburban blocks
      _camDesiredPos.set(st.position.x, st.position.y + 0.34, st.position.z + 0.22);
      _camDesiredLook.set(st.position.x, st.position.y + 0.01, st.position.z - 0.04);
      camCurrentPos.lerp(_camDesiredPos, Math.min(1, dt * 5.5));
      camCurrentLookAt.lerp(_camDesiredLook, Math.min(1, dt * 7.5));
      camera.position.copy(camCurrentPos);
      camera.lookAt(camCurrentLookAt);
      return;
    }

    if (activeCameraMode === 2) {
      // Hood / windshield cam overlooking the Rapid Red power-dome hood
      _camDesiredPos
        .copy(st.position)
        .addScaledVector(st.tangent, 0.005)
        .addScaledVector(st.normal, 0.021);
      _camDesiredLook
        .copy(st.position)
        .addScaledVector(st.tangent, 0.14)
        .addScaledVector(st.normal, 0.012);
      camCurrentPos.lerp(_camDesiredPos, Math.min(1, dt * 18));
      camCurrentLookAt.lerp(_camDesiredLook, Math.min(1, dt * 18));
      camera.position.copy(camCurrentPos);
      camera.lookAt(camCurrentLookAt);
      return;
    }

    // Mode 1: Low-angle F-150 Chase Cam
    const speedFrac = Math.min(1.0, Math.abs(st.speed) / 0.28);
    const trailDist = 0.092 + speedFrac * 0.018;
    _camDesiredPos
      .copy(st.position)
      .addScaledVector(st.tangent, -trailDist)
      .addScaledVector(st.normal, 0.046);
    _camDesiredLook
      .copy(st.position)
      .addScaledVector(st.tangent, 0.068)
      .addScaledVector(st.normal, 0.012);

    camCurrentPos.lerp(_camDesiredPos, Math.min(1, dt * 10));
    camCurrentLookAt.lerp(_camDesiredLook, Math.min(1, dt * 14));

    camera.position.copy(camCurrentPos);
    if (camShakeTimer > 0) {
      const amp = camShakeIntensity * (camShakeTimer / 0.24) * 0.0035;
      camera.position.x += (Math.random() - 0.5) * amp;
      camera.position.y += (Math.random() - 0.5) * amp;
    }
    camera.lookAt(camCurrentLookAt);
  }

  // -------------------------------------------------------------------------
  // 5. SPEEDOMETER SEGMENTS, JOOG MAP & HUD ELEMENTS
  // -------------------------------------------------------------------------
  const ticksGroup = document.getElementById('speedo-ticks-group');
  const speedoCasing = document.getElementById('speedo-bar-casing');
  const speedoSegEls = [];
  const SPEEDO_SEG_COLORS = [
    '#ffffff', '#ffffff', '#ffffff', '#ffffff', '#ffffff', '#f6feff',
    '#e8fcff', '#d4f9ff', '#bcf5ff', '#a0f1ff', '#82ecff', '#62e7ff',
    '#44e3ff', '#28dfff', '#12dcff', '#00d9ff', '#00e4ff', '#00f0ff',
  ];

  if (ticksGroup) {
    const kx = 66.0;
    const ky = 36.0;
    const ux = 7.2;
    const uy = -10.8;
    const vx = 16.4;
    const vy = -2.25;
    const wx = 10.5;
    const wy = 11.2;

    if (speedoCasing) {
      const pts = [
        [kx - 6.28 * ux - 2.4, ky - 6.28 * uy + 2.2],
        [kx - 1.6, ky - 2.8],
        [kx + 12.22 * vx + 2.8, ky + 12.22 * vy - 2.6],
        [kx + 12.22 * vx + wx + 3.2, ky + 12.22 * vy + wy + 2.2],
        [kx + wx + 2.0, ky + wy + 2.4],
        [kx - 6.28 * ux + wx + 0.4, ky - 6.28 * uy + wy + 2.8],
      ];
      speedoCasing.setAttribute('points', pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' '));
    }

    let svgMarkup = '';
    const pad = 0.13;
    for (let s = 0; s < 6; s++) {
      const s0 = s + pad;
      const s1 = s + 1.0 - pad;
      const p0x = kx - (6.0 - s0) * ux;
      const p0y = ky - (6.0 - s0) * uy;
      const p1x = kx - (6.0 - s1) * ux;
      const p1y = ky - (6.0 - s1) * uy;
      svgMarkup += `<polygon id="speedo-seg-${s}" class="speedo-seg" points="${p0x.toFixed(2)},${p0y.toFixed(2)} ${p1x.toFixed(2)},${p1y.toFixed(2)} ${(p1x + wx).toFixed(2)},${(p1y + wy).toFixed(2)} ${(p0x + wx).toFixed(2)},${(p0y + wy).toFixed(2)}" />`;
    }
    for (let t = 0; t < 12; t++) {
      const idx = 6 + t;
      const t0 = t + pad;
      const t1 = t + 1.0 - pad;
      const p0x = kx + t0 * vx;
      const p0y = ky + t0 * vy;
      const p1x = kx + t1 * vx;
      const p1y = ky + t1 * vy;
      svgMarkup += `<polygon id="speedo-seg-${idx}" class="speedo-seg" points="${p0x.toFixed(2)},${p0y.toFixed(2)} ${p1x.toFixed(2)},${p1y.toFixed(2)} ${(p1x + wx).toFixed(2)},${(p1y + wy).toFixed(2)} ${(p0x + wx).toFixed(2)},${(p0y + wy).toFixed(2)}" />`;
    }
    ticksGroup.innerHTML = svgMarkup;
    for (let i = 0; i < 18; i++) {
      speedoSegEls.push(document.getElementById(`speedo-seg-${i}`));
    }
  }

  // Joog Map Canvas Renderer (2D Neighborhood Grid + Customers + Pickups + 5-O + F-150 Arrow)
  const joogCanvas = document.getElementById('minimap-canvas');
  const joogCtx = joogCanvas ? joogCanvas.getContext('2d') : null;
  const cameraFrustum = new THREE.Frustum();
  const _projScreenMatrix = new THREE.Matrix4();
  const _fovCheckPos = new THREE.Vector3();
  const joogMapBursts = [];

  function spawnJoogMapBurst(house, success) {
    if (!house) return;
    const particles = [];
    const count = 16;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const spd = 24 + Math.random() * 34;
      particles.push({
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 2.2 + Math.random() * 2.2,
      });
    }
    joogMapBursts.push({
      x: house.lotCenterX,
      z: house.lotCenterZ,
      success: Boolean(success),
      age: 0,
      maxAge: 0.72,
      particles,
    });
  }

  paperboy.onDeliveryResult(({ house, success }) => {
    spawnJoogMapBurst(house, success);
  });

  function drawJoogMap(st, elapsedTime, dt = 0.016) {
    if (!joogCtx || !joogCanvas) return;
    const w = joogCanvas.width;
    const h = joogCanvas.height;
    joogCtx.clearRect(0, 0, w, h);

    // Dark translucent background
    joogCtx.fillStyle = 'rgba(8, 12, 22, 0.92)';
    joogCtx.fillRect(0, 0, w, h);

    const mapMinX = -1.04;
    const mapMaxX = 1.04;
    const mapMinZ = -2.24;
    const mapMaxZ = 1.04;

    // Auto-frame neighborhood tightly, zooming out slightly when entering northern Bonus Run
    const activeMinZ = st.inBonusCourse || paperboy.gameState.bonusUnlocked ? -2.22 : -1.12;
    const spanX = mapMaxX - mapMinX;
    const spanZ = mapMaxZ - activeMinZ;
    const scale = Math.min((w - 28) / spanX, (h - 28) / spanZ);
    const ox = (w - spanX * scale) * 0.5 - mapMinX * scale;
    const oz = (h - spanZ * scale) * 0.5 - activeMinZ * scale;

    const toPxX = (x) => x * scale + ox;
    const toPxY = (z) => z * scale + oz;

    // Draw suburban blocks
    joogCtx.fillStyle = '#182430';
    for (let bx = 0; bx < 3; bx++) {
      const [x0, x1] = neighborhood.blockIntervals[bx];
      for (let bz = 0; bz < 3; bz++) {
        const [z0, z1] = neighborhood.blockIntervals[bz];
        joogCtx.fillRect(
          toPxX(x0),
          toPxY(z0),
          (x1 - x0) * scale,
          (z1 - z0) * scale
        );
      }
    }

    // Draw asphalt grid streets + bonus runway
    joogCtx.strokeStyle = '#364152';
    joogCtx.lineWidth = neighborhood.streetWidth * scale;
    for (const sx of neighborhood.streetLines) {
      joogCtx.beginPath();
      joogCtx.moveTo(toPxX(sx), toPxY(-0.96));
      joogCtx.lineTo(toPxX(sx), toPxY(0.96));
      joogCtx.stroke();
    }
    for (const sz of neighborhood.streetLines) {
      joogCtx.beginPath();
      joogCtx.moveTo(toPxX(-0.96), toPxY(sz));
      joogCtx.lineTo(toPxX(0.96), toPxY(sz));
      joogCtx.stroke();
    }

    // Bonus Course corridor indicator north of z = -0.96
    joogCtx.fillStyle = paperboy.gameState.bonusUnlocked ? 'rgba(0, 229, 255, 0.25)' : 'rgba(255, 59, 48, 0.16)';
    joogCtx.fillRect(toPxX(-0.12), toPxY(-2.15), 0.24 * scale, 1.19 * scale);

    // Draw Houses & Customer Statuses
    for (const house of neighborhood.houseRecords) {
      const hx = toPxX(house.lotCenterX);
      const hz = toPxY(house.lotCenterZ);

      if (house.servedToday) {
        // Delivered: remove waiting circle and show a clean green checkmark badge
        joogCtx.fillStyle = '#1f9d3a';
        joogCtx.fillRect(hx - 6, hz - 6, 12, 12);
        joogCtx.strokeStyle = '#b4ffbf';
        joogCtx.lineWidth = 1.4;
        joogCtx.strokeRect(hx - 6, hz - 6, 12, 12);
        joogCtx.fillStyle = '#ffffff';
        joogCtx.font = '900 10px Inter, sans-serif';
        joogCtx.textAlign = 'center';
        joogCtx.textBaseline = 'middle';
        joogCtx.fillText('✓', hx, hz + 0.5);
        continue;
      }

      let col = '#4a5568';
      let rad = 5.5;
      if (house.furiousToday) {
        col = Math.floor(elapsedTime * 8) % 2 === 0 ? '#ff2a1e' : '#ffaa44';
        rad = 8.5;
      } else if (house.isCustomer) {
        col = '#39ff14';
        rad = 8.0;
      } else if (house.cooldownDays > 0) {
        col = '#7a3b2e';
        rad = 5.5;
      }
      joogCtx.fillStyle = col;
      joogCtx.beginPath();
      joogCtx.arc(hx, hz, rad, 0, Math.PI * 2);
      joogCtx.fill();

      if (house.furiousToday) {
        joogCtx.fillStyle = '#ffffff';
        joogCtx.font = '900 12px Orbitron, sans-serif';
        joogCtx.textAlign = 'center';
        joogCtx.textBaseline = 'alphabetic';
        joogCtx.fillText('!', hx, hz - 10);
      }
    }

    // Draw Active Pickups & Standing BBR Bonus Signs
    for (const p of neighborhood.pickups) {
      if (!p.active) continue;
      joogCtx.fillStyle =
        p.type === 'gas_can' ? '#ffaa22' :
        p.type === 'glass_bubble' ? '#00e5ff' :
        p.type === 'pudding_crate' ? '#f6e37c' : '#32d74b';
      joogCtx.fillRect(toPxX(p.x) - 2.5, toPxY(p.z) - 2.5, 5, 5);
    }
    if (neighborhood.bbrSigns) {
      joogCtx.fillStyle = '#ffd27d';
      for (const sign of neighborhood.bbrSigns) {
        if (sign.hit) continue;
        joogCtx.fillRect(toPxX(sign.x) - 2, toPxY(sign.z) - 2, 4, 4);
      }
    }
    if (paperboy.activeDonuts) {
      for (const don of paperboy.activeDonuts) {
        joogCtx.strokeStyle = '#ff78b8';
        joogCtx.lineWidth = 2.2;
        joogCtx.beginPath();
        joogCtx.arc(toPxX(don.pos.x), toPxY(don.pos.z), 4.0, 0, Math.PI * 2);
        joogCtx.stroke();
      }
    }

    // Draw Foot & Bicycle Police Officers
    joogCtx.fillStyle = '#6ec2ff';
    for (const fc of paperboy.footCops) {
      joogCtx.beginPath();
      joogCtx.arc(toPxX(fc.x), toPxY(fc.z), 3.0, 0, Math.PI * 2);
      joogCtx.fill();
    }
    for (const bc of paperboy.bikeCops) {
      joogCtx.beginPath();
      joogCtx.arc(toPxX(bc.x), toPxY(bc.z), 3.4, 0, Math.PI * 2);
      joogCtx.fill();
    }

    const scannerActive = Boolean(paperboy.gameState.upgrades.earlyWarningScannerUnlocked);
    const scannerRange = 0.74;
    if (scannerActive) {
      camera.updateMatrixWorld();
      _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      cameraFrustum.setFromProjectionMatrix(_projScreenMatrix);

      const tx = toPxX(st.position.x);
      const tz = toPxY(st.position.z);
      const rPx = scannerRange * scale;

      // Sweeping radar cone & range circle around the F-150
      joogCtx.save();
      joogCtx.strokeStyle = 'rgba(0, 229, 255, 0.34)';
      joogCtx.lineWidth = 1.4;
      joogCtx.setLineDash([5, 4]);
      joogCtx.beginPath();
      joogCtx.arc(tx, tz, rPx, 0, Math.PI * 2);
      joogCtx.stroke();
      joogCtx.setLineDash([]);

      const sweepAng = elapsedTime * 2.4;
      joogCtx.fillStyle = 'rgba(0, 229, 255, 0.11)';
      joogCtx.beginPath();
      joogCtx.moveTo(tx, tz);
      joogCtx.arc(tx, tz, rPx, sweepAng, sweepAng + 0.65);
      joogCtx.closePath();
      joogCtx.fill();
      joogCtx.restore();
    }

    // Draw Moving Traffic & 5-O Cruisers (Early Warning Scanner highlights nearby cruisers before 3D FOV!)
    for (const car of paperboy.trafficCars) {
      const cx = toPxX(car.x);
      const cz = toPxY(car.z);

      if (car.isPolice) {
        const distToTruck = Math.hypot(car.x - st.position.x, car.z - st.position.z);
        let highlightedPreFov = false;
        let highlightedNear = false;
        if (scannerActive && distToTruck <= scannerRange) {
          _fovCheckPos.set(car.x, 0.01, car.z);
          const insideFrustum = cameraFrustum.containsPoint(_fovCheckPos) && distToTruck < 0.42;
          highlightedPreFov = !insideFrustum;
          highlightedNear = insideFrustum;
        }

        if (highlightedPreFov) {
          const pulseR = 10 + Math.sin(elapsedTime * 11) * 3.5;
          joogCtx.save();
          joogCtx.strokeStyle = 'rgba(0, 229, 255, 0.35)';
          joogCtx.lineWidth = 1.2;
          joogCtx.setLineDash([3, 3]);
          joogCtx.beginPath();
          joogCtx.moveTo(toPxX(st.position.x), toPxY(st.position.z));
          joogCtx.lineTo(cx, cz);
          joogCtx.stroke();
          joogCtx.setLineDash([]);

          joogCtx.strokeStyle = Math.floor(elapsedTime * 8) % 2 === 0 ? '#00e5ff' : '#ffaa22';
          joogCtx.lineWidth = 2.4;
          joogCtx.beginPath();
          joogCtx.arc(cx, cz, pulseR, 0, Math.PI * 2);
          joogCtx.stroke();

          joogCtx.fillStyle = '#00e5ff';
          joogCtx.font = '900 9px Orbitron, sans-serif';
          joogCtx.textAlign = 'center';
          joogCtx.fillText('5-O', cx, cz - pulseR - 3);
          joogCtx.restore();
        } else if (highlightedNear) {
          joogCtx.strokeStyle = 'rgba(0, 229, 255, 0.78)';
          joogCtx.lineWidth = 1.6;
          joogCtx.beginPath();
          joogCtx.arc(cx, cz, 8.5, 0, Math.PI * 2);
          joogCtx.stroke();
        }

        joogCtx.fillStyle = car.pursuitTimer > 0
          ? (Math.floor(elapsedTime * 12) % 2 === 0 ? '#ff2222' : '#0088ff')
          : highlightedPreFov
          ? '#ffaa22'
          : highlightedNear
          ? '#00e5ff'
          : '#4a648a';
      } else {
        joogCtx.fillStyle = '#ffd27d';
      }
      joogCtx.beginPath();
      joogCtx.arc(cx, cz, car.isPolice ? (car.pursuitTimer > 0 ? 7.0 : 5.2) : 3.8, 0, Math.PI * 2);
      joogCtx.fill();
    }

    // Draw Color-Coded Delivery Result Particle Bursts (Green = Success, Red = Miss) at House Coordinates
    for (let i = joogMapBursts.length - 1; i >= 0; i--) {
      const burst = joogMapBursts[i];
      burst.age += dt;
      if (burst.age >= burst.maxAge) {
        joogMapBursts.splice(i, 1);
        continue;
      }
      const p = burst.age / burst.maxAge;
      const alpha = Math.max(0, 1 - p);
      const bx = toPxX(burst.x);
      const bz = toPxY(burst.z);
      const mainCol = burst.success ? `rgba(57, 255, 20, ${alpha.toFixed(3)})` : `rgba(255, 42, 30, ${alpha.toFixed(3)})`;
      const coreCol = burst.success ? `rgba(210, 255, 200, ${alpha.toFixed(3)})` : `rgba(255, 190, 180, ${alpha.toFixed(3)})`;

      joogCtx.save();
      // Expanding shockwave ring at the house coordinate
      joogCtx.strokeStyle = mainCol;
      joogCtx.lineWidth = 2.6 * (1 - p * 0.5);
      joogCtx.beginPath();
      joogCtx.arc(bx, bz, 5 + p * 26, 0, Math.PI * 2);
      joogCtx.stroke();

      // Radial burst particles
      for (const pt of burst.particles) {
        const pxPos = bx + pt.vx * burst.age;
        const pyPos = bz + pt.vy * burst.age;
        joogCtx.fillStyle = p < 0.35 ? coreCol : mainCol;
        joogCtx.beginPath();
        joogCtx.arc(pxPos, pyPos, pt.size * (1 - p * 0.55), 0, Math.PI * 2);
        joogCtx.fill();
      }
      joogCtx.restore();
    }

    // Draw Live Red F-150 Directional Arrow
    const px = toPxX(st.position.x);
    const py = toPxY(st.position.z);
    joogCtx.save();
    joogCtx.translate(px, py);
    const angle = Math.atan2(st.tangent.x, st.tangent.z);
    joogCtx.rotate(-angle + Math.PI);
    joogCtx.fillStyle = '#ff242e';
    joogCtx.strokeStyle = '#ffffff';
    joogCtx.lineWidth = 2.2;
    joogCtx.beginPath();
    joogCtx.moveTo(0, -11);
    joogCtx.lineTo(7, 8);
    joogCtx.lineTo(0, 4);
    joogCtx.lineTo(-7, 8);
    joogCtx.closePath();
    joogCtx.fill();
    joogCtx.stroke();
    joogCtx.restore();
  }

  // HUD DOM References
  const elScaleSpeed = document.getElementById('hud-scale-speed');
  const elSpeedoUnit = document.getElementById('hud-speedo-unit');
  const elHpVal = document.getElementById('hud-hp-val');
  const elHpFill = document.getElementById('hud-hp-fill');
  const elGasBadge = document.getElementById('hud-gas-badge');
  const elToastBanner = document.getElementById('hud-toast-banner');
  const elLevelBadge = document.getElementById('hud-level-badge');
  const elDayLabel = document.getElementById('hud-day-label');
  const elCustomersServed = document.getElementById('hud-customers-served');
  const elCustomersTotal = document.getElementById('hud-customers-total');
  const elScoreReadout = document.getElementById('hud-score-readout');
  const elBagsCount = document.getElementById('hud-bags-count');
  const elBagsMax = document.getElementById('hud-bags-max');
  const elBankCount = document.getElementById('hud-bank-count');
  const btnUseNos = document.getElementById('btn-use-nos');
  const elNosVal = document.getElementById('hud-nos-val');
  const btnDropDonut = document.getElementById('btn-drop-donut');
  const elDonutVal = document.getElementById('hud-donut-val');
  const tirePips = [
    document.getElementById('tire-pip-0'),
    document.getElementById('tire-pip-1'),
    document.getElementById('tire-pip-2'),
    document.getElementById('tire-pip-3'),
  ];

  let toastTimer = null;
  function showHudToast(text, tone = 'cyan') {
    if (!elToastBanner) return;
    if (toastTimer) clearTimeout(toastTimer);
    elToastBanner.textContent = text;
    elToastBanner.className = `hud-toast-banner tone-${tone}`;
    toastTimer = setTimeout(() => {
      elToastBanner.classList.add('hidden');
      toastTimer = null;
    }, 2600);
  }
  paperboy.onToast(showHudToast);

  // Welcome, Upgrade Garage, Finish & Top 20 Leaderboard Overlays
  const elWelcomeOverlay = document.getElementById('welcome-dialog-overlay');
  const inputDriverName = document.getElementById('input-driver-name');
  const btnWelcomeStart = document.getElementById('btn-welcome-start');
  const btnOpenLeaderboard = document.getElementById('btn-open-leaderboard');
  const btnHudLeaderboard = document.getElementById('btn-hud-leaderboard');
  const btnFinishLeaderboard = document.getElementById('btn-finish-leaderboard');

  const elFinishOverlay = document.getElementById('hud-finish-overlay');
  const elFinishEyebrow = document.getElementById('hud-finish-eyebrow');
  const elFinishTitle = document.getElementById('hud-finish-title');
  const elFinishTime = document.getElementById('hud-finish-time');
  const elFinishRankBadge = document.getElementById('hud-finish-rank-badge');
  const elFinishSub = document.getElementById('hud-finish-sub');
  const elUpgradeShopSection = document.getElementById('upgrade-shop-section');
  const elUpgradeBankVal = document.getElementById('upgrade-bank-val');
  const btnRepairTruck = document.getElementById('btn-repair-truck');
  const elUpgradeColorList = document.getElementById('upgrade-color-list');
  const elUpgradeCardsGrid = document.getElementById('upgrade-cards-grid');
  const btnFinishNextDay = document.getElementById('btn-finish-next-day');
  const btnFinishPrimaryText = document.getElementById('btn-finish-primary-text');
  const btnFinishRestart = document.getElementById('btn-finish-restart');

  const elLeaderboardOverlay = document.getElementById('leaderboard-overlay');
  const elLeaderboardSource = document.getElementById('leaderboard-source-badge');
  const elLeaderboardRows = document.getElementById('leaderboard-rows');
  const btnCloseLeaderboard = document.getElementById('btn-close-leaderboard');

  const elBrandLogo = document.getElementById('hud-brand-logo');
  const elMobileTouchControls = document.getElementById('mobile-touch-controls');

  if (inputDriverName) {
    inputDriverName.value = getSavedDriverName();
    inputDriverName.addEventListener('input', () => {
      setSavedDriverName(inputDriverName.value);
    });
  }

  function isAnyModalOpen() {
    return (
      (elWelcomeOverlay && !elWelcomeOverlay.classList.contains('hidden')) ||
      (elFinishOverlay && !elFinishOverlay.classList.contains('hidden')) ||
      (elLeaderboardOverlay && !elLeaderboardOverlay.classList.contains('hidden'))
    );
  }

  function syncMobileTouchVisibility() {
    if (!elMobileTouchControls) return;
    elMobileTouchControls.classList.toggle('hidden', Boolean(isAnyModalOpen()));
  }

  function showWelcomeDialog() {
    if (elWelcomeOverlay) elWelcomeOverlay.classList.remove('hidden');
    syncMobileTouchVisibility();
  }
  function hideWelcomeDialog() {
    if (elWelcomeOverlay) elWelcomeOverlay.classList.add('hidden');
    syncMobileTouchVisibility();
  }

  function renderUpgradeShop() {
    const gs = paperboy.gameState;
    const st = physics.state;
    const upg = gs.upgrades;

    if (elUpgradeBankVal) elUpgradeBankVal.textContent = String(gs.bankPoints);
    if (btnRepairTruck) {
      const fullHp = st.health >= st.maxHealth;
      btnRepairTruck.disabled = fullHp || gs.bankPoints < 200;
      btnRepairTruck.textContent = fullHp
        ? `FULL HP (${st.health}/${st.maxHealth})`
        : `+5 HP PATCH (200 PTS · ${st.health}/${st.maxHealth})`;
    }

    if (elUpgradeColorList) {
      elUpgradeColorList.innerHTML = '';
      for (const col of TRUCK_COLORS) {
        const unlocked = upg.unlockedColors.includes(col.id);
        const active = upg.truckColorId === col.id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `color-swatch-btn${active ? ' is-active' : ''}`;
        btn.disabled = !unlocked && gs.bankPoints < col.cost;

        const dot = document.createElement('span');
        dot.className = 'color-swatch-dot';
        dot.style.backgroundColor = col.hex;
        btn.appendChild(dot);

        const label = document.createElement('span');
        label.textContent = active
          ? `${col.name} ✓`
          : unlocked
          ? col.name
          : `${col.name} (${col.cost})`;
        btn.appendChild(label);

        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const res = paperboy.purchaseColor(col.id);
          if (!res.ok) showHudToast(res.reason.toUpperCase(), 'amber');
          else showHudToast(`PAINTED ${col.name}!`, 'cyan');
          renderUpgradeShop();
        });
        elUpgradeColorList.appendChild(btn);
      }
    }

    if (elUpgradeCardsGrid) {
      elUpgradeCardsGrid.innerHTML = '';
      for (const item of UPGRADE_CATALOG) {
        const tier = upg[item.id] || 0;
        const levelLocked = gs.level < item.minLevel;
        const maxed = tier >= item.maxTier;
        const nextCost = maxed ? 0 : item.costs[tier];
        const canAfford = !levelLocked && !maxed && gs.bankPoints >= nextCost;

        const card = document.createElement('div');
        card.className = `upgrade-card${item.minLevel >= 4 ? ' is-high-level' : ''}${levelLocked ? ' is-locked' : ''}`;

        const top = document.createElement('div');
        top.className = 'upgrade-card-top';
        const nameEl = document.createElement('div');
        nameEl.className = 'upgrade-card-name';
        nameEl.textContent = item.name;
        const badgeEl = document.createElement('span');
        badgeEl.className = 'upgrade-card-badge';
        badgeEl.textContent = item.badge;
        top.append(nameEl, badgeEl);

        const descEl = document.createElement('div');
        descEl.className = 'upgrade-card-desc';
        descEl.textContent = item.desc;

        const bottom = document.createElement('div');
        bottom.className = 'upgrade-card-bottom';
        const tierEl = document.createElement('span');
        tierEl.className = 'upgrade-card-tier';
        tierEl.textContent = levelLocked
          ? `UNLOCKS LVL ${item.minLevel}`
          : maxed
          ? 'MAXED OUT'
          : `TIER ${tier}/${item.maxTier}`;

        const buyBtn = document.createElement('button');
        buyBtn.type = 'button';
        buyBtn.className = 'upgrade-buy-btn';
        buyBtn.disabled = !canAfford;
        buyBtn.textContent = levelLocked
          ? `LVL ${item.minLevel}+`
          : maxed
          ? 'OWNED'
          : `BUY ${nextCost} PTS`;

        buyBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const res = paperboy.purchaseUpgrade(item.id);
          if (!res.ok) showHudToast(res.reason.toUpperCase(), 'amber');
          else showHudToast(`UPGRADED ${item.name}!`, 'green');
          renderUpgradeShop();
        });

        bottom.append(tierEl, buyBtn);
        card.append(top, descEl, bottom);
        elUpgradeCardsGrid.appendChild(card);
      }
    }
  }

  if (btnRepairTruck) {
    btnRepairTruck.addEventListener('click', (e) => {
      e.stopPropagation();
      const res = paperboy.repairTruckPatch();
      if (!res.ok) showHudToast(res.reason.toUpperCase(), 'amber');
      else showHudToast(`REPAIRED +${res.healed} HP!`, 'green');
      renderUpgradeShop();
    });
  }

  async function openLeaderboardModal() {
    if (!elLeaderboardOverlay) return;
    elLeaderboardOverlay.classList.remove('hidden');
    syncMobileTouchVisibility();
    if (elLeaderboardSource) elLeaderboardSource.textContent = 'SYNCING TOP 20 ONLINE STANDINGS...';
    if (elLeaderboardRows) elLeaderboardRows.innerHTML = '<div class="lb-empty">FETCHING ENCRYPTED SYNDICATE LEDGER...</div>';

    const result = await fetchTop20Leaderboard();
    if (elLeaderboardSource) {
      elLeaderboardSource.textContent =
        result.source === 'online'
          ? 'LIVE ONLINE TOP 20 LEADERBOARD'
          : 'OFFLINE MIRROR TOP 20 LEADERBOARD';
    }
    if (!elLeaderboardRows) return;
    elLeaderboardRows.innerHTML = '';

    if (!result.entries.length) {
      elLeaderboardRows.innerHTML = '<div class="lb-empty">NO RUNS RECORDED YET. BE THE FIRST RED TRUCK DEALER!</div>';
      return;
    }

    result.entries.slice(0, 20).forEach((entry, idx) => {
      const row = document.createElement('div');
      row.className = `leaderboard-row${idx < 3 ? ' is-top3' : ''}`;

      const rRank = document.createElement('span');
      rRank.className = 'lb-rank';
      rRank.textContent = `#${idx + 1}`;

      const rSwatch = document.createElement('span');
      rSwatch.className = 'lb-swatch';
      rSwatch.style.backgroundColor = entry.truckColor || '#d0121e';

      const rName = document.createElement('span');
      rName.className = 'lb-name';
      rName.textContent = entry.driverName || 'AGENT-X';

      const rLvl = document.createElement('span');
      rLvl.className = 'lb-lvl';
      rLvl.textContent = `LVL ${entry.level || 1}`;

      const rScore = document.createElement('span');
      rScore.className = 'lb-score';
      rScore.textContent = String(entry.score || 0).padStart(5, '0');

      row.append(rRank, rSwatch, rName, rLvl, rScore);
      elLeaderboardRows.appendChild(row);
    });
  }

  function closeLeaderboardModal() {
    if (elLeaderboardOverlay) elLeaderboardOverlay.classList.add('hidden');
    syncMobileTouchVisibility();
  }

  async function showSummaryOverlay(summary, isGameOver) {
    if (!elFinishOverlay) return;
    if (elFinishEyebrow) {
      elFinishEyebrow.textContent = isGameOver
        ? `LEVEL ${summary.level} · ${summary.dayName} · TRUCK BROKEN DOWN (0 HP)`
        : `LEVEL ${summary.level} · ${summary.dayName} · BONUS COURSE COMPLETE`;
    }
    if (elFinishTitle) {
      elFinishTitle.textContent = isGameOver ? 'TRUCK WRECKED' : 'LEVEL COMPLETE';
    }
    if (elFinishTime) {
      elFinishTime.textContent = String(summary.score).padStart(5, '0');
    }
    if (elFinishSub) {
      elFinishSub.textContent =
        `SERVED ${summary.servedCount}/${summary.totalCustomers} · BLACKLISTED ${summary.furiousEscapeCount} · VANDALISM ${summary.vandalismCount} · BEST ${summary.highScore}`;
    }
    if (btnFinishPrimaryText) {
      btnFinishPrimaryText.textContent = isGameOver ? 'RETRY CAMPAIGN' : 'NEXT LEVEL';
    }
    if (elUpgradeShopSection) {
      elUpgradeShopSection.classList.toggle('hidden', isGameOver);
      if (!isGameOver) renderUpgradeShop();
    }
    if (elFinishRankBadge) elFinishRankBadge.classList.add('hidden');

    elFinishOverlay.classList.remove('hidden');
    syncMobileTouchVisibility();

    // Auto-submit score to Top 20 Online Leaderboard
    const driverName = inputDriverName ? setSavedDriverName(inputDriverName.value) : getSavedDriverName();
    const res = await submitLeaderboardScore({
      driverName,
      score: summary.score,
      level: summary.level,
      dayName: summary.dayName,
      truckColor: summary.truckColorHex,
      servedTotal: summary.servedTotal,
    });
    if (elFinishRankBadge && res.rank) {
      elFinishRankBadge.textContent = `ONLINE TOP 20 RANK #${res.rank}`;
      elFinishRankBadge.classList.remove('hidden');
    }
  }

  function hideSummaryOverlay() {
    if (elFinishOverlay) elFinishOverlay.classList.add('hidden');
    syncMobileTouchVisibility();
  }

  paperboy.onDayEnd((summary) => showSummaryOverlay(summary, false));
  paperboy.onGameOver((summary) => showSummaryOverlay(summary, true));

  // Audio Mute Toggle UI
  const btnMuteSound = document.getElementById('btn-mute-sound');
  const iconSoundOn = document.getElementById('icon-sound-on');
  const iconSoundOff = document.getElementById('icon-sound-off');

  function updateAudioButtonUI(isOn) {
    if (!btnMuteSound) return;
    btnMuteSound.classList.toggle('is-muted', !isOn);
    if (iconSoundOn) iconSoundOn.classList.toggle('hidden', !isOn);
    if (iconSoundOff) iconSoundOff.classList.toggle('hidden', isOn);
  }

  if (btnMuteSound) {
    btnMuteSound.addEventListener('click', (e) => {
      e.stopPropagation();
      updateAudioButtonUI(audioSynth.toggle());
    });
  }

  function startShift() {
    if (inputDriverName) setSavedDriverName(inputDriverName.value);
    if (audioSynth.setEnabled && !audioSynth.isEnabled?.()) {
      updateAudioButtonUI(audioSynth.setEnabled(true));
    }
    hideWelcomeDialog();
    hideSummaryOverlay();
  }

  if (btnWelcomeStart) {
    btnWelcomeStart.addEventListener('click', (e) => {
      e.stopPropagation();
      startShift();
    });
  }
  if (elBrandLogo) {
    elBrandLogo.addEventListener('click', (e) => {
      e.stopPropagation();
      showWelcomeDialog();
    });
  }
  if (btnOpenLeaderboard) {
    btnOpenLeaderboard.addEventListener('click', (e) => {
      e.stopPropagation();
      openLeaderboardModal();
    });
  }
  if (btnHudLeaderboard) {
    btnHudLeaderboard.addEventListener('click', (e) => {
      e.stopPropagation();
      openLeaderboardModal();
    });
  }
  if (btnFinishLeaderboard) {
    btnFinishLeaderboard.addEventListener('click', (e) => {
      e.stopPropagation();
      openLeaderboardModal();
    });
  }
  if (btnCloseLeaderboard) {
    btnCloseLeaderboard.addEventListener('click', (e) => {
      e.stopPropagation();
      closeLeaderboardModal();
    });
  }
  if (btnUseNos) {
    btnUseNos.addEventListener('click', (e) => {
      e.stopPropagation();
      paperboy.activateNos();
    });
  }
  if (btnDropDonut) {
    btnDropDonut.addEventListener('click', (e) => {
      e.stopPropagation();
      paperboy.dropDonutDecoy();
    });
  }
  if (btnFinishNextDay) {
    btnFinishNextDay.addEventListener('click', (e) => {
      e.stopPropagation();
      hideSummaryOverlay();
      if (paperboy.gameState.gameOver) {
        paperboy.startNewGame();
      } else {
        paperboy.startNextDay();
      }
    });
  }
  if (btnFinishRestart) {
    btnFinishRestart.addEventListener('click', (e) => {
      e.stopPropagation();
      hideSummaryOverlay();
      paperboy.startNewGame();
    });
  }

  // -------------------------------------------------------------------------
  // 6. INPUTS: Q/E + CLICK/TAP RAYCAST AIM THROW, NOS (SHIFT/F), DONUT (X/C)
  // -------------------------------------------------------------------------
  const aimRaycaster = new THREE.Raycaster();
  const aimNdc = new THREE.Vector2();
  const aimGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.005);
  const aimHitFallback = new THREE.Vector3();

  const aimReticleGroup = new THREE.Group();
  aimReticleGroup.visible = false;
  const aimOuterMat = new THREE.MeshBasicMaterial({
    color: 0x00e5ff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const aimOuterRing = new THREE.Mesh(new THREE.RingGeometry(0.011, 0.016, 28), aimOuterMat);
  aimOuterRing.rotation.x = -Math.PI / 2;
  aimReticleGroup.add(aimOuterRing);
  const aimCenterDot = new THREE.Mesh(
    new THREE.CircleGeometry(0.0045, 16),
    new THREE.MeshBasicMaterial({
      color: 0xf6e37c,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    })
  );
  aimCenterDot.rotation.x = -Math.PI / 2;
  aimCenterDot.position.y = 0.0005;
  aimReticleGroup.add(aimCenterDot);
  scene.add(aimReticleGroup);

  let aimReticleTimer = 0;
  let pendingTouchAim = null;
  let lastTouchAimTapAt = 0;
  let lastTouchPointerAt = 0;

  function showAimReticle(point, duration = 0.75) {
    aimReticleGroup.position.set(point.x, Math.max(0.003, point.y + 0.003), point.z);
    aimReticleGroup.visible = true;
    aimReticleTimer = duration;
  }

  function raycastWorldAimPoint(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect();
    aimNdc.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    aimNdc.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    aimRaycaster.setFromCamera(aimNdc, camera);

    const targets = [neighborhood.root];
    for (const c of paperboy.customerNpcs) targets.push(c.visual.npc);
    for (const f of paperboy.footCops) targets.push(f.mesh);
    for (const b of paperboy.bikeCops) targets.push(b.mesh);
    for (const t of paperboy.trafficCars) targets.push(t.mesh);

    const hits = aimRaycaster.intersectObjects(targets, true);
    if (hits.length > 0) {
      return hits[0].point.clone();
    }
    if (aimRaycaster.ray.intersectPlane(aimGroundPlane, aimHitFallback)) {
      return aimHitFallback.clone();
    }
    return null;
  }

  function consumeTouchAimPoint() {
    if (pendingTouchAim && performance.now() < pendingTouchAim.expiresAt) {
      const pt = pendingTouchAim.point.clone();
      pendingTouchAim = null;
      return pt;
    }
    pendingTouchAim = null;
    return null;
  }

  renderer.domElement.addEventListener('contextmenu', (e) => {
    e.preventDefault();
  });

  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (isAnyModalOpen() || activeCameraMode === 3) return;
    const now = performance.now();

    if (e.pointerType === 'touch') {
      lastTouchPointerAt = now;
      const aimPoint = raycastWorldAimPoint(e.clientX, e.clientY);
      if (!aimPoint) return;

      const isQuickDoubleTap =
        pendingTouchAim &&
        now - lastTouchAimTapAt < 450 &&
        pendingTouchAim.point.distanceTo(aimPoint) < 0.14;

      lastTouchAimTapAt = now;
      if (isQuickDoubleTap) {
        pendingTouchAim = null;
        showAimReticle(aimPoint, 0.7);
        paperboy.throwPuddingBag('left', { aimPoint });
      } else {
        pendingTouchAim = { point: aimPoint.clone(), expiresAt: now + 2600 };
        showAimReticle(aimPoint, 2.6);
      }
      return;
    }

    // Ignore synthetic mouse events fired right after touch
    if (now - lastTouchPointerAt < 650) return;
    if (e.button !== 0 && e.button !== 2) return;

    const aimPoint = raycastWorldAimPoint(e.clientX, e.clientY);
    if (aimPoint) showAimReticle(aimPoint, 0.7);
    const side = e.button === 0 ? 'left' : 'right';
    paperboy.throwPuddingBag(side, aimPoint ? { aimPoint } : {});
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName) && !e.target.readOnly) {
      if (e.code === 'Enter') {
        startShift();
      }
      return;
    }
    if (e.code === 'Escape') {
      if (elLeaderboardOverlay && !elLeaderboardOverlay.classList.contains('hidden')) {
        closeLeaderboardModal();
      }
      return;
    }
    if (e.code === 'KeyQ' && !e.repeat) {
      const aimPoint = consumeTouchAimPoint();
      paperboy.throwPuddingBag('left', aimPoint ? { aimPoint } : {});
    } else if (e.code === 'KeyE' && !e.repeat) {
      const aimPoint = consumeTouchAimPoint();
      paperboy.throwPuddingBag('right', aimPoint ? { aimPoint } : {});
    } else if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyF') && !e.repeat) {
      paperboy.activateNos();
    } else if ((e.code === 'KeyX' || e.code === 'KeyC') && !e.repeat) {
      paperboy.dropDonutDecoy();
    } else if (e.code === 'KeyM' && !e.repeat) {
      updateAudioButtonUI(audioSynth.toggle());
    } else if (e.code === 'KeyG' && !e.repeat) {
      setGpsEnabled(!gpsEnabled);
      showHudToast(gpsEnabled ? 'GPS ARROW ENABLED' : 'GPS ARROW DISABLED', gpsEnabled ? 'green' : 'amber');
    } else if (e.code === 'Enter' && !e.repeat) {
      if (elLeaderboardOverlay && !elLeaderboardOverlay.classList.contains('hidden')) {
        closeLeaderboardModal();
      } else if (elWelcomeOverlay && !elWelcomeOverlay.classList.contains('hidden')) {
        startShift();
      } else if (elFinishOverlay && !elFinishOverlay.classList.contains('hidden')) {
        hideSummaryOverlay();
        if (paperboy.gameState.gameOver) paperboy.startNewGame();
        else paperboy.startNextDay();
      }
    } else if (e.code === 'KeyR' && !e.repeat) {
      hideWelcomeDialog();
      hideSummaryOverlay();
      closeLeaderboardModal();
      paperboy.startNewGame();
    } else if (/^[1234]$/.test(e.key) && !e.repeat) {
      setCameraMode(Number(e.key));
    } else if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      if (elWelcomeOverlay && !elWelcomeOverlay.classList.contains('hidden')) {
        startShift();
      }
    }
  });

  // Mobile Touch Controls (Steer, Gas/Reverse, Bag L / Bag R)
  if (elMobileTouchControls) {
    const mobileBtns = Array.from(elMobileTouchControls.querySelectorAll('.mobile-ctrl-btn'));
    for (const btn of mobileBtns) {
      const dir = btn.dataset.control;
      const throwSide = btn.dataset.throw;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.classList.add('is-pressed');
        if (throwSide) {
          const aimPoint = consumeTouchAimPoint();
          paperboy.throwPuddingBag(throwSide, aimPoint ? { aimPoint } : {});
        } else if (dir) {
          physics.setTouchKey(dir, true);
        }
      });
      const release = (e) => {
        e.preventDefault();
        btn.classList.remove('is-pressed');
        if (dir) physics.setTouchKey(dir, false);
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    }
  }
  syncMobileTouchVisibility();

  // -------------------------------------------------------------------------
  // 7. HUD UPDATE & MAIN 60FPS ANIMATION LOOP
  // -------------------------------------------------------------------------
  function updateHUD(st, elapsedTime, dt) {
    const absSpeed = Math.abs(st.speed);
    const scaleKmh = Math.round(absSpeed * 340);
    if (elScaleSpeed) elScaleSpeed.textContent = String(scaleKmh);
    if (elSpeedoUnit) {
      elSpeedoUnit.textContent = st.isReversing ? 'REV KM/H' : 'KM/H';
      elSpeedoUnit.classList.toggle('is-reversing', Boolean(st.isReversing));
    }

    const activeSegs = scaleKmh <= 0 ? 0 : Math.min(18, Math.max(1, Math.round((scaleKmh / 110) * 18)));
    for (let i = 0; i < speedoSegEls.length; i++) {
      const segEl = speedoSegEls[i];
      if (!segEl) continue;
      if (i < activeSegs) {
        segEl.style.fill = SPEEDO_SEG_COLORS[i];
        if (i >= 10) segEl.setAttribute('filter', 'url(#speedoCyanGlow)');
        else segEl.removeAttribute('filter');
      } else {
        segEl.style.fill = 'rgba(255, 255, 255, 0.12)';
        segEl.removeAttribute('filter');
      }
    }

    if (elHpVal) elHpVal.textContent = `${st.health}/${st.maxHealth}`;
    if (elHpFill) {
      const pct = Math.max(0, Math.min(100, (st.health / st.maxHealth) * 100));
      elHpFill.style.width = `${pct}%`;
      elHpFill.classList.toggle('is-warn', st.health <= 11 && st.health > 6);
      elHpFill.classList.toggle('is-crit', st.health <= 6);
    }
    const gs = paperboy.gameState;
    const hasSolidTires = Boolean(gs.upgrades.solidTiresUnlocked);
    for (let i = 0; i < 4; i++) {
      if (tirePips[i]) {
        tirePips[i].classList.toggle('is-popped', !hasSolidTires && i < st.poppedTires);
        tirePips[i].classList.toggle('is-solid', hasSolidTires);
      }
    }
    if (elGasBadge) {
      if (st.gasBoostTimer > 0) {
        elGasBadge.textContent = `GAS BOOST +25% · ${Math.ceil(st.gasBoostTimer)}s`;
        elGasBadge.classList.remove('hidden');
      } else {
        elGasBadge.classList.add('hidden');
      }
    }
    if (elLevelBadge) elLevelBadge.textContent = `LVL ${gs.level}`;
    if (elDayLabel) elDayLabel.textContent = gs.dayName;
    if (elCustomersServed) elCustomersServed.textContent = String(gs.servedCount);
    if (elCustomersTotal) elCustomersTotal.textContent = String(gs.totalCustomers);
    if (elScoreReadout) elScoreReadout.textContent = String(gs.score).padStart(5, '0');
    if (elBagsCount) elBagsCount.textContent = String(gs.bags);
    if (elBagsMax) elBagsMax.textContent = String(gs.maxBags);
    if (elBankCount) elBankCount.textContent = String(gs.bankPoints);

    if (btnUseNos && elNosVal) {
      const unlocked = Boolean(gs.upgrades.nosUnlocked);
      btnUseNos.classList.toggle('is-locked', !unlocked);
      btnUseNos.classList.toggle('is-active', st.nosBoostTimer > 0);
      elNosVal.textContent = !unlocked
        ? 'LVL 2'
        : st.nosBoostTimer > 0
        ? `${Math.ceil(st.nosBoostTimer)}s`
        : `${gs.nosCharges}/5`;
    }
    if (btnDropDonut && elDonutVal) {
      const unlocked = Boolean(gs.upgrades.donutUnlocked);
      btnDropDonut.classList.toggle('is-locked', !unlocked);
      elDonutVal.textContent = !unlocked ? 'LVL 3' : `${gs.donutCharges}/5`;
    }

    drawJoogMap(st, elapsedTime, dt);
  }

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    const newDrawSize = renderer.getDrawingBufferSize(new THREE.Vector2());
    fxaaPass.material.uniforms['resolution'].value.set(1.0 / newDrawSize.x, 1.0 / newDrawSize.y);
  });

  const clock = new THREE.Clock();
  const _dofDir = new THREE.Vector3();
  const _dofVec = new THREE.Vector3();

  function animate() {
    const dt = Math.min(0.05, clock.getDelta());
    const elapsedTime = clock.getElapsedTime();

    const st = physics.stepPhysics(dt);
    paperboy.update(dt, elapsedTime);
    neighborhood.updateNeighborhood(elapsedTime, st.position, dt);

    if (aimReticleTimer > 0) {
      aimReticleTimer = Math.max(0, aimReticleTimer - dt);
      const pulse = 1.0 + Math.sin(elapsedTime * 14.0) * 0.16;
      aimReticleGroup.scale.setScalar(pulse);
      aimOuterMat.opacity = Math.min(0.95, aimReticleTimer * 2.0);
      if (aimReticleTimer <= 0) aimReticleGroup.visible = false;
    }

    // Sync Red Ford F-150 visuals, cargo bags in truck bed & progressive popped tires
    microKart.kartRoot.position.copy(st.position);
    microKart.kartRoot.quaternion.copy(st.quaternion);
    if (microKart.setBedBagRatio) {
      microKart.setBedBagRatio(paperboy.gameState.bags / paperboy.gameState.maxBags);
    }
    if (microKart.setPoppedTires) {
      microKart.setPoppedTires(st.poppedTires);
    }
    microKart.updateKartVisuals(dt, st);
    updateGpsArrow(dt, st, elapsedTime);

    updateCamera(dt);

    // Focus BokehPass accurately on the F-150
    camera.getWorldDirection(_dofDir);
    const truckDepth = _dofVec.subVectors(st.position, camera.position).dot(_dofDir);
    if (bokehPass.uniforms) {
      bokehPass.uniforms['focus'].value = THREE.MathUtils.clamp(truckDepth, 0.03, 3.0);
      bokehPass.uniforms['aperture'].value = activeCameraMode === 3 ? 0.0006 : 0.0016;
      bokehPass.uniforms['maxblur'].value = activeCameraMode === 3 ? 0.0008 : 0.0018;
    }

    audioSynth.update(st);
    updateHUD(st, elapsedTime, dt);

    composer.render();
    requestAnimationFrame(animate);
  }

  animate();
}

initApp().catch((err) => {
  console.error('Failed to initialize Red Truck Dealer:', err);
});

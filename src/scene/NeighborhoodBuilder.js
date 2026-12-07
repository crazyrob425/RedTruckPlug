import * as THREE from 'three';
import CustomShaderMaterial from 'three-custom-shader-material/vanilla';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { Evaluator, Brush, SUBTRACTION } from 'three-bvh-csg';
import { InstancedMesh2 } from '@three.ez/instanced-mesh';
import { getTrackAsphaltV4Textures } from './CoasterTrackBuilder.js';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

/**
 * Builds the full 3x3 suburban night-amber neighborhood grid + northern
 * end-of-day Bonus Obstacle Course, complete with 18 interactive houses
 * (open/closed windows, front/side doors, garages, porches, parked driveway cars),
 * streetlamps, hydrants, trash cans, launch ramps, boost pads, and pickups.
 */
export function buildSuburbanNeighborhood() {
  const root = new THREE.Group();
  root.name = 'SuburbanNeighborhoodRoot';

  const nightGlowGroup = new THREE.Group();
  nightGlowGroup.name = 'NeighborhoodNightGlow';

  // Grid geometry constants (calibrated for 2.0x F-150 = ~0.041m long x 0.018m wide)
  const STREET_LINES = [-0.78, -0.26, 0.26, 0.78];
  const STREET_WIDTH = 0.104;
  const HALF_STREET = STREET_WIDTH * 0.5;
  const GRID_MIN = -0.96;
  const GRID_MAX = 0.96;
  const SIDEWALK_H = 0.0020;

  // -------------------------------------------------------------------------
  // 1. SHARED READABILITY RIM SHADER + NIGHT-AMBER PBR MATERIALS
  // -------------------------------------------------------------------------
  function attachNightRim(mat, key, minFloor = 0.16, topFill = 0.24, rim = 0.20) {
    mat.customProgramCacheKey = () => key;
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 nViewDir = normalize( vViewPosition );
        float nDotV = clamp( abs( dot( normal, nViewDir ) ), 0.0, 1.0 );
        float nGrazing = pow( 1.0 - nDotV, 2.2 );
        float nTop = clamp( normal.y * 0.7 + 0.3, 0.0, 1.0 );
        vec3 nFloor = diffuseColor.rgb * (${minFloor.toFixed(3)} + ${topFill.toFixed(3)} * nTop);
        vec3 nRim = mix(diffuseColor.rgb, vec3(1.0, 0.86, 0.65), 0.45) * (nGrazing * ${rim.toFixed(3)});
        gl_FragColor.rgb = max(gl_FragColor.rgb, nFloor) + nRim * nTop;
        #include <dithering_fragment>
        `
      );
    };
  }

  const asphaltTex = getTrackAsphaltV4Textures();
  const roadAlbedo = asphaltTex.trackAsphaltAlbedoTex.clone();
  roadAlbedo.needsUpdate = true;
  roadAlbedo.repeat.set(18, 18);
  const roadNorm = asphaltTex.trackAsphaltNormalTex.clone();
  roadNorm.needsUpdate = true;
  roadNorm.repeat.set(18, 18);
  const roadRough = asphaltTex.trackAsphaltRoughnessTex.clone();
  roadRough.needsUpdate = true;
  roadRough.repeat.set(18, 18);

  const asphaltMat = new CustomShaderMaterial({
    baseMaterial: THREE.MeshStandardMaterial,
    map: roadAlbedo,
    normalMap: roadNorm,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: roadRough,
    roughness: 0.78,
    metalness: 0.14,
    envMapIntensity: 0.96,
    vertexShader: /* glsl */ `
      varying vec3 vAsphaltWorldPos;
      void main() {
        vAsphaltWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vAsphaltWorldPos;
      void main() {
        float w1 = sin(vAsphaltWorldPos.x * 21.0 + vAsphaltWorldPos.z * 9.0);
        float w2 = cos(vAsphaltWorldPos.z * 17.0 - vAsphaltWorldPos.x * 13.0);
        float puddle = smoothstep(0.28, 0.88, (w1 * w2) * 0.5 + 0.5);
        csm_Roughness = mix(csm_Roughness, 0.20, puddle * 0.68);
        csm_Metalness = mix(csm_Metalness, 0.34, puddle * 0.45);
      }
    `,
  });

  // Procedural grass texture for suburban lawns
  const grassCanvas = document.createElement('canvas');
  grassCanvas.width = 256;
  grassCanvas.height = 256;
  const gCtx = grassCanvas.getContext('2d');
  gCtx.fillStyle = '#18281c';
  gCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const gx = Math.random() * 256;
    const gy = Math.random() * 256;
    const shade = 20 + Math.floor(Math.random() * 24);
    gCtx.fillStyle = `rgb(${Math.floor(shade * 0.65)}, ${shade + 12}, ${Math.floor(shade * 0.72)})`;
    gCtx.fillRect(gx, gy, 2, 2);
  }
  const grassTex = new THREE.CanvasTexture(grassCanvas);
  grassTex.wrapS = THREE.RepeatWrapping;
  grassTex.wrapT = THREE.RepeatWrapping;
  grassTex.repeat.set(12, 12);
  grassTex.colorSpace = THREE.SRGBColorSpace;

  const lawnMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    roughness: 0.94,
    metalness: 0.02,
    envMapIntensity: 0.25,
  });
  attachNightRim(lawnMat, 'nb_lawn_v1', 0.14, 0.18, 0.08);

  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0x5c636e,
    roughness: 0.86,
    metalness: 0.05,
    envMapIntensity: 0.35,
  });
  attachNightRim(sidewalkMat, 'nb_sidewalk_v1', 0.18, 0.22, 0.14);

  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x454b54,
    roughness: 0.82,
    metalness: 0.08,
  });

  const laneYellowMat = new THREE.MeshBasicMaterial({ color: 0xe6a828 });
  const laneWhiteMat = new THREE.MeshBasicMaterial({ color: 0xdbe2ee });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x1d222b,
    roughness: 0.68,
    metalness: 0.20,
  });
  attachNightRim(darkTrimMat, 'nb_darktrim_v1', 0.16, 0.20, 0.18);

  const woodPorchMat = new THREE.MeshStandardMaterial({
    color: 0x5c4230,
    roughness: 0.80,
    metalness: 0.05,
  });
  attachNightRim(woodPorchMat, 'nb_wood_v1', 0.18, 0.22, 0.14);

  const roofShingleMats = [
    new THREE.MeshStandardMaterial({ color: 0x242832, roughness: 0.88, metalness: 0.06 }),
    new THREE.MeshStandardMaterial({ color: 0x362a24, roughness: 0.88, metalness: 0.06 }),
    new THREE.MeshStandardMaterial({ color: 0x1e252a, roughness: 0.86, metalness: 0.08 }),
    new THREE.MeshStandardMaterial({ color: 0x3a2422, roughness: 0.88, metalness: 0.06 }),
  ];
  roofShingleMats.forEach((m, idx) => attachNightRim(m, `nb_roof_${idx}`, 0.16, 0.22, 0.14));

  const sidingPalettes = [
    0xb8ae9a, // Warm cream
    0x7c909e, // Colonial slate blue
    0x9c6e54, // Craftsman terracotta/cedar
    0x85947c, // Sage green
    0xc4b092, // Sand beige
    0x8c7a88, // Dusk mauve
  ].map((hex, idx) => {
    const m = new THREE.MeshStandardMaterial({
      color: hex,
      roughness: 0.78,
      metalness: 0.06,
      envMapIntensity: 0.45,
    });
    attachNightRim(m, `nb_siding_${idx}`, 0.22, 0.28, 0.18);
    return m;
  });

  const whiteTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd8dde6,
    roughness: 0.60,
    metalness: 0.08,
  });
  attachNightRim(whiteTrimMat, 'nb_whitetrim_v1', 0.20, 0.24, 0.16);

  // Window & Door Materials
  const closedWindowMat = new THREE.MeshStandardMaterial({
    color: 0x2b4564,
    emissive: new THREE.Color(0x16283e),
    emissiveIntensity: 0.65,
    roughness: 0.08,
    metalness: 0.82,
    envMapIntensity: 1.4,
  });

  const brokenWindowMat = new THREE.MeshStandardMaterial({
    color: 0x090b10,
    roughness: 0.95,
    metalness: 0.05,
  });

  const openRecessMat = new THREE.MeshStandardMaterial({
    color: 0x2e1f0c,
    emissive: new THREE.Color(0xffaa38),
    emissiveIntensity: 1.15,
    roughness: 0.65,
  });

  const warmGlowBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffe6b0,
    emissive: new THREE.Color(0xffad38),
    emissiveIntensity: 2.2,
    roughness: 0.2,
    toneMapped: false,
  });

  const cyanBeaconMat = new THREE.MeshStandardMaterial({
    color: 0x7af2ff,
    emissive: new THREE.Color(0x00e5ff),
    emissiveIntensity: 1.9,
    toneMapped: false,
  });

  const foliageMats = [
    new THREE.MeshStandardMaterial({ color: 0x1d3b24, roughness: 0.90 }),
    new THREE.MeshStandardMaterial({ color: 0x26482a, roughness: 0.88 }),
  ];
  foliageMats.forEach((m, idx) => attachNightRim(m, `nb_foliage_${idx}`, 0.16, 0.24, 0.12));

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.92 });

  // -------------------------------------------------------------------------
  // 2. GROUND ASPHALT PLANE, SUBURBAN BLOCKS, SIDEWALKS & STREET MARKINGS
  // -------------------------------------------------------------------------
  // Full dark asphalt base covering neighborhood + bonus course north extension
  const groundGeo = new THREE.PlaneGeometry(3.2, 4.0);
  groundGeo.rotateX(-Math.PI / 2);
  groundGeo.computeBoundsTree();
  const groundMesh = new THREE.Mesh(groundGeo, asphaltMat);
  groundMesh.position.set(0, 0, -0.55);
  groundMesh.receiveShadow = true;
  root.add(groundMesh);

  // Outer perimeter ground border dark skirt
  const skirtMat = new THREE.MeshStandardMaterial({
    color: 0x0c0f15,
    roughness: 0.95,
  });
  const outerSkirt = new THREE.Mesh(new THREE.PlaneGeometry(8.0, 8.0), skirtMat);
  outerSkirt.rotation.x = -Math.PI / 2;
  outerSkirt.position.y = -0.0012;
  root.add(outerSkirt);

  // Night-Amber Atmospheric Gradient Sky Dome + Starfield + Moon Disc
  const skyDomeGeo = new THREE.SphereGeometry(5.6, 28, 18);
  const skyDomeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0x060a14) },
      uMid: { value: new THREE.Color(0x11192c) },
      uHorizon: { value: new THREE.Color(0x281c18) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      varying vec3 vWorldDir;
      void main() {
        float h = clamp(vWorldDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
        col = mix(col, uZenith, smoothstep(0.22, 0.78, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  root.add(skyDome);

  const starCount = 260;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.18 + Math.random() * 0.82);
    const r = 4.9;
    starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    starPositions[i * 3 + 1] = Math.cos(phi) * r;
    starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starField = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0xffe8c2, size: 0.036, transparent: true, opacity: 0.72, depthWrite: false })
  );
  root.add(starField);

  const moonDisc = new THREE.Mesh(
    new THREE.CircleGeometry(0.18, 24),
    new THREE.MeshBasicMaterial({ color: 0xffe5b8, fog: false })
  );
  moonDisc.position.set(1.3, 2.2, -3.6);
  moonDisc.lookAt(0, 0, 0);
  root.add(moonDisc);

  // Double-yellow center lines & intersection crosswalks on all 4x4 grid streets
  function addStreetMarkings() {
    const markings = new THREE.Group();
    const roadSpan = GRID_MAX - GRID_MIN + 0.08;

    for (const sx of STREET_LINES) {
      for (const offset of [-0.0022, 0.0022]) {
        const line = new THREE.Mesh(
          new THREE.PlaneGeometry(0.0020, roadSpan),
          laneYellowMat
        );
        line.rotation.x = -Math.PI / 2;
        line.position.set(sx + offset, 0.00045, 0);
        markings.add(line);
      }
    }
    for (const sz of STREET_LINES) {
      for (const offset of [-0.0022, 0.0022]) {
        const line = new THREE.Mesh(
          new THREE.PlaneGeometry(roadSpan, 0.0020),
          laneYellowMat
        );
        line.rotation.x = -Math.PI / 2;
        line.position.set(0, 0.00045, sz + offset);
        markings.add(line);
      }
    }

    // Crosswalks around intersections
    for (const ix of STREET_LINES) {
      for (const iz of STREET_LINES) {
        for (let k = -2; k <= 2; k++) {
          const stripeNS = new THREE.Mesh(
            new THREE.PlaneGeometry(0.007, 0.016),
            laneWhiteMat
          );
          stripeNS.rotation.x = -Math.PI / 2;
          stripeNS.position.set(ix + k * 0.015, 0.0005, iz + HALF_STREET + 0.010);
          markings.add(stripeNS);

          const stripeEW = new THREE.Mesh(
            new THREE.PlaneGeometry(0.016, 0.007),
            laneWhiteMat
          );
          stripeEW.rotation.x = -Math.PI / 2;
          stripeEW.position.set(ix + HALF_STREET + 0.010, 0.0005, iz + k * 0.015);
          markings.add(stripeEW);
        }
      }
    }
    root.add(markings);
  }
  addStreetMarkings();

  // Compute the 3x3 city block intervals between STREET_LINES
  const blockIntervals = [
    [-0.78 + HALF_STREET, -0.26 - HALF_STREET],
    [-0.26 + HALF_STREET, 0.26 - HALF_STREET],
    [0.26 + HALF_STREET, 0.78 - HALF_STREET],
  ];

  // InstancedMesh2 (@three.ez/instanced-mesh) GPU-culled amber curb bollards at block corners
  const bollardCoords = [];
  for (const [bx0, bx1] of blockIntervals) {
    for (const [bz0, bz1] of blockIntervals) {
      bollardCoords.push(
        [bx0 + 0.008, bz0 + 0.008],
        [bx1 - 0.008, bz0 + 0.008],
        [bx0 + 0.008, bz1 - 0.008],
        [bx1 - 0.008, bz1 - 0.008]
      );
    }
  }
  const bollardGeo = new THREE.CylinderGeometry(0.0018, 0.0022, 0.011, 8);
  const bollardMat = new THREE.MeshStandardMaterial({
    color: 0xffb347,
    emissive: new THREE.Color(0xff8c1a),
    emissiveIntensity: 0.75,
    roughness: 0.35,
    metalness: 0.35,
  });
  const cornerBollards = new InstancedMesh2(bollardGeo, bollardMat, { capacity: bollardCoords.length });
  cornerBollards.addInstances(bollardCoords.length, (obj, idx) => {
    const [cx, cz] = bollardCoords[idx];
    obj.position.set(cx, SIDEWALK_H + 0.0055, cz);
    obj.updateMatrix();
  });
  cornerBollards.computeBVH();
  cornerBollards.name = 'CornerReflectorBollards';
  root.add(cornerBollards);

  // Outer perimeter blocks/fences around the outer edges of the grid
  const staticColliders = [];
  const lamps = [];

  function addColliderBox(cx, cy, cz, w, h, d, tag = 'building') {
    staticColliders.push({
      x: cx,
      y: cy,
      z: cz,
      hx: w * 0.5,
      hy: h * 0.5,
      hz: d * 0.5,
      tag,
    });
  }

  // Streetlamps at every intersection corner (16 intersections, 1–2 lamps each = 20 warm amber lamps)
  function createStreetLamp(x, z, faceDirX, faceDirZ) {
    const g = new THREE.Group();
    g.position.set(x, SIDEWALK_H, z);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0022, 0.0030, 0.115, 8),
      darkTrimMat
    );
    pole.position.y = 0.0575;
    pole.castShadow = true;
    g.add(pole);

    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.0024, 0.0024, 0.024),
      darkTrimMat
    );
    const yaw = Math.atan2(faceDirX, faceDirZ);
    arm.rotation.y = yaw;
    arm.position.set(faceDirX * 0.010, 0.112, faceDirZ * 0.010);
    g.add(arm);

    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.007, 0.003, 0.010),
      darkTrimMat
    );
    head.rotation.y = yaw;
    head.position.set(faceDirX * 0.020, 0.110, faceDirZ * 0.020);
    g.add(head);

    const bulb = new THREE.Mesh(
      new THREE.BoxGeometry(0.0055, 0.0020, 0.0075),
      warmGlowBulbMat
    );
    bulb.rotation.y = yaw;
    bulb.position.set(faceDirX * 0.020, 0.108, faceDirZ * 0.020);
    g.add(bulb);

    // Subtle warm ground glow pool sprite/disc on asphalt
    const poolGeo = new THREE.CircleGeometry(0.085, 20);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({
      color: 0xffaa44,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pool = new THREE.Mesh(poolGeo, poolMat);
    pool.position.set(faceDirX * 0.022, 0.0006 - SIDEWALK_H, faceDirZ * 0.022);
    g.add(pool);

    root.add(g);
    addColliderBox(x, 0.05, z, 0.008, 0.10, 0.008, 'lamp');
    lamps.push({ x, z, bulb });
  }

  for (let ix = 0; ix < STREET_LINES.length; ix++) {
    for (let iz = 0; iz < STREET_LINES.length; iz++) {
      const sx = STREET_LINES[ix];
      const sz = STREET_LINES[iz];
      const cornerOff = HALF_STREET + 0.008;
      const dirX = ix % 2 === 0 ? 1 : -1;
      const dirZ = iz % 2 === 0 ? 1 : -1;
      createStreetLamp(sx + dirX * cornerOff, sz + dirZ * cornerOff, -dirX * 0.707, -dirZ * 0.707);
    }
  }

  // -------------------------------------------------------------------------
  // 3. BUILD 9 SUBURBAN BLOCKS & 18 INTERACTIVE HOUSES
  // -------------------------------------------------------------------------
  const houseRecords = [];
  const hydrantsAndCans = [];
  const bbrSigns = [];
  const streetLightsNearTruck = [];

  // Shared 4 actual PointLights for dynamic warm amber streetlamp illumination near truck
  for (let i = 0; i < 4; i++) {
    const pl = new THREE.PointLight(0xffa842, 0.45, 0.42, 1.35);
    pl.position.set(0, 0.11, 0);
    nightGlowGroup.add(pl);
    streetLightsNearTruck.push(pl);
  }

  function createTree(x, z, scale = 1.0) {
    const tGroup = new THREE.Group();
    tGroup.position.set(x, SIDEWALK_H, z);
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004 * scale, 0.006 * scale, 0.032 * scale, 7),
      trunkMat
    );
    trunk.position.y = 0.016 * scale;
    trunk.castShadow = true;
    tGroup.add(trunk);

    const canopy1 = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.022 * scale, 1),
      foliageMats[0]
    );
    canopy1.position.y = 0.042 * scale;
    canopy1.castShadow = true;
    canopy1.receiveShadow = true;
    tGroup.add(canopy1);

    const canopy2 = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.016 * scale, 1),
      foliageMats[1]
    );
    canopy2.position.set(0.006 * scale, 0.056 * scale, -0.004 * scale);
    canopy2.castShadow = true;
    tGroup.add(canopy2);

    root.add(tGroup);
    addColliderBox(x, 0.03, z, 0.016 * scale, 0.06, 0.016 * scale, 'tree');
  }

  function createParkedDrivewayCar(x, z, yaw, colorHex) {
    const car = new THREE.Group();
    car.position.set(x, SIDEWALK_H, z);
    car.rotation.y = yaw;

    const bodyMat = new THREE.MeshStandardMaterial({
      color: colorHex,
      roughness: 0.25,
      metalness: 0.42,
    });
    attachNightRim(bodyMat, `nb_parkcar_${colorHex.toString(16)}`, 0.20, 0.26, 0.22);

    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.006, 0.036), bodyMat);
    lower.position.y = 0.0048;
    lower.castShadow = true;
    car.add(lower);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.0052, 0.018), bodyMat);
    cabin.position.set(0, 0.0098, -0.002);
    cabin.castShadow = true;
    car.add(cabin);

    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(0.0144, 0.0040, 0.016),
      closedWindowMat
    );
    glass.position.set(0, 0.0098, -0.002);
    car.add(glass);

    for (const wx of [-0.0085, 0.0085]) {
      for (const wz of [-0.011, 0.011]) {
        const w = new THREE.Mesh(
          new THREE.CylinderGeometry(0.0028, 0.0028, 0.002, 10),
          darkTrimMat
        );
        w.rotation.z = Math.PI / 2;
        w.position.set(wx, 0.0028, wz);
        car.add(w);
      }
    }

    root.add(car);
    const isEW = Math.abs(Math.sin(yaw)) > 0.7;
    addColliderBox(
      x,
      0.010,
      z,
      isEW ? 0.036 : 0.018,
      0.016,
      isEW ? 0.018 : 0.036,
      'parked_car'
    );
    return car;
  }

  function createKnockableProp(type, x, z) {
    const g = new THREE.Group();
    g.position.set(x, SIDEWALK_H, z);
    if (type === 'hydrant') {
      const redMat = new THREE.MeshStandardMaterial({ color: 0xd42228, roughness: 0.35, metalness: 0.3 });
      attachNightRim(redMat, 'nb_hydrant_v1', 0.24, 0.30, 0.24);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.0030, 0.0035, 0.011, 8), redMat);
      body.position.y = 0.0055;
      g.add(body);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.0032, 8, 6), redMat);
      cap.position.y = 0.011;
      g.add(cap);
    } else {
      const canMat = new THREE.MeshStandardMaterial({ color: 0x5c6672, roughness: 0.42, metalness: 0.55 });
      attachNightRim(canMat, 'nb_trashcan_v1', 0.20, 0.26, 0.20);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.0042, 0.0036, 0.012, 10), canMat);
      body.position.y = 0.006;
      g.add(body);
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.0018, 10), canMat);
      lid.position.y = 0.0124;
      g.add(lid);
    }
    root.add(g);
    hydrantsAndCans.push({
      type,
      mesh: g,
      x,
      z,
      baseX: x,
      baseZ: z,
      vx: 0,
      vy: 0,
      vz: 0,
      knocked: false,
      radius: 0.008,
    });
  }

  // BBR Logo CanvasTexture & A-Frame Sidewalk Sandwich Board Signs
  const bbrCanvas = document.createElement('canvas');
  bbrCanvas.width = 256;
  bbrCanvas.height = 256;
  const bCtx = bbrCanvas.getContext('2d');
  bCtx.fillStyle = '#121824';
  bCtx.fillRect(0, 0, 256, 256);
  bCtx.strokeStyle = '#ffaa22';
  bCtx.lineWidth = 14;
  bCtx.strokeRect(10, 10, 236, 236);
  bCtx.strokeStyle = '#00e5ff';
  bCtx.lineWidth = 4;
  bCtx.strokeRect(24, 24, 208, 208);
  bCtx.fillStyle = '#ffd27d';
  bCtx.font = '900 84px Orbitron, sans-serif';
  bCtx.textAlign = 'center';
  bCtx.textBaseline = 'middle';
  bCtx.fillText('BBR', 128, 118);
  bCtx.fillStyle = '#00e5ff';
  bCtx.font = '700 24px Inter, sans-serif';
  bCtx.fillText('SPECIALS', 128, 184);
  const bbrLogoTex = new THREE.CanvasTexture(bbrCanvas);
  bbrLogoTex.colorSpace = THREE.SRGBColorSpace;

  const bbrFaceMat = new THREE.MeshStandardMaterial({
    map: bbrLogoTex,
    emissive: new THREE.Color(0x281e0a),
    emissiveIntensity: 0.5,
    roughness: 0.42,
  });

  function createBbrAFrameSign(x, z, yaw = 0) {
    const signGroup = new THREE.Group();
    signGroup.position.set(x, SIDEWALK_H, z);
    signGroup.rotation.y = yaw;

    const pivot = new THREE.Group();
    signGroup.add(pivot);

    // Two angled A-frame sandwich boards leaning together at top
    const panelW = 0.014;
    const panelH = 0.018;
    const panelD = 0.0014;

    const frontBoard = new THREE.Mesh(
      new THREE.BoxGeometry(panelW, panelH, panelD),
      [darkTrimMat, darkTrimMat, darkTrimMat, darkTrimMat, bbrFaceMat, darkTrimMat]
    );
    frontBoard.position.set(0, 0.009, 0.0034);
    frontBoard.rotation.x = -0.22;
    frontBoard.castShadow = true;
    pivot.add(frontBoard);

    const backBoard = new THREE.Mesh(
      new THREE.BoxGeometry(panelW, panelH, panelD),
      [darkTrimMat, darkTrimMat, darkTrimMat, darkTrimMat, darkTrimMat, bbrFaceMat]
    );
    backBoard.position.set(0, 0.009, -0.0034);
    backBoard.rotation.x = 0.22;
    backBoard.castShadow = true;
    pivot.add(backBoard);

    const hingeBar = new THREE.Mesh(
      new THREE.BoxGeometry(panelW + 0.001, 0.0022, 0.0032),
      whiteTrimMat
    );
    hingeBar.position.set(0, 0.0175, 0);
    pivot.add(hingeBar);

    root.add(signGroup);
    bbrSigns.push({
      mesh: signGroup,
      pivot,
      x,
      z,
      baseYaw: yaw,
      hit: false,
      radius: 0.020,
      worldPos: new THREE.Vector3(x, SIDEWALK_H + 0.010, z),
    });
  }

  const HOUSE_NAMES = [
    'Oakridge Manor', 'Maple Porch', 'Elm St. Bungalow', 'Cedar Ranch',
    'Pinecrest House', 'Birchwood Den', 'Willow Cottage', 'Spruce Villa',
    'Amber Corner', 'Nightwatch Loft', 'Sycamore Place', 'Chestnut Yard',
    'Hickory House', 'Walnut Croft', 'Ashwood Residence', 'Juniper Pad',
    'Alder Split-Level', 'Redwood Homestead',
  ];

  /**
   * Builds a single interactive suburban house facing `yaw` (0 = +Z South, Math.PI = -Z North, etc.)
   */
  function buildHouseLot(id, name, lotCenterX, lotCenterZ, facingYaw, styleIdx, hasParkedCar, hasGreenPortal = false) {
    const houseGroup = new THREE.Group();
    houseGroup.position.set(lotCenterX, SIDEWALK_H, lotCenterZ);
    houseGroup.rotation.y = facingYaw;

    const sidingMat = sidingPalettes[id % sidingPalettes.length];
    const roofMat = roofShingleMats[id % roofShingleMats.length];

    // Local coordinates: +Z faces the street!
    const bodyW = 0.112 + (styleIdx % 2) * 0.012;
    const bodyD = 0.072;
    const bodyH = styleIdx === 2 ? 0.068 : 0.048; // Style 2 is Two-Story

    // Main House Body (shifted slightly back in -Z to leave room for front porch & yard)
    const houseZ = -0.016;
    const mainBody = new THREE.Mesh(
      new THREE.BoxGeometry(bodyW, bodyH, bodyD),
      sidingMat
    );
    mainBody.position.set(-0.014, bodyH * 0.5, houseZ);
    mainBody.castShadow = true;
    mainBody.receiveShadow = true;
    houseGroup.add(mainBody);

    // Pitched Roof (extruded triangular prism)
    const roofH = 0.028;
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-bodyD * 0.55, 0);
    roofShape.lineTo(bodyD * 0.55, 0);
    roofShape.lineTo(0, roofH);
    roofShape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
      depth: bodyW + 0.010,
      bevelEnabled: false,
    });
    roofGeo.translate(0, 0, -(bodyW + 0.010) * 0.5);
    roofGeo.rotateY(Math.PI / 2);
    const roofMesh = new THREE.Mesh(roofGeo, roofMat);
    roofMesh.position.set(-0.014, bodyH, houseZ);
    roofMesh.castShadow = true;
    houseGroup.add(roofMesh);

    // Chimney
    const chimney = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 0.024, 0.012),
      roofShingleMats[3]
    );
    chimney.position.set(-0.044, bodyH + 0.016, houseZ - 0.012);
    houseGroup.add(chimney);

    // Attached Side Garage (+X side of house, facing +Z driveway)
    const garW = 0.048;
    const garD = 0.056;
    const garH = 0.036;
    const garX = 0.058;
    const garZ = -0.008;
    const garageBody = new THREE.Mesh(
      new THREE.BoxGeometry(garW, garH, garD),
      sidingMat
    );
    garageBody.position.set(garX, garH * 0.5, garZ);
    garageBody.castShadow = true;
    garageBody.receiveShadow = true;
    houseGroup.add(garageBody);

    const garRoof = new THREE.Mesh(
      new THREE.BoxGeometry(garW + 0.006, 0.007, garD + 0.006),
      roofMat
    );
    garRoof.position.set(garX, garH + 0.0035, garZ);
    houseGroup.add(garRoof);

    if (hasGreenPortal) {
      const greenPortal = new THREE.Mesh(
        new THREE.BoxGeometry(0.032, 0.024, 0.002),
        new THREE.MeshBasicMaterial({ color: 0x39ff14 })
      );
      greenPortal.position.set(garX, 0.012, garZ + garD * 0.5 + 0.001);
      houseGroup.add(greenPortal);

      const garLight = new THREE.Mesh(
        new THREE.BoxGeometry(0.008, 0.004, 0.004),
        new THREE.MeshBasicMaterial({ color: 0x39ff14 })
      );
      garLight.position.set(garX, 0.031, garZ + garD * 0.5 + 0.002);
      houseGroup.add(garLight);
    } else {
      // Garage door (with warm strip overhead)
      const garDoor = new THREE.Mesh(
        new THREE.BoxGeometry(0.034, 0.026, 0.003),
        whiteTrimMat
      );
      garDoor.position.set(garX, 0.013, garZ + garD * 0.5 + 0.001);
      houseGroup.add(garDoor);

      const garLight = new THREE.Mesh(
        new THREE.BoxGeometry(0.006, 0.003, 0.004),
        warmGlowBulbMat
      );
      garLight.position.set(garX, 0.031, garZ + garD * 0.5 + 0.002);
      houseGroup.add(garLight);
    }

    // Concrete Driveway extending from garage to street curb
    const driveway = new THREE.Mesh(
      new THREE.BoxGeometry(0.044, 0.0012, 0.068),
      sidewalkMat
    );
    driveway.position.set(garX, 0.0005, 0.052);
    driveway.receiveShadow = true;
    houseGroup.add(driveway);

    // Front Porch Deck + Pillars + Roof Awning + Warm Porch Lamp + Walkway
    const porchX = -0.016;
    const porchZ = houseZ + bodyD * 0.5 + 0.014;
    const porchDeck = new THREE.Mesh(
      new THREE.BoxGeometry(0.052, 0.004, 0.028),
      woodPorchMat
    );
    porchDeck.position.set(porchX, 0.002, porchZ);
    porchDeck.receiveShadow = true;
    houseGroup.add(porchDeck);

    const porchAwning = new THREE.Mesh(
      new THREE.BoxGeometry(0.056, 0.004, 0.032),
      roofMat
    );
    porchAwning.position.set(porchX, 0.035, porchZ);
    houseGroup.add(porchAwning);

    for (const px of [-0.023, 0.023]) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.003, 0.032, 0.003),
        whiteTrimMat
      );
      post.position.set(porchX + px, 0.018, porchZ + 0.012);
      houseGroup.add(post);
    }

    // Porch Beacon Ring (highlights active customer porch)
    const beaconGeo = new THREE.RingGeometry(0.018, 0.023, 24);
    beaconGeo.rotateX(-Math.PI / 2);
    const beaconMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const porchBeacon = new THREE.Mesh(beaconGeo, beaconMat);
    porchBeacon.position.set(porchX, 0.0048, porchZ);
    houseGroup.add(porchBeacon);

    const porchLampBulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.0026, 8, 6),
      warmGlowBulbMat
    );
    porchLampBulb.position.set(porchX + 0.014, 0.028, houseZ + bodyD * 0.5 + 0.003);
    houseGroup.add(porchLampBulb);

    // Front walkway
    const walkway = new THREE.Mesh(
      new THREE.BoxGeometry(0.016, 0.0010, 0.044),
      sidewalkMat
    );
    walkway.position.set(porchX, 0.0004, porchZ + 0.034);
    houseGroup.add(walkway);

    // Helper to convert house-local point to world space
    houseGroup.updateMatrixWorld(true);
    const toWorld = (lx, ly, lz) => {
      const v = new THREE.Vector3(lx, ly, lz);
      v.applyAxisAngle(new THREE.Vector3(0, 1, 0), facingYaw);
      v.add(new THREE.Vector3(lotCenterX, SIDEWALK_H, lotCenterZ));
      return v;
    };

    // Front Door (marked as openable/open door target!)
    const frontDoorFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.016, 0.027, 0.003),
      whiteTrimMat
    );
    frontDoorFrame.position.set(porchX, 0.0155, houseZ + bodyD * 0.5 + 0.001);
    houseGroup.add(frontDoorFrame);

    const openDoorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 0.024, 0.004),
      openRecessMat
    );
    openDoorMesh.position.set(porchX, 0.0145, houseZ + bodyD * 0.5 + 0.0015);
    houseGroup.add(openDoorMesh);

    // Side Door (on -X wall)
    const sideDoorMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.003, 0.023, 0.013),
      openRecessMat
    );
    sideDoorMesh.position.set(-0.014 - bodyW * 0.5 - 0.001, 0.013, houseZ + 0.01);
    houseGroup.add(sideDoorMesh);

    // Windows: 1 Open Window (warm recessed opening for pudding delivery!) + 3 Closed Glass Windows (vandalism!)
    const openTargets = [];
    const closedWindows = [];

    // Open Front/Upper Window (on left front wall of house)
    const openWinLocal = new THREE.Vector3(porchX - 0.036, 0.023, houseZ + bodyD * 0.5 + 0.001);
    const openWinFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.020, 0.018, 0.003),
      whiteTrimMat
    );
    openWinFrame.position.copy(openWinLocal);
    houseGroup.add(openWinFrame);

    const openWinHole = new THREE.Mesh(
      new THREE.BoxGeometry(0.016, 0.014, 0.004),
      openRecessMat
    );
    openWinHole.position.copy(openWinLocal);
    houseGroup.add(openWinHole);

    openTargets.push({
      type: 'open_window',
      worldPos: toWorld(openWinLocal.x, openWinLocal.y, openWinLocal.z + 0.004),
      mesh: openWinHole,
      radius: 0.022,
    });
    openTargets.push({
      type: 'open_door',
      worldPos: toWorld(porchX, 0.015, houseZ + bodyD * 0.5 + 0.004),
      mesh: openDoorMesh,
      radius: 0.022,
    });

    // Closed Windows (front-right & 2nd floor / side — hitting these is VANDALISM!)
    const closedLocalCoords = [
      new THREE.Vector3(porchX + 0.034, 0.023, houseZ + bodyD * 0.5 + 0.001),
      new THREE.Vector3(-0.014 - bodyW * 0.5 - 0.001, 0.024, houseZ - 0.014),
    ];
    if (styleIdx === 2) {
      closedLocalCoords.push(new THREE.Vector3(porchX, 0.052, houseZ + bodyD * 0.5 + 0.001));
    }

    for (const cPos of closedLocalCoords) {
      const isSide = Math.abs(cPos.x - (-0.014 - bodyW * 0.5 - 0.001)) < 0.004;
      const frame = new THREE.Mesh(
        isSide ? new THREE.BoxGeometry(0.003, 0.017, 0.019) : new THREE.BoxGeometry(0.019, 0.017, 0.003),
        whiteTrimMat
      );
      frame.position.copy(cPos);
      houseGroup.add(frame);

      const pane = new THREE.Mesh(
        isSide ? new THREE.BoxGeometry(0.004, 0.013, 0.015) : new THREE.BoxGeometry(0.015, 0.013, 0.004),
        closedWindowMat.clone()
      );
      pane.position.copy(cPos);
      houseGroup.add(pane);

      closedWindows.push({
        worldPos: toWorld(cPos.x, cPos.y, cPos.z),
        paneMesh: pane,
        broken: false,
        radius: 0.018,
      });
    }

    // Parked driveway car (if enabled)
    let parkedCarPos = null;
    if (hasParkedCar) {
      const carWorld = toWorld(garX, 0.0, 0.056);
      const carColors = [0x2a5488, 0x7a8492, 0x265c42, 0x8a5e2b, 0x3b3556];
      createParkedDrivewayCar(
        carWorld.x,
        carWorld.z,
        facingYaw,
        carColors[id % carColors.length]
      );
      parkedCarPos = carWorld;
    }

    // Register Rapier / Physics Static Colliders in World Space
    const mainCenterW = toWorld(-0.014, bodyH * 0.5, houseZ);
    const isEW = Math.abs(Math.sin(facingYaw)) > 0.7;
    addColliderBox(
      mainCenterW.x,
      bodyH * 0.5,
      mainCenterW.z,
      isEW ? bodyD : bodyW,
      bodyH,
      isEW ? bodyW : bodyD,
      'house'
    );
    const garCenterW = toWorld(garX, garH * 0.5, garZ);
    addColliderBox(
      garCenterW.x,
      garH * 0.5,
      garCenterW.z,
      isEW ? garD : garW,
      garH,
      isEW ? garW : garD,
      'garage'
    );

    root.add(houseGroup);

    const porchWorldPos = toWorld(porchX, 0.005, porchZ);
    const streetFrontPos = toWorld(0.0, 0.0, 0.115);

    const record = {
      id,
      name,
      lotCenterX,
      lotCenterZ,
      facingYaw,
      houseGroup,
      hasGreenPortal,
      porchPos: porchWorldPos,
      porchRadius: 0.036,
      porchBeacon,
      porchBeaconMat: beaconMat,
      porchLampBulb,
      openTargets,
      closedWindows,
      streetFrontPos,
      spawnPoints: {
        openWindow: toWorld(porchX - 0.036, 0.013, houseZ + bodyD * 0.5 + 0.0035),
        openDoor: toWorld(porchX, 0.002, houseZ + bodyD * 0.5 + 0.0035),
        frontDoor: toWorld(porchX, 0.0, porchZ + 0.006),
        sideDoor: toWorld(-0.014 - bodyW * 0.5 - 0.010, 0.0, houseZ + 0.01),
        garage: toWorld(garX, 0.0, garZ + garD * 0.5 + 0.010),
        parkedCar: parkedCarPos ? parkedCarPos.clone().add(new THREE.Vector3(-0.014, 0, 0)) : null,
      },
      // Gameplay runtime fields managed by PaperboySystem
      isCustomer: false,
      cooldownDays: 0,
      servedToday: false,
      furiousToday: false,
      vandalizedCount: 0,
    };
    houseRecords.push(record);
  }

  // Randomly select 4 distinct houses out of 18 to have mini-mission green garage portals
  const portalHouseIds = new Set();
  while (portalHouseIds.size < 4) {
    portalHouseIds.add(Math.floor(Math.random() * 18));
  }

  // Place 9 suburban blocks with lawn + raised sidewalk + 2 houses each (= 18 houses)
  let houseIdCounter = 0;
  for (let bx = 0; bx < 3; bx++) {
    for (let bz = 0; bz < 3; bz++) {
      const [x0, x1] = blockIntervals[bx];
      const [z0, z1] = blockIntervals[bz];
      const cx = (x0 + x1) * 0.5;
      const cz = (z0 + z1) * 0.5;
      const bw = x1 - x0;
      const bd = z1 - z0;

      // Sidewalk outer slab
      const sw = new THREE.Mesh(
        new THREE.BoxGeometry(bw, SIDEWALK_H, bd),
        sidewalkMat
      );
      sw.position.set(cx, SIDEWALK_H * 0.5, cz);
      sw.receiveShadow = true;
      root.add(sw);

      // Inner lawn pad slightly inset
      const lawnInset = 0.044;
      const lawn = new THREE.Mesh(
        new THREE.BoxGeometry(bw - lawnInset, 0.0008, bd - lawnInset),
        lawnMat
      );
      lawn.position.set(cx, SIDEWALK_H + 0.0004, cz);
      lawn.receiveShadow = true;
      root.add(lawn);

      // Place 2 houses inside this block facing North (-Z -> yaw PI) and South (+Z -> yaw 0)
      const hNorthId = houseIdCounter++;
      buildHouseLot(
        hNorthId,
        HOUSE_NAMES[hNorthId % HOUSE_NAMES.length],
        cx,
        cz - 0.095,
        Math.PI,
        (bx + bz) % 4,
        hNorthId % 2 === 0,
        portalHouseIds.has(hNorthId)
      );

      const hSouthId = houseIdCounter++;
      buildHouseLot(
        hSouthId,
        HOUSE_NAMES[hSouthId % HOUSE_NAMES.length],
        cx,
        cz + 0.095,
        0,
        (bx + bz + 1) % 4,
        hSouthId % 3 !== 0,
        portalHouseIds.has(hSouthId)
      );

      // Corner trees & sidewalk props (hydrants & trash cans)
      createTree(x0 + 0.032, cz, 0.95);
      createTree(x1 - 0.032, cz, 1.05);
      createKnockableProp(bx % 2 === 0 ? 'hydrant' : 'trashcan', x0 + 0.012, z1 - 0.016);
      createKnockableProp('trashcan', x1 - 0.012, z0 + 0.016);

      // Place BBR A-Frame sidewalk signs on alternating block sidewalks
      if ((bx + bz) % 2 === 0) {
        createBbrAFrameSign(x0 + 0.015, cz + 0.055, Math.PI * 0.5);
      } else {
        createBbrAFrameSign(x1 - 0.015, cz - 0.055, -Math.PI * 0.5);
      }
    }
  }

  // Outer perimeter lawns & picket/brick fences around the 4 outer edges (with North Bonus Gate gap at x in [-0.12, +0.12])
  function buildPerimeterBounds() {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x2d323c, roughness: 0.85 });
    attachNightRim(wallMat, 'nb_perim_v1', 0.16, 0.22, 0.14);

    // West, East, South continuous low brick borders
    const perims = [
      { x: -0.96, z: 0.0, w: 0.04, d: 1.96 },
      { x: 0.96, z: 0.0, w: 0.04, d: 1.96 },
      { x: 0.0, z: 0.96, w: 1.96, d: 0.04 },
      // North left & right leaving center x in [-0.12, +0.12] open for Bonus Course
      { x: -0.54, z: -0.96, w: 0.84, d: 0.04 },
      { x: 0.54, z: -0.96, w: 0.84, d: 0.04 },
    ];
    for (const p of perims) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(p.w, 0.022, p.d), wallMat);
      m.position.set(p.x, 0.011, p.z);
      m.receiveShadow = true;
      root.add(m);
      addColliderBox(p.x, 0.015, p.z, p.w, 0.04, p.d, 'perimeter');
    }
  }
  buildPerimeterBounds();

  // -------------------------------------------------------------------------
  // 4. END-OF-DAY BONUS OBSTACLE COURSE (NORTH EXTENSION Z = -0.96 .. -2.18)
  // -------------------------------------------------------------------------
  const ramps = [];
  const boostPads = [];
  const bonusTargets = [];
  const bonusGroup = new THREE.Group();
  bonusGroup.name = 'BonusObstacleCourse';

  // Bonus Gate Archway sculpted cleanly with three-bvh-csg boolean subtraction at (0, 0, -0.96)
  try {
    const outerArchBrush = new Brush(new THREE.BoxGeometry(0.256, 0.104, 0.018), darkTrimMat);
    outerArchBrush.position.set(0, 0.052, -0.96);
    outerArchBrush.updateMatrixWorld();

    const portalCutBrush = new Brush(new THREE.BoxGeometry(0.214, 0.078, 0.040), darkTrimMat);
    portalCutBrush.position.set(0, 0.039, -0.96);
    portalCutBrush.updateMatrixWorld();

    const csgEvaluator = new Evaluator();
    const archMonument = csgEvaluator.evaluate(outerArchBrush, portalCutBrush, SUBTRACTION);
    archMonument.castShadow = true;
    archMonument.receiveShadow = true;
    archMonument.geometry.computeBoundsTree();
    bonusGroup.add(archMonument);
  } catch {
    const gatePillarL = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.095, 0.014), darkTrimMat);
    gatePillarL.position.set(-0.115, 0.0475, -0.96);
    bonusGroup.add(gatePillarL);

    const gatePillarR = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.095, 0.014), darkTrimMat);
    gatePillarR.position.set(0.115, 0.0475, -0.96);
    bonusGroup.add(gatePillarR);
  }

  // Canvas sign: BONUS RUN
  const gateCanvas = document.createElement('canvas');
  gateCanvas.width = 512;
  gateCanvas.height = 128;
  const gtCtx = gateCanvas.getContext('2d');
  gtCtx.fillStyle = '#09101d';
  gtCtx.fillRect(0, 0, 512, 128);
  gtCtx.strokeStyle = '#00e5ff';
  gtCtx.lineWidth = 6;
  gtCtx.strokeRect(4, 4, 504, 120);
  gtCtx.fillStyle = '#ffd27d';
  gtCtx.font = 'italic 900 54px Orbitron, sans-serif';
  gtCtx.textAlign = 'center';
  gtCtx.textBaseline = 'middle';
  gtCtx.fillText('BONUS COURSE', 256, 66);
  const gateTex = new THREE.CanvasTexture(gateCanvas);
  gateTex.colorSpace = THREE.SRGBColorSpace;

  const gateBanner = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.032, 0.012),
    new THREE.MeshBasicMaterial({ map: gateTex })
  );
  gateBanner.position.set(0, 0.088, -0.96);
  bonusGroup.add(gateBanner);

  // Movable safety gate barrier bar (blocks entry until deliveries complete or bonus activated)
  const gateBarMat = new THREE.MeshStandardMaterial({
    color: 0xff3b30,
    emissive: new THREE.Color(0xff2a1e),
    emissiveIntensity: 1.4,
    toneMapped: false,
  });
  const gateBar = new THREE.Mesh(new THREE.BoxGeometry(0.215, 0.006, 0.006), gateBarMat);
  gateBar.position.set(0, 0.018, -0.96);
  bonusGroup.add(gateBar);

  // Bonus Runway Side Rails (x = -0.125 and +0.125, z from -0.96 to -2.20)
  for (const sx of [-0.128, 0.128]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.024, 1.24), darkTrimMat);
    rail.position.set(sx, 0.012, -1.58);
    bonusGroup.add(rail);
    addColliderBox(sx, 0.015, -1.58, 0.016, 0.04, 1.24, 'bonus_wall');
  }
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.030, 0.020), darkTrimMat);
  backWall.position.set(0, 0.015, -2.20);
  bonusGroup.add(backWall);
  addColliderBox(0, 0.015, -2.20, 0.27, 0.04, 0.02, 'bonus_wall');

  // 3 Wooden Stunt Launch Ramps inside Bonus Course (sloping up toward -Z)
  const rampSpecs = [
    { x: -0.055, z: -1.24, w: 0.068, d: 0.095, h: 0.022 },
    { x: 0.055, z: -1.52, w: 0.068, d: 0.095, h: 0.024 },
    { x: 0.0, z: -1.84, w: 0.110, d: 0.105, h: 0.028 },
  ];
  for (const r of rampSpecs) {
    const wedgeShape = new THREE.Shape();
    wedgeShape.moveTo(-r.d * 0.5, 0);
    wedgeShape.lineTo(r.d * 0.5, 0);
    wedgeShape.lineTo(-r.d * 0.5, r.h);
    wedgeShape.closePath();
    const wedgeGeo = new THREE.ExtrudeGeometry(wedgeShape, { depth: r.w, bevelEnabled: false });
    wedgeGeo.translate(0, 0, -r.w * 0.5);
    wedgeGeo.rotateY(-Math.PI / 2); // +x->+z wait: shape x is z; let's orient high edge at -Z!
    // After rotateY(-PI/2): original X becomes +Z, original -X becomes -Z. High edge at -d*0.5 is now at -Z!
    const rampMesh = new THREE.Mesh(wedgeGeo, woodPorchMat);
    rampMesh.position.set(r.x, 0, r.z);
    rampMesh.castShadow = true;
    rampMesh.receiveShadow = true;
    bonusGroup.add(rampMesh);

    const glowEdge = new THREE.Mesh(
      new THREE.BoxGeometry(r.w, 0.0025, 0.004),
      warmGlowBulbMat
    );
    glowEdge.position.set(r.x, r.h, r.z - r.d * 0.5);
    bonusGroup.add(glowEdge);

    ramps.push({
      x: r.x,
      z: r.z,
      hx: r.w * 0.5,
      hz: r.d * 0.5,
      height: r.h,
    });
  }

  // 2 Cyan Speed Boost Pads inside Bonus Course
  for (const bz of [-1.10, -1.68]) {
    const pad = new THREE.Mesh(
      new THREE.PlaneGeometry(0.085, 0.048),
      cyanBeaconMat
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(0, 0.0012, bz);
    bonusGroup.add(pad);
    boostPads.push({ x: 0, z: bz, radius: 0.048 });
  }

  // 5 Bonus Target Cutout Stands (hit with pudding bags during Bonus Run for +250 pts)
  const targetCoords = [
    [-0.105, -1.16],
    [0.105, -1.36],
    [-0.105, -1.58],
    [0.105, -1.78],
    [-0.105, -1.96],
  ];
  targetCoords.forEach(([tx, tz], idx) => {
    const stand = new THREE.Group();
    stand.position.set(tx, 0, tz);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.026, 0.004), darkTrimMat);
    post.position.y = 0.013;
    stand.add(post);

    const boardMat = new THREE.MeshStandardMaterial({
      color: 0xffaa44,
      emissive: new THREE.Color(0xff7700),
      emissiveIntensity: 0.85,
      roughness: 0.35,
    });
    const board = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.004, 16), boardMat);
    board.rotation.z = Math.PI / 2;
    board.position.y = 0.024;
    stand.add(board);

    const bullseye = new THREE.Mesh(
      new THREE.CylinderGeometry(0.006, 0.006, 0.005, 12),
      cyanBeaconMat
    );
    bullseye.rotation.z = Math.PI / 2;
    bullseye.position.y = 0.024;
    stand.add(bullseye);

    bonusGroup.add(stand);
    bonusTargets.push({
      id: idx,
      mesh: stand,
      boardMat,
      worldPos: new THREE.Vector3(tx, 0.024, tz),
      radius: 0.026,
      hit: false,
    });
  });

  // Finish Line Strip at z = -2.06
  const finishStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(0.22, 0.026),
    cyanBeaconMat
  );
  finishStrip.rotation.x = -Math.PI / 2;
  finishStrip.position.set(0, 0.001, -2.06);
  bonusGroup.add(finishStrip);

  root.add(bonusGroup);

  function setBonusGateOpen(isOpen) {
    gateBar.visible = !isOpen;
    if (isOpen) {
      gateBarMat.color.setHex(0x32d74b);
      gateBarMat.emissive.setHex(0x32d74b);
    } else {
      gateBarMat.color.setHex(0xff3b30);
      gateBarMat.emissive.setHex(0xff2a1e);
    }
  }

  // -------------------------------------------------------------------------
  // 5. COLLECTIBLE 3D PICKUPS (CIGARETTES, PACKS, BUBBLE STEMS, GAS CANS, PUDDING CRATES)
  // -------------------------------------------------------------------------
  const pickups = [];
  const pickupGroup = new THREE.Group();
  pickupGroup.name = 'NeighborhoodPickups';
  root.add(pickupGroup);

  const cigWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.5 });
  const cigFilterMat = new THREE.MeshStandardMaterial({ color: 0xd68c45, roughness: 0.65 });
  const cigEmberMat = new THREE.MeshStandardMaterial({
    color: 0xff5511,
    emissive: new THREE.Color(0xff3b00),
    emissiveIntensity: 2.2,
    toneMapped: false,
  });
  const packRedMat = new THREE.MeshStandardMaterial({ color: 0xd81b26, roughness: 0.32 });
  const packWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf6f6f6, roughness: 0.35 });
  const glassBubbleMat = new THREE.MeshStandardMaterial({
    color: 0xdff6ff,
    emissive: new THREE.Color(0x32c8ff),
    emissiveIntensity: 0.65,
    roughness: 0.08,
    metalness: 0.15,
    transparent: true,
    opacity: 0.72,
  });
  const gasCanRedMat = new THREE.MeshStandardMaterial({
    color: 0xe61c24,
    emissive: new THREE.Color(0x55080a),
    emissiveIntensity: 0.5,
    roughness: 0.28,
    metalness: 0.25,
  });
  const spoutYellowMat = new THREE.MeshStandardMaterial({
    color: 0xffcc22,
    emissive: new THREE.Color(0x664400),
    emissiveIntensity: 0.4,
  });
  const crateWoodMat = new THREE.MeshStandardMaterial({ color: 0x8b6239, roughness: 0.78 });
  const puddingGoldMat = new THREE.MeshStandardMaterial({
    color: 0xf8e57c,
    emissive: new THREE.Color(0x9a8218),
    emissiveIntensity: 0.55,
  });

  function createPickupMesh(type) {
    const g = new THREE.Group();
    if (type === 'cigarette_single') {
      // Single cigarette (+1 HP)
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.0014, 0.0014, 0.011, 8), cigWhiteMat);
      tube.rotation.z = Math.PI / 2;
      g.add(tube);
      const filter = new THREE.Mesh(new THREE.CylinderGeometry(0.00145, 0.00145, 0.0035, 8), cigFilterMat);
      filter.rotation.z = Math.PI / 2;
      filter.position.x = -0.0052;
      g.add(filter);
      const ember = new THREE.Mesh(new THREE.SphereGeometry(0.0014, 8, 6), cigEmberMat);
      ember.position.x = 0.0058;
      g.add(ember);
    } else if (type === 'cigarette_pack') {
      // Cigarette pack (+5 HP)
      const lower = new THREE.Mesh(new THREE.BoxGeometry(0.0085, 0.0085, 0.0042), packRedMat);
      g.add(lower);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.0086, 0.0036, 0.0044), packWhiteMat);
      top.position.y = 0.0052;
      g.add(top);
    } else if (type === 'glass_bubble') {
      // Golf-ball sized glass bubble w/ half-pen-length glass stem attached to the side (+10 HP)
      const bubble = new THREE.Mesh(new THREE.SphereGeometry(0.0058, 16, 12), glassBubbleMat);
      bubble.position.x = -0.0035;
      g.add(bubble);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.0013, 0.0013, 0.014, 10), glassBubbleMat);
      stem.rotation.z = Math.PI / 2;
      stem.position.x = 0.0062;
      g.add(stem);
    } else if (type === 'gas_can') {
      // Red Gas Can (+25% speed for 30-60s)
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.0095, 0.0115, 0.0065), gasCanRedMat);
      g.add(body);
      const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0016, 0.0055, 8), spoutYellowMat);
      spout.position.set(0.0038, 0.0072, 0);
      spout.rotation.z = -0.55;
      g.add(spout);
    } else {
      // Pudding supply crate (restocks bags to max!)
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, 0.010), crateWoodMat);
      g.add(box);
      const topBag = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.0035, 0.007), puddingGoldMat);
      topBag.position.y = 0.005;
      g.add(topBag);
    }

    // Glowing halo ring beneath pickup so it's readable at night
    const ringColor =
      type === 'gas_can' ? 0xffaa22 :
      type === 'glass_bubble' ? 0x00e5ff :
      type === 'pudding_crate' ? 0xf8e57c : 0x32d74b;
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.0085, 0.0105, 16),
      new THREE.MeshBasicMaterial({
        color: ringColor,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
      })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = -0.006;
    g.add(halo);

    return g;
  }

  function spawnPickup(type, x, z) {
    const mesh = createPickupMesh(type);
    mesh.position.set(x, 0.010, z);
    pickupGroup.add(mesh);
    pickups.push({
      type,
      mesh,
      x,
      z,
      active: true,
      respawnTimer: 0,
      phase: Math.random() * Math.PI * 2,
    });
  }

  // Distribute pickups thoughtfully across intersections & street straights
  const pickupSpawns = [
    ['cigarette_single', -0.52, -0.78],
    ['cigarette_single', 0.52, -0.78],
    ['cigarette_single', -0.78, 0.0],
    ['cigarette_single', 0.78, 0.0],
    ['cigarette_single', 0.0, 0.78],
    ['cigarette_single', -0.26, 0.52],
    ['cigarette_pack', -0.78, -0.52],
    ['cigarette_pack', 0.26, -0.26],
    ['cigarette_pack', 0.78, 0.52],
    ['cigarette_pack', -0.26, 0.78],
    ['glass_bubble', -0.26, -0.78],
    ['glass_bubble', 0.78, -0.26],
    ['glass_bubble', -0.78, 0.78],
    ['gas_can', 0.0, -0.26],
    ['gas_can', -0.78, 0.26],
    ['gas_can', 0.78, 0.78],
    ['pudding_crate', -0.26, 0.26],
    ['pudding_crate', 0.26, -0.78],
    ['pudding_crate', 0.26, 0.78],
  ];
  for (const [type, px, pz] of pickupSpawns) {
    spawnPickup(type, px, pz);
  }

  // -------------------------------------------------------------------------
  // 6. DYNAMIC NIGHT SHADOW LIGHT FOLLOW + LAMP PROXIMITY UPDATE
  // -------------------------------------------------------------------------
  const moonKeyLight = new THREE.DirectionalLight(0xffcf94, 0.55);
  moonKeyLight.position.set(0.35, 0.65, 0.45);
  moonKeyLight.castShadow = true;
  moonKeyLight.shadow.mapSize.set(2048, 2048);
  moonKeyLight.shadow.camera.near = 0.05;
  moonKeyLight.shadow.camera.far = 2.2;
  moonKeyLight.shadow.camera.left = -0.65;
  moonKeyLight.shadow.camera.right = 0.65;
  moonKeyLight.shadow.camera.top = 0.65;
  moonKeyLight.shadow.camera.bottom = -0.65;
  moonKeyLight.shadow.bias = -0.0005;
  root.add(moonKeyLight);
  root.add(moonKeyLight.target);

  const nightAmbient = new THREE.HemisphereLight(0x4b648f, 0x161922, 0.68);
  root.add(nightAmbient);

  function updateNeighborhood(elapsedTime, truckPos, dt) {
    // Follow-cam directional shadow box centered cleanly on the F-150
    if (truckPos) {
      moonKeyLight.position.set(truckPos.x + 0.35, 0.65, truckPos.z + 0.42);
      moonKeyLight.target.position.set(truckPos.x, 0, truckPos.z);
      moonKeyLight.target.updateMatrixWorld();

      // Move the 4 dynamic warm amber PointLights to the 4 closest streetlamps to the truck
      const sorted = lamps
        .map((l) => ({
          lamp: l,
          d2: (l.x - truckPos.x) * (l.x - truckPos.x) + (l.z - truckPos.z) * (l.z - truckPos.z),
        }))
        .sort((a, b) => a.d2 - b.d2);
      for (let i = 0; i < streetLightsNearTruck.length; i++) {
        const l = sorted[i] ? sorted[i].lamp : lamps[i];
        if (l) {
          streetLightsNearTruck[i].position.set(l.x, 0.11, l.z);
        }
      }
    }

    // Spin & bob active pickups; handle respawn timers
    for (const p of pickups) {
      if (p.active) {
        p.mesh.visible = true;
        p.mesh.rotation.y = elapsedTime * 2.1 + p.phase;
        p.mesh.position.y = 0.011 + Math.sin(elapsedTime * 3.4 + p.phase) * 0.0022;
      } else {
        p.mesh.visible = false;
        if (p.respawnTimer > 0) {
          p.respawnTimer -= dt;
          if (p.respawnTimer <= 0) {
            p.active = true;
          }
        }
      }
    }

    // Animate knocked hydrants/trash cans
    for (const prop of hydrantsAndCans) {
      if (prop.knocked && prop.mesh.position.y >= -0.05) {
        prop.mesh.position.x += prop.vx * dt;
        prop.mesh.position.y += prop.vy * dt;
        prop.mesh.position.z += prop.vz * dt;
        prop.vy -= 1.8 * dt;
        prop.mesh.rotation.x += 9.0 * dt;
        prop.mesh.rotation.z += 7.0 * dt;
        if (prop.mesh.position.y < SIDEWALK_H) {
          prop.mesh.position.y = SIDEWALK_H;
          prop.vy = Math.abs(prop.vy) * 0.25;
          prop.vx *= 0.6;
          prop.vz *= 0.6;
          if (Math.hypot(prop.vx, prop.vz) < 0.015) {
            prop.vx = 0;
            prop.vz = 0;
            prop.vy = 0;
          }
        }
      }
    }
  }

  function resetRoundProps() {
    for (const h of houseRecords) {
      for (const cw of h.closedWindows) {
        cw.broken = false;
        cw.paneMesh.material = closedWindowMat;
      }
    }
    for (const p of pickups) {
      p.active = true;
      p.respawnTimer = 0;
    }
    for (const prop of hydrantsAndCans) {
      prop.knocked = false;
      prop.vx = 0;
      prop.vy = 0;
      prop.vz = 0;
      prop.x = prop.baseX;
      prop.z = prop.baseZ;
      prop.mesh.position.set(prop.baseX, SIDEWALK_H, prop.baseZ);
      prop.mesh.rotation.set(0, 0, 0);
    }
    for (const bt of bonusTargets) {
      bt.hit = false;
      bt.boardMat.color.setHex(0xffaa44);
      bt.boardMat.emissive.setHex(0xff7700);
      bt.mesh.rotation.x = 0;
    }
    for (const sign of bbrSigns) {
      sign.hit = false;
      sign.pivot.rotation.set(0, 0, 0);
      sign.pivot.position.set(0, 0, 0);
    }
    setBonusGateOpen(false);
  }

  /**
   * Computes ground/ramp elevation Y at (x, z) for sidewalks, streets, and bonus launch ramps.
   */
  function sampleSurfaceHeight(x, z) {
    // Check bonus ramps first
    for (const r of ramps) {
      if (Math.abs(x - r.x) <= r.hx && Math.abs(z - r.z) <= r.hz) {
        // Slopes up from +hz (entry, south) to -hz (launch lip, north)
        const u = THREE.MathUtils.clamp((r.z + r.hz - z) / (r.hz * 2), 0, 1);
        return { y: u * r.height, onCurb: false, onRamp: true, rampSlope: r.height / (r.hz * 2) };
      }
    }
    // Check if on any raised suburban block sidewalk/lawn
    for (let bx = 0; bx < 3; bx++) {
      const [x0, x1] = blockIntervals[bx];
      if (x >= x0 && x <= x1) {
        for (let bz = 0; bz < 3; bz++) {
          const [z0, z1] = blockIntervals[bz];
          if (z >= z0 && z <= z1) {
            const distEdge = Math.min(x - x0, x1 - x, z - z0, z1 - z);
            return { y: SIDEWALK_H, onCurb: distEdge < 0.014, onRamp: false, rampSlope: 0 };
          }
        }
      }
    }
    return { y: 0.0, onCurb: false, onRamp: false, rampSlope: 0 };
  }

  return {
    root,
    nightGlowGroup,
    houseRecords,
    staticColliders,
    ramps,
    boostPads,
    bonusTargets,
    pickups,
    hydrantsAndCans,
    bbrSigns,
    streetLines: STREET_LINES,
    streetWidth: STREET_WIDTH,
    blockIntervals,
    bonusGatePos: new THREE.Vector3(0, 0, -0.96),
    bonusFinishZ: -2.06,
    gridBounds: { minX: GRID_MIN, maxX: GRID_MAX, minZ: -2.20, maxZ: GRID_MAX },
    brokenWindowMat,
    setBonusGateOpen,
    sampleSurfaceHeight,
    updateNeighborhood,
    resetRoundProps,
  };
}

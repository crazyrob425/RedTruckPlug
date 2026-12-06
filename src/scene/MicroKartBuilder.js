import * as THREE from 'three';

/**
 * Builds the realistically designed & modeled 1:87 Red Ford F-150 SuperCrew 4x4 Pickup Truck
 * (20.4mm long x 8.8mm wide x 7.65mm tall at 1.0x scale; 0.38x in 1P Chase Cam)
 * complete with sculpted wheel-arch body panels, signature F-150 dipped front-door beltline,
 * tumbled cab greenhouse, C-clamp LED headlights & taillights, twin-bar honeycomb grille with
 * Ford Blue Oval, open ribbed spray-in bed, embossed F-150 tailgate, 4x4 bedside decals,
 * running boards, fender flares, 4 steerable/spinning all-terrain alloy wheels with brake
 * calipers, twin exhaust afterburner plumes, headlights, and a 160-particle drift spark emitter.
 */
export function buildMicroKart() {
  const kartRoot = new THREE.Group();
  kartRoot.name = 'Kart1to87Root';

  // Inner suspension/drift yaw-roll body group
  const chassisGroup = new THREE.Group();
  chassisGroup.name = 'KartChassisBody';
  kartRoot.add(chassisGroup);

  // Main truck visual assembly (toggled cleanly by setCockpitRoadOnly)
  const truckGroup = new THREE.Group();
  truckGroup.name = 'FordF150RedPickup';
  chassisGroup.add(truckGroup);

  // -------------------------------------------------------------------------
  // 0. PROCEDURAL AUTOMOTIVE TEXTURES & READABILITY RIM SHADER
  // -------------------------------------------------------------------------
  function attachTruckReadabilityRimShader(
    mat,
    cacheKey,
    minFloorStrength,
    topFillStrength,
    rimStrength
  ) {
    mat.customProgramCacheKey = () => cacheKey;
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 kViewDir = normalize( vViewPosition );
        float kNdotV = clamp( abs( dot( normal, kViewDir ) ), 0.0, 1.0 );
        float kGrazing = pow( 1.0 - kNdotV, 2.15 );
        float kTopFill = clamp( normal.y * 0.65 + normal.z * 0.35, 0.0, 1.0 );
        vec3 minFloorRgb = diffuseColor.rgb * (${minFloorStrength.toFixed(3)} + ${topFillStrength.toFixed(3)} * kTopFill);
        vec3 rimHighlightRgb = mix(diffuseColor.rgb, vec3(1.0, 0.97, 0.92), 0.48) * (kGrazing * ${rimStrength.toFixed(3)});
        gl_FragColor.rgb = max(gl_FragColor.rgb, minFloorRgb) + rimHighlightRgb * (0.45 + 0.55 * kTopFill);
        #include <dithering_fragment>
        `
      );
    };
  }

  function createFordOvalTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 128);

    // Outer chrome ring
    ctx.save();
    ctx.translate(128, 64);
    ctx.scale(1.0, 0.48);
    ctx.beginPath();
    ctx.arc(0, 0, 118, 0, Math.PI * 2);
    const chromeGrad = ctx.createLinearGradient(0, -118, 0, 118);
    chromeGrad.addColorStop(0, '#ffffff');
    chromeGrad.addColorStop(0.5, '#b8c4d4');
    chromeGrad.addColorStop(1, '#ffffff');
    ctx.fillStyle = chromeGrad;
    ctx.fill();

    // Inner Ford royal blue oval
    ctx.beginPath();
    ctx.arc(0, 0, 104, 0, Math.PI * 2);
    const blueGrad = ctx.createLinearGradient(0, -104, 0, 104);
    blueGrad.addColorStop(0, '#004996');
    blueGrad.addColorStop(0.48, '#003478');
    blueGrad.addColorStop(1, '#001e4d');
    ctx.fillStyle = blueGrad;
    ctx.fill();

    // Thin silver inner pinstripe
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#dce6f2';
    ctx.beginPath();
    ctx.arc(0, 0, 95, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Stylized script text in center
    ctx.fillStyle = '#f5f8fc';
    ctx.font = 'italic bold 44px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Ford', 128, 66);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const tailgateCanvas = document.createElement('canvas');
  tailgateCanvas.width = 512;
  tailgateCanvas.height = 256;
  const tailgateCtx = tailgateCanvas.getContext('2d');

  function paintTailgateCanvas(baseColorHex = 0xd0121e) {
    const c = new THREE.Color(baseColorHex);
    const cTop = c.clone().offsetHSL(0, 0, 0.05).getStyle();
    const cMid = c.getStyle();
    const cLow = c.clone().offsetHSL(0, 0, -0.07).getStyle();
    const cDeep = c.clone().offsetHSL(0, 0, -0.12).getStyle();
    const ctx = tailgateCtx;

    const paintGrad = ctx.createLinearGradient(0, 0, 0, 256);
    paintGrad.addColorStop(0.0, cTop);
    paintGrad.addColorStop(0.28, cMid);
    paintGrad.addColorStop(0.65, cLow);
    paintGrad.addColorStop(1.0, cDeep);
    ctx.fillStyle = paintGrad;
    ctx.fillRect(0, 0, 512, 256);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(20, 62, 472, 3);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.fillRect(20, 65, 472, 4);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(36, 172, 440, 52);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 172, 440, 52);

    ctx.font = '900 42px "Arial Black", Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillText('F - 1 5 0', 258, 200);
    ctx.fillStyle = '#e8edf4';
    ctx.fillText('F - 1 5 0', 256, 198);

    ctx.save();
    ctx.translate(256, 126);
    ctx.scale(1.0, 0.48);
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fillStyle = '#dde5f0';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, 33, 0, Math.PI * 2);
    ctx.fillStyle = '#003478';
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'italic bold 15px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Ford', 256, 127);
  }

  function createTailgateTexture() {
    paintTailgateCanvas(0xd0121e);
    const tex = new THREE.CanvasTexture(tailgateCanvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createBedside4x4Texture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, 256, 128);

    // Subtle dark backing shadow for readability against Rapid Red
    ctx.font = 'italic 900 66px "Arial Black", Impact, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(10, 10, 14, 0.65)';
    ctx.fillText('4x4', 132, 60);

    // Crisp silver-metallic 4x4 badge
    const g = ctx.createLinearGradient(0, 24, 0, 96);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.5, '#cbd4e0');
    g.addColorStop(1, '#8c96a6');
    ctx.fillStyle = g;
    ctx.fillText('4x4', 128, 56);

    // Sport red/silver underline accent bar
    ctx.fillStyle = '#181b22';
    ctx.fillRect(38, 92, 180, 12);
    ctx.fillStyle = '#dce4ee';
    ctx.fillRect(42, 95, 172, 6);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createLicensePlateTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#e8edf5';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#003478';
    ctx.fillRect(0, 0, 256, 26);
    ctx.strokeStyle = '#1a1e26';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 248, 120);
    ctx.fillStyle = '#101828';
    ctx.font = 'bold 46px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('F150-87', 128, 76);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createTireTreadTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#14171c';
    ctx.fillRect(0, 0, 512, 128);

    // Staggered chunky All-Terrain tread lugs across circumference
    const cols = 24;
    const stepX = 512 / cols;
    for (let i = 0; i < cols; i++) {
      const x = i * stepX;
      // Outer shoulder blocks
      ctx.fillStyle = '#252a33';
      ctx.fillRect(x + 2, 4, stepX * 0.62, 26);
      ctx.fillRect(x + stepX * 0.32, 98, stepX * 0.62, 26);
      // Center interlocking A/T blocks
      ctx.fillStyle = '#20242c';
      ctx.fillRect(x + 4, 36, stepX * 0.56, 24);
      ctx.fillRect(x + stepX * 0.42, 68, stepX * 0.56, 24);
      // Deep dark sipes/grooves
      ctx.fillStyle = '#0a0b0e';
      ctx.fillRect(x + stepX * 0.68, 0, 3, 128);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createGrilleHoneycombTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#090b0e';
    ctx.fillRect(0, 0, 256, 128);

    ctx.strokeStyle = '#2c333f';
    ctx.lineWidth = 3;
    const hexW = 24;
    const hexH = 20;
    for (let row = -1; row < 9; row++) {
      for (let col = -1; col < 13; col++) {
        const cx = col * hexW + (row % 2 === 0 ? 0 : hexW * 0.5);
        const cy = row * hexH;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3;
          const px = cx + Math.cos(a) * 10;
          const py = cy + Math.sin(a) * 10;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const fordOvalTex = createFordOvalTexture();
  const tailgateTex = createTailgateTexture();
  const bedside4x4Tex = createBedside4x4Texture();
  const licensePlateTex = createLicensePlateTexture();
  const tireTreadTex = createTireTreadTexture();
  const grilleHoneycombTex = createGrilleHoneycombTexture();

  // -------------------------------------------------------------------------
  // 1. AUTOMOTIVE PBR MATERIALS (FORD RAPID RED METALLIC + TRIM + GLASS)
  // -------------------------------------------------------------------------
  const rapidRedMat = new THREE.MeshStandardMaterial({
    color: 0xd0121e,
    roughness: 0.18,
    metalness: 0.44,
    envMapIntensity: 1.45,
  });
  attachTruckReadabilityRimShader(rapidRedMat, 'f150_rapid_red_v1', 0.28, 0.36, 0.28);

  const tailgateMat = new THREE.MeshStandardMaterial({
    map: tailgateTex,
    roughness: 0.20,
    metalness: 0.38,
    envMapIntensity: 1.35,
  });
  attachTruckReadabilityRimShader(tailgateMat, 'f150_tailgate_v1', 0.26, 0.34, 0.24);

  const matteBlackMat = new THREE.MeshStandardMaterial({
    color: 0x171a20,
    roughness: 0.72,
    metalness: 0.12,
    envMapIntensity: 0.85,
  });
  attachTruckReadabilityRimShader(matteBlackMat, 'f150_matte_black_v1', 0.16, 0.22, 0.18);

  const glossBlackMat = new THREE.MeshStandardMaterial({
    color: 0x0d1016,
    roughness: 0.15,
    metalness: 0.35,
    envMapIntensity: 1.35,
  });
  attachTruckReadabilityRimShader(glossBlackMat, 'f150_gloss_black_v1', 0.16, 0.22, 0.20);

  const bedlinerMat = new THREE.MeshStandardMaterial({
    color: 0x13161b,
    roughness: 0.88,
    metalness: 0.04,
    envMapIntensity: 0.6,
  });
  attachTruckReadabilityRimShader(bedlinerMat, 'f150_bedliner_v1', 0.14, 0.20, 0.12);

  const gunmetalMat = new THREE.MeshStandardMaterial({
    color: 0x38414f,
    roughness: 0.28,
    metalness: 0.65,
    envMapIntensity: 1.25,
  });
  attachTruckReadabilityRimShader(gunmetalMat, 'f150_gunmetal_v1', 0.24, 0.32, 0.26);

  const silverSkidMat = new THREE.MeshStandardMaterial({
    color: 0x9aa4b2,
    roughness: 0.34,
    metalness: 0.76,
    envMapIntensity: 1.15,
  });
  attachTruckReadabilityRimShader(silverSkidMat, 'f150_skid_v1', 0.22, 0.28, 0.22);

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdce4f0,
    roughness: 0.12,
    metalness: 0.94,
    envMapIntensity: 1.35,
  });
  attachTruckReadabilityRimShader(chromeMat, 'f150_chrome_v1', 0.18, 0.24, 0.18);

  const alloyRimMat = new THREE.MeshStandardMaterial({
    color: 0xc2cad6,
    roughness: 0.22,
    metalness: 0.85,
    envMapIntensity: 1.25,
  });
  attachTruckReadabilityRimShader(alloyRimMat, 'f150_alloy_v1', 0.22, 0.28, 0.24);

  const tireTreadMat = new THREE.MeshStandardMaterial({
    map: tireTreadTex,
    roughness: 0.78,
    metalness: 0.05,
    envMapIntensity: 0.65,
  });
  attachTruckReadabilityRimShader(tireTreadMat, 'f150_tire_tread_v1', 0.16, 0.20, 0.16);

  const tireSidewallMat = new THREE.MeshStandardMaterial({
    color: 0x16191f,
    roughness: 0.74,
    metalness: 0.06,
    envMapIntensity: 0.65,
  });
  attachTruckReadabilityRimShader(tireSidewallMat, 'f150_tire_side_v1', 0.16, 0.20, 0.16);

  const tintedGlassMat = new THREE.MeshStandardMaterial({
    color: 0x121b28,
    roughness: 0.06,
    metalness: 0.78,
    envMapIntensity: 1.75,
    transparent: true,
    opacity: 0.80,
  });
  attachTruckReadabilityRimShader(tintedGlassMat, 'f150_glass_v1', 0.16, 0.26, 0.34);

  const interiorMat = new THREE.MeshStandardMaterial({
    color: 0x20242c,
    roughness: 0.72,
    metalness: 0.10,
  });

  const caliperRedMat = new THREE.MeshStandardMaterial({
    color: 0xd91622,
    roughness: 0.32,
    metalness: 0.45,
  });

  const grilleHoneycombMat = new THREE.MeshStandardMaterial({
    map: grilleHoneycombTex,
    roughness: 0.45,
    metalness: 0.45,
  });

  const fordOvalMat = new THREE.MeshBasicMaterial({
    map: fordOvalTex,
    transparent: true,
  });

  const bedside4x4Mat = new THREE.MeshBasicMaterial({
    map: bedside4x4Tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  const licensePlateMat = new THREE.MeshStandardMaterial({
    map: licensePlateTex,
    roughness: 0.35,
    metalness: 0.15,
  });

  const headlightDrlMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: new THREE.Color(0xfff5e0),
    emissiveIntensity: 2.3,
    roughness: 0.08,
    toneMapped: false,
  });

  const amberMarkerMat = new THREE.MeshStandardMaterial({
    color: 0xffaa22,
    emissive: new THREE.Color(0xff8800),
    emissiveIntensity: 1.65,
    roughness: 0.12,
    toneMapped: false,
  });

  const taillightLedMat = new THREE.MeshStandardMaterial({
    color: 0xff0818,
    emissive: new THREE.Color(0xff0018),
    emissiveIntensity: 1.65,
    roughness: 0.08,
    toneMapped: false,
  });

  const mirrorGlassMat = new THREE.MeshStandardMaterial({
    color: 0x9eb2cc,
    roughness: 0.05,
    metalness: 0.95,
    envMapIntensity: 1.6,
  });

  // -------------------------------------------------------------------------
  // 2. SOFT MULTI-LAYERED CONTACT SHADOW DECAL UNDER CHASSIS & 4 TIRES
  // -------------------------------------------------------------------------
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext('2d');
  sCtx.clearRect(0, 0, 256, 256);

  // Wide ambient penumbra under pickup footprint
  sCtx.save();
  sCtx.translate(128, 128);
  sCtx.scale(0.72, 1.12);
  const penumbraGrad = sCtx.createRadialGradient(0, 0, 14, 0, 0, 112);
  penumbraGrad.addColorStop(0.0, 'rgba(2, 2, 5, 0.92)');
  penumbraGrad.addColorStop(0.50, 'rgba(3, 3, 7, 0.76)');
  penumbraGrad.addColorStop(0.78, 'rgba(5, 5, 10, 0.34)');
  penumbraGrad.addColorStop(1.0, 'rgba(6, 6, 12, 0.0)');
  sCtx.fillStyle = penumbraGrad;
  sCtx.beginPath();
  sCtx.arc(0, 0, 112, 0, Math.PI * 2);
  sCtx.fill();
  sCtx.restore();

  // Deep underbody frame umbra
  sCtx.save();
  sCtx.translate(128, 128);
  sCtx.scale(0.50, 0.96);
  const coreGrad = sCtx.createRadialGradient(0, 0, 10, 0, 0, 96);
  coreGrad.addColorStop(0.0, 'rgba(1, 1, 3, 0.96)');
  coreGrad.addColorStop(0.64, 'rgba(2, 2, 5, 0.86)');
  coreGrad.addColorStop(0.90, 'rgba(4, 4, 8, 0.35)');
  coreGrad.addColorStop(1.0, 'rgba(4, 4, 8, 0.0)');
  sCtx.fillStyle = coreGrad;
  sCtx.beginPath();
  sCtx.arc(0, 0, 96, 0, Math.PI * 2);
  sCtx.fill();
  sCtx.restore();

  // 4 tire contact shadow blobs aligned to F-150 wheel stance
  for (const [wx, wz] of [
    [-0.24, -0.27],
    [+0.24, -0.27],
    [-0.24, +0.25],
    [+0.24, +0.25],
  ]) {
    const cx = 128 + wx * 256;
    const cy = 128 + wz * 256;
    sCtx.save();
    sCtx.translate(cx, cy);
    sCtx.scale(0.75, 1.32);
    const wGrad = sCtx.createRadialGradient(0, 0, 4, 0, 0, 34);
    wGrad.addColorStop(0.0, 'rgba(1, 1, 3, 0.96)');
    wGrad.addColorStop(0.55, 'rgba(2, 2, 5, 0.72)');
    wGrad.addColorStop(1.0, 'rgba(4, 4, 8, 0.0)');
    sCtx.fillStyle = wGrad;
    sCtx.beginPath();
    sCtx.arc(0, 0, 34, 0, Math.PI * 2);
    sCtx.fill();
    sCtx.restore();
  }

  const kartShadowTex = new THREE.CanvasTexture(shadowCanvas);
  const kartShadowQuad = new THREE.Mesh(
    new THREE.PlaneGeometry(0.0155, 0.0265),
    new THREE.MeshBasicMaterial({
      map: kartShadowTex,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -8,
      polygonOffsetUnits: -8,
    })
  );
  kartShadowQuad.rotation.x = -Math.PI / 2;
  kartShadowQuad.position.set(0, 0.00072, 0.0);
  kartShadowQuad.castShadow = false;
  kartShadowQuad.receiveShadow = false;
  kartRoot.add(kartShadowQuad);

  // -------------------------------------------------------------------------
  // 3. STEEL LADDER CHASSIS FRAME, AXLES & UNDERBODY
  // -------------------------------------------------------------------------
  // Twin steel frame rails running front-to-back
  for (const fx of [-0.00205, 0.00205]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.00055, 0.00075, 0.0188),
      matteBlackMat
    );
    rail.position.set(fx, 0.00175, 0.0001);
    truckGroup.add(rail);
  }

  // Front silver aluminum skid / bash plate angled up toward front bumper
  const frontSkidPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.0044, 0.00035, 0.0026),
    silverSkidMat
  );
  frontSkidPlate.position.set(0, 0.00155, 0.0087);
  frontSkidPlate.rotation.x = -0.36;
  truckGroup.add(frontSkidPlate);

  // Rear solid axle tube + differential pumpkin + under-bed spare tire
  const rearAxleTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.00034, 0.00034, 0.0072, 10),
    matteBlackMat
  );
  rearAxleTube.rotation.z = Math.PI / 2;
  rearAxleTube.position.set(0, 0.00205, -0.00595);
  truckGroup.add(rearAxleTube);

  const rearDiff = new THREE.Mesh(
    new THREE.SphereGeometry(0.00068, 12, 10),
    matteBlackMat
  );
  rearDiff.position.set(0, 0.00205, -0.00595);
  truckGroup.add(rearDiff);

  const spareTire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.00165, 0.00165, 0.00095, 16),
    tireSidewallMat
  );
  spareTire.position.set(0, 0.00195, -0.0079);
  truckGroup.add(spareTire);

  // -------------------------------------------------------------------------
  // 4. SCULPTED F-150 LOWER BODY SIDES (EXTRUDED PROFILE WITH WHEEL ARCHES & BELTLINE DIP)
  // -------------------------------------------------------------------------
  const FRONT_AXLE_Z = 0.00645;
  const REAR_AXLE_Z = -0.00595;
  const ARCH_RADIUS = 0.00246;
  const ARCH_CENTER_Y = 0.00205;

  function createF150SideBodyGeometry(depth) {
    const s = new THREE.Shape();
    // Trace in (z, y), then rotateY(-PI/2) maps (z -> +Z, y -> +Y, depth -> -X)
    s.moveTo(-0.00985, 0.00215);
    s.lineTo(REAR_AXLE_Z - ARCH_RADIUS, 0.00195);

    // Rear wheel arch cutout (semicircle from back to front)
    const archSegs = 20;
    for (let i = 0; i <= archSegs; i++) {
      const a = Math.PI - (i / archSegs) * Math.PI;
      const az = REAR_AXLE_Z + Math.cos(a) * ARCH_RADIUS;
      const ay = ARCH_CENTER_Y + Math.sin(a) * ARCH_RADIUS;
      s.lineTo(az, ay);
    }

    // Rocker sill along cab doors
    s.lineTo(FRONT_AXLE_Z - ARCH_RADIUS, 0.00172);

    // Front wheel arch cutout
    for (let i = 0; i <= archSegs; i++) {
      const a = Math.PI - (i / archSegs) * Math.PI;
      const az = FRONT_AXLE_Z + Math.cos(a) * ARCH_RADIUS;
      const ay = ARCH_CENTER_Y + Math.sin(a) * ARCH_RADIUS;
      s.lineTo(az, ay);
    }

    // Front fender lower corner -> nose -> hood crease
    s.lineTo(0.00985, 0.00210);
    s.lineTo(0.00990, 0.00448);
    s.quadraticCurveTo(0.0078, 0.00492, 0.00475, 0.00500);

    // Signature Ford F-150 Front Door Beltline Dip!
    s.lineTo(0.00445, 0.00462);
    s.lineTo(0.00255, 0.00462);
    s.lineTo(0.00188, 0.00496);

    // Rear door & truck bed top rail back to tailgate corner
    s.lineTo(-0.00980, 0.00500);
    s.lineTo(-0.00985, 0.00215);

    const geo = new THREE.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.00018,
      bevelSize: 0.00016,
      bevelSegments: 2,
      curveSegments: 16,
    });
    geo.translate(0, 0, -depth * 0.5);
    geo.rotateY(-Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  }

  const sidePanelGeo = createF150SideBodyGeometry(0.00125);
  for (const sx of [-1, 1]) {
    const sidePanel = new THREE.Mesh(sidePanelGeo, rapidRedMat);
    sidePanel.position.set(sx * 0.00338, 0, 0);
    truckGroup.add(sidePanel);

    // Subtle matte-black lower rocker molding strip between wheels
    const rockerTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.00024, 0.00032, 0.0072),
      matteBlackMat
    );
    rockerTrim.position.set(sx * 0.00412, 0.00185, 0.00025);
    truckGroup.add(rockerTrim);
  }

  // Cab floorpan & front/rear wheel well inner liners (so you never see through the wheel arches!)
  const cabFloor = new THREE.Mesh(
    new THREE.BoxGeometry(0.0066, 0.0007, 0.0068),
    matteBlackMat
  );
  cabFloor.position.set(0, 0.0021, 0.0012);
  truckGroup.add(cabFloor);

  // Dark inner wheel well drums so arches look deep & solid from every angle
  const wheelWellLinerGeo = new THREE.CylinderGeometry(
    ARCH_RADIUS * 0.98,
    ARCH_RADIUS * 0.98,
    0.0021,
    18,
    1,
    false,
    0,
    Math.PI
  );
  wheelWellLinerGeo.rotateZ(Math.PI / 2);
  for (const wz of [FRONT_AXLE_Z, REAR_AXLE_Z]) {
    for (const sx of [-1, 1]) {
      const liner = new THREE.Mesh(wheelWellLinerGeo, matteBlackMat);
      liner.position.set(sx * 0.00325, ARCH_CENTER_Y, wz);
      truckGroup.add(liner);
    }
  }

  // -------------------------------------------------------------------------
  // 5. MUSCULAR FENDER FLARES & CAB-LENGTH RUNNING BOARDS
  // -------------------------------------------------------------------------
  function createFenderFlareGeometry() {
    const s = new THREE.Shape();
    const rIn = ARCH_RADIUS - 0.00008;
    const rOut = ARCH_RADIUS + 0.00036;
    const segs = 22;
    const startA = -0.10;
    const endA = Math.PI + 0.10;
    for (let i = 0; i <= segs; i++) {
      const a = startA + (i / segs) * (endA - startA);
      const px = Math.cos(a) * rOut;
      const py = Math.sin(a) * rOut;
      if (i === 0) s.moveTo(px, py);
      else s.lineTo(px, py);
    }
    for (let i = segs; i >= 0; i--) {
      const a = startA + (i / segs) * (endA - startA);
      s.lineTo(Math.cos(a) * rIn, Math.sin(a) * rIn);
    }
    s.closePath();

    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.00048,
      bevelEnabled: true,
      bevelThickness: 0.00010,
      bevelSize: 0.00009,
      bevelSegments: 2,
    });
    geo.translate(0, 0, -0.00024);
    geo.rotateY(-Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  }

  const flareGeo = createFenderFlareGeometry();
  for (const wz of [FRONT_AXLE_Z, REAR_AXLE_Z]) {
    for (const sx of [-1, 1]) {
      const flare = new THREE.Mesh(flareGeo, matteBlackMat);
      flare.position.set(sx * 0.00412, ARCH_CENTER_Y, wz);
      truckGroup.add(flare);
    }
  }

  // Cab-length running boards / side steps with metallic edge highlight
  for (const sx of [-1, 1]) {
    const stepBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.00072, 0.00024, 0.0066),
      matteBlackMat
    );
    stepBar.position.set(sx * 0.00422, 0.00142, 0.00065);
    truckGroup.add(stepBar);

    const stepTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.00012, 0.00012, 0.0064),
      silverSkidMat
    );
    stepTrim.position.set(sx * 0.00456, 0.00142, 0.00065);
    truckGroup.add(stepTrim);
  }

  // -------------------------------------------------------------------------
  // 6. SCULPTED POWER-DOME HOOD, HONEYCOMB GRILLE, C-CLAMP LED HEADLIGHTS & BUMPER
  // -------------------------------------------------------------------------
  // Main hood deck bridging left and right fenders
  const hoodBase = new THREE.Mesh(
    new THREE.BoxGeometry(0.0058, 0.00072, 0.00515),
    rapidRedMat
  );
  hoodBase.position.set(0, 0.00462, 0.00725);
  hoodBase.rotation.x = 0.082;
  truckGroup.add(hoodBase);

  // Raised Ford F-150 Center Power-Dome Bulge + Twin Sculpted Crease Ribs
  const hoodPowerDome = new THREE.Mesh(
    new THREE.BoxGeometry(0.0034, 0.00032, 0.0046),
    rapidRedMat
  );
  hoodPowerDome.position.set(0, 0.00496, 0.00720);
  hoodPowerDome.rotation.x = 0.086;
  truckGroup.add(hoodPowerDome);

  for (const hx of [-0.0017, 0.0017]) {
    const hoodCrease = new THREE.Mesh(
      new THREE.BoxGeometry(0.00026, 0.00018, 0.0047),
      rapidRedMat
    );
    hoodCrease.position.set(hx, 0.00492, 0.00722);
    hoodCrease.rotation.x = 0.086;
    truckGroup.add(hoodCrease);
  }

  // Matte-black windshield wiper cowl panel
  const cowlPanel = new THREE.Mesh(
    new THREE.BoxGeometry(0.0076, 0.00026, 0.00075),
    matteBlackMat
  );
  cowlPanel.position.set(0, 0.00496, 0.00465);
  cowlPanel.rotation.x = 0.14;
  truckGroup.add(cowlPanel);

  // Front Grille Assembly (bold F-150 twin-bar honeycomb grille + Ford Blue Oval)
  const grilleRecess = new THREE.Mesh(
    new THREE.BoxGeometry(0.0052, 0.00182, 0.00038),
    grilleHoneycombMat
  );
  grilleRecess.position.set(0, 0.00368, 0.00976);
  truckGroup.add(grilleRecess);

  // Grille perimeter frame (top & bottom bezels)
  const grilleTopBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.0054, 0.00024, 0.00044),
    glossBlackMat
  );
  grilleTopBar.position.set(0, 0.00456, 0.00984);
  truckGroup.add(grilleTopBar);

  // Twin bold horizontal F-150 Sport crossbars across grille
  for (const gy of [0.00394, 0.00342]) {
    const crossbar = new THREE.Mesh(
      new THREE.BoxGeometry(0.0055, 0.00022, 0.00032),
      glossBlackMat
    );
    crossbar.position.set(0, gy, 0.00990);
    truckGroup.add(crossbar);
  }

  // Center Ford Blue Oval Emblem
  const frontEmblemBack = new THREE.Mesh(
    new THREE.BoxGeometry(0.00142, 0.00066, 0.00018),
    glossBlackMat
  );
  frontEmblemBack.position.set(0, 0.00368, 0.00998);
  truckGroup.add(frontEmblemBack);

  const frontFordOval = new THREE.Mesh(
    new THREE.PlaneGeometry(0.00136, 0.00062),
    fordOvalMat
  );
  frontFordOval.position.set(0, 0.00368, 0.01009);
  truckGroup.add(frontFordOval);

  // Signature Ford F-150 C-Clamp LED Headlights (Left & Right)
  for (const sx of [-1, 1]) {
    const hlGroup = new THREE.Group();
    hlGroup.position.set(sx * 0.00334, 0.00368, 0.00982);

    // Dark smoked reflector housing
    const hlHousing = new THREE.Mesh(
      new THREE.BoxGeometry(0.00142, 0.00172, 0.00036),
      glossBlackMat
    );
    hlGroup.add(hlHousing);

    // Outer vertical C-clamp LED DRL bar
    const cVert = new THREE.Mesh(
      new THREE.BoxGeometry(0.00018, 0.00158, 0.00018),
      headlightDrlMat
    );
    cVert.position.set(sx * 0.00058, 0, 0.00016);
    hlGroup.add(cVert);

    // Top & bottom horizontal C-clamp arms
    for (const cy of [-0.00072, 0.00072]) {
      const cHoriz = new THREE.Mesh(
        new THREE.BoxGeometry(0.00112, 0.00016, 0.00018),
        headlightDrlMat
      );
      cHoriz.position.set(sx * 0.00012, cy, 0.00016);
      hlGroup.add(cHoriz);
    }

    // Dual stacked LED projector cubes inside C-clamp
    for (const py of [-0.00028, 0.00028]) {
      const proj = new THREE.Mesh(
        new THREE.BoxGeometry(0.00056, 0.00036, 0.00020),
        headlightDrlMat
      );
      proj.position.set(-sx * 0.00012, py, 0.00014);
      hlGroup.add(proj);
    }

    // Amber corner turn/marker LED strip wrapping onto front fender
    const amberSide = new THREE.Mesh(
      new THREE.BoxGeometry(0.00018, 0.00086, 0.00044),
      amberMarkerMat
    );
    amberSide.position.set(sx * 0.00072, -0.0001, -0.00016);
    hlGroup.add(amberSide);

    truckGroup.add(hlGroup);
  }

  // Front Sport Bumper, Intercooler Intake, Fog Lights & Red Tow Hooks
  const frontBumper = new THREE.Mesh(
    new THREE.BoxGeometry(0.00832, 0.00078, 0.00072),
    rapidRedMat
  );
  frontBumper.position.set(0, 0.00232, 0.00996);
  truckGroup.add(frontBumper);

  const frontAirDam = new THREE.Mesh(
    new THREE.BoxGeometry(0.0040, 0.00042, 0.00076),
    matteBlackMat
  );
  frontAirDam.position.set(0, 0.00215, 0.00999);
  truckGroup.add(frontAirDam);

  const frontLowerValance = new THREE.Mesh(
    new THREE.BoxGeometry(0.0079, 0.00036, 0.00055),
    matteBlackMat
  );
  frontLowerValance.position.set(0, 0.00178, 0.00988);
  truckGroup.add(frontLowerValance);

  // Fog lamps & front recovery tow hooks
  for (const sx of [-1, 1]) {
    const fogLamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.00082, 0.00034, 0.00016),
      headlightDrlMat
    );
    fogLamp.position.set(sx * 0.00305, 0.00230, 0.01028);
    truckGroup.add(fogLamp);

    const towHook = new THREE.Mesh(
      new THREE.TorusGeometry(0.00024, 0.00008, 6, 12),
      rapidRedMat
    );
    towHook.rotation.y = Math.PI / 2;
    towHook.position.set(sx * 0.00175, 0.00182, 0.01022);
    truckGroup.add(towHook);
  }

  // -------------------------------------------------------------------------
  // 7. TAPERED SUPERCREW CAB GREENHOUSE, PILLARS, ROOF & INTERIOR
  // -------------------------------------------------------------------------
  // Front Windshield (angled from cowl z=0.00475, y=0.00496 up to roof z=0.00245, y=0.00742)
  const wsBottomZ = 0.00472;
  const wsBottomY = 0.00496;
  const wsTopZ = 0.00248;
  const wsTopY = 0.00742;
  const wsDz = wsBottomZ - wsTopZ;
  const wsDy = wsTopY - wsBottomY;
  const wsLen = Math.hypot(wsDz, wsDy);
  const wsAngle = Math.atan2(wsDz, wsDy); // angle from vertical

  // Windshield glass plane (trapezoidal taper via custom geometry)
  function createTrapezoidGlass(wBottom, wTop, height) {
    const geo = new THREE.BufferGeometry();
    const hb = wBottom * 0.5;
    const ht = wTop * 0.5;
    const hh = height * 0.5;
    const verts = new Float32Array([
      -hb, -hh, 0,
       hb, -hh, 0,
       ht,  hh, 0,
      -ht,  hh, 0,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.computeVertexNormals();
    return geo;
  }

  const windshieldMesh = new THREE.Mesh(
    createTrapezoidGlass(0.0073, 0.0063, wsLen),
    tintedGlassMat
  );
  windshieldMesh.position.set(0, (wsBottomY + wsTopY) * 0.5, (wsBottomZ + wsTopZ) * 0.5);
  windshieldMesh.rotation.x = -wsAngle;
  truckGroup.add(windshieldMesh);

  // Sculpted A-Pillars (Left & Right, angling inward with tumblehome)
  for (const sx of [-1, 1]) {
    const aPillar = new THREE.Mesh(
      new THREE.BoxGeometry(0.00046, wsLen + 0.00018, 0.00048),
      rapidRedMat
    );
    aPillar.position.set(sx * 0.00356, (wsBottomY + wsTopY) * 0.5, (wsBottomZ + wsTopZ) * 0.5);
    aPillar.rotation.x = -wsAngle;
    aPillar.rotation.z = sx * 0.165;
    truckGroup.add(aPillar);
  }

  // Cab Roof (gently crowned + black roof ditch moldings + shark-fin antenna)
  const cabRoofMain = new THREE.Mesh(
    new THREE.BoxGeometry(0.0068, 0.00038, 0.00465),
    rapidRedMat
  );
  cabRoofMain.position.set(0, 0.00740, 0.00022);
  truckGroup.add(cabRoofMain);

  const cabRoofCrown = new THREE.Mesh(
    new THREE.BoxGeometry(0.0052, 0.00022, 0.0044),
    rapidRedMat
  );
  cabRoofCrown.position.set(0, 0.00756, 0.00022);
  truckGroup.add(cabRoofCrown);

  for (const rx of [-0.00295, 0.00295]) {
    const roofDitch = new THREE.Mesh(
      new THREE.BoxGeometry(0.00022, 0.00012, 0.00455),
      matteBlackMat
    );
    roofDitch.position.set(rx, 0.00758, 0.00022);
    truckGroup.add(roofDitch);
  }

  // Shark-fin satellite antenna at rear of cab roof
  const antenna = new THREE.Mesh(
    new THREE.ConeGeometry(0.00028, 0.00058, 4),
    glossBlackMat
  );
  antenna.rotation.y = Math.PI / 4;
  antenna.rotation.x = -0.35;
  antenna.scale.set(0.55, 1.0, 1.45);
  antenna.position.set(0, 0.00782, -0.00145);
  truckGroup.add(antenna);

  // Rear Cab Bulkhead Wall, Rear C-Pillars & Sliding Rear Window
  const rearBulkhead = new THREE.Mesh(
    new THREE.BoxGeometry(0.0077, 0.0029, 0.00065),
    rapidRedMat
  );
  rearBulkhead.position.set(0, 0.00365, -0.00192);
  truckGroup.add(rearBulkhead);

  // Upper rear cab wall framing the rear window
  for (const sx of [-1, 1]) {
    const cPillar = new THREE.Mesh(
      new THREE.BoxGeometry(0.00088, 0.00255, 0.00068),
      rapidRedMat
    );
    cPillar.position.set(sx * 0.00328, 0.00615, -0.00182);
    cPillar.rotation.z = sx * 0.165;
    truckGroup.add(cPillar);
  }

  // Rear window black frame & dark tinted glass + center sliding frame
  const rearWindowFrame = new THREE.Mesh(
    new THREE.BoxGeometry(0.0056, 0.00198, 0.00032),
    matteBlackMat
  );
  rearWindowFrame.position.set(0, 0.00615, -0.00192);
  truckGroup.add(rearWindowFrame);

  const rearWindowGlass = new THREE.Mesh(
    new THREE.BoxGeometry(0.0051, 0.00170, 0.00036),
    tintedGlassMat
  );
  rearWindowGlass.position.set(0, 0.00615, -0.00194);
  truckGroup.add(rearWindowGlass);

  // Sliding glass vertical divider lines
  for (const wx of [-0.00085, 0.00085]) {
    const sliderBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.00012, 0.00172, 0.00040),
      matteBlackMat
    );
    sliderBar.position.set(wx, 0.00615, -0.00195);
    truckGroup.add(sliderBar);
  }

  // Cab Roof High-Mount LED Third Brake Light + Dual White Bed Cargo Lamps
  const chmslHousing = new THREE.Mesh(
    new THREE.BoxGeometry(0.0017, 0.00028, 0.00024),
    matteBlackMat
  );
  chmslHousing.position.set(0, 0.00734, -0.00208);
  truckGroup.add(chmslHousing);

  const chmslRedLed = new THREE.Mesh(
    new THREE.BoxGeometry(0.00072, 0.00018, 0.00026),
    taillightLedMat
  );
  chmslRedLed.position.set(0, 0.00734, -0.00210);
  truckGroup.add(chmslRedLed);

  for (const cx of [-0.00056, 0.00056]) {
    const cargoLamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.00034, 0.00016, 0.00025),
      headlightDrlMat
    );
    cargoLamp.position.set(cx, 0.00734, -0.00210);
    truckGroup.add(cargoLamp);
  }

  // Side Cab Windows (Tapered inward with tumblehome, including front door dip!) + Gloss-Black B-Pillar
  function createSideGlassShape() {
    const s = new THREE.Shape();
    s.moveTo(-0.00165, 0.00496);
    s.lineTo(0.00188, 0.00496);
    s.lineTo(0.00255, 0.00462);
    s.lineTo(0.00440, 0.00462);
    s.lineTo(0.00235, 0.00728);
    s.lineTo(-0.00165, 0.00728);
    s.closePath();
    const geo = new THREE.ShapeGeometry(s);
    geo.rotateY(-Math.PI / 2);
    return geo;
  }

  const sideGlassGeo = createSideGlassShape();
  for (const sx of [-1, 1]) {
    // Tinted side window glass tilted inward (tumblehome ~9.5°)
    const sideGlass = new THREE.Mesh(sideGlassGeo, tintedGlassMat);
    sideGlass.material = tintedGlassMat.clone();
    sideGlass.material.side = THREE.DoubleSide;
    sideGlass.position.set(sx * 0.00385, 0, 0);
    sideGlass.rotation.z = sx * 0.165;
    // Pivot around beltline Y = 0.00496 by shifting geometry vertices
    sideGlass.geometry = sideGlassGeo.clone();
    sideGlass.geometry.translate(0, -0.00496, 0);
    sideGlass.position.set(sx * 0.00388, 0.00496, 0);
    truckGroup.add(sideGlass);

    // Gloss-Black B-Pillar separating Front & Rear SuperCrew doors
    const bPillar = new THREE.Mesh(
      new THREE.BoxGeometry(0.00022, 0.00248, 0.00066),
      glossBlackMat
    );
    bPillar.position.set(sx * 0.00370, 0.00616, 0.00065);
    bPillar.rotation.z = sx * 0.165;
    truckGroup.add(bPillar);

    // Lower matte-black window belt weatherstrip
    const beltStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.00018, 0.00014, 0.0037),
      matteBlackMat
    );
    beltStrip.position.set(sx * 0.00394, 0.00498, 0.00015);
    truckGroup.add(beltStrip);
  }

  // Cab Interior (Bucket Seats, Dashboard, Infotainment Glow, Driver & Steering Wheel)
  const dashboard = new THREE.Mesh(
    new THREE.BoxGeometry(0.0064, 0.0013, 0.00135),
    interiorMat
  );
  dashboard.position.set(0, 0.00405, 0.00355);
  truckGroup.add(dashboard);

  const syncScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.0011, 0.00075),
    new THREE.MeshBasicMaterial({ color: 0x2a88ff })
  );
  syncScreen.rotation.y = Math.PI;
  syncScreen.position.set(0, 0.00445, 0.00286);
  truckGroup.add(syncScreen);

  for (const bx of [-0.00165, 0.00165]) {
    // Front bucket seat + headrest
    const seatBack = new THREE.Mesh(
      new THREE.BoxGeometry(0.00185, 0.0024, 0.00065),
      interiorMat
    );
    seatBack.position.set(bx, 0.00435, 0.00085);
    seatBack.rotation.x = -0.18;
    truckGroup.add(seatBack);

    const headrest = new THREE.Mesh(
      new THREE.BoxGeometry(0.00105, 0.00082, 0.00048),
      interiorMat
    );
    headrest.position.set(bx, 0.00585, 0.00058);
    truckGroup.add(headrest);

    // Rear bench headrest
    const rearHeadrest = new THREE.Mesh(
      new THREE.BoxGeometry(0.0011, 0.00072, 0.00044),
      interiorMat
    );
    rearHeadrest.position.set(bx, 0.00575, -0.00125);
    truckGroup.add(rearHeadrest);
  }

  // Left-side steering wheel (rotates with steerAngle!)
  const steeringWheel = new THREE.Mesh(
    new THREE.TorusGeometry(0.00078, 0.00014, 8, 16),
    matteBlackMat
  );
  steeringWheel.position.set(0.00165, 0.00468, 0.00265);
  steeringWheel.rotation.x = -0.45;
  truckGroup.add(steeringWheel);

  // -------------------------------------------------------------------------
  // 8. DOOR HANDLES & SIDE-VIEW MIRRORS
  // -------------------------------------------------------------------------
  for (const sx of [-1, 1]) {
    // Sculpted side-view mirrors on front door corners
    const mirrorArm = new THREE.Mesh(
      new THREE.BoxGeometry(0.00055, 0.00024, 0.00032),
      matteBlackMat
    );
    mirrorArm.position.set(sx * 0.00412, 0.00488, 0.00335);
    truckGroup.add(mirrorArm);

    const mirrorHousing = new THREE.Mesh(
      new THREE.BoxGeometry(0.00092, 0.00074, 0.00048),
      matteBlackMat
    );
    mirrorHousing.position.set(sx * 0.00462, 0.00508, 0.00332);
    truckGroup.add(mirrorHousing);

    const mirrorCap = new THREE.Mesh(
      new THREE.BoxGeometry(0.00090, 0.00072, 0.00016),
      rapidRedMat
    );
    mirrorCap.position.set(sx * 0.00462, 0.00509, 0.00352);
    truckGroup.add(mirrorCap);

    const mirrorFace = new THREE.Mesh(
      new THREE.PlaneGeometry(0.00076, 0.00058),
      mirrorGlassMat
    );
    mirrorFace.rotation.y = Math.PI;
    mirrorFace.position.set(sx * 0.00462, 0.00508, 0.00306);
    truckGroup.add(mirrorFace);

    // Front & rear door handles
    for (const hz of [0.00145, -0.00085]) {
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.00022, 0.00022, 0.00068),
        matteBlackMat
      );
      handle.position.set(sx * 0.00412, 0.00422, hz);
      truckGroup.add(handle);
    }

    // Rear quarter panel "4x4" off-road bedside graphic
    const decal4x4 = new THREE.Mesh(
      new THREE.PlaneGeometry(0.0020, 0.0010),
      bedside4x4Mat
    );
    decal4x4.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    decal4x4.position.set(sx * 0.00419, 0.00438, -0.0074);
    truckGroup.add(decal4x4);
  }

  // -------------------------------------------------------------------------
  // 9. OPEN SPRAY-IN PICKUP BED, BED RAIL CAPS, TAILGATE & C-CLAMP TAILLIGHTS
  // -------------------------------------------------------------------------
  // Textured spray-in bedliner floor + longitudinal bed floor ribs
  const bedFloor = new THREE.Mesh(
    new THREE.BoxGeometry(0.0058, 0.00055, 0.0075),
    bedlinerMat
  );
  bedFloor.position.set(0, 0.00265, -0.00585);
  truckGroup.add(bedFloor);

  for (let r = -3; r <= 3; r++) {
    const bedRib = new THREE.Mesh(
      new THREE.BoxGeometry(0.00018, 0.00014, 0.0072),
      bedlinerMat
    );
    bedRib.position.set(r * 0.00068, 0.00296, -0.00585);
    truckGroup.add(bedRib);
  }

  // Inner bedliner side walls + front bulkhead liner + wheelhouse tubs
  const bedFrontLiner = new THREE.Mesh(
    new THREE.BoxGeometry(0.0057, 0.00205, 0.00028),
    bedlinerMat
  );
  bedFrontLiner.position.set(0, 0.00388, -0.00225);
  truckGroup.add(bedFrontLiner);

  for (const sx of [-1, 1]) {
    const bedSideLiner = new THREE.Mesh(
      new THREE.BoxGeometry(0.00024, 0.00205, 0.0075),
      bedlinerMat
    );
    bedSideLiner.position.set(sx * 0.00278, 0.00388, -0.00585);
    truckGroup.add(bedSideLiner);

    // Inner bed wheelhouse hump
    const wheelTub = new THREE.Mesh(
      new THREE.BoxGeometry(0.00072, 0.00105, 0.0034),
      bedlinerMat
    );
    wheelTub.position.set(sx * 0.00238, 0.00338, REAR_AXLE_Z);
    truckGroup.add(wheelTub);

    // Matte-black bed rail top caps
    const bedRailCap = new THREE.Mesh(
      new THREE.BoxGeometry(0.00138, 0.00022, 0.00772),
      matteBlackMat
    );
    bedRailCap.position.set(sx * 0.00338, 0.00508, -0.00592);
    truckGroup.add(bedRailCap);
  }

  // -------------------------------------------------------------------------
  // 9b. TRUCK BED CARGO: METAL OIL DRUMS NEXT TO CAB + LIGHT YELLOW PUDDING BAGS
  // -------------------------------------------------------------------------
  const drumBodyMat = new THREE.MeshStandardMaterial({
    color: 0x354454,
    roughness: 0.36,
    metalness: 0.72,
    envMapIntensity: 1.25,
  });
  attachTruckReadabilityRimShader(drumBodyMat, 'f150_drum_mat_v1', 0.22, 0.28, 0.22);

  const drumBandMat = new THREE.MeshStandardMaterial({
    color: 0xc89a28,
    roughness: 0.38,
    metalness: 0.55,
  });

  // Two ribbed 55-gallon metal oil drums strapped upright right behind the cab
  for (const dx of [-0.00118, 0.00118]) {
    const drumGroup = new THREE.Group();
    drumGroup.position.set(dx, 0.00402, -0.00342);

    const drumCylinder = new THREE.Mesh(
      new THREE.CylinderGeometry(0.00102, 0.00102, 0.00235, 16),
      drumBodyMat
    );
    drumGroup.add(drumCylinder);

    // Top & bottom chime rims + two middle rolling ribs
    for (const ry of [-0.00112, -0.00038, 0.00038, 0.00112]) {
      const rib = new THREE.Mesh(
        new THREE.TorusGeometry(0.00103, 0.000055, 6, 16),
        ry === 0.00038 || ry === -0.00038 ? drumBandMat : chromeMat
      );
      rib.rotation.x = Math.PI / 2;
      rib.position.y = ry;
      drumGroup.add(rib);
    }

    // Bung cap on drum lid
    const bung = new THREE.Mesh(
      new THREE.CylinderGeometry(0.00014, 0.00014, 0.00012, 8),
      chromeMat
    );
    bung.position.set(0.00035, 0.0012, 0.00025);
    drumGroup.add(bung);

    truckGroup.add(drumGroup);
  }

  // Clear translucent ziplock plastic bags half-filled with light yellow pudding filling rest of bed
  const bagPlasticMat = new THREE.MeshStandardMaterial({
    color: 0xf4f9ff,
    roughness: 0.14,
    metalness: 0.10,
    transparent: true,
    opacity: 0.44,
    envMapIntensity: 1.5,
  });
  const bagZipSealMat = new THREE.MeshBasicMaterial({ color: 0x2a88ff });
  const puddingFillMat = new THREE.MeshStandardMaterial({
    color: 0xf6e37c,
    emissive: new THREE.Color(0x6e5c14),
    emissiveIntensity: 0.35,
    roughness: 0.35,
    metalness: 0.04,
  });

  const bedPuddingBagsGroup = new THREE.Group();
  bedPuddingBagsGroup.name = 'TruckBedPuddingBags';
  truckGroup.add(bedPuddingBagsGroup);

  const bedBagMeshes = [];
  const bagSlots = [
    [-0.0014, 0.00335, -0.0054, 0.12],
    [0.0, 0.00338, -0.0053, -0.08],
    [0.0014, 0.00335, -0.0055, 0.22],
    [-0.0013, 0.00336, -0.0069, -0.18],
    [0.0001, 0.00338, -0.0068, 0.06],
    [0.00135, 0.00336, -0.0070, -0.12],
    [-0.0012, 0.00335, -0.0083, 0.15],
    [0.0001, 0.00338, -0.0082, -0.25],
    [0.00125, 0.00335, -0.0084, 0.10],
    // Upper layer stacked visibly above bed rail height
    [-0.00085, 0.00422, -0.0058, 0.28],
    [0.00085, 0.00422, -0.0059, -0.22],
    [-0.00075, 0.00422, -0.0075, -0.14],
    [0.00080, 0.00422, -0.0076, 0.20],
    [0.0, 0.00492, -0.0067, 0.04],
  ];

  for (const [bx, by, bz, rotY] of bagSlots) {
    const bag = new THREE.Group();
    bag.position.set(bx, by, bz);
    bag.rotation.set((Math.random() - 0.5) * 0.18, rotY, (Math.random() - 0.5) * 0.18);

    // Lower half filled with light yellow pudding
    const puddingBlob = new THREE.Mesh(
      new THREE.BoxGeometry(0.00112, 0.00052, 0.00118),
      puddingFillMat
    );
    puddingBlob.position.y = -0.00012;
    bag.add(puddingBlob);

    // Clear ziplock pouch envelope
    const pouch = new THREE.Mesh(
      new THREE.BoxGeometry(0.00122, 0.00095, 0.00128),
      bagPlasticMat
    );
    pouch.position.y = 0.00008;
    bag.add(pouch);

    // Crisp blue zip-seal strip along top of bag
    const zipStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.00124, 0.00009, 0.00010),
      bagZipSealMat
    );
    zipStrip.position.set(0, 0.00055, 0.00056);
    bag.add(zipStrip);

    bedPuddingBagsGroup.add(bag);
    bedBagMeshes.push(bag);
  }

  function setBedBagRatio(ratio) {
    const clamped = THREE.MathUtils.clamp(ratio, 0, 1);
    const visibleCount = Math.ceil(clamped * bedBagMeshes.length);
    for (let i = 0; i < bedBagMeshes.length; i++) {
      bedBagMeshes[i].visible = i < visibleCount;
    }
  }

  // Sculpted Red Tailgate with F-150 & Ford Blue Oval Texture + Black Spoiler Cap + Handle
  const tailgateInner = new THREE.Mesh(
    new THREE.BoxGeometry(0.0057, 0.00232, 0.00052),
    bedlinerMat
  );
  tailgateInner.position.set(0, 0.00376, -0.00956);
  truckGroup.add(tailgateInner);

  const tailgateOuter = new THREE.Mesh(
    new THREE.BoxGeometry(0.00575, 0.00235, 0.00024),
    [
      rapidRedMat,
      rapidRedMat,
      rapidRedMat,
      rapidRedMat,
      rapidRedMat,
      tailgateMat, // -Z rear-facing face!
    ]
  );
  tailgateOuter.position.set(0, 0.00376, -0.00976);
  truckGroup.add(tailgateOuter);

  const tailgateCap = new THREE.Mesh(
    new THREE.BoxGeometry(0.00585, 0.00026, 0.00076),
    matteBlackMat
  );
  tailgateCap.position.set(0, 0.00504, -0.00962);
  truckGroup.add(tailgateCap);

  const tailgateHandle = new THREE.Mesh(
    new THREE.BoxGeometry(0.00112, 0.00024, 0.00022),
    matteBlackMat
  );
  tailgateHandle.position.set(0, 0.00448, -0.00988);
  truckGroup.add(tailgateHandle);

  const reverseLightMat = new THREE.MeshBasicMaterial({ color: 0xf4faff });
  const reverseLightMeshes = [];

  // Signature F-150 Rear C-Clamp Ruby-Red LED Taillights (Left & Right)
  for (const sx of [-1, 1]) {
    const tlGroup = new THREE.Group();
    tlGroup.position.set(sx * 0.00342, 0.00378, -0.00974);

    // Smoked outer housing
    const tlHousing = new THREE.Mesh(
      new THREE.BoxGeometry(0.00118, 0.00215, 0.00046),
      glossBlackMat
    );
    tlGroup.add(tlHousing);

    // Outer C-clamp LED ruby-red light blade (vertical spine + top & bottom arms)
    const cSpine = new THREE.Mesh(
      new THREE.BoxGeometry(0.00022, 0.00192, 0.00018),
      taillightLedMat
    );
    cSpine.position.set(sx * 0.00042, 0, -0.00020);
    tlGroup.add(cSpine);

    for (const ty of [-0.00086, 0.00086]) {
      const cArm = new THREE.Mesh(
        new THREE.BoxGeometry(0.00098, 0.00022, 0.00018),
        taillightLedMat
      );
      cArm.position.set(sx * 0.00004, ty, -0.00020);
      tlGroup.add(cArm);
    }

    // Inner stacked ruby brake light bars
    for (const py of [-0.00032, 0.00032]) {
      const innerBar = new THREE.Mesh(
        new THREE.BoxGeometry(0.00052, 0.00036, 0.00016),
        taillightLedMat
      );
      innerBar.position.set(-sx * 0.00010, py, -0.00018);
      tlGroup.add(innerBar);
    }

    // Center white backup reverse lamp (lights up in reverse!)
    const revLamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.00052, 0.00024, 0.00018),
      reverseLightMat
    );
    revLamp.position.set(-sx * 0.00010, 0.0, -0.00022);
    revLamp.visible = false;
    tlGroup.add(revLamp);
    reverseLightMeshes.push(revLamp);

    truckGroup.add(tlGroup);
  }

  // Rear Step Bumper, Corner Step Pads, License Plate & Dual Sport Exhausts
  const rearBumperCenter = new THREE.Mesh(
    new THREE.BoxGeometry(0.00836, 0.00072, 0.00072),
    gunmetalMat
  );
  rearBumperCenter.position.set(0, 0.00212, -0.01002);
  truckGroup.add(rearBumperCenter);

  // Bumper top textured step pad + corner bumper pads
  const rearStepPad = new THREE.Mesh(
    new THREE.BoxGeometry(0.0079, 0.00016, 0.00055),
    matteBlackMat
  );
  rearStepPad.position.set(0, 0.00250, -0.01002);
  truckGroup.add(rearStepPad);

  // License plate in center bumper recess
  const rearPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.00205, 0.00056, 0.00010),
    licensePlateMat
  );
  rearPlate.rotation.y = Math.PI;
  rearPlate.position.set(0, 0.00208, -0.01038);
  truckGroup.add(rearPlate);

  // Twin Chrome Sport Exhaust Tips + Mach-Diamond Volumetric Flame Plumes
  function createExhaustFlameMaterial(pipePhase) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0.0 },
        uIntensity: { value: 1.0 },
        uPhase: { value: pipePhase },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uPhase;
        varying float vPlumeU;
        varying float vRadialR;
        varying vec3 vLocalPos;
        varying vec3 vViewNormal;
        varying vec3 vViewPos;
        void main() {
          float u = clamp(-position.z / 0.0052, 0.0, 1.0);
          vPlumeU = u;
          vRadialR = clamp(length(position.xy) / 0.00078, 0.0, 1.0);
          vLocalPos = position;

          float flutter = u * u * 0.00022;
          vec3 displaced = position;
          displaced.x += sin(u * 18.0 - uTime * 48.0 + uPhase) * flutter;
          displaced.y += cos(u * 15.0 - uTime * 42.0 + uPhase * 1.7) * flutter * 0.85;

          vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
          vViewPos = -mvPos.xyz;
          vViewNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uIntensity;
        uniform float uPhase;
        varying float vPlumeU;
        varying float vRadialR;
        varying vec3 vLocalPos;
        varying vec3 vViewNormal;
        varying vec3 vViewPos;
        void main() {
          float u = clamp(vPlumeU, 0.0, 1.0);
          vec3 viewDir = normalize(vViewPos);
          float ndotv = abs(dot(normalize(vViewNormal), viewDir));
          float viewWeight = 0.58 + 0.42 * sqrt(clamp(ndotv, 0.0, 1.0));
          float radialCore = exp(-vRadialR * vRadialR * (2.1 + u * 2.4));
          float radialMask = radialCore * viewWeight;

          float angle = atan(vLocalPos.y, vLocalPos.x);
          float turb1 = sin(u * 22.0 - uTime * 56.0 + angle * 2.0 + uPhase);
          float turb2 = cos(u * 35.0 - uTime * 74.0 - angle * 3.0 + uPhase * 1.3);
          float turbulence = 0.82 + 0.18 * (turb1 * 0.6 + turb2 * 0.4);

          float machWave = max(0.0, cos(u * 15.5 - uTime * 34.0 + uPhase * 0.5));
          float machDiamond = pow(machWave, 3.2) * smoothstep(0.85, 0.04, u) * exp(-vRadialR * vRadialR * 3.6);

          float tipCut = clamp(1.0 - u + (turb1 * 0.11 + turb2 * 0.07) * u, 0.0, 1.0);
          float axialEnv = (0.35 + 0.65 * smoothstep(0.0, 0.08, u)) * pow(tipCut, 1.45);

          vec3 butaneBlue = vec3(0.32, 0.76, 1.35);
          vec3 whiteHot = vec3(1.55, 1.38, 0.96);
          vec3 goldenAmber = vec3(1.45, 0.68, 0.12);
          vec3 fieryCrimson = vec3(1.25, 0.22, 0.02);

          vec3 baseCol = mix(butaneBlue, goldenAmber, smoothstep(0.04, 0.34, u));
          baseCol = mix(baseCol, fieryCrimson, smoothstep(0.38, 0.86, u));
          float coreHotness = clamp(radialCore * (1.0 - u * 0.52) + machDiamond * 0.90, 0.0, 1.0);
          vec3 flameRgb = mix(baseCol, whiteHot, pow(coreHotness, 1.35));

          float alpha = clamp(axialEnv * radialMask * turbulence * uIntensity * 1.45, 0.0, 1.0);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(flameRgb * alpha * 1.35, alpha);
        }
      `,
    });
  }

  function buildExhaustJetGeometry() {
    const outerCone = new THREE.CylinderGeometry(0.00068, 0.00020, 0.0052, 16, 8, true);
    outerCone.rotateX(Math.PI / 2);
    outerCone.translate(0, 0, -0.0026);

    const innerCore = new THREE.CylinderGeometry(0.00044, 0.00012, 0.0040, 14, 6, true);
    innerCore.rotateX(Math.PI / 2);
    innerCore.translate(0, 0, -0.0020);

    const finA = new THREE.PlaneGeometry(0.00135, 0.0050, 1, 6);
    finA.rotateX(Math.PI / 2);
    finA.rotateZ(0.66);
    finA.translate(0, 0, -0.0025);

    const finB = new THREE.PlaneGeometry(0.00135, 0.0050, 1, 6);
    finB.rotateX(Math.PI / 2);
    finB.rotateZ(-0.66);
    finB.translate(0, 0, -0.0025);

    const nozzleDisc = new THREE.CircleGeometry(0.00070, 16);
    nozzleDisc.rotateY(Math.PI);
    nozzleDisc.translate(0, 0, -0.00025);

    return { outerCone, innerCore, finA, finB, nozzleDisc };
  }
  const sharedJetGeos = buildExhaustJetGeometry();

  const flameCones = [];
  for (let i = 0; i < 2; i++) {
    const ex = i === 0 ? -0.00225 : 0.00225;
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.00044, 0.00048, 0.0022, 14),
      chromeMat
    );
    pipe.rotation.x = Math.PI / 2 + 0.05;
    pipe.position.set(ex, 0.00148, -0.00945);
    truckGroup.add(pipe);

    // Dark recessed exhaust bore inside chrome tip
    const bore = new THREE.Mesh(
      new THREE.CircleGeometry(0.00036, 12),
      glossBlackMat
    );
    bore.rotation.y = Math.PI;
    bore.position.set(ex, 0.00146, -0.01056);
    truckGroup.add(bore);

    const plumeGroup = new THREE.Group();
    plumeGroup.position.set(ex, 0.00146, -0.01055);
    plumeGroup.rotation.x = 0.06;
    plumeGroup.visible = false;

    const jetMat = createExhaustFlameMaterial(i * 2.15);
    for (const geo of [
      sharedJetGeos.outerCone,
      sharedJetGeos.innerCore,
      sharedJetGeos.finA,
      sharedJetGeos.finB,
      sharedJetGeos.nozzleDisc,
    ]) {
      const m = new THREE.Mesh(geo, jetMat);
      m.frustumCulled = false;
      plumeGroup.add(m);
    }

    plumeGroup.userData.jetMat = jetMat;
    plumeGroup.userData.pipeIndex = i;
    chassisGroup.add(plumeGroup);
    flameCones.push(plumeGroup);
  }

  // Soft additive ruby-red tail-light optical glow halo planes aligned to F-150 C-clamp taillights
  const tailGlowCanvas = document.createElement('canvas');
  tailGlowCanvas.width = 128;
  tailGlowCanvas.height = 128;
  const tgCtx = tailGlowCanvas.getContext('2d');
  const tgGrad = tgCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  tgGrad.addColorStop(0.0, 'rgba(255, 10, 34, 0.88)');
  tgGrad.addColorStop(0.32, 'rgba(255, 0, 24, 0.56)');
  tgGrad.addColorStop(0.68, 'rgba(220, 0, 18, 0.20)');
  tgGrad.addColorStop(1.0, 'rgba(180, 0, 12, 0.0)');
  tgCtx.fillStyle = tgGrad;
  tgCtx.fillRect(0, 0, 128, 128);
  const tailGlowTex = new THREE.CanvasTexture(tailGlowCanvas);

  const tailGlowGeo = new THREE.PlaneGeometry(0.0028, 0.0038);
  const tailGlowMat = new THREE.MeshBasicMaterial({
    map: tailGlowTex,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const tailLightGlowPlanes = [];
  for (const tx of [-0.00342, 0.00342]) {
    const tailGlowPlane = new THREE.Mesh(tailGlowGeo, tailGlowMat);
    tailGlowPlane.position.set(tx, 0.00378, -0.01005);
    tailGlowPlane.rotation.y = Math.PI;
    tailGlowPlane.castShadow = false;
    tailGlowPlane.receiveShadow = false;
    chassisGroup.add(tailGlowPlane);
    tailLightGlowPlanes.push(tailGlowPlane);
  }

  // Warm flickering fire light under rear exhaust/tires when sparks emit
  const sparkFireLight = new THREE.PointLight(0xff6818, 0.0, 0.045, 0.0);
  sparkFireLight.position.set(0, 0.0026, -0.0102);
  chassisGroup.add(sparkFireLight);

  let fireLightMultiplier = 0.12;
  let fireLightPreviewTimer = 0.0;
  function setFireLightMultiplier(val, triggerPreview = true) {
    fireLightMultiplier = Math.max(0.0, Number(val) || 0.0);
    if (triggerPreview) {
      fireLightPreviewTimer = 0.85;
    }
  }

  // -------------------------------------------------------------------------
  // 10. 4 STEERABLE/SPINNING ALL-TERRAIN WHEELS + 6-SPOKE ALLOY RIMS + BRAKE CALIPERS
  // -------------------------------------------------------------------------
  const frontPivots = [];
  const wheelMeshes = [];
  const wheelRecords = []; // { wheelGroup, tireMesh, rimNodes, isFront, sideSign, baseY }

  const TIRE_RADIUS = 0.00205;
  const TIRE_WIDTH = 0.00148;

  function createTruckWheelMesh(sideSign) {
    const wGroup = new THREE.Group();

    // Rugged All-Terrain tire tread cylinder + dark sidewall caps
    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(TIRE_RADIUS, TIRE_RADIUS, TIRE_WIDTH, 24),
      [tireTreadMat, tireSidewallMat, tireSidewallMat]
    );
    tire.rotation.z = Math.PI / 2;
    wGroup.add(tire);

    // Beveled inner rim barrel & brake disc rotor
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(TIRE_RADIUS * 0.62, TIRE_RADIUS * 0.62, TIRE_WIDTH * 1.02, 18),
      glossBlackMat
    );
    barrel.rotation.z = Math.PI / 2;
    wGroup.add(barrel);

    const brakeDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(TIRE_RADIUS * 0.48, TIRE_RADIUS * 0.48, TIRE_WIDTH * 0.45, 16),
      silverSkidMat
    );
    brakeDisc.rotation.z = Math.PI / 2;
    brakeDisc.position.x = -sideSign * 0.00018;
    wGroup.add(brakeDisc);

    // Outer lip ring
    const lipRing = new THREE.Mesh(
      new THREE.TorusGeometry(TIRE_RADIUS * 0.58, 0.00009, 8, 20),
      alloyRimMat
    );
    lipRing.rotation.y = Math.PI / 2;
    lipRing.position.x = sideSign * (TIRE_WIDTH * 0.50);
    wGroup.add(lipRing);

    // 6-spoke machined alloy F-150 wheel face (makes rotation clearly visible!)
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.00014, TIRE_RADIUS * 1.12, 0.00024),
        alloyRimMat
      );
      spoke.rotation.x = a;
      spoke.position.x = sideSign * (TIRE_WIDTH * 0.48);
      wGroup.add(spoke);
    }

    // Center hub cap + chrome lug ring
    const hubCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.00038, 0.00042, 0.00018, 12),
      chromeMat
    );
    hubCap.rotation.z = Math.PI / 2;
    hubCap.position.x = sideSign * (TIRE_WIDTH * 0.52);
    wGroup.add(hubCap);

    const blueCenterDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.00020, 12),
      new THREE.MeshBasicMaterial({ color: 0x003478 })
    );
    blueCenterDot.rotation.y = sideSign > 0 ? Math.PI / 2 : -Math.PI / 2;
    blueCenterDot.position.x = sideSign * (TIRE_WIDTH * 0.59);
    wGroup.add(blueCenterDot);

    wGroup.userData.tireMesh = tire;
    return wGroup;
  }

  // Front Left & Front Right Steerable Wheels + Non-Spinning Red Brake Calipers
  for (const sx of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.00368, TIRE_RADIUS, FRONT_AXLE_Z);

    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(0.00042, 0.00072, 0.00056),
      caliperRedMat
    );
    caliper.position.set(sx * 0.00012, 0.00025, -0.00062);
    pivot.add(caliper);

    const wheel = createTruckWheelMesh(sx);
    pivot.add(wheel);
    truckGroup.add(pivot);
    frontPivots.push(pivot);
    wheelMeshes.push(wheel);
    wheelRecords.push({
      container: pivot,
      wheelGroup: wheel,
      tireMesh: wheel.userData.tireMesh,
      sideSign: sx,
      isFront: true,
      baseY: TIRE_RADIUS,
      popped: false,
    });
  }

  // Rear Left & Rear Right Drive Wheels + Brake Calipers
  for (const sx of [-1, 1]) {
    const wheel = createTruckWheelMesh(sx);
    wheel.position.set(sx * 0.00368, TIRE_RADIUS, REAR_AXLE_Z);
    truckGroup.add(wheel);
    wheelMeshes.push(wheel);
    wheelRecords.push({
      container: wheel,
      wheelGroup: wheel,
      tireMesh: wheel.userData.tireMesh,
      sideSign: sx,
      isFront: false,
      baseY: TIRE_RADIUS,
      popped: false,
    });

    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(0.00042, 0.00068, 0.00052),
      caliperRedMat
    );
    caliper.position.set(sx * 0.00380, TIRE_RADIUS + 0.00022, REAR_AXLE_Z + 0.00062);
    truckGroup.add(caliper);
  }

  // Order of tire blowouts as damage accumulates: RR (3) -> FL (0) -> RL (2) -> FR (1)
  const blowoutOrder = [3, 0, 2, 1];
  let currentPoppedTires = 0;

  function setPoppedTires(poppedCount) {
    const clamped = Math.max(0, Math.min(4, Math.floor(poppedCount || 0)));
    currentPoppedTires = clamped;
    const poppedSet = new Set(blowoutOrder.slice(0, clamped));
    for (let i = 0; i < wheelRecords.length; i++) {
      const rec = wheelRecords[i];
      const isPopped = poppedSet.has(i);
      rec.popped = isPopped;
      if (rec.tireMesh) {
        // Blown tire shreds/flattens down toward the alloy rim!
        rec.tireMesh.scale.set(isPopped ? 0.64 : 1.0, 1.0, isPopped ? 0.64 : 1.0);
      }
      rec.container.position.y = isPopped ? rec.baseY - 0.00046 : rec.baseY;
    }
    // Slight chassis sag when tires blow out
    truckGroup.position.y = -clamped * 0.00011;
  }

  // -------------------------------------------------------------------------
  // 11. TRUCK HIGH-INTENSITY 3D LED HEADLIGHT BEAM
  // -------------------------------------------------------------------------
  const headlightTarget = new THREE.Object3D();
  headlightTarget.position.set(0, -0.012, 0.24);
  chassisGroup.add(headlightTarget);

  const headlight = new THREE.SpotLight(
    0xfff4dc,
    6.5,
    0.95,
    Math.PI * 0.34,
    0.72,
    0.75
  );
  headlight.position.set(0, 0.016, 0.010);
  headlight.target = headlightTarget;
  chassisGroup.add(headlight);

  // -------------------------------------------------------------------------
  // 12. REALISTIC GLOWING FIRE SPARKS EMITTER
  // -------------------------------------------------------------------------
  const sparkCount = 160;
  const sparkPositions = new Float32Array(sparkCount * 3);
  const sparkColors = new Float32Array(sparkCount * 3);
  const sparkLifeAttr = new Float32Array(sparkCount);
  const sparkSizes = new Float32Array(sparkCount);
  const sparkVelocities = [];
  const sparkAges = new Float32Array(sparkCount);
  const sparkMaxAges = new Float32Array(sparkCount);

  for (let i = 0; i < sparkCount; i++) {
    sparkPositions[i * 3 + 1] = -10;
    sparkVelocities.push(new THREE.Vector3());
    sparkAges[i] = 999;
    sparkMaxAges[i] = 0.30;
    sparkLifeAttr[i] = 0.0;
    sparkSizes[i] = 0.65 + Math.random() * 1.15;
    sparkColors[i * 3 + 0] = 1.0;
    sparkColors[i * 3 + 1] = 0.48;
    sparkColors[i * 3 + 2] = 0.08;
  }

  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
  sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkColors, 3));
  sparkGeo.setAttribute('aLife', new THREE.BufferAttribute(sparkLifeAttr, 1));
  sparkGeo.setAttribute('aSize', new THREE.BufferAttribute(sparkSizes, 1));

  const sparkMat = new THREE.ShaderMaterial({
    uniforms: {
      uSparkScale: { value: 0.58 },
      tSceneDepth: { value: null },
      uNearClip: { value: 0.0015 },
      uFarClip: { value: 12.0 },
      uFocus: { value: 0.12 },
      uAperture: { value: 0.0 },
      uMaxBlur: { value: 0.0 },
      uResolution: { value: new THREE.Vector2(1440, 900) },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uSparkScale;
      uniform float uFocus;
      uniform float uAperture;
      uniform float uMaxBlur;
      uniform vec2 uResolution;
      attribute vec3 color;
      attribute float aLife;
      attribute float aSize;
      varying vec3 vColor;
      varying float vLife;
      varying float vViewZ;
      varying float vDofFactor;
      void main() {
        vColor = color;
        vLife = aLife;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewZ = mvPosition.z;
        gl_Position = projectionMatrix * mvPosition;

        float lifeScale = smoothstep(0.0, 0.12, aLife) * (0.38 + 0.62 * pow(aLife, 0.7));
        float basePointSize = clamp((4.8 * uSparkScale * aSize * lifeScale) / max(0.05, -mvPosition.z), 0.0, 16.0);

        float rawFactor = uFocus + mvPosition.z;
        float deadzone = max(0.065, uFocus * 0.28);
        float absDiff = max(0.0, abs(rawFactor) - deadzone);
        float normScale = 1.0 / max(0.22, uFocus * 1.15);
        float cocUv = clamp(absDiff * (0.42 + 0.16 * normScale) * uAperture, 0.0, uMaxBlur);
        float cocPx = cocUv * uResolution.y * 0.50;
        vDofFactor = clamp(cocPx / max(1.0, basePointSize), 0.0, 4.0);

        gl_PointSize = aLife > 0.01 ? clamp(basePointSize + cocPx, 0.0, 26.0) : 0.0;
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <packing>
      uniform sampler2D tSceneDepth;
      uniform float uNearClip;
      uniform float uFarClip;
      uniform vec2 uResolution;
      varying vec3 vColor;
      varying float vLife;
      varying float vViewZ;
      varying float vDofFactor;
      void main() {
        if (vLife <= 0.01) discard;
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        if (d > 0.5) discard;

        vec2 screenUv = gl_FragCoord.xy / max(vec2(1.0), uResolution);
        float rawSceneDepth = texture2D(tSceneDepth, screenUv).x;
        float sceneViewZ = perspectiveDepthToViewZ(rawSceneDepth, uNearClip, uFarClip);
        if (sceneViewZ > vViewZ + 0.0015) discard;

        float blurLerp = clamp(vDofFactor * 0.35, 0.0, 1.0);
        float core = exp(-d * d * mix(34.0, 8.0, blurLerp));
        float midFire = exp(-d * d * mix(10.5, 4.5, blurLerp)) * smoothstep(0.5, 0.08, d);
        float outerHalo = pow(max(0.0, 1.0 - d * 2.0), mix(2.2, 1.3, blurLerp)) * 0.65;

        vec3 deepEmber = vec3(0.92, 0.16, 0.02);
        vec3 midFlame = mix(deepEmber, vColor, clamp(vLife * 1.25, 0.0, 1.0));
        vec3 hotCenter = vec3(1.0, 0.96, 0.82);

        vec3 emberColor = mix(midFlame, hotCenter, clamp(core * 1.2, 0.0, 1.0));
        float energyNorm = 1.0 / (1.0 + vDofFactor * 0.85);
        vec3 finalRgb = emberColor * (1.85 * core + 1.15 * midFire + 0.65 * outerHalo) * energyNorm;

        float alpha = clamp((core * 1.1 + midFire * 0.85 + outerHalo * 0.55) * vLife * energyNorm, 0.0, 1.0);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(finalRgb, alpha);
      }
    `,
  });

  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  sparkPoints.name = 'KartDriftSparks';

  let nextSparkIdx = 0;
  let lastWheelUpdateTime = -1;
  let hadActiveSparks = false;
  let prevSpeedForPitch = 0.0;
  const _worldPos = new THREE.Vector3();
  const _backDir = new THREE.Vector3();
  const _spawnPos = new THREE.Vector3();

  function updateWheels(dt, speed, steerAngle = 0.0) {
    const now = performance.now();
    if (Math.abs(now - lastWheelUpdateTime) < 1e-4) {
      return;
    }
    lastWheelUpdateTime = now;

    const wheelSpinDelta = (speed / TIRE_RADIUS) * dt;
    for (const w of wheelMeshes) {
      w.rotation.x += wheelSpinDelta;
    }

    const targetSteerRad = THREE.MathUtils.clamp(steerAngle, -0.52, 0.52);
    for (const p of frontPivots) {
      p.rotation.y = THREE.MathUtils.lerp(
        p.rotation.y,
        targetSteerRad,
        Math.min(1, dt * 16)
      );
    }
    steeringWheel.rotation.z = targetSteerRad * 1.6;
  }

  function updateKartVisuals(dt, state) {
    const steerAngle =
      state.steerAngle !== undefined
        ? state.steerAngle - (state.driftAngle || 0.0) * 0.35
        : -(state.steerInput || 0.0) * 0.45 - (state.driftAngle || 0.0) * 0.35;

    updateWheels(dt, state.speed, steerAngle);

    // Truck body roll, acceleration squat / brake dive & drift yaw
    const accelApprox = dt > 1e-4 ? (state.speed - prevSpeedForPitch) / dt : 0.0;
    prevSpeedForPitch = state.speed;
    const targetPitch = THREE.MathUtils.clamp(-accelApprox * 0.045, -0.032, 0.032);

    chassisGroup.rotation.y = THREE.MathUtils.lerp(
      chassisGroup.rotation.y,
      state.driftAngle || 0.0,
      Math.min(1, dt * 14)
    );
    chassisGroup.rotation.z = THREE.MathUtils.lerp(
      chassisGroup.rotation.z,
      (state.steerInput || 0.0) * 0.085,
      Math.min(1, dt * 12)
    );
    chassisGroup.rotation.x = THREE.MathUtils.lerp(
      chassisGroup.rotation.x,
      targetPitch,
      Math.min(1, dt * 10)
    );
    const idleBob =
      Math.abs(state.speed) > 0.005 ? Math.sin(performance.now() * 0.055) * 0.00014 : 0.0;
    chassisGroup.position.y = (state.hopHeight || 0.0) + idleBob;

    // Toggle white backup lamps when reversing
    const showRev = Boolean(state.isReversing);
    for (const rl of reverseLightMeshes) {
      rl.visible = showRev;
    }
    if (scannerGroup.visible) {
      scannerBarPivot.rotation.y += dt * 4.2;
    }

    // Volumetric Mach-Diamond Exhaust Flames during boost
    const isBoosting = state.boostActive > 0;
    const tSec = performance.now() * 0.001;

    for (const pGroup of flameCones) {
      pGroup.visible = isBoosting;
      if (!pGroup.visible) continue;
      const pIdx = pGroup.userData.pipeIndex || 0;
      const phase = pIdx * 1.85;
      const crackle =
        0.82 +
        0.18 * Math.sin(tSec * 58.0 + phase) +
        0.12 * Math.cos(tSec * 93.0 - phase * 1.4);
      const rScale = 0.96 + 0.08 * Math.sin(tSec * 44.0 + phase);
      const zScale = Math.max(0.55, 0.88 + 0.28 * crackle);
      pGroup.scale.set(rScale, rScale, zScale);
      if (pGroup.userData.jetMat) {
        pGroup.userData.jetMat.uniforms.uTime.value = tSec;
        pGroup.userData.jetMat.uniforms.uIntensity.value = Math.min(1.35, 0.92 * crackle);
      }
    }

    // Popped tire wobble + rim scraping sparks
    for (let i = 0; i < wheelRecords.length; i++) {
      const rec = wheelRecords[i];
      if (rec.popped && Math.abs(state.speed) > 0.01) {
        rec.wheelGroup.rotation.z = Math.sin(performance.now() * 0.045 + i * 1.9) * 0.14;
      } else {
        rec.wheelGroup.rotation.z = 0;
      }
    }

    // Drift, boost & blown-rim sparks emitted from tires
    const kScale = kartRoot.scale.x || 1.0;
    sparkMat.uniforms.uSparkScale.value = kScale;

    const isEmitting =
      (state.isDrifting ||
        isBoosting ||
        state.curbRumble > 0.2 ||
        currentPoppedTires > 0 ||
        Math.abs(state.steerInput || 0) > 0.32) &&
      Math.abs(state.speed) > 0.03;
    const emitCount = isEmitting ? (currentPoppedTires > 0 ? 8 : 6) : 0;

    if (fireLightPreviewTimer > 0) {
      fireLightPreviewTimer = Math.max(0.0, fireLightPreviewTimer - dt);
    }
    const showFireLight = isEmitting || fireLightPreviewTimer > 0;
    const baseFireIntensity = 0.35 + Math.random() * 0.20;
    sparkFireLight.intensity = showFireLight
      ? baseFireIntensity * fireLightMultiplier
      : THREE.MathUtils.lerp(sparkFireLight.intensity, 0.0, Math.min(1, dt * 12));

    if (emitCount > 0) {
      kartRoot.getWorldPosition(_worldPos);
      _backDir.copy(state.tangent).multiplyScalar(-1);

      for (let e = 0; e < emitCount; e++) {
        const idx = nextSparkIdx % sparkCount;
        nextSparkIdx++;
        const sideSign = e % 2 === 0 ? -1 : 1;
        _spawnPos
          .copy(_worldPos)
          .addScaledVector(state.right, sideSign * (0.0036 + Math.random() * 0.0014) * kScale)
          .addScaledVector(_backDir, (0.0065 + Math.random() * 0.0028) * kScale)
          .addScaledVector(state.normal, (0.0008 + Math.random() * 0.0008) * kScale);

        sparkPositions[idx * 3 + 0] = _spawnPos.x;
        sparkPositions[idx * 3 + 1] = _spawnPos.y;
        sparkPositions[idx * 3 + 2] = _spawnPos.z;

        const vScale = 0.65 + 0.35 * kScale;
        sparkVelocities[idx]
          .copy(_backDir)
          .multiplyScalar((0.12 + Math.random() * 0.22) * vScale)
          .addScaledVector(state.normal, (0.045 + Math.random() * 0.11) * vScale)
          .addScaledVector(state.right, (Math.random() - 0.5) * 0.12 * vScale);

        sparkAges[idx] = 0.0;
        sparkMaxAges[idx] = 0.20 + Math.random() * 0.18;
        sparkLifeAttr[idx] = 1.0;
        sparkSizes[idx] = 0.65 + Math.random() * 1.15;

        sparkColors[idx * 3 + 0] = 1.0;
        sparkColors[idx * 3 + 1] = 0.36 + Math.random() * 0.46;
        sparkColors[idx * 3 + 2] = 0.04 + Math.random() * 0.14;
      }
    }

    let activeSparksNow = false;
    if (emitCount > 0 || hadActiveSparks) {
      for (let i = 0; i < sparkCount; i++) {
        const maxAge = sparkMaxAges[i] || 0.28;
        if (sparkAges[i] < maxAge) {
          activeSparksNow = true;
          sparkAges[i] += dt;
          sparkLifeAttr[i] = Math.max(0.0, 1.0 - sparkAges[i] / maxAge);

          sparkPositions[i * 3 + 0] += sparkVelocities[i].x * dt;
          sparkPositions[i * 3 + 1] += sparkVelocities[i].y * dt;
          sparkPositions[i * 3 + 2] += sparkVelocities[i].z * dt;
          sparkVelocities[i].multiplyScalar(Math.max(0.88, 1.0 - 2.4 * dt));
          sparkVelocities[i].y -= 0.36 * dt;
        } else {
          sparkLifeAttr[i] = 0.0;
          sparkPositions[i * 3 + 1] = -10.0;
        }
      }
      sparkGeo.attributes.position.needsUpdate = true;
      sparkGeo.attributes.color.needsUpdate = true;
      sparkGeo.attributes.aLife.needsUpdate = true;
      hadActiveSparks = activeSparksNow;
    }
  }

  // -------------------------------------------------------------------------
  // 13. UPGRADE VISUAL ATTACHMENTS (BULLBAR, ROOF SCRAMBLER, CARGO RACK, PAINT)
  // -------------------------------------------------------------------------
  const bullbarGroup = new THREE.Group();
  bullbarGroup.visible = false;
  const bbTopBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.00024, 0.00024, 0.0068, 10),
    matteBlackMat
  );
  bbTopBar.rotation.z = Math.PI / 2;
  bbTopBar.position.set(0, 0.00385, 0.01048);
  bullbarGroup.add(bbTopBar);
  const bbLowBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.00024, 0.00024, 0.0074, 10),
    matteBlackMat
  );
  bbLowBar.rotation.z = Math.PI / 2;
  bbLowBar.position.set(0, 0.00245, 0.01056);
  bullbarGroup.add(bbLowBar);
  for (const bx of [-0.0024, 0.0024]) {
    const bbUpright = new THREE.Mesh(
      new THREE.BoxGeometry(0.00038, 0.0022, 0.00055),
      matteBlackMat
    );
    bbUpright.position.set(bx, 0.00305, 0.01045);
    bullbarGroup.add(bbUpright);
  }
  const bbSkid = new THREE.Mesh(
    new THREE.BoxGeometry(0.0044, 0.00075, 0.00025),
    silverSkidMat
  );
  bbSkid.position.set(0, 0.00202, 0.01055);
  bbSkid.rotation.x = -0.35;
  bullbarGroup.add(bbSkid);
  truckGroup.add(bullbarGroup);

  const scramblerGroup = new THREE.Group();
  scramblerGroup.visible = false;
  const dishBase = new THREE.Mesh(
    new THREE.CylinderGeometry(0.00042, 0.00056, 0.00042, 10),
    matteBlackMat
  );
  dishBase.position.set(0.0014, 0.00782, -0.0002);
  scramblerGroup.add(dishBase);
  const dishEmitter = new THREE.Mesh(
    new THREE.SphereGeometry(0.00034, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0x00e5ff })
  );
  dishEmitter.position.set(0.0014, 0.00818, -0.0002);
  scramblerGroup.add(dishEmitter);
  truckGroup.add(scramblerGroup);

  const cargoRackGroup = new THREE.Group();
  cargoRackGroup.visible = false;
  for (const rx of [-0.00325, 0.00325]) {
    const rackRail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.00014, 0.00014, 0.0072, 8),
      silverSkidMat
    );
    rackRail.rotation.x = Math.PI / 2;
    rackRail.position.set(rx, 0.00565, -0.0059);
    cargoRackGroup.add(rackRail);
    for (const rz of [-0.0028, -0.0090]) {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.00018, 0.00062, 0.00018),
        matteBlackMat
      );
      post.position.set(rx, 0.00535, rz);
      cargoRackGroup.add(post);
    }
  }
  truckGroup.add(cargoRackGroup);

  const scannerGroup = new THREE.Group();
  scannerGroup.visible = false;
  const scannerPedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.00028, 0.00038, 0.00042, 8),
    matteBlackMat
  );
  scannerPedestal.position.set(-0.0014, 0.00782, -0.0002);
  scannerGroup.add(scannerPedestal);
  const scannerBarPivot = new THREE.Group();
  scannerBarPivot.position.set(-0.0014, 0.00812, -0.0002);
  const scannerBar = new THREE.Mesh(
    new THREE.BoxGeometry(0.0016, 0.00022, 0.00034),
    new THREE.MeshBasicMaterial({ color: 0x39ff14 })
  );
  scannerBarPivot.add(scannerBar);
  scannerGroup.add(scannerBarPivot);
  truckGroup.add(scannerGroup);

  function setTruckColor(hexNum) {
    rapidRedMat.color.setHex(hexNum);
    paintTailgateCanvas(hexNum);
    tailgateTex.needsUpdate = true;
  }

  function setUpgradeVisuals(upgrades) {
    if (!upgrades) return;
    bullbarGroup.visible = Boolean(upgrades.bullbarUnlocked);
    scramblerGroup.visible = Boolean(upgrades.scramblerUnlocked);
    scannerGroup.visible = Boolean(upgrades.earlyWarningScannerUnlocked);
    cargoRackGroup.visible = (upgrades.cargoTier || 0) > 0;
  }

  let cockpitRoadOnly = false;

  function setCockpitRoadOnly(isRoadOnly) {
    cockpitRoadOnly = Boolean(isRoadOnly);
    kartShadowQuad.visible = !cockpitRoadOnly;
    truckGroup.visible = !cockpitRoadOnly;
    for (const plane of tailLightGlowPlanes) {
      if (plane) plane.visible = !cockpitRoadOnly;
    }
  }

  // Keep signature compatible if ever invoked externally, without overriding the F-150
  function attachGlbKart(_glbScene) {
    // Player vehicle is the custom modeled Ford F-150 pickup truck
  }

  return {
    kartRoot,
    chassisGroup,
    sparkPoints,
    sparkFireLight,
    setFireLightMultiplier,
    setCockpitRoadOnly,
    setBedBagRatio,
    setPoppedTires,
    setTruckColor,
    setUpgradeVisuals,
    updateWheels,
    updateKartVisuals,
    attachGlbKart,
  };
}

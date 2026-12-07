import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DATA_PATHS = {
  buildings: '/data/seattle-queen-anne-buildings.geojson',
  streets: '/data/seattle-queen-anne-streets.geojson',
};
const MAP_ORIGIN = { longitude: -122.359, latitude: 47.63 };
const WORLD_SCALE = 0.02;
const METERS_PER_LATITUDE_DEGREE = 111320;
const METERS_PER_LONGITUDE_DEGREE =
  METERS_PER_LATITUDE_DEGREE * Math.cos(THREE.MathUtils.degToRad(MAP_ORIGIN.latitude));

const root = document.getElementById('map-root');
const status = document.getElementById('map-status');

async function loadFeatureCollection(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Could not load ${url}: ${response.status} ${response.statusText}`);
  }

  const collection = await response.json();
  if (collection.type !== 'FeatureCollection' || !Array.isArray(collection.features)) {
    throw new Error(`Invalid GeoJSON FeatureCollection at ${url}`);
  }
  return collection;
}

function projectMeters(coordinates) {
  const [longitude, latitude] = coordinates;
  return {
    x: (longitude - MAP_ORIGIN.longitude) * METERS_PER_LONGITUDE_DEGREE,
    z: (MAP_ORIGIN.latitude - latitude) * METERS_PER_LATITUDE_DEGREE,
  };
}

function projectWorld(coordinates) {
  const point = projectMeters(coordinates);
  return { x: point.x * WORLD_SCALE, z: point.z * WORLD_SCALE };
}

function createRoadMesh(features) {
  const positions = [];
  const indices = [];

  function addLine(coordinates, halfWidth) {
    for (let i = 0; i < coordinates.length - 1; i += 1) {
      const a = projectWorld(coordinates[i]);
      const b = projectWorld(coordinates[i + 1]);
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length < 0.0001) continue;

      const normalX = (-dz / length) * halfWidth;
      const normalZ = (dx / length) * halfWidth;
      const base = positions.length / 3;
      positions.push(
        a.x + normalX, 0.008, a.z + normalZ,
        a.x - normalX, 0.008, a.z - normalZ,
        b.x + normalX, 0.008, b.z + normalZ,
        b.x - normalX, 0.008, b.z - normalZ
      );
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }

  for (const feature of features) {
    const geometry = feature.geometry;
    if (!geometry) continue;
    const isMajorRoute = feature.properties?.TRANDESCRIPT === 'MAJOR TRANSIT ROUTE';
    const halfWidth = (isMajorRoute ? 6 : 4.2) * WORLD_SCALE;

    if (geometry.type === 'LineString') {
      addLine(geometry.coordinates, halfWidth);
    } else if (geometry.type === 'MultiLineString') {
      for (const line of geometry.coordinates) addLine(line, halfWidth);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color: 0x343f4d,
      roughness: 0.94,
      side: THREE.DoubleSide,
    })
  );
}

function polygonAreaMeters(ring) {
  let twiceArea = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = projectMeters(ring[i]);
    const b = projectMeters(ring[(i + 1) % ring.length]);
    twiceArea += a.x * b.z - b.x * a.z;
  }
  return Math.abs(twiceArea) * 0.5;
}

function createShapeRing(ring) {
  const points = ring.map((coordinate) => projectWorld(coordinate));
  if (points.length < 3) return null;

  const shape = new THREE.Shape();
  shape.moveTo(points[0].x, -points[0].z);
  for (let i = 1; i < points.length; i += 1) {
    shape.lineTo(points[i].x, -points[i].z);
  }
  shape.closePath();
  return shape;
}

function createBuildingMeshes(features) {
  const materials = [0x91857d, 0xa39b8d, 0x747f89, 0xb5a18e, 0x857a78].map(
    (color) => new THREE.MeshStandardMaterial({
      color,
      roughness: 0.82,
      metalness: 0.02,
    })
  );
  const buildingGroup = new THREE.Group();
  buildingGroup.name = 'SeattleBuildingFootprints';

  for (const feature of features) {
    const geometry = feature.geometry;
    if (!geometry) continue;

    const polygons =
      geometry.type === 'Polygon'
        ? [geometry.coordinates]
        : geometry.type === 'MultiPolygon'
          ? geometry.coordinates
          : [];

    const id = Number(feature.properties?.OBJECTID) || 0;
    const material = materials[id % materials.length];

    for (const polygon of polygons) {
      const outerRing = polygon[0];
      if (!outerRing || outerRing.length < 4) continue;

      const shape = createShapeRing(outerRing);
      if (!shape) continue;
      for (const holeRing of polygon.slice(1)) {
        const hole = createShapeRing(holeRing);
        if (hole) shape.holes.push(hole);
      }

      const footprintArea = polygonAreaMeters(outerRing);
      const estimatedHeightMeters = Math.min(28, 4 + Math.sqrt(footprintArea) * 0.45);
      const extrusion = new THREE.ExtrudeGeometry(shape, {
        depth: estimatedHeightMeters * WORLD_SCALE,
        bevelEnabled: false,
        curveSegments: 1,
      });
      extrusion.rotateX(-Math.PI / 2);
      extrusion.translate(0, 0.012, 0);

      const building = new THREE.Mesh(extrusion, material);
      building.castShadow = true;
      building.receiveShadow = true;
      buildingGroup.add(building);
    }
  }

  return buildingGroup;
}

function createLabelTexture(text) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const context = canvas.getContext('2d');
  context.fillStyle = 'rgba(10, 16, 24, 0.92)';
  context.beginPath();
  context.roundRect(4, 4, 504, 104, 20);
  context.fill();
  context.strokeStyle = '#73d5ff';
  context.lineWidth = 5;
  context.stroke();
  context.fillStyle = '#f3f6fa';
  context.font = '800 34px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(text, 256, 58);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addKerryParkMarker(scene) {
  const position = projectWorld([-122.3597, 47.6295]);
  const marker = new THREE.Group();
  marker.position.set(position.x, 0.02, position.z);

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.024, 0.42, 8),
    new THREE.MeshStandardMaterial({ color: 0x73d5ff, emissive: 0x174c64 })
  );
  stem.position.y = 0.2;
  marker.add(stem);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 12, 8),
    new THREE.MeshStandardMaterial({
      color: 0xb2edff,
      emissive: 0x3aa6d2,
      emissiveIntensity: 1.2,
    })
  );
  beacon.position.y = 0.45;
  marker.add(beacon);

  const label = new THREE.Sprite(new THREE.SpriteMaterial({
    map: createLabelTexture('KERRY PARK · LANDMARK'),
    transparent: true,
    depthWrite: false,
  }));
  label.position.y = 0.82;
  label.scale.set(1.45, 0.32, 1);
  marker.add(label);
  scene.add(marker);
}

function getMapBounds(buildings, streets) {
  const bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  const include = (coordinates) => {
    const point = projectWorld(coordinates);
    bounds.minX = Math.min(bounds.minX, point.x);
    bounds.maxX = Math.max(bounds.maxX, point.x);
    bounds.minZ = Math.min(bounds.minZ, point.z);
    bounds.maxZ = Math.max(bounds.maxZ, point.z);
  };

  for (const feature of buildings.features) {
    const geometry = feature.geometry;
    if (!geometry) continue;
    const polygons = geometry.type === 'Polygon'
      ? [geometry.coordinates]
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];
    for (const polygon of polygons) {
      for (const ring of polygon) {
        for (const coordinate of ring) include(coordinate);
      }
    }
  }

  for (const feature of streets.features) {
    const geometry = feature.geometry;
    if (!geometry) continue;
    const lines = geometry.type === 'LineString'
      ? [geometry.coordinates]
      : geometry.type === 'MultiLineString'
        ? geometry.coordinates
        : [];
    for (const line of lines) {
      for (const coordinate of line) include(coordinate);
    }
  }
  return bounds;
}

async function startPreview() {
  const [buildings, streets] = await Promise.all([
    loadFeatureCollection(DATA_PATHS.buildings),
    loadFeatureCollection(DATA_PATHS.streets),
  ]);
  if (buildings.features.length === 0 || streets.features.length === 0) {
    throw new Error('The bundled Seattle snapshot contains no map features.');
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101722);
  scene.fog = new THREE.Fog(0x101722, 16, 34);

  const bounds = getMapBounds(buildings, streets);
  const centerX = (bounds.minX + bounds.maxX) * 0.5;
  const centerZ = (bounds.minZ + bounds.maxZ) * 0.5;
  const mapSpan = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(mapSpan + 1.2, mapSpan + 1.2),
    new THREE.MeshStandardMaterial({ color: 0x283a35, roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(centerX, -0.01, centerZ);
  ground.receiveShadow = true;
  scene.add(ground);

  scene.add(createRoadMesh(streets.features));
  scene.add(createBuildingMeshes(buildings.features));
  addKerryParkMarker(scene);

  scene.add(new THREE.HemisphereLight(0xbfd9f0, 0x26352d, 2.1));
  const sun = new THREE.DirectionalLight(0xffe2bf, 3.2);
  sun.position.set(-6, 12, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);
  const distance = mapSpan * 1.05;
  camera.position.set(centerX + distance * 0.78, distance * 1.15, centerZ + distance * 0.8);
  camera.lookAt(centerX, 0, centerZ);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  root.prepend(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(centerX, 0, centerZ);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.minDistance = mapSpan * 0.18;
  controls.maxDistance = mapSpan * 3.2;
  controls.update();

  const resizeObserver = new ResizeObserver(() => {
    const width = root.clientWidth;
    const height = root.clientHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  });
  resizeObserver.observe(root);

  function animate() {
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  }
  animate();

  status.textContent = `Loaded ${buildings.features.length} buildings and ${streets.features.length} street features · no network map calls`;
}

startPreview().catch((error) => {
  status.textContent = `Map preview failed: ${error.message}`;
  status.classList.add('is-error');
  console.error(error);
});

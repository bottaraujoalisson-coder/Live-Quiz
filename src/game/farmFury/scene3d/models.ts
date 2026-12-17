import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BARN_HALF_DEPTH,
  BARN_HALF_WIDTH,
  BARN_ROOF_PEAK,
  BARN_WALL_HEIGHT,
  type CoopShelterDef,
  type NaturalPlumageKind,
  type WallMountStationDef,
} from '../types';
import { WALL_FEEDER_STATIONS, WALL_WATERER_STATIONS } from '../engine';
import type { FarmProceduralTextures } from './textures';

export interface BarnLanternRig3D {
  pivot: THREE.Group;
  bulbMaterial: THREE.MeshStandardMaterial;
  basePhase: number;
}

export interface BarnInteriorBuildResult {
  group: THREE.Group;
  lanterns: BarnLanternRig3D[];
}

export interface ChickenRig3D {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftWingPivot: THREE.Group;
  rightWingPivot: THREE.Group;
  tailGroup: THREE.Group;
  bodyMaterial: THREE.MeshStandardMaterial;
  accentMaterial: THREE.MeshStandardMaterial;
  contactShadow: THREE.Mesh;
}

export interface HeroFarmerRig3D {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  hoseShaft: THREE.Mesh;
  hoseRings: THREE.Mesh[];
  ceilingFlange: THREE.Group;
  turbineSpinner: THREE.Group;
  suctionCone: THREE.Mesh;
  suctionConeMaterial: THREE.MeshBasicMaterial;
  airflowRings: Array<{ mesh: THREE.Mesh; material: THREE.MeshBasicMaterial }>;
  floorGlowRing: THREE.Mesh;
  floorGlowMaterial: THREE.MeshBasicMaterial;
  canisterMaterial: THREE.MeshStandardMaterial;
  domeMaterial: THREE.MeshStandardMaterial;
  vacuumRingMaterial: THREE.MeshStandardMaterial;
  contactShadow: THREE.Mesh;
}

export interface FarmerViewmodel3D {
  root: THREE.Group;
  basketGroup: THREE.Group;
  basketEggs: THREE.Mesh[];
  basketCatchGlowMat: THREE.MeshBasicMaterial;
  wheelbarrowGroup: THREE.Group;
  broomGroup: THREE.Group;
  vacuumGroup: THREE.Group;
  vacuumSpinner: THREE.Group;
  vacuumGlowRing: THREE.Mesh;
  vacuumRingMaterial: THREE.MeshStandardMaterial;
  vacuumSuctionConeMat: THREE.MeshBasicMaterial;
  vacuumAirflowRings: Array<{ mesh: THREE.Mesh; material: THREE.MeshBasicMaterial }>;
  nozzleMouthAnchor: THREE.Object3D;
  nozzleFarAnchor: THREE.Object3D;
}

/**
 * Shared low-poly smooth natural oval hen egg geometry (full rounded base, gently tapered
 * rounded apex — zero pointy cone/onion tip) optimized for high-count mobile instancing.
 */
export function createNaturalOvalEggGeometry(
  scale = 1,
  detail: 'standard' | 'mobile' = 'standard',
): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = detail === 'mobile' ? 4 : 6;
  const radialSegments = detail === 'mobile' ? 6 : 8;
  for (let i = 0; i <= steps; i += 1) {
    // Cosine-distributed polar angle gives smoother rounded domes at both poles
    const theta = (i / steps) * Math.PI;
    const cosT = Math.cos(theta); // +1 at bottom pole, -1 at top pole
    const sinT = Math.sin(theta);
    // Authentic hen egg profile: slightly broader belly at bottom (cosT > 0), softly rounded top
    const ovalTaper = 1.0 + 0.14 * cosT - 0.03 * cosT * cosT;
    const radius = Math.max(0.0005, sinT * 0.088 * ovalTaper) * scale;
    const y = -cosT * 0.118 * scale;
    pts.push(new THREE.Vector2(radius, y));
  }
  const geo = new THREE.LatheGeometry(pts, radialSegments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Merges static barn meshes sharing the same material & shadow flags into batched BufferGeometries,
 * reducing static barn draw calls from ~300 down to ~15 for smooth mobile WebGL FPS.
 */
function batchStaticGroupByMaterial(staticRoot: THREE.Group): THREE.Group {
  staticRoot.updateMatrixWorld(true);
  const buckets = new Map<
    string,
    {
      material: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      geometries: THREE.BufferGeometry[];
    }
  >();
  const matIds = new Map<THREE.Material, number>();
  let nextMatId = 1;
  const fallbackMeshes: THREE.Mesh[] = [];

  staticRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (Array.isArray(mesh.material) || !mesh.geometry) {
      fallbackMeshes.push(mesh);
      return;
    }

    const srcGeo = mesh.geometry;
    const raw = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
    raw.applyMatrix4(mesh.matrixWorld);
    if (!raw.getAttribute('normal')) {
      raw.computeVertexNormals();
    }
    const posAttr = raw.getAttribute('position');
    if (!posAttr) {
      raw.dispose();
      return;
    }
    // Keep strictly (position, normal, uv) attributes so mergeGeometries never rejects mismatched sets
    if (!raw.getAttribute('uv')) {
      raw.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posAttr.count * 2), 2));
    }
    for (const attrName of Object.keys(raw.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
        raw.deleteAttribute(attrName);
      }
    }

    let matId = matIds.get(mesh.material);
    if (!matId) {
      matId = nextMatId++;
      matIds.set(mesh.material, matId);
    }
    const key = `${matId}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: mesh.material,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        geometries: [],
      };
      buckets.set(key, bucket);
    }
    bucket.geometries.push(raw);
    srcGeo.dispose();
  });

  const batched = new THREE.Group();
  batched.name = `${staticRoot.name}_Batched`;

  for (const bucket of buckets.values()) {
    const merged = mergeGeometries(bucket.geometries, false);
    for (const g of bucket.geometries) {
      g.dispose();
    }
    if (merged) {
      const mergedMesh = new THREE.Mesh(merged, bucket.material);
      mergedMesh.castShadow = bucket.castShadow;
      mergedMesh.receiveShadow = bucket.receiveShadow;
      batched.add(mergedMesh);
    }
  }

  for (const fb of fallbackMeshes) {
    batched.add(fb);
  }

  return batched;
}

function addContactShadowDisc(
  parent: THREE.Object3D,
  shadowTex: THREE.CanvasTexture,
  radius: number,
  yOffset = 0.02,
): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.54,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(radius, 12), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = yOffset;
  parent.add(mesh);
  return mesh;
}

/**
 * Low-poly Wooden Poultry Coop Shelter with normal maps & golden straw nests INSIDE each bay.
 */
function createPoultryCoopShelter3D(
  coop: CoopShelterDef,
  textures: FarmProceduralTextures,
  materials: {
    cedarMat: THREE.MeshStandardMaterial;
    coopSlatMat: THREE.MeshStandardMaterial;
    redWallMat: THREE.MeshStandardMaterial;
    darkInteriorMat: THREE.MeshStandardMaterial;
    trimCreamMat: THREE.MeshStandardMaterial;
    ironMat: THREE.MeshStandardMaterial;
    strawNestMat: THREE.MeshStandardMaterial;
  },
): THREE.Group {
  const group = new THREE.Group();
  group.name = `PoultryCoop_${coop.id}`;
  group.position.set(coop.x, 0, coop.z);
  group.rotation.y = coop.facingX > 0 ? 0 : Math.PI;

  const {
    cedarMat,
    coopSlatMat,
    redWallMat,
    darkInteriorMat,
    trimCreamMat,
    ironMat,
    strawNestMat,
  } = materials;

  // 1. Timber legs & raised platform deck
  const legGeo = new THREE.BoxGeometry(0.18, 0.9, 0.18);
  for (const lx of [-1.25, 1.15]) {
    for (const lz of [-2.25, 0, 2.25]) {
      const leg = new THREE.Mesh(legGeo, cedarMat);
      leg.position.set(lx, 0.45, lz);
      leg.castShadow = true;
      leg.receiveShadow = true;
      group.add(leg);
    }
  }

  const deck = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.16, 4.9), cedarMat);
  deck.position.set(-0.05, 0.92, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  group.add(deck);

  // 2. Slatted wooden housing & twin bay dividers
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.35, 4.85), coopSlatMat);
  backWall.position.set(-1.35, 2.1, 0);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  group.add(backWall);

  const interiorBack = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.85, 4.55), darkInteriorMat);
  interiorBack.position.set(-1.22, 1.92, 0);
  group.add(interiorBack);

  for (const sz of [-2.36, 0, 2.36]) {
    const divider = new THREE.Mesh(new THREE.BoxGeometry(2.55, 2.25, 0.16), coopSlatMat);
    divider.position.set(-0.1, 2.05, sz);
    divider.castShadow = true;
    divider.receiveShadow = true;
    group.add(divider);
  }

  // Front fascia & wooden nest retaining lip
  const topFascia = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 4.92), redWallMat);
  topFascia.position.set(1.18, 3.02, 0);
  topFascia.castShadow = true;
  group.add(topFascia);

  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 4.8), trimCreamMat);
  frontLip.position.set(1.22, 1.1, 0);
  frontLip.receiveShadow = true;
  group.add(frontLip);

  // 3. Cozy Low-Poly Straw Nests ("Ninhos com palha") INSIDE each coop bay!
  const nestRingGeo = new THREE.TorusGeometry(0.62, 0.16, 6, 9);
  const nestPadGeo = new THREE.CylinderGeometry(0.62, 0.68, 0.14, 9);
  const strawTuftGeo = new THREE.BoxGeometry(0.28, 0.05, 0.06);

  for (const bz of [-1.15, 1.15]) {
    const nestGroup = new THREE.Group();
    nestGroup.position.set(0.32, 1.03, bz);

    const nestPad = new THREE.Mesh(nestPadGeo, strawNestMat);
    nestPad.position.y = 0.04;
    nestPad.receiveShadow = true;
    nestGroup.add(nestPad);

    const nestRing = new THREE.Mesh(nestRingGeo, strawNestMat);
    nestRing.rotation.x = Math.PI / 2;
    nestRing.position.y = 0.14;
    nestRing.castShadow = true;
    nestRing.receiveShadow = true;
    nestGroup.add(nestRing);

    // Low-poly straw wisps radiating along the nest rim
    for (let s = 0; s < 6; s += 1) {
      const ang = (s * Math.PI * 2) / 6 + (bz > 0 ? 0.3 : 0);
      const tuft = new THREE.Mesh(strawTuftGeo, strawNestMat);
      tuft.position.set(Math.cos(ang) * 0.64, 0.18, Math.sin(ang) * 0.64);
      tuft.rotation.set(0.18, -ang + 0.35, 0.22);
      nestGroup.add(tuft);
    }

    // Cozy resting eggs tucked inside each coop straw nest
    const nestEggGeo = createNaturalOvalEggGeometry(1.15);
    const eggOffsets: ReadonlyArray<[number, number, number, number]> = [
      [-0.2, 0.16, -0.14, 0.4],
      [0.18, 0.16, -0.1, -0.35],
      [0.02, 0.17, 0.18, 0.8],
    ];
    for (const [ex, ey, ez, erot] of eggOffsets) {
      const nEgg = new THREE.Mesh(nestEggGeo, trimCreamMat);
      nEgg.position.set(ex, ey, ez);
      nEgg.rotation.set(Math.PI * 0.46, erot, 0.18);
      nestGroup.add(nEgg);
    }

    group.add(nestGroup);
  }

  // 4. Low-poly pitched shelter roof
  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.18, 5.25), redWallMat);
  roof.position.set(0.0, 3.45, 0);
  roof.rotation.z = -0.18;
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.22, 5.28), trimCreamMat);
  roofTrim.position.set(1.56, 3.16, 0);
  group.add(roofTrim);

  // 5. Dual cleated wooden ramps down to the barn floor
  for (const rz of [-1.15, 1.15]) {
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.08, 0.72), cedarMat);
    ramp.position.set(1.78, 0.48, rz);
    ramp.rotation.z = -0.62;
    ramp.castShadow = true;
    ramp.receiveShadow = true;
    group.add(ramp);

    for (let c = 0; c < 4; c += 1) {
      const t = (c + 0.5) / 4 - 0.5;
      const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.66), ironMat);
      cleat.position.set(1.78 + t * 1.15, 0.53 - t * 0.82, rz);
      cleat.rotation.z = -0.62;
      group.add(cleat);
    }
  }

  addContactShadowDisc(group, textures.contactShadow, 2.8, 0.02);
  return group;
}

/**
 * Low-Poly Wall-Mounted Poultry Feeder ("Comedouro na parede") with normal maps:
 * - Mounted directly onto the barn wall via steel wall brackets (leaves floor 100% unobstructed)
 * - Galvanized wall hopper + red low-poly trough tray + golden corn-grain feed
 */
function createWallMountedFeeder3D(
  station: WallMountStationDef,
  materials: {
    galvanizedMat: THREE.MeshStandardMaterial;
    plasticRedMat: THREE.MeshStandardMaterial;
    grainMat: THREE.MeshStandardMaterial;
    ironMat: THREE.MeshStandardMaterial;
  },
): THREE.Group {
  const group = new THREE.Group();
  group.name = `WallFeeder_${station.id}`;
  group.position.set(station.x, station.y, station.z);
  group.rotation.y = station.rotY;

  const { galvanizedMat, plasticRedMat, grainMat, ironMat } = materials;

  // Back wall mounting plate & twin iron brackets (local -Z touches wall, +Z faces into barn)
  const backPlate = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.92, 0.07), ironMat);
  backPlate.position.set(0, 0.42, 0.04);
  group.add(backPlate);

  for (const bx of [-0.56, 0.56]) {
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.52), ironMat);
    bracket.position.set(bx, 0.02, 0.28);
    group.add(bracket);
  }

  // Red low-poly feed trough tray
  const trough = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.2, 0.44), plasticRedMat);
  trough.position.set(0, 0.14, 0.28);
  trough.castShadow = true;
  trough.receiveShadow = true;
  group.add(trough);

  // Golden corn-grain mound inside the wall trough
  const grain = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.07, 0.34), grainMat);
  grain.position.set(0, 0.23, 0.3);
  group.add(grain);

  // Galvanized rectangular low-poly feed dispenser hopper above trough
  const hopper = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.62, 0.28), galvanizedMat);
  hopper.position.set(0, 0.54, 0.19);
  hopper.castShadow = true;
  hopper.receiveShadow = true;
  group.add(hopper);

  // Sloped top hopper lid
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.08, 0.36), plasticRedMat);
  lid.position.set(0, 0.88, 0.21);
  lid.rotation.x = 0.22;
  lid.castShadow = true;
  group.add(lid);

  // Anti-waste grille dividers across trough
  for (let i = -2; i <= 2; i += 1) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.2), ironMat);
    bar.position.set(i * 0.24, 0.27, 0.38);
    group.add(bar);
  }

  return group;
}

/**
 * Low-Poly Wall-Mounted Poultry Waterer ("Bebedouro na parede") with normal maps:
 * - Mounted directly onto the barn wall via steel pipe & brackets
 * - Translucent-look white reservoir + red drinking basin + glistening blue water
 */
function createWallMountedWaterer3D(
  station: WallMountStationDef,
  materials: {
    plasticRedMat: THREE.MeshStandardMaterial;
    jugWhiteMat: THREE.MeshStandardMaterial;
    waterMat: THREE.MeshStandardMaterial;
    ironMat: THREE.MeshStandardMaterial;
  },
): THREE.Group {
  const group = new THREE.Group();
  group.name = `WallWaterer_${station.id}`;
  group.position.set(station.x, station.y, station.z);
  group.rotation.y = station.rotY;

  const { plasticRedMat, jugWhiteMat, waterMat, ironMat } = materials;

  // Steel wall mount plate + support arm
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.96, 0.07), ironMat);
  plate.position.set(0, 0.44, 0.04);
  group.add(plate);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.46), ironMat);
  arm.position.set(0, 0.04, 0.25);
  group.add(arm);

  // Low-poly red wall drinking basin
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.16, 8), plasticRedMat);
  basin.position.set(0, 0.14, 0.34);
  basin.castShadow = true;
  basin.receiveShadow = true;
  group.add(basin);

  // Cool blue glistening water surface
  const water = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 8), waterMat);
  water.position.set(0, 0.215, 0.34);
  group.add(water);

  // Low-poly wall-mounted water reservoir cylinder + red cap
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.64, 8), jugWhiteMat);
  tank.position.set(0, 0.56, 0.24);
  tank.castShadow = true;
  group.add(tank);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.1, 8), plasticRedMat);
  cap.position.set(0, 0.92, 0.24);
  group.add(cap);

  return group;
}

/**
 * Low-Poly Enclosed Night Barn Interior with normal maps on ALL surfaces:
 * - Ajar Entrance Barn Doors (North & South) revealing starry cozy night sky & moonlit entrance
 * - Ajar Barn Windows with angled wooden shutters letting soft night glow in
 * - 6 Wooden Coops with golden straw nests inside
 * - Wall-mounted Feeders & Waterers along the interior walls (zero floor clutter)
 * - Hanging warm amber lanterns returned for dynamic cozy night lighting & sway!
 */
export function createEnclosedBarnInterior(
  textures: FarmProceduralTextures,
  coopShelters: readonly CoopShelterDef[],
): BarnInteriorBuildResult {
  const barn = new THREE.Group();
  barn.name = 'CozyNightBarnInterior';
  const lanterns: BarnLanternRig3D[] = [];

  const W = BARN_HALF_WIDTH * 2; // 32m
  const D = BARN_HALF_DEPTH * 2; // 40m
  const H = BARN_WALL_HEIGHT; // 8.4m
  const PEAK = BARN_ROOF_PEAK; // 11.6m

  // Every material uses procedural tangent-space normal maps for rich low-poly lighting relief!
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.barnFloorColor,
    normalMap: textures.barnFloorNormal,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughness: 0.88,
    metalness: 0.03,
  });

  const redWallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.barnWoodColor,
    normalMap: textures.barnWoodNormal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.84,
    metalness: 0.04,
  });

  const cedarMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.rawWoodColor,
    normalMap: textures.rawWoodNormal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.84,
    metalness: 0.04,
  });

  const coopSlatMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.coopSlatColor,
    normalMap: textures.coopSlatNormal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.85,
    metalness: 0.04,
  });

  const strawNestMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.strawNestColor,
    normalMap: textures.strawNestNormal,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughness: 0.92,
    metalness: 0.02,
  });

  const roofWoodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.roofWoodColor,
    normalMap: textures.roofWoodNormal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.88,
    metalness: 0.04,
  });

  const stoneSkirtMat = new THREE.MeshStandardMaterial({
    color: 0x5c5854,
    normalMap: textures.barnFloorNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.93,
    metalness: 0.05,
  });

  const trimCreamMat = new THREE.MeshStandardMaterial({
    color: 0xe6dcc8,
    normalMap: textures.rawWoodNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.68,
    metalness: 0.04,
  });

  const darkInteriorMat = new THREE.MeshStandardMaterial({
    color: 0x1a100a,
    normalMap: textures.coopSlatNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 0.96,
    metalness: 0.02,
  });

  const nightBackdropMat = new THREE.MeshBasicMaterial({
    map: textures.nightSkyColor,
  });

  const nightPaneGlassMat = new THREE.MeshStandardMaterial({
    color: 0x3b659e,
    emissive: 0x1e3a6e,
    emissiveIntensity: 0.72,
    roughness: 0.16,
    metalness: 0.25,
    transparent: true,
    opacity: 0.55,
  });

  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x2a292b,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.36,
    metalness: 0.82,
  });

  const galvanizedMat = new THREE.MeshStandardMaterial({
    color: 0xc8d2de,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.3,
    metalness: 0.78,
  });

  const plasticRedMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.38,
    metalness: 0.08,
  });

  const grainMat = new THREE.MeshStandardMaterial({
    color: 0xdca428,
    normalMap: textures.strawNestNormal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.86,
    metalness: 0.02,
  });

  const jugWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xe2ecfa,
    normalMap: textures.eggShellNormal,
    normalScale: new THREE.Vector2(0.3, 0.3),
    roughness: 0.2,
    metalness: 0.06,
  });

  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.35,
    normalMap: textures.eggShellNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.12,
    metalness: 0.22,
  });

  // 1. Clean Barn Floor receiving soft shadows
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.6, D + 0.6, 1, 1), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.receiveShadow = true;
  barn.add(floor);

  // Subtle moonlight floor pool entering through the ajar North entrance door
  const moonPoolMat = new THREE.MeshBasicMaterial({
    color: 0x6ea0e8,
    transparent: true,
    opacity: 0.11,
    depthWrite: false,
  });
  const moonPool = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 7.8), moonPoolMat);
  moonPool.rotation.x = -Math.PI / 2;
  moonPool.position.set(0, 0.015, -BARN_HALF_DEPTH + 4.1);
  barn.add(moonPool);

  // 2. Enclosed Side Walls (West & East) + End Walls with REAL Entrance Doorway Openings (North & South)
  const wallThickness = 0.42;
  const sideWallGeo = new THREE.BoxGeometry(wallThickness, H, D + wallThickness);

  const westWall = new THREE.Mesh(sideWallGeo, redWallMat);
  westWall.position.set(-BARN_HALF_WIDTH - wallThickness / 2, H / 2, 0);
  westWall.receiveShadow = true;
  barn.add(westWall);

  const eastWall = new THREE.Mesh(sideWallGeo, redWallMat);
  eastWall.position.set(BARN_HALF_WIDTH + wallThickness / 2, H / 2, 0);
  eastWall.receiveShadow = true;
  barn.add(eastWall);

  // Build North & South walls around a genuine 6.6m x 5.2m doorway aperture so the ajar doors show the night sky!
  const doorOpeningW = 6.6;
  const doorOpeningH = 5.2;
  const sideSegmentW = (W - doorOpeningW) / 2;
  const topHeaderH = H - doorOpeningH;

  const buildEndWallWithDoorOpening = (zCenter: number) => {
    for (const side of [-1, 1]) {
      const seg = new THREE.Mesh(
        new THREE.BoxGeometry(sideSegmentW + 0.25, H, wallThickness),
        redWallMat,
      );
      seg.position.set(side * (doorOpeningW / 2 + sideSegmentW / 2), H / 2, zCenter);
      seg.receiveShadow = true;
      barn.add(seg);
    }

    const header = new THREE.Mesh(
      new THREE.BoxGeometry(doorOpeningW + 0.1, topHeaderH, wallThickness),
      redWallMat,
    );
    header.position.set(0, doorOpeningH + topHeaderH / 2, zCenter);
    header.receiveShadow = true;
    barn.add(header);
  };

  buildEndWallWithDoorOpening(-BARN_HALF_DEPTH - wallThickness / 2);
  buildEndWallWithDoorOpening(BARN_HALF_DEPTH + wallThickness / 2);

  // Exterior starry night-sky backdrop outside the ajar North & South entrance doors
  const buildExteriorNightPorch = (zBackdrop: number, rotY: number) => {
    const skyPlane = new THREE.Mesh(new THREE.PlaneGeometry(11.5, 9.2), nightBackdropMat);
    skyPlane.position.set(0, 4.4, zBackdrop);
    skyPlane.rotation.y = rotY;
    barn.add(skyPlane);

    // Subtle dark outdoor earth strip outside the threshold
    const outsideGround = new THREE.Mesh(
      new THREE.PlaneGeometry(11.5, 4.5),
      new THREE.MeshStandardMaterial({
        color: 0x162235,
        normalMap: textures.barnFloorNormal,
        roughness: 0.95,
      }),
    );
    outsideGround.rotation.x = -Math.PI / 2;
    outsideGround.position.set(0, -0.02, zBackdrop + (rotY === 0 ? 1.8 : -1.8));
    barn.add(outsideGround);
  };
  buildExteriorNightPorch(-BARN_HALF_DEPTH - 3.6, 0);
  buildExteriorNightPorch(BARN_HALF_DEPTH + 3.6, Math.PI);

  // Low stone foundation skirting (split around doorways)
  const skirtH = 0.68;
  const sideSkirtGeo = new THREE.BoxGeometry(0.24, skirtH, D);
  for (const side of [-1, 1]) {
    const sSkirt = new THREE.Mesh(sideSkirtGeo, stoneSkirtMat);
    sSkirt.position.set(side * (BARN_HALF_WIDTH - 0.1), skirtH / 2, 0);
    sSkirt.receiveShadow = true;
    barn.add(sSkirt);

    for (const zSide of [-1, 1]) {
      const eSkirt = new THREE.Mesh(
        new THREE.BoxGeometry(sideSegmentW, skirtH, 0.24),
        stoneSkirtMat,
      );
      eSkirt.position.set(
        side * (doorOpeningW / 2 + sideSegmentW / 2),
        skirtH / 2,
        zSide * (BARN_HALF_DEPTH - 0.1),
      );
      eSkirt.receiveShadow = true;
      barn.add(eSkirt);
    }
  }

  // 3. Pitched Gable End Triangles + Sloped Ceiling Roof Panels
  const gableRise = PEAK - H;
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-BARN_HALF_WIDTH - 0.3, 0);
  gableShape.lineTo(0, gableRise + 0.2);
  gableShape.lineTo(BARN_HALF_WIDTH + 0.3, 0);
  gableShape.closePath();

  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.38, bevelEnabled: false });
  const northGable = new THREE.Mesh(gableGeo, redWallMat);
  northGable.position.set(0, H, -BARN_HALF_DEPTH - 0.38);
  barn.add(northGable);

  const southGable = new THREE.Mesh(gableGeo, redWallMat);
  southGable.position.set(0, H, BARN_HALF_DEPTH);
  barn.add(southGable);

  const halfSpan = BARN_HALF_WIDTH + 0.5;
  const slopeLen = Math.hypot(halfSpan, gableRise);
  const slopeAngle = Math.atan2(gableRise, halfSpan);
  const roofPanelGeo = new THREE.BoxGeometry(slopeLen, 0.28, D + 1.0);

  for (const side of [-1, 1]) {
    const roofPanel = new THREE.Mesh(roofPanelGeo, roofWoodMat);
    roofPanel.position.set(side * (halfSpan * 0.5), H + gableRise * 0.5 + 0.1, 0);
    roofPanel.rotation.z = side * -slopeAngle;
    barn.add(roofPanel);
  }

  const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.52, D + 0.5), cedarMat);
  ridgeBeam.position.set(0, PEAK - 0.16, 0);
  barn.add(ridgeBeam);

  // 4. Heavy Timber Columns, Knee Braces, & Overhead King-Post Trusses
  const postPositionsZ = [-16.0, -8.0, 0, 8.0, 16.0];
  const postGeo = new THREE.BoxGeometry(0.44, H, 0.44);
  const tieBeamGeo = new THREE.BoxGeometry(W - 0.3, 0.38, 0.36);
  const kingPostGeo = new THREE.BoxGeometry(0.32, gableRise - 0.15, 0.32);
  const braceGeo = new THREE.BoxGeometry(0.28, 2.2, 0.28);

  for (const pz of postPositionsZ) {
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(postGeo, cedarMat);
      col.position.set(side * (BARN_HALF_WIDTH - 0.22), H / 2, pz);
      col.castShadow = true;
      col.receiveShadow = true;
      barn.add(col);

      const brace = new THREE.Mesh(braceGeo, cedarMat);
      brace.position.set(side * (BARN_HALF_WIDTH - 1.05), H - 0.95, pz);
      brace.rotation.z = side * 0.72;
      barn.add(brace);
    }

    const tieBeam = new THREE.Mesh(tieBeamGeo, cedarMat);
    tieBeam.position.set(0, H - 0.16, pz);
    barn.add(tieBeam);

    const kingPost = new THREE.Mesh(kingPostGeo, cedarMat);
    kingPost.position.set(0, H + gableRise * 0.45, pz);
    barn.add(kingPost);
  }

  // 5. AJAR Double Barn Entrance Doors ("Porta de entrada do celeiro entreaberta")
  const buildAjarDoubleBarnDoor = (
    zWall: number,
    facingDir: 1 | -1,
    leftOpenRad: number,
    rightOpenRad: number,
  ) => {
    const doorGroup = new THREE.Group();
    doorGroup.name = facingDir > 0 ? 'NorthAjarEntranceDoor' : 'SouthAjarBarnDoor';
    doorGroup.position.set(0, 0, zWall);

    // Perimeter wooden doorway frame
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.36, 0.34), trimCreamMat);
    frameTop.position.set(0, 5.26, 0);
    frameTop.castShadow = true;
    doorGroup.add(frameTop);

    for (const side of [-1, 1]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.36, 5.3, 0.34), trimCreamMat);
      jamb.position.set(side * 3.45, 2.65, 0);
      jamb.castShadow = true;
      doorGroup.add(jamb);

      // Hinged door leaf pivot at outer jamb edge so it swings realistically ajar!
      const leafW = 3.22;
      const pivot = new THREE.Group();
      pivot.position.set(side * 3.28, 0, facingDir * 0.12);
      const openAngle = side < 0 ? leftOpenRad : rightOpenRad;
      // Swing slightly inward/outward ajar so the night sky gap is unmistakably visible
      pivot.rotation.y = side * facingDir * -openAngle;

      const leaf = new THREE.Mesh(new THREE.BoxGeometry(leafW, 5.08, 0.18), redWallMat);
      leaf.position.set(-side * (leafW * 0.5), 2.54, 0);
      leaf.castShadow = true;
      leaf.receiveShadow = true;
      pivot.add(leaf);

      // Iconic barn door X-bracing trim on both inner & outer sides
      for (const dir of [-1, 1]) {
        const xBrace = new THREE.Mesh(new THREE.BoxGeometry(0.2, 5.0, 0.24), trimCreamMat);
        xBrace.position.set(-side * (leafW * 0.5), 2.54, 0);
        xBrace.rotation.z = dir * 0.55;
        pivot.add(xBrace);
      }

      // Outer frame rails around each door leaf
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.2, 0.24), trimCreamMat);
      topRail.position.set(-side * (leafW * 0.5), 4.98, 0);
      pivot.add(topRail);

      const botRail = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.2, 0.24), trimCreamMat);
      botRail.position.set(-side * (leafW * 0.5), 0.12, 0);
      pivot.add(botRail);

      // Wrought-iron strap hinges & handle
      for (const hy of [1.2, 3.85]) {
        const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.14, 0.26), ironMat);
        hinge.position.set(-side * 0.34, hy, 0);
        pivot.add(hinge);
      }

      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.52, 0.3), ironMat);
      handle.position.set(-side * (leafW - 0.3), 2.35, 0);
      pivot.add(handle);

      doorGroup.add(pivot);
    }

    barn.add(doorGroup);
  };

  // Entrance door (North, directly facing player) kept visibly ajar (~0.56 rad left, ~0.44 rad right)
  buildAjarDoubleBarnDoor(-BARN_HALF_DEPTH + 0.02, 1, 0.56, 0.44);
  // South door also kept gently ajar
  buildAjarDoubleBarnDoor(BARN_HALF_DEPTH - 0.02, -1, 0.36, 0.3);

  // 6. AJAR Barn Windows ("Janelas do celeiro entreabertas") revealing starry night sky & angled shutters
  const buildAjarNightWindow = (
    x: number,
    y: number,
    z: number,
    rotY: number,
    w: number,
    h: number,
  ) => {
    const win = new THREE.Group();
    win.name = 'AjarBarnWindow';
    win.position.set(x, y, z);
    win.rotation.y = rotY;

    // Outer wooden sill & frame
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.42, 0.2, 0.28), trimCreamMat);
    topBar.position.set(0, h / 2 + 0.1, 0.05);
    win.add(topBar);
    const botSill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.48, 0.22, 0.36), trimCreamMat);
    botSill.position.set(0, -h / 2 - 0.11, 0.09);
    win.add(botSill);
    for (const side of [-1, 1]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.2, h, 0.28), trimCreamMat);
      st.position.set(side * (w / 2 + 0.1), 0, 0.05);
      win.add(st);
    }

    // Starry night sky recessed aperture inside the open window
    const nightOpen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), nightBackdropMat);
    nightOpen.position.set(0, 0, -0.02);
    win.add(nightOpen);

    // Twin hinged wooden casement shutters/panes swung AJAR into the barn (~38 deg)
    const sashW = w * 0.49;
    for (const side of [-1, 1]) {
      const sashPivot = new THREE.Group();
      sashPivot.position.set(side * (w * 0.5), 0, 0.08);
      sashPivot.rotation.y = side * -0.68; // visibly open / ajar

      const glassPane = new THREE.Mesh(new THREE.BoxGeometry(sashW - 0.14, h - 0.16, 0.04), nightPaneGlassMat);
      glassPane.position.set(-side * (sashW * 0.5), 0, 0);
      sashPivot.add(glassPane);

      // Wooden casement muntins around ajar pane
      const sashTop = new THREE.Mesh(new THREE.BoxGeometry(sashW, 0.1, 0.09), trimCreamMat);
      sashTop.position.set(-side * (sashW * 0.5), h / 2 - 0.05, 0);
      sashPivot.add(sashTop);
      const sashBot = new THREE.Mesh(new THREE.BoxGeometry(sashW, 0.1, 0.09), trimCreamMat);
      sashBot.position.set(-side * (sashW * 0.5), -h / 2 + 0.05, 0);
      sashPivot.add(sashBot);
      const sashEdge = new THREE.Mesh(new THREE.BoxGeometry(0.1, h, 0.09), trimCreamMat);
      sashEdge.position.set(-side * (sashW - 0.05), 0, 0);
      sashPivot.add(sashEdge);
      const sashMid = new THREE.Mesh(new THREE.BoxGeometry(sashW - 0.1, 0.07, 0.08), trimCreamMat);
      sashMid.position.set(-side * (sashW * 0.5), 0, 0);
      sashPivot.add(sashMid);

      win.add(sashPivot);
    }

    barn.add(win);
  };

  // North & South upper loft windows (ajar) + West & East side windows (ajar)
  buildAjarNightWindow(0, 7.1, -BARN_HALF_DEPTH + 0.06, 0, 3.4, 2.0);
  buildAjarNightWindow(0, 7.1, BARN_HALF_DEPTH - 0.06, Math.PI, 3.0, 1.8);

  for (const wz of [-12.0, -4.0, 4.0, 12.0]) {
    buildAjarNightWindow(-BARN_HALF_WIDTH + 0.06, 5.6, wz, Math.PI / 2, 2.6, 1.45);
    buildAjarNightWindow(BARN_HALF_WIDTH - 0.06, 5.6, wz, -Math.PI / 2, 2.6, 1.45);
  }

  // 7. Four Warm Hanging Cozy Barn Lanterns along the ceiling ridge (kept dynamic for sway & flicker!)
  const dynamicLanternGroup = new THREE.Group();
  dynamicLanternGroup.name = 'DynamicBarnLanterns';
  const lanternZList = [-12.0, -4.0, 4.0, 12.0];
  lanternZList.forEach((lz, idx) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, PEAK - 0.25, lz);

    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 3.6, 6), ironMat);
    rod.position.y = -1.8;
    pivot.add(rod);

    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.84, 0.46, 8, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x24262b,
        normalMap: textures.metalNormal,
        roughness: 0.34,
        metalness: 0.78,
        side: THREE.DoubleSide,
      }),
    );
    shade.position.y = -3.68;
    pivot.add(shade);

    const bulbMaterial = new THREE.MeshStandardMaterial({
      color: 0xffe8b0,
      emissive: 0xffa438,
      emissiveIntensity: 2.1,
      roughness: 0.22,
    });
    const bulb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), bulbMaterial);
    bulb.position.y = -3.88;
    pivot.add(bulb);

    // Protective lantern iron cage ring
    const cageRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.02, 5, 8), ironMat);
    cageRing.rotation.x = Math.PI / 2;
    cageRing.position.y = -3.9;
    pivot.add(cageRing);

    dynamicLanternGroup.add(pivot);
    lanterns.push({
      pivot,
      bulbMaterial,
      basePhase: idx * 1.65,
    });
  });

  // 8. Six Low-Poly Wooden Coops with Golden Straw Nests Inside
  for (const coop of coopShelters) {
    const shelterMesh = createPoultryCoopShelter3D(coop, textures, {
      cedarMat,
      coopSlatMat,
      redWallMat,
      darkInteriorMat,
      trimCreamMat,
      ironMat,
      strawNestMat,
    });
    barn.add(shelterMesh);
  }

  // 9. Wall-Mounted Poultry Feeders ("Comedouros na parede")
  for (const fp of WALL_FEEDER_STATIONS) {
    const feeder = createWallMountedFeeder3D(fp, {
      galvanizedMat,
      plasticRedMat,
      grainMat,
      ironMat,
    });
    barn.add(feeder);
  }

  // 10. Wall-Mounted Poultry Waterers ("Bebedouros na parede")
  for (const wp of WALL_WATERER_STATIONS) {
    const waterer = createWallMountedWaterer3D(wp, {
      plasticRedMat,
      jugWhiteMat,
      waterMat,
      ironMat,
    });
    barn.add(waterer);
  }

  // 11. Handcrafted Barn Scenery Details (All merged by batchStaticGroupByMaterial -> 0 extra FPS cost!)
  // 11a. Stacked Golden Hay Bales with twine straps in barn corners & North loft shelves
  const buildHayBale = (bx: number, by: number, bz: number, rotY = 0) => {
    const baleGroup = new THREE.Group();
    baleGroup.position.set(bx, by, bz);
    baleGroup.rotation.y = rotY;
    const block = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.88, 1.05), strawNestMat);
    block.castShadow = true;
    block.receiveShadow = true;
    baleGroup.add(block);
    // Twin twine binding straps around the bale
    for (const sx of [-0.46, 0.46]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.91, 1.08), cedarMat);
      strap.position.x = sx;
      baleGroup.add(strap);
    }
    barn.add(baleGroup);
  };

  // North-West & North-East corner hay stacks (clearly visible in the opening 9:16 mobile view!)
  buildHayBale(-10.8, 0.44, -18.5, 0.14);
  buildHayBale(-9.0, 0.44, -18.7, -0.08);
  buildHayBale(-9.9, 1.32, -18.6, 0.06);

  buildHayBale(10.8, 0.44, -18.5, -0.16);
  buildHayBale(9.0, 0.44, -18.7, 0.1);
  buildHayBale(9.9, 1.32, -18.6, -0.05);

  // South corner hay stacks
  buildHayBale(-13.8, 0.44, 18.2, 0.22);
  buildHayBale(13.8, 0.44, 18.2, -0.2);

  // 11b. Elevated North Hayloft Balcony Beam + Loft Hay Bales + Rustic Leaning Wooden Ladder
  const loftDeck = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.24, 2.8), cedarMat);
  loftDeck.position.set(-10.0, 5.55, -BARN_HALF_DEPTH + 1.45);
  barn.add(loftDeck);
  const loftDeckRight = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.24, 2.8), cedarMat);
  loftDeckRight.position.set(10.0, 5.55, -BARN_HALF_DEPTH + 1.45);
  barn.add(loftDeckRight);
  buildHayBale(-7.2, 6.1, -BARN_HALF_DEPTH + 1.4, 0.08);
  buildHayBale(7.4, 6.1, -BARN_HALF_DEPTH + 1.4, -0.12);

  // Rustic wooden loft ladder leaning near North-East doorway jamb
  const ladderGroup = new THREE.Group();
  ladderGroup.position.set(4.65, 0, -BARN_HALF_DEPTH + 0.92);
  ladderGroup.rotation.x = -0.14;
  for (const side of [-0.32, 0.32]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.09, 5.75, 0.1), cedarMat);
    rail.position.set(side, 2.88, 0);
    rail.castShadow = true;
    ladderGroup.add(rail);
  }
  for (let r = 0; r < 11; r += 1) {
    const rung = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.065, 0.075), trimCreamMat);
    rung.position.set(0, 0.48 + r * 0.48, 0);
    ladderGroup.add(rung);
  }
  barn.add(ladderGroup);

  // 11c. Rustic Farm Props (Galvanized Milk Churn + Wooden Egg Crate near North doorway)
  const buildMilkChurn = (mx: number, mz: number) => {
    const churn = new THREE.Group();
    churn.position.set(mx, 0, mz);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.72, 10), galvanizedMat);
    body.position.y = 0.36;
    body.castShadow = true;
    churn.add(body);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.22, 10), galvanizedMat);
    neck.position.y = 0.82;
    churn.add(neck);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.17, 0.08, 10), ironMat);
    lid.position.y = 0.96;
    churn.add(lid);
    barn.add(churn);
  };
  buildMilkChurn(-4.35, -BARN_HALF_DEPTH + 0.82);
  buildMilkChurn(-3.75, -BARN_HALF_DEPTH + 0.96);

  // Slatted wooden harvest crate beside North-East ladder
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.62, 0.78), coopSlatMat);
  crate.position.set(5.9, 0.31, -BARN_HALF_DEPTH + 0.92);
  crate.rotation.y = -0.18;
  crate.castShadow = true;
  barn.add(crate);

  // 11d. Warm String-Light Bulbs & Soft Volumetric Moonlight Shaft from North Ajar Loft Window
  const bulbGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe49e });
  for (const rz of [-12.0, -4.0, 4.0, 12.0]) {
    for (let b = -3; b <= 3; b += 1) {
      if (b === 0) continue;
      const sx = b * 3.8;
      const sag = Math.cos((b / 3.5) * Math.PI * 0.5) * 0.45;
      const fairyBulb = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 0), bulbGlowMat);
      fairyBulb.position.set(sx, H - 0.55 - sag, rz);
      barn.add(fairyBulb);
    }
  }

  // Batch all static barn geometry by material for mobile draw-call efficiency
  const finalBarnGroup = batchStaticGroupByMaterial(barn);
  finalBarnGroup.add(dynamicLanternGroup);

  // Soft translucent moonlight beam slanting down from the ajar North loft window into the barn aisle
  const moonShaftMat = new THREE.MeshBasicMaterial({
    color: 0x7cb3ff,
    transparent: true,
    opacity: 0.055,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const moonShaft = new THREE.Mesh(new THREE.ConeGeometry(3.4, 11.2, 12, 1, true), moonShaftMat);
  moonShaft.position.set(0, 3.85, -BARN_HALF_DEPTH + 4.4);
  moonShaft.rotation.x = 0.58;
  finalBarnGroup.add(moonShaft);

  return { group: finalBarnGroup, lanterns };
}

/**
 * Low-Poly Natural-Plumage 3D Hen ("branco", "carijó", "marrom", "preto")
 * with feather normal maps on body/wings/tail and warm natural farm silhouette.
 */
export function createVillainChicken3D(
  plumageKind: NaturalPlumageKind,
  plumageHex: number,
  accentHex: number,
  textures: FarmProceduralTextures,
): ChickenRig3D {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const isCarijo = plumageKind === 'carijo';
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: isCarijo ? 0xffffff : plumageHex,
    map: isCarijo ? textures.carijoFeatherColor : null,
    normalMap: textures.featherNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: plumageKind === 'black' ? 0.56 : 0.78,
    metalness: plumageKind === 'black' ? 0.14 : 0.04,
  });

  const accentMaterial = new THREE.MeshStandardMaterial({
    color: accentHex,
    normalMap: textures.featherNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.68,
    metalness: 0.05,
  });

  const combMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    normalMap: textures.eggShellNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 0.48,
    metalness: 0.05,
  });

  const beakMat = new THREE.MeshStandardMaterial({
    color: 0xd99026,
    normalMap: textures.eggShellNormal,
    roughness: 0.38,
    metalness: 0.08,
  });

  const eyeWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xfaf7f0,
    roughness: 0.22,
  });

  const pupilMat = new THREE.MeshStandardMaterial({
    color: 0x111318,
    roughness: 0.12,
    metalness: 0.25,
  });

  // Low-poly faceted hen torso & chest
  const torso = new THREE.Mesh(new THREE.IcosahedronGeometry(0.41, 1), bodyMaterial);
  torso.scale.set(0.95, 0.88, 1.2);
  torso.position.set(0, 0.46, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  const chest = new THREE.Mesh(new THREE.IcosahedronGeometry(0.3, 1), bodyMaterial);
  chest.position.set(0, 0.55, 0.27);
  chest.castShadow = true;
  bodyGroup.add(chest);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.77, 0.33);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.23, 1), bodyMaterial);
  head.position.set(0, 0.14, 0.04);
  head.castShadow = true;
  headGroup.add(head);

  // Natural crimson comb lobes
  for (let i = 0; i < 3; i += 1) {
    const lobe = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07 - i * 0.008, 0), combMat);
    lobe.scale.set(0.55, 1.25, 0.9);
    lobe.position.set(0, 0.36 - i * 0.02, 0.09 - i * 0.09);
    headGroup.add(lobe);
  }

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.23, 5), beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.11, 0.3);
  headGroup.add(beak);

  const wattle = new THREE.Mesh(new THREE.IcosahedronGeometry(0.052, 0), combMat);
  wattle.scale.set(0.85, 1.25, 0.8);
  wattle.position.set(0, 0.01, 0.23);
  headGroup.add(wattle);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), eyeWhiteMat);
    eye.position.set(side * 0.125, 0.185, 0.19);
    headGroup.add(eye);

    const pupil = new THREE.Mesh(new THREE.IcosahedronGeometry(0.026, 0), pupilMat);
    pupil.position.set(side * 0.14, 0.185, 0.232);
    headGroup.add(pupil);
  }

  // Low-poly feathered wings
  const buildWing = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.36, 0.56, 0.02);

    const mainFeather = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.09, 0.36), bodyMaterial);
    mainFeather.position.set(side * 0.2, -0.02, -0.02);
    mainFeather.rotation.z = side * -0.25;
    mainFeather.castShadow = true;
    pivot.add(mainFeather);

    const tipFeather = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.06, 0.24),
      isCarijo ? bodyMaterial : accentMaterial,
    );
    tipFeather.position.set(side * 0.41, -0.07, -0.06);
    tipFeather.rotation.z = side * -0.32;
    pivot.add(tipFeather);

    bodyGroup.add(pivot);
    return pivot;
  };
  const leftWingPivot = buildWing(-1);
  const rightWingPivot = buildWing(1);

  const tailGroup = new THREE.Group();
  tailGroup.position.set(0, 0.54, -0.43);
  for (const ang of [-0.34, 0, 0.34]) {
    const plume = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.4, 0.07),
      isCarijo ? bodyMaterial : accentMaterial,
    );
    plume.position.set(Math.sin(ang) * 0.11, 0.15, -0.06);
    plume.rotation.x = -0.48;
    plume.rotation.z = -ang;
    tailGroup.add(plume);
  }
  bodyGroup.add(tailGroup);

  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.026, 0.24, 5), beakMat);
    leg.position.set(side * 0.13, 0.14, 0.02);
    bodyGroup.add(leg);

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.16), beakMat);
    foot.position.set(side * 0.13, 0.02, 0.05);
    bodyGroup.add(foot);
  }

  const contactShadow = addContactShadowDisc(new THREE.Group(), textures.contactShadow, 0.52, 0.03);
  contactShadow.parent?.remove(contactShadow);

  return {
    root,
    bodyGroup,
    headGroup,
    leftWingPivot,
    rightWingPivot,
    tailGroup,
    bodyMaterial,
    accentMaterial,
    contactShadow,
  };
}

/**
 * Industrial 3D Ceiling Vacuum Unit ("Aspirador do Teto") that descends from the barn rafters
 * on a corrugated telescopic suction hose to vacuum eggs straight up off the floor!
 * Local origin (0, 0, 0) sits at the bottom intake nozzle rim (`world y = f.y`).
 */
export function createHeroFarmer3D(textures: FarmProceduralTextures): HeroFarmerRig3D {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const canisterMaterial = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.34,
    metalness: 0.58,
  });
  const domeMaterial = new THREE.MeshStandardMaterial({
    color: 0x065f46,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.32,
    metalness: 0.65,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xdbe4ee,
    normalMap: textures.metalNormal,
    roughness: 0.24,
    metalness: 0.84,
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    normalMap: textures.metalNormal,
    roughness: 0.42,
    metalness: 0.72,
  });
  const hoseMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    normalMap: textures.metalNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.54,
    metalness: 0.45,
  });
  const vacuumRingMaterial = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: 0x10b981,
    emissiveIntensity: 1.25,
    normalMap: textures.metalNormal,
    roughness: 0.22,
    metalness: 0.35,
  });

  // 1. Wide Flared Bell-Mouth Suction Nozzle (local y = 0.0 .. 0.38)
  const nozzleOuter = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.58, 0.38, 16, 1, true),
    steelMat,
  );
  nozzleOuter.position.y = 0.2;
  nozzleOuter.material.side = THREE.DoubleSide;
  nozzleOuter.castShadow = true;
  bodyGroup.add(nozzleOuter);

  const nozzleInnerCavity = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.48, 0.28, 14),
    new THREE.MeshBasicMaterial({ color: 0x060b12 }),
  );
  nozzleInnerCavity.position.y = 0.23;
  bodyGroup.add(nozzleInnerCavity);

  // Glowing intake rim torus at the nozzle opening
  const intakeRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.58, 0.052, 8, 22),
    vacuumRingMaterial,
  );
  intakeRim.rotation.x = Math.PI / 2;
  intakeRim.position.y = 0.025;
  bodyGroup.add(intakeRim);

  // Protective steel intake bumper collar just above the glowing rim
  const bumperCollar = new THREE.Mesh(
    new THREE.TorusGeometry(0.52, 0.032, 7, 18),
    darkIronMat,
  );
  bumperCollar.rotation.x = Math.PI / 2;
  bumperCollar.position.y = 0.12;
  bodyGroup.add(bumperCollar);

  // 2. High-Speed Spinning Turbo Suction Impeller inside the Nozzle
  const turbineSpinner = new THREE.Group();
  turbineSpinner.position.y = 0.18;
  const turbineHub = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.1, 10), vacuumRingMaterial);
  turbineSpinner.add(turbineHub);
  for (let b = 0; b < 6; b += 1) {
    const angle = (b * Math.PI * 2) / 6;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.024, 0.1), steelMat);
    blade.position.set(Math.cos(angle) * 0.2, 0, Math.sin(angle) * 0.2);
    blade.rotation.y = -angle;
    blade.rotation.x = 0.34;
    turbineSpinner.add(blade);
  }
  bodyGroup.add(turbineSpinner);

  // 3. Neck Coupler & Main Industrial Turbo Canister (local y = 0.38 .. 1.26)
  const neckCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.3, 0.16, 14), darkIronMat);
  neckCollar.position.y = 0.44;
  neckCollar.castShadow = true;
  bodyGroup.add(neckCollar);

  const canisterBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.42, 0.38, 0.56, 16),
    canisterMaterial,
  );
  canisterBody.position.y = 0.78;
  canisterBody.castShadow = true;
  bodyGroup.add(canisterBody);

  // Illuminated waist power band around canister
  const powerBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.438, 0.432, 0.12, 16),
    vacuumRingMaterial,
  );
  powerBand.position.y = 0.77;
  bodyGroup.add(powerBand);

  // Top metallic dome cap + upper collar connecting to telescopic ceiling hose
  const topDome = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.43, 0.22, 16), domeMaterial);
  topDome.position.y = 1.15;
  topDome.castShadow = true;
  bodyGroup.add(topDome);

  const hoseCoupler = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.14, 14), steelMat);
  hoseCoupler.position.y = 1.31;
  bodyGroup.add(hoseCoupler);

  // 4 side turbo exhaust fins / handles for bold industrial silhouette
  for (let s = 0; s < 4; s += 1) {
    const ang = (s * Math.PI) / 2 + Math.PI / 4;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.34, 0.15), steelMat);
    fin.position.set(Math.cos(ang) * 0.44, 0.8, Math.sin(ang) * 0.44);
    fin.rotation.y = -ang;
    bodyGroup.add(fin);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), vacuumRingMaterial);
    beacon.position.set(Math.cos(ang) * 0.44, 0.99, Math.sin(ang) * 0.44);
    bodyGroup.add(beacon);
  }

  // 4. Telescopic Corrugated Ceiling Hose (scaled dynamically from local y = 1.34 up to BARN_ROOF_PEAK)
  const hoseShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.165, 0.175, 1, 12),
    hoseMat,
  );
  hoseShaft.position.y = 1.84;
  hoseShaft.castShadow = true;
  root.add(hoseShaft);

  const hoseRings: THREE.Mesh[] = [];
  const hoseRingGeo = new THREE.TorusGeometry(0.195, 0.03, 6, 14);
  for (let r = 0; r < 6; r += 1) {
    const ring = new THREE.Mesh(hoseRingGeo, steelMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.6 + r * 0.6;
    root.add(ring);
    hoseRings.push(ring);
  }

  // Heavy Ceiling Anchor Flange staying mounted at the barn rafters overhead
  const ceilingFlange = new THREE.Group();
  const flangePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.44, 0.24, 14), darkIronMat);
  ceilingFlange.add(flangePlate);
  const flangeRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.48, 0.045, 7, 16),
    vacuumRingMaterial,
  );
  flangeRing.rotation.x = Math.PI / 2;
  flangeRing.position.y = -0.11;
  ceilingFlange.add(flangeRing);
  ceilingFlange.position.y = BARN_WALL_HEIGHT;
  root.add(ceilingFlange);

  // 5. Downward Translucent Suction Vortex Cone (unit height 1, scaled dynamically to reach barn floor)
  const suctionConeMaterial = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.2,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const suctionCone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.56, 1.38, 1, 16, 1, true),
    suctionConeMaterial,
  );
  suctionCone.position.y = -0.5;
  root.add(suctionCone);

  // 3 Animated Airflow Suction Rings rushing UP from the floor into the nozzle
  const airflowRings: Array<{ mesh: THREE.Mesh; material: THREE.MeshBasicMaterial }> = [];
  const airflowGeo = new THREE.TorusGeometry(0.75, 0.028, 6, 18);
  for (let r = 0; r < 3; r += 1) {
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x6ee7b7,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(airflowGeo, ringMat);
    ringMesh.rotation.x = Math.PI / 2;
    root.add(ringMesh);
    airflowRings.push({ mesh: ringMesh, material: ringMat });
  }

  // 6. Ground Suction Target Halo + Contact Shadow (kept pinned at barn floor y = 0.03-0.05)
  const floorGlowMaterial = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const floorGlowRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 1.32, 22), floorGlowMaterial);
  floorGlowRing.rotation.x = -Math.PI / 2;
  floorGlowRing.position.y = -1.6;
  root.add(floorGlowRing);

  const contactShadow = addContactShadowDisc(root, textures.contactShadow, 1.18, 0.025);
  root.visible = false;

  return {
    root,
    bodyGroup,
    hoseShaft,
    hoseRings,
    ceilingFlange,
    turbineSpinner,
    suctionCone,
    suctionConeMaterial,
    airflowRings,
    floorGlowRing,
    floorGlowMaterial,
    canisterMaterial,
    domeMaterial,
    vacuumRingMaterial,
    contactShadow,
  };
}

/**
 * First-Person Farmer Viewmodel attached to camera with normal-mapped woven basket & natural oval eggs.
 */
export function createFirstPersonFarmerViewmodel(
  textures: FarmProceduralTextures,
): FarmerViewmodel3D {
  const root = new THREE.Group();
  root.position.set(0, -0.36, -0.84);

  const woodMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.rawWoodColor,
    normalMap: textures.rawWoodNormal,
    roughness: 0.78,
  });

  const wickerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.wickerColor,
    normalMap: textures.wickerNormal,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughness: 0.85,
    metalness: 0.04,
  });

  const wickerRimMat = new THREE.MeshStandardMaterial({
    color: 0x6b4222,
    normalMap: textures.rawWoodNormal,
    roughness: 0.76,
  });

  const strawLinerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.strawNestColor,
    normalMap: textures.strawNestNormal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.92,
    metalness: 0.02,
  });

  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0x92542b,
    normalMap: textures.fabricNormal,
    roughness: 0.78,
    metalness: 0.04,
  });

  const cuffMat = new THREE.MeshStandardMaterial({
    color: 0x1e3a8a,
    normalMap: textures.fabricNormal,
    roughness: 0.86,
  });

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    normalMap: textures.metalNormal,
    roughness: 0.28,
    metalness: 0.84,
  });

  const hazardYellowMat = new THREE.MeshStandardMaterial({
    color: 0xdca428,
    normalMap: textures.metalNormal,
    roughness: 0.38,
    metalness: 0.2,
  });

  const vacuumRingMaterial = new THREE.MeshStandardMaterial({
    color: 0x34d399,
    emissive: 0x10b981,
    emissiveIntensity: 1.1,
    normalMap: textures.metalNormal,
    roughness: 0.24,
    metalness: 0.35,
  });

  // 0. Default Auto-Collecting Woven Harvest Basket ("Cesta de Coleta") — centered & balanced for 9:16 mobile
  const basketGroup = new THREE.Group();
  basketGroup.position.set(0, -0.14, -0.12);
  basketGroup.rotation.x = 0.14;

  const basketWall = new THREE.Mesh(
    new THREE.CylinderGeometry(0.225, 0.155, 0.185, 18, 1, true),
    wickerMat,
  );
  basketWall.material.side = THREE.DoubleSide;
  basketGroup.add(basketWall);

  const basketBottom = new THREE.Mesh(new THREE.CircleGeometry(0.155, 16), wickerRimMat);
  basketBottom.rotation.x = -Math.PI / 2;
  basketBottom.position.y = -0.09;
  basketGroup.add(basketBottom);

  // Soft golden straw lining cushion inside the basket
  const strawPad = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, 0.04, 14), strawLinerMat);
  strawPad.position.y = -0.068;
  basketGroup.add(strawPad);

  const basketRim = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.02, 8, 22), wickerRimMat);
  basketRim.rotation.x = Math.PI / 2;
  basketRim.position.y = 0.092;
  basketGroup.add(basketRim);

  const basketArch = new THREE.Mesh(
    new THREE.TorusGeometry(0.222, 0.015, 8, 22, Math.PI),
    wickerRimMat,
  );
  basketArch.position.y = 0.092;
  basketArch.rotation.x = -0.24;
  basketGroup.add(basketArch);

  // Subtle golden catch-rim halo that flashes crisply whenever an egg lands in the basket
  const basketCatchGlowMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const basketCatchRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.228, 0.014, 6, 20),
    basketCatchGlowMat,
  );
  basketCatchRing.rotation.x = Math.PI / 2;
  basketCatchRing.position.y = 0.104;
  basketGroup.add(basketCatchRing);

  // Symmetric leather-gloved farmer hands gripping the left & right rim edges neatly in 9:16 view
  for (const side of [-1, 1]) {
    const handGroup = new THREE.Group();
    handGroup.position.set(side * 0.228, 0.088, 0.02);
    handGroup.rotation.z = side * -0.22;

    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.044, 0.072), gloveMat);
    palm.position.set(side * 0.012, -0.008, 0.01);
    handGroup.add(palm);

    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.024, 0.044), gloveMat);
    thumb.position.set(side * -0.018, 0.016, 0.004);
    thumb.rotation.z = side * 0.35;
    handGroup.add(thumb);

    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.11, 8), cuffMat);
    wrist.position.set(side * 0.046, -0.04, 0.068);
    wrist.rotation.x = Math.PI * 0.36;
    wrist.rotation.z = side * 0.32;
    handGroup.add(wrist);

    basketGroup.add(handGroup);
  }

  // Natural oval eggs nestled inside the player's basket (fill up 1-by-1 as eggs are collected!)
  const basketEggs: THREE.Mesh[] = [];
  const miniEggGeo = createNaturalOvalEggGeometry(0.45);
  const naturalEggColors = [0xf5f0e6, 0xede2cf, 0xdcc3a1, 0xc4956a, 0xa86f46];
  for (let i = 0; i < 12; i += 1) {
    const ang = i * 2.39996;
    const rad = Math.min(0.135, Math.sqrt(i + 0.5) * 0.044);
    const eMesh = new THREE.Mesh(
      miniEggGeo,
      new THREE.MeshStandardMaterial({
        color: naturalEggColors[i % naturalEggColors.length],
        normalMap: textures.eggShellNormal,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.52,
      }),
    );
    eMesh.position.set(Math.cos(ang) * rad, -0.025 + Math.floor(i / 6) * 0.04, Math.sin(ang) * rad);
    eMesh.rotation.set(Math.PI * 0.45, ang, 0.2);
    eMesh.visible = false;
    basketGroup.add(eMesh);
    basketEggs.push(eMesh);
  }
  root.add(basketGroup);

  // 1. Wheelbarrow (Tier 1)
  const wheelbarrowGroup = new THREE.Group();
  wheelbarrowGroup.visible = false;
  wheelbarrowGroup.position.set(0, -0.22, 0.08);
  for (const side of [-1, 1]) {
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.56, 6), woodMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(side * 0.28, -0.01, -0.08);
    wheelbarrowGroup.add(handle);
  }
  const bucketMat = new THREE.MeshStandardMaterial({
    color: 0x166534,
    normalMap: textures.metalNormal,
    roughness: 0.56,
    metalness: 0.2,
  });
  const tray = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.28), bucketMat);
  tray.position.set(0, -0.1, -0.36);
  tray.rotation.x = 0.2;
  wheelbarrowGroup.add(tray);
  root.add(wheelbarrowGroup);

  // 2. Farm Broom (Tier 2)
  const broomGroup = new THREE.Group();
  broomGroup.visible = false;
  const broomPole = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.1, 6), woodMat);
  broomPole.rotation.x = Math.PI * 0.42;
  broomPole.rotation.z = -0.35;
  broomPole.position.set(0.14, -0.05, -0.32);
  broomGroup.add(broomPole);

  const broomHead = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.1, 0.18),
    new THREE.MeshStandardMaterial({
      color: 0xb98c3e,
      normalMap: textures.strawNestNormal,
      roughness: 0.82,
    }),
  );
  broomHead.position.set(-0.08, -0.16, -0.68);
  broomHead.rotation.y = 0.22;
  broomGroup.add(broomHead);
  root.add(broomGroup);

  // 3. Default First-Person Egg Vacuum ("Aspirador de Ovos") — compact & pushed further away for wide barn visibility
  const vacuumGroup = new THREE.Group();
  vacuumGroup.visible = true;
  vacuumGroup.position.set(0.12, -0.08, -0.14);
  vacuumGroup.rotation.set(-0.08, 0.24, 0.03);
  vacuumGroup.scale.setScalar(0.58);

  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.105, 0.68, 12), steelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0, -0.18);
  vacuumGroup.add(barrel);

  // Glowing emerald/gold suction canister ring + side grip handle
  const hazardBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.104, 0.112, 0.16, 12),
    hazardYellowMat,
  );
  hazardBand.rotation.x = Math.PI / 2;
  hazardBand.position.set(0, 0, -0.05);
  vacuumGroup.add(hazardBand);

  const energyCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.094, 0.098, 0.14, 12),
    vacuumRingMaterial,
  );
  energyCore.rotation.x = Math.PI / 2;
  energyCore.position.set(0, 0, -0.26);
  vacuumGroup.add(energyCore);

  const topHandle = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.24), gloveMat);
  topHandle.position.set(0, 0.11, -0.14);
  vacuumGroup.add(topHandle);

  const nozzleCone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.185, 0.084, 0.26, 12, 1, true),
    steelMat,
  );
  nozzleCone.rotation.x = Math.PI / 2;
  nozzleCone.position.set(0, 0, -0.58);
  nozzleCone.material.side = THREE.DoubleSide;
  vacuumGroup.add(nozzleCone);

  const vacuumGlowRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.188, 0.022, 8, 16),
    vacuumRingMaterial,
  );
  vacuumGlowRing.position.set(0, 0, -0.71);
  vacuumGroup.add(vacuumGlowRing);

  // Exact anchors: inside the glowing nozzle throat + far point along the suction axis
  const nozzleMouthAnchor = new THREE.Object3D();
  nozzleMouthAnchor.position.set(0, 0, -0.68);
  vacuumGroup.add(nozzleMouthAnchor);
  const nozzleFarAnchor = new THREE.Object3D();
  nozzleFarAnchor.position.set(0, 0, -1.68);
  vacuumGroup.add(nozzleFarAnchor);

  // Subtle translucent forward suction vortex cone pulling air & eggs straight from ahead!
  const vacuumSuctionConeMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.12,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const vacuumSuctionCone = new THREE.Mesh(
    new THREE.ConeGeometry(0.36, 0.95, 12, 1, true),
    vacuumSuctionConeMat,
  );
  vacuumSuctionCone.rotation.x = Math.PI / 2;
  vacuumSuctionCone.position.set(0, 0, -1.18);
  vacuumGroup.add(vacuumSuctionCone);

  // 3 glowing airflow rings that rush from ahead INTO the nozzle mouth (suction cue)
  const airflowRingGeo = new THREE.TorusGeometry(0.18, 0.009, 6, 18);
  const vacuumAirflowRings: Array<{ mesh: THREE.Mesh; material: THREE.MeshBasicMaterial }> = [];
  for (let r = 0; r < 3; r += 1) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0x6ee7b7,
      transparent: true,
      opacity: 0.25,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ringMesh = new THREE.Mesh(airflowRingGeo, mat);
    ringMesh.position.set(0, 0, -1.1 - r * 0.35);
    vacuumGroup.add(ringMesh);
    vacuumAirflowRings.push({ mesh: ringMesh, material: mat });
  }

  const vacuumSpinner = new THREE.Group();
  vacuumSpinner.position.set(0, 0, -0.64);
  for (let b = 0; b < 4; b += 1) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.032, 0.016), hazardYellowMat);
    blade.rotation.z = (b * Math.PI) / 4;
    vacuumSpinner.add(blade);
  }
  vacuumGroup.add(vacuumSpinner);
  root.add(vacuumGroup);

  return {
    root,
    basketGroup,
    basketEggs,
    basketCatchGlowMat,
    wheelbarrowGroup,
    broomGroup,
    vacuumGroup,
    vacuumSpinner,
    vacuumGlowRing,
    vacuumRingMaterial,
    vacuumSuctionConeMat,
    vacuumAirflowRings,
    nozzleMouthAnchor,
    nozzleFarAnchor,
  };
}

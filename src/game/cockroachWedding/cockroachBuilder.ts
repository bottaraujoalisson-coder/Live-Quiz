import * as THREE from 'three';
import type { CockroachSkinId, DanceStyle } from './types';
import type { ProceduralTextureSet } from './proceduralTextures';

export interface LegRig {
  hipPivot: THREE.Group;
  kneePivot: THREE.Group;
}

export interface CockroachRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  leftEyeGroup: THREE.Group;
  rightEyeGroup: THREE.Group;
  leftBrow: THREE.Object3D;
  rightBrow: THREE.Object3D;
  mouthPivot: THREE.Group;
  lashesGroup: THREE.Group;
  leftAntenna: THREE.Group;
  rightAntenna: THREE.Group;
  leftArm: THREE.Group;
  leftForearm: THREE.Group;
  rightArm: THREE.Group;
  rightForearm: THREE.Group;
  legs: LegRig[];
  outfitContainer: THREE.Group;
  auraRing: THREE.Mesh | null;
  topCrownExtra: THREE.Group | null;
  topAuraExtra: THREE.Group | null;
  caughtBouquet: THREE.Group | null;
  veilPivot?: THREE.Group;
  singerMouth?: THREE.Mesh;
  boaPivot?: THREE.Group;
  currentSkin: CockroachSkinId | 'groom' | 'bride' | 'band_sax' | 'band_drum' | 'band_singer';
  instrumentPivot?: THREE.Object3D;
}

export interface SharedCockroachAssets {
  geometries: Record<string, THREE.BufferGeometry>;
  materials: Record<string, THREE.Material>;
  carapaceVariants: THREE.MeshStandardMaterial[];
  carapaceDarkVariants: THREE.MeshStandardMaterial[];
  dispose: () => void;
}

const FEMININE_SKINS = new Set<CockroachRig['currentSkin']>([
  'bride',
  'band_singer',
  'ballerina',
  'ballerina_purple',
  'gala_dress',
  'leopard_dress',
  'fitness_crop',
  'party_chic',
  'diva_curls',
  'braids_boho',
]);

function createCurvedAntennaGeometry(sign: 1 | -1): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(sign * 0.08, 0.24, 0.09),
    new THREE.Vector3(sign * 0.25, 0.44, 0.16),
    new THREE.Vector3(sign * 0.44, 0.34, 0.22),
  ]);
  return new THREE.TubeGeometry(curve, 10, 0.013, 5, false);
}

function createSaxophoneGeometry(): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.16, 0.02),
    new THREE.Vector3(0.05, 0.06, 0.18),
    new THREE.Vector3(0.07, -0.14, 0.24),
    new THREE.Vector3(0.08, -0.22, 0.34),
    new THREE.Vector3(0.1, -0.08, 0.44),
  ]);
  return new THREE.TubeGeometry(curve, 14, 0.032, 7, false);
}

/**
 * Sleek charismatic cartoon cockroach torso profile (tapered shoulders & slender waist, less rigid cylinder).
 */
function createCartoonTorsoGeometry(): THREE.LatheGeometry {
  const points = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.185, 0.04),
    new THREE.Vector2(0.256, 0.19),
    new THREE.Vector2(0.244, 0.38),
    new THREE.Vector2(0.218, 0.56),
    new THREE.Vector2(0.175, 0.72),
    new THREE.Vector2(0.105, 0.8),
    new THREE.Vector2(0.0, 0.83),
  ];
  return new THREE.LatheGeometry(points, 16);
}

function createWeddingDressGeometry(): THREE.LatheGeometry {
  const points = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.58, 0.03),
    new THREE.Vector2(0.52, 0.22),
    new THREE.Vector2(0.4, 0.44),
    new THREE.Vector2(0.305, 0.62),
    new THREE.Vector2(0.31, 0.8),
    new THREE.Vector2(0.22, 0.9),
    new THREE.Vector2(0.0, 0.92),
  ];
  return new THREE.LatheGeometry(points, 20);
}

function createGalaDressGeometry(): THREE.LatheGeometry {
  const points = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.5, 0.02),
    new THREE.Vector2(0.44, 0.2),
    new THREE.Vector2(0.33, 0.42),
    new THREE.Vector2(0.275, 0.58),
    new THREE.Vector2(0.305, 0.76),
    new THREE.Vector2(0.215, 0.88),
    new THREE.Vector2(0.0, 0.9),
  ];
  return new THREE.LatheGeometry(points, 18);
}

function createTutuSkirtGeometry(): THREE.LatheGeometry {
  const points = [
    new THREE.Vector2(0.56, 0.0),
    new THREE.Vector2(0.49, 0.06),
    new THREE.Vector2(0.36, 0.14),
    new THREE.Vector2(0.27, 0.24),
    new THREE.Vector2(0.26, 0.31),
  ];
  const geo = new THREE.LatheGeometry(points, 24);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.32) {
      const angle = Math.atan2(z, x);
      const ruffle = Math.sin(angle * 10) * 0.032;
      pos.setY(i, y + ruffle * (r / 0.56));
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function createChicDressGeometry(): THREE.LatheGeometry {
  const points = [
    new THREE.Vector2(0.46, 0.0),
    new THREE.Vector2(0.41, 0.18),
    new THREE.Vector2(0.32, 0.38),
    new THREE.Vector2(0.272, 0.54),
    new THREE.Vector2(0.308, 0.72),
    new THREE.Vector2(0.22, 0.84),
    new THREE.Vector2(0.0, 0.87),
  ];
  return new THREE.LatheGeometry(points, 18);
}

function createDrapedCapeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(
    0.255,
    0.48,
    0.78,
    14,
    6,
    true,
    Math.PI * 0.66,
    Math.PI * 0.68,
  );
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const dropFactor = (0.39 - y) / 0.78;
    const wave = Math.sin(Math.atan2(x, z) * 6) * 0.026 * dropFactor;
    pos.setZ(i, z - dropFactor * dropFactor * 0.16 + wave);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Open-back tailcoat tuxedo jacket for the Groom so his spotted brown carapace & wings remain visible from behind!
 */
function createOpenBackTailcoatGeometry(): THREE.BufferGeometry {
  // Wraps front and sides (~218 degrees centered at +Z), leaving back (-Z) open for spotted wings
  return new THREE.CylinderGeometry(
    0.255,
    0.282,
    0.58,
    16,
    1,
    false,
    -Math.PI * 0.6,
    Math.PI * 1.2,
  );
}

/**
 * Curved, rounded coat-tail skirt panels hugging the Groom's lower carapace flanks
 * (replaces rigid rectangular box flaps and keeps the spotted wing back cleanly visible).
 */
function createCurvedTailcoatFlapGeometry(side: -1 | 1): THREE.BufferGeometry {
  const arcLen = Math.PI * 0.25;
  const startTheta = side === -1 ? Math.PI * 0.62 : Math.PI * 1.13;
  const geo = new THREE.CylinderGeometry(0.268, 0.315, 0.34, 10, 5, true, startTheta, arcLen);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const tDown = (0.17 - y) / 0.34; // 0 at top, 1 at bottom hem
    // Taper corners softly toward a rounded coattail hem hugging the lower shell curve
    const theta = Math.atan2(x, z);
    const normalizedTheta = theta < 0 ? theta + Math.PI * 2 : theta;
    const centerTheta = startTheta + arcLen * 0.5;
    const edgeFactor = Math.min(1, Math.abs(normalizedTheta - centerTheta) / (arcLen * 0.5));
    const roundTrim = edgeFactor * edgeFactor * 0.065 * tDown;
    pos.setY(i, y + roundTrim);
    pos.setZ(i, z - tDown * tDown * 0.045);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createSharedCockroachAssets(
  textures: ProceduralTextureSet,
): SharedCockroachAssets {
  const geometries: Record<string, THREE.BufferGeometry> = {
    torsoShell: createCartoonTorsoGeometry(),
    slimTorsoShell: new THREE.CapsuleGeometry(0.21, 0.44, 5, 10),
    wingHalf: new THREE.SphereGeometry(0.23, 10, 9),
    bellyPlate: new THREE.CapsuleGeometry(0.2, 0.36, 5, 10),
    head: new THREE.SphereGeometry(0.225, 12, 10),
    eyeWhite: new THREE.SphereGeometry(0.078, 10, 8),
    eyePupil: new THREE.SphereGeometry(0.041, 8, 8),
    eyeCatchlight: new THREE.SphereGeometry(0.016, 6, 6),
    eyebrow: new THREE.CapsuleGeometry(0.014, 0.075, 4, 6),
    eyelash: new THREE.BoxGeometry(0.048, 0.011, 0.012),
    cheekBlush: new THREE.SphereGeometry(0.036, 6, 6),
    mouthBack: new THREE.SphereGeometry(0.068, 8, 6, 0, Math.PI * 2, Math.PI * 0.48, Math.PI * 0.52),
    teethStrip: new THREE.BoxGeometry(0.092, 0.022, 0.026),
    singerMouth: new THREE.SphereGeometry(0.046, 8, 8),
    antennaL: createCurvedAntennaGeometry(-1),
    antennaR: createCurvedAntennaGeometry(1),
    upperArm: new THREE.CapsuleGeometry(0.037, 0.145, 4, 7),
    forearm: new THREE.CapsuleGeometry(0.033, 0.14, 4, 7),
    hand: new THREE.SphereGeometry(0.048, 7, 6),
    thigh: new THREE.CapsuleGeometry(0.044, 0.15, 4, 7),
    shin: new THREE.CapsuleGeometry(0.036, 0.16, 4, 7),
    foot: new THREE.SphereGeometry(0.062, 7, 6),
    shadowDisc: new THREE.PlaneGeometry(1.12, 1.12),

    // Outfits & accessories
    tutuSkirt: createTutuSkirtGeometry(),
    bodice: new THREE.CylinderGeometry(0.26, 0.278, 0.42, 14),
    cropTop: new THREE.CylinderGeometry(0.258, 0.272, 0.26, 14),
    shorts: new THREE.CylinderGeometry(0.278, 0.298, 0.22, 14),
    weddingDress: createWeddingDressGeometry(),
    galaDress: createGalaDressGeometry(),
    chicDress: createChicDressGeometry(),
    veil: new THREE.ConeGeometry(0.46, 1.04, 14, 1, true, Math.PI * 0.58, Math.PI * 0.84),
    veilTopLayer: new THREE.ConeGeometry(0.34, 0.58, 12, 1, true, Math.PI * 0.62, Math.PI * 0.76),
    waistRibbon: new THREE.TorusGeometry(0.316, 0.038, 8, 18),
    chicBelt: new THREE.TorusGeometry(0.28, 0.03, 7, 18),
    necklace: new THREE.TorusGeometry(0.215, 0.024, 6, 16),
    vipSash: new THREE.TorusGeometry(0.272, 0.034, 7, 16),
    bowLoop: new THREE.SphereGeometry(0.088, 8, 7),
    tuxJacket: new THREE.CylinderGeometry(0.254, 0.28, 0.56, 14),
    openTailcoat: createOpenBackTailcoatGeometry(),
    tailcoatFlapL: createCurvedTailcoatFlapGeometry(-1),
    tailcoatFlapR: createCurvedTailcoatFlapGeometry(1),
    shirtFront: new THREE.ConeGeometry(0.145, 0.38, 4),
    bowTieWing: new THREE.ConeGeometry(0.052, 0.105, 6),
    neckTie: new THREE.ConeGeometry(0.052, 0.34, 4),
    hatBrim: new THREE.CylinderGeometry(0.37, 0.39, 0.036, 14),
    hatCrown: new THREE.CylinderGeometry(0.19, 0.225, 0.22, 12),
    bucketHat: new THREE.CylinderGeometry(0.21, 0.32, 0.2, 14),
    cowboyBrim: new THREE.TorusGeometry(0.27, 0.062, 6, 14),
    partyConeHat: new THREE.ConeGeometry(0.18, 0.38, 12),
    crownBand: new THREE.CylinderGeometry(0.21, 0.19, 0.13, 12),
    crownSpike: new THREE.ConeGeometry(0.044, 0.14, 5),
    crownGem: new THREE.OctahedronGeometry(0.034, 0),
    pearlBead: new THREE.SphereGeometry(0.028, 6, 6),
    cape: createDrapedCapeGeometry(),
    capeCollar: new THREE.TorusGeometry(0.248, 0.038, 7, 14, Math.PI * 1.15),
    auraRing: new THREE.RingGeometry(0.48, 0.62, 24),
    sunglassLens: new THREE.BoxGeometry(0.11, 0.068, 0.03),
    catEyeFrame: new THREE.ConeGeometry(0.085, 0.13, 4),
    roundLens: new THREE.CylinderGeometry(0.064, 0.064, 0.024, 12),
    sunglassBridge: new THREE.BoxGeometry(0.05, 0.018, 0.024),
    boaPuff: new THREE.SphereGeometry(0.09, 7, 7),
    hairBun: new THREE.SphereGeometry(0.115, 8, 8),
    hairCurl: new THREE.SphereGeometry(0.085, 7, 6),
    hairBraid: new THREE.CapsuleGeometry(0.044, 0.26, 4, 6),
    headband: new THREE.TorusGeometry(0.215, 0.025, 6, 16),
    overallStrap: new THREE.BoxGeometry(0.05, 0.3, 0.06),
    button: new THREE.SphereGeometry(0.028, 6, 6),
    bouquetWrap: new THREE.ConeGeometry(0.105, 0.19, 8),
    flowerHead: new THREE.SphereGeometry(0.052, 7, 6),

    // Band instruments
    saxTube: createSaxophoneGeometry(),
    saxBell: new THREE.ConeGeometry(0.115, 0.16, 10, 1, true),
    drumBody: new THREE.CylinderGeometry(0.27, 0.27, 0.25, 14),
    drumHead: new THREE.CylinderGeometry(0.255, 0.255, 0.265, 14),
    malletStick: new THREE.CylinderGeometry(0.014, 0.014, 0.3, 6),
    malletTip: new THREE.SphereGeometry(0.044, 6, 6),
    micStand: new THREE.CylinderGeometry(0.018, 0.022, 1.12, 6),
    micBase: new THREE.CylinderGeometry(0.18, 0.2, 0.035, 12),
    micHead: new THREE.SphereGeometry(0.064, 10, 8),
  };

  // Stylized matte/satin carapace tonal variations (roughness 0.58-0.68, zero plastic glare!)
  const carapaceShades = ['#8b4524', '#7a3b1e', '#99502c', '#6e3419'];
  const carapaceDarkShades = ['#693118', '#5b2812', '#75381b', '#52220e'];

  const carapaceVariants = carapaceShades.map(
    (hex, idx) =>
      new THREE.MeshStandardMaterial({
        color: hex,
        map: textures.carapaceWing,
        roughness: 0.58 + idx * 0.03,
        metalness: 0.03,
      }),
  );

  const carapaceDarkVariants = carapaceDarkShades.map(
    (hex, idx) =>
      new THREE.MeshStandardMaterial({
        color: hex,
        map: textures.carapaceWing,
        roughness: 0.6 + idx * 0.025,
        metalness: 0.04,
      }),
  );

  const materials: Record<string, THREE.Material> = {
    carapace: carapaceVariants[0],
    carapaceDark: carapaceDarkVariants[0],
    carapaceSpotted: new THREE.MeshStandardMaterial({
      color: '#8f4725',
      map: textures.carapaceSpotted,
      roughness: 0.62,
      metalness: 0.03,
    }),
    belly: new THREE.MeshStandardMaterial({
      color: '#dfa673',
      roughness: 0.72,
      metalness: 0.01,
    }),
    limb: new THREE.MeshStandardMaterial({
      color: '#5a2612',
      roughness: 0.64,
      metalness: 0.03,
    }),
    eyeWhite: new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.22,
      metalness: 0.0,
    }),
    eyePupil: new THREE.MeshStandardMaterial({
      color: '#111116',
      roughness: 0.12,
      metalness: 0.08,
    }),
    catchlight: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    eyebrow: new THREE.MeshStandardMaterial({ color: '#2b1006', roughness: 0.75 }),
    cheekBlush: new THREE.MeshStandardMaterial({
      color: '#f472b6',
      roughness: 0.85,
      transparent: true,
      opacity: 0.55,
    }),
    mouthDark: new THREE.MeshStandardMaterial({
      color: '#450a0a',
      roughness: 0.75,
      side: THREE.DoubleSide,
    }),
    teethWhite: new THREE.MeshStandardMaterial({
      color: '#fffdf7',
      roughness: 0.3,
    }),
    contactShadow: new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    }),

    // Groom & Bride
    tuxedoBlack: new THREE.MeshStandardMaterial({
      color: '#181820',
      roughness: 0.58,
      metalness: 0.06,
    }),
    charcoalSuit: new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.6,
      metalness: 0.06,
    }),
    whiteSatin: new THREE.MeshStandardMaterial({
      color: '#fffcf7',
      roughness: 0.38,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
    bridalVeil: new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#fff7ed',
      emissiveIntensity: 0.14,
      roughness: 0.46,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    crimsonRibbon: new THREE.MeshStandardMaterial({
      color: '#dc2626',
      roughness: 0.4,
      metalness: 0.06,
    }),
    burgundyVest: new THREE.MeshStandardMaterial({
      color: '#881337',
      roughness: 0.54,
    }),
    bouquetGreen: new THREE.MeshStandardMaterial({ color: '#2d6a4f', roughness: 0.75 }),
    pearlWhite: new THREE.MeshStandardMaterial({
      color: '#fefce8',
      roughness: 0.22,
      metalness: 0.18,
    }),

    // Expanded Wardrobe Materials (16+ outfits!)
    ballerinaPink: new THREE.MeshStandardMaterial({
      color: '#f472b6',
      roughness: 0.48,
      side: THREE.DoubleSide,
    }),
    ballerinaTulle: new THREE.MeshStandardMaterial({
      color: '#fbcfe8',
      roughness: 0.54,
      side: THREE.DoubleSide,
    }),
    ballerinaPurple: new THREE.MeshStandardMaterial({
      color: '#9333ea',
      roughness: 0.48,
      side: THREE.DoubleSide,
    }),
    ballerinaLilac: new THREE.MeshStandardMaterial({
      color: '#d8b4fe',
      roughness: 0.54,
      side: THREE.DoubleSide,
    }),
    galaEmerald: new THREE.MeshStandardMaterial({
      color: '#047857',
      roughness: 0.38,
      metalness: 0.16,
      side: THREE.DoubleSide,
    }),
    leopardFabric: new THREE.MeshStandardMaterial({
      map: textures.leopardPrint,
      roughness: 0.58,
      side: THREE.DoubleSide,
    }),
    fitnessCoral: new THREE.MeshStandardMaterial({
      color: '#fb7185',
      roughness: 0.55,
    }),
    fitnessNavy: new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.65,
    }),
    fitnessCyan: new THREE.MeshStandardMaterial({
      color: '#22d3ee',
      roughness: 0.5,
    }),
    cowboyHat: new THREE.MeshStandardMaterial({ color: '#8d5524', roughness: 0.8 }),
    strawHat: new THREE.MeshStandardMaterial({ color: '#e9c46a', roughness: 0.85 }),
    cowboyBand: new THREE.MeshStandardMaterial({ color: '#3b1d0a', roughness: 0.65 }),
    cowboyPlaid: new THREE.MeshStandardMaterial({
      map: textures.plaidShirt,
      roughness: 0.76,
    }),
    bluePlaid: new THREE.MeshStandardMaterial({
      map: textures.plaidBlue,
      roughness: 0.76,
    }),
    suitNavy: new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.58 }),
    goldTie: new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.34, metalness: 0.3 }),
    chicDress: new THREE.MeshStandardMaterial({
      color: '#a21caf',
      roughness: 0.42,
      metalness: 0.14,
      side: THREE.DoubleSide,
    }),
    chicHat: new THREE.MeshStandardMaterial({ color: '#ec4899', roughness: 0.48 }),
    bucketGreen: new THREE.MeshStandardMaterial({ color: '#10b981', roughness: 0.68 }),
    streetOrange: new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.65 }),
    bohoTurquoise: new THREE.MeshStandardMaterial({
      color: '#0891b2',
      roughness: 0.5,
      side: THREE.DoubleSide,
    }),
    divaGoldDress: new THREE.MeshStandardMaterial({
      color: '#ea580c',
      roughness: 0.36,
      metalness: 0.24,
      side: THREE.DoubleSide,
    }),
    discoJacket: new THREE.MeshStandardMaterial({
      color: '#7c3aed',
      emissive: '#4c1d95',
      emissiveIntensity: 0.25,
      roughness: 0.3,
      metalness: 0.55,
    }),
    hairDark: new THREE.MeshStandardMaterial({ color: '#1f1410', roughness: 0.72 }),
    hairAuburn: new THREE.MeshStandardMaterial({ color: '#7c2d12', roughness: 0.7 }),
    hairBlonde: new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.65 }),
    sunglasses: new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.14,
      metalness: 0.72,
    }),
    whiteCatEye: new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.22,
      metalness: 0.12,
    }),
    overallsTeal: new THREE.MeshStandardMaterial({ color: '#0d9488', roughness: 0.64 }),
    overallsYellow: new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.54 }),
    vipGold: new THREE.MeshStandardMaterial({
      color: '#fbbf24',
      emissive: '#b45309',
      emissiveIntensity: 0.48,
      roughness: 0.22,
      metalness: 0.88,
    }),
    vipCape: new THREE.MeshStandardMaterial({
      color: '#991b1b',
      emissive: '#450a0a',
      emissiveIntensity: 0.2,
      roughness: 0.48,
      side: THREE.DoubleSide,
    }),
    vipGem: new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.65,
      roughness: 0.16,
      metalness: 0.2,
    }),
    vipAura: new THREE.MeshBasicMaterial({
      color: '#fde047',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),

    // Band props
    brass: new THREE.MeshStandardMaterial({
      color: '#f5c451',
      roughness: 0.22,
      metalness: 0.9,
    }),
    drumWood: new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.65 }),
    drumSkin: new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.74 }),
    fedoraCream: new THREE.MeshStandardMaterial({ color: '#e7d5b8', roughness: 0.72 }),
    festiveHat: new THREE.MeshStandardMaterial({ color: '#e11d48', roughness: 0.5 }),
    festiveHatGold: new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.45 }),
    pinkBoa: new THREE.MeshStandardMaterial({
      color: '#ff4fa8',
      emissive: '#9d174d',
      emissiveIntensity: 0.22,
      roughness: 0.84,
    }),
    chrome: new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      roughness: 0.2,
      metalness: 0.92,
    }),
    vestPurple: new THREE.MeshStandardMaterial({ color: '#6d28d9', roughness: 0.58 }),
  };

  return {
    geometries,
    materials,
    carapaceVariants,
    carapaceDarkVariants,
    dispose: () => {
      Object.values(geometries).forEach((g) => g.dispose());
      const uniqueMats = new Set<THREE.Material>([
        ...Object.values(materials),
        ...carapaceVariants,
        ...carapaceDarkVariants,
      ]);
      uniqueMats.forEach((m) => m.dispose());
    },
  };
}

function buildArticulatedArm(
  side: -1 | 1,
  assets: SharedCockroachAssets,
): { shoulderPivot: THREE.Group; elbowPivot: THREE.Group } {
  const { geometries: G, materials: M } = assets;
  const shoulderPivot = new THREE.Group();
  shoulderPivot.position.set(side * 0.258, 0.58, 0.04);

  const upperArm = new THREE.Mesh(G.upperArm, M.limb);
  upperArm.position.set(side * 0.02, -0.09, 0);
  upperArm.rotation.z = -side * 0.16;
  shoulderPivot.add(upperArm);

  const elbowPivot = new THREE.Group();
  elbowPivot.position.set(side * 0.044, -0.18, 0);
  shoulderPivot.add(elbowPivot);

  const forearm = new THREE.Mesh(G.forearm, M.limb);
  forearm.position.set(0, -0.09, 0.02);
  forearm.rotation.x = -0.22;
  elbowPivot.add(forearm);

  const hand = new THREE.Mesh(G.hand, M.limb);
  hand.position.set(0, -0.175, 0.045);
  elbowPivot.add(hand);

  return { shoulderPivot, elbowPivot };
}

/**
 * 2-segment articulated leg (Hip -> Thigh -> Knee -> Shin + Foot) so characters genuinely bend knees on the beat!
 */
function buildArticulatedLeg(
  x: number,
  z: number,
  rotZ: number,
  assets: SharedCockroachAssets,
): LegRig {
  const { geometries: G, materials: M } = assets;
  const hipPivot = new THREE.Group();
  hipPivot.position.set(x, 0.06, z);

  const thigh = new THREE.Mesh(G.thigh, M.limb);
  thigh.position.set(0, -0.095, 0);
  thigh.rotation.z = rotZ;
  hipPivot.add(thigh);

  const kneePivot = new THREE.Group();
  kneePivot.position.set(rotZ > 0 ? -0.02 : 0.02, -0.18, 0.01);
  hipPivot.add(kneePivot);

  const shin = new THREE.Mesh(G.shin, M.limb);
  shin.position.set(0, -0.095, 0);
  kneePivot.add(shin);

  const foot = new THREE.Mesh(G.foot, M.limb);
  foot.position.set(0, -0.185, 0.045);
  foot.scale.set(1.0, 0.56, 1.48);
  kneePivot.add(foot);

  return { hipPivot, kneePivot };
}

function buildCatEyeGlasses(
  assets: SharedCockroachAssets,
  frameMat: THREE.Material,
): THREE.Group {
  const { geometries: G, materials: M } = assets;
  const glasses = new THREE.Group();
  glasses.position.set(0, 0.048, 0.225);
  for (const side of [-1, 1] as const) {
    const frame = new THREE.Mesh(G.catEyeFrame, frameMat);
    frame.position.set(side * 0.095, 0.008, 0);
    frame.rotation.z = side * -1.2;
    frame.scale.set(1.05, 1.0, 0.45);
    glasses.add(frame);

    const lens = new THREE.Mesh(G.sunglassLens, M.sunglasses);
    lens.position.set(side * 0.09, 0, 0.015);
    lens.rotation.z = side * 0.16;
    lens.scale.set(0.85, 0.78, 0.7);
    glasses.add(lens);
  }
  glasses.add(new THREE.Mesh(G.sunglassBridge, frameMat));
  return glasses;
}

function buildSunglasses(
  assets: SharedCockroachAssets,
  round = false,
): THREE.Group {
  const { geometries: G, materials: M } = assets;
  const glasses = new THREE.Group();
  glasses.position.set(0, 0.048, 0.228);
  for (const side of [-1, 1] as const) {
    if (round) {
      const lens = new THREE.Mesh(G.roundLens, M.sunglasses);
      lens.rotation.x = Math.PI / 2;
      lens.position.x = side * 0.09;
      glasses.add(lens);
    } else {
      const lens = new THREE.Mesh(G.sunglassLens, M.sunglasses);
      lens.position.x = side * 0.09;
      glasses.add(lens);
    }
  }
  glasses.add(new THREE.Mesh(G.sunglassBridge, M.vipGold));
  return glasses;
}

function buildBaseCockroachRig(
  assets: SharedCockroachAssets,
  skinLabel: CockroachRig['currentSkin'],
  options: {
    slimDressBody?: boolean;
    toneVariant?: number;
    spottedBack?: boolean;
    wideEyes?: boolean;
    castShadow?: boolean;
  } = {},
): CockroachRig {
  const { geometries: G, materials: M } = assets;
  const variantIdx = Math.abs(options.toneVariant ?? 0) % assets.carapaceVariants.length;
  const carapaceMat = options.spottedBack
    ? M.carapaceSpotted
    : assets.carapaceVariants[variantIdx];
  const carapaceDarkMat = options.spottedBack
    ? M.carapaceSpotted
    : assets.carapaceDarkVariants[variantIdx];

  const root = new THREE.Group();

  // Contact shadow grounded at y = 0.015
  const shadow = new THREE.Mesh(G.shadowDisc, M.contactShadow);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  root.add(shadow);

  // Body pivot sits above articulated legs so knees compress cleanly on beat bounce
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.34;
  root.add(bodyPivot);

  if (options.slimDressBody) {
    const torso = new THREE.Mesh(G.slimTorsoShell, carapaceMat);
    torso.position.set(0, 0.38, 0.0);
    torso.scale.set(0.9, 0.96, 0.78);
    if (options.castShadow) torso.castShadow = true;
    bodyPivot.add(torso);
  } else {
    // Stylized pear-shaped cartoon carapace with subtle wing-segment texture
    const torso = new THREE.Mesh(G.torsoShell, carapaceMat);
    torso.position.set(0, -0.02, -0.02);
    torso.scale.set(1.0, 1.02, 0.88);
    if (options.castShadow) torso.castShadow = true;
    bodyPivot.add(torso);

    // Layered back wing shells (visible from behind — especially cute on the Groom's open tailcoat!)
    const leftWing = new THREE.Mesh(G.wingHalf, carapaceDarkMat);
    leftWing.position.set(-0.095, 0.36, -0.155);
    leftWing.scale.set(0.66, 1.64, 0.54);
    leftWing.rotation.z = 0.08;
    bodyPivot.add(leftWing);

    const rightWing = new THREE.Mesh(G.wingHalf, carapaceDarkMat);
    rightWing.position.set(0.095, 0.36, -0.155);
    rightWing.scale.set(0.66, 1.64, 0.54);
    rightWing.rotation.z = -0.08;
    bodyPivot.add(rightWing);

    // Lighter warm tan belly facing forward (+Z)
    const belly = new THREE.Mesh(G.bellyPlate, M.belly);
    belly.position.set(0, 0.34, 0.095);
    belly.scale.set(0.86, 0.92, 0.64);
    bodyPivot.add(belly);
  }

  // Head pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.9, 0.06);
  bodyPivot.add(headPivot);

  const headMesh = new THREE.Mesh(G.head, carapaceMat);
  headMesh.scale.set(1.06, 0.94, 0.98);
  if (options.castShadow) headMesh.castShadow = true;
  headPivot.add(headMesh);

  // Expressive oversized cartoon eyes inside blinkable groups with pupils, catchlights & rosy cheeks
  const eyeScale = options.wideEyes ? 1.22 : 1.0;
  const leftEyeGroup = new THREE.Group();
  leftEyeGroup.position.set(-0.094, 0.048, 0.16);
  headPivot.add(leftEyeGroup);

  const rightEyeGroup = new THREE.Group();
  rightEyeGroup.position.set(0.094, 0.048, 0.16);
  headPivot.add(rightEyeGroup);

  for (const [side, eyeGroup] of [
    [-1, leftEyeGroup],
    [1, rightEyeGroup],
  ] as const) {
    const eyeWhite = new THREE.Mesh(G.eyeWhite, M.eyeWhite);
    eyeWhite.scale.setScalar(eyeScale);
    eyeGroup.add(eyeWhite);

    const pupil = new THREE.Mesh(G.eyePupil, M.eyePupil);
    pupil.position.set(side * 0.002, 0, 0.058 + (options.wideEyes ? 0.015 : 0));
    pupil.scale.setScalar(options.wideEyes ? 0.92 : 1.0);
    eyeGroup.add(pupil);

    const catchlight = new THREE.Mesh(G.eyeCatchlight, M.catchlight);
    catchlight.position.set(side * -0.014, 0.02, 0.088 + (options.wideEyes ? 0.015 : 0));
    eyeGroup.add(catchlight);

    // Subtle rosy cartoon cheek
    const cheek = new THREE.Mesh(G.cheekBlush, M.cheekBlush);
    cheek.position.set(side * 0.15, -0.028, 0.155);
    cheek.scale.set(1.0, 0.68, 0.55);
    headPivot.add(cheek);
  }

  // Tilting expressive eyebrows / eyelids
  const leftBrow = new THREE.Mesh(G.eyebrow, M.eyebrow);
  leftBrow.position.set(-0.095, 0.132, 0.185);
  leftBrow.rotation.z = Math.PI / 2 + 0.14;
  headPivot.add(leftBrow);

  const rightBrow = new THREE.Mesh(G.eyebrow, M.eyebrow);
  rightBrow.position.set(0.095, 0.132, 0.185);
  rightBrow.rotation.z = Math.PI / 2 - 0.14;
  headPivot.add(rightBrow);

  // Feminine eyelashes group (toggled automatically by skin!)
  const lashesGroup = new THREE.Group();
  for (const side of [-1, 1] as const) {
    for (let k = 0; k < 2; k += 1) {
      const lash = new THREE.Mesh(G.eyelash, M.eyebrow);
      lash.position.set(side * (0.148 + k * 0.012), 0.095 - k * 0.024, 0.195);
      lash.rotation.z = side * (0.45 - k * 0.28);
      lashesGroup.add(lash);
    }
  }
  lashesGroup.visible = FEMININE_SKINS.has(skinLabel);
  headPivot.add(lashesGroup);

  // Animated cheerful open smile with cartoon white teeth!
  const mouthPivot = new THREE.Group();
  mouthPivot.position.set(0, -0.048, 0.195);
  const mouthBack = new THREE.Mesh(G.mouthBack, M.mouthDark);
  mouthBack.scale.set(1.15, 0.72, 0.55);
  mouthPivot.add(mouthBack);

  const teeth = new THREE.Mesh(G.teethStrip, M.teethWhite);
  teeth.position.set(0, -0.008, 0.022);
  mouthPivot.add(teeth);
  headPivot.add(mouthPivot);

  // Articulated swaying antennae
  const leftAntenna = new THREE.Group();
  leftAntenna.position.set(-0.075, 0.155, 0.08);
  leftAntenna.add(new THREE.Mesh(G.antennaL, M.limb));
  headPivot.add(leftAntenna);

  const rightAntenna = new THREE.Group();
  rightAntenna.position.set(0.075, 0.155, 0.08);
  rightAntenna.add(new THREE.Mesh(G.antennaR, M.limb));
  headPivot.add(rightAntenna);

  // 2-Segment Articulated Arms (Shoulder -> Elbow -> Forearm -> Hand)
  const leftArmRig = buildArticulatedArm(-1, assets);
  bodyPivot.add(leftArmRig.shoulderPivot);
  const rightArmRig = buildArticulatedArm(1, assets);
  bodyPivot.add(rightArmRig.shoulderPivot);

  // Articulated Legs (Hip -> Thigh -> Knee -> Shin + Foot) for real rhythmic knee-bending!
  const legs: LegRig[] = [
    buildArticulatedLeg(-0.135, 0.04, 0.07, assets),
    buildArticulatedLeg(0.135, 0.04, -0.07, assets),
  ];
  for (const leg of legs) {
    bodyPivot.add(leg.hipPivot);
  }

  const outfitContainer = new THREE.Group();
  bodyPivot.add(outfitContainer);

  return {
    root,
    bodyPivot,
    headPivot,
    leftEyeGroup,
    rightEyeGroup,
    leftBrow,
    rightBrow,
    mouthPivot,
    lashesGroup,
    leftAntenna,
    rightAntenna,
    leftArm: leftArmRig.shoulderPivot,
    leftForearm: leftArmRig.elbowPivot,
    rightArm: rightArmRig.shoulderPivot,
    rightForearm: rightArmRig.elbowPivot,
    legs,
    outfitContainer,
    auraRing: null,
    topCrownExtra: null,
    topAuraExtra: null,
    caughtBouquet: null,
    currentSkin: skinLabel,
  };
}

function clearGroup(group: THREE.Group): void {
  while (group.children.length > 0) {
    group.remove(group.children[0]);
  }
}

function addPearlNecklace(container: THREE.Group, assets: SharedCockroachAssets, y = 0.72): void {
  const { geometries: G, materials: M } = assets;
  const neck = new THREE.Mesh(G.necklace, M.pearlWhite);
  neck.position.set(0, y, 0.05);
  neck.rotation.x = Math.PI / 2 + 0.18;
  container.add(neck);
}

function addGoldChain(container: THREE.Group, assets: SharedCockroachAssets, y = 0.68): void {
  const { geometries: G, materials: M } = assets;
  const chain = new THREE.Mesh(G.necklace, M.vipGold);
  chain.position.set(0, y, 0.06);
  chain.rotation.x = Math.PI / 2 + 0.24;
  chain.scale.set(1.06, 1.06, 1.06);
  container.add(chain);
}

function addBowTie(
  container: THREE.Group,
  assets: SharedCockroachAssets,
  mat: THREE.Material,
  y = 0.66,
  z = 0.245,
): void {
  const { geometries: G } = assets;
  const leftBow = new THREE.Mesh(G.bowTieWing, mat);
  leftBow.position.set(-0.055, y, z);
  leftBow.rotation.z = -Math.PI / 2;
  container.add(leftBow);

  const rightBow = new THREE.Mesh(G.bowTieWing, mat);
  rightBow.position.set(0.055, y, z);
  rightBow.rotation.z = Math.PI / 2;
  container.add(rightBow);

  const center = new THREE.Mesh(G.button, mat);
  center.position.set(0, y, z + 0.005);
  container.add(center);
}

function addHairBun(headPivot: THREE.Group, assets: SharedCockroachAssets, hairMat: THREE.Material, ribbonMat: THREE.Material): void {
  const { geometries: G } = assets;
  const bunGroup = new THREE.Group();
  bunGroup.position.set(0, 0.21, -0.05);
  bunGroup.userData.isSkinExtra = true;
  bunGroup.add(new THREE.Mesh(G.hairBun, hairMat));
  const tie = new THREE.Mesh(G.headband, ribbonMat);
  tie.position.set(0, -0.05, 0);
  tie.rotation.x = Math.PI / 2;
  tie.scale.setScalar(0.55);
  bunGroup.add(tie);
  headPivot.add(bunGroup);
}

function addCurlyWig(headPivot: THREE.Group, assets: SharedCockroachAssets, hairMat: THREE.Material): void {
  const { geometries: G } = assets;
  const wig = new THREE.Group();
  wig.userData.isSkinExtra = true;
  const offsets: [number, number, number][] = [
    [0, 0.19, -0.03],
    [-0.14, 0.15, -0.02],
    [0.14, 0.15, -0.02],
    [-0.19, 0.04, -0.04],
    [0.19, 0.04, -0.04],
    [-0.16, -0.07, -0.05],
    [0.16, -0.07, -0.05],
    [0, 0.12, -0.16],
  ];
  for (const [x, y, z] of offsets) {
    const curl = new THREE.Mesh(G.hairCurl, hairMat);
    curl.position.set(x, y, z);
    wig.add(curl);
  }
  headPivot.add(wig);
}

function addSideBraids(headPivot: THREE.Group, assets: SharedCockroachAssets, hairMat: THREE.Material, tieMat: THREE.Material): void {
  const { geometries: G } = assets;
  const braids = new THREE.Group();
  braids.userData.isSkinExtra = true;
  for (const side of [-1, 1] as const) {
    const top = new THREE.Mesh(G.hairCurl, hairMat);
    top.position.set(side * 0.14, 0.13, -0.02);
    braids.add(top);

    const braid = new THREE.Mesh(G.hairBraid, hairMat);
    braid.position.set(side * 0.21, -0.04, 0.02);
    braid.rotation.z = side * 0.18;
    braids.add(braid);

    const bead = new THREE.Mesh(G.flowerHead, tieMat);
    bead.position.set(side * 0.23, -0.17, 0.03);
    bead.scale.setScalar(0.7);
    braids.add(bead);
  }
  headPivot.add(braids);
}

function addFedoraHat(
  headPivot: THREE.Group,
  assets: SharedCockroachAssets,
  hatMat: THREE.Material,
  bandMat: THREE.Material,
  tiltZ = 0.12,
): void {
  const { geometries: G } = assets;
  const fedora = new THREE.Group();
  fedora.position.set(0, 0.205, 0);
  fedora.rotation.z = tiltZ;
  fedora.userData.isSkinExtra = true;
  fedora.add(new THREE.Mesh(G.hatBrim, hatMat));
  const crown = new THREE.Mesh(G.hatCrown, hatMat);
  crown.position.y = 0.1;
  fedora.add(crown);
  const band = new THREE.Mesh(G.crownBand, bandMat);
  band.position.y = 0.035;
  band.scale.set(1.03, 0.36, 1.03);
  fedora.add(band);
  headPivot.add(fedora);
}

export function applyGuestSkinToRig(
  rig: CockroachRig,
  skin: CockroachSkinId,
  assets: SharedCockroachAssets,
): void {
  const { geometries: G, materials: M } = assets;
  clearGroup(rig.outfitContainer);

  const headExtras = rig.headPivot.children.filter((c) => c.userData.isSkinExtra);
  for (const extra of headExtras) rig.headPivot.remove(extra);
  if (rig.auraRing) {
    rig.root.remove(rig.auraRing);
    rig.auraRing = null;
  }

  rig.currentSkin = skin;
  rig.lashesGroup.visible = FEMININE_SKINS.has(skin);

  if (skin === 'ballerina' || skin === 'ballerina_purple') {
    const mainMat = skin === 'ballerina' ? M.ballerinaPink : M.ballerinaPurple;
    const tulleMat = skin === 'ballerina' ? M.ballerinaTulle : M.ballerinaLilac;

    const bodice = new THREE.Mesh(G.bodice, mainMat);
    bodice.position.set(0, 0.46, 0.01);
    rig.outfitContainer.add(bodice);

    const tutu1 = new THREE.Mesh(G.tutuSkirt, mainMat);
    tutu1.position.set(0, 0.14, 0.01);
    rig.outfitContainer.add(tutu1);

    const tutu2 = new THREE.Mesh(G.tutuSkirt, tulleMat);
    tutu2.position.set(0, 0.18, 0.01);
    tutu2.rotation.y = Math.PI / 10;
    tutu2.scale.set(0.92, 0.94, 0.92);
    rig.outfitContainer.add(tutu2);

    const waistRibbon = new THREE.Mesh(G.chicBelt, tulleMat);
    waistRibbon.position.set(0, 0.36, 0.01);
    waistRibbon.rotation.x = Math.PI / 2;
    rig.outfitContainer.add(waistRibbon);

    addHairBun(rig.headPivot, assets, M.hairDark, mainMat);

    const tiara = new THREE.Mesh(G.crownBand, tulleMat);
    tiara.position.set(0, 0.18, 0.06);
    tiara.scale.set(0.75, 0.48, 0.75);
    tiara.userData.isSkinExtra = true;
    rig.headPivot.add(tiara);
  } else if (skin === 'gala_dress') {
    const gown = new THREE.Mesh(G.galaDress, M.galaEmerald);
    gown.position.set(0, -0.14, 0.01);
    rig.outfitContainer.add(gown);

    const belt = new THREE.Mesh(G.chicBelt, M.vipGold);
    belt.position.set(0, 0.44, 0.01);
    belt.rotation.x = Math.PI / 2;
    rig.outfitContainer.add(belt);

    addPearlNecklace(rig.outfitContainer, assets, 0.71);
    addCurlyWig(rig.headPivot, assets, M.hairDark);
  } else if (skin === 'leopard_dress') {
    const dress = new THREE.Mesh(G.chicDress, M.leopardFabric);
    dress.position.set(0, -0.06, 0.01);
    rig.outfitContainer.add(dress);

    const belt = new THREE.Mesh(G.chicBelt, M.tuxedoBlack);
    belt.position.set(0, 0.48, 0.01);
    belt.rotation.x = Math.PI / 2;
    rig.outfitContainer.add(belt);

    addGoldChain(rig.outfitContainer, assets, 0.7);
    addSideBraids(rig.headPivot, assets, M.hairDark, M.vipGold);

    const glasses = buildCatEyeGlasses(assets, M.whiteCatEye);
    glasses.userData.isSkinExtra = true;
    rig.headPivot.add(glasses);
  } else if (skin === 'fitness_crop') {
    const top = new THREE.Mesh(G.cropTop, M.fitnessCoral);
    top.position.set(0, 0.56, 0.01);
    rig.outfitContainer.add(top);

    const shorts = new THREE.Mesh(G.shorts, M.fitnessNavy);
    shorts.position.set(0, 0.16, 0.01);
    rig.outfitContainer.add(shorts);

    const band = new THREE.Mesh(G.headband, M.fitnessCyan);
    band.position.set(0, 0.13, 0.02);
    band.rotation.x = Math.PI / 2 - 0.2;
    band.userData.isSkinExtra = true;
    rig.headPivot.add(band);

    addHairBun(rig.headPivot, assets, M.hairAuburn, M.fitnessCoral);
  } else if (skin === 'cowboy' || skin === 'straw_country') {
    const isStraw = skin === 'straw_country';
    const shirt = new THREE.Mesh(G.tuxJacket, isStraw ? M.bluePlaid : M.cowboyPlaid);
    shirt.position.set(0, 0.4, 0.02);
    shirt.scale.set(0.96, 0.88, 0.86);
    rig.outfitContainer.add(shirt);

    if (isStraw) {
      addBowTie(rig.outfitContainer, assets, M.crimsonRibbon, 0.65, 0.24);
    } else {
      const bandana = new THREE.Mesh(G.shirtFront, M.crimsonRibbon);
      bandana.position.set(0, 0.62, 0.18);
      bandana.rotation.x = Math.PI;
      bandana.scale.set(1.1, 0.62, 0.7);
      rig.outfitContainer.add(bandana);
    }

    const hatMat = isStraw ? M.strawHat : M.cowboyHat;
    const hatGroup = new THREE.Group();
    hatGroup.position.set(0, 0.195, 0.0);
    hatGroup.rotation.x = -0.14;
    hatGroup.userData.isSkinExtra = true;

    const brim = new THREE.Mesh(G.cowboyBrim, hatMat);
    brim.rotation.x = Math.PI / 2;
    brim.scale.set(1.24, 1.02, 0.45);
    hatGroup.add(brim);

    const crown = new THREE.Mesh(G.hatCrown, hatMat);
    crown.position.y = 0.1;
    hatGroup.add(crown);

    const band = new THREE.Mesh(G.crownBand, isStraw ? M.crimsonRibbon : M.cowboyBand);
    band.position.y = 0.03;
    band.scale.set(1.04, 0.42, 1.04);
    hatGroup.add(band);

    rig.headPivot.add(hatGroup);
  } else if (skin === 'suit' || skin === 'tux_vest') {
    const isVest = skin === 'tux_vest';
    const jacket = new THREE.Mesh(G.tuxJacket, isVest ? M.charcoalSuit : M.suitNavy);
    jacket.position.set(0, 0.39, 0.01);
    jacket.scale.set(0.98, 0.94, 0.88);
    rig.outfitContainer.add(jacket);

    const shirt = new THREE.Mesh(G.shirtFront, M.whiteSatin);
    shirt.position.set(0, 0.56, 0.195);
    shirt.rotation.x = Math.PI;
    shirt.scale.set(0.92, 0.9, 0.5);
    rig.outfitContainer.add(shirt);

    if (isVest) {
      const vestFront = new THREE.Mesh(G.shirtFront, M.burgundyVest);
      vestFront.position.set(0, 0.46, 0.21);
      vestFront.rotation.x = Math.PI;
      vestFront.scale.set(0.84, 0.72, 0.42);
      rig.outfitContainer.add(vestFront);
      addBowTie(rig.outfitContainer, assets, M.goldTie, 0.66, 0.24);
      const shades = buildSunglasses(assets);
      shades.userData.isSkinExtra = true;
      rig.headPivot.add(shades);
    } else {
      addBowTie(rig.outfitContainer, assets, M.crimsonRibbon, 0.65, 0.24);
    }
  } else if (skin === 'party_chic') {
    const dress = new THREE.Mesh(G.chicDress, M.chicDress);
    dress.position.set(0, -0.06, 0.01);
    rig.outfitContainer.add(dress);

    const belt = new THREE.Mesh(G.chicBelt, M.goldTie);
    belt.position.set(0, 0.48, 0.01);
    belt.rotation.x = Math.PI / 2;
    rig.outfitContainer.add(belt);

    for (const side of [-1, 1] as const) {
      const bow = new THREE.Mesh(G.bowLoop, M.goldTie);
      bow.position.set(side * 0.07, 0.48, 0.295);
      bow.scale.set(0.95, 0.55, 0.5);
      rig.outfitContainer.add(bow);
    }

    addFedoraHat(rig.headPivot, assets, M.chicHat, M.vipGold, -0.16);
    const shades = buildSunglasses(assets);
    shades.userData.isSkinExtra = true;
    rig.headPivot.add(shades);
  } else if (skin === 'bucket_street') {
    const tee = new THREE.Mesh(G.tuxJacket, M.streetOrange);
    tee.position.set(0, 0.4, 0.01);
    tee.scale.set(0.96, 0.85, 0.86);
    rig.outfitContainer.add(tee);
    addGoldChain(rig.outfitContainer, assets, 0.68);

    const bucket = new THREE.Mesh(G.bucketHat, M.bucketGreen);
    bucket.position.set(0, 0.22, 0);
    bucket.rotation.z = 0.08;
    bucket.userData.isSkinExtra = true;
    rig.headPivot.add(bucket);

    const shades = buildSunglasses(assets);
    shades.userData.isSkinExtra = true;
    rig.headPivot.add(shades);
  } else if (skin === 'fedora_jazz') {
    const vest = new THREE.Mesh(G.tuxJacket, M.fedoraCream);
    vest.position.set(0, 0.39, 0.01);
    vest.scale.set(0.97, 0.9, 0.87);
    rig.outfitContainer.add(vest);

    const shirt = new THREE.Mesh(G.shirtFront, M.whiteSatin);
    shirt.position.set(0, 0.56, 0.195);
    shirt.rotation.x = Math.PI;
    shirt.scale.set(0.9, 0.88, 0.5);
    rig.outfitContainer.add(shirt);
    addBowTie(rig.outfitContainer, assets, M.tuxedoBlack, 0.65, 0.24);

    addFedoraHat(rig.headPivot, assets, M.fedoraCream, M.cowboyBand, 0.12);
    const glasses = buildSunglasses(assets, true);
    glasses.userData.isSkinExtra = true;
    rig.headPivot.add(glasses);
  } else if (skin === 'diva_curls') {
    const dress = new THREE.Mesh(G.chicDress, M.divaGoldDress);
    dress.position.set(0, -0.06, 0.01);
    rig.outfitContainer.add(dress);
    addPearlNecklace(rig.outfitContainer, assets, 0.71);
    addCurlyWig(rig.headPivot, assets, M.hairBlonde);

    const glasses = buildCatEyeGlasses(assets, M.whiteCatEye);
    glasses.userData.isSkinExtra = true;
    rig.headPivot.add(glasses);
  } else if (skin === 'braids_boho') {
    const dress = new THREE.Mesh(G.chicDress, M.bohoTurquoise);
    dress.position.set(0, -0.06, 0.01);
    rig.outfitContainer.add(dress);

    const belt = new THREE.Mesh(G.chicBelt, M.fitnessCoral);
    belt.position.set(0, 0.48, 0.01);
    belt.rotation.x = Math.PI / 2;
    rig.outfitContainer.add(belt);

    addPearlNecklace(rig.outfitContainer, assets, 0.7);
    addSideBraids(rig.headPivot, assets, M.hairAuburn, M.fitnessCoral);
  } else if (skin === 'overalls') {
    const body = new THREE.Mesh(G.tuxJacket, M.overallsTeal);
    body.position.set(0, 0.33, 0.02);
    body.scale.set(0.97, 0.82, 0.87);
    rig.outfitContainer.add(body);

    for (const side of [-1, 1] as const) {
      const strap = new THREE.Mesh(G.overallStrap, M.overallsYellow);
      strap.position.set(side * 0.11, 0.62, 0.16);
      rig.outfitContainer.add(strap);

      const btn = new THREE.Mesh(G.button, M.vipGold);
      btn.position.set(side * 0.11, 0.52, 0.21);
      rig.outfitContainer.add(btn);
    }

    const bucket = new THREE.Mesh(G.bucketHat, M.overallsYellow);
    bucket.position.set(0, 0.21, 0);
    bucket.rotation.z = -0.1;
    bucket.userData.isSkinExtra = true;
    rig.headPivot.add(bucket);
  } else if (skin === 'disco_glam') {
    const jacket = new THREE.Mesh(G.tuxJacket, M.discoJacket);
    jacket.position.set(0, 0.39, 0.01);
    jacket.scale.set(0.98, 0.92, 0.88);
    rig.outfitContainer.add(jacket);
    addGoldChain(rig.outfitContainer, assets, 0.68);

    const shades = buildSunglasses(assets);
    shades.userData.isSkinExtra = true;
    rig.headPivot.add(shades);
  } else if (skin === 'vip') {
    const royalVest = new THREE.Mesh(G.tuxJacket, M.tuxedoBlack);
    royalVest.position.set(0, 0.4, 0.01);
    royalVest.scale.set(1.0, 0.94, 0.88);
    rig.outfitContainer.add(royalVest);

    const sash = new THREE.Mesh(G.vipSash, M.vipGold);
    sash.position.set(0, 0.44, 0.03);
    sash.rotation.x = Math.PI / 2;
    sash.rotation.y = 0.55;
    rig.outfitContainer.add(sash);

    const capeCollar = new THREE.Mesh(G.capeCollar, M.vipGold);
    capeCollar.position.set(0, 0.65, -0.03);
    capeCollar.rotation.x = Math.PI / 2;
    capeCollar.rotation.z = Math.PI * 0.92;
    rig.outfitContainer.add(capeCollar);

    const cape = new THREE.Mesh(G.cape, M.vipCape);
    cape.position.set(0, 0.26, -0.06);
    cape.rotation.x = -0.14;
    rig.outfitContainer.add(cape);

    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 0.22, 0.01);
    crownGroup.userData.isSkinExtra = true;
    crownGroup.add(new THREE.Mesh(G.crownBand, M.vipGold));

    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(G.crownSpike, M.vipGold);
      spike.position.set(Math.sin(a) * 0.16, 0.12, Math.cos(a) * 0.16);
      crownGroup.add(spike);
    }
    const gem = new THREE.Mesh(G.crownGem, M.vipGem);
    gem.position.set(0, 0.04, 0.2);
    crownGroup.add(gem);
    rig.headPivot.add(crownGroup);

    const auraRing = new THREE.Mesh(G.auraRing, M.vipAura);
    auraRing.rotation.x = -Math.PI / 2;
    auraRing.position.y = 0.035;
    rig.root.add(auraRing);
    rig.auraRing = auraRing;
  }
}

export function buildWeddingBouquetMesh(assets: SharedCockroachAssets): THREE.Group {
  const { geometries: G, materials: M } = assets;
  const bouquet = new THREE.Group();
  const wrap = new THREE.Mesh(G.bouquetWrap, M.bouquetGreen);
  wrap.rotation.x = Math.PI;
  bouquet.add(wrap);
  const fColors = [M.crimsonRibbon, M.whiteSatin, M.ballerinaPink, M.vipGold];
  const fOffsets = [
    [0, 0.1, 0],
    [-0.058, 0.082, 0.04],
    [0.058, 0.082, 0.04],
    [0, 0.085, -0.052],
    [0, 0.12, 0.01],
  ];
  fOffsets.forEach(([fx, fy, fz], idx) => {
    const fl = new THREE.Mesh(G.flowerHead, fColors[idx % fColors.length]);
    fl.position.set(fx, fy, fz);
    bouquet.add(fl);
  });
  return bouquet;
}

export function setGuestStatusExtras(
  rig: CockroachRig,
  isTopGifter: boolean,
  hasBouquet: boolean,
  assets: SharedCockroachAssets,
  sparkleTexture: THREE.Texture,
): void {
  const { geometries: G, materials: M } = assets;

  if (isTopGifter) {
    if (!rig.topAuraExtra) {
      const auraGroup = new THREE.Group();
      const ring = new THREE.Mesh(G.auraRing, M.vipAura);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.045;
      ring.scale.setScalar(1.18);
      auraGroup.add(ring);

      const spMat = new THREE.SpriteMaterial({
        map: sparkleTexture,
        color: '#fde047',
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      for (let i = 0; i < 4; i += 1) {
        const sp = new THREE.Sprite(spMat);
        const ang = (i / 4) * Math.PI * 2;
        sp.position.set(Math.cos(ang) * 0.56, 0.85 + (i % 2) * 0.35, Math.sin(ang) * 0.56);
        sp.scale.setScalar(0.24);
        auraGroup.add(sp);
      }
      rig.root.add(auraGroup);
      rig.topAuraExtra = auraGroup;
    }
    rig.topAuraExtra.visible = true;

    if (!rig.topCrownExtra && rig.currentSkin !== 'vip') {
      const crownGroup = new THREE.Group();
      crownGroup.position.set(0, 0.29, 0.01);
      crownGroup.add(new THREE.Mesh(G.crownBand, M.vipGold));
      for (let i = 0; i < 5; i += 1) {
        const a = (i / 5) * Math.PI * 2;
        const spike = new THREE.Mesh(G.crownSpike, M.vipGold);
        spike.position.set(Math.sin(a) * 0.16, 0.12, Math.cos(a) * 0.16);
        crownGroup.add(spike);
      }
      rig.headPivot.add(crownGroup);
      rig.topCrownExtra = crownGroup;
    }
    if (rig.topCrownExtra) {
      rig.topCrownExtra.visible = rig.currentSkin !== 'vip';
    }
  } else {
    if (rig.topAuraExtra) rig.topAuraExtra.visible = false;
    if (rig.topCrownExtra) rig.topCrownExtra.visible = false;
  }

  if (hasBouquet) {
    if (!rig.caughtBouquet) {
      const bq = buildWeddingBouquetMesh(assets);
      bq.position.set(0, -0.2, 0.08);
      bq.rotation.x = 0.52;
      bq.scale.setScalar(1.08);
      rig.rightForearm.add(bq);
      rig.caughtBouquet = bq;
    }
    rig.caughtBouquet.visible = true;
  } else if (rig.caughtBouquet) {
    rig.caughtBouquet.visible = false;
  }
}

export function buildGuestCockroachRig(
  skin: CockroachSkinId,
  assets: SharedCockroachAssets,
  toneVariant = 0,
): CockroachRig {
  const rig = buildBaseCockroachRig(assets, skin, { toneVariant });
  applyGuestSkinToRig(rig, skin, assets);
  return rig;
}

/**
 * Groom: Black tailcoat tuxedo ("fraque") leaving the spotted brown carapace/wings clearly visible on the back,
 * crisp white dress shirt, red bow tie, and classic top hat.
 */
export function buildGroomRig(assets: SharedCockroachAssets): CockroachRig {
  const { geometries: G, materials: M } = assets;
  const rig = buildBaseCockroachRig(assets, 'groom', {
    spottedBack: true,
    castShadow: true,
  });
  rig.root.scale.setScalar(1.3);

  // Open-back tailcoat so spotted carapace/wings stay prominently visible on his back!
  const jacket = new THREE.Mesh(G.openTailcoat, M.tuxedoBlack);
  jacket.position.set(0, 0.4, 0.015);
  jacket.scale.set(1.02, 0.96, 0.95);
  jacket.castShadow = true;
  rig.outfitContainer.add(jacket);

  // Smooth curved coat-tail flanks hugging the carapace curvature (leaving spotted wings open!)
  const leftCoattail = new THREE.Mesh(G.tailcoatFlapL, M.tuxedoBlack);
  leftCoattail.position.set(0, 0.14, 0.01);
  rig.outfitContainer.add(leftCoattail);

  const rightCoattail = new THREE.Mesh(G.tailcoatFlapR, M.tuxedoBlack);
  rightCoattail.position.set(0, 0.14, 0.01);
  rig.outfitContainer.add(rightCoattail);

  const shirt = new THREE.Mesh(G.shirtFront, M.whiteSatin);
  shirt.position.set(0, 0.57, 0.21);
  shirt.rotation.x = Math.PI;
  shirt.scale.set(0.98, 0.92, 0.52);
  rig.outfitContainer.add(shirt);

  addBowTie(rig.outfitContainer, assets, M.crimsonRibbon, 0.66, 0.255);

  const topHat = new THREE.Group();
  topHat.position.set(0, 0.21, -0.01);
  topHat.rotation.z = -0.08;
  const brim = new THREE.Mesh(G.hatBrim, M.tuxedoBlack);
  brim.scale.set(0.92, 1, 0.92);
  topHat.add(brim);
  const crown = new THREE.Mesh(G.hatCrown, M.tuxedoBlack);
  crown.position.y = 0.13;
  crown.scale.set(0.94, 1.15, 0.94);
  topHat.add(crown);
  const band = new THREE.Mesh(G.crownBand, M.crimsonRibbon);
  band.position.y = 0.04;
  band.scale.set(0.96, 0.36, 0.96);
  topHat.add(band);
  rig.headPivot.add(topHat);

  return rig;
}

/**
 * Bride: Detailed white satin gown with red waist sash & bow, translucent veil,
 * floral & pearl tiara, expressive eyelashes, and bridal bouquet.
 */
export function buildBrideRig(assets: SharedCockroachAssets): CockroachRig {
  const { geometries: G, materials: M } = assets;
  const rig = buildBaseCockroachRig(assets, 'bride', {
    slimDressBody: true,
    castShadow: true,
  });
  rig.root.scale.setScalar(1.26);

  const gown = new THREE.Mesh(G.weddingDress, M.whiteSatin);
  gown.position.set(0, -0.18, 0.01);
  gown.castShadow = true;
  rig.outfitContainer.add(gown);

  // Sculpted flowing bridal train sweeping gracefully behind the skirt
  const trainMesh = new THREE.Mesh(G.weddingDress, M.whiteSatin);
  trainMesh.position.set(0, -0.22, -0.26);
  trainMesh.scale.set(0.76, 0.42, 1.25);
  trainMesh.rotation.x = -0.34;
  rig.outfitContainer.add(trainMesh);

  // Red satin sash & prominent bow at waist
  const waistRibbon = new THREE.Mesh(G.waistRibbon, M.crimsonRibbon);
  waistRibbon.position.set(0, 0.43, 0.01);
  waistRibbon.rotation.x = Math.PI / 2;
  rig.outfitContainer.add(waistRibbon);

  for (const side of [-1, 1] as const) {
    const bow = new THREE.Mesh(G.bowLoop, M.crimsonRibbon);
    bow.position.set(side * 0.098, 0.43, 0.33);
    bow.scale.set(1.24, 0.74, 0.65);
    rig.outfitContainer.add(bow);
  }

  addPearlNecklace(rig.outfitContainer, assets, 0.72);

  // Translucent long 2-layer bridal veil attached to an animated pivot for graceful dance sway!
  const veilPivot = new THREE.Group();
  veilPivot.position.set(0, 0.14, -0.14);
  const veilMain = new THREE.Mesh(G.veil, M.bridalVeil);
  veilMain.position.set(0, -0.46, -0.18);
  veilMain.scale.set(1.12, 1.32, 1.15);
  veilMain.rotation.x = 0.38;
  veilPivot.add(veilMain);

  const veilTop = new THREE.Mesh(G.veilTopLayer, M.bridalVeil);
  veilTop.position.set(0, -0.16, -0.09);
  veilTop.scale.set(1.06, 1.16, 1.06);
  veilTop.rotation.x = 0.44;
  veilPivot.add(veilTop);
  rig.headPivot.add(veilPivot);
  rig.veilPivot = veilPivot;

  // Floral & pearl bridal tiara
  const tiaraGroup = new THREE.Group();
  tiaraGroup.position.set(0, 0.195, 0.03);
  const tiaraBand = new THREE.Mesh(G.crownBand, M.vipGold);
  tiaraBand.scale.set(0.84, 0.38, 0.84);
  tiaraGroup.add(tiaraBand);
  for (let i = 0; i < 5; i += 1) {
    const a = -0.9 + (i / 4) * 1.8;
    const pearl = new THREE.Mesh(
      i % 2 === 0 ? G.flowerHead : G.pearlBead,
      i % 2 === 0 ? M.ballerinaTulle : M.pearlWhite,
    );
    pearl.position.set(Math.sin(a) * 0.17, 0.04 + (i === 2 ? 0.025 : 0), Math.cos(a) * 0.17);
    pearl.scale.setScalar(i % 2 === 0 ? 0.72 : 1.0);
    tiaraGroup.add(pearl);
  }
  rig.headPivot.add(tiaraGroup);

  // Bridal bouquet in left forearm hand
  const bouquet = buildWeddingBouquetMesh(assets);
  bouquet.position.set(0, -0.2, 0.08);
  bouquet.rotation.x = 0.55;
  rig.leftForearm.add(bouquet);

  return rig;
}

export interface LiveBandRigs {
  saxophonist: CockroachRig;
  drummer: CockroachRig;
  singer: CockroachRig;
}

/**
 * 3 charismatic band members on stage:
 * 1. Sopro (Left): Fedora hat, black vest, white shirt, brass sax/clarinet swaying with rhythm.
 * 2. Percussão (Center): Wide excited eyes, huge grin, colorful festive hat, zabumba drum + sticks.
 * 3. Cantora Diva (Right): Tall glamorous cockroach, vibrant pink feather boa, white cat-eye sunglasses & vintage mic.
 */
export function buildLiveBandRigs(assets: SharedCockroachAssets): LiveBandRigs {
  const { geometries: G, materials: M } = assets;

  // 1. Sopro (Left)
  const saxophonist = buildBaseCockroachRig(assets, 'band_sax', {
    toneVariant: 1,
    castShadow: true,
  });
  saxophonist.root.scale.setScalar(1.24);
  const saxVest = new THREE.Mesh(G.tuxJacket, M.tuxedoBlack);
  saxVest.position.set(0, 0.39, 0.01);
  saxVest.scale.set(0.98, 0.92, 0.88);
  saxophonist.outfitContainer.add(saxVest);

  const saxShirt = new THREE.Mesh(G.shirtFront, M.whiteSatin);
  saxShirt.position.set(0, 0.56, 0.195);
  saxShirt.rotation.x = Math.PI;
  saxShirt.scale.set(0.95, 0.9, 0.5);
  saxophonist.outfitContainer.add(saxShirt);

  addFedoraHat(saxophonist.headPivot, assets, M.fedoraCream, M.tuxedoBlack, 0.14);

  const saxGroup = new THREE.Group();
  saxGroup.position.set(0.02, 0.64, 0.14);
  saxGroup.add(new THREE.Mesh(G.saxTube, M.brass));
  const bell = new THREE.Mesh(G.saxBell, M.brass);
  bell.position.set(0.11, -0.02, 0.46);
  bell.rotation.x = 0.45;
  saxGroup.add(bell);
  saxophonist.outfitContainer.add(saxGroup);
  saxophonist.instrumentPivot = saxGroup;

  // 2. Percussão (Center) — Wide excited eyes, huge happy grin, colorful festive hat, zabumba drum!
  const drummer = buildBaseCockroachRig(assets, 'band_drum', {
    toneVariant: 2,
    wideEyes: true,
    castShadow: true,
  });
  drummer.root.scale.setScalar(1.25);
  // Extra wide happy grin
  drummer.mouthPivot.scale.set(1.38, 1.32, 1.0);

  const vest = new THREE.Mesh(G.tuxJacket, M.vestPurple);
  vest.position.set(0, 0.4, 0.01);
  vest.scale.set(0.98, 0.88, 0.88);
  drummer.outfitContainer.add(vest);

  // Colorful festive party hat with pom-pom
  const partyHat = new THREE.Group();
  partyHat.position.set(0, 0.21, 0);
  partyHat.rotation.z = -0.14;
  const hatCone = new THREE.Mesh(G.partyConeHat, M.festiveHat);
  hatCone.position.y = 0.18;
  partyHat.add(hatCone);
  const hatBand = new THREE.Mesh(G.crownBand, M.festiveHatGold);
  hatBand.position.y = 0.04;
  hatBand.scale.set(0.92, 0.36, 0.92);
  partyHat.add(hatBand);
  const pom = new THREE.Mesh(G.flowerHead, M.fitnessCyan);
  pom.position.y = 0.38;
  pom.scale.setScalar(1.1);
  partyHat.add(pom);
  drummer.headPivot.add(partyHat);

  const drumGroup = new THREE.Group();
  drumGroup.position.set(0, 0.4, 0.35);
  const drumShell = new THREE.Mesh(G.drumBody, M.drumWood);
  drumShell.rotation.z = Math.PI / 2;
  drumGroup.add(drumShell);
  const drumHead = new THREE.Mesh(G.drumHead, M.drumSkin);
  drumHead.rotation.z = Math.PI / 2;
  drumGroup.add(drumHead);
  drummer.outfitContainer.add(drumGroup);
  drummer.instrumentPivot = drumGroup;

  for (const [forearm, dir] of [
    [drummer.leftForearm, -1],
    [drummer.rightForearm, 1],
  ] as const) {
    const mallet = new THREE.Group();
    mallet.position.set(dir * 0.02, -0.19, 0.11);
    mallet.rotation.x = 1.25;
    mallet.add(new THREE.Mesh(G.malletStick, M.cowboyHat));
    const tip = new THREE.Mesh(G.malletTip, M.whiteSatin);
    tip.position.y = 0.15;
    mallet.add(tip);
    forearm.add(mallet);
  }

  // 3. Cantora Diva (Right) — Tall stylish diva with vibrant pink feather boa, white cat-eye sunglasses & vintage mic!
  const singer = buildBaseCockroachRig(assets, 'band_singer', {
    slimDressBody: true,
    toneVariant: 0,
    castShadow: true,
  });
  singer.root.scale.setScalar(1.34);

  const singerDress = new THREE.Mesh(G.galaDress, M.crimsonRibbon);
  singerDress.position.set(0, -0.12, 0.01);
  singer.outfitContainer.add(singerDress);

  const boaGroup = new THREE.Group();
  boaGroup.position.set(0, 0.66, 0.04);
  for (let i = 0; i < 11; i += 1) {
    const a = -Math.PI * 0.22 + (i / 10) * Math.PI * 1.44;
    const puff = new THREE.Mesh(G.boaPuff, M.pinkBoa);
    puff.position.set(Math.cos(a) * 0.27, Math.sin(a) * 0.075, Math.sin(a) * 0.19 + 0.04);
    puff.scale.setScalar(0.95 + (i % 2) * 0.18);
    boaGroup.add(puff);
  }
  singer.outfitContainer.add(boaGroup);
  singer.boaPivot = boaGroup;

  // White cat-eye sunglasses ("óculos brancos estilo gatinho")
  const catEyeGlasses = buildCatEyeGlasses(assets, M.whiteCatEye);
  singer.headPivot.add(catEyeGlasses);

  // Expressive singing mouth
  const singerMouth = new THREE.Mesh(G.singerMouth, M.crimsonRibbon);
  singerMouth.position.set(0, -0.064, 0.205);
  singerMouth.scale.set(1.25, 0.72, 0.72);
  singer.headPivot.add(singerMouth);
  singer.singerMouth = singerMouth;

  const micStandGroup = new THREE.Group();
  micStandGroup.position.set(0, 0, 0.48);
  const mBase = new THREE.Mesh(G.micBase, M.tuxedoBlack);
  mBase.position.y = 0.02;
  micStandGroup.add(mBase);
  const mPole = new THREE.Mesh(G.micStand, M.chrome);
  mPole.position.y = 0.56;
  micStandGroup.add(mPole);
  const mHead = new THREE.Mesh(G.micHead, M.chrome);
  mHead.position.set(0, 1.13, -0.03);
  micStandGroup.add(mHead);
  singer.root.add(micStandGroup);
  singer.instrumentPivot = micStandGroup;

  return { saxophonist, drummer, singer };
}

/**
 * Natural pseudo-random eye blinking curve (~140ms crisp blink every 3.0–5.6 seconds per character).
 */
function computeBlinkScaleY(elapsedSec: number, seed: number): number {
  const period = 3.1 + ((Math.abs(seed * 7.31) % 2.6));
  const localTime = (elapsedSec + Math.abs(seed) * 1.93) % period;
  const blinkDuration = 0.14;
  if (localTime > blinkDuration) return 1.0;
  const u = localTime / blinkDuration;
  const close = Math.sin(u * Math.PI);
  return Math.max(0.12, 1.0 - close * 0.88);
}

/**
 * Romantic, lively Brazilian couple dance for Bride & Groom:
 * Coordinated steps, gentle knee bounce, periodic celebratory hands-up moments,
 * natural eye blinks, and flowing bridal veil sway with zero collision.
 */
export function animateCoupleWaltz(
  groomRig: CockroachRig,
  brideRig: CockroachRig,
  elapsedSec: number,
  beatPulse: number,
  beatPhase: number,
  danceEnergy = 1.0,
  isKissing = false,
): void {
  const e = Math.max(0.2, danceEnergy);
  const beatAngle = beatPhase * Math.PI * 2;
  const t = elapsedSec * (3.2 + 0.7 * Math.min(1, e));
  const sway = Math.sin(t * 0.5) * e;
  const groove = Math.sin(t) * e;
  const kneeDip = (Math.max(0, Math.sin(beatAngle)) * 0.22 + beatPulse * 0.14) * e;
  const bounce = (Math.abs(Math.cos(beatAngle * 0.5)) * 0.068 + beatPulse * 0.065) * e;

  // Periodic choreography phases:
  // 1) Celebratory hands-up (7.8s..9.8s)
  // 2) Graceful bridal spin (4.0s..5.6s)
  // 3) Romantic hand-on-heart gesture (1.2s..3.0s)
  const cycle = elapsedSec % 12.0;
  const celebBlend =
    !isKissing && cycle > 9.4 && cycle < 11.6
      ? Math.sin(((cycle - 9.4) / 2.2) * Math.PI) * Math.min(1, e + 0.2)
      : 0;
  const spinBlend =
    !isKissing && cycle > 4.6 && cycle < 6.4
      ? Math.sin(((cycle - 4.6) / 1.8) * Math.PI)
      : 0;
  const heartBlend =
    !isKissing && cycle > 1.2 && cycle < 3.2
      ? Math.sin(((cycle - 1.2) / 2.0) * Math.PI)
      : 0;
  const kissBlend = isKissing ? 1.0 : 0.0;

  groomRig.bodyPivot.position.y = 0.34 + bounce - kneeDip * 0.14 + celebBlend * 0.08 + kissBlend * 0.05;
  brideRig.bodyPivot.position.y = 0.34 + bounce * 0.96 - kneeDip * 0.13 + celebBlend * 0.08 + kissBlend * 0.05;

  // Gentle inward lean during kiss (without intersecting heads/arms)
  groomRig.bodyPivot.rotation.z = sway * 0.095 * (1 - kissBlend) - kissBlend * 0.13;
  groomRig.bodyPivot.rotation.y = groove * 0.09 * (1 - kissBlend);
  brideRig.bodyPivot.rotation.z = -sway * 0.095 * (1 - kissBlend) + kissBlend * 0.13;
  brideRig.bodyPivot.rotation.y =
    -groove * 0.09 * (1 - kissBlend) + spinBlend * Math.PI * 2;

  // Affectionate leaning head tilts + cheerful eyebrows + natural independent blinking
  groomRig.headPivot.rotation.z = -0.08 + sway * 0.07 - kissBlend * 0.14;
  groomRig.headPivot.rotation.x = 0.05 + Math.sin(t) * 0.06 * e + beatPulse * 0.08 + kissBlend * 0.08;
  brideRig.headPivot.rotation.z = 0.08 - sway * 0.07 + kissBlend * 0.14;
  brideRig.headPivot.rotation.x = 0.04 + Math.sin(t + 0.4) * 0.06 * e + beatPulse * 0.08 + kissBlend * 0.08;

  const groomBlink = isKissing ? 0.18 : computeBlinkScaleY(elapsedSec, 1.37);
  groomRig.leftEyeGroup.scale.y = groomBlink;
  groomRig.rightEyeGroup.scale.y = groomBlink;

  const brideBlink = isKissing ? 0.18 : computeBlinkScaleY(elapsedSec, 4.91);
  brideRig.leftEyeGroup.scale.y = brideBlink;
  brideRig.rightEyeGroup.scale.y = brideBlink;

  groomRig.leftBrow.rotation.z = Math.PI / 2 + 0.14 + beatPulse * 0.12 + kissBlend * 0.18;
  groomRig.rightBrow.rotation.z = Math.PI / 2 - 0.14 - beatPulse * 0.12 - kissBlend * 0.18;
  brideRig.leftBrow.rotation.z = Math.PI / 2 + 0.18 + beatPulse * 0.12 + kissBlend * 0.18;
  brideRig.rightBrow.rotation.z = Math.PI / 2 - 0.18 - beatPulse * 0.12 - kissBlend * 0.18;

  groomRig.mouthPivot.scale.y = 0.95 + beatPulse * 0.22 + celebBlend * 0.25 + kissBlend * 0.3;
  brideRig.mouthPivot.scale.y = 0.95 + beatPulse * 0.22 + celebBlend * 0.25 + kissBlend * 0.3;

  // Graceful trailing bridal veil sway lagging slightly behind the waltz & spin!
  if (brideRig.veilPivot) {
    brideRig.veilPivot.rotation.z = -sway * 0.22 - Math.sin(t * 0.85 - 0.45) * 0.14 - spinBlend * 0.35;
    brideRig.veilPivot.rotation.x = 0.08 + Math.abs(groove) * 0.14 + beatPulse * 0.16 + spinBlend * 0.28;
  }

  // Secondary physics antennae inertia
  groomRig.leftAntenna.rotation.z = 0.14 + Math.sin(t * 1.3 - 0.35) * 0.18;
  groomRig.rightAntenna.rotation.z = -0.14 - Math.cos(t * 1.3 - 0.35) * 0.18;
  brideRig.leftAntenna.rotation.z = 0.14 + Math.cos(t * 1.3 - 0.35) * 0.18;
  brideRig.rightAntenna.rotation.z = -0.14 - Math.sin(t * 1.3 - 0.35) * 0.18;

  // Arms: waltz hold + hand-on-heart gesture + celebratory hands-up + kiss embrace
  const handLift = Math.sin(t * 0.5) * 0.13 * e + beatPulse * 0.1 + celebBlend * 1.12;
  groomRig.leftArm.rotation.set(-0.82 - handLift - kissBlend * 0.3, 0, -0.34 + celebBlend * 0.52);
  groomRig.leftForearm.rotation.set(-0.74 + celebBlend * 0.38, 0, 0.22);

  // Groom right hand gently rests on heart during heartBlend!
  groomRig.rightArm.rotation.set(
    -0.68 - celebBlend * 1.32 - heartBlend * 0.45,
    0,
    0.36 - celebBlend * 0.56 - heartBlend * 0.62,
  );
  groomRig.rightForearm.rotation.set(-0.64 + celebBlend * 0.34 - heartBlend * 0.65, 0, 0.38 * (1 - celebBlend) + heartBlend * 0.55);

  brideRig.rightArm.rotation.set(-0.84 - handLift - kissBlend * 0.3, 0, 0.34 - celebBlend * 0.52);
  brideRig.rightForearm.rotation.set(-0.74 + celebBlend * 0.38, 0, -0.22);

  brideRig.leftArm.rotation.set(-0.46 - celebBlend * 1.45 - heartBlend * 0.38, 0, 0.46 + sway * 0.08 + heartBlend * 0.48);
  brideRig.leftForearm.rotation.set(-0.78 + celebBlend * 0.38 - heartBlend * 0.4, 0, -0.16 - heartBlend * 0.35);

  // Articulated hip + knee step choreography
  for (let i = 0; i < groomRig.legs.length; i += 1) {
    const sign = i === 0 ? 1 : -1;
    const step = Math.sin(t + i * Math.PI) * 0.22 * e * (1 - kissBlend * 0.7);
    groomRig.legs[i].hipPivot.rotation.x = step - kneeDip * 0.7;
    groomRig.legs[i].kneePivot.rotation.x = Math.max(0, kneeDip * 1.35 + sign * step * 0.4);
    brideRig.legs[i].hipPivot.rotation.x = -step - kneeDip * 0.65;
    brideRig.legs[i].kneePivot.rotation.x = Math.max(0, kneeDip * 1.25 - sign * step * 0.4);
  }
}

/**
 * Animates the 3 live band musicians with high concert energy tightly locked to BPM & bass peaks!
 */
export function animateBandMusician(
  rig: CockroachRig,
  role: 'sax' | 'drum' | 'singer',
  elapsedSec: number,
  beatPulse: number,
  beatPhase: number,
  danceEnergy = 1.0,
): void {
  const e = Math.max(0.22, danceEnergy);
  const phase = role === 'sax' ? 0.3 : role === 'drum' ? 0.0 : 1.4;
  const beatAngle = beatPhase * Math.PI * 2;
  const t = elapsedSec * 4.8 + phase;
  const groove = Math.sin(t) * e;
  const kneeBend = (Math.max(0, Math.sin(beatAngle)) * 0.3 + beatPulse * 0.28) * e;

  rig.bodyPivot.position.y = 0.34 + beatPulse * 0.125 * e - kneeBend * 0.15;
  rig.bodyPivot.rotation.z = groove * (role === 'singer' ? 0.2 : 0.13);
  rig.bodyPivot.rotation.y = Math.sin(t * 0.5) * (role === 'singer' ? 0.32 : 0.18) * e;

  rig.headPivot.rotation.z = -groove * 0.15;
  rig.headPivot.rotation.x = Math.sin(t) * 0.11 * e + beatPulse * 0.17;
  rig.leftBrow.rotation.z = Math.PI / 2 + 0.16 + beatPulse * 0.2;
  rig.rightBrow.rotation.z = Math.PI / 2 - 0.16 - beatPulse * 0.2;

  const blink = computeBlinkScaleY(elapsedSec, role === 'sax' ? 2.1 : role === 'drum' ? 5.7 : 8.3);
  rig.leftEyeGroup.scale.y = blink;
  rig.rightEyeGroup.scale.y = blink;

  rig.leftAntenna.rotation.z = 0.14 + Math.sin(t * 1.4 - 0.32) * 0.26 * e + beatPulse * 0.18;
  rig.rightAntenna.rotation.z = -0.14 - Math.cos(t * 1.4 - 0.32) * 0.26 * e - beatPulse * 0.18;

  if (role === 'sax') {
    // Expressive jazz/forró sax sway & horn lift on strong beats
    rig.bodyPivot.rotation.x = -0.14 - beatPulse * 0.24 * e;
    rig.headPivot.rotation.x = -0.08 - beatPulse * 0.16 * e;
    rig.leftArm.rotation.set(-0.88 - beatPulse * 0.14, 0, -0.35 + groove * 0.1);
    rig.leftForearm.rotation.set(-0.85, 0, 0.32);
    rig.rightArm.rotation.set(-0.94 - beatPulse * 0.14, 0, 0.35 + groove * 0.1);
    rig.rightForearm.rotation.set(-0.88, 0, -0.32);
    if (rig.instrumentPivot) {
      rig.instrumentPivot.rotation.z = Math.sin(beatAngle * 0.5) * 0.28 * e;
      rig.instrumentPivot.rotation.x = -beatPulse * 0.24 * e;
      rig.instrumentPivot.rotation.y = Math.cos(t * 0.5) * 0.14 * e;
    }
  } else if (role === 'drum') {
    // High-energy zabumba hits snapping right on every bass peak!
    const peakImpact = Math.pow(Math.min(1.2, beatPulse), 0.72);
    const alt = Math.sin(beatAngle * 0.5) >= 0 ? 1 : 0;
    const leftHit = alt ? peakImpact : Math.max(0, Math.sin(beatAngle) * 0.68) * e;
    const rightHit = !alt ? peakImpact : Math.max(0, -Math.sin(beatAngle) * 0.68) * e;

    rig.leftArm.rotation.set(-0.72 - leftHit * 0.68, 0, -0.2);
    rig.leftForearm.rotation.set(-0.5 - leftHit * 0.72, 0, 0.26);
    rig.rightArm.rotation.set(-0.72 - rightHit * 0.68, 0, 0.2);
    rig.rightForearm.rotation.set(-0.5 - rightHit * 0.72, 0, -0.26);
    rig.mouthPivot.scale.y = 1.18 + peakImpact * 0.48;
    if (rig.instrumentPivot) {
      const punch = 1 + peakImpact * 0.2;
      rig.instrumentPivot.scale.set(punch, 1 - peakImpact * 0.06, punch);
      rig.instrumentPivot.rotation.z = (alt ? 1 : -1) * peakImpact * 0.08;
    }
  } else {
    // Diva Singer: energetic figure-8 hip sway ("rebolando"), bouncing pink feather boa & moving vintage mic!
    rig.bodyPivot.position.x = Math.sin(t) * 0.065 * e;
    rig.bodyPivot.rotation.x = 0.04 + Math.sin(t * 2) * 0.07 * e;
    rig.leftArm.rotation.set(-0.98 - beatPulse * 0.18, 0, -0.24 + groove * 0.16);
    rig.leftForearm.rotation.set(-0.85, 0, 0.28);
    rig.rightArm.rotation.set(-0.78 - beatPulse * 0.72, 0, -0.42 + groove * 0.44);
    rig.rightForearm.rotation.set(-0.55 - Math.abs(groove) * 0.42, 0, -0.14);
    if (rig.boaPivot) {
      rig.boaPivot.position.y = 0.66 + beatPulse * 0.075 * e;
      rig.boaPivot.rotation.z = -groove * 0.22;
      rig.boaPivot.rotation.y = Math.cos(t) * 0.16 * e;
    }
    if (rig.instrumentPivot) {
      // Dynamic diva mic stand lean & sway synced to her vocal energy
      rig.instrumentPivot.rotation.z = groove * 0.14;
      rig.instrumentPivot.rotation.x = -0.05 - beatPulse * 0.1 * e;
    }
    if (rig.singerMouth) {
      const mouthOpen = 0.62 + Math.abs(Math.sin(elapsedSec * 8.4)) * 0.98 * e + beatPulse * 0.72;
      rig.singerMouth.scale.set(1.24, mouthOpen, 0.74);
    }
    rig.mouthPivot.visible = false;
  }

  for (let i = 0; i < rig.legs.length; i += 1) {
    const step = Math.sin(t + i * Math.PI) * 0.24 * e;
    rig.legs[i].hipPivot.rotation.x = step - kneeBend * 0.9;
    rig.legs[i].kneePivot.rotation.x = Math.max(0, kneeBend * 1.75);
  }
}

/**
 * BPM-synchronized procedural dance animation with articulated knee-bending,
 * hip sway, alternating arms, expressive eyebrows/smile, natural eye blinking,
 * walk-in stride blending, and gentle silence idle-sway damping!
 */
export function animateCockroachRig(
  rig: CockroachRig,
  elapsedSec: number,
  beatPulse: number,
  beatPhase: number,
  phaseOffset: number,
  jumpProgress: number,
  energy = 1.0,
  danceStyle: DanceStyle = 0,
  isSeated = false,
  walkFactor = 0,
): void {
  const beatAngle = beatPhase * Math.PI * 2 + phaseOffset * 0.2;
  const speed = danceStyle === 3 ? 5.2 : 4.55;
  const t = elapsedSec * speed + phaseOffset;
  const e = Math.max(0.16, energy);
  const groove = Math.sin(t) * e;

  // Natural independent eye blinking for every cockroach on the dance floor & tables!
  const blink = computeBlinkScaleY(elapsedSec, phaseOffset + 0.5);
  rig.leftEyeGroup.scale.y = blink;
  rig.rightEyeGroup.scale.y = blink;

  if (isSeated) {
    // Seated background guest at outdoor white party tables: gentle rhythm bob & clapping/chatting
    rig.bodyPivot.position.y = 0.24 + beatPulse * 0.038 * e;
    rig.bodyPivot.rotation.z = Math.sin(t * 0.55) * 0.08 * e;
    rig.bodyPivot.rotation.y = Math.sin(t * 0.35) * 0.18;
    rig.bodyPivot.rotation.x = 0.05;
    rig.headPivot.rotation.z = -Math.sin(t * 0.55) * 0.1 * e;
    rig.headPivot.rotation.x = beatPulse * 0.09 * e;
    rig.mouthPivot.scale.y = 0.85 + Math.abs(Math.sin(t * 0.9)) * 0.3;
    rig.leftAntenna.rotation.z = 0.14 + Math.sin(t - 0.3) * 0.18;
    rig.rightAntenna.rotation.z = -0.14 - Math.cos(t - 0.3) * 0.18;

    // Seated legs bent 90 degrees at hip & knee!
    for (let i = 0; i < rig.legs.length; i += 1) {
      rig.legs[i].hipPivot.rotation.x = -1.35;
      rig.legs[i].kneePivot.rotation.x = 1.38 + Math.sin(t + i * Math.PI) * 0.12 * e;
    }
    rig.leftArm.rotation.set(-0.55 + Math.sin(t * 0.7) * 0.2 * e, 0, 0.22);
    rig.leftForearm.rotation.set(-0.75, 0, 0.18);
    rig.rightArm.rotation.set(-0.55 - Math.sin(t * 0.7) * 0.2 * e, 0, -0.22);
    rig.rightForearm.rotation.set(-0.75, 0, -0.18);
    return;
  }

  // Cheerful cartoon walk-in cycle while entering from the outer patio edge into their ring slot!
  if (walkFactor > 0.05) {
    const wt = elapsedSec * 11.2 + phaseOffset;
    const stride = Math.sin(wt);
    const bounce = Math.abs(Math.cos(wt)) * 0.09;
    rig.bodyPivot.position.y = 0.34 + bounce;
    rig.bodyPivot.rotation.set(0.11, stride * 0.12, -stride * 0.09);
    rig.headPivot.rotation.set(-0.04 + bounce * 0.5, 0, stride * 0.08);
    rig.leftBrow.rotation.z = Math.PI / 2 + 0.18;
    rig.rightBrow.rotation.z = Math.PI / 2 - 0.18;
    rig.mouthPivot.scale.y = 1.05 + bounce * 1.4;
    rig.leftAntenna.rotation.z = 0.16 + Math.sin(wt - 0.4) * 0.22;
    rig.rightAntenna.rotation.z = -0.16 - Math.cos(wt - 0.4) * 0.22;

    rig.leftArm.rotation.set(stride * 0.65 - 0.18, 0, 0.2);
    rig.leftForearm.rotation.set(-0.52, 0, 0.12);
    rig.rightArm.rotation.set(-stride * 0.65 - 0.18, 0, -0.2);
    rig.rightForearm.rotation.set(-0.52, 0, -0.12);

    for (let i = 0; i < rig.legs.length; i += 1) {
      const legSwing = Math.sin(wt + i * Math.PI);
      rig.legs[i].hipPivot.rotation.x = legSwing * 0.62;
      rig.legs[i].kneePivot.rotation.x = Math.max(0, -legSwing * 0.85 + 0.15);
    }
    return;
  }

  const isJumping = jumpProgress > 0 && jumpProgress < 1;
  const jumpArc = isJumping ? Math.sin(jumpProgress * Math.PI) * 0.96 : 0;
  const spinY = isJumping ? jumpProgress * Math.PI * 2 : 0;

  // Real rhythmic knee flexion on the strong beat (scales smoothly to gentle idle sway in silence!)
  const kneeBend = isJumping
    ? 0.15
    : (Math.max(0, Math.sin(beatAngle)) * 0.3 + beatPulse * 0.36) * e;
  const beatBounceY = beatPulse * 0.13 * e - kneeBend * 0.15;

  rig.bodyPivot.position.y = 0.34 + beatBounceY + jumpArc;

  const style3Spin =
    danceStyle === 3 && e > 0.45 && Math.sin(t * 0.22) > 0.87
      ? ((Math.sin(t * 0.22) - 0.87) / 0.13) * Math.PI * 2
      : 0;

  if (danceStyle === 2) {
    // Rebolado de quadril e ombros
    rig.bodyPivot.rotation.z = Math.sin(t) * 0.19 * e;
    rig.bodyPivot.rotation.y = Math.cos(t * 0.5) * 0.32 * e + spinY;
    rig.bodyPivot.rotation.x = Math.sin(t * 2) * 0.06 * e;
  } else {
    rig.bodyPivot.rotation.z = groove * 0.13;
    rig.bodyPivot.rotation.y = Math.sin(t * 0.5) * 0.2 * e + spinY + style3Spin;
    rig.bodyPivot.rotation.x = beatPulse * 0.07 * e;
  }

  // Head groove + expressive animated eyebrows & happy mouth
  rig.headPivot.rotation.z = -groove * 0.14;
  rig.headPivot.rotation.x = Math.sin(t) * 0.1 * e + beatPulse * 0.15 * e;
  rig.leftBrow.rotation.z = Math.PI / 2 + 0.14 + beatPulse * 0.16 * e + (isJumping ? 0.18 : 0);
  rig.rightBrow.rotation.z = Math.PI / 2 - 0.14 - beatPulse * 0.16 * e - (isJumping ? 0.18 : 0);
  rig.mouthPivot.scale.y = 0.9 + beatPulse * 0.32 * e + (isJumping ? 0.35 : 0);

  // Secondary physics lagged antennae
  const lagT = t - 0.42;
  rig.leftAntenna.rotation.z = 0.14 + Math.sin(lagT * 1.45) * 0.26 * e + beatPulse * 0.22 * e;
  rig.rightAntenna.rotation.z = -0.14 - Math.cos(lagT * 1.45) * 0.26 * e - beatPulse * 0.22 * e;
  rig.leftAntenna.rotation.x = Math.cos(lagT * 1.2) * 0.2 * e;
  rig.rightAntenna.rotation.x = Math.sin(lagT * 1.2) * 0.2 * e;

  // Articulated arm choreography (scales gracefully to relaxed sway during silence)
  if (isJumping) {
    rig.leftArm.rotation.set(-2.45, 0, 0.38);
    rig.leftForearm.rotation.set(-0.3, 0, 0.15);
    rig.rightArm.rotation.set(-2.45, 0, -0.38);
    rig.rightForearm.rotation.set(-0.3, 0, -0.15);
  } else if (danceStyle === 0) {
    const pump = (Math.sin(beatAngle) * 0.65 + beatPulse * 0.25) * e;
    rig.leftArm.rotation.set(-0.56 + pump, 0, 0.24);
    rig.leftForearm.rotation.set(-0.74 - Math.max(0, pump) * 0.3, 0, 0.16);
    rig.rightArm.rotation.set(-0.56 - pump, 0, -0.24);
    rig.rightForearm.rotation.set(-0.74 - Math.max(0, -pump) * 0.3, 0, -0.16);
  } else if (danceStyle === 1) {
    const raise = 0.45 + Math.min(1, e) * 0.55;
    const clap = (beatPulse * 0.42 + Math.abs(Math.sin(beatAngle * 0.5)) * 0.2) * e;
    rig.leftArm.rotation.set(-0.8 - 1.48 * raise, 0, 0.36 - clap);
    rig.leftForearm.rotation.set(-0.55, 0, -0.38 + clap * 0.8);
    rig.rightArm.rotation.set(-0.8 - 1.48 * raise, 0, -0.36 + clap);
    rig.rightForearm.rotation.set(-0.55, 0, 0.38 - clap * 0.8);
  } else if (danceStyle === 2) {
    rig.leftArm.rotation.set(-0.56 - Math.sin(t) * 0.25 * e, 0, 0.4);
    rig.leftForearm.rotation.set(-1.05, 0, -0.42);
    rig.rightArm.rotation.set(-0.56 + Math.sin(t) * 0.25 * e, 0, -0.4);
    rig.rightForearm.rotation.set(-1.05, 0, 0.42);
  } else {
    const wave = (Math.sin(t * 1.4) * 0.38 + beatPulse * 0.42) * e;
    rig.leftArm.rotation.set(-0.9 - 0.6 * Math.min(1, e) - wave * 0.55, 0, 0.54);
    rig.leftForearm.rotation.set(-0.42, 0, 0.12);
    rig.rightArm.rotation.set(-0.9 - 0.6 * Math.min(1, e) + wave * 0.55, 0, -0.54);
    rig.rightForearm.rotation.set(-0.42, 0, -0.12);
  }

  // Real articulated knee-bending & rhythmic foot stepping!
  const stepAmp = danceStyle === 0 || danceStyle === 3 ? 0.28 : 0.2;
  for (let i = 0; i < rig.legs.length; i += 1) {
    const step = Math.sin(beatAngle + i * Math.PI) * stepAmp * e;
    rig.legs[i].hipPivot.rotation.x = step - kneeBend * 0.95;
    rig.legs[i].kneePivot.rotation.x = Math.max(0, kneeBend * 1.85 + Math.max(0, -step) * 0.5);
  }

  if (rig.auraRing) {
    const s = 1.0 + beatPulse * 0.2 * e + Math.sin(elapsedSec * 3.5) * 0.05;
    rig.auraRing.scale.set(s, s, 1);
    rig.auraRing.rotation.z = elapsedSec * 1.4;
  }
  if (rig.topAuraExtra && rig.topAuraExtra.visible) {
    rig.topAuraExtra.rotation.y = elapsedSec * 1.6;
  }
}

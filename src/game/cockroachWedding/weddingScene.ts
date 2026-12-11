import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { PARTY_CONFIG, type QualityTier } from './partyConfig';
import type {
  ActiveCameraShot,
  CameraMode,
  PartyFxCue,
  PartyGuest,
  PerformanceTelemetry,
  ProjectedDotMarker,
  ProjectedGuestOverlay,
  TableGossipBubble,
  VipSpotlightState,
} from './types';
import { STANDARD_SKINS, TABLE_GOSSIP_COMMENTS, AVATAR_PALETTE } from './partyEngine';
import {
  createProceduralTextureSet,
  redrawWeddingSignCanvas,
  type ProceduralTextureSet,
} from './proceduralTextures';
import {
  animateBandMusician,
  animateCockroachRig,
  animateCoupleWaltz,
  buildBrideRig,
  buildGroomRig,
  buildGuestCockroachRig,
  buildLiveBandRigs,
  buildWeddingBouquetMesh,
  createSharedCockroachAssets,
  type CockroachRig,
  type LiveBandRigs,
  type SharedCockroachAssets,
} from './cockroachBuilder';
import { InstancedCockroachCrowd } from './instancedCrowd';
import type { PartyAudioEngine } from './partyAudio';

interface ConfettiParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  vrx: number;
  vry: number;
  scale: number;
  life: number;
  maxLife: number;
  gravityScale: number;
  color: THREE.Color;
}

interface BackgroundTableGuest {
  index: number;
  username: string;
  avatarColor: string;
  rig: CockroachRig;
  worldX: number;
  worldZ: number;
  isSeated: boolean;
  phaseOffset: number;
}

interface SweepingSpotlight {
  cone: THREE.Mesh;
  spotDisc: THREE.Mesh;
  coneMat: THREE.ShaderMaterial;
  discMat: THREE.MeshBasicMaterial;
  normalColor: THREE.Color;
  baladaColor: THREE.Color;
  anchorX: number;
  anchorZ: number;
  speed: number;
  phase: number;
  radius: number;
  targetStageBias: number;
}

export interface SceneUpdateSnapshot {
  guests: readonly PartyGuest[];
  vipSpotlight: VipSpotlightState | null;
  cameraMode: CameraMode;
  forcedActiveShot?: ActiveCameraShot;
  signTitle: string;
  baladaMode: boolean;
  horaCasorioUntil: number;
  coupleKissUntil: number;
  fxQueue: readonly PartyFxCue[];
}

export interface SceneCallbacks {
  onProjectOverlays: (
    overlays: ProjectedGuestOverlay[],
    dots: ProjectedDotMarker[],
    tableBubbles: TableGossipBubble[],
    activeShot: ActiveCameraShot,
    inFrameGuestIds: string[],
    bassEnergy: number,
    vuLevel: number,
    telemetry?: PerformanceTelemetry,
  ) => void;
}

interface StageFloatingSprite {
  sprite: THREE.Sprite;
  active: boolean;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  baseScale: number;
  kind: 'note' | 'heart';
}

interface ActiveBouquetFlight {
  startMs: number;
  durationMs: number;
  startPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  lastSparkSec: number;
}

const AUTO_CAMERA_SEQUENCE: readonly ActiveCameraShot[] = [
  'orbit',
  'band',
  'crowd',
  'couple',
  'focus',
];

const PARTICLE_COUNT = 560;

/**
 * Cone volumétrico suave (ShaderMaterial aditivo com fade vertical + fresnel nas bordas),
 * eliminando qualquer aresta dura de polígono nos fachos de luz.
 */
function createSoftVolumetricConeMaterial(hexColor: string, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(hexColor) },
      uOpacity: { value: opacity },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPosition.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec3 viewDir = normalize(vViewPos);
        float fresnel = pow(abs(dot(normalize(vNormalView), viewDir)), 1.65);
        float topFade = smoothstep(1.0, 0.72, vUv.y);
        float bottomFade = smoothstep(0.0, 0.35, vUv.y);
        float alpha = fresnel * topFade * bottomFade * uOpacity;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}
const PARTICLE_COLORS = [
  '#fbbf24',
  '#f43f5e',
  '#fde047',
  '#f472b6',
  '#38bdf8',
  '#34d399',
  '#ffffff',
];

const BEAM_POOL_SIZE = 7;
const BEAM_DURATION_MS = 1450;

const TABLE_GUEST_NAMES = [
  'TiaCida',
  'TioZeca',
  'PrimaJu',
  'SeuOsvaldo',
  'DonaLurdes',
  'CunhadoLeo',
  'VovoDita',
  'PadrinhoGui',
  'MadrinhaBia',
  'VizinhaSol',
  'PrimoTato',
  'AmigaRafa',
];

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return false;
  }
}

function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function lerpAngle(current: number, target: number, t: number): number {
  let diff = ((target - current + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * t;
}

/**
 * Checks if a guest at (gx, gz) lies inside the frontal sightline cone between
 * the band camera (camX, camZ) and the stage front (0, -9.6).
 */
function isInsideBandSightlineCone(
  gx: number,
  gz: number,
  camX: number,
  camZ: number,
): boolean {
  // Behind camera or behind stage backdrop -> safe
  if (gz > camZ + 0.55 || gz < -11.6) return false;
  const stageZ = -9.6;
  const span = Math.max(0.5, camZ - stageZ);
  const progress = Math.max(0, Math.min(1, (camZ - gz) / span));
  const centerX = camX * (1 - progress);
  // Generous widening cone from 1.95m near camera lens to 5.8m across the entire stage front
  const halfWidth = 1.95 + progress * 3.85;
  return Math.abs(gx - centerX) <= halfWidth;
}

export class CockroachWeddingSceneController {
  private readonly container: HTMLElement;
  private readonly audio: PartyAudioEngine;
  private readonly callbacks: SceneCallbacks;
  private readonly isSoftwareGl: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly envRenderTarget: THREE.WebGLRenderTarget;
  private readonly textures: ProceduralTextureSet;
  private readonly assets: SharedCockroachAssets;

  // Lighting & Balada Mode atmosphere controls (máx. 4 luzes dinâmicas para 45–60 FPS!)
  private readonly skyMat: THREE.MeshBasicMaterial;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly coupleSpotLight: THREE.PointLight;
  private readonly bandGlowLight: THREE.PointLight;
  private baladaMode = false;
  private baladaBlend = 0;
  private horaCasorioUntil = 0;
  private coupleKissUntil = 0;
  private readonly bgWarmColor = new THREE.Color('#241833');
  private readonly bgBaladaColor = new THREE.Color('#090518');
  private readonly fogWarmColor = new THREE.Color('#342038');
  private readonly fogBaladaColor = new THREE.Color('#100826');
  private readonly tempColor = new THREE.Color();

  // Protagonists, Live Band, Stage Vibration Group & GPU-Instanced 500-Cockroach Crowd
  private readonly coupleGroup: THREE.Group;
  private readonly groomRig: CockroachRig;
  private readonly brideRig: CockroachRig;
  private readonly stageGroup: THREE.Group;
  private readonly bandRigs: LiveBandRigs;
  private readonly crowd: InstancedCockroachCrowd;
  private readonly backgroundTableGuests: BackgroundTableGuest[] = [];
  private readonly processedFxIds = new Set<string>();

  // Adaptive Quality & Rolling FPS Governor
  private qualityTier: QualityTier = 'high';
  private currentPixelRatio = 1;
  private readonly fpsRingBuffer = new Float32Array(45);
  private fpsSampleCursor = 0;
  private fpsSampleCount = 0;
  private rollingFps = 60;
  private lowFpsDurationSec = 0;
  private highFpsDurationSec = 0;
  private lastTelemetryAtSec = 0;

  // Active background table gossip state
  private activeTableGossip: {
    id: string;
    guestIndex: number;
    text: string;
    expiresAtSec: number;
  } | null = null;
  private nextTableGossipAtSec = 2.6;
  private tableGossipCursor = 0;

  // Pooled particle InstancedMesh
  private readonly particleMesh: THREE.InstancedMesh;
  private readonly particles: ConfettiParticle[] = [];
  private readonly particleDummy = new THREE.Object3D();

  // Golden interaction & VIP sky beam pool
  private readonly beamPool: THREE.Mesh[] = [];
  private readonly beamMats: THREE.ShaderMaterial[] = [];

  // Sweeping party spotlights + floating fireflies
  private readonly spotlights: SweepingSpotlight[] = [];
  private readonly fireflies: THREE.Points;
  private readonly fireflyBasePos: Float32Array;

  // Animated marquee bulbs, stage speakers, beams & bouquet flight
  private readonly festoonBulbMesh: THREE.InstancedMesh;
  private readonly signBulbMesh: THREE.InstancedMesh;
  private readonly archBulbMesh: THREE.InstancedMesh;
  private readonly stageWoofers: THREE.Mesh[] = [];
  private readonly stageBeamCones: THREE.Mesh[] = [];
  private readonly cakeCandleFlames: THREE.Mesh[] = [];
  private readonly stageSprites: StageFloatingSprite[] = [];
  private nextSaxNoteAtSec = 0.25;
  private nextSingerHeartAtSec = 0.5;
  private nextKissHeartAtSec = 0;
  private readonly flyingBouquetMesh: THREE.Group;
  private activeBouquetFlight: ActiveBouquetFlight | null = null;
  private brideSpinStartMs = -10000;
  private readonly bulbColorTemp = new THREE.Color();
  private readonly disposableEnvGeos: THREE.BufferGeometry[] = [];
  private readonly disposableEnvMats: THREE.Material[] = [];

  // Smooth Cinematic Camera Director state
  private cameraMode: CameraMode = 'auto';
  private autoShotIndex = 0;
  private autoShotTimerSec = 0;
  private autoShotDurationSec: number = PARTY_CONFIG.CAMERA.SHOT_DURATIONS_SEC.orbit;
  private activeShot: ActiveCameraShot = 'orbit';
  private lastBlendShot: ActiveCameraShot = 'orbit';
  private transitionProgress = 1;
  private readonly transitionDurationSec = PARTY_CONFIG.CAMERA.TRANSITION_SEC;
  private readonly transitionFromPos = new THREE.Vector3(0, 13.8, 18.2);
  private readonly transitionFromTarget = new THREE.Vector3(0, 0.9, -0.4);
  private transitionFromFov = 54;

  private readonly camPos = new THREE.Vector3(0, 13.8, 18.2);
  private readonly camTarget = new THREE.Vector3(0, 0.9, -0.4);
  private currentFov = 54;
  private readonly desiredCamPos = new THREE.Vector3(0, 13.8, 18.2);
  private readonly desiredCamTarget = new THREE.Vector3(0, 0.9, -0.4);
  private desiredFov = 54;
  private focusGuestId: string | null = null;

  // Snapshot refs synced from React
  private latestGuests: readonly PartyGuest[] = [];
  private latestVipSpotlight: VipSpotlightState | null = null;
  private currentSignTitle = 'FESTA DAS BARATAS';

  // Reusable projection vectors (zero GC)
  private readonly projVec = new THREE.Vector3();
  private readonly resizeObserver: ResizeObserver;
  private rafId: number | null = null;
  private paceTimeoutId: number | null = null;
  private lastFrameMs = 0;
  private elapsedSec = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    audio: PartyAudioEngine,
    initialSignTitle: string,
    callbacks: SceneCallbacks,
  ) {
    this.container = container;
    this.audio = audio;
    this.callbacks = callbacks;
    this.currentSignTitle = initialSignTitle;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.qualityTier = this.isSoftwareGl ? 'low' : 'high';

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.currentPixelRatio = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, PARTY_CONFIG.QUALITY.MAX_PIXEL_RATIO);
    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Exposição calibrada para jamais estourar o piso creme hexagonal para branco/rosa
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = this.bgWarmColor.clone();
    this.scene.fog = new THREE.FogExp2('#342038', 0.0085);

    this.camera = new THREE.PerspectiveCamera(54, width / height, 0.2, 160);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);

    // Subtle procedural IBL reflections
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = this.pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.42;
    roomEnv.dispose();

    const maxAniso = this.isSoftwareGl ? 1 : this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextureSet(maxAniso, initialSignTitle);
    // Ajusta tiling do piso hexagonal para o pátio ampliado (500 baratas!)
    this.textures.hexFloorColor.repeat.set(9.4, 9.4);
    this.textures.hexFloorBump.repeat.set(9.4, 9.4);
    this.assets = createSharedCockroachAssets(this.textures);

    // Exatamente 4 luzes dinâmicas no total (orçamento rígido para celular 45–60 FPS!)
    // 1. HemisphereLight (pôr-do-sol quente + noite festiva)
    this.hemiLight = new THREE.HemisphereLight('#94a3df', '#4d3221', 0.78);
    this.scene.add(this.hemiLight);

    // 2. Luz principal direcional com sombra pequena e rápida (512x512)
    this.keyLight = new THREE.DirectionalLight('#ffd093', 1.32);
    this.keyLight.position.set(13, 21, 14);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      const sm = PARTY_CONFIG.QUALITY.SHADOW_MAP_SIZE;
      this.keyLight.shadow.mapSize.set(sm, sm);
      this.keyLight.shadow.camera.near = 2;
      this.keyLight.shadow.camera.far = 52;
      this.keyLight.shadow.camera.left = -16;
      this.keyLight.shadow.camera.right = 16;
      this.keyLight.shadow.camera.top = 16;
      this.keyLight.shadow.camera.bottom = -16;
      this.keyLight.shadow.bias = -0.0005;
      this.keyLight.shadow.normalBias = 0.025;
    }
    this.scene.add(this.keyLight);

    // 3. Ponto quente suave destacando os noivos (sem estourar o chão!)
    this.coupleSpotLight = new THREE.PointLight('#ffdf9e', 2.35, 13, 1.55);
    this.coupleSpotLight.position.set(0, 4.6, 0.3);
    this.scene.add(this.coupleSpotLight);

    // 4. Ponto quente destacando a banda no palco
    this.bandGlowLight = new THREE.PointLight('#ffbc61', 2.65, 15, 1.5);
    this.bandGlowLight.position.set(0, 4.0, -8.3);
    this.scene.add(this.bandGlowLight);

    // Stage Group (vibrates gently with live bass energy!)
    this.stageGroup = new THREE.Group();
    this.scene.add(this.stageGroup);

    // Build Upgraded Warm Twilight Outdoor Venue, Marquee Stage & Outer Party Tables
    const built = this.buildWeddingVenue();
    this.skyMat = built.skyMat;
    this.festoonBulbMesh = built.festoonBulbMesh;
    this.signBulbMesh = built.signBulbMesh;
    this.archBulbMesh = built.archBulbMesh;
    this.fireflies = built.fireflies;
    this.fireflyBasePos = built.fireflyBasePos;

    // Motor instanciado na GPU para até 500 baratas com dança em vertex shader
    this.crowd = new InstancedCockroachCrowd(this.textures, !this.isSoftwareGl);
    this.scene.add(this.crowd.group);

    // 3 Sweeping Party / Balada Spotlights com cone volumétrico suave (ShaderMaterial)
    this.buildSweepingSpotlights();

    // Arrival / Outfit-Change / VIP Soft Volumetric Golden Sky Beam Pool
    const beamGeo = this.trackGeo(new THREE.CylinderGeometry(0.42, 0.78, 7.2, 18, 1, true));
    for (let i = 0; i < BEAM_POOL_SIZE; i += 1) {
      const mat = this.trackMat(createSoftVolumetricConeMaterial('#fde047', 0));
      const beam = new THREE.Mesh(beamGeo, mat);
      beam.visible = false;
      this.scene.add(beam);
      this.beamPool.push(beam);
      this.beamMats.push(mat);
    }

    // Center Protagonists: Bride & Groom dancing together with comfortable collision-free spacing (±0.64m)
    this.coupleGroup = new THREE.Group();
    this.coupleGroup.position.set(0, 0.12, 0);
    this.groomRig = buildGroomRig(this.assets);
    this.groomRig.root.position.set(-0.64, 0, 0);
    this.groomRig.root.rotation.y = Math.PI * 0.44;
    this.coupleGroup.add(this.groomRig.root);

    this.brideRig = buildBrideRig(this.assets);
    this.brideRig.root.position.set(0.64, 0, 0);
    this.brideRig.root.rotation.y = -Math.PI * 0.44;
    this.coupleGroup.add(this.brideRig.root);
    this.scene.add(this.coupleGroup);

    // 3 Charismatic Band Members on Stage:
    // Left: Sopro (Sax/Clarinete), Center: Percussão (Zabumba), Right: Cantora Diva (Boá Rosa + Gatinho + Mic)
    this.bandRigs = buildLiveBandRigs(this.assets);
    this.bandRigs.saxophonist.root.position.set(-1.68, 0.14, -9.05);
    this.bandRigs.saxophonist.root.rotation.y = 0.24;
    this.stageGroup.add(this.bandRigs.saxophonist.root);

    this.bandRigs.drummer.root.position.set(0, 0.14, -8.98);
    this.bandRigs.drummer.root.rotation.y = 0;
    this.stageGroup.add(this.bandRigs.drummer.root);

    this.bandRigs.singer.root.position.set(1.66, 0.14, -8.85);
    this.bandRigs.singer.root.rotation.y = -0.22;
    this.stageGroup.add(this.bandRigs.singer.root);

    // Stage show extras: speakers + beams + floating notes (left) & hearts (right)
    this.buildStageShowExtras();

    // Flying 3D bridal bouquet mesh (visible during Hora do Buquê arc)
    this.flyingBouquetMesh = buildWeddingBouquetMesh(this.assets);
    this.flyingBouquetMesh.scale.setScalar(1.38);
    this.flyingBouquetMesh.visible = false;
    this.scene.add(this.flyingBouquetMesh);

    // Pooled Confetti / Gold Star Particles (InstancedMesh)
    const particleGeo = this.trackGeo(new THREE.PlaneGeometry(0.16, 0.12));
    const particleMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        side: THREE.DoubleSide,
      }),
    );

    this.particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, PARTICLE_COUNT);
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      const col = new THREE.Color(PARTICLE_COLORS[i % PARTICLE_COLORS.length]);
      this.particles.push({
        active: false,
        x: 0,
        y: -20,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        vrx: 0,
        vry: 0,
        scale: 0,
        life: 0,
        maxLife: 1,
        gravityScale: 1,
        color: col,
      });
      this.particleDummy.position.set(0, -20, 0);
      this.particleDummy.scale.setScalar(0);
      this.particleDummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.particleDummy.matrix);
      this.particleMesh.setColorAt(i, col);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.lastFrameMs = performance.now();
    this.scheduleNextTick();
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.disposableEnvGeos.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.disposableEnvMats.push(mat);
    return mat;
  }

  private buildSweepingSpotlights(): void {
    const specs = [
      {
        normalColor: '#fbbf24',
        baladaColor: '#ec4899', // Electric Magenta
        anchorX: -7.8,
        anchorZ: -4.2,
        speed: 0.62,
        phase: 0.0,
        radius: 4.8,
        targetStageBias: -1.6,
      },
      {
        normalColor: '#f472b6',
        baladaColor: '#06b6d4', // Neon Cyan
        anchorX: 7.8,
        anchorZ: -4.2,
        speed: 0.56,
        phase: 2.1,
        radius: 5.0,
        targetStageBias: -2.0,
      },
      {
        normalColor: '#a855f7',
        baladaColor: '#a855f7', // Vibrant Neon Violet
        anchorX: 0,
        anchorZ: 8.6,
        speed: 0.5,
        phase: 4.2,
        radius: 5.4,
        targetStageBias: -3.4, // sweeps across center & onto stage
      },
    ];

    const coneGeo = this.trackGeo(new THREE.ConeGeometry(2.15, 10.6, 20, 1, true));
    coneGeo.translate(0, -5.3, 0);

    const discGeo = this.trackGeo(new THREE.CircleGeometry(1.75, 24));

    for (const spec of specs) {
      const coneMat = this.trackMat(createSoftVolumetricConeMaterial(spec.normalColor, 0.14));
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(spec.anchorX, 8.8, spec.anchorZ);
      this.scene.add(cone);

      const discMat = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: spec.normalColor,
          map: this.textures.softGlowDot,
          transparent: true,
          opacity: 0.08,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      );
      const spotDisc = new THREE.Mesh(discGeo, discMat);
      spotDisc.rotation.x = -Math.PI / 2;
      spotDisc.position.set(0, 0.064, 0);
      this.scene.add(spotDisc);

      this.spotlights.push({
        cone,
        spotDisc,
        coneMat,
        discMat,
        normalColor: new THREE.Color(spec.normalColor),
        baladaColor: new THREE.Color(spec.baladaColor),
        anchorX: spec.anchorX,
        anchorZ: spec.anchorZ,
        speed: spec.speed,
        phase: spec.phase,
        radius: spec.radius,
        targetStageBias: spec.targetStageBias,
      });
    }
  }

  private buildStageShowExtras(): void {
    // 1. Flanking stage speaker cabinets with bass-pumping woofers
    const cabGeo = this.trackGeo(new THREE.BoxGeometry(0.74, 1.12, 0.58));
    const cabMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#1b1724', roughness: 0.65, metalness: 0.18 }),
    );
    const wooferGeo = this.trackGeo(new THREE.CylinderGeometry(0.22, 0.24, 0.06, 16));
    const wooferMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4, metalness: 0.45 }),
    );
    const ringGeo = this.trackGeo(new THREE.TorusGeometry(0.22, 0.025, 8, 20));
    const ringMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.3, metalness: 0.75 }),
    );

    for (const sx of [-2.95, 2.95]) {
      const cabGroup = new THREE.Group();
      cabGroup.position.set(sx, 0.14, -9.35);
      cabGroup.rotation.y = sx < 0 ? 0.28 : -0.28;

      const cab = new THREE.Mesh(cabGeo, cabMat);
      cab.position.y = 0.56;
      cabGroup.add(cab);

      for (const wy of [0.35, 0.78]) {
        const woofer = new THREE.Mesh(wooferGeo, wooferMat);
        woofer.rotation.x = Math.PI / 2;
        woofer.position.set(0, wy, 0.29);
        cabGroup.add(woofer);
        this.stageWoofers.push(woofer);

        const trim = new THREE.Mesh(ringGeo, ringMat);
        trim.position.set(0, wy, 0.31);
        cabGroup.add(trim);
      }

      this.stageGroup.add(cabGroup);
    }

    // 2. Two soft volumetric stage beam cones behind the marquee sign
    const beamGeo = this.trackGeo(new THREE.ConeGeometry(1.35, 7.8, 20, 1, true));
    beamGeo.translate(0, 3.9, 0);
    const beamColors = ['#fbbf24', '#f472b6'];
    for (let i = 0; i < 2; i += 1) {
      const sx = i === 0 ? -2.45 : 2.45;
      const mat = this.trackMat(createSoftVolumetricConeMaterial(beamColors[i], 0.16));
      const beam = new THREE.Mesh(beamGeo, mat);
      beam.position.set(sx, 1.35, -11.75);
      beam.rotation.x = -0.18;
      this.stageGroup.add(beam);
      this.stageBeamCones.push(beam);
    }

    // 3. Pooled floating golden musical notes (Left Sax) & pink hearts (Right Diva Singer)
    const noteMat = this.trackMat(
      new THREE.SpriteMaterial({
        map: this.textures.noteGoldSprite,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const heartMat = this.trackMat(
      new THREE.SpriteMaterial({
        map: this.textures.heartPinkSprite,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    for (let i = 0; i < 16; i += 1) {
      const kind = i < 9 ? 'note' : 'heart';
      const sprite = new THREE.Sprite((kind === 'note' ? noteMat : heartMat).clone());
      this.trackMat(sprite.material);
      sprite.visible = false;
      this.scene.add(sprite);
      this.stageSprites.push({
        sprite,
        active: false,
        life: 0,
        maxLife: 1.8,
        vx: 0,
        vy: 0,
        vz: 0,
        baseScale: 0.42,
        kind,
      });
    }
  }

  private buildWeddingVenue(): {
    skyMat: THREE.MeshBasicMaterial;
    festoonBulbMesh: THREE.InstancedMesh;
    signBulbMesh: THREE.InstancedMesh;
    archBulbMesh: THREE.InstancedMesh;
    fireflies: THREE.Points;
    fireflyBasePos: Float32Array;
  } {
    // 1. Warm Sunset-to-Twilight Gradient Sky Dome + Crisp Starfield
    const skyGeo = this.trackGeo(new THREE.SphereGeometry(68, 24, 16));
    const skyMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.skyDome,
        side: THREE.BackSide,
        fog: false,
      }),
    );
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.position.y = 4;
    this.scene.add(skyDome);

    const starCount = 210;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i += 1) {
      const theta = (i * 2.39996) % (Math.PI * 2);
      const phi = 0.2 + (((i * 37) % 100) / 100) * 0.88;
      const r = 56;
      starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      starPositions[i * 3 + 1] = Math.cos(phi) * r + 10;
      starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starGeo = this.trackGeo(new THREE.BufferGeometry());
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = this.trackMat(
      new THREE.PointsMaterial({
        color: '#fff6d6',
        map: this.textures.softGlowDot,
        size: 0.68,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        fog: false,
      }),
    );
    this.scene.add(new THREE.Points(starGeo, starMat));

    // Floating Golden Fireflies across the garden
    const fireflyCount = 85;
    const fireflyPositions = new Float32Array(fireflyCount * 3);
    const fireflyBasePos = new Float32Array(fireflyCount * 3);
    for (let i = 0; i < fireflyCount; i += 1) {
      const ang = (i * 2.39996) % (Math.PI * 2);
      const rad = 2.8 + (((i * 19) % 100) / 100) * 12.6;
      const fx = Math.sin(ang) * rad;
      const fy = 0.8 + (((i * 29) % 100) / 100) * 4.4;
      const fz = Math.cos(ang) * rad;
      fireflyPositions[i * 3] = fx;
      fireflyPositions[i * 3 + 1] = fy;
      fireflyPositions[i * 3 + 2] = fz;
      fireflyBasePos[i * 3] = fx;
      fireflyBasePos[i * 3 + 1] = fy;
      fireflyBasePos[i * 3 + 2] = fz;
    }
    const fireflyGeo = this.trackGeo(new THREE.BufferGeometry());
    fireflyGeo.setAttribute('position', new THREE.BufferAttribute(fireflyPositions, 3));
    const fireflyMat = this.trackMat(
      new THREE.PointsMaterial({
        color: '#ffe28a',
        map: this.textures.softGlowDot,
        size: 0.42,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.86,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const fireflies = new THREE.Points(fireflyGeo, fireflyMat);
    this.scene.add(fireflies);

    // 2. Textured Outdoor Lawn Terrain
    const grassGeo = this.trackGeo(new THREE.CircleGeometry(56, 48));
    const grassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.grassGround,
        roughness: 0.94,
        metalness: 0.0,
      }),
    );
    const grass = new THREE.Mesh(grassGeo, grassMat);
    grass.rotation.x = -Math.PI / 2;
    grass.receiveShadow = true;
    this.scene.add(grass);

    // 3. Circular Hexagonal Stone Patio ampliado (comporta perfeitamente até 500 baratas!)
    const floorGeo = this.trackGeo(new THREE.CylinderGeometry(14.55, 14.9, 0.09, 64));
    const floorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.hexFloorColor,
        bumpMap: this.textures.hexFloorBump,
        bumpScale: 0.055,
        roughness: 0.68,
        metalness: 0.02,
      }),
    );
    const danceFloor = new THREE.Mesh(floorGeo, floorMat);
    danceFloor.position.y = 0.01;
    danceFloor.receiveShadow = true;
    this.scene.add(danceFloor);

    // Warm stone curb border
    const curbGeo = this.trackGeo(new THREE.TorusGeometry(14.72, 0.18, 8, 72));
    const curbMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#b89f7d',
        roughness: 0.85,
        metalness: 0.02,
      }),
    );
    const curb = new THREE.Mesh(curbGeo, curbMat);
    curb.rotation.x = Math.PI / 2;
    curb.position.y = 0.01;
    curb.receiveShadow = true;
    this.scene.add(curb);

    // Soft organic radial lawn blend hugging the stone patio curb (zero harsh seam!)
    const blendGeo = this.trackGeo(new THREE.PlaneGeometry(37.6, 37.6));
    const blendMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: this.textures.patioGrassBlend,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    );
    const patioBlendRing = new THREE.Mesh(blendGeo, blendMat);
    patioBlendRing.rotation.x = -Math.PI / 2;
    patioBlendRing.position.y = 0.036;
    this.scene.add(patioBlendRing);

    // Romantic Golden Center Dais under Bride & Groom (spacious enough for collision-free waltz!)
    const daisGeo = this.trackGeo(new THREE.CylinderGeometry(1.74, 1.84, 0.09, 36));
    const daisMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f8efe0',
        roughness: 0.38,
        metalness: 0.06,
      }),
    );
    const dais = new THREE.Mesh(daisGeo, daisMat);
    dais.position.y = 0.08;
    dais.receiveShadow = true;
    this.scene.add(dais);

    const medallionGeo = this.trackGeo(new THREE.TorusGeometry(1.76, 0.046, 8, 44));
    const medallionMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f6c85f',
        emissive: '#92400e',
        emissiveIntensity: 0.36,
        roughness: 0.28,
        metalness: 0.72,
      }),
    );
    const medallion = new THREE.Mesh(medallionGeo, medallionMat);
    medallion.rotation.x = Math.PI / 2;
    medallion.position.y = 0.125;
    this.scene.add(medallion);

    // 3b. Floral Arch over Stage + Delicate Aisle Pedestals
    const archBulbMesh = this.buildFloralWeddingArch();

    // 3c. Wedding Cake Table
    this.buildWeddingCakeTable();

    // 4. Retro Marquee Band Stage + Persian Rug (attached to stageGroup for bass bounce)
    const stageDeckGeo = this.trackGeo(new THREE.BoxGeometry(6.8, 0.16, 4.0));
    const stageDeckMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#522e19',
        roughness: 0.78,
        metalness: 0.04,
      }),
    );
    const stageDeck = new THREE.Mesh(stageDeckGeo, stageDeckMat);
    stageDeck.position.set(0, 0.07, -9.38);
    stageDeck.receiveShadow = true;
    this.stageGroup.add(stageDeck);

    // Gold front trim molding along stage deck
    const stageTrimGeo = this.trackGeo(new THREE.BoxGeometry(6.86, 0.06, 0.08));
    const goldMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f5b833',
        roughness: 0.3,
        metalness: 0.74,
      }),
    );
    const stageFrontTrim = new THREE.Mesh(stageTrimGeo, goldMat);
    stageFrontTrim.position.set(0, 0.14, -7.38);
    this.stageGroup.add(stageFrontTrim);

    const rugGeo = this.trackGeo(new THREE.PlaneGeometry(6.2, 3.45));
    const rugMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.persianRug,
        roughness: 0.88,
        metalness: 0.02,
      }),
    );
    const persianRug = new THREE.Mesh(rugGeo, rugMat);
    persianRug.rotation.x = -Math.PI / 2;
    persianRug.position.set(0, 0.158, -9.28);
    persianRug.receiveShadow = true;
    this.stageGroup.add(persianRug);

    // 5. Retro Vintage Circus/Marquee Sign with Red & Gold Striped Pillars, Floral Corners & Chasing Bulbs
    const signGroup = new THREE.Group();
    signGroup.position.set(0, 0, -11.3);

    const pillarGeo = this.trackGeo(new THREE.CylinderGeometry(0.16, 0.19, 4.55, 14));
    const pillarMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.circusPillar,
        roughness: 0.45,
        metalness: 0.18,
      }),
    );
    const baseCapGeo = this.trackGeo(new THREE.CylinderGeometry(0.28, 0.32, 0.24, 14));
    const topCapGeo = this.trackGeo(new THREE.SphereGeometry(0.22, 12, 10));

    for (const sx of [-2.72, 2.72]) {
      const post = new THREE.Mesh(pillarGeo, pillarMat);
      post.position.set(sx, 2.28, 0);
      signGroup.add(post);

      const base = new THREE.Mesh(baseCapGeo, goldMat);
      base.position.set(sx, 0.12, 0);
      signGroup.add(base);

      const collar = new THREE.Mesh(baseCapGeo, goldMat);
      collar.position.set(sx, 4.46, 0);
      collar.scale.set(0.86, 0.65, 0.86);
      signGroup.add(collar);

      const finial = new THREE.Mesh(topCapGeo, goldMat);
      finial.position.set(sx, 4.72, 0);
      signGroup.add(finial);
    }

    // Cream & Gold Vintage Marquee Backing Frame
    const outerFrameGeo = this.trackGeo(new THREE.BoxGeometry(5.58, 2.38, 0.24));
    const creamFrameMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f5e1b5',
        roughness: 0.42,
        metalness: 0.14,
      }),
    );
    const outerFrame = new THREE.Mesh(outerFrameGeo, creamFrameMat);
    outerFrame.position.set(0, 3.25, -0.02);
    signGroup.add(outerFrame);

    const goldBevelGeo = this.trackGeo(new THREE.BoxGeometry(5.32, 2.15, 0.25));
    const goldBevel = new THREE.Mesh(goldBevelGeo, goldMat);
    goldBevel.position.set(0, 3.25, 0.0);
    signGroup.add(goldBevel);

    const signFaceGeo = this.trackGeo(new THREE.PlaneGeometry(5.06, 1.94));
    const signFaceMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.textures.signTexture,
        emissive: new THREE.Color('#fff7e2'),
        emissiveMap: this.textures.signTexture,
        emissiveIntensity: 0.76,
        roughness: 0.4,
        metalness: 0.06,
      }),
    );
    const signFace = new THREE.Mesh(signFaceGeo, signFaceMat);
    signFace.position.set(0, 3.25, 0.135);
    signGroup.add(signFace);

    // Floral corner bouquets adorning the vintage marquee sign
    const leafGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.18, 0));
    const leafMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#2d6a4f', roughness: 0.78 }),
    );
    const flowerGeo = this.trackGeo(new THREE.SphereGeometry(0.11, 7, 7));
    const roseMats = [
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#e11d48', roughness: 0.48 })),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#fff1f2', roughness: 0.44 })),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.4 })),
    ];
    for (const [fx, fy] of [
      [-2.58, 4.35],
      [2.58, 4.35],
      [0, 4.52],
    ]) {
      const cluster = new THREE.Group();
      cluster.position.set(fx, fy, 0.18);
      const greens = new THREE.Mesh(leafGeo, leafMat);
      greens.scale.set(1.5, 0.9, 0.8);
      cluster.add(greens);
      for (let k = -1; k <= 1; k += 1) {
        const rose = new THREE.Mesh(flowerGeo, roseMats[(k + 2) % roseMats.length]);
        rose.position.set(k * 0.16, (k === 0 ? 0.08 : -0.02), 0.09);
        cluster.add(rose);
      }
      signGroup.add(cluster);
    }

    // Sequential Chasing Marquee Bulbs ordered clockwise around the sign perimeter!
    const bulbGeo = this.trackGeo(new THREE.SphereGeometry(0.078, 8, 8));
    const bulbMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        toneMapped: false,
      }),
    );
    const signBulbPositions: THREE.Vector3[] = [];
    // Top edge left->right
    for (let i = 0; i < 11; i += 1) {
      const x = -2.62 + (i / 10) * 5.24;
      signBulbPositions.push(new THREE.Vector3(x, 4.35, 0.165));
    }
    // Right edge top->bottom
    for (let i = 1; i <= 4; i += 1) {
      const y = 4.35 - (i / 5) * 2.2;
      signBulbPositions.push(new THREE.Vector3(2.68, y, 0.165));
    }
    // Bottom edge right->left
    for (let i = 0; i < 11; i += 1) {
      const x = 2.62 - (i / 10) * 5.24;
      signBulbPositions.push(new THREE.Vector3(x, 2.15, 0.165));
    }
    // Left edge bottom->top
    for (let i = 1; i <= 4; i += 1) {
      const y = 2.15 + (i / 5) * 2.2;
      signBulbPositions.push(new THREE.Vector3(-2.68, y, 0.165));
    }

    const signBulbMesh = new THREE.InstancedMesh(bulbGeo, bulbMat, signBulbPositions.length);
    const dummy = new THREE.Object3D();
    signBulbPositions.forEach((p, idx) => {
      dummy.position.copy(p);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      signBulbMesh.setMatrixAt(idx, dummy.matrix);
      signBulbMesh.setColorAt(idx, new THREE.Color('#ffdf80'));
    });
    signBulbMesh.instanceMatrix.needsUpdate = true;
    if (signBulbMesh.instanceColor) signBulbMesh.instanceColor.needsUpdate = true;
    signGroup.add(signBulbMesh);
    this.stageGroup.add(signGroup);

    // 6. High Outer-Perimeter Curved Catenary Festoon String Lights + Festive Bunting Flags (Bandeirinhas)
    // ZERO linhas pretas cruzando o céu dos planos abertos! Todos os fios ficam altos no perímetro externo.
    const postMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#4c2c16', roughness: 0.84 }),
    );
    const poleCoords: [number, number][] = [];
    const poleCount = 8;
    const poleRadius = 15.8;
    for (let i = 0; i < poleCount; i += 1) {
      const a = (i / poleCount) * Math.PI * 2 + Math.PI / 8;
      poleCoords.push([Math.sin(a) * poleRadius, Math.cos(a) * poleRadius]);
    }
    const tallPoleGeo = this.trackGeo(new THREE.CylinderGeometry(0.1, 0.15, 11.4, 8));
    for (const [px, pz] of poleCoords) {
      const pole = new THREE.Mesh(tallPoleGeo, postMat);
      pole.position.set(px, 5.7, pz);
      this.scene.add(pole);
    }

    // Fios curvos ultra-finos e discretos em tom bronze translúcido apenas ao redor do perímetro alto
    const cableMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#8a6b48',
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }),
    );
    const festoonBulbTransforms: THREE.Vector3[] = [];
    const buntingTransforms: { pos: THREE.Vector3; yaw: number; color: string }[] = [];
    const buntingPalette = ['#f43f5e', '#fbbf24', '#2dd4bf', '#f472b6', '#38bdf8', '#fde047'];

    for (let i = 0; i < poleCount; i += 1) {
      const [ax, az] = poleCoords[i];
      const [bx, bz] = poleCoords[(i + 1) % poleCount];
      const midX = (ax + bx) * 0.5;
      const midZ = (az + bz) * 0.5;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(ax, 11.1, az),
        new THREE.Vector3(midX, 9.75, midZ),
        new THREE.Vector3(bx, 11.1, bz),
      ]);
      const cableGeo = this.trackGeo(new THREE.TubeGeometry(curve, 14, 0.008, 4, false));
      this.scene.add(new THREE.Mesh(cableGeo, cableMat));

      const yaw = Math.atan2(bx - ax, bz - az);
      const stops = 11;
      for (let s = 1; s < stops; s += 1) {
        const pt = curve.getPoint(s / stops);
        festoonBulbTransforms.push(new THREE.Vector3(pt.x, pt.y - 0.11, pt.z));
        buntingTransforms.push({
          pos: new THREE.Vector3(pt.x, pt.y - 0.24, pt.z),
          yaw,
          color: buntingPalette[(i * stops + s) % buntingPalette.length],
        });
      }
    }

    const festoonBulbGeo = this.trackGeo(new THREE.SphereGeometry(0.115, 8, 8));
    const festoonBulbMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: '#ffffff',
        toneMapped: false,
      }),
    );
    const festoonBulbMesh = new THREE.InstancedMesh(
      festoonBulbGeo,
      festoonBulbMat,
      festoonBulbTransforms.length,
    );
    festoonBulbTransforms.forEach((pt, idx) => {
      dummy.position.copy(pt);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      festoonBulbMesh.setMatrixAt(idx, dummy.matrix);
      festoonBulbMesh.setColorAt(
        idx,
        new THREE.Color(idx % 2 === 0 ? '#ffe499' : '#ffbd59'),
      );
    });
    festoonBulbMesh.instanceMatrix.needsUpdate = true;
    if (festoonBulbMesh.instanceColor) festoonBulbMesh.instanceColor.needsUpdate = true;
    this.scene.add(festoonBulbMesh);

    // Bandeirinhas coloridas de festa instanciadas (1 draw call!)
    const flagGeo = this.trackGeo(new THREE.ConeGeometry(0.24, 0.44, 3));
    flagGeo.rotateX(Math.PI);
    const flagMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.65,
        side: THREE.DoubleSide,
      }),
    );
    const flagMesh = new THREE.InstancedMesh(flagGeo, flagMat, buntingTransforms.length);
    buntingTransforms.forEach((item, idx) => {
      dummy.position.copy(item.pos);
      dummy.rotation.set(0, item.yaw, 0);
      dummy.scale.set(1, 1, 0.25);
      dummy.updateMatrix();
      flagMesh.setMatrixAt(idx, dummy.matrix);
      flagMesh.setColorAt(idx, new THREE.Color(item.color));
    });
    flagMesh.instanceMatrix.needsUpdate = true;
    if (flagMesh.instanceColor) flagMesh.instanceColor.needsUpdate = true;
    this.scene.add(flagMesh);

    // 7. Decorative Garden Stones along expanded patio edge
    const rockGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.4, 0));
    const rockMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#757068', roughness: 0.9, metalness: 0.02 }),
    );
    const rockCount = 34;
    const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    for (let i = 0; i < rockCount; i += 1) {
      const a = (i / rockCount) * Math.PI * 2;
      const r = 14.5 + ((i * 19) % 8) * 0.1;
      const sx = 0.65 + ((i * 7) % 8) * 0.1;
      const sy = 0.34 + ((i * 11) % 6) * 0.07;
      const sz = 0.58 + ((i * 13) % 7) * 0.09;
      dummy.position.set(Math.sin(a) * r, sy * 0.28, Math.cos(a) * r);
      dummy.rotation.set((i * 0.7) % 1, i * 1.1, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      rockMesh.setMatrixAt(i, dummy.matrix);
    }
    rockMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(rockMesh);

    // 8. Low White Garden Picket Fence & Flowering Bushes around Yard Perimeter
    this.buildGardenFenceAndBushes();

    // 9. 6 Outdoor White Party Tables + White Chairs + 12 Animated Background Cockroach Guests!
    this.buildOuterPartyTablesAndGuests();

    // 10. Organic Curved-Trunk Multi-Volume Trees with Fairy Lights
    this.buildGardenTrees();

    return { skyMat, festoonBulbMesh, signBulbMesh, archBulbMesh, fireflies, fireflyBasePos };
  }

  private buildFloralWeddingArch(): THREE.InstancedMesh {
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0, -10.8);

    const archCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.2, 0, 0),
      new THREE.Vector3(-3.14, 3.45, 0),
      new THREE.Vector3(-1.95, 5.05, 0),
      new THREE.Vector3(0, 5.55, 0),
      new THREE.Vector3(1.95, 5.05, 0),
      new THREE.Vector3(3.14, 3.45, 0),
      new THREE.Vector3(3.2, 0, 0),
    ]);
    const archTubeGeo = this.trackGeo(new THREE.TubeGeometry(archCurve, 32, 0.1, 8, false));
    const archIvoryMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f8f3eb', roughness: 0.48, metalness: 0.06 }),
    );
    archGroup.add(new THREE.Mesh(archTubeGeo, archIvoryMat));

    const leafClusterGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.2, 0));
    const leafMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#2d6a4f', roughness: 0.78 }),
    );
    const flowerGeo = this.trackGeo(new THREE.SphereGeometry(0.125, 7, 7));
    const flowerMats = [
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#fb7185', roughness: 0.5 })),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#fff1f2', roughness: 0.45 })),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.42 })),
    ];

    const archBulbGeo = this.trackGeo(new THREE.SphereGeometry(0.068, 7, 7));
    const archBulbMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
    );

    const bulbPoints: THREE.Vector3[] = [];
    const totalFloralStops = 25;
    for (let i = 2; i <= totalFloralStops - 2; i += 1) {
      const u = i / totalFloralStops;
      const pt = archCurve.getPoint(u);
      const leaf = new THREE.Mesh(leafClusterGeo, leafMat);
      leaf.position.copy(pt);
      leaf.scale.set(1.2, 0.92, 1.2);
      archGroup.add(leaf);

      if (i % 2 === 0 || (u > 0.35 && u < 0.65)) {
        const fl = new THREE.Mesh(flowerGeo, flowerMats[i % flowerMats.length]);
        fl.position.set(pt.x + (i % 2 === 0 ? 0.1 : -0.1), pt.y + 0.05, pt.z + 0.14);
        archGroup.add(fl);
      }
      bulbPoints.push(new THREE.Vector3(pt.x, pt.y, pt.z + 0.16));
    }

    const archBulbMesh = new THREE.InstancedMesh(archBulbGeo, archBulbMat, bulbPoints.length);
    const dummy = new THREE.Object3D();
    bulbPoints.forEach((p, idx) => {
      dummy.position.copy(p);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      archBulbMesh.setMatrixAt(idx, dummy.matrix);
      archBulbMesh.setColorAt(idx, new THREE.Color('#ffe599'));
    });
    archBulbMesh.instanceMatrix.needsUpdate = true;
    if (archBulbMesh.instanceColor) archBulbMesh.instanceColor.needsUpdate = true;
    archGroup.add(archBulbMesh);
    this.stageGroup.add(archGroup);

    // 2 delicate floral aisle pedestals flanking cleanly outside the couple center
    const colGeo = this.trackGeo(new THREE.CylinderGeometry(0.14, 0.18, 1.22, 12));
    const capGeo = this.trackGeo(new THREE.CylinderGeometry(0.24, 0.16, 0.12, 12));
    for (const px of [-2.05, 2.05]) {
      const ped = new THREE.Group();
      ped.position.set(px, 0, -1.9);
      const shadow = new THREE.Mesh(this.assets.geometries.shadowDisc, this.assets.materials.contactShadow);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = 0.058;
      shadow.scale.setScalar(0.85);
      ped.add(shadow);
      const col = new THREE.Mesh(colGeo, archIvoryMat);
      col.position.y = 0.61;
      ped.add(col);
      const cap = new THREE.Mesh(capGeo, archIvoryMat);
      cap.position.y = 1.27;
      ped.add(cap);
      const greens = new THREE.Mesh(leafClusterGeo, leafMat);
      greens.position.y = 1.44;
      greens.scale.set(1.3, 0.9, 1.3);
      ped.add(greens);
      for (let f = 0; f < 4; f += 1) {
        const a = (f / 4) * Math.PI * 2;
        const rose = new THREE.Mesh(flowerGeo, flowerMats[f % flowerMats.length]);
        rose.position.set(Math.cos(a) * 0.18, 1.54, Math.sin(a) * 0.18);
        ped.add(rose);
      }
      this.scene.add(ped);
    }

    return archBulbMesh;
  }

  private buildWeddingCakeTable(): void {
    const tableGroup = new THREE.Group();
    tableGroup.position.set(4.85, 0, -7.25);

    const tableShadow = new THREE.Mesh(
      this.assets.geometries.shadowDisc,
      this.assets.materials.contactShadow,
    );
    tableShadow.rotation.x = -Math.PI / 2;
    tableShadow.position.y = 0.056;
    tableShadow.scale.setScalar(2.35);
    tableGroup.add(tableShadow);

    const clothGeo = this.trackGeo(new THREE.CylinderGeometry(0.92, 1.02, 1.08, 20));
    const clothMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#fdf8f0', roughness: 0.65 }),
    );
    const cloth = new THREE.Mesh(clothGeo, clothMat);
    cloth.position.y = 0.54;
    cloth.receiveShadow = true;
    tableGroup.add(cloth);

    const trimGeo = this.trackGeo(new THREE.TorusGeometry(0.94, 0.04, 8, 24));
    const goldTrimMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.3, metalness: 0.72 }),
    );
    const crimsonMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#e11d48', roughness: 0.42 }),
    );
    const trim = new THREE.Mesh(trimGeo, goldTrimMat);
    trim.rotation.x = Math.PI / 2;
    trim.position.y = 1.06;
    tableGroup.add(trim);

    const tiers = [
      { r: 0.58, h: 0.36, y: 1.26 },
      { r: 0.42, h: 0.32, y: 1.6 },
      { r: 0.27, h: 0.28, y: 1.9 },
    ];
    const frostingMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#fffdf9', roughness: 0.32, metalness: 0.04 }),
    );
    const roseGeo = this.trackGeo(new THREE.SphereGeometry(0.055, 7, 7));

    tiers.forEach((tier, idx) => {
      const tGeo = this.trackGeo(new THREE.CylinderGeometry(tier.r, tier.r * 1.03, tier.h, 20));
      const tMesh = new THREE.Mesh(tGeo, frostingMat);
      tMesh.position.y = tier.y;
      tableGroup.add(tMesh);

      const bandGeo = this.trackGeo(new THREE.TorusGeometry(tier.r * 1.01, 0.022, 6, 20));
      const band = new THREE.Mesh(bandGeo, idx === 1 ? crimsonMat : goldTrimMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = tier.y - tier.h * 0.42;
      tableGroup.add(band);

      for (let r = 0; r < 5; r += 1) {
        const ang = (r / 5) * Math.PI * 2 + idx * 0.4;
        const rose = new THREE.Mesh(roseGeo, crimsonMat);
        rose.position.set(
          Math.sin(ang) * tier.r * 0.94,
          tier.y - tier.h * 0.35,
          Math.cos(ang) * tier.r * 0.94,
        );
        tableGroup.add(rose);
      }
    });

    const topperGeo = this.trackGeo(new THREE.CapsuleGeometry(0.045, 0.1, 4, 8));
    const groomTopper = new THREE.Mesh(
      topperGeo,
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#18181f', roughness: 0.5 })),
    );
    groomTopper.position.set(-0.07, 2.13, 0);
    tableGroup.add(groomTopper);

    const brideTopper = new THREE.Mesh(topperGeo, frostingMat);
    brideTopper.position.set(0.07, 2.13, 0);
    tableGroup.add(brideTopper);

    const candleGeo = this.trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 6));
    const flameGeo = this.trackGeo(new THREE.SphereGeometry(0.032, 6, 6));
    const candleMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.5 }),
    );
    const flameMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: '#fde047', toneMapped: false }),
    );
    for (let c = 0; c < 6; c += 1) {
      const ang = (c / 6) * Math.PI * 2;
      const cx = Math.sin(ang) * 0.34;
      const cz = Math.cos(ang) * 0.34;
      const stick = new THREE.Mesh(candleGeo, candleMat);
      stick.position.set(cx, 1.82, cz);
      tableGroup.add(stick);

      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(cx, 1.92, cz);
      flame.scale.set(0.8, 1.35, 0.8);
      tableGroup.add(flame);
      this.cakeCandleFlames.push(flame);
    }

    this.scene.add(tableGroup);
  }

  private buildGardenFenceAndBushes(): void {
    const postGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.95, 0.14));
    const railGeo = this.trackGeo(new THREE.BoxGeometry(1.85, 0.09, 0.07));
    const fenceMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.65 }),
    );
    const fenceCount = 26;
    const fenceRadius = 13.8;
    for (let i = 0; i < fenceCount; i += 1) {
      const ang = (i / fenceCount) * Math.PI * 2;
      if (Math.cos(ang) < -0.78 && Math.abs(Math.sin(ang)) < 0.62) continue;

      const fx = Math.sin(ang) * fenceRadius;
      const fz = Math.cos(ang) * fenceRadius;
      const seg = new THREE.Group();
      seg.position.set(fx, 0, fz);
      seg.rotation.y = ang;

      const post = new THREE.Mesh(postGeo, fenceMat);
      post.position.y = 0.475;
      seg.add(post);

      const railTop = new THREE.Mesh(railGeo, fenceMat);
      railTop.position.set(0.88, 0.76, 0);
      seg.add(railTop);

      const railBot = new THREE.Mesh(railGeo, fenceMat);
      railBot.position.set(0.88, 0.34, 0);
      seg.add(railBot);

      this.scene.add(seg);
    }

    // Flowering perimeter bushes
    const bushGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.62, 1));
    const bushMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#225930', roughness: 0.88 }),
    );
    const blossomGeo = this.trackGeo(new THREE.SphereGeometry(0.09, 6, 6));
    const blossomMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f472b6',
        emissive: '#9d174d',
        emissiveIntensity: 0.18,
        roughness: 0.5,
      }),
    );

    const bushCount = 26;
    const bushMesh = new THREE.InstancedMesh(bushGeo, bushMat, bushCount);
    const blossomMesh = new THREE.InstancedMesh(blossomGeo, blossomMat, bushCount * 4);
    const dummy = new THREE.Object3D();
    let bIdx = 0;

    for (let i = 0; i < bushCount; i += 1) {
      const ang = (i / bushCount) * Math.PI * 2 + 0.12;
      if (Math.cos(ang) < -0.75 && Math.abs(Math.sin(ang)) < 0.58) {
        dummy.position.set(0, -20, 0);
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        bushMesh.setMatrixAt(i, dummy.matrix);
        for (let k = 0; k < 4; k += 1) {
          blossomMesh.setMatrixAt(bIdx++, dummy.matrix);
        }
        continue;
      }

      const r = 13.0 + ((i * 11) % 7) * 0.12;
      const bx = Math.sin(ang) * r;
      const bz = Math.cos(ang) * r;
      const s = 0.85 + ((i * 7) % 5) * 0.12;
      dummy.position.set(bx, 0.38 * s, bz);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.set(s * 1.15, s * 0.85, s);
      dummy.updateMatrix();
      bushMesh.setMatrixAt(i, dummy.matrix);

      for (let k = 0; k < 4; k += 1) {
        const ba = ang + k * 1.4;
        dummy.position.set(
          bx + Math.cos(ba) * 0.38 * s,
          0.52 * s + (k % 2) * 0.16,
          bz + Math.sin(ba) * 0.38 * s,
        );
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        blossomMesh.setMatrixAt(bIdx++, dummy.matrix);
      }
    }
    bushMesh.instanceMatrix.needsUpdate = true;
    blossomMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(bushMesh);
    this.scene.add(blossomMesh);
  }

  /**
   * 6 White Draped Party Tables + White Wedding Chairs + 12 Animated Background Cockroach Guests
   * positioned on the outer grassy lawn around the patio, reacting with gossip bubbles!
   */
  private buildOuterPartyTablesAndGuests(): void {
    const whiteFurnitureMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f8f5ef', roughness: 0.48, metalness: 0.04 }),
    );
    const clothMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#fffdf9', roughness: 0.62, metalness: 0.02 }),
    );
    const ribbonMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#e11d48', roughness: 0.52 }),
    );
    const goldMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.32, metalness: 0.7 }),
    );
    const leafMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#2d6a4f', roughness: 0.8 }),
    );
    const flowerPinkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#fb7185', roughness: 0.48 }),
    );

    const tableClothGeo = this.trackGeo(new THREE.CylinderGeometry(0.84, 0.94, 0.9, 18));
    const tableTrimGeo = this.trackGeo(new THREE.TorusGeometry(0.85, 0.028, 6, 20));
    const vaseGeo = this.trackGeo(new THREE.CylinderGeometry(0.11, 0.08, 0.22, 10));
    const bushTopGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.17, 0));
    const roseGeo = this.trackGeo(new THREE.SphereGeometry(0.065, 6, 6));
    const plateGeo = this.trackGeo(new THREE.CylinderGeometry(0.15, 0.12, 0.025, 12));

    const seatGeo = this.trackGeo(new THREE.BoxGeometry(0.54, 0.065, 0.52));
    const backGeo = this.trackGeo(new THREE.BoxGeometry(0.52, 0.64, 0.065));
    const legGeo = this.trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.48, 6));
    const chairRibbonGeo = this.trackGeo(new THREE.BoxGeometry(0.56, 0.12, 0.085));

    // 6 tables placed nicely on the outer grassy lawn outside the 500-guest stone patio
    const tableSpecs: [number, number][] = [
      [-15.8, -6.5],
      [15.8, -6.5],
      [-16.8, 2.2],
      [16.8, 2.2],
      [-12.2, 13.4],
      [12.2, 13.4],
    ];

    let guestCounter = 0;

    tableSpecs.forEach(([tx, tz], tIdx) => {
      const tableGroup = new THREE.Group();
      tableGroup.position.set(tx, 0, tz);

      const tShadow = new THREE.Mesh(
        this.assets.geometries.shadowDisc,
        this.assets.materials.contactShadow,
      );
      tShadow.rotation.x = -Math.PI / 2;
      tShadow.position.y = 0.025;
      tShadow.scale.setScalar(2.4);
      tableGroup.add(tShadow);

      const cloth = new THREE.Mesh(tableClothGeo, clothMat);
      cloth.position.y = 0.45;
      cloth.receiveShadow = true;
      tableGroup.add(cloth);

      const trim = new THREE.Mesh(tableTrimGeo, goldMat);
      trim.rotation.x = Math.PI / 2;
      trim.position.y = 0.89;
      tableGroup.add(trim);

      // Floral centerpiece
      const vase = new THREE.Mesh(vaseGeo, goldMat);
      vase.position.y = 1.01;
      tableGroup.add(vase);

      const greens = new THREE.Mesh(bushTopGeo, leafMat);
      greens.position.y = 1.18;
      tableGroup.add(greens);

      for (let f = 0; f < 3; f += 1) {
        const fa = (f / 3) * Math.PI * 2;
        const fl = new THREE.Mesh(roseGeo, f === 1 ? clothMat : flowerPinkMat);
        fl.position.set(Math.cos(fa) * 0.12, 1.26, Math.sin(fa) * 0.12);
        tableGroup.add(fl);
      }

      // 3 White Chairs around each table
      for (let c = 0; c < 3; c += 1) {
        const cAng = (c / 3) * Math.PI * 2 + tIdx * 0.55;
        const cx = Math.sin(cAng) * 1.18;
        const cz = Math.cos(cAng) * 1.18;

        // Place plate on table edge near chair
        const plate = new THREE.Mesh(plateGeo, whiteFurnitureMat);
        plate.position.set(Math.sin(cAng) * 0.56, 0.915, Math.cos(cAng) * 0.56);
        tableGroup.add(plate);

        const chair = new THREE.Group();
        chair.position.set(cx, 0, cz);
        chair.rotation.y = Math.atan2(-cx, -cz);

        const seat = new THREE.Mesh(seatGeo, whiteFurnitureMat);
        seat.position.y = 0.46;
        chair.add(seat);

        const back = new THREE.Mesh(backGeo, whiteFurnitureMat);
        back.position.set(0, 0.78, -0.22);
        chair.add(back);

        const ribbon = new THREE.Mesh(chairRibbonGeo, ribbonMat);
        ribbon.position.set(0, 0.82, -0.22);
        chair.add(ribbon);

        for (const lx of [-0.22, 0.22]) {
          for (const lz of [-0.2, 0.2]) {
            const leg = new THREE.Mesh(legGeo, whiteFurnitureMat);
            leg.position.set(lx, 0.23, lz);
            chair.add(leg);
          }
        }
        tableGroup.add(chair);

        // Seat or stand 2 lively background cockroach guests per table (total 12)
        if (c < 2) {
          const isSeated = c === 0;
          const skin = STANDARD_SKINS[(tIdx * 3 + c * 5) % STANDARD_SKINS.length];
          const rig = buildGuestCockroachRig(skin, this.assets, guestCounter % 4);
          const gx = tx + (isSeated ? cx * 0.96 : Math.sin(cAng + 0.55) * 1.48);
          const gz = tz + (isSeated ? cz * 0.96 : Math.cos(cAng + 0.55) * 1.48);

          rig.root.position.set(gx, isSeated ? 0.34 : 0.03, gz);
          rig.root.scale.setScalar(0.95);
          // Look towards center dance floor or across table
          rig.root.rotation.y = isSeated
            ? Math.atan2(tx - gx, tz - gz)
            : Math.atan2(-gx, -gz);
          this.scene.add(rig.root);

          this.backgroundTableGuests.push({
            index: guestCounter,
            username: TABLE_GUEST_NAMES[guestCounter % TABLE_GUEST_NAMES.length],
            avatarColor: AVATAR_PALETTE[(guestCounter * 3) % AVATAR_PALETTE.length],
            rig,
            worldX: gx,
            worldZ: gz,
            isSeated,
            phaseOffset: guestCounter * 0.92,
          });
          guestCounter += 1;
        }
      }

      this.scene.add(tableGroup);
    });
  }

  /**
   * Organic curved-trunk trees with asymmetrical branches and 6-7 layered foliage clusters in 4 green tones.
   */
  private buildGardenTrees(): void {
    const trunkMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: '#4d3322', roughness: 0.92 }),
    );
    const branchGeo = this.trackGeo(new THREE.CylinderGeometry(0.1, 0.18, 1.9, 7));
    const crownGeo = this.trackGeo(new THREE.DodecahedronGeometry(1.42, 1));
    const foliageMats = [
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#1b4728', roughness: 0.87 })),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#276335', roughness: 0.84 })),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#337a40', roughness: 0.82 })),
      this.trackMat(new THREE.MeshStandardMaterial({ color: '#153820', roughness: 0.89 })),
    ];
    const fairyLightGeo = this.trackGeo(new THREE.SphereGeometry(0.062, 6, 6));
    const fairyLightMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: '#ffe38c', toneMapped: false }),
    );

    // 2 reusable slightly curved organic trunk geometries
    const curvedTrunkGeos = [1, -1].map((dir) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(dir * 0.16, 1.2, 0.08),
        new THREE.Vector3(dir * -0.06, 2.5, -0.06),
        new THREE.Vector3(dir * 0.12, 3.6, 0.05),
      ]);
      return this.trackGeo(new THREE.TubeGeometry(curve, 10, 0.3, 8, false));
    });

    const treePositions: [number, number, number][] = [
      [-12.2, -13.6, 1.28],
      [-5.9, -15.0, 1.35],
      [5.9, -15.0, 1.32],
      [12.2, -13.6, 1.25],
      [-15.6, -6.5, 1.2],
      [15.6, -6.5, 1.24],
      [-16.4, 2.4, 1.3],
      [16.4, 2.4, 1.26],
      [-14.6, 10.8, 1.22],
      [14.6, 10.8, 1.24],
      [-7.4, 15.6, 1.18],
      [7.4, 15.6, 1.2],
    ];

    treePositions.forEach(([tx, tz, scale], idx) => {
      const tree = new THREE.Group();
      tree.position.set(tx, 0, tz);
      tree.rotation.y = idx * 1.15;
      tree.scale.setScalar(scale);

      const trunk = new THREE.Mesh(curvedTrunkGeos[idx % 2], trunkMat);
      tree.add(trunk);

      const bLeft = new THREE.Mesh(branchGeo, trunkMat);
      bLeft.position.set(-0.62, 2.75, 0.25);
      bLeft.rotation.z = 0.68;
      tree.add(bLeft);

      const bRight = new THREE.Mesh(branchGeo, trunkMat);
      bRight.position.set(0.58, 3.0, -0.22);
      bRight.rotation.z = -0.58;
      tree.add(bRight);

      const bBack = new THREE.Mesh(branchGeo, trunkMat);
      bBack.position.set(0.05, 2.9, -0.55);
      bBack.rotation.x = -0.6;
      tree.add(bBack);

      const clusterOffsets: [number, number, number, number][] = [
        [0, 4.35, 0, 1.05],
        [-1.08, 3.55, 0.58, 0.84],
        [1.06, 3.68, -0.45, 0.8],
        [-0.52, 3.92, -0.92, 0.76],
        [0.54, 3.75, 0.92, 0.74],
        [0.12, 4.88, -0.22, 0.68],
      ];

      clusterOffsets.forEach(([cx, cy, cz, cs], cIdx) => {
        const crown = new THREE.Mesh(crownGeo, foliageMats[(idx + cIdx) % foliageMats.length]);
        crown.position.set(cx, cy, cz);
        crown.scale.set(cs * 1.08, cs * 0.92, cs);
        tree.add(crown);

        const fairy = new THREE.Mesh(fairyLightGeo, fairyLightMat);
        fairy.position.set(cx * 1.14, cy - 0.35, cz * 1.14);
        tree.add(fairy);
      });

      this.scene.add(tree);
    });
  }

  public syncSnapshot(snapshot: SceneUpdateSnapshot): void {
    this.latestGuests = snapshot.guests;
    this.latestVipSpotlight = snapshot.vipSpotlight;
    this.baladaMode = snapshot.baladaMode;
    this.horaCasorioUntil = snapshot.horaCasorioUntil;
    this.coupleKissUntil = snapshot.coupleKissUntil;

    if (snapshot.cameraMode !== this.cameraMode) {
      this.cameraMode = snapshot.cameraMode;
      if (this.cameraMode !== 'auto') {
        this.activeShot = this.cameraMode;
      }
    }
    if (snapshot.forcedActiveShot) {
      this.activeShot = snapshot.forcedActiveShot;
    }

    if (snapshot.signTitle !== this.currentSignTitle) {
      this.currentSignTitle = snapshot.signTitle;
      redrawWeddingSignCanvas(this.textures.signCanvas, snapshot.signTitle);
      this.textures.signTexture.needsUpdate = true;
    }

    // Sincroniza todas as baratas (até 500!) diretamente no motor GPU instanciado
    this.crowd.syncGuests(snapshot.guests);

    for (const cue of snapshot.fxQueue) {
      if (this.processedFxIds.has(cue.id)) continue;
      this.processedFxIds.add(cue.id);
      if (this.processedFxIds.size > 240) {
        const first = this.processedFxIds.values().next().value;
        if (first) this.processedFxIds.delete(first);
      }
      this.spawnFxBurst(cue);
    }
  }

  private spawnArrivalPoof(x: number, z: number, isVip: boolean): void {
    let spawned = 0;
    const count = isVip ? 26 : 16;
    for (let i = 0; i < this.particles.length && spawned < count; i += 1) {
      const p = this.particles[i];
      if (p.active) continue;
      spawned += 1;
      const a = (spawned / count) * Math.PI * 2 + Math.random() * 0.3;
      const speed = 1.6 + Math.random() * 1.9;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.75 + Math.random() * 0.45;
      p.gravityScale = 0.45;
      p.x = x;
      p.y = 0.9 + Math.random() * 0.5;
      p.z = z;
      p.vx = Math.cos(a) * speed;
      p.vy = 1.8 + Math.random() * 1.8;
      p.vz = Math.sin(a) * speed;
      p.rx = Math.random() * Math.PI;
      p.ry = Math.random() * Math.PI;
      p.vrx = 10;
      p.vry = 10;
      p.scale = isVip ? 1.35 : 1.05;
      p.color.set(isVip ? '#fde047' : spawned % 2 === 0 ? '#fef08a' : '#f472b6');
      this.particleMesh.setColorAt(i, p.color);
    }
    if (spawned > 0 && this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private spawnFxBurst(cue: PartyFxCue): void {
    if (cue.kind === 'milestone') {
      // Comemoração de marco (50/100/200/300/500 baratas): chuva festiva de confetes dourados!
      this.spawnFxBurst({ ...cue, id: `${cue.id}_conf`, kind: 'confetti' });
      return;
    }

    if (cue.kind === 'poof') {
      this.spawnArrivalPoof(cue.worldX, cue.worldZ, false);
      return;
    }

    if (cue.kind === 'petals') {
      // Chuva suave de pétalas de rosa sobre o salão
      let spawned = 0;
      for (let i = 0; i < this.particles.length && spawned < 95; i += 1) {
        const p = this.particles[i];
        if (p.active) continue;
        spawned += 1;
        p.active = true;
        p.life = 0;
        p.maxLife = 3.2 + Math.random() * 1.6;
        p.gravityScale = 0.16;
        p.x = (Math.random() - 0.5) * 14;
        p.y = 5.5 + Math.random() * 3.5;
        p.z = (Math.random() - 0.5) * 14;
        p.vx = (Math.random() - 0.5) * 1.2;
        p.vy = -0.55 - Math.random() * 0.55;
        p.vz = (Math.random() - 0.5) * 1.2;
        p.rx = Math.random() * Math.PI;
        p.ry = Math.random() * Math.PI;
        p.vrx = (Math.random() - 0.5) * 4.5;
        p.vry = (Math.random() - 0.5) * 4.5;
        p.scale = 1.25 + Math.random() * 0.5;
        p.color.set(spawned % 3 === 0 ? '#fff1f2' : spawned % 2 === 0 ? '#fb7185' : '#f43f5e');
        this.particleMesh.setColorAt(i, p.color);
      }
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
      return;
    }

    if (cue.kind === 'hearts' || cue.kind === 'cake_cut') {
      const cx = cue.kind === 'cake_cut' ? 4.85 : 0;
      const cz = cue.kind === 'cake_cut' ? -7.25 : 0;
      let spawned = 0;
      for (let i = 0; i < this.particles.length && spawned < 48; i += 1) {
        const p = this.particles[i];
        if (p.active) continue;
        spawned += 1;
        const a = Math.random() * Math.PI * 2;
        const sp = 1.1 + Math.random() * 2.1;
        p.active = true;
        p.life = 0;
        p.maxLife = 1.6 + Math.random() * 0.9;
        p.gravityScale = cue.kind === 'hearts' ? -0.18 : 0.45;
        p.x = cx + (Math.random() - 0.5) * 0.9;
        p.y = 1.45 + Math.random() * 0.6;
        p.z = cz + (Math.random() - 0.5) * 0.9;
        p.vx = Math.cos(a) * sp;
        p.vy = cue.kind === 'hearts' ? 1.5 + Math.random() * 1.4 : 2.8 + Math.random() * 2.0;
        p.vz = Math.sin(a) * sp;
        p.rx = Math.random() * Math.PI;
        p.ry = Math.random() * Math.PI;
        p.vrx = 6;
        p.vry = 6;
        p.scale = 1.3;
        p.color.set(
          cue.kind === 'hearts'
            ? spawned % 2 === 0
              ? '#f43f5e'
              : '#f472b6'
            : spawned % 2 === 0
              ? '#fde047'
              : '#ffffff',
        );
        this.particleMesh.setColorAt(i, p.color);
      }
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
      return;
    }

    if (cue.kind === 'bouquet') {
      const brideWorldPos = new THREE.Vector3();
      this.brideRig.root.getWorldPosition(brideWorldPos);
      brideWorldPos.y += 1.25;

      const targetX = cue.targetX ?? 0;
      const targetZ = cue.targetZ ?? 3.2;
      this.activeBouquetFlight = {
        startMs: performance.now(),
        durationMs: 880,
        startPos: brideWorldPos.clone(),
        targetPos: new THREE.Vector3(targetX, 1.35, targetZ),
        lastSparkSec: this.elapsedSec,
      };
      this.brideSpinStartMs = performance.now();
      this.flyingBouquetMesh.position.copy(brideWorldPos);
      this.flyingBouquetMesh.visible = true;
    }

    if (cue.kind === 'fireworks' || cue.kind === 'hora_casorio') {
      const skyCenters = [
        { x: -3.6, y: 8.6, z: -14.2, colorA: '#fbbf24', colorB: '#fde047' },
        { x: 0.4, y: 10.2, z: -15.4, colorA: '#f43f5e', colorB: '#f472b6' },
        { x: 3.8, y: 8.8, z: -14.0, colorA: '#2dd4bf', colorB: '#38bdf8' },
      ];
      for (const burst of skyCenters) {
        let spawned = 0;
        for (let i = 0; i < this.particles.length && spawned < 38; i += 1) {
          const p = this.particles[i];
          if (p.active) continue;
          spawned += 1;
          const theta = Math.random() * Math.PI * 2;
          const phi = Math.acos(2 * Math.random() - 1);
          const speed = 3.2 + Math.random() * 3.4;
          p.active = true;
          p.life = 0;
          p.maxLife = 1.45 + Math.random() * 0.7;
          p.gravityScale = 0.85;
          p.x = burst.x;
          p.y = burst.y;
          p.z = burst.z;
          p.vx = Math.sin(phi) * Math.cos(theta) * speed;
          p.vy = Math.cos(phi) * speed + 1.2;
          p.vz = Math.sin(phi) * Math.sin(theta) * speed;
          p.rx = Math.random() * Math.PI;
          p.ry = Math.random() * Math.PI;
          p.vrx = (Math.random() - 0.5) * 10;
          p.vry = (Math.random() - 0.5) * 10;
          p.scale = 1.45 + Math.random() * 0.6;
          p.color.set(spawned % 2 === 0 ? burst.colorA : burst.colorB);
          this.particleMesh.setColorAt(i, p.color);
        }
      }
      let showerCount = 0;
      for (let i = 0; i < this.particles.length && showerCount < 65; i += 1) {
        const p = this.particles[i];
        if (p.active) continue;
        showerCount += 1;
        p.active = true;
        p.life = 0;
        p.maxLife = 2.4 + Math.random() * 1.1;
        p.gravityScale = 0.35;
        p.x = (Math.random() - 0.5) * 15;
        p.y = 6.5 + Math.random() * 2.8;
        p.z = (Math.random() - 0.5) * 15;
        p.vx = (Math.random() - 0.5) * 1.8;
        p.vy = -0.75 - Math.random() * 1.1;
        p.vz = (Math.random() - 0.5) * 1.8;
        p.rx = Math.random() * Math.PI;
        p.ry = Math.random() * Math.PI;
        p.vrx = (Math.random() - 0.5) * 7;
        p.vry = (Math.random() - 0.5) * 7;
        p.scale = 1.15;
        p.color.set(showerCount % 3 === 0 ? '#fde047' : showerCount % 2 === 0 ? '#f43f5e' : '#2dd4bf');
        this.particleMesh.setColorAt(i, p.color);
      }
      if (this.particleMesh.instanceColor) {
        this.particleMesh.instanceColor.needsUpdate = true;
      }
      return;
    }

    const count =
      cue.kind === 'confetti'
        ? 90
        : cue.kind === 'vip'
          ? 75
          : cue.kind === 'bouquet'
            ? 50
            : 26;
    const isGoldHeavy = cue.kind === 'vip' || cue.kind === 'outfit';
    const isBouquet = cue.kind === 'bouquet';

    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < count; i += 1) {
      const p = this.particles[i];
      if (p.active) continue;
      spawned += 1;

      p.active = true;
      p.life = 0;
      p.maxLife = 1.65 + Math.random() * 1.45;
      p.gravityScale = 0.85;

      if (cue.kind === 'confetti') {
        p.x = (Math.random() - 0.5) * 16;
        p.y = 6.4 + Math.random() * 2.6;
        p.z = (Math.random() - 0.5) * 16;
        p.vx = (Math.random() - 0.5) * 2.2;
        p.vy = -1.1 - Math.random() * 1.2;
        p.vz = (Math.random() - 0.5) * 2.2;
        p.gravityScale = 0.35;
        p.scale = 1.0 + Math.random() * 0.7;
      } else if (cue.kind === 'vip' && spawned > 38) {
        p.x = cue.worldX + (Math.random() - 0.5) * 3.2;
        p.y = 4.6 + Math.random() * 2.4;
        p.z = cue.worldZ + (Math.random() - 0.5) * 3.2;
        p.vx = (Math.random() - 0.5) * 1.1;
        p.vy = -0.9 - Math.random() * 1.1;
        p.vz = (Math.random() - 0.5) * 1.1;
        p.gravityScale = 0.35;
        p.scale = 1.25;
      } else {
        const angle = Math.random() * Math.PI * 2;
        const speed = (isGoldHeavy ? 2.5 : 1.7) + Math.random() * 2.7;
        p.x = (isBouquet ? cue.targetX ?? cue.worldX : cue.worldX) + (Math.random() - 0.5) * 0.4;
        p.y = isBouquet ? 1.55 : 1.1 + Math.random() * 0.4;
        p.z = (isBouquet ? cue.targetZ ?? cue.worldZ : cue.worldZ) + (Math.random() - 0.5) * 0.4;
        p.vx = Math.cos(angle) * speed;
        p.vy = (isBouquet ? 4.6 : 3.5) + Math.random() * 2.8;
        p.vz = Math.sin(angle) * speed;
        p.scale = isGoldHeavy ? 1.2 : 0.92;
      }

      p.rx = Math.random() * Math.PI;
      p.ry = Math.random() * Math.PI;
      p.vrx = (Math.random() - 0.5) * 9;
      p.vry = (Math.random() - 0.5) * 9;

      if (isBouquet) {
        p.color.set(spawned % 3 === 0 ? '#fde047' : spawned % 2 === 0 ? '#f43f5e' : '#fbcfe8');
      } else if (isGoldHeavy) {
        p.color.set(spawned % 3 === 0 ? '#fef08a' : '#f59e0b');
      } else {
        p.color.set(PARTICLE_COLORS[spawned % PARTICLE_COLORS.length]);
      }
      this.particleMesh.setColorAt(i, p.color);
    }

    if (this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private spawnBouquetTrailSpark(x: number, y: number, z: number): void {
    let emitted = 0;
    for (let i = 0; i < this.particles.length && emitted < 3; i += 1) {
      const p = this.particles[i];
      if (p.active) continue;
      emitted += 1;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.65 + Math.random() * 0.35;
      p.x = x + (Math.random() - 0.5) * 0.14;
      p.y = y + (Math.random() - 0.5) * 0.14;
      p.z = z + (Math.random() - 0.5) * 0.14;
      p.vx = (Math.random() - 0.5) * 0.8;
      p.vy = 0.5 + Math.random() * 0.8;
      p.vz = (Math.random() - 0.5) * 0.8;
      p.rx = Math.random() * Math.PI;
      p.ry = Math.random() * Math.PI;
      p.vrx = 6;
      p.vry = 6;
      p.scale = 0.95;
      p.color.set(emitted === 1 ? '#fde047' : '#fb7185');
      this.particleMesh.setColorAt(i, p.color);
    }
    if (emitted > 0 && this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateBouquetFlight(perfNowMs: number): void {
    const flight = this.activeBouquetFlight;
    if (!flight) return;

    const u = Math.min(1, (perfNowMs - flight.startMs) / flight.durationMs);
    if (u >= 1) {
      this.activeBouquetFlight = null;
      this.flyingBouquetMesh.visible = false;
      return;
    }

    const inv = 1 - u;
    const midX = (flight.startPos.x + flight.targetPos.x) * 0.5;
    const midZ = (flight.startPos.z + flight.targetPos.z) * 0.5;
    const midY = Math.max(flight.startPos.y, flight.targetPos.y) + 2.95;

    const bx = inv * inv * flight.startPos.x + 2 * inv * u * midX + u * u * flight.targetPos.x;
    const by = inv * inv * flight.startPos.y + 2 * inv * u * midY + u * u * flight.targetPos.y;
    const bz = inv * inv * flight.startPos.z + 2 * inv * u * midZ + u * u * flight.targetPos.z;

    this.flyingBouquetMesh.position.set(bx, by, bz);
    this.flyingBouquetMesh.rotation.x += 0.18;
    this.flyingBouquetMesh.rotation.z += 0.14;

    if (this.elapsedSec - flight.lastSparkSec >= 0.045) {
      flight.lastSparkSec = this.elapsedSec;
      this.spawnBouquetTrailSpark(bx, by, bz);
    }
  }

  private updateStageShowFX(dt: number, beatPulse: number, bassEnergy: number): void {
    // 1. Subtle bass-reactive stage vibration + woofer pump
    this.stageGroup.position.y = bassEnergy * 0.028 * (0.4 + beatPulse * 0.6);

    const wooferScale = 1 + beatPulse * 0.24 + bassEnergy * 0.16;
    for (const woofer of this.stageWoofers) {
      woofer.scale.set(wooferScale, 1, wooferScale);
    }

    // 2. Stage soft volumetric spotlights sway & brighten in Balada / Hora do Casório
    const balada = this.baladaBlend;
    for (let i = 0; i < this.stageBeamCones.length; i += 1) {
      const cone = this.stageBeamCones[i];
      const dir = i === 0 ? 1 : -1;
      const speed = 1.9 + balada * 1.4;
      cone.rotation.z = dir * (0.28 + Math.sin(this.elapsedSec * speed + i * 1.4) * (0.28 + balada * 0.22));
      const mat = cone.material as THREE.ShaderMaterial;
      mat.uniforms.uOpacity.value = 0.14 + balada * 0.22 + beatPulse * (0.1 + balada * 0.14);
      if (balada > 0.3) {
        mat.uniforms.uColor.value.set(i === 0 ? '#2dd4bf' : '#ec4899');
      } else {
        mat.uniforms.uColor.value.set(i === 0 ? '#fbbf24' : '#f472b6');
      }
    }

    // 3. Flicker cake table candles gently
    for (let i = 0; i < this.cakeCandleFlames.length; i += 1) {
      const fl = this.cakeCandleFlames[i];
      const flicker = 0.9 + Math.sin(this.elapsedSec * 11 + i * 1.7) * 0.24;
      fl.scale.set(0.82, 1.35 * flicker, 0.82);
    }

    // 4. Musical notes from Sopro (LEFT) & hearts from Cantora Diva (RIGHT)
    if (this.elapsedSec >= this.nextSaxNoteAtSec) {
      this.nextSaxNoteAtSec = this.elapsedSec + 0.55;
      const slot = this.stageSprites.find((s) => !s.active && s.kind === 'note');
      if (slot) {
        slot.active = true;
        slot.life = 0;
        slot.maxLife = 1.85;
        slot.sprite.position.set(-1.5 + (Math.random() - 0.5) * 0.26, 1.15, -8.5);
        slot.vx = (Math.random() - 0.5) * 0.42;
        slot.vy = 0.94 + Math.random() * 0.34;
        slot.vz = 0.16;
        slot.baseScale = 0.44 + Math.random() * 0.16;
        slot.sprite.visible = true;
      }
    }

    if (this.elapsedSec >= this.nextSingerHeartAtSec) {
      this.nextSingerHeartAtSec = this.elapsedSec + 0.68;
      const slot = this.stageSprites.find((s) => !s.active && s.kind === 'heart');
      if (slot) {
        slot.active = true;
        slot.life = 0;
        slot.maxLife = 1.75;
        slot.sprite.position.set(1.62 + (Math.random() - 0.5) * 0.36, 1.56, -8.52);
        slot.vx = (Math.random() - 0.5) * 0.36;
        slot.vy = 0.86 + Math.random() * 0.35;
        slot.vz = 0.12;
        slot.baseScale = 0.4 + Math.random() * 0.14;
        slot.sprite.visible = true;
      }
    }

    // Floating hearts above kissing couple on large gifts!
    if (this.coupleKissUntil > Date.now() && this.elapsedSec >= this.nextKissHeartAtSec) {
      this.nextKissHeartAtSec = this.elapsedSec + 0.28;
      const slot = this.stageSprites.find((s) => !s.active && s.kind === 'heart');
      if (slot) {
        slot.active = true;
        slot.life = 0;
        slot.maxLife = 1.7;
        slot.sprite.position.set((Math.random() - 0.5) * 0.7, 1.85, (Math.random() - 0.5) * 0.5);
        slot.vx = (Math.random() - 0.5) * 0.4;
        slot.vy = 1.05 + Math.random() * 0.4;
        slot.vz = (Math.random() - 0.5) * 0.3;
        slot.baseScale = 0.52 + Math.random() * 0.16;
        slot.sprite.visible = true;
      }
    }

    for (const s of this.stageSprites) {
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        s.sprite.visible = false;
        continue;
      }
      const u = s.life / s.maxLife;
      s.sprite.position.x += s.vx * dt + Math.sin(this.elapsedSec * 4 + s.life * 3) * 0.18 * dt;
      s.sprite.position.y += s.vy * dt;
      s.sprite.position.z += s.vz * dt;
      const alpha = u < 0.2 ? u / 0.2 : 1 - (u - 0.2) / 0.8;
      s.sprite.material.opacity = Math.max(0, alpha * 0.92);
      const scale = s.baseScale * (0.78 + Math.sin(u * Math.PI) * 0.42);
      s.sprite.scale.set(scale, scale, 1);
    }
  }

  private updateParticles(dt: number): void {
    let anyDirty = false;
    for (let i = 0; i < this.particles.length; i += 1) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyDirty = true;

      p.life += dt;
      if (p.life >= p.maxLife || p.y < 0.04) {
        p.active = false;
        this.particleDummy.position.set(0, -20, 0);
        this.particleDummy.scale.setScalar(0);
        this.particleDummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, this.particleDummy.matrix);
        continue;
      }

      p.vy -= 4.4 * p.gravityScale * dt;
      p.vx *= 1 - Math.min(0.9, 0.65 * dt);
      p.vz *= 1 - Math.min(0.9, 0.65 * dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;

      const fade = 1 - p.life / p.maxLife;
      const s = p.scale * Math.min(1, fade * 2.2);
      this.particleDummy.position.set(p.x, p.y, p.z);
      this.particleDummy.rotation.set(p.rx, p.ry, 0);
      this.particleDummy.scale.setScalar(s);
      this.particleDummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.particleDummy.matrix);
    }

    if (anyDirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateInteractionBeams(wallNowMs: number, beatPulse: number): void {
    let beamIdx = 0;

    // Dedicated glowing golden volumetric sky beam for active VIP / Medium-Gift Spotlight!
    if (this.latestVipSpotlight && this.latestVipSpotlight.expiresAt > wallNowMs) {
      const pos = this.crowd.getGuestPosition(this.latestVipSpotlight.userId);
      if (pos && beamIdx < BEAM_POOL_SIZE) {
        const beam = this.beamPool[beamIdx];
        const mat = this.beamMats[beamIdx];
        beam.visible = true;
        beam.position.set(pos.x, 3.6, pos.z);
        const pulseScale = 1.32 + beatPulse * 0.22;
        beam.scale.set(pulseScale, 1.15, pulseScale);
        mat.uniforms.uOpacity.value = 0.36 + beatPulse * 0.14;
        mat.uniforms.uColor.value.set('#fef08a');
        beamIdx += 1;
      }
    }

    const visuals = this.crowd.getGuestVisuals();
    for (let i = 0; i < visuals.length; i += 1) {
      if (beamIdx >= BEAM_POOL_SIZE) break;
      const entry = visuals[i];
      const ageMs = wallNowMs - entry.guest.beamTriggerAt;
      if (ageMs < 0 || ageMs >= BEAM_DURATION_MS) continue;

      const u = ageMs / BEAM_DURATION_MS;
      const alpha = u < 0.2 ? (u / 0.2) * 0.34 : (1 - (u - 0.2) / 0.8) * 0.34;
      const beam = this.beamPool[beamIdx];
      const mat = this.beamMats[beamIdx];

      beam.visible = true;
      const dropY = 3.2 + (1 - Math.min(1, u * 3.5)) * 2.4;
      beam.position.set(entry.currentX, dropY, entry.currentZ);
      const scaleXZ = entry.guest.isVip ? 1.25 : 0.92;
      beam.scale.set(scaleXZ, 1, scaleXZ);
      mat.uniforms.uOpacity.value = Math.max(0, alpha);
      mat.uniforms.uColor.value.set(entry.guest.isVip ? '#fef08a' : '#fbbf24');
      beamIdx += 1;
    }

    for (let i = beamIdx; i < BEAM_POOL_SIZE; i += 1) {
      this.beamPool[i].visible = false;
    }
  }

  private updateAtmosphereAndSpotlights(
    dt: number,
    beatPulse: number,
    bassEnergy: number,
    wallNowMs: number,
  ): void {
    const horaCasorioActive = this.horaCasorioUntil > wallNowMs;
    const targetBalada = this.baladaMode || horaCasorioActive ? 1 : 0;
    this.baladaBlend += (targetBalada - this.baladaBlend) * Math.min(1, dt * 3.5);
    const b = this.baladaBlend;

    const desiredSkyMap = b > 0.5 ? this.textures.skyDomeBalada : this.textures.skyDome;
    if (this.skyMat.map !== desiredSkyMap) {
      this.skyMat.map = desiredSkyMap;
      this.skyMat.needsUpdate = true;
    }

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.lerpColors(this.bgWarmColor, this.bgBaladaColor, b);
    }
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.lerpColors(this.fogWarmColor, this.fogBaladaColor, b);
      this.scene.fog.density = THREE.MathUtils.lerp(0.0085, 0.0115, b);
    }

    // Iluminação equilibrada (4 luzes no total) mantendo o piso creme sempre legível e sem estouro!
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.78, 0.44, b);
    this.keyLight.intensity = THREE.MathUtils.lerp(1.32, 0.58, b);

    this.coupleSpotLight.intensity = 2.35 + beatPulse * 0.55 + b * 0.65;
    this.bandGlowLight.intensity = 2.65 + beatPulse * 0.7 + bassEnergy * 0.75 + b * 0.7;
    if (horaCasorioActive) {
      const strobePhase = Math.floor(this.elapsedSec * 3.5) % 3;
      this.coupleSpotLight.color.set(
        strobePhase === 0 ? '#fde047' : strobePhase === 1 ? '#f472b6' : '#2dd4bf',
      );
      this.bandGlowLight.color.set(strobePhase === 0 ? '#2dd4bf' : '#fbbf24');
    } else if (b > 0.4) {
      this.coupleSpotLight.color.set('#f5d0fe');
      this.bandGlowLight.color.set('#2dd4bf');
    } else {
      this.coupleSpotLight.color.set('#ffdf9e');
      this.bandGlowLight.color.set('#ffbc61');
    }

    // 3 Soft Volumetric Spotlights (paleta âmbar, rosa e turquesa sem estourar o piso)
    const t = this.elapsedSec;
    const speedBoost = 1 + b * 0.95 + (horaCasorioActive ? 0.55 : 0);
    for (const spot of this.spotlights) {
      const tx = Math.sin(t * spot.speed * speedBoost + spot.phase) * spot.radius;
      const tz =
        Math.cos(t * spot.speed * 0.82 * speedBoost + spot.phase) * (spot.radius * 0.9) +
        spot.targetStageBias * b;
      spot.spotDisc.position.set(tx, 0.062, tz);
      spot.cone.lookAt(tx, 0.06, tz);
      spot.cone.rotateX(-Math.PI / 2);

      this.tempColor.lerpColors(spot.normalColor, spot.baladaColor, b);
      spot.coneMat.uniforms.uColor.value.copy(this.tempColor);
      spot.discMat.color.copy(this.tempColor);

      spot.coneMat.uniforms.uOpacity.value =
        THREE.MathUtils.lerp(0.12, 0.24, b) + beatPulse * (0.04 + b * 0.12);
      spot.discMat.opacity =
        THREE.MathUtils.lerp(0.06, 0.18, b) + beatPulse * (0.03 + b * 0.09);
    }

    // Floating garden fireflies & golden dust
    const posAttr = this.fireflies.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i += 1) {
      const bx = this.fireflyBasePos[i * 3];
      const by = this.fireflyBasePos[i * 3 + 1];
      const bz = this.fireflyBasePos[i * 3 + 2];
      posAttr.setXYZ(
        i,
        bx + Math.sin(t * 0.9 + i) * 0.35,
        by + Math.sin(t * 1.4 + i * 1.7) * 0.25,
        bz + Math.cos(t * 0.85 + i * 0.6) * 0.35,
      );
    }
    posAttr.needsUpdate = true;
  }

  private updateCameraDirector(dt: number, nowMs: number): void {
    const hasActiveVipSpotlight =
      this.latestVipSpotlight !== null && this.latestVipSpotlight.expiresAt > nowMs;
    const isLargeGiftCoupleFocus =
      this.coupleKissUntil > nowMs || this.horaCasorioUntil > nowMs;

    if (isLargeGiftCoupleFocus) {
      this.activeShot = 'couple';
    } else if (hasActiveVipSpotlight) {
      this.activeShot = 'vip_event';
    } else if (this.cameraMode === 'auto') {
      this.autoShotTimerSec += dt;
      if (this.autoShotTimerSec >= this.autoShotDurationSec) {
        this.autoShotTimerSec = 0;
        this.autoShotIndex = (this.autoShotIndex + 1) % AUTO_CAMERA_SEQUENCE.length;
        const nextShot = AUTO_CAMERA_SEQUENCE[this.autoShotIndex];
        const durations = PARTY_CONFIG.CAMERA.SHOT_DURATIONS_SEC;
        this.autoShotDurationSec =
          nextShot === 'orbit'
            ? durations.orbit
            : nextShot === 'band'
              ? durations.band
              : nextShot === 'crowd'
                ? durations.crowd
                : nextShot === 'couple'
                  ? durations.couple
                  : durations.focus;

        if (nextShot === 'focus') {
          // Escolhe recém-chegado ou VIP da frente para o plano rápido de destaque
          const recent = [...this.latestGuests]
            .sort((a, b) => b.joinedAt - a.joinedAt)[0];
          const vip = this.latestGuests.find((g) => g.isTopGifter || g.isVip);
          this.focusGuestId = recent && nowMs - recent.joinedAt < 18000
            ? recent.userId
            : (vip?.userId ?? recent?.userId ?? null);
        }
      }
      this.activeShot = AUTO_CAMERA_SEQUENCE[this.autoShotIndex];
    } else {
      this.activeShot = this.cameraMode;
    }

    if (this.activeShot !== this.lastBlendShot) {
      this.lastBlendShot = this.activeShot;
      this.transitionFromPos.copy(this.camPos);
      this.transitionFromTarget.copy(this.camTarget);
      this.transitionFromFov = this.currentFov;
      this.transitionProgress = 0;
    }

    const t = this.elapsedSec;
    // Leve respiração cinematográfica contínua (nunca estática nem brusca)
    const breatheY = Math.sin(t * 0.72) * 0.11;
    const breatheX = Math.cos(t * 0.48) * 0.09;

    // Raio dinâmico da multidão para que a panorâmica enquadre de 50 a 500 baratas perfeitamente!
    const guestCount = this.latestGuests.length;
    const crowdSpreadBonus = Math.min(8.5, Math.max(0, (guestCount - 45) / 55));

    if (this.activeShot === 'vip_event' && this.latestVipSpotlight) {
      const pos = this.crowd.getGuestPosition(this.latestVipSpotlight.userId);
      const gx = pos ? pos.x : 0;
      const gz = pos ? pos.z : 3.25;
      const radialLen = Math.max(0.01, Math.hypot(gx, gz));
      const nx = gx / radialLen;
      const nz = gz / radialLen;
      const orbitSway = Math.sin(t * 0.95) * 0.65;
      this.desiredCamPos.set(
        gx + nx * 3.4 - nz * orbitSway,
        2.55 + breatheY,
        gz + nz * 3.4 + nx * orbitSway,
      );
      this.desiredCamTarget.set(gx, 1.12, gz);
      this.desiredFov = 45;
    } else if (this.activeShot === 'focus') {
      const pos = this.focusGuestId ? this.crowd.getGuestPosition(this.focusGuestId) : null;
      const gx = pos ? pos.x : 0;
      const gz = pos ? pos.z : 3.25;
      const radialLen = Math.max(0.01, Math.hypot(gx, gz));
      const nx = gx / radialLen;
      const nz = gz / radialLen;
      const sway = Math.sin(t * 0.85) * 0.55;
      this.desiredCamPos.set(
        gx - nx * 2.8 - nz * sway,
        2.65 + breatheY,
        gz - nz * 2.8 + nx * sway,
      );
      this.desiredCamTarget.set(gx, 1.08, gz);
      this.desiredFov = 46;
    } else if (this.activeShot === 'orbit') {
      // (a) Panorâmica alta orbitando toda a roda (10–15s)
      const angle = Math.sin(t * 0.145) * 1.15;
      const radius = 16.2 + crowdSpreadBonus * 1.05;
      const height = 12.4 + crowdSpreadBonus * 0.72 + breatheY * 1.5;
      this.desiredCamPos.set(
        Math.sin(angle) * radius + breatheX,
        height,
        Math.cos(angle) * radius,
      );
      this.desiredCamTarget.set(0, 0.85, -0.5);
      this.desiredFov = 54;
    } else if (this.activeShot === 'crowd') {
      // (c) Travelling cinematográfico percorrendo a roda de baratas (10–15s)
      const sweepAngle = t * 0.22;
      const camRadius = 1.65;
      this.desiredCamPos.set(
        Math.sin(sweepAngle) * camRadius + breatheX,
        4.75 + breatheY,
        Math.cos(sweepAngle) * camRadius,
      );
      this.desiredCamTarget.set(
        Math.sin(sweepAngle) * 7.2,
        0.72,
        Math.cos(sweepAngle) * 7.2,
      );
      this.desiredFov = 49;
    } else if (this.activeShot === 'band') {
      // (b) Panorâmica para o palco e letreiro (5–7s), 100% desobstruída
      const swayX = Math.sin(t * 0.28) * 0.42;
      this.desiredCamPos.set(swayX, 2.58 + breatheY, -1.8);
      this.desiredCamTarget.set(swayX * 0.12, 2.1, -10.2);
      this.desiredFov = 56;
    } else {
      // (d) Close-up suave no casal dançando / beijo no presente grande (6–10s)
      const a = Math.sin(t * 0.24) * 0.78;
      const radius = isLargeGiftCoupleFocus ? 2.95 : 3.38;
      this.desiredCamPos.set(
        Math.sin(a) * radius + breatheX * 0.5,
        (isLargeGiftCoupleFocus ? 2.15 : 2.38) + breatheY,
        Math.cos(a) * radius,
      );
      this.desiredCamTarget.set(0, 0.96, -0.02);
      this.desiredFov = isLargeGiftCoupleFocus ? 46 : 50;
    }

    if (this.transitionProgress < 1) {
      this.transitionProgress = Math.min(1, this.transitionProgress + dt / this.transitionDurationSec);
      const eased = easeInOutCubic(this.transitionProgress);
      this.camPos.lerpVectors(this.transitionFromPos, this.desiredCamPos, eased);
      this.camTarget.lerpVectors(this.transitionFromTarget, this.desiredCamTarget, eased);
      this.currentFov = THREE.MathUtils.lerp(this.transitionFromFov, this.desiredFov, eased);
    } else {
      const damp = 1 - Math.exp(-3.1 * dt);
      this.camPos.lerp(this.desiredCamPos, damp);
      this.camTarget.lerp(this.desiredCamTarget, damp);
      this.currentFov += (this.desiredFov - this.currentFov) * damp;
    }

    if (Math.abs(this.camera.fov - this.currentFov) > 0.02) {
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
  }

  private updateAdaptiveQuality(dt: number): void {
    if (this.isSoftwareGl) return;

    const instFps = 1 / Math.max(0.004, dt);
    this.fpsRingBuffer[this.fpsSampleCursor] = Math.min(120, instFps);
    this.fpsSampleCursor = (this.fpsSampleCursor + 1) % this.fpsRingBuffer.length;
    if (this.fpsSampleCount < this.fpsRingBuffer.length) {
      this.fpsSampleCount += 1;
    }

    let sum = 0;
    for (let i = 0; i < this.fpsSampleCount; i += 1) {
      sum += this.fpsRingBuffer[i];
    }
    this.rollingFps = sum / Math.max(1, this.fpsSampleCount);

    if (this.fpsSampleCount < 30) return;

    if (this.rollingFps < PARTY_CONFIG.QUALITY.FPS_DOWNGRADE_THRESHOLD) {
      this.lowFpsDurationSec += dt;
      this.highFpsDurationSec = 0;
      if (this.lowFpsDurationSec > 2.2) {
        this.lowFpsDurationSec = 0;
        if (this.qualityTier === 'high') {
          this.applyQualityTier('medium');
        } else if (this.qualityTier === 'medium') {
          this.applyQualityTier('low');
        }
      }
    } else if (this.rollingFps > PARTY_CONFIG.QUALITY.FPS_UPGRADE_THRESHOLD) {
      this.highFpsDurationSec += dt;
      this.lowFpsDurationSec = 0;
      if (this.highFpsDurationSec > 5.0) {
        this.highFpsDurationSec = 0;
        if (this.qualityTier === 'low') {
          this.applyQualityTier('medium');
        } else if (this.qualityTier === 'medium') {
          this.applyQualityTier('high');
        }
      }
    } else {
      this.lowFpsDurationSec = Math.max(0, this.lowFpsDurationSec - dt * 0.5);
    }
  }

  private applyQualityTier(tier: QualityTier): void {
    if (this.qualityTier === tier) return;
    this.qualityTier = tier;
    const dpr = window.devicePixelRatio || 1;
    if (tier === 'high') {
      this.currentPixelRatio = Math.min(dpr, PARTY_CONFIG.QUALITY.MAX_PIXEL_RATIO);
      this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    } else if (tier === 'medium') {
      this.currentPixelRatio = Math.min(dpr, PARTY_CONFIG.QUALITY.MEDIUM_PIXEL_RATIO);
      this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    } else {
      this.currentPixelRatio = PARTY_CONFIG.QUALITY.LOW_PIXEL_RATIO;
      this.renderer.shadowMap.enabled = false;
    }
    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.handleResize();
  }

  private projectOverlaysTo2D(bassEnergy: number, vuLevel: number): void {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width <= 0 || height <= 0) return;

    const nowWall = Date.now();
    const isCoupleShot = this.activeShot === 'couple';
    const isBandShot = this.activeShot === 'band';
    const vipTargetId = this.latestVipSpotlight?.userId;

    interface CandidateOverlay extends ProjectedGuestOverlay {
      rawSx: number;
      rawSy: number;
      isRecentJoin: boolean;
    }

    const candidates: CandidateOverlay[] = [];
    const inFrameGuestIds: string[] = [];
    const visuals = this.crowd.getGuestVisuals();

    for (let i = 0; i < visuals.length; i += 1) {
      const entry = visuals[i];
      if (!entry.visible) continue;
      const g = entry.guest;
      const headHeight = 1.66 * g.scale;
      this.projVec.set(entry.currentX, headHeight, entry.currentZ);
      const dist = entry.distanceToCam;
      if (dist < 1.35) continue;

      this.projVec.project(this.camera);
      if (this.projVec.z < -1 || this.projVec.z > 1) continue;

      const rawSx = (this.projVec.x * 0.5 + 0.5) * width;
      const rawSy = (-this.projVec.y * 0.5 + 0.5) * height;
      if (rawSx < -40 || rawSx > width + 40 || rawSy < -24 || rawSy > height + 24) continue;

      if (rawSx >= 20 && rawSx <= width - 20 && rawSy >= 100 && rawSy <= height - 56) {
        inFrameGuestIds.push(g.userId);
      }

      const opacity = Math.max(0.32, Math.min(1, (24.0 - dist) / 11.0));
      const scaleFactor = Math.max(0.72, Math.min(1.04, 11.0 / Math.max(5.0, dist)));
      candidates.push({
        userId: g.userId,
        username: g.username,
        avatarUrl: g.avatarUrl,
        avatarColor: g.avatarColor,
        isVip: g.isVip,
        vipRank: g.vipRank,
        isTopGifter: g.isTopGifter,
        hasBouquet: g.hasBouquetUntil > nowWall,
        screenX: rawSx,
        screenY: rawSy,
        rawSx,
        rawSy,
        distance: dist,
        scaleFactor,
        opacity,
        tailOffsetPx: 0,
        showNametag: true,
        isRecentJoin: nowWall - g.joinedAt < 6500,
        speechBubble: g.speechBubble && g.speechBubble.expiresAt > nowWall ? g.speechBubble : null,
      });
    }

    // 1. Balões de fala (até 8 simultâneos, tamanho de tela constante, sem sobreposição!)
    const bubbleCandidates = candidates
      .filter((c) => {
        if (!c.speechBubble) return false;
        const framed =
          c.rawSx >= 14 &&
          c.rawSx <= width - 14 &&
          c.rawSy >= 104 &&
          c.rawSy <= height - 48;
        if (!framed) return false;
        if (isCoupleShot) {
          const coversCouple =
            Math.abs(c.rawSx - width * 0.5) < width * 0.26 &&
            c.rawSy > height * 0.25 &&
            c.rawSy < height * 0.72;
          if (coversCouple) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ageA = nowWall - (a.speechBubble?.createdAt ?? 0);
        const ageB = nowWall - (b.speechBubble?.createdAt ?? 0);
        return a.distance * 120 + ageA * 0.22 - (b.distance * 120 + ageB * 0.22);
      })
      .slice(0, PARTY_CONFIG.SPEECH_MAX_SIMULTANEOUS);

    const bubbleRects: { x: number; y: number; w: number; h: number }[] = [];
    const selectedBubbleIds = new Set<string>();
    const bubbleW = 190;
    const bubbleH = 56;
    const minX = Math.min(108, width * 0.36);
    const maxX = Math.max(minX, width - minX);

    for (let i = 0; i < bubbleCandidates.length; i += 1) {
      const b = bubbleCandidates[i];
      selectedBubbleIds.add(b.userId);
      b.screenX = Math.max(minX, Math.min(maxX, b.rawSx));
      b.screenY = Math.max(128, Math.min(height - 54, b.rawSy));
      b.opacity = 1;
      // Tamanho constante na tela para balões de fala (não encolhe com distância!)
      b.scaleFactor = 1;
      b.showNametag = true;

      for (const prev of bubbleRects) {
        const dx = b.screenX - prev.x;
        const dy = b.screenY - prev.y;
        if (Math.abs(dx) < bubbleW * 0.88 && Math.abs(dy) < bubbleH * 0.92) {
          if (b.screenY - bubbleH >= 128) {
            b.screenY = prev.y - bubbleH - 4;
          } else {
            b.screenY = prev.y + bubbleH + 4;
          }
          if (Math.abs(b.screenX - prev.x) < 120) {
            const pushDir = b.screenX >= prev.x ? 1 : -1;
            b.screenX = Math.max(minX, Math.min(maxX, b.screenX + pushDir * 56));
          }
        }
      }
      b.screenY = Math.max(128, Math.min(height - 54, b.screenY));
      b.tailOffsetPx = Math.max(-68, Math.min(68, b.rawSx - b.screenX));
      bubbleRects.push({ x: b.screenX, y: b.screenY, w: bubbleW, h: bubbleH });
    }

    for (const c of candidates) {
      if (c.speechBubble && !selectedBubbleIds.has(c.userId)) {
        c.speechBubble = null;
      }
    }

    // 2. Crachás completos para até 60 baratas (falando, recém-chegadas, VIPs e mais próximas)
    //    e apenas círculo colorido barato (<canvas>) para todas as demais baratas distantes!
    const finalOverlays: ProjectedGuestOverlay[] = [...bubbleCandidates];
    const distantDots: ProjectedDotMarker[] = [];

    if (!isBandShot && !isCoupleShot) {
      const remaining = candidates
        .filter((c) => !selectedBubbleIds.has(c.userId))
        .filter((c) => c.rawSx >= 16 && c.rawSx <= width - 16 && c.rawSy >= 86 && c.rawSy <= height - 40)
        .sort((a, b) => {
          if (vipTargetId) {
            if (a.userId === vipTargetId) return -1;
            if (b.userId === vipTargetId) return 1;
          }
          if (a.isRecentJoin !== b.isRecentJoin) return a.isRecentJoin ? -1 : 1;
          if (a.isTopGifter !== b.isTopGifter) return a.isTopGifter ? -1 : 1;
          if (a.isVip !== b.isVip) return a.isVip ? -1 : 1;
          return a.distance - b.distance;
        });

      const fullBudget = Math.max(0, PARTY_CONFIG.FULL_NAMETAG_MAX - finalOverlays.length);
      let fullCount = 0;

      for (let i = 0; i < remaining.length; i += 1) {
        const c = remaining[i];
        const canShowFull = fullCount < fullBudget && (c.isRecentJoin || c.isVip || c.distance < 21.5);
        if (canShowFull) {
          finalOverlays.push(c);
          fullCount += 1;
        } else {
          // Baratas distantes: apenas bolinha colorida leve no canvas 2D!
          distantDots.push({
            screenX: c.rawSx,
            screenY: c.rawSy,
            color: c.isVip ? '#FBBF24' : c.avatarColor,
            isVip: c.isVip,
            radius: c.isVip ? 5.2 : Math.max(3.0, Math.min(4.8, 62 / Math.max(10, c.distance))),
          });
        }
      }
    }

    // 3. Background Party Table Guest Gossip Bubble
    const projectedTableBubbles: TableGossipBubble[] = [];
    if (!isBandShot && !isCoupleShot && this.backgroundTableGuests.length > 0) {
      if (this.activeTableGossip && this.elapsedSec > this.activeTableGossip.expiresAtSec) {
        this.activeTableGossip = null;
      }

      if (!this.activeTableGossip && this.elapsedSec >= this.nextTableGossipAtSec) {
        this.nextTableGossipAtSec = this.elapsedSec + 5.6;
        const visibleTableGuests: BackgroundTableGuest[] = [];
        for (const tg of this.backgroundTableGuests) {
          this.projVec.set(tg.worldX, tg.isSeated ? 1.82 : 1.55, tg.worldZ);
          this.projVec.project(this.camera);
          if (this.projVec.z < -1 || this.projVec.z > 1) continue;
          const sx = (this.projVec.x * 0.5 + 0.5) * width;
          const sy = (-this.projVec.y * 0.5 + 0.5) * height;
          if (sx >= 30 && sx <= width - 30 && sy >= 120 && sy <= height - 60) {
            visibleTableGuests.push(tg);
          }
        }
        if (visibleTableGuests.length > 0) {
          this.tableGossipCursor += 1;
          const chosen = visibleTableGuests[this.tableGossipCursor % visibleTableGuests.length];
          const text =
            TABLE_GOSSIP_COMMENTS[this.tableGossipCursor % TABLE_GOSSIP_COMMENTS.length];
          this.activeTableGossip = {
            id: `tg_${this.tableGossipCursor}_${Math.floor(this.elapsedSec * 10)}`,
            guestIndex: chosen.index,
            text,
            expiresAtSec: this.elapsedSec + 4.0,
          };
        }
      }

      if (this.activeTableGossip) {
        const tg = this.backgroundTableGuests[this.activeTableGossip.guestIndex];
        if (tg) {
          this.projVec.set(tg.worldX, tg.isSeated ? 1.82 : 1.55, tg.worldZ);
          const dist = this.camera.position.distanceTo(this.projVec);
          this.projVec.project(this.camera);
          if (this.projVec.z >= -1 && this.projVec.z <= 1) {
            const rawSx = (this.projVec.x * 0.5 + 0.5) * width;
            const rawSy = (-this.projVec.y * 0.5 + 0.5) * height;
            if (rawSx >= 10 && rawSx <= width - 10 && rawSy >= 110 && rawSy <= height - 44) {
              const clampedX = Math.max(minX, Math.min(maxX, rawSx));
              const clampedY = Math.max(134, Math.min(height - 52, rawSy));
              const overlaps = bubbleRects.some(
                (r) => Math.abs(clampedX - r.x) < 160 && Math.abs(clampedY - r.y) < 58,
              );
              if (!overlaps) {
                projectedTableBubbles.push({
                  id: this.activeTableGossip.id,
                  guestIndex: tg.index,
                  username: tg.username,
                  avatarColor: tg.avatarColor,
                  text: this.activeTableGossip.text,
                  screenX: clampedX,
                  screenY: clampedY,
                  scaleFactor: 1,
                  opacity: Math.max(0.65, Math.min(0.98, (28 - dist) / 12)),
                  tailOffsetPx: Math.max(-48, Math.min(48, rawSx - clampedX)),
                });
              }
            }
          }
        }
      }
    }

    let telemetry: PerformanceTelemetry | undefined;
    if (this.elapsedSec - this.lastTelemetryAtSec >= 0.4) {
      this.lastTelemetryAtSec = this.elapsedSec;
      telemetry = {
        fps: Math.round(this.rollingFps),
        qualityTier: this.qualityTier,
        visibleGuests: this.crowd.visibleCount,
        totalGuests: this.latestGuests.length,
        drawCalls: this.renderer.info.render.calls,
        pixelRatio: Number(this.currentPixelRatio.toFixed(2)),
      };
    }

    this.callbacks.onProjectOverlays(
      finalOverlays,
      distantDots,
      projectedTableBubbles,
      this.activeShot,
      inFrameGuestIds,
      bassEnergy,
      vuLevel,
      telemetry,
    );
  }

  private tick = (nowMs: number): void => {
    if (this.disposed) return;

    const rawDt = (nowMs - this.lastFrameMs) / 1000;
    const dt = Math.min(0.11, Math.max(0.001, rawDt));
    this.lastFrameMs = nowMs;
    this.elapsedSec += dt;

    this.updateAdaptiveQuality(dt);

    const beat = this.audio.sampleBeat(nowMs);
    const beatPulse = beat.beatPulse;
    const beatPhase = beat.beatPhase;
    const bassEnergy = beat.bassEnergy;
    const danceEnergy = beat.danceEnergy;
    const perfNowMs = performance.now();
    const wallNowMs = Date.now();

    const dancePulse = Math.min(
      1.25,
      beatPulse + (beat.usingCustomAudio ? bassEnergy * 0.28 : 0),
    );

    // 1. Update Smooth Cinematic Camera Director
    this.updateCameraDirector(dt, wallNowMs);

    // 2. Animate Bride & Groom Couple Dance (waltz + spin + hand-on-heart + kiss on large gift!)
    const isCoupleKissing = this.coupleKissUntil > wallNowMs;
    const spinAge = perfNowMs - this.brideSpinStartMs;
    const brideSpin = spinAge >= 0 && spinAge < 440 ? (spinAge / 440) * Math.PI * 2 : 0;
    this.coupleGroup.rotation.y =
      this.elapsedSec * (0.28 + 0.16 * Math.min(1, danceEnergy)) +
      Math.sin(this.elapsedSec * 0.8) * 0.14;
    this.brideRig.root.rotation.y = -Math.PI * 0.44 + brideSpin;
    animateCoupleWaltz(
      this.groomRig,
      this.brideRig,
      this.elapsedSec,
      dancePulse,
      beatPhase,
      danceEnergy,
      isCoupleKissing,
    );

    // 3. Animate 3 Live Band Musicians + Stage Show FX
    animateBandMusician(
      this.bandRigs.saxophonist,
      'sax',
      this.elapsedSec,
      dancePulse,
      beatPhase,
      danceEnergy,
    );
    animateBandMusician(
      this.bandRigs.drummer,
      'drum',
      this.elapsedSec,
      dancePulse,
      beatPhase,
      danceEnergy,
    );
    animateBandMusician(
      this.bandRigs.singer,
      'singer',
      this.elapsedSec,
      dancePulse,
      beatPhase,
      danceEnergy,
    );
    this.updateStageShowFX(dt, dancePulse, bassEnergy);
    this.updateBouquetFlight(perfNowMs);

    // 4. Update GPU-Instanced 500-Cockroach Crowd (dança em vertex shader, onda, LOD, walk-in + poof!)
    const bandShotActive =
      this.activeShot === 'band' || (this.lastBlendShot === 'band' && this.transitionProgress < 1);
    this.crowd.update(
      dt,
      this.elapsedSec,
      wallNowMs,
      dancePulse,
      beatPhase,
      danceEnergy,
      this.camera.position,
      bandShotActive,
      (x, z, isVip) => this.spawnArrivalPoof(x, z, isVip),
    );

    // 5. Animate Outer Party Table Background Guests (seated & standing)
    for (const tg of this.backgroundTableGuests) {
      animateCockroachRig(
        tg.rig,
        this.elapsedSec,
        dancePulse * 0.75,
        beatPhase,
        tg.phaseOffset,
        0,
        0.78 * danceEnergy,
        0,
        tg.isSeated,
        0,
      );
    }

    // 6. Sequential Chasing Marquee Bulbs, Festoon Lights, Spotlights & Beams
    const chaseSpeed = 5.5 + bassEnergy * 5.2 + this.baladaBlend * 3.5;
    const chaseIndex = Math.floor(this.elapsedSec * chaseSpeed);
    const signCount = this.signBulbMesh.count;
    for (let i = 0; i < signCount; i += 1) {
      const mod = (i - chaseIndex) % 3;
      const lit = mod === 0 || (beatPulse > 0.62 && mod === -1);
      if (this.baladaBlend > 0.5) {
        this.bulbColorTemp.set(
          lit ? '#ffffff' : i % 3 === 0 ? '#ec4899' : i % 3 === 1 ? '#2dd4bf' : '#facc15',
        );
      } else {
        this.bulbColorTemp.set(lit ? '#fff9d6' : '#f5a623');
      }
      this.signBulbMesh.setColorAt(i, this.bulbColorTemp);
    }
    if (this.signBulbMesh.instanceColor) this.signBulbMesh.instanceColor.needsUpdate = true;

    const festoonStep = Math.floor(this.elapsedSec * (2.6 + bassEnergy * 2.4));
    const festoonCount = this.festoonBulbMesh.count;
    for (let i = 0; i < festoonCount; i += 1) {
      const glow =
        (i + festoonStep) % 4 === 0
          ? '#fff6cc'
          : i % 2 === 0
            ? '#ffda79'
            : '#ffb347';
      this.bulbColorTemp.set(glow);
      this.festoonBulbMesh.setColorAt(i, this.bulbColorTemp);
    }
    if (this.festoonBulbMesh.instanceColor) this.festoonBulbMesh.instanceColor.needsUpdate = true;

    const archCount = this.archBulbMesh.count;
    for (let i = 0; i < archCount; i += 1) {
      const glow = (i + chaseIndex) % 3 === 0 ? '#fff9db' : '#ffc857';
      this.bulbColorTemp.set(glow);
      this.archBulbMesh.setColorAt(i, this.bulbColorTemp);
    }
    if (this.archBulbMesh.instanceColor) this.archBulbMesh.instanceColor.needsUpdate = true;

    this.updateAtmosphereAndSpotlights(dt, dancePulse, bassEnergy, wallNowMs);
    this.updateInteractionBeams(wallNowMs, dancePulse);
    this.updateParticles(dt);

    // 7. Render frame
    this.renderer.render(this.scene, this.camera);

    // 8. Project visible guest nametags, distant dots & speech bubbles to 2D
    this.projectOverlaysTo2D(bassEnergy, beat.vuLevel);

    this.scheduleNextTick();
  };

  private scheduleNextTick(): void {
    if (this.disposed) return;

    if (!this.isSoftwareGl) {
      this.rafId = window.requestAnimationFrame(this.tick);
      return;
    }

    const gl = this.renderer.getContext();
    const isWebGL2 =
      typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    if (isWebGL2) {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (sync) {
        gl.flush();
        const pollFence = () => {
          if (this.disposed) {
            gl.deleteSync(sync);
            return;
          }
          const status = gl.clientWaitSync(sync, 0, 0);
          if (status === gl.TIMEOUT_EXPIRED) {
            this.paceTimeoutId = window.setTimeout(pollFence, 16);
            return;
          }
          gl.deleteSync(sync);
          this.paceTimeoutId = window.setTimeout(() => {
            if (!this.disposed) this.rafId = window.requestAnimationFrame(this.tick);
          }, 80);
        };
        this.paceTimeoutId = window.setTimeout(pollFence, 16);
        return;
      }
    }

    this.paceTimeoutId = window.setTimeout(() => {
      if (!this.disposed) this.rafId = window.requestAnimationFrame(this.tick);
    }, 90);
  }

  public handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    if (this.paceTimeoutId !== null) window.clearTimeout(this.paceTimeoutId);
    this.resizeObserver.disconnect();

    this.crowd.dispose();
    this.assets.dispose();
    this.textures.dispose();
    this.disposableEnvGeos.forEach((g) => g.dispose());
    this.disposableEnvMats.forEach((m) => m.dispose());
    this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

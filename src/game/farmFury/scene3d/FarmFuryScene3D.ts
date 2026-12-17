import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  collectNearbyEggsWithBasket,
  getNaturalEggColorHex,
  resetPlayerPose,
  stepPlayerMovement,
} from '../engine';
import {
  BARN_ROOF_PEAK,
  BARN_WALL_HEIGHT,
  INITIAL_EGGS,
  MAX_ACTIVE_HERO_FARMERS,
  MAX_EGGS,
  MAX_GROUND_EGG_INSTANCES,
  MAX_POOL_PARTICLES,
  type FarmFuryWorldState,
  type FarmWinner,
  type PlayerMoveInput,
  type ProjectedCalloutMarker,
  type ProjectedChickenDonorMarker,
  type ProjectedFarmerDonorMarker,
} from '../types';
import {
  createEnclosedBarnInterior,
  createFirstPersonFarmerViewmodel,
  createHeroFarmer3D,
  createNaturalOvalEggGeometry,
  createVillainChicken3D,
  type BarnLanternRig3D,
  type ChickenRig3D,
  type FarmerViewmodel3D,
  type HeroFarmerRig3D,
} from './models';
import { createFarmProceduralTextures, type FarmProceduralTextures } from './textures';

export interface SceneProjectionFrame {
  chickenDonors: ProjectedChickenDonorMarker[];
  farmerDonors: ProjectedFarmerDonorMarker[];
  callouts: ProjectedCalloutMarker[];
}

export interface FarmFuryScene3DOptions {
  container: HTMLElement;
  worldRef: { current: FarmFuryWorldState };
  captureMode?: boolean;
  onBasketCollected?: (collectedCount: number, winnerTriggered: FarmWinner | null) => void;
  onPlayerFootstep?: () => void;
  onPointerLockChange?: (locked: boolean) => void;
  onWebglContextLost?: () => void;
}

const MAX_FALLING_INSTANCES = 72;
const MAX_VACUUMED_INSTANCES = 72;

const MIN_PITCH = -0.82;
const MAX_PITCH = 0.72;

// Pre-allocated zero-GC math scratch objects outside the render loop
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _baseLanternColor = new THREE.Color(0xffae4a);
const _tensionRedColor = new THREE.Color(0xff4d5a);
const _hopeEmeraldColor = new THREE.Color(0x5ef0a8);
const _pulseTintColor = new THREE.Color();
const _blendedLightColor = new THREE.Color();
const _vec3 = new THREE.Vector3();
const _mouthWorldPos = new THREE.Vector3();
const _farWorldPos = new THREE.Vector3();
const _suctionDir = new THREE.Vector3();
const _suctionRight = new THREE.Vector3();
const _suctionUp = new THREE.Vector3();
const _eggStartVec = new THREE.Vector3();
const _eggPosVec = new THREE.Vector3();
const _farmerMouthPos = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _moveInput: PlayerMoveInput = { forward: 0, right: 0 };

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function detectMobileProfile(): boolean {
  if (typeof window === 'undefined') return false;
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  return coarsePointer || mobileUa || window.innerWidth <= 768;
}

/**
 * Prevents projected 3D->2D donor avatar pills from stacking on top of each other on narrow mobile screens.
 */
function spreadProjectedMarkers<T extends { screenX: number; screenY: number; visible: boolean }>(
  markers: T[],
  minY: number,
  maxY: number,
  minDx = 126,
  minDy = 46,
): void {
  const visibleMarkers = markers.filter((m) => m.visible);
  visibleMarkers.sort((a, b) => a.screenY - b.screenY);
  for (let i = 1; i < visibleMarkers.length; i += 1) {
    const curr = visibleMarkers[i];
    for (let j = 0; j < i; j += 1) {
      const prev = visibleMarkers[j];
      if (Math.abs(curr.screenX - prev.screenX) < minDx && Math.abs(curr.screenY - prev.screenY) < minDy) {
        curr.screenY = Math.min(maxY, Math.max(minY, prev.screenY + minDy));
      }
    }
  }
}

export class FarmFuryScene3D {
  public readonly isSoftwareGl: boolean;
  public readonly isMobileProfile: boolean;
  private readonly maxVisualGroundEggs: number;
  private readonly visualEggScaleBoost: number;
  private readonly container: HTMLElement;
  private readonly worldRef: { current: FarmFuryWorldState };
  private readonly captureMode: boolean;
  private hasPlayerMoved = false;
  private readonly onBasketCollected?: (count: number, winner: FarmWinner | null) => void;
  private readonly onPlayerFootstep?: () => void;
  private readonly onPointerLockChange?: (locked: boolean) => void;
  private readonly onWebglContextLost?: () => void;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly textures: FarmProceduralTextures;
  private readonly envRT: THREE.WebGLRenderTarget;

  private readonly barnLanterns: BarnLanternRig3D[] = [];
  private readonly lanternLights: THREE.PointLight[] = [];
  private readonly lanternFloorPools: THREE.MeshBasicMaterial[] = [];
  private readonly lanternDustPoints: THREE.Points;
  private readonly lanternDustBasePos: Float32Array;
  private readonly lanternGlowTex: THREE.CanvasTexture;
  private readonly chickenRigs: ChickenRig3D[] = [];
  private readonly farmerPool: HeroFarmerRig3D[] = [];
  private readonly viewmodel: FarmerViewmodel3D;

  private readonly groundEggInstanced: THREE.InstancedMesh;
  private readonly fallingEggInstanced: THREE.InstancedMesh;
  private readonly vacuumedEggInstanced: THREE.InstancedMesh;
  private readonly particleInstanced: THREE.InstancedMesh;
  private readonly shockwavePool: Array<{
    mesh: THREE.Mesh;
    material: THREE.MeshBasicMaterial;
  }> = [];

  private resizeObserver: ResizeObserver | null = null;
  private width = 432;
  private height = 768;
  private disposed = false;
  private frameCounter = 0;
  private prevFallingCount = 0;
  private prevVacuumedCount = 0;
  private prevParticleCount = 0;

  // Free First-Person Movement & Look Input State
  private smoothYaw = 0;
  private smoothPitch = -0.22;
  private baseFov = 78;
  private smoothFov = 78;
  private pointerLocked = false;
  private activeLookPointerId: number | null = null;
  private dragStartX = 0;
  private dragStartY = 0;
  private readonly heldKeys = new Set<string>();
  private joystickX = 0;
  private joystickY = 0;
  private lastFootstepCycle = 0;

  constructor(options: FarmFuryScene3DOptions) {
    this.container = options.container;
    this.worldRef = options.worldRef;
    this.captureMode = Boolean(options.captureMode);
    this.onBasketCollected = options.onBasketCollected;
    this.onPlayerFootstep = options.onPlayerFootstep;
    this.onPointerLockChange = options.onPointerLockChange;
    this.onWebglContextLost = options.onWebglContextLost;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.isMobileProfile = detectMobileProfile();
    this.baseFov = this.isMobileProfile ? 80 : 75;
    this.smoothFov = this.baseFov;
    // Strict 1:1 ground egg instancing (all 10,000 initial eggs up to 20,000 max rendered immediately
    // on both Desktop and Mobile so zero hidden eggs ever pop in after cleaning an area!)
    this.maxVisualGroundEggs = MAX_GROUND_EGG_INSTANCES;
    this.visualEggScaleBoost = 1.0;

    const rect = this.container.getBoundingClientRect();
    this.width = Math.max(240, Math.round(rect.width || 432));
    this.height = Math.max(320, Math.round(rect.height || 768));

    const dpr = window.devicePixelRatio || 1;
    const effectivePixelRatio = this.isSoftwareGl
      ? 1
      : Math.min(dpr, this.isMobileProfile ? 1.5 : 2);
    const enableAntialias = !this.isSoftwareGl && !(this.isMobileProfile && dpr >= 1.5);

    this.renderer = new THREE.WebGLRenderer({
      antialias: enableAntialias,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(effectivePixelRatio);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && !this.isMobileProfile;
    this.renderer.shadowMap.type = this.isMobileProfile
      ? THREE.PCFShadowMap
      : THREE.PCFSoftShadowMap;
    this.renderer.setSize(this.width, this.height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.dataset.testid = 'farm-fury-webgl-canvas';
    this.container.appendChild(this.renderer.domElement);

    // Cozy Night Barn Atmosphere: starry twilight sky outside ajar doors/windows + warm-indigo depth fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1224);
    this.scene.fog = new THREE.FogExp2(0x18131c, 0.013);

    // Subtle reflections balanced for cozy night lantern illumination
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.26;
    pmrem.dispose();

    const world = this.worldRef.current;
    this.camera = new THREE.PerspectiveCamera(
      this.baseFov,
      this.width / Math.max(1, this.height),
      0.1,
      110,
    );
    this.camera.rotation.order = 'YXZ';
    this.camera.position.set(world.player.x, world.player.y, world.player.z);
    this.scene.add(this.camera);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createFarmProceduralTextures(maxAniso, { isMobile: this.isMobileProfile });

    // Cozy Night Barn Lighting Rig: single shadow caster for mobile efficiency + warm lanterns
    const hemiLight = new THREE.HemisphereLight(0x668ccf, 0x331d10, 0.62);
    hemiLight.position.set(0, 11.2, 0);
    this.scene.add(hemiLight);

    // Cool moonlight fill streaming softly through the ajar North entrance door & windows (shadowless for mobile GPU budget)
    const moonLight = new THREE.DirectionalLight(0x8bb6f2, 0.56);
    moonLight.position.set(1.8, 9.2, -24.0);
    moonLight.castShadow = false;
    this.scene.add(moonLight);

    // Single shadow-casting warm overhead barn key light (512px on mobile, 1024px on desktop)
    const warmBarnKey = new THREE.DirectionalLight(0xffcb7e, 0.82);
    warmBarnKey.position.set(6.0, 10.2, 5.5);
    warmBarnKey.castShadow = !this.isSoftwareGl && !this.isMobileProfile;
    const shadowSize = this.isMobileProfile ? 512 : 1024;
    warmBarnKey.shadow.mapSize.set(shadowSize, shadowSize);
    warmBarnKey.shadow.camera.near = 1;
    warmBarnKey.shadow.camera.far = 48;
    warmBarnKey.shadow.camera.left = -18;
    warmBarnKey.shadow.camera.right = 18;
    warmBarnKey.shadow.camera.top = 22;
    warmBarnKey.shadow.camera.bottom = -22;
    warmBarnKey.shadow.bias = -0.0005;
    warmBarnKey.shadow.normalBias = 0.025;
    warmBarnKey.shadow.radius = this.isMobileProfile ? 2 : 4;
    this.scene.add(warmBarnKey);

    // Procedural soft golden radial glow texture shared by floor light pools & drifting dust motes
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 128;
    glowCanvas.height = 128;
    const gCtx = glowCanvas.getContext('2d');
    if (gCtx) {
      const grad = gCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
      grad.addColorStop(0, 'rgba(255, 224, 150, 1)');
      grad.addColorStop(0.35, 'rgba(255, 184, 82, 0.55)');
      grad.addColorStop(0.75, 'rgba(255, 146, 48, 0.14)');
      grad.addColorStop(1, 'rgba(255, 146, 48, 0)');
      gCtx.fillStyle = grad;
      gCtx.fillRect(0, 0, 128, 128);
    }
    this.lanternGlowTex = new THREE.CanvasTexture(glowCanvas);
    this.lanternGlowTex.colorSpace = THREE.SRGBColorSpace;

    // Warm hanging lantern PointLights (2 on mobile, 4 on desktop) + 4 cozy golden floor light-pool discs
    const poolGeo = new THREE.PlaneGeometry(11.5, 11.5);
    const pointLightPositions = this.isMobileProfile ? [-6.0, 8.0] : [-12.0, -4.0, 4.0, 12.0];
    for (const lz of pointLightPositions) {
      const lampLight = new THREE.PointLight(
        0xffae4a,
        this.isMobileProfile ? 34 : 25,
        this.isMobileProfile ? 32 : 27,
        1.5,
      );
      lampLight.position.set(0, 6.75, lz);
      this.scene.add(lampLight);
      this.lanternLights.push(lampLight);
    }
    for (const lz of [-12.0, -4.0, 4.0, 12.0]) {
      const poolMat = new THREE.MeshBasicMaterial({
        map: this.lanternGlowTex,
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const poolMesh = new THREE.Mesh(poolGeo, poolMat);
      poolMesh.rotation.x = -Math.PI / 2;
      poolMesh.position.set(0, 0.025, lz);
      this.scene.add(poolMesh);
      this.lanternFloorPools.push(poolMat);
    }

    // Gently drifting warm lantern dust motes (48 on mobile, 96 on desktop)
    const moteCount = this.isMobileProfile ? 48 : 96;
    const motePositions = new Float32Array(moteCount * 3);
    this.lanternDustBasePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i += 1) {
      const mx = (((i * 73) % 100) / 100 - 0.5) * 26;
      const my = 0.8 + (((i * 41) % 100) / 100) * 6.4;
      const mz = (((i * 29) % 100) / 100 - 0.5) * 34;
      motePositions[i * 3] = mx;
      motePositions[i * 3 + 1] = my;
      motePositions[i * 3 + 2] = mz;
      this.lanternDustBasePos[i * 3] = mx;
      this.lanternDustBasePos[i * 3 + 1] = my;
      this.lanternDustBasePos[i * 3 + 2] = mz;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    const moteMat = new THREE.PointsMaterial({
      map: this.lanternGlowTex,
      color: 0xffd78a,
      size: 0.22,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.lanternDustPoints = new THREE.Points(moteGeo, moteMat);
    this.scene.add(this.lanternDustPoints);

    // Complete Low-Poly Normal-Mapped Barn Interior (straw nests in coops, wall feeders/waterers, ajar door & windows)
    const barnBuilt = createEnclosedBarnInterior(this.textures, world.coopShelters);
    this.scene.add(barnBuilt.group);
    this.barnLanterns.push(...barnBuilt.lanterns);

    // 12 Resident Natural-Plumage Hens resting inside their coop straw nests until Villain events
    for (let i = 0; i < world.coopChickens.length; i += 1) {
      const c = world.coopChickens[i];
      const rig = createVillainChicken3D(c.plumageKind, c.plumageHex, c.accentHex, this.textures);
      rig.root.visible = true;
      rig.contactShadow.visible = true;
      rig.root.position.set(c.x, c.y, c.z);
      rig.root.rotation.set(c.pitch, c.yaw, c.bank);
      this.scene.add(rig.root);
      this.scene.add(rig.contactShadow);
      this.chickenRigs.push(rig);
    }

    // 8 Pooled Simultaneous 3D Hero Farmer Actors
    for (let i = 0; i < MAX_ACTIVE_HERO_FARMERS; i += 1) {
      const farmerRig = createHeroFarmer3D(this.textures);
      farmerRig.root.visible = false;
      this.scene.add(farmerRig.root);
      this.farmerPool.push(farmerRig);
    }

    // First-Person Farmer Viewmodel attached to camera (Woven Basket default)
    this.viewmodel = createFirstPersonFarmerViewmodel(this.textures);
    this.camera.add(this.viewmodel.root);

    // Smooth natural oval egg geometry: ultra-light 48-tri mobile floor mesh so ALL 10,000-20,000 eggs
    // render in 1 draw call at smooth FPS, paired with 96-tri standard mesh for close-up dynamic eggs
    const groundEggGeo = createNaturalOvalEggGeometry(1, this.isMobileProfile ? 'mobile' : 'standard');
    const dynamicEggGeo = createNaturalOvalEggGeometry(1, 'standard');
    const groundEggMat = this.isMobileProfile
      ? new THREE.MeshLambertMaterial({ color: 0xffffff })
      : new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.46,
          metalness: 0.02,
        });
    const dynamicEggMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.44,
      metalness: 0.02,
    });

    this.groundEggInstanced = new THREE.InstancedMesh(
      groundEggGeo,
      groundEggMat,
      this.maxVisualGroundEggs,
    );
    this.groundEggInstanced.frustumCulled = false;
    this.groundEggInstanced.castShadow = false;
    this.groundEggInstanced.receiveShadow = !this.isMobileProfile;

    const initVisualLimit = Math.min(this.maxVisualGroundEggs, world.groundEggSlots.length);
    for (let i = 0; i < initVisualLimit; i += 1) {
      this.writeGroundEggInstance(i, world.groundEggSlots[i]);
    }
    this.groundEggInstanced.instanceMatrix.needsUpdate = true;
    if (this.groundEggInstanced.instanceColor) {
      this.groundEggInstanced.instanceColor.needsUpdate = true;
    }
    this.groundEggInstanced.count = this.computeVisualEggCount(world.eggCount);
    this.scene.add(this.groundEggInstanced);

    this.fallingEggInstanced = new THREE.InstancedMesh(dynamicEggGeo, dynamicEggMat, MAX_FALLING_INSTANCES);
    this.fallingEggInstanced.frustumCulled = false;
    this.fallingEggInstanced.count = 0;
    this.scene.add(this.fallingEggInstanced);

    this.vacuumedEggInstanced = new THREE.InstancedMesh(dynamicEggGeo, dynamicEggMat, MAX_VACUUMED_INSTANCES);
    this.vacuumedEggInstanced.frustumCulled = false;
    this.vacuumedEggInstanced.count = 0;
    this.scene.add(this.vacuumedEggInstanced);

    // Pooled 3D Particles (single InstancedMesh, zero GC)
    const particleGeo = new THREE.OctahedronGeometry(0.11, 0);
    const particleMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.particleInstanced = new THREE.InstancedMesh(particleGeo, particleMat, MAX_POOL_PARTICLES);
    this.particleInstanced.frustumCulled = false;
    this.particleInstanced.count = 0;
    this.scene.add(this.particleInstanced);

    // 4 Pooled 3D Floor Shockwave Rings for Tier 2-5 gifts, combos, 100-Likes slow & 3-Shares boost (0 draw calls when idle)
    const shockRingGeo = new THREE.RingGeometry(0.84, 1.0, 28);
    shockRingGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffc83d,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(shockRingGeo, mat);
      mesh.visible = false;
      mesh.position.y = 0.06;
      this.scene.add(mesh);
      this.shockwavePool.push({ mesh, material: mat });
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindInputListeners();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  private computeVisualEggCount(logicalEggCount: number): number {
    return Math.max(
      0,
      Math.min(this.maxVisualGroundEggs, Math.min(MAX_EGGS, Math.round(logicalEggCount))),
    );
  }

  private writeGroundEggInstance(
    index: number,
    slot: FarmFuryWorldState['groundEggSlots'][number],
  ): void {
    if (index < 0 || index >= this.maxVisualGroundEggs) return;
    _dummy.position.set(slot.x, slot.y, slot.z);
    _dummy.rotation.set(slot.tiltX, slot.rotY, slot.tiltZ);
    _dummy.scale.setScalar(slot.scale * this.visualEggScaleBoost);
    _dummy.updateMatrix();
    this.groundEggInstanced.setMatrixAt(index, _dummy.matrix);

    _color.setHex(getNaturalEggColorHex(slot.tint));
    this.groundEggInstanced.setColorAt(index, _color);
  }

  public getRenderer(): THREE.WebGLRenderer {
    return this.renderer;
  }

  public getVisibleFloorEggCount(): number {
    return this.groundEggInstanced.count;
  }

  public isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  private isActivePlayPhase(): boolean {
    const p = this.worldRef.current.phase;
    return p === 'playing' || p === 'hero_countdown';
  }

  public requestPointerLock(): void {
    if (this.disposed || !this.isActivePlayPhase()) return;
    try {
      const dom = this.renderer.domElement as HTMLCanvasElement & {
        requestPointerLock?: () => Promise<void> | void;
      };
      const maybePromise = dom.requestPointerLock?.();
      if (maybePromise && typeof (maybePromise as Promise<void>).catch === 'function') {
        void (maybePromise as Promise<void>).catch(() => {});
      }
    } catch {
      // Safe fallback to drag-to-look when PointerLock is disallowed in sandboxed iframes
    }
  }

  public exitPointerLock(): void {
    try {
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
    } catch {
      // Ignore
    }
  }

  public setVirtualJoystick(x: number, y: number): void {
    this.joystickX = Math.max(-1, Math.min(1, x));
    this.joystickY = Math.max(-1, Math.min(1, y));
  }

  public recenterCamera(): void {
    const world = this.worldRef.current;
    resetPlayerPose(world);
    this.smoothYaw = world.player.yaw;
    this.smoothPitch = world.player.pitch;
  }

  private handleResize(): void {
    if (this.disposed) return;
    const rect = this.container.getBoundingClientRect();
    const nextW = Math.max(240, Math.round(rect.width || 432));
    const nextH = Math.max(320, Math.round(rect.height || 768));
    if (nextW === this.width && nextH === this.height) return;
    this.width = nextW;
    this.height = nextH;
    this.camera.aspect = this.width / Math.max(1, this.height);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.width, this.height, false);
  }

  private readonly onPointerLockChangeDom = () => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    this.pointerLocked = locked;
    this.onPointerLockChange?.(locked);
  };

  private readonly onMouseMoveLocked = (e: MouseEvent) => {
    if (!this.pointerLocked || !this.isActivePlayPhase()) return;
    const p = this.worldRef.current.player;
    p.yaw -= e.movementX * 0.0028;
    p.pitch = THREE.MathUtils.clamp(p.pitch - e.movementY * 0.0024, MIN_PITCH, MAX_PITCH);
  };

  private readonly onPointerDown = (e: PointerEvent) => {
    if (this.pointerLocked) return;
    if (this.activeLookPointerId !== null) return;
    this.activeLookPointerId = e.pointerId;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    if (this.pointerLocked) return;
    if (this.activeLookPointerId !== e.pointerId) return;
    const dx = e.clientX - this.dragStartX;
    const dy = e.clientY - this.dragStartY;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;

    if (!this.isActivePlayPhase()) return;
    const isTouch = e.pointerType === 'touch';
    const yawSens = isTouch ? 0.0085 : 0.0052;
    const pitchSens = isTouch ? 0.0058 : 0.0042;
    const p = this.worldRef.current.player;
    p.yaw -= dx * yawSens;
    p.pitch = THREE.MathUtils.clamp(p.pitch - dy * pitchSens, MIN_PITCH, MAX_PITCH);
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    if (this.activeLookPointerId !== e.pointerId) return;
    this.activeLookPointerId = null;
  };

  private readonly onDoubleClick = () => {
    if (this.isMobileProfile) return;
    if (this.isActivePlayPhase() && !this.pointerLocked) {
      this.requestPointerLock();
    }
  };

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }
    const key = e.key.toLowerCase();
    if (
      key === 'w' ||
      key === 'a' ||
      key === 's' ||
      key === 'd' ||
      key === 'q' ||
      key === 'e' ||
      key === 'arrowleft' ||
      key === 'arrowright' ||
      key === 'arrowup' ||
      key === 'arrowdown'
    ) {
      if (this.isActivePlayPhase() && key.startsWith('arrow')) {
        e.preventDefault();
      }
      this.heldKeys.add(key);
    } else if (key === 'r' && this.isActivePlayPhase()) {
      this.recenterCamera();
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.key.toLowerCase());
  };

  private readonly onWindowBlur = () => {
    this.heldKeys.clear();
    this.activeLookPointerId = null;
    this.joystickX = 0;
    this.joystickY = 0;
  };

  private readonly onVisibilityChange = () => {
    if (document.hidden) {
      this.heldKeys.clear();
      this.activeLookPointerId = null;
      this.joystickX = 0;
      this.joystickY = 0;
    }
  };

  private readonly onContextLost = (e: Event) => {
    e.preventDefault();
    this.onWebglContextLost?.();
  };

  private bindInputListeners(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('dblclick', this.onDoubleClick);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('mousemove', this.onMouseMoveLocked);
    document.addEventListener('pointerlockchange', this.onPointerLockChangeDom);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    dom.addEventListener('webglcontextlost', this.onContextLost);
  }

  public renderFrame(
    dt: number,
    movementDt: number = dt,
    shouldProject = true,
  ): SceneProjectionFrame | null {
    const world = this.worldRef.current;
    const realMoveDt = Math.max(0, Math.min(movementDt, 0.25));

    if (!this.isActivePlayPhase() && this.pointerLocked) {
      this.exitPointerLock();
    }

    // 1. Gather free first-person movement inputs (WASD / Arrows + Virtual Joystick)
    let forward = 0;
    let right = 0;
    if (this.heldKeys.has('w') || this.heldKeys.has('arrowup')) forward += 1;
    if (this.heldKeys.has('s') || this.heldKeys.has('arrowdown')) forward -= 1;
    if (this.heldKeys.has('d') || this.heldKeys.has('arrowright')) right += 1;
    if (this.heldKeys.has('a') || this.heldKeys.has('arrowleft')) right -= 1;

    if (this.isActivePlayPhase()) {
      if (this.heldKeys.has('q')) world.player.yaw += 1.65 * realMoveDt;
      if (this.heldKeys.has('e')) world.player.yaw -= 1.65 * realMoveDt;
    }

    _moveInput.forward = Math.max(-1, Math.min(1, forward - this.joystickY));
    _moveInput.right = Math.max(-1, Math.min(1, right + this.joystickX));

    // Sub-step locomotion in <= 0.04s chunks using real wall-clock dt so mobile phones never
    // move slower than 60fps PC even when frame rate dips on mid-range GPUs!
    let remMove = realMoveDt;
    if (remMove <= 1e-4) {
      stepPlayerMovement(world, _moveInput, dt);
    } else {
      while (remMove > 1e-4) {
        const subStep = Math.min(0.04, remMove);
        stepPlayerMovement(world, _moveInput, subStep);
        remMove -= subStep;
      }
    }

    // Emit stride-synced wooden barn floor footstep sound when player walks
    if (this.isActivePlayPhase() && world.player.isMoving) {
      const stepCycle = Math.floor(world.player.bobPhase / Math.PI);
      if (stepCycle !== this.lastFootstepCycle) {
        this.lastFootstepCycle = stepCycle;
        this.onPlayerFootstep?.();
      }
    }

    if (world.phase === 'title') {
      this.hasPlayerMoved = false;
    } else if (world.player.isMoving) {
      this.hasPlayerMoved = true;
    }

    // 2. Fluid 1-by-1 Egg-to-Vacuum Auto-Collection (strictly picks ONLY real eggs rendered on screen!)
    if (
      this.isActivePlayPhase() &&
      (world.player.isMoving || (!this.captureMode && this.hasPlayerMoved))
    ) {
      const pickupDt = world.player.isMoving ? realMoveDt : realMoveDt * 0.6;
      const basketRes = collectNearbyEggsWithBasket(
        world,
        pickupDt,
        undefined,
        this.groundEggInstanced.count,
      );
      if (basketRes.collectedCount > 0) {
        this.onBasketCollected?.(basketRes.collectedCount, basketRes.winnerTriggered);
      }
    } else {
      world.basketPickupTimer = Math.max(0, world.basketPickupTimer - realMoveDt);
    }

    // Dynamic cozy night barn lantern sway, red-zone (> 10.000) tension color shift & gift shockwave lighting pulse
    this.frameCounter += 1;
    const dangerTension =
      world.eggCount > INITIAL_EGGS
        ? Math.min(1, 0.25 + ((world.eggCount - INITIAL_EGGS) / Math.max(1, MAX_EGGS - INITIAL_EGGS)) * 0.75)
        : 0;
    const heroHope =
      world.eggCount < INITIAL_EGGS
        ? Math.min(1, (INITIAL_EGGS - world.eggCount) / Math.max(1, INITIAL_EGGS))
        : 0;

    _blendedLightColor.copy(_baseLanternColor);
    if (dangerTension > 0.01) {
      _blendedLightColor.lerp(_tensionRedColor, dangerTension * 0.58);
    } else if (heroHope > 0.01) {
      _blendedLightColor.lerp(_hopeEmeraldColor, heroHope * 0.36);
    }
    if (world.barnPulseIntensity > 0.01) {
      _pulseTintColor.setHex(world.barnPulseHex);
      _blendedLightColor.lerp(_pulseTintColor, Math.min(0.75, world.barnPulseIntensity * 0.72));
    }

    const swayBoost = 1 + world.lanternSwingImpulse * 3.8;
    const flickerSpeed = 5.2 + dangerTension * 6.5;

    for (let i = 0; i < this.barnLanterns.length; i += 1) {
      const lantern = this.barnLanterns[i];
      const phase = world.worldTime * (1.45 + world.lanternSwingImpulse * 2.2) + lantern.basePhase;
      lantern.pivot.rotation.z = Math.sin(phase) * 0.036 * swayBoost;
      lantern.pivot.rotation.x = Math.cos(phase * 0.72) * 0.018 * swayBoost;
      const flicker =
        Math.sin(world.worldTime * flickerSpeed + lantern.basePhase) * (0.14 + dangerTension * 0.14) +
        Math.sin(world.worldTime * 11.7 + lantern.basePhase * 2.1) * 0.07;
      lantern.bulbMaterial.emissive.copy(_blendedLightColor);
      lantern.bulbMaterial.emissiveIntensity = 1.9 + flicker + world.barnPulseIntensity * 1.25;
      const light = this.lanternLights[i];
      if (light) {
        const baseIntensity = this.isMobileProfile ? 34 : 25;
        light.color.copy(_blendedLightColor);
        light.intensity = baseIntensity + flicker * 14 + world.barnPulseIntensity * 22;
      }
      const poolMat = this.lanternFloorPools[i];
      if (poolMat) {
        poolMat.color.copy(_blendedLightColor);
        poolMat.opacity = Math.min(0.45, 0.19 + flicker * 0.08 + world.barnPulseIntensity * 0.18);
      }
    }

    // Update pooled 3D barn floor shockwave rings (zero draw calls when inactive)
    for (let i = 0; i < this.shockwavePool.length; i += 1) {
      const entry = this.shockwavePool[i];
      const sw = world.shockwaves[i];
      if (!sw || sw.life <= 0) {
        entry.mesh.visible = false;
        continue;
      }
      const alpha = Math.max(0, Math.min(1, sw.life / Math.max(0.01, sw.maxLife)));
      entry.mesh.visible = true;
      entry.mesh.position.set(sw.x, 0.06, sw.z);
      entry.mesh.scale.setScalar(sw.radius);
      entry.material.color.setHex(sw.colorHex);
      entry.material.opacity = alpha * 0.72;
    }

    // Drift warm golden lantern dust motes lazily (throttled to 30Hz on mobile to save CPU/GPU upload)
    if (!this.isMobileProfile || this.frameCounter % 2 === 0) {
      const dustAttr = this.lanternDustPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const dustArr = dustAttr.array as Float32Array;
      const tDust = world.worldTime;
      for (let i = 0; i < dustArr.length; i += 3) {
        const idx = i / 3;
        dustArr[i] = this.lanternDustBasePos[i] + Math.sin(tDust * 0.42 + idx * 1.13) * 0.45;
        dustArr[i + 1] = this.lanternDustBasePos[i + 1] + Math.sin(tDust * 0.65 + idx * 0.87) * 0.28;
        dustArr[i + 2] = this.lanternDustBasePos[i + 2] + Math.cos(tDust * 0.38 + idx * 1.41) * 0.45;
      }
      dustAttr.needsUpdate = true;
    }

    // 3. First-Person Camera Pose (Title panoramic tour vs. Playing free exploration + trauma shake)
    const shakeAmp = world.cameraShakeTrauma * world.cameraShakeTrauma * 0.095;
    const shakeX = (Math.sin(world.worldTime * 48.3) + Math.cos(world.worldTime * 71.1)) * shakeAmp;
    const shakeY = (Math.cos(world.worldTime * 53.7) - Math.sin(world.worldTime * 64.9)) * shakeAmp;

    if (world.phase === 'title') {
      const orbitAngle = world.worldTime * 0.22;
      const tourX = Math.sin(orbitAngle) * 5.8;
      const tourZ = 11.5 + Math.cos(orbitAngle) * 2.2;
      this.camera.position.set(tourX, 3.1, tourZ);
      this.camera.lookAt(0, 1.35, -5.5);
    } else {
      let targetYaw = world.player.yaw;
      let targetPitch = world.player.pitch;
      const activeChicken = world.coopChickens.find((c) => c.behavior !== 'sheltered');
      if (world.cameraMode === 'auto' && activeChicken && !this.pointerLocked) {
        const dx = activeChicken.x - world.player.x;
        const dz = activeChicken.z - world.player.z;
        const desiredYaw = Math.atan2(-dx, -dz);
        const diff = Math.atan2(Math.sin(desiredYaw - targetYaw), Math.cos(desiredYaw - targetYaw));
        targetYaw += diff * 0.22;
        targetPitch = THREE.MathUtils.clamp(targetPitch + 0.1, MIN_PITCH, MAX_PITCH);
      }

      this.smoothYaw = this.pointerLocked
        ? targetYaw
        : this.smoothYaw +
          Math.atan2(Math.sin(targetYaw - this.smoothYaw), Math.cos(targetYaw - this.smoothYaw)) *
            (1 - Math.exp(-18 * realMoveDt));
      this.smoothPitch = this.pointerLocked
        ? targetPitch
        : THREE.MathUtils.damp(this.smoothPitch, targetPitch, 18, realMoveDt);

      const walkBobY = world.player.isMoving ? Math.sin(world.player.bobPhase) * 0.055 : 0;
      const walkBobX = world.player.isMoving ? Math.cos(world.player.bobPhase * 0.5) * 0.028 : 0;
      const breathY = Math.sin(world.worldTime * 2.1) * 0.018;

      this.camera.position.set(
        world.player.x + walkBobX + shakeX * 1.2,
        world.player.y + walkBobY + breathY + shakeY,
        world.player.z,
      );

      _euler.set(
        THREE.MathUtils.clamp(this.smoothPitch + shakeY * 0.55, MIN_PITCH, MAX_PITCH),
        this.smoothYaw + shakeX * 0.55,
        0,
        'YXZ',
      );
      this.camera.quaternion.setFromEuler(_euler);
    }

    const speedFovOffset =
      world.speedBoostTimerSec > 0 ? 4.5 : world.slowEffectTimerSec > 0 ? -3.5 : 0;
    const desiredFov = this.baseFov + world.cameraFovKick + speedFovOffset;
    this.smoothFov = THREE.MathUtils.damp(this.smoothFov, desiredFov, 8, dt);
    if (Math.abs(this.camera.fov - this.smoothFov) > 0.05) {
      this.camera.fov = this.smoothFov;
      this.camera.updateProjectionMatrix();
    }

    // 4. Update all 12 Coop Shelter Chickens (sheltered inside coops OR actively exiting/laying/returning!)
    for (let i = 0; i < this.chickenRigs.length; i += 1) {
      const rig = this.chickenRigs[i];
      const c = world.coopChickens[i];
      if (!c) continue;

      rig.root.position.set(c.x, c.y, c.z);
      rig.root.rotation.set(c.pitch, c.yaw, c.bank);
      rig.root.scale.setScalar(c.scale);

      const isSheltered = c.behavior === 'sheltered';
      if (isSheltered) {
        // Occasional gentle wing rustle + lively head pecking inside the visible straw nests
        const flutterWave = Math.max(0, Math.sin(c.idlePhase * 0.48) - 0.82) * 2.4;
        const rustle = Math.sin(c.wingPhase * 4.5) * flutterWave;
        rig.leftWingPivot.rotation.z = -0.05 + rustle;
        rig.rightWingPivot.rotation.z = 0.05 - rustle;
        rig.headGroup.rotation.y = Math.sin(c.idlePhase * 1.15) * 0.42;
        rig.headGroup.rotation.x = Math.sin(c.idlePhase * 2.5) * 0.22;
        rig.bodyGroup.position.y = Math.sin(c.idlePhase * 1.3) * 0.025;
        rig.contactShadow.visible = false;
      } else {
        const flap = Math.sin(c.wingPhase) * 1.05;
        rig.leftWingPivot.rotation.z = -0.15 + flap;
        rig.rightWingPivot.rotation.z = 0.15 - flap;
        rig.headGroup.rotation.y = Math.sin(c.wingPhase * 0.35) * 0.16;
        rig.headGroup.rotation.x = -0.14;
        rig.tailGroup.rotation.x = Math.sin(c.wingPhase * 0.8) * 0.28;
        rig.bodyGroup.position.y = Math.sin(c.wingPhase) * 0.045;
        rig.contactShadow.visible = true;
        rig.contactShadow.position.set(c.x, 0.03, c.z);
        const heightFactor = Math.max(0.32, 1 - (c.y - 0.8) * 0.1);
        rig.contactShadow.scale.setScalar(heightFactor * c.scale);
        (rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.45 * heightFactor;
      }

      if (c.flashTimer > 0) {
        rig.bodyMaterial.emissive.setHex(0xffd7a8);
        rig.bodyMaterial.emissiveIntensity = 0.6;
      } else if (!isSheltered && c.targetScale >= 1.4) {
        // Tier 4-5 Boss Villain Hen radiant golden-crimson battle aura
        rig.bodyMaterial.emissive.setHex(0xff9e2c);
        rig.bodyMaterial.emissiveIntensity = 0.34 + Math.sin(world.worldTime * 12) * 0.12;
      } else if (!isSheltered && world.villainCombo.multiplier >= 1.5) {
        rig.bodyMaterial.emissive.setHex(0xf43f5e);
        rig.bodyMaterial.emissiveIntensity = 0.26;
      } else {
        rig.bodyMaterial.emissive.setHex(0x000000);
        rig.bodyMaterial.emissiveIntensity = 0;
      }
    }

    // 5. Update Multiple Simultaneous 3D Ceiling Vacuums descending from the barn roof & sweeping the floor
    const ceilingAnchorWorldY = BARN_WALL_HEIGHT + 1.15;
    for (let i = 0; i < this.farmerPool.length; i += 1) {
      const rig = this.farmerPool[i];
      const f = world.activeFarmers[i];
      if (!f) {
        rig.root.visible = false;
        continue;
      }

      const isSuper = f.tool === 'super_vacuum' || f.tier >= 4;
      rig.root.visible = true;
      rig.root.position.set(f.x, f.y, f.z);
      rig.root.rotation.y = f.yaw;

      // Color-code canister per donor (golden overdrive on Tier 4-5 Super Vacuum)
      rig.canisterMaterial.color.setHex(isSuper ? 0xeab308 : f.shirtHex);
      rig.domeMaterial.color.setHex(isSuper ? 0x92400e : f.hatHex);

      // Subtle aerodynamic sway as the ceiling vacuum glides across the barn floor
      rig.bodyGroup.rotation.x = Math.sin(f.actionPhase * 0.45) * 0.055;
      rig.bodyGroup.rotation.z = Math.cos(f.actionPhase * 0.45) * 0.055;

      // Dynamic telescopic ceiling hose reaching straight up into the barn roof rafters
      const hoseBottomLocalY = 1.34;
      const hoseTopLocalY = Math.max(hoseBottomLocalY + 0.5, BARN_ROOF_PEAK - f.y + 0.4);
      const hoseHeight = hoseTopLocalY - hoseBottomLocalY;
      rig.hoseShaft.scale.set(1, hoseHeight, 1);
      rig.hoseShaft.position.y = hoseBottomLocalY + hoseHeight * 0.5;

      for (let r = 0; r < rig.hoseRings.length; r += 1) {
        const frac = (r + 1) / (rig.hoseRings.length + 1);
        rig.hoseRings[r].position.y = hoseBottomLocalY + hoseHeight * frac;
      }

      // Pin ceiling flange flush at the barn rafters overhead
      rig.ceilingFlange.position.y = Math.max(hoseBottomLocalY + 0.25, ceilingAnchorWorldY - f.y);

      // Spin high-speed intake turbine blades inside the nozzle (even faster while actively sucking eggs)
      const isActivelyPulling = f.pendingEggsToSuck > 0 && f.y <= 2.4;
      const spinSpeed = isSuper ? (isActivelyPulling ? 34 : 24) : isActivelyPulling ? 26 : 16;
      rig.turbineSpinner.rotation.y += dt * spinSpeed;

      // Pulsing emerald / turbo gold suction glow
      const glowHex = isSuper ? 0xfde047 : 0x34d399;
      const emissiveHex = isSuper ? 0xf59e0b : 0x10b981;
      rig.vacuumRingMaterial.color.setHex(glowHex);
      rig.vacuumRingMaterial.emissive.setHex(emissiveHex);
      rig.vacuumRingMaterial.emissiveIntensity =
        (isSuper ? 1.65 : 1.2) +
        (isActivelyPulling ? 0.45 : 0) +
        Math.sin(world.worldTime * 20 + f.id) * 0.35;

      // Downward translucent suction vortex cone stretching from nozzle rim to barn floor (y = 0.04)
      const floorLocalY = 0.04 - f.y;
      const beamHeight = Math.max(0.35, f.y - 0.04);
      const suctionStrength = Math.max(0, Math.min(1, 1 - (f.y - 0.78) / 5.4));

      rig.suctionCone.visible = suctionStrength > 0.06;
      rig.suctionCone.scale.set(1, beamHeight, 1);
      rig.suctionCone.position.y = -beamHeight * 0.5 + 0.04;
      rig.suctionConeMaterial.color.setHex(glowHex);
      rig.suctionConeMaterial.opacity =
        (isSuper ? 0.28 : 0.21) * suctionStrength * (0.85 + Math.sin(world.worldTime * 16 + f.id) * 0.15);

      // Animated airflow suction rings rushing UP from the barn floor into the nozzle mouth
      for (let r = 0; r < rig.airflowRings.length; r += 1) {
        const ring = rig.airflowRings[r];
        const phase = (world.worldTime * (isSuper ? 2.8 : 2.1) + f.slotIndex * 0.27 + r / rig.airflowRings.length) % 1;
        ring.mesh.visible = suctionStrength > 0.12;
        ring.mesh.position.y = floorLocalY + phase * beamHeight;
        const radiusScale = 1.48 - phase * 0.72;
        ring.mesh.scale.set(radiusScale, radiusScale, 1);
        ring.material.color.setHex(glowHex);
        ring.material.opacity = Math.sin(phase * Math.PI) * 0.52 * suctionStrength;
      }

      // Pin ground suction target halo & soft contact shadow directly on the barn floor underneath
      rig.floorGlowRing.position.y = floorLocalY + 0.015;
      const haloPulse = 0.94 + Math.sin(world.worldTime * 11 + f.id) * 0.08;
      rig.floorGlowRing.scale.setScalar(haloPulse * (0.55 + suctionStrength * 0.55));
      rig.floorGlowMaterial.color.setHex(glowHex);
      rig.floorGlowMaterial.opacity = (isSuper ? 0.44 : 0.34) * Math.max(0.22, suctionStrength);

      rig.contactShadow.position.set(0, floorLocalY - 0.015, 0);
      const shadowScale = Math.max(0.45, 1.15 - (f.y - 1.65) * 0.08);
      rig.contactShadow.scale.setScalar(shadowScale);
      (rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.42 * shadowScale;
    }

    // 6. Update First-Person Viewmodel (Always sleek Egg Vacuum by default, Turbo Gold on Tier 4-5 / Boost!)
    const h = world.hero;
    const isSuperVacuum = h.tool === 'super_vacuum' || world.speedBoostTimerSec > 0;
    const isActivelySucking = world.vacuumedEggs.some((ve) => ve.targetMode === 'player_basket');

    this.viewmodel.root.visible = world.phase !== 'title';
    this.viewmodel.basketGroup.visible = false;
    this.viewmodel.wheelbarrowGroup.visible = false;
    this.viewmodel.broomGroup.visible = false;
    this.viewmodel.vacuumGroup.visible = true;

    const strideAmp = world.player.isMoving ? 0.022 : 0;
    const bounce = Math.min(1, h.basketBounce);
    const bobX =
      Math.sin(h.actionPhase) * (h.mode === 'idle' ? 0.006 : 0.024) +
      Math.cos(world.player.bobPhase * 0.5) * strideAmp;
    const bobY =
      Math.abs(Math.cos(h.actionPhase)) * (h.mode === 'idle' ? 0.006 : 0.018) +
      Math.abs(Math.sin(world.player.bobPhase)) * strideAmp;
    this.viewmodel.root.position.set(
      0.24 + bobX,
      -0.48 + bobY - h.recoil * 0.03 - bounce * 0.014,
      -0.98 + h.recoil * 0.07 + bounce * 0.03,
    );

    const spinRate = isSuperVacuum ? 26 : isActivelySucking ? 20 : 11;
    this.viewmodel.vacuumSpinner.rotation.z += dt * spinRate;
    const pulse = 1 + Math.sin(world.worldTime * 20) * (isActivelySucking ? 0.11 : 0.04) + bounce * 0.1;
    this.viewmodel.vacuumGlowRing.scale.setScalar(pulse);
    this.viewmodel.vacuumRingMaterial.color.setHex(isSuperVacuum ? 0xfde047 : 0x34d399);
    this.viewmodel.vacuumRingMaterial.emissive.setHex(isSuperVacuum ? 0xf59e0b : 0x10b981);
    this.viewmodel.vacuumRingMaterial.emissiveIntensity =
      (isSuperVacuum ? 1.55 : 1.05) + bounce * 0.85;
    this.viewmodel.vacuumSuctionConeMat.color.setHex(isSuperVacuum ? 0xfde047 : 0x34d399);
    this.viewmodel.vacuumSuctionConeMat.opacity = isActivelySucking
      ? 0.22 + bounce * 0.14
      : world.player.isMoving
        ? 0.11
        : 0.05;

    // Airflow rings rushing BACKWARD from ahead straight into the nozzle mouth
    const ringCycleSpeed = isSuperVacuum ? 2.6 : isActivelySucking ? 2.2 : 1.35;
    for (let r = 0; r < this.viewmodel.vacuumAirflowRings.length; r += 1) {
      const ring = this.viewmodel.vacuumAirflowRings[r];
      const phase = (world.worldTime * ringCycleSpeed + r / 3) % 1;
      const easeIn = phase * phase;
      ring.mesh.position.z = -1.75 + easeIn * 1.04;
      ring.mesh.scale.setScalar(1.45 - easeIn * 0.9);
      ring.material.color.setHex(isSuperVacuum ? 0xfef08a : 0x6ee7b7);
      const peakAlpha = isActivelySucking ? 0.42 : world.player.isMoving ? 0.24 : 0.12;
      ring.material.opacity = Math.sin(phase * Math.PI) * peakAlpha;
    }

    // World-space suction basis anchored on the real 3D nozzle mouth
    this.camera.updateMatrixWorld(true);
    this.viewmodel.nozzleMouthAnchor.getWorldPosition(_mouthWorldPos);
    this.viewmodel.nozzleFarAnchor.getWorldPosition(_farWorldPos);
    _suctionDir.subVectors(_farWorldPos, _mouthWorldPos).normalize();
    _suctionRight.crossVectors(_suctionDir, _worldUp);
    if (_suctionRight.lengthSq() < 1e-6) {
      _suctionRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    }
    _suctionRight.normalize();
    _suctionUp.crossVectors(_suctionRight, _suctionDir).normalize();

    // 7. O(k) Dirty-Slot Swap Sync + Adaptive Visual Egg Count Sync
    if (world.dirtyEggIndices.length > 0) {
      let wroteAny = false;
      for (let d = 0; d < world.dirtyEggIndices.length; d += 1) {
        const idx = world.dirtyEggIndices[d];
        if (idx >= 0 && idx < this.maxVisualGroundEggs && idx < world.groundEggSlots.length) {
          this.writeGroundEggInstance(idx, world.groundEggSlots[idx]);
          wroteAny = true;
        }
      }
      world.dirtyEggIndices.length = 0;
      if (wroteAny) {
        this.groundEggInstanced.instanceMatrix.needsUpdate = true;
        if (this.groundEggInstanced.instanceColor) {
          this.groundEggInstanced.instanceColor.needsUpdate = true;
        }
      }
    }

    const targetEggInstances = this.computeVisualEggCount(world.eggCount);
    if (this.groundEggInstanced.count !== targetEggInstances) {
      this.groundEggInstanced.count = targetEggInstances;
    }

    // 8. Update Falling Eggs InstancedMesh (skip GPU upload when idle at 0)
    const fallingCount = Math.min(MAX_FALLING_INSTANCES, world.fallingEggs.length);
    this.fallingEggInstanced.count = fallingCount;
    if (fallingCount > 0 || this.prevFallingCount > 0) {
      for (let i = 0; i < fallingCount; i += 1) {
        const fe = world.fallingEggs[i];
        _dummy.position.set(fe.x, fe.y, fe.z);
        _dummy.rotation.set(fe.rotX, 0, fe.rotZ);
        _dummy.scale.setScalar(fe.scale);
        _dummy.updateMatrix();
        this.fallingEggInstanced.setMatrixAt(i, _dummy.matrix);
        _color.setHex(fe.colorHex);
        this.fallingEggInstanced.setColorAt(i, _color);
      }
      if (fallingCount > 0) {
        this.fallingEggInstanced.instanceMatrix.needsUpdate = true;
        if (this.fallingEggInstanced.instanceColor) {
          this.fallingEggInstanced.instanceColor.needsUpdate = true;
        }
      }
      this.prevFallingCount = fallingCount;
    }

    // 9. Update Fluid 1-by-1 Basket-Collected & Hero-Farmer-Collected Eggs InstancedMesh
    const vacCount = Math.min(MAX_VACUUMED_INSTANCES, world.vacuumedEggs.length);
    this.vacuumedEggInstanced.count = vacCount;
    if (vacCount > 0 || this.prevVacuumedCount > 0) {
      for (let i = 0; i < vacCount; i += 1) {
        const ve = world.vacuumedEggs[i];
        const t = Math.max(0, Math.min(1, ve.progress));
        if (ve.targetMode === 'player_basket') {
          // True suction: from the floor ahead, accelerating INTO the nozzle throat (distance -> 0)
          _eggStartVec.set(ve.startX, ve.startY, ve.startZ).sub(_mouthWorldPos);
          const safeAlong = Math.max(0.85, _eggStartVec.dot(_suctionDir));
          const safeLat = Math.max(-1.0, Math.min(1.0, _eggStartVec.dot(_suctionRight)));
          const safeUp = Math.max(-1.6, Math.min(0.8, _eggStartVec.dot(_suctionUp)));

          const pull = Math.pow(t, 2.05);
          const remain = 1 - pull;
          const swirlAngle = t * Math.PI * 3.0 + ve.id * 1.1;
          const swirlR = Math.sin(t * Math.PI) * remain * 0.14;
          const liftPop = Math.sin(Math.min(1, t * 2.2) * Math.PI) * 0.12 * remain;

          _eggPosVec
            .copy(_mouthWorldPos)
            .addScaledVector(_suctionDir, safeAlong * remain)
            .addScaledVector(_suctionRight, safeLat * remain + Math.cos(swirlAngle) * swirlR)
            .addScaledVector(_suctionUp, safeUp * remain + Math.sin(swirlAngle) * swirlR + liftPop);

          _dummy.position.copy(_eggPosVec);
          _dummy.lookAt(_mouthWorldPos);
          _dummy.rotateX(Math.PI / 2); // align egg long axis with the suction direction
          const baseScale = this.visualEggScaleBoost * (0.95 - pull * 0.72);
          const stretch = Math.max(0.16, baseScale * (1.0 + pull * 0.65));
          const pinch = Math.max(0.12, baseScale * (1.0 - pull * 0.25));
          _dummy.scale.set(pinch, stretch, pinch);
        } else {
          // Identical elastic suction-stretch & nozzle-aligned vortex pull as the main player's vacuum!
          const targetFarmer =
            ve.targetFarmerId !== null
              ? world.activeFarmers.find((f) => f.id === ve.targetFarmerId)
              : undefined;
          const mouthX = targetFarmer ? targetFarmer.x : ve.x;
          const mouthY = targetFarmer ? Math.max(0.45, targetFarmer.y + 0.14) : ve.y + 0.6;
          const mouthZ = targetFarmer ? targetFarmer.z : ve.z;
          _farmerMouthPos.set(mouthX, mouthY, mouthZ);

          const pull = Math.pow(t, 2.05);
          const remain = 1 - pull;
          const swirlAngle = t * Math.PI * 3.4 + ve.id * 1.1;
          const swirlR = Math.sin(t * Math.PI) * remain * 0.24;
          const liftPop = Math.sin(Math.min(1, t * 2.1) * Math.PI) * 0.14 * remain;

          _eggPosVec.set(
            mouthX + (ve.startX - mouthX) * remain + Math.cos(swirlAngle) * swirlR,
            ve.startY + (mouthY - ve.startY) * Math.pow(t, 1.75) + liftPop,
            mouthZ + (ve.startZ - mouthZ) * remain + Math.sin(swirlAngle) * swirlR,
          );

          _dummy.position.copy(_eggPosVec);
          _dummy.lookAt(_farmerMouthPos);
          _dummy.rotateX(Math.PI / 2); // align egg long axis straight into the ceiling nozzle mouth
          const baseScale = this.visualEggScaleBoost * (0.98 - pull * 0.72);
          const stretch = Math.max(0.18, baseScale * (1.0 + pull * 0.72));
          const pinch = Math.max(0.12, baseScale * (1.0 - pull * 0.26));
          _dummy.scale.set(pinch, stretch, pinch);
        }
        _dummy.updateMatrix();
        this.vacuumedEggInstanced.setMatrixAt(i, _dummy.matrix);
        _color.setHex(ve.colorHex);
        this.vacuumedEggInstanced.setColorAt(i, _color);
      }
      if (vacCount > 0) {
        this.vacuumedEggInstanced.instanceMatrix.needsUpdate = true;
        if (this.vacuumedEggInstanced.instanceColor) {
          this.vacuumedEggInstanced.instanceColor.needsUpdate = true;
        }
      }
      this.prevVacuumedCount = vacCount;
    }

    // 10. Update Pooled 3D Particles InstancedMesh (skip GPU upload when 0 active)
    let activeParticles = 0;
    for (let i = 0; i < world.particles.length; i += 1) {
      const p = world.particles[i];
      if (!p.active) continue;
      const lifeRatio = Math.max(0.05, p.life / Math.max(0.01, p.maxLife));
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(world.worldTime * 4 + i, world.worldTime * 3 + i, 0);
      const scaleMul = p.kind === 'spark' ? 1.85 : p.kind === 'combo' ? 3.8 : 3.1;
      const sx = p.kind === 'combo' ? p.size * 1.45 : p.size;
      const sy = p.kind === 'feather' ? p.size * 0.45 : p.size;
      _dummy.scale.set(
        sx * lifeRatio * scaleMul,
        sy * lifeRatio * scaleMul,
        p.size * lifeRatio * scaleMul,
      );
      _dummy.updateMatrix();
      this.particleInstanced.setMatrixAt(activeParticles, _dummy.matrix);
      _color.setHex(p.colorHex);
      this.particleInstanced.setColorAt(activeParticles, _color);
      activeParticles += 1;
    }
    this.particleInstanced.count = activeParticles;
    if (activeParticles > 0 || this.prevParticleCount > 0) {
      if (activeParticles > 0) {
        this.particleInstanced.instanceMatrix.needsUpdate = true;
        if (this.particleInstanced.instanceColor) {
          this.particleInstanced.instanceColor.needsUpdate = true;
        }
      }
      this.prevParticleCount = activeParticles;
    }

    // 11. Render 3D scene (camera world matrix is already up to date from section 6)
    this.renderer.render(this.scene, this.camera);

    if (!shouldProject) {
      return null;
    }

    // 12. Project 3D Villain Donor Badges (above emerging chickens), Simultaneous Hero Farmer Avatars, & Callouts
    const pillPadX = Math.min(this.width * 0.24, 86);
    const chickenDonors: ProjectedChickenDonorMarker[] = [];
    for (const c of world.coopChickens) {
      if (!c.donor || c.behavior === 'sheltered') continue;
      _vec3.set(c.x, c.y + 1.15 * c.scale, c.z);
      _vec3.project(this.camera);
      const inFront = _vec3.z >= -1 && _vec3.z <= 1;
      const sx = (_vec3.x * 0.5 + 0.5) * this.width;
      const sy = (-_vec3.y * 0.5 + 0.5) * this.height;
      chickenDonors.push({
        chickenId: c.id,
        screenX: Math.max(pillPadX, Math.min(this.width - pillPadX, sx)),
        screenY: Math.max(this.height * 0.58, Math.min(this.height * 0.80, sy)),
        visible: inFront,
        donor: c.donor,
      });
    }

    // Project EVERY simultaneous active 3D Ceiling Vacuum's sender profile photo right above its canister!
    const farmerDonors: ProjectedFarmerDonorMarker[] = [];
    for (const f of world.activeFarmers) {
      if (f.y > 7.2) continue;
      _vec3.set(f.x, f.y + 1.38, f.z);
      _vec3.project(this.camera);
      const inFront = _vec3.z >= -1 && _vec3.z <= 1;
      const sx = (_vec3.x * 0.5 + 0.5) * this.width;
      const sy = (-_vec3.y * 0.5 + 0.5) * this.height;
      farmerDonors.push({
        farmerId: f.id,
        screenX: Math.max(pillPadX, Math.min(this.width - pillPadX, sx)),
        screenY: Math.max(this.height * 0.60, Math.min(this.height * 0.84, sy)),
        visible: inFront,
        tool: f.tool,
        donor: f.donor,
      });
    }
    spreadProjectedMarkers(
      [...chickenDonors, ...farmerDonors],
      this.height * 0.58,
      this.height * 0.84,
    );

    const callouts: ProjectedCalloutMarker[] = [];
    for (const callout of world.floatingCallouts) {
      _vec3.set(callout.worldX, callout.worldY, callout.worldZ);
      _vec3.project(this.camera);
      if (_vec3.z < -1 || _vec3.z > 1) continue;
      const sx = (_vec3.x * 0.5 + 0.5) * this.width;
      const sy = (-_vec3.y * 0.5 + 0.5) * this.height;
      const minY = callout.team === 'villain' ? this.height * 0.61 : this.height * 0.71;
      const maxY = callout.team === 'villain' ? this.height * 0.68 : this.height * 0.79;
      callouts.push({
        id: callout.id,
        team: callout.team,
        screenX: Math.max(105, Math.min(this.width - 105, sx)),
        screenY: Math.max(minY, Math.min(maxY, sy)),
        alpha: Math.max(0, Math.min(1, callout.life / Math.max(0.01, callout.maxLife))),
        text: callout.text,
        subtext: callout.subtext,
        color: callout.color,
      });
    }

    return { chickenDonors, farmerDonors, callouts };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.exitPointerLock();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('dblclick', this.onDoubleClick);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    window.removeEventListener('mousemove', this.onMouseMoveLocked);
    document.removeEventListener('pointerlockchange', this.onPointerLockChangeDom);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    dom.removeEventListener('webglcontextlost', this.onContextLost);

    this.textures.dispose();
    this.lanternGlowTex.dispose();
    this.envRT.dispose();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh || (obj as THREE.Points).isPoints) {
        const renderable = obj as THREE.Mesh | THREE.Points;
        renderable.geometry?.dispose();
        if (Array.isArray(renderable.material)) {
          renderable.material.forEach((m) => m.dispose());
        } else {
          renderable.material?.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}

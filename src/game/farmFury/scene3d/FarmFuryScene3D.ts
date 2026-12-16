import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  collectNearbyEggsWithBasket,
  getNaturalEggColorHex,
  resetPlayerPose,
  stepPlayerMovement,
} from '../engine';
import {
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
const _vec3 = new THREE.Vector3();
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

export class FarmFuryScene3D {
  public readonly isSoftwareGl: boolean;
  private readonly container: HTMLElement;
  private readonly worldRef: { current: FarmFuryWorldState };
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

  private resizeObserver: ResizeObserver | null = null;
  private width = 432;
  private height = 768;
  private disposed = false;

  // Free First-Person Movement & Look Input State
  private smoothYaw = 0;
  private smoothPitch = -0.14;
  private baseFov = 64;
  private smoothFov = 64;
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
    this.onBasketCollected = options.onBasketCollected;
    this.onPlayerFootstep = options.onPlayerFootstep;
    this.onPointerLockChange = options.onPointerLockChange;
    this.onWebglContextLost = options.onWebglContextLost;
    this.isSoftwareGl = detectSoftwareWebGL();

    const rect = this.container.getBoundingClientRect();
    this.width = Math.max(240, Math.round(rect.width || 432));
    this.height = Math.max(320, Math.round(rect.height || 768));

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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
    this.textures = createFarmProceduralTextures(maxAniso);

    // Cozy Night Barn Lighting Rig: cool moonlit ambient + warm flickering lanterns + soft PCF shadows
    const hemiLight = new THREE.HemisphereLight(0x5b7fbf, 0x2a180d, 0.54);
    hemiLight.position.set(0, 11.2, 0);
    this.scene.add(hemiLight);

    // Cool moonlight streaming softly through the ajar North entrance door & ajar windows
    const moonLight = new THREE.DirectionalLight(0x8bb6f2, 0.64);
    moonLight.position.set(1.8, 9.2, -24.0);
    moonLight.castShadow = !this.isSoftwareGl;
    moonLight.shadow.mapSize.set(1024, 1024);
    moonLight.shadow.camera.near = 2;
    moonLight.shadow.camera.far = 52;
    moonLight.shadow.camera.left = -18;
    moonLight.shadow.camera.right = 18;
    moonLight.shadow.camera.top = 22;
    moonLight.shadow.camera.bottom = -22;
    moonLight.shadow.bias = -0.0005;
    moonLight.shadow.normalBias = 0.025;
    moonLight.shadow.radius = 4;
    this.scene.add(moonLight);

    // Soft warm overhead barn key light giving cozy golden warmth and gentle floor shadows
    const warmBarnKey = new THREE.DirectionalLight(0xffc97a, 0.72);
    warmBarnKey.position.set(6.0, 10.2, 5.5);
    warmBarnKey.castShadow = !this.isSoftwareGl;
    warmBarnKey.shadow.mapSize.set(1024, 1024);
    warmBarnKey.shadow.camera.near = 1;
    warmBarnKey.shadow.camera.far = 48;
    warmBarnKey.shadow.camera.left = -18;
    warmBarnKey.shadow.camera.right = 18;
    warmBarnKey.shadow.camera.top = 22;
    warmBarnKey.shadow.camera.bottom = -22;
    warmBarnKey.shadow.bias = -0.0005;
    warmBarnKey.shadow.normalBias = 0.025;
    warmBarnKey.shadow.radius = 4;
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

    // 4 dynamic warm hanging lantern PointLights + cozy golden floor light-pool discs
    const poolGeo = new THREE.PlaneGeometry(11.5, 11.5);
    for (const lz of [-12.0, -4.0, 4.0, 12.0]) {
      const lampLight = new THREE.PointLight(0xffae4a, 25, 27, 1.5);
      lampLight.position.set(0, 6.75, lz);
      this.scene.add(lampLight);
      this.lanternLights.push(lampLight);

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

    // 96 gently drifting warm lantern dust motes filling the cozy night barn air
    const moteCount = 96;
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

    // Low-poly asymmetric oval egg geometry + porous eggshell normal map (1 draw call for up to 20,000 eggs)
    const eggGeo = createNaturalOvalEggGeometry(1);
    const eggMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      normalMap: this.textures.eggShellNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.54,
      metalness: 0.02,
    });

    this.groundEggInstanced = new THREE.InstancedMesh(eggGeo, eggMat, MAX_GROUND_EGG_INSTANCES);
    this.groundEggInstanced.frustumCulled = false;
    this.groundEggInstanced.castShadow = false;
    this.groundEggInstanced.receiveShadow = true;

    for (let i = 0; i < world.groundEggSlots.length; i += 1) {
      this.writeGroundEggInstance(i, world.groundEggSlots[i]);
    }
    this.groundEggInstanced.instanceMatrix.needsUpdate = true;
    if (this.groundEggInstanced.instanceColor) {
      this.groundEggInstanced.instanceColor.needsUpdate = true;
    }
    this.groundEggInstanced.count = Math.max(0, Math.min(MAX_EGGS, Math.round(world.eggCount)));
    this.scene.add(this.groundEggInstanced);

    this.fallingEggInstanced = new THREE.InstancedMesh(eggGeo, eggMat, MAX_FALLING_INSTANCES);
    this.fallingEggInstanced.frustumCulled = false;
    this.scene.add(this.fallingEggInstanced);

    this.vacuumedEggInstanced = new THREE.InstancedMesh(eggGeo, eggMat, MAX_VACUUMED_INSTANCES);
    this.vacuumedEggInstanced.frustumCulled = false;
    this.scene.add(this.vacuumedEggInstanced);

    // Pooled 3D Particles (single InstancedMesh, zero GC)
    const particleGeo = new THREE.OctahedronGeometry(0.11, 0);
    const particleMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.4,
      metalness: 0.1,
    });
    this.particleInstanced = new THREE.InstancedMesh(particleGeo, particleMat, MAX_POOL_PARTICLES);
    this.particleInstanced.frustumCulled = false;
    this.scene.add(this.particleInstanced);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindInputListeners();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  private writeGroundEggInstance(
    index: number,
    slot: FarmFuryWorldState['groundEggSlots'][number],
  ): void {
    _dummy.position.set(slot.x, slot.y, slot.z);
    _dummy.rotation.set(slot.tiltX, slot.rotY, slot.tiltZ);
    _dummy.scale.setScalar(slot.scale);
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

  public requestPointerLock(): void {
    if (this.disposed || this.worldRef.current.phase !== 'playing') return;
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
    if (!this.pointerLocked || this.worldRef.current.phase !== 'playing') return;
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

    if (this.worldRef.current.phase !== 'playing') return;
    const p = this.worldRef.current.player;
    p.yaw -= dx * 0.0052;
    p.pitch = THREE.MathUtils.clamp(p.pitch - dy * 0.0042, MIN_PITCH, MAX_PITCH);
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    if (this.activeLookPointerId !== e.pointerId) return;
    this.activeLookPointerId = null;
  };

  private readonly onDoubleClick = () => {
    if (this.worldRef.current.phase === 'playing' && !this.pointerLocked) {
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
      if (this.worldRef.current.phase === 'playing' && key.startsWith('arrow')) {
        e.preventDefault();
      }
      this.heldKeys.add(key);
    } else if (key === 'r' && this.worldRef.current.phase === 'playing') {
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

  public renderFrame(dt: number): SceneProjectionFrame {
    const world = this.worldRef.current;

    if (world.phase !== 'playing' && this.pointerLocked) {
      this.exitPointerLock();
    }

    // 1. Gather free first-person movement inputs (WASD / Arrows + Virtual Joystick)
    let forward = 0;
    let right = 0;
    if (this.heldKeys.has('w') || this.heldKeys.has('arrowup')) forward += 1;
    if (this.heldKeys.has('s') || this.heldKeys.has('arrowdown')) forward -= 1;
    if (this.heldKeys.has('d') || this.heldKeys.has('arrowright')) right += 1;
    if (this.heldKeys.has('a') || this.heldKeys.has('arrowleft')) right -= 1;

    if (world.phase === 'playing') {
      if (this.heldKeys.has('q')) world.player.yaw += 1.65 * dt;
      if (this.heldKeys.has('e')) world.player.yaw -= 1.65 * dt;
    }

    _moveInput.forward = Math.max(-1, Math.min(1, forward - this.joystickY));
    _moveInput.right = Math.max(-1, Math.min(1, right + this.joystickX));
    stepPlayerMovement(world, _moveInput, dt);

    // Emit stride-synced wooden barn floor footstep sound when player walks
    if (world.phase === 'playing' && world.player.isMoving) {
      const stepCycle = Math.floor(world.player.bobPhase / Math.PI);
      if (stepCycle !== this.lastFootstepCycle) {
        this.lastFootstepCycle = stepCycle;
        this.onPlayerFootstep?.();
      }
    }

    // 2. Fluid 1-by-1 Egg-to-Basket Auto-Collection when player moves near floor eggs
    if (world.phase === 'playing' && world.player.isMoving) {
      const basketRes = collectNearbyEggsWithBasket(world, dt);
      if (basketRes.collectedCount > 0) {
        this.onBasketCollected?.(basketRes.collectedCount, basketRes.winnerTriggered);
      }
    } else {
      world.basketPickupTimer = Math.max(0, world.basketPickupTimer - dt);
    }

    // Dynamic cozy night barn lantern sway & soft warm candlelight breathing
    for (let i = 0; i < this.barnLanterns.length; i += 1) {
      const lantern = this.barnLanterns[i];
      const phase = world.worldTime * 1.45 + lantern.basePhase;
      lantern.pivot.rotation.z = Math.sin(phase) * 0.036;
      lantern.pivot.rotation.x = Math.cos(phase * 0.72) * 0.018;
      const flicker =
        Math.sin(world.worldTime * 5.2 + lantern.basePhase) * 0.14 +
        Math.sin(world.worldTime * 11.7 + lantern.basePhase * 2.1) * 0.07;
      lantern.bulbMaterial.emissiveIntensity = 1.9 + flicker;
      const light = this.lanternLights[i];
      if (light) {
        light.intensity = 25 + flicker * 14;
      }
      const poolMat = this.lanternFloorPools[i];
      if (poolMat) {
        poolMat.opacity = 0.19 + flicker * 0.08;
      }
    }

    // Drift warm golden lantern dust motes lazily in the night barn air (zero allocations)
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
            (1 - Math.exp(-12 * dt));
      this.smoothPitch = this.pointerLocked
        ? targetPitch
        : THREE.MathUtils.damp(this.smoothPitch, targetPitch, 12, dt);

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
        rig.leftWingPivot.rotation.z = -0.05;
        rig.rightWingPivot.rotation.z = 0.05;
        rig.headGroup.rotation.y = Math.sin(c.idlePhase * 1.1) * 0.35;
        rig.headGroup.rotation.x = Math.sin(c.idlePhase * 2.3) * 0.14;
        rig.bodyGroup.position.y = Math.sin(c.idlePhase) * 0.02;
        rig.contactShadow.visible = false;
      } else {
        const flap = Math.sin(c.wingPhase) * 1.05;
        rig.leftWingPivot.rotation.z = -0.15 + flap;
        rig.rightWingPivot.rotation.z = 0.15 - flap;
        rig.headGroup.rotation.y = 0;
        rig.headGroup.rotation.x = -0.14;
        rig.bodyGroup.position.y = Math.sin(c.wingPhase) * 0.04;
        rig.contactShadow.visible = true;
        rig.contactShadow.position.set(c.x, 0.03, c.z);
        const heightFactor = Math.max(0.32, 1 - (c.y - 0.8) * 0.1);
        rig.contactShadow.scale.setScalar(heightFactor * c.scale);
        (rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = 0.45 * heightFactor;
      }

      if (c.flashTimer > 0) {
        rig.bodyMaterial.emissive.setHex(0xffd7a8);
        rig.bodyMaterial.emissiveIntensity = 0.55;
      } else if (!isSheltered && world.villainCombo.multiplier >= 1.5) {
        rig.bodyMaterial.emissive.setHex(0xf43f5e);
        rig.bodyMaterial.emissiveIntensity = 0.24;
      } else {
        rig.bodyMaterial.emissive.setHex(0x000000);
        rig.bodyMaterial.emissiveIntensity = 0;
      }
    }

    // 5. Update Multiple Simultaneous 3D Hero Farmers roaming the expanded barn floor
    for (let i = 0; i < this.farmerPool.length; i += 1) {
      const rig = this.farmerPool[i];
      const f = world.activeFarmers[i];
      if (!f) {
        rig.root.visible = false;
        continue;
      }

      rig.root.visible = true;
      rig.root.position.set(f.x, f.y, f.z);
      rig.root.rotation.y = f.yaw;
      rig.shirtMaterial.color.setHex(f.shirtHex);
      rig.hatMaterial.color.setHex(f.hatHex);

      // Articulated stride animation
      const stride = Math.sin(f.stridePhase) * 0.55;
      rig.leftLegPivot.rotation.x = stride;
      rig.rightLegPivot.rotation.x = -stride;
      rig.leftArmPivot.rotation.x = -stride * 0.35;
      rig.rightArmPivot.rotation.x = stride * 0.35;

      // Show tier-specific tool
      rig.wheelbarrowTool.visible = f.tool === 'wheelbarrow';
      rig.broomTool.visible = f.tool === 'broom';
      rig.vacuumTool.visible = f.tool === 'vacuum' || f.tool === 'super_vacuum';

      if (f.tool === 'broom') {
        rig.broomTool.rotation.y = Math.sin(f.actionPhase * 1.4) * 0.45;
      }
      if (f.tool === 'vacuum' || f.tool === 'super_vacuum') {
        rig.vacuumRingMaterial.color.setHex(f.tool === 'super_vacuum' ? 0xfde047 : 0x34d399);
        rig.vacuumRingMaterial.emissive.setHex(f.tool === 'super_vacuum' ? 0xf59e0b : 0x10b981);
      }
    }

    // 6. Update First-Person Viewmodel (Woven Auto-Collecting Basket / Wheelbarrow / Broom / Vacuum)
    const h = world.hero;
    const isBasket = h.tool === 'basket';
    const isWheelbarrow = h.tool === 'wheelbarrow';
    const isBroom = h.tool === 'broom';
    const isVacuum = h.tool === 'vacuum' || h.tool === 'super_vacuum';

    this.viewmodel.root.visible = world.phase !== 'title';
    this.viewmodel.basketGroup.visible = isBasket;
    this.viewmodel.wheelbarrowGroup.visible = isWheelbarrow;
    this.viewmodel.broomGroup.visible = isBroom;
    this.viewmodel.vacuumGroup.visible = isVacuum;

    // Show collected eggs filling up visually inside the player's woven basket
    for (let e = 0; e < this.viewmodel.basketEggs.length; e += 1) {
      this.viewmodel.basketEggs[e].visible = e < h.basketEggsVisual;
    }

    const strideAmp = world.player.isMoving ? 0.022 : 0;
    const bobX =
      Math.sin(h.actionPhase) * (h.mode === 'idle' ? 0.008 : 0.036) +
      Math.cos(world.player.bobPhase * 0.5) * strideAmp;
    const bobY =
      Math.abs(Math.cos(h.actionPhase)) * (h.mode === 'idle' ? 0.008 : 0.026) +
      Math.abs(Math.sin(world.player.bobPhase)) * strideAmp +
      h.basketBounce * 0.04;
    const baseOffsetX = isBasket ? 0.14 : 0;
    const baseOffsetY = isBasket ? -0.35 : -0.44;
    const baseOffsetZ = isBasket ? -0.84 : -0.92;
    this.viewmodel.root.position.set(
      baseOffsetX + bobX,
      baseOffsetY + bobY - h.recoil * 0.05,
      baseOffsetZ + h.recoil * 0.12,
    );

    if (isBroom) {
      this.viewmodel.broomGroup.rotation.y = Math.sin(h.actionPhase * 1.4) * 0.34;
    }
    if (isVacuum) {
      this.viewmodel.vacuumSpinner.rotation.z += dt * (h.tool === 'super_vacuum' ? 24 : 16);
      const pulse = 1 + Math.sin(world.worldTime * 20) * 0.09;
      this.viewmodel.vacuumGlowRing.scale.setScalar(pulse);
      this.viewmodel.vacuumRingMaterial.color.setHex(
        h.tool === 'super_vacuum' ? 0xfde047 : 0x34d399,
      );
      this.viewmodel.vacuumRingMaterial.emissive.setHex(
        h.tool === 'super_vacuum' ? 0xf59e0b : 0x10b981,
      );
    }

    // 7. O(k) Dirty-Slot Swap Sync + O(1) Count Sync for 10,000..20,000 Instanced Floor Eggs!
    if (world.dirtyEggIndices.length > 0) {
      for (let d = 0; d < world.dirtyEggIndices.length; d += 1) {
        const idx = world.dirtyEggIndices[d];
        if (idx >= 0 && idx < world.groundEggSlots.length) {
          this.writeGroundEggInstance(idx, world.groundEggSlots[idx]);
        }
      }
      world.dirtyEggIndices.length = 0;
      this.groundEggInstanced.instanceMatrix.needsUpdate = true;
      if (this.groundEggInstanced.instanceColor) {
        this.groundEggInstanced.instanceColor.needsUpdate = true;
      }
    }

    const targetEggInstances = Math.max(
      0,
      Math.min(world.groundEggSlots.length, Math.round(world.eggCount)),
    );
    if (this.groundEggInstanced.count !== targetEggInstances) {
      this.groundEggInstanced.count = targetEggInstances;
    }

    // 8. Update Falling Eggs InstancedMesh (100% natural eggshell shades)
    const fallingCount = Math.min(MAX_FALLING_INSTANCES, world.fallingEggs.length);
    this.fallingEggInstanced.count = fallingCount;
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
    this.fallingEggInstanced.instanceMatrix.needsUpdate = true;
    if (this.fallingEggInstanced.instanceColor) {
      this.fallingEggInstanced.instanceColor.needsUpdate = true;
    }

    // 9. Update Fluid 1-by-1 Basket-Collected & Hero-Farmer-Collected Eggs InstancedMesh
    const vacCount = Math.min(MAX_VACUUMED_INSTANCES, world.vacuumedEggs.length);
    this.vacuumedEggInstanced.count = vacCount;
    for (let i = 0; i < vacCount; i += 1) {
      const ve = world.vacuumedEggs[i];
      const scaleCurve =
        ve.targetMode === 'player_basket' ? 0.82 - ve.progress * 0.28 : 1.0 - ve.progress * 0.42;
      _dummy.position.set(ve.x, ve.y, ve.z);
      _dummy.rotation.set(ve.progress * 2.8, ve.progress * 2.1, 0);
      _dummy.scale.setScalar(scaleCurve);
      _dummy.updateMatrix();
      this.vacuumedEggInstanced.setMatrixAt(i, _dummy.matrix);
      _color.setHex(ve.colorHex);
      this.vacuumedEggInstanced.setColorAt(i, _color);
    }
    this.vacuumedEggInstanced.instanceMatrix.needsUpdate = true;
    if (this.vacuumedEggInstanced.instanceColor) {
      this.vacuumedEggInstanced.instanceColor.needsUpdate = true;
    }

    // 10. Update Pooled 3D Particles InstancedMesh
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
    this.particleInstanced.instanceMatrix.needsUpdate = true;
    if (this.particleInstanced.instanceColor) {
      this.particleInstanced.instanceColor.needsUpdate = true;
    }

    // 11. Render 3D scene
    this.camera.updateMatrixWorld();
    this.renderer.render(this.scene, this.camera);

    // 12. Project 3D Villain Donor Badges (above emerging chickens), Simultaneous Hero Farmer Avatars, & Callouts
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
        screenX: Math.max(88, Math.min(this.width - 88, sx)),
        screenY: Math.max(this.height * 0.50, Math.min(this.height * 0.78, sy)),
        visible: inFront,
        donor: c.donor,
      });
    }

    // Project EVERY simultaneous active 3D Hero Farmer's sender profile photo right above their hat!
    const farmerDonors: ProjectedFarmerDonorMarker[] = [];
    for (const f of world.activeFarmers) {
      _vec3.set(f.x, f.y + 2.28, f.z);
      _vec3.project(this.camera);
      const inFront = _vec3.z >= -1 && _vec3.z <= 1;
      const sx = (_vec3.x * 0.5 + 0.5) * this.width;
      const sy = (-_vec3.y * 0.5 + 0.5) * this.height;
      farmerDonors.push({
        farmerId: f.id,
        screenX: Math.max(76, Math.min(this.width - 76, sx)),
        screenY: Math.max(this.height * 0.52, Math.min(this.height * 0.84, sy)),
        visible: inFront,
        tool: f.tool,
        donor: f.donor,
      });
    }

    const callouts: ProjectedCalloutMarker[] = [];
    for (const callout of world.floatingCallouts) {
      _vec3.set(callout.worldX, callout.worldY, callout.worldZ);
      _vec3.project(this.camera);
      if (_vec3.z < -1 || _vec3.z > 1) continue;
      const sx = (_vec3.x * 0.5 + 0.5) * this.width;
      const sy = (-_vec3.y * 0.5 + 0.5) * this.height;
      const minY = callout.team === 'villain' ? this.height * 0.46 : this.height * 0.58;
      const maxY = callout.team === 'villain' ? this.height * 0.56 : this.height * 0.68;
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

import { memo, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getDistinctStepColorHsl, getStepTangentYaw } from '../game/spiralTowerEngine';
import {
  createSpiralTowerTexturePack,
  type SpiralTowerTexturePack,
} from '../game/spiralTowerTextures';
import { towerAudio } from '../game/spiralTowerAudio';
import { useSpiralTowerStore } from '../game/useSpiralTowerStore';

const PARTICLE_POOL_SIZE = 40;

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  colorHex: number;
}

let cachedSoftwareWebGl: boolean | null = null;
function detectSoftwareWebGL(): boolean {
  if (cachedSoftwareWebGl !== null) return cachedSoftwareWebGl;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      cachedSoftwareWebGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareWebGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareWebGl;
  } catch {
    cachedSoftwareWebGl = true;
    return true;
  }
}

const CONCRETE_STEP_HEX = 0x7b8ca4;
const STEP_WINDOW_SIZE = 64; // Sliding window of 64 visible platforms instead of shading all 1,000 every frame
const STEP_NUMBER_POOL_SIZE = 64; // Cover every visible platform in the sliding window including Step 1,000
const STEP_NUMBER_TEXTURE_CACHE_LIMIT = 80;

function createPlatformSurfaceNumberTexture(
  stepNumber: number,
  isSummit: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 512);

    const text = stepNumber >= 1000 ? '1000' : String(stepNumber);
    const fontSize = text.length >= 4 ? 172 : text.length === 3 ? 208 : 248;

    // Crisp high-definition plaque ring on the platform surface for clear readability over both stone & vivid paint
    ctx.fillStyle = isSummit ? 'rgba(120, 53, 15, 0.48)' : 'rgba(15, 23, 42, 0.34)';
    ctx.beginPath();
    ctx.roundRect(44, 108, 424, 296, 56);
    ctx.fill();

    ctx.lineWidth = 8;
    ctx.strokeStyle = isSummit ? 'rgba(253, 224, 71, 0.85)' : 'rgba(255, 255, 255, 0.48)';
    ctx.stroke();

    ctx.font = `900 ${fontSize}px ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Crisp anti-aliased dark outline + bright white/gold fill
    ctx.lineJoin = 'round';
    ctx.lineWidth = 24;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeText(text, 256, 262);

    ctx.fillStyle = isSummit ? '#fef08a' : '#ffffff';
    ctx.fillText(text, 256, 262);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Builds an articulated humanized 3D Climber Hero (`THREE.Group`) with high-subdivision
 * rounded geometry, upper/lower torso twist, shoulder pauldrons, elbow/forearm joints,
 * hip/knee/shin joints, twin jetpack thrusters, and reflective cyber visor.
 */
function buildHeroCharacterGroup(
  isSoftwareGl: boolean,
  heroTex: SpiralTowerTexturePack['hero'],
) {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Spin pivot centered at the character's waist/center of mass (y = 0.68) so 360° somersaults ("mortais")
  // rotate cleanly in mid-air around the core rather than swinging around the feet
  const spinPivot = new THREE.Group();
  spinPivot.position.set(0, 0.68, 0);
  bodyPivot.add(spinPivot);

  const rigGroup = new THREE.Group();
  rigGroup.position.set(0, -0.68, 0);
  spinPivot.add(rigGroup);

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: heroTex.armorMap,
    normalMap: heroTex.armorNormalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.24,
    metalness: 0.22,
    clearcoat: 0.94,
    clearcoatRoughness: 0.1,
  });
  const darkSuitMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: heroTex.weaveMap,
    normalMap: heroTex.weaveNormalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.44,
    metalness: 0.18,
  });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.3,
    roughness: 0.24,
    metalness: 0.52,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: heroTex.visorMap,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.85,
    roughness: 0.06,
    metalness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  });

  // Pelvis / Waist Base
  const pelvisGeo = new THREE.CapsuleGeometry(0.16, 0.14, 8, 16);
  pelvisGeo.rotateZ(Math.PI / 2);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, darkSuitMat);
  pelvisMesh.position.set(0, 0.43, 0);
  rigGroup.add(pelvisMesh);

  const beltGeo = new THREE.CylinderGeometry(0.24, 0.23, 0.075, 24);
  const beltMesh = new THREE.Mesh(beltGeo, goldTrimMat);
  beltMesh.position.set(0, 0.47, 0);
  rigGroup.add(beltMesh);

  // Articulated Upper Torso Pivot (allows natural chest counter-rotation and breathing lean)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.48, 0);
  rigGroup.add(torsoGroup);

  const chestGeo = new THREE.CapsuleGeometry(0.23, 0.28, 10, 20);
  const chestMesh = new THREE.Mesh(chestGeo, armorMat);
  chestMesh.position.set(0, 0.24, 0);
  chestMesh.scale.set(1.12, 1.0, 0.82);
  chestMesh.castShadow = !isSoftwareGl;
  torsoGroup.add(chestMesh);

  // Chest Core Emblem
  const emblemGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.05, 20);
  emblemGeo.rotateX(Math.PI / 2);
  const emblemMesh = new THREE.Mesh(emblemGeo, goldTrimMat);
  emblemMesh.position.set(0, 0.27, 0.185);
  torsoGroup.add(emblemMesh);

  // Collar Ring + Neck
  const collarGeo = new THREE.TorusGeometry(0.145, 0.032, 10, 24);
  collarGeo.rotateX(Math.PI / 2);
  const collarMesh = new THREE.Mesh(collarGeo, goldTrimMat);
  collarMesh.position.set(0, 0.48, 0);
  torsoGroup.add(collarMesh);

  // Head Helmet + Panoramic Curved Visor + Crest
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.65, 0);
  const helmetGeo = new THREE.SphereGeometry(0.23, 28, 22);
  const helmetMesh = new THREE.Mesh(helmetGeo, armorMat);
  helmetMesh.castShadow = !isSoftwareGl;
  headGroup.add(helmetMesh);

  const visorGeo = new THREE.CapsuleGeometry(0.082, 0.16, 8, 16);
  visorGeo.rotateZ(Math.PI / 2);
  const visorMesh = new THREE.Mesh(visorGeo, visorMat);
  visorMesh.position.set(0, 0.015, 0.145);
  visorMesh.scale.set(1.0, 1.08, 0.68);
  headGroup.add(visorMesh);

  const crestGeo = new THREE.CapsuleGeometry(0.028, 0.18, 6, 12);
  crestGeo.rotateX(Math.PI / 2);
  const crestMesh = new THREE.Mesh(crestGeo, goldTrimMat);
  crestMesh.position.set(0, 0.21, -0.02);
  headGroup.add(crestMesh);
  torsoGroup.add(headGroup);

  // Sculpted Jetpack Housing + Twin Gold Thruster Nozzles
  const packGeo = new THREE.CapsuleGeometry(0.13, 0.2, 8, 16);
  const packMesh = new THREE.Mesh(packGeo, darkSuitMat);
  packMesh.position.set(0, 0.24, -0.2);
  packMesh.scale.set(1.3, 1.0, 0.65);
  torsoGroup.add(packMesh);

  const nozzleGeo = new THREE.CylinderGeometry(0.05, 0.072, 0.12, 16);
  const leftNozzle = new THREE.Mesh(nozzleGeo, goldTrimMat);
  leftNozzle.position.set(-0.095, 0.05, -0.21);
  const rightNozzle = new THREE.Mesh(nozzleGeo, goldTrimMat);
  rightNozzle.position.set(0.095, 0.05, -0.21);
  torsoGroup.add(leftNozzle, rightNozzle);

  // Jetpack Flame Cone
  const flameGeo = new THREE.ConeGeometry(0.16, 0.56, 16);
  flameGeo.rotateX(Math.PI);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24,
  });
  const flameMesh = new THREE.Mesh(flameGeo, flameMat);
  flameMesh.position.set(0, -0.14, -0.22);
  flameMesh.visible = false;
  torsoGroup.add(flameMesh);

  // Articulated Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Gloved Hand)
  const upperArmGeo = new THREE.CapsuleGeometry(0.068, 0.15, 8, 16);
  const forearmGeo = new THREE.CapsuleGeometry(0.062, 0.15, 8, 16);
  const handGeo = new THREE.SphereGeometry(0.072, 16, 14);
  const pauldronGeo = new THREE.SphereGeometry(0.115, 20, 16);

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.34, 0.39, 0);
  const leftPauldron = new THREE.Mesh(pauldronGeo, armorMat);
  leftPauldron.scale.set(1.15, 0.85, 1.05);
  const leftUpperArmMesh = new THREE.Mesh(upperArmGeo, darkSuitMat);
  leftUpperArmMesh.position.y = -0.11;
  const leftForearmPivot = new THREE.Group();
  leftForearmPivot.position.set(0, -0.21, 0);
  const leftForearmMesh = new THREE.Mesh(forearmGeo, armorMat);
  leftForearmMesh.position.y = -0.1;
  const leftHandMesh = new THREE.Mesh(handGeo, goldTrimMat);
  leftHandMesh.position.y = -0.21;
  leftForearmPivot.add(leftForearmMesh, leftHandMesh);
  leftArmPivot.add(leftPauldron, leftUpperArmMesh, leftForearmPivot);
  torsoGroup.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.34, 0.39, 0);
  const rightPauldron = new THREE.Mesh(pauldronGeo, armorMat);
  rightPauldron.scale.set(1.15, 0.85, 1.05);
  const rightUpperArmMesh = new THREE.Mesh(upperArmGeo, darkSuitMat);
  rightUpperArmMesh.position.y = -0.11;
  const rightForearmPivot = new THREE.Group();
  rightForearmPivot.position.set(0, -0.21, 0);
  const rightForearmMesh = new THREE.Mesh(forearmGeo, armorMat);
  rightForearmMesh.position.y = -0.1;
  const rightHandMesh = new THREE.Mesh(handGeo, goldTrimMat);
  rightHandMesh.position.y = -0.21;
  rightForearmPivot.add(rightForearmMesh, rightHandMesh);
  rightArmPivot.add(rightPauldron, rightUpperArmMesh, rightForearmPivot);
  torsoGroup.add(rightArmPivot);

  // Articulated Legs (Hip -> Thigh -> Knee -> Shin -> Rounded Boot)
  const thighGeo = new THREE.CapsuleGeometry(0.082, 0.14, 8, 16);
  const shinGeo = new THREE.CapsuleGeometry(0.072, 0.14, 8, 16);
  const kneeGeo = new THREE.SphereGeometry(0.078, 16, 12);
  const bootGeo = new THREE.CapsuleGeometry(0.078, 0.12, 8, 16);
  bootGeo.rotateX(Math.PI / 2);

  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.14, 0.42, 0);
  const leftThighMesh = new THREE.Mesh(thighGeo, darkSuitMat);
  leftThighMesh.position.y = -0.1;
  const leftShinPivot = new THREE.Group();
  leftShinPivot.position.set(0, -0.2, 0);
  const leftKneeMesh = new THREE.Mesh(kneeGeo, armorMat);
  leftKneeMesh.position.set(0, 0, 0.04);
  const leftShinMesh = new THREE.Mesh(shinGeo, armorMat);
  leftShinMesh.position.y = -0.1;
  const leftBootMesh = new THREE.Mesh(bootGeo, goldTrimMat);
  leftBootMesh.position.set(0, -0.19, 0.035);
  leftBootMesh.scale.set(1.08, 0.85, 1.0);
  leftShinPivot.add(leftKneeMesh, leftShinMesh, leftBootMesh);
  leftLegPivot.add(leftThighMesh, leftShinPivot);
  rigGroup.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.14, 0.42, 0);
  const rightThighMesh = new THREE.Mesh(thighGeo, darkSuitMat);
  rightThighMesh.position.y = -0.1;
  const rightShinPivot = new THREE.Group();
  rightShinPivot.position.set(0, -0.2, 0);
  const rightKneeMesh = new THREE.Mesh(kneeGeo, armorMat);
  rightKneeMesh.position.set(0, 0, 0.04);
  const rightShinMesh = new THREE.Mesh(shinGeo, armorMat);
  rightShinMesh.position.y = -0.1;
  const rightBootMesh = new THREE.Mesh(bootGeo, goldTrimMat);
  rightBootMesh.position.set(0, -0.19, 0.035);
  rightBootMesh.scale.set(1.08, 0.85, 1.0);
  rightShinPivot.add(rightKneeMesh, rightShinMesh, rightBootMesh);
  rightLegPivot.add(rightThighMesh, rightShinPivot);
  rigGroup.add(rightLegPivot);

  // Shield Aura (visible when 3s Follower Shield is active)
  const shieldGeo = new THREE.SphereGeometry(0.95, 28, 22);
  const shieldMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.85,
    transparent: true,
    opacity: 0.32,
    roughness: 0.08,
    depthWrite: false,
  });
  const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
  shieldMesh.position.y = 0.68;
  shieldMesh.visible = false;
  root.add(shieldMesh);

  // Dynamic 3D Gift Interaction Energy Ring (pulses Emerald for Hero gifts, Rose for Villain gifts, Cyan for Shield blocks)
  const giftRingGeo = new THREE.TorusGeometry(0.76, 0.055, 12, 42);
  giftRingGeo.rotateX(Math.PI / 2);
  const giftRingMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  const giftRingMesh = new THREE.Mesh(giftRingGeo, giftRingMat);
  giftRingMesh.position.y = 0.25;
  giftRingMesh.visible = false;
  root.add(giftRingMesh);

  return {
    root,
    bodyPivot,
    spinPivot,
    torsoGroup,
    headGroup,
    leftArmPivot,
    rightArmPivot,
    leftForearmPivot,
    rightForearmPivot,
    leftLegPivot,
    rightLegPivot,
    leftShinPivot,
    rightShinPivot,
    shieldMesh,
    giftRingMesh,
    giftRingMat,
    flameMesh,
  };
}

export const SpiralTowerCanvas3D = memo(function SpiralTowerCanvas3D() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(280, container.clientWidth || 960);
    const height = Math.max(280, container.clientHeight || 600);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: isSoftwareGl,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 2, 2.25));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const skyBgColor = new THREE.Color(0x2899f0);
    const fogColor = new THREE.Color(0x5eb8fa);
    const lowSkyBg = new THREE.Color(0x2899f0);
    const midSkyBg = new THREE.Color(0x1d6de0);
    const highSkyBg = new THREE.Color(0x17379e);
    const lowFog = new THREE.Color(0x66bef9);
    const midFog = new THREE.Color(0x4592ef);
    const highFog = new THREE.Color(0x274fd1);
    const lowSkyTint = new THREE.Color(0xffffff);
    const midSkyTint = new THREE.Color(0xdbeafe);
    const highSkyTint = new THREE.Color(0x93c5fd);

    scene.background = skyBgColor;
    // Crisp low fog density so platform colors and distant clouds stay vivid and contrast-rich
    const sceneFog = new THREE.FogExp2(fogColor.getHex(), 0.00115);
    scene.fog = sceneFog;

    let envTarget: THREE.WebGLRenderTarget | null = null;
    if (!isSoftwareGl) {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envTarget.texture;
      pmremGenerator.dispose();
    }

    const initialFov = width < height ? 64 : 53;
    const camera = new THREE.PerspectiveCamera(initialFov, width / height, 0.2, 650);
    camera.position.set(22, 6, 22);

    // Balanced sunlit sky-to-ground lighting rig (warm key + cool sky/emerald fill without overexposing hues)
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.34);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x166534, 0.8);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff6e0, 1.5);
    keyLight.position.set(24, 42, 18);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 95;
      const d = 12;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);
    scene.add(keyLight.target);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.58);
    rimLight.position.set(-22, 18, -20);
    scene.add(rimLight);
    scene.add(rimLight.target);

    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const texPack = createSpiralTowerTexturePack(maxAniso);

    // --- 1. Atmospheric Sky Dome (Sun Disc, Golden Halo & High Cirrus Streaks) ---
    const skyDomeGeo = new THREE.SphereGeometry(460, 28, 18);
    const skyDomeMat = new THREE.MeshBasicMaterial({
      map: texPack.skyDome,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    const skyDomeMesh = new THREE.Mesh(skyDomeGeo, skyDomeMat);
    scene.add(skyDomeMesh);

    const storeState = useSpiralTowerStore.getState();
    const steps = storeState.steps;
    const spiralRadius = storeState.sim.config.spiralRadius;
    const dummy = new THREE.Object3D();

    // --- 2. Richly Textured Ground World ("saindo do chão") directly beneath Step #1 ---
    const groundGroup = new THREE.Group();
    const groundY = -steps[0].thickness - 0.16;

    // Seamless fBm Meadow Turf with real Sobel normalMap + roughnessMap
    const meadowGeo = new THREE.CircleGeometry(320, 64);
    meadowGeo.rotateX(-Math.PI / 2);
    const meadowMat = new THREE.MeshStandardMaterial({
      map: texPack.grass.map,
      normalMap: texPack.grass.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: texPack.grass.roughnessMap,
      roughness: 0.92,
      metalness: 0.02,
    });
    const meadowMesh = new THREE.Mesh(meadowGeo, meadowMat);
    meadowMesh.position.y = groundY;
    meadowMesh.receiveShadow = !isSoftwareGl;
    groundGroup.add(meadowMesh);

    // Ornate Radial Sunburst Stone Plaza directly underneath Step #1 + Carved Stone Curb Ring
    const plazaGeo = new THREE.CylinderGeometry(8.4, 9.4, 0.16, 40);
    const plazaMat = new THREE.MeshStandardMaterial({
      map: texPack.plaza.map,
      normalMap: texPack.plaza.normalMap,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: texPack.plaza.roughnessMap,
      roughness: 0.85,
      metalness: 0.06,
    });
    const plazaMesh = new THREE.Mesh(plazaGeo, plazaMat);
    plazaMesh.position.set(steps[0].x, groundY + 0.06, steps[0].z);
    plazaMesh.receiveShadow = !isSoftwareGl;
    groundGroup.add(plazaMesh);

    const curbGeo = new THREE.TorusGeometry(8.7, 0.24, 10, 48);
    curbGeo.rotateX(Math.PI / 2);
    const rockMat = new THREE.MeshStandardMaterial({
      map: texPack.rock.map,
      normalMap: texPack.rock.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: 0.9,
      metalness: 0.04,
    });
    const plazaCurbMesh = new THREE.Mesh(curbGeo, rockMat);
    plazaCurbMesh.position.set(steps[0].x, groundY + 0.14, steps[0].z);
    groundGroup.add(plazaCurbMesh);

    // Textured Rolling Horizon Hills (using real meadow turf PBR normalMap + roughnessMap)
    const hillGeo = new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const hillMat = new THREE.MeshStandardMaterial({
      map: texPack.hillGrass.map,
      normalMap: texPack.hillGrass.normalMap,
      normalScale: new THREE.Vector2(1.0, 1.0),
      roughnessMap: texPack.hillGrass.roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
    });
    const hillCount = 26;
    const hillsInstanced = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
    const hillColor = new THREE.Color();
    for (let i = 0; i < hillCount; i++) {
      const a = (i / hillCount) * Math.PI * 2 + (i % 3) * 0.11;
      const dist = 96 + (i % 5) * 22;
      const rx = 24 + (i % 4) * 10;
      const ry = 3.0 + (i % 5) * 1.3;
      dummy.position.set(Math.cos(a) * dist, groundY - 0.5, Math.sin(a) * dist);
      dummy.rotation.set(0, a, 0);
      dummy.scale.set(rx, ry, rx * 0.85);
      dummy.updateMatrix();
      hillsInstanced.setMatrixAt(i, dummy.matrix);
      hillColor.setHSL(0.32 + (i % 4) * 0.012, 0.22, 0.82 + (i % 3) * 0.05);
      hillsInstanced.setColorAt(i, hillColor);
    }
    hillsInstanced.instanceMatrix.needsUpdate = true;
    if (hillsInstanced.instanceColor) hillsInstanced.instanceColor.needsUpdate = true;
    groundGroup.add(hillsInstanced);

    // Composite 3-Tier Textured Evergreen Pine Trees (furrowed bark + 3 layered needle bough tiers)
    const treeCount = 62;
    const trunkGeo = new THREE.CylinderGeometry(0.2, 0.38, 2.3, 8);
    const trunkMat = new THREE.MeshStandardMaterial({
      map: texPack.bark.map,
      normalMap: texPack.bark.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughness: 0.92,
      metalness: 0.02,
    });
    const trunksInstanced = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);

    const canopyGeo = new THREE.ConeGeometry(1.75, 2.4, 9);
    const canopyMat = new THREE.MeshStandardMaterial({
      map: texPack.foliage.map,
      normalMap: texPack.foliage.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughness: 0.86,
      metalness: 0.02,
    });
    // 3 overlapping stacked tiers per tree for rich botanical silhouette
    const canopiesInstanced = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCount * 3);
    const canopyColor = new THREE.Color();

    for (let i = 0; i < treeCount; i++) {
      const a = i * 2.39996;
      // Place trees either in the inner valley (r = 5..16m) or outside the 28m spiral (r = 40..125m)
      const innerGrove = i < 14;
      const dist = innerGrove ? 5 + (i * 1.1) % 11 : 40 + ((i * 23) % 84);
      const tx = Math.cos(a) * dist;
      const tz = Math.sin(a) * dist;
      const s = 0.85 + (i % 5) * 0.22;

      dummy.position.set(tx, groundY + 1.1 * s, tz);
      dummy.rotation.set(0, a, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunksInstanced.setMatrixAt(i, dummy.matrix);

      const tiers = [
        { yOff: 2.65, sx: 1.12, sy: 1.05, rot: 0, lShift: 0.84 },
        { yOff: 4.0, sx: 0.86, sy: 0.98, rot: 0.4, lShift: 0.94 },
        { yOff: 5.15, sx: 0.56, sy: 0.9, rot: 0.85, lShift: 1.04 },
      ];
      for (let t = 0; t < 3; t++) {
        const tier = tiers[t];
        dummy.position.set(tx, groundY + tier.yOff * s, tz);
        dummy.rotation.set(0, a + tier.rot, 0);
        dummy.scale.set(s * tier.sx, s * tier.sy, s * tier.sx);
        dummy.updateMatrix();
        canopiesInstanced.setMatrixAt(i * 3 + t, dummy.matrix);

        canopyColor.setHSL(0.33 + (i % 5) * 0.012, 0.28, Math.min(1, 0.72 * tier.lShift + (i % 3) * 0.04));
        canopiesInstanced.setColorAt(i * 3 + t, canopyColor);
      }
    }
    trunksInstanced.instanceMatrix.needsUpdate = true;
    canopiesInstanced.instanceMatrix.needsUpdate = true;
    if (canopiesInstanced.instanceColor) canopiesInstanced.instanceColor.needsUpdate = true;
    groundGroup.add(trunksInstanced, canopiesInstanced);

    // Mossy Granite Boulder Outcrops scattered naturally around the meadow & launch plaza edge
    const rockGeo = new THREE.DodecahedronGeometry(1, 1);
    const rockCount = 42;
    const rocksInstanced = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    const rockColor = new THREE.Color();
    for (let i = 0; i < rockCount; i++) {
      const a = i * 1.91 + 0.35;
      const nearPlaza = i < 10;
      const rxPos = nearPlaza
        ? steps[0].x + Math.cos(a) * (10.2 + (i % 3) * 1.4)
        : Math.cos(a) * (i % 3 === 0 ? 4 + (i % 12) : 39 + ((i * 17) % 62));
      const rzPos = nearPlaza
        ? steps[0].z + Math.sin(a) * (10.2 + (i % 3) * 1.4)
        : Math.sin(a) * (i % 3 === 0 ? 4 + (i % 12) : 39 + ((i * 17) % 62));
      const rs = nearPlaza ? 0.55 + (i % 4) * 0.22 : 0.75 + (i % 5) * 0.42;

      dummy.position.set(rxPos, groundY + rs * 0.35, rzPos);
      dummy.rotation.set((i % 5) * 0.3, a * 1.7, (i % 3) * 0.25);
      dummy.scale.set(rs * 1.35, rs * 0.78, rs * 1.1);
      dummy.updateMatrix();
      rocksInstanced.setMatrixAt(i, dummy.matrix);
      rockColor.setHSL(0.55, 0.06, 0.84 + (i % 4) * 0.05);
      rocksInstanced.setColorAt(i, rockColor);
    }
    rocksInstanced.instanceMatrix.needsUpdate = true;
    if (rocksInstanced.instanceColor) rocksInstanced.instanceColor.needsUpdate = true;
    groundGroup.add(rocksInstanced);

    scene.add(groundGroup);

    // --- 3. Sculpted 4-Puff Opaque Low-Poly Cumulus Clouds (~10x faster fill-rate, zero alpha overdraw) ---
    const cloudGroup = new THREE.Group();
    const cloudClusterCount = 72;
    const puffsPerCluster = 4;
    const totalCloudPuffs = cloudClusterCount * puffsPerCluster;

    const cloudGeo = new THREE.IcosahedronGeometry(1, 1);
    const cloudMat = new THREE.MeshStandardMaterial({
      map: texPack.cloud,
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.0,
    });
    const cloudsInstanced = new THREE.InstancedMesh(cloudGeo, cloudMat, totalCloudPuffs);
    cloudsInstanced.frustumCulled = false;

    const puffColor = new THREE.Color();
    let puffIdx = 0;
    for (let c = 0; c < cloudClusterCount; c++) {
      const isLowWelcomeCloud = c < 18;
      const cy = isLowWelcomeCloud
        ? 8 + c * 1.75 + (c % 3) * 1.2
        : 40 + ((c - 18) / (cloudClusterCount - 18)) * 545;

      const angle = isLowWelcomeCloud ? 0.08 + c * 0.42 : c * 2.39996;
      const placeInside = !isLowWelcomeCloud && c % 4 === 0 && cy < 535;
      const radius = placeInside ? 2 + (c % 14) : Math.max(42, spiralRadius + 14) + ((c * 23) % 64);
      const cx = Math.cos(angle) * radius;
      const cz = Math.sin(angle) * radius;
      const baseScale = isLowWelcomeCloud ? 2.5 + (c % 4) * 0.85 : 3.4 + (c % 5) * 1.1;

      const offsets = [
        [0, 0, 0, 1.42, 0.72, 1.2],
        [-1.25, -0.18, 0.32, 0.98, 0.56, 0.92],
        [1.28, -0.15, -0.26, 1.05, 0.6, 0.95],
        [0.24, 0.45, 0.18, 0.92, 0.66, 0.88],
      ];

      for (let p = 0; p < puffsPerCluster; p++) {
        const [ox, oy, oz, sx, sy, sz] = offsets[p];
        dummy.position.set(cx + ox * baseScale, cy + oy * baseScale, cz + oz * baseScale);
        dummy.rotation.set(0, angle + p * 0.7, 0);
        dummy.scale.set(sx * baseScale, sy * baseScale, sz * baseScale);
        dummy.updateMatrix();
        cloudsInstanced.setMatrixAt(puffIdx, dummy.matrix);

        if (cy > 440) {
          puffColor.setHex(p >= 3 ? 0xfff7ed : 0xfde68a);
        } else {
          puffColor.setHex(p >= 3 ? 0xffffff : 0xebf5ff);
        }
        cloudsInstanced.setColorAt(puffIdx, puffColor);
        puffIdx++;
      }
    }
    cloudsInstanced.instanceMatrix.needsUpdate = true;
    if (cloudsInstanced.instanceColor) cloudsInstanced.instanceColor.needsUpdate = true;
    cloudGroup.add(cloudsInstanced);
    scene.add(cloudGroup);

    // --- 4. Sliding-Window 64-Instance PBR Floating Platforms (Concrete gray until stepped on -> vivid distinct color) ---
    const stepGeo = new THREE.BoxGeometry(1, 1, 1);
    const stepMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: texPack.platform.map,
      normalMap: texPack.platform.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: texPack.platform.roughnessMap,
      roughness: 0.34,
      metalness: 0.08,
    });
    const stepsInstanced = new THREE.InstancedMesh(stepGeo, stepMat, STEP_WINDOW_SIZE);
    stepsInstanced.castShadow = false; // Hero casts crisp shadow onto platforms; avoids 64x shadow-pass overhead
    stepsInstanced.receiveShadow = !isSoftwareGl;
    stepsInstanced.frustumCulled = false;

    const stepColor = new THREE.Color();
    const applyWindowSlotColor = (slotIndex: number, stepIndex: number, isVisited: boolean) => {
      const s = steps[stepIndex];
      if (!s) return;
      if (!isVisited) {
        stepColor.setHex(CONCRETE_STEP_HEX);
      } else if (s.isSummit) {
        stepColor.setHex(0xfbbf24);
      } else {
        const { h, s: sat, l } = getDistinctStepColorHsl(stepIndex);
        stepColor.setHSL(h, sat, l);
      }
      stepsInstanced.setColorAt(slotIndex, stepColor);
    };

    const coloredStepsSet = new Set<number>(storeState.visitedSteps);
    let currentWindowStartStep = Math.max(1, storeState.currentStep - 8);

    const syncPlatformWindow = (startStepNumber: number) => {
      currentWindowStartStep = Math.max(1, startStepNumber);
      const startIdx = currentWindowStartStep - 1;
      for (let slot = 0; slot < STEP_WINDOW_SIZE; slot++) {
        const stepIdx = startIdx + slot;
        const s = steps[stepIdx];
        if (!s || s.isSummit) {
          dummy.position.set(0, -9999, 0);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
          dummy.updateMatrix();
          stepsInstanced.setMatrixAt(slot, dummy.matrix);
          continue;
        }
        dummy.position.set(s.x, s.y - s.thickness * 0.5, s.z);
        dummy.rotation.set(0, s.rotationY, 0);
        dummy.scale.set(s.width, s.thickness, s.depth);
        dummy.updateMatrix();
        stepsInstanced.setMatrixAt(slot, dummy.matrix);
        applyWindowSlotColor(slot, stepIdx, coloredStepsSet.has(s.stepNumber));
      }
      stepsInstanced.instanceMatrix.needsUpdate = true;
      if (stepsInstanced.instanceColor) {
        stepsInstanced.instanceColor.needsUpdate = true;
      }
    };

    syncPlatformWindow(currentWindowStartStep);
    scene.add(stepsInstanced);

    // Special Circular Golden Summit Platform on Step 1,000 (exact 1:1 match with colliderRadius)
    const summitStep = steps[steps.length - 1];
    const summitCrownGroup = new THREE.Group();
    summitCrownGroup.position.set(summitStep.x, summitStep.y, summitStep.z);
    summitCrownGroup.rotation.y = summitStep.rotationY;

    const summitDeckGeo = new THREE.CylinderGeometry(
      summitStep.colliderRadius,
      summitStep.colliderRadius * 1.03,
      summitStep.thickness,
      48,
    );
    const summitDeckMat = new THREE.MeshStandardMaterial({
      color: coloredStepsSet.has(summitStep.stepNumber) ? 0xf59e0b : 0xd9a74a,
      emissive: coloredStepsSet.has(summitStep.stepNumber) ? 0xd97706 : 0x78350f,
      emissiveIntensity: coloredStepsSet.has(summitStep.stepNumber) ? 0.36 : 0.14,
      map: texPack.platform.map,
      normalMap: texPack.platform.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: texPack.platform.roughnessMap,
      roughness: 0.32,
      metalness: 0.2,
    });
    const summitDeckMesh = new THREE.Mesh(summitDeckGeo, summitDeckMat);
    summitDeckMesh.position.y = -summitStep.thickness * 0.5;
    summitDeckMesh.receiveShadow = !isSoftwareGl;
    summitCrownGroup.add(summitDeckMesh);

    const summitRingGeo = new THREE.TorusGeometry(summitStep.colliderRadius + 0.08, 0.16, 12, 48);
    summitRingGeo.rotateX(Math.PI / 2);
    const summitRingMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.62,
      roughness: 0.24,
      metalness: 0.45,
    });
    const summitRingMesh = new THREE.Mesh(summitRingGeo, summitRingMat);
    summitRingMesh.position.y = 0.06;
    summitCrownGroup.add(summitRingMesh);

    // 4 Golden Victory Beacon Pillars around the outer diagonal rim of Platform 1,000
    const pillarGeo = new THREE.CylinderGeometry(0.18, 0.24, 2.4, 12);
    const beaconGeo = new THREE.OctahedronGeometry(0.36, 0);
    const summitPillarMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xd97706,
      emissiveIntensity: 0.52,
      roughness: 0.24,
      metalness: 0.45,
    });
    const summitBeacons: THREE.Mesh[] = [];
    const pillarAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
    const pillarRadius = Math.max(2.0, summitStep.colliderRadius - 0.55);
    for (const pAng of pillarAngles) {
      const px = Math.cos(pAng) * pillarRadius;
      const pz = Math.sin(pAng) * pillarRadius;
      const pillarMesh = new THREE.Mesh(pillarGeo, summitPillarMat);
      pillarMesh.position.set(px, 1.2, pz);
      summitCrownGroup.add(pillarMesh);

      const beaconMesh = new THREE.Mesh(beaconGeo, summitRingMat);
      beaconMesh.position.set(px, 2.75, pz);
      summitCrownGroup.add(beaconMesh);
      summitBeacons.push(beaconMesh);
    }

    // Permanent high-definition "1000" plaque directly on top of Platform 1,000
    const summitNumberGeo = new THREE.PlaneGeometry(1, 1);
    summitNumberGeo.rotateX(-Math.PI / 2);
    summitNumberGeo.rotateY(Math.PI);
    const summitNumberTex = createPlatformSurfaceNumberTexture(
      summitStep.stepNumber,
      true,
      maxAniso,
    );
    const summitNumberMat = new THREE.MeshBasicMaterial({
      map: summitNumberTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const summitNumberMesh = new THREE.Mesh(summitNumberGeo, summitNumberMat);
    const summitDecalSpan = summitStep.colliderRadius * 1.05;
    summitNumberMesh.position.set(0, 0.025, 0);
    summitNumberMesh.scale.set(summitDecalSpan, 1, summitDecalSpan);
    summitNumberMesh.renderOrder = 3;
    summitCrownGroup.add(summitNumberMesh);
    summitCrownGroup.visible = storeState.currentStep >= Math.max(1, steps.length - STEP_WINDOW_SIZE - 8);
    scene.add(summitCrownGroup);

    // Pooled On-Platform Step Number Decals written directly on TOP of every visible platform (1..1000)
    // Orientation: rotated flat in XZ with text upright when viewed from behind looking forward (+Z local)
    const stepNumberGeo = new THREE.PlaneGeometry(1, 1);
    stepNumberGeo.rotateX(-Math.PI / 2);
    stepNumberGeo.rotateY(Math.PI);

    const stepNumberTextureCache = new Map<number, THREE.CanvasTexture>();
    const getOrCreateStepNumberTexture = (stepNumber: number, isSummit: boolean): THREE.CanvasTexture => {
      const existing = stepNumberTextureCache.get(stepNumber);
      if (existing) {
        // Refresh LRU order
        stepNumberTextureCache.delete(stepNumber);
        stepNumberTextureCache.set(stepNumber, existing);
        return existing;
      }
      const created = createPlatformSurfaceNumberTexture(stepNumber, isSummit, maxAniso);
      stepNumberTextureCache.set(stepNumber, created);
      if (stepNumberTextureCache.size > STEP_NUMBER_TEXTURE_CACHE_LIMIT) {
        const oldestKey = stepNumberTextureCache.keys().next().value;
        if (typeof oldestKey === 'number') {
          const oldTex = stepNumberTextureCache.get(oldestKey);
          oldTex?.dispose();
          stepNumberTextureCache.delete(oldestKey);
        }
      }
      return created;
    };

    const stepNumberPool: Array<{
      mesh: THREE.Mesh;
      material: THREE.MeshBasicMaterial;
      assignedStep: number;
    }> = [];
    for (let i = 0; i < STEP_NUMBER_POOL_SIZE; i++) {
      const material = new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const mesh = new THREE.Mesh(stepNumberGeo, material);
      mesh.visible = false;
      mesh.renderOrder = 2;
      scene.add(mesh);
      stepNumberPool.push({ mesh, material, assignedStep: -1 });
    }

    const syncPlatformNumberPool = (startStepNumber: number) => {
      const startIdx = Math.max(0, startStepNumber - 1);
      for (let slot = 0; slot < stepNumberPool.length; slot++) {
        const entry = stepNumberPool[slot];
        const stepIdx = startIdx + slot;
        const s = steps[stepIdx];
        if (!s || s.isSummit) {
          entry.mesh.visible = false;
          entry.assignedStep = -1;
          continue;
        }
        entry.mesh.visible = true;
        if (entry.assignedStep !== s.stepNumber) {
          entry.assignedStep = s.stepNumber;
          entry.material.map = getOrCreateStepNumberTexture(s.stepNumber, s.isSummit);
          entry.material.needsUpdate = true;
        }
        const decalSpan = Math.min(s.width * 0.56, s.depth * 0.78);
        entry.mesh.position.set(s.x, s.y + 0.02, s.z);
        entry.mesh.rotation.set(0, s.rotationY, 0);
        entry.mesh.scale.set(decalSpan, 1, decalSpan);
      }
    };
    syncPlatformNumberPool(currentWindowStartStep);

    // Single Hero 3D Character Group with Textured Armor & Tactical Weave Suit (NO circle rings drawn on platforms)
    const hero = buildHeroCharacterGroup(isSoftwareGl, texPack.hero);
    scene.add(hero.root);

    // Zero-GC Pooled Particle System
    const particleGeo = new THREE.IcosahedronGeometry(0.11, 0);
    const particleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const particleInstanced = new THREE.InstancedMesh(
      particleGeo,
      particleMat,
      PARTICLE_POOL_SIZE,
    );
    particleInstanced.frustumCulled = false;
    scene.add(particleInstanced);

    const particles: PooledParticle[] = Array.from({ length: PARTICLE_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.5,
      scale: 1,
      colorHex: 0xffffff,
    }));
    let particleCursor = 0;
    const _particleColor = new THREE.Color();
    let prevMinVisibleStep = currentWindowStartStep;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      dummy.position.set(0, -999, 0);
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      particleInstanced.setMatrixAt(i, dummy.matrix);
    }
    particleInstanced.instanceMatrix.needsUpdate = true;

    const spawnParticles = (
      x: number,
      y: number,
      z: number,
      count: number,
      colorHex: number,
      speed = 2.8,
    ) => {
      for (let i = 0; i < count; i++) {
        const p = particles[particleCursor];
        particleCursor = (particleCursor + 1) % PARTICLE_POOL_SIZE;
        const angle = Math.random() * Math.PI * 2;
        const horiz = (0.3 + Math.random() * 0.7) * speed;
        p.active = true;
        p.x = x + (Math.random() - 0.5) * 0.35;
        p.y = y + 0.15;
        p.z = z + (Math.random() - 0.5) * 0.35;
        p.vx = Math.cos(angle) * horiz;
        p.vy = (0.6 + Math.random() * 0.9) * speed;
        p.vz = Math.sin(angle) * horiz;
        p.life = 0;
        p.maxLife = 0.35 + Math.random() * 0.35;
        p.scale = 0.75 + Math.random() * 0.85;
        p.colorHex = colorHex;
      }
    };

    // Let the first rAF frame compile shaders lazily without stalling navigation mount

    // --- Keyboard Directional Controls (Arrow keys + WASD + Space Jump) ---
    const heldKeys = new Set<string>();

    const isFormElementFocused = () => {
      const el = document.activeElement;
      if (!el) return false;
      const tag = el.tagName.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select';
    };

    const syncKeyboardVectorToStore = () => {
      let kx = 0;
      let kz = 0;
      if (heldKeys.has('ArrowUp') || heldKeys.has('KeyW')) kz += 1;
      if (heldKeys.has('ArrowDown') || heldKeys.has('KeyS')) kz -= 1;
      if (heldKeys.has('ArrowRight') || heldKeys.has('KeyD')) kx += 1;
      if (heldKeys.has('ArrowLeft') || heldKeys.has('KeyA')) kx -= 1;
      useSpiralTowerStore.getState().setManualMoveVector(kx, kz);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isFormElementFocused()) return;
      if (
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight' ||
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD'
      ) {
        e.preventDefault();
        heldKeys.add(e.code);
        syncKeyboardVectorToStore();
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          useSpiralTowerStore.getState().triggerManualJump();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (heldKeys.has(e.code)) {
        heldKeys.delete(e.code);
        syncKeyboardVectorToStore();
      }
    };

    // --- Fixed Camera Angle (NO mouse orbit/rotation control for the user) ---
    const canvasEl = renderer.domElement;

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const clearAllHeldInputs = () => {
      if (heldKeys.size > 0) {
        heldKeys.clear();
        useSpiralTowerStore.getState().setManualMoveVector(0, 0);
      }
    };

    const unlockAudioOnGesture = () => {
      towerAudio.unlock();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keydown', unlockAudioOnGesture);
    window.addEventListener('pointerdown', unlockAudioOnGesture);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearAllHeldInputs);
    canvasEl.addEventListener('contextmenu', onContextMenu);

    const _camTargetPos = new THREE.Vector3(24, 6, 24);
    const _camLookAt = new THREE.Vector3(0, 1, 0);
    const _curLookAt = new THREE.Vector3(steps[0].x, steps[0].y + 1, steps[0].z);
    let cameraInitialized = false;

    let lastTimeMs = performance.now();
    let walkCyclePhase = 0;
    let prevWalkStrideCount = 0;
    let prevCharX = storeState.character.x;
    let prevCharZ = storeState.character.z;
    let prevStepNum = storeState.currentStep;
    let prevVisitedCount = storeState.visitedSteps.length;
    let prevVisitedStepsRef = storeState.visitedSteps;
    let prevMatchState = storeState.matchState;
    let prevCountdownSec = storeState.countdownDisplaySec;
    let prevBannerQueueId: string | null = storeState.lastBannerGift?.queueId ?? null;
    let prevShieldProtectorKey = '';
    let prevBlockedVillainId: string | null = storeState.lastBlockedVillain?.id ?? null;
    let prevGrounded = storeState.character.grounded;
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    };

    const tick = () => {
      if (disposed) return;
      const nowMs = performance.now();
      const rawDt = Math.max(0.001, Math.min((nowMs - lastTimeMs) / 1000, 0.25));
      lastTimeMs = nowMs;

      // 1. Advance physics in safe sub-steps <= 0.025s for smooth continuous collision
      const store = useSpiralTowerStore.getState();
      let remainingDt = rawDt;
      while (remainingDt > 0.0005) {
        const stepDt = Math.min(remainingDt, 0.025);
        store.tickSimulation(stepDt);
        remainingDt -= stepDt;
      }
      const dt = rawDt;

      const updated = useSpiralTowerStore.getState();
      const char = updated.character;

      // Spawn subtle dust particles + play tactile Web Audio SFX on jump, somersault mortal, fall, landing, gifts, summit & victory
      const curVisitedCount = updated.visitedSteps.length;
      if (!char.grounded && prevGrounded) {
        if (char.isSomersaultJump) {
          spawnParticles(char.x, char.y + 0.35, char.z, 9, 0xfbbf24, 2.5);
          spawnParticles(char.x, char.y + 0.1, char.z, 5, 0x38bdf8, 2.0);
        } else {
          spawnParticles(char.x, char.y, char.z, 5, 0x38bdf8, 1.8);
        }
        if (!char.flightActive) {
          if (char.vy > 0.8) {
            towerAudio.playJump(char.isSomersaultJump);
          } else {
            towerAudio.playFallSlip();
          }
        }
      } else if (char.grounded && !prevGrounded) {
        spawnParticles(char.x, char.y, char.z, 7, 0x34d399, 2.2);
        const unlockedNewPlatform = curVisitedCount > prevVisitedCount;
        towerAudio.playLand(char.currentStep, unlockedNewPlatform);
      }
      prevGrounded = char.grounded;
      prevVisitedCount = curVisitedCount;

      if (updated.lastBannerGift && updated.lastBannerGift.queueId !== prevBannerQueueId) {
        prevBannerQueueId = updated.lastBannerGift.queueId;
        const totalDelta = Math.max(
          1,
          Math.round((updated.lastBannerGift.stepDelta || 1) * (updated.lastBannerGift.stacks || 1)),
        );
        if (updated.lastBannerGift.polarity === 'positive') {
          towerAudio.playHeroGift(totalDelta);
          spawnParticles(char.x, char.y + 0.5, char.z, 12, 0x10b981, 3.2);
        } else if (updated.lastBannerGift.polarity === 'negative') {
          towerAudio.playVillainGift(totalDelta);
          spawnParticles(char.x, char.y + 0.5, char.z, 12, 0xf43f5e, 3.2);
        } else {
          // Non-action live gift notification chime & golden sparkles without moving character
          towerAudio.playHeroGift(1);
          spawnParticles(char.x, char.y + 0.6, char.z, 9, 0xfbbf24, 2.6);
        }
      }

      if (char.currentStep !== prevStepNum) {
        if (char.flightActive) {
          const pushColor = char.pushDirection === 1 ? 0x34d399 : 0xf43f5e;
          spawnParticles(char.x, char.y, char.z, 6, pushColor, 2.4);
        }
        prevStepNum = char.currentStep;
      }

      const isInSummitHold =
        updated.matchState === 'NO_TOPO' || updated.matchState === 'CONTAGEM_REGRESSIVA';
      const wasInSummitHold =
        prevMatchState === 'NO_TOPO' || prevMatchState === 'CONTAGEM_REGRESSIVA';
      if (isInSummitHold && !wasInSummitHold) {
        towerAudio.playSummitReach();
      }
      if (
        isInSummitHold &&
        updated.countdownDisplaySec !== prevCountdownSec &&
        updated.countdownDisplaySec > 0
      ) {
        towerAudio.playCountdownTick(updated.countdownDisplaySec);
      }
      prevCountdownSec = updated.countdownDisplaySec;

      if (updated.matchState === 'VITORIA' && prevMatchState !== 'VITORIA') {
        spawnParticles(char.x, char.y + 1.2, char.z, 26, 0xfbbf24, 5.4);
        towerAudio.playVictory();
      }
      prevMatchState = updated.matchState;

      // 2. Update Hero 3D Transform & Organic Distance-Synced Skeletal Animation
      hero.root.position.set(char.x, char.y, char.z);
      hero.root.rotation.y = char.rotationY;

      const shieldState = updated.sim.followerShield;
      const hasShield = Boolean(shieldState && shieldState.active && shieldState.remainingMs > 0);
      const shieldProtectorKey = hasShield
        ? `${shieldState.protectorUniqueId}:${shieldState.activatedAtSimMs}`
        : '';
      if (hasShield && shieldProtectorKey !== prevShieldProtectorKey) {
        prevShieldProtectorKey = shieldProtectorKey;
        spawnParticles(char.x, char.y + 0.65, char.z, 10, 0x38bdf8, 3.0);
      } else if (!hasShield) {
        prevShieldProtectorKey = '';
      }

      if (updated.lastBlockedVillain && updated.lastBlockedVillain.id !== prevBlockedVillainId) {
        prevBlockedVillainId = updated.lastBlockedVillain.id;
        spawnParticles(char.x, char.y + 0.75, char.z, 14, 0x7dd3fc, 3.6);
      }

      const hasThruster = updated.activeEffects.some(
        (e) =>
          e.effectType === 'foguete' ||
          e.effectType === 'turbo' ||
          e.effectType === 'superpulo',
      );
      hero.shieldMesh.visible = hasShield;
      if (hasShield) {
        hero.shieldMesh.rotation.y += dt * 2.4;
        const pulse = 1 + Math.sin(nowMs * 0.008) * 0.045;
        hero.shieldMesh.scale.setScalar(pulse);
      }

      // Dynamic 3D Gift Interaction Energy Ring during Hero boosts, Villain shoves, or Shield protection
      if (char.flightActive) {
        hero.giftRingMesh.visible = true;
        hero.giftRingMat.color.setHex(char.pushDirection === 1 ? 0x10b981 : 0xf43f5e);
        const ringPulse = 1 + Math.sin(nowMs * 0.018) * 0.24;
        hero.giftRingMesh.scale.setScalar(ringPulse);
        hero.giftRingMesh.position.y = 0.25 + Math.abs(Math.sin(nowMs * 0.014)) * 0.65;
        hero.giftRingMat.opacity = 0.78;
      } else if (hasShield) {
        hero.giftRingMesh.visible = true;
        hero.giftRingMat.color.setHex(0x38bdf8);
        const ringPulse = 1.05 + Math.sin(nowMs * 0.01) * 0.12;
        hero.giftRingMesh.scale.setScalar(ringPulse);
        hero.giftRingMesh.position.y = 0.14;
        hero.giftRingMat.opacity = 0.55;
      } else {
        hero.giftRingMesh.visible = false;
      }

      hero.flameMesh.visible =
        hasThruster || (char.flightActive && char.pushDirection === 1) || char.isSomersaultJump;

      // Sync stride cycle strictly to actual distance traveled so feet never skate & footsteps stay synced
      const distMoved = Math.hypot(char.x - prevCharX, char.z - prevCharZ);
      prevCharX = char.x;
      prevCharZ = char.z;
      const horizSpeed = Math.hypot(char.vx, char.vz);

      if ((char.grounded || char.flightActive) && distMoved > 0.001) {
        walkCyclePhase += distMoved * 3.6;
        if (char.grounded && !char.flightActive && horizSpeed > 0.45) {
          const strideCount = Math.floor(walkCyclePhase / Math.PI);
          if (strideCount !== prevWalkStrideCount) {
            prevWalkStrideCount = strideCount;
            towerAudio.playFootstep(nowMs);
          }
        }
      }

      // Compute target limb rotations (shoulders, elbows, hips, knees, torso twist, head look) and damp smoothly
      let targetLeftLegX = 0;
      let targetRightLegX = 0;
      let targetLeftShinX = 0.08;
      let targetRightShinX = 0.08;
      let targetLeftArmX = 0;
      let targetRightArmX = 0;
      let targetLeftArmZ = 0.06;
      let targetRightArmZ = -0.06;
      let targetLeftForearmX = -0.18;
      let targetRightForearmX = -0.18;
      let targetTorsoTwistY = 0;
      let targetHeadPitchX = 0;
      let targetHeadYawY = 0;
      let targetBodyY = 0;
      let targetTiltX = 0;
      let targetTiltZ = 0;
      let targetScaleX = 1;
      let targetScaleY = 1;

      if (char.animState === 'victory') {
        const bounce = Math.abs(Math.sin(nowMs * 0.008));
        targetBodyY = bounce * 0.42;
        hero.root.rotation.y += dt * 3.0;
        targetLeftArmX = -2.55;
        targetRightArmX = -2.55;
        targetLeftArmZ = 0.25;
        targetRightArmZ = -0.25;
        targetLeftForearmX = -0.35;
        targetRightForearmX = -0.35;
        targetLeftLegX = bounce * 0.35;
        targetRightLegX = -bounce * 0.35;
        targetLeftShinX = bounce * 0.45;
        targetRightShinX = bounce * 0.45;
      } else if (char.animState === 'pushed_forward') {
        // Physically pushed/propelled forward up the spiral: athletic sprint lean, pumping elbows & knees
        const stride = Math.sin(nowMs * 0.022);
        targetTiltX = 0.34;
        targetLeftArmX = 0.72 + stride * 0.42;
        targetRightArmX = 0.72 - stride * 0.42;
        targetLeftForearmX = -0.75;
        targetRightForearmX = -0.75;
        targetLeftLegX = stride * 0.82;
        targetRightLegX = -stride * 0.82;
        targetLeftShinX = Math.max(0.15, -stride * 0.85);
        targetRightShinX = Math.max(0.15, stride * 0.85);
        targetTorsoTwistY = -stride * 0.18;
        targetHeadPitchX = -0.18;
        targetScaleX = 0.96;
        targetScaleY = 1.05;
      } else if (char.animState === 'pushed_back') {
        // Physically shoved backward down the spiral: knocked-back lean, arms balancing out front, bent knees
        const flail = Math.sin(nowMs * 0.026);
        targetTiltX = -0.4;
        targetTiltZ = Math.cos(nowMs * 0.018) * 0.2;
        targetLeftArmX = -1.55 + flail * 0.65;
        targetRightArmX = -1.35 - flail * 0.65;
        targetLeftForearmX = -0.55;
        targetRightForearmX = -0.55;
        targetLeftLegX = -0.52 + flail * 0.5;
        targetRightLegX = -0.52 - flail * 0.5;
        targetLeftShinX = 0.65;
        targetRightShinX = 0.65;
        targetScaleX = 1.04;
        targetScaleY = 0.95;
      } else if (!char.grounded) {
        if (char.isSomersaultJump) {
          // Acrobatic 360° Somersault ("Mortal") pose: tight athletic knee & elbow tuck in mid-air, extending before landing
          const flipT = Math.max(
            0,
            Math.min(1, char.jumpElapsedSec / Math.max(0.45, char.jumpDurationSec || 0.56)),
          );
          const tuckPhase = Math.sin(flipT * Math.PI); // 0 -> 1 at apex -> 0 at landing
          targetLeftLegX = -1.35 * tuckPhase;
          targetRightLegX = -1.35 * tuckPhase;
          targetLeftShinX = 1.42 * tuckPhase + 0.1;
          targetRightShinX = 1.42 * tuckPhase + 0.1;
          targetLeftArmX = -1.18 * tuckPhase - 0.25;
          targetRightArmX = -1.18 * tuckPhase - 0.25;
          targetLeftForearmX = -1.25 * tuckPhase - 0.2;
          targetRightForearmX = -1.25 * tuckPhase - 0.2;
          targetHeadPitchX = 0.32 * tuckPhase;
          targetScaleX = 1 + tuckPhase * 0.04;
          targetScaleY = 1 - tuckPhase * 0.06;
          targetTiltX = 0;
        } else {
          // Simple vertical jump (when jumping without movement active)
          const airBlend = Math.max(-1, Math.min(1, char.vy / 8.0));
          targetScaleX = 1 - Math.abs(airBlend) * 0.05;
          targetScaleY = 1 + Math.abs(airBlend) * 0.08;
          targetLeftArmX = -1.35 - airBlend * 0.45;
          targetRightArmX = -1.05 + airBlend * 0.35;
          targetLeftArmZ = 0.18;
          targetRightArmZ = -0.18;
          targetLeftForearmX = -0.55;
          targetRightForearmX = -0.55;
          targetLeftLegX = 0.42 * airBlend - 0.2;
          targetRightLegX = -0.35 * airBlend - 0.15;
          targetLeftShinX = 0.45;
          targetRightShinX = 0.55;
          targetTiltX = Math.min(0.16, horizSpeed * 0.025);
        }
      } else if (char.animState === 'land') {
        // Cushioned athletic knee bend on landing
        targetScaleX = 1.07;
        targetScaleY = 0.91;
        targetBodyY = -0.06;
        targetLeftLegX = -0.45;
        targetRightLegX = -0.45;
        targetLeftShinX = 0.85;
        targetRightShinX = 0.85;
        targetLeftArmX = 0.32;
        targetRightArmX = 0.32;
        targetLeftForearmX = -0.65;
        targetRightForearmX = -0.65;
        targetTiltX = 0.15;
      } else if (char.animState === 'slip') {
        targetTiltZ = Math.sin(nowMs * 0.018) * 0.28;
        targetLeftArmX = -1.1;
        targetRightArmX = 1.1;
        targetLeftArmZ = 0.32;
        targetRightArmZ = -0.32;
      } else if (horizSpeed > 0.15) {
        // Humanized natural walk/run cycle with articulated knee lift, elbow swing, and counter-rotating chest
        const strideIntensity = Math.min(1, horizSpeed / 5.2);
        const swing = Math.sin(walkCyclePhase);
        const cosSwing = Math.cos(walkCyclePhase);
        const amp = 0.36 + strideIntensity * 0.54;

        targetLeftLegX = swing * amp;
        targetRightLegX = -swing * amp;
        // Knee bends naturally as the leg swings forward from behind
        targetLeftShinX = 0.14 + Math.max(0, -cosSwing) * amp * 0.95 + Math.max(0, swing) * 0.22;
        targetRightShinX = 0.14 + Math.max(0, cosSwing) * amp * 0.95 + Math.max(0, -swing) * 0.22;

        targetLeftArmX = -swing * amp * 0.82;
        targetRightArmX = swing * amp * 0.82;
        targetLeftArmZ = 0.08 + strideIntensity * 0.05;
        targetRightArmZ = -0.08 - strideIntensity * 0.05;
        // Forearms bend deeper during faster running and flex on the forward arm swing
        targetLeftForearmX = -0.28 - strideIntensity * 0.45 - Math.max(0, swing) * 0.35;
        targetRightForearmX = -0.28 - strideIntensity * 0.45 - Math.max(0, -swing) * 0.35;

        targetTorsoTwistY = -swing * 0.16 * strideIntensity;
        targetTiltZ = cosSwing * 0.035 * strideIntensity;
        targetBodyY = Math.abs(Math.sin(walkCyclePhase)) * 0.052 * strideIntensity;
        targetTiltX = strideIntensity * 0.13;
        targetHeadPitchX = -strideIntensity * 0.06;
      } else {
        // Humanized breathing idle with gentle weight shift & subtle head look
        const breath = Math.sin(nowMs * 0.0032);
        const lookWave = Math.sin(nowMs * 0.0014);
        targetLeftArmX = breath * 0.04;
        targetRightArmX = -breath * 0.04;
        targetLeftForearmX = -0.22 - breath * 0.04;
        targetRightForearmX = -0.22 - breath * 0.04;
        targetLeftShinX = 0.08;
        targetRightShinX = 0.08;
        targetBodyY = breath * 0.016;
        targetHeadYawY = lookWave * 0.12;
        targetHeadPitchX = breath * 0.03;
      }

      const limbLambda = 18.0;
      hero.leftLegPivot.rotation.x = THREE.MathUtils.damp(
        hero.leftLegPivot.rotation.x,
        targetLeftLegX,
        limbLambda,
        dt,
      );
      hero.rightLegPivot.rotation.x = THREE.MathUtils.damp(
        hero.rightLegPivot.rotation.x,
        targetRightLegX,
        limbLambda,
        dt,
      );
      hero.leftShinPivot.rotation.x = THREE.MathUtils.damp(
        hero.leftShinPivot.rotation.x,
        targetLeftShinX,
        limbLambda,
        dt,
      );
      hero.rightShinPivot.rotation.x = THREE.MathUtils.damp(
        hero.rightShinPivot.rotation.x,
        targetRightShinX,
        limbLambda,
        dt,
      );
      hero.leftArmPivot.rotation.x = THREE.MathUtils.damp(
        hero.leftArmPivot.rotation.x,
        targetLeftArmX,
        limbLambda,
        dt,
      );
      hero.rightArmPivot.rotation.x = THREE.MathUtils.damp(
        hero.rightArmPivot.rotation.x,
        targetRightArmX,
        limbLambda,
        dt,
      );
      hero.leftArmPivot.rotation.z = THREE.MathUtils.damp(
        hero.leftArmPivot.rotation.z,
        targetLeftArmZ,
        14.0,
        dt,
      );
      hero.rightArmPivot.rotation.z = THREE.MathUtils.damp(
        hero.rightArmPivot.rotation.z,
        targetRightArmZ,
        14.0,
        dt,
      );
      hero.leftForearmPivot.rotation.x = THREE.MathUtils.damp(
        hero.leftForearmPivot.rotation.x,
        targetLeftForearmX,
        limbLambda,
        dt,
      );
      hero.rightForearmPivot.rotation.x = THREE.MathUtils.damp(
        hero.rightForearmPivot.rotation.x,
        targetRightForearmX,
        limbLambda,
        dt,
      );
      hero.torsoGroup.rotation.y = THREE.MathUtils.damp(
        hero.torsoGroup.rotation.y,
        targetTorsoTwistY,
        15.0,
        dt,
      );
      hero.headGroup.rotation.x = THREE.MathUtils.damp(
        hero.headGroup.rotation.x,
        targetHeadPitchX,
        14.0,
        dt,
      );
      hero.headGroup.rotation.y = THREE.MathUtils.damp(
        hero.headGroup.rotation.y,
        targetHeadYawY,
        10.0,
        dt,
      );
      hero.bodyPivot.position.y = THREE.MathUtils.damp(
        hero.bodyPivot.position.y,
        targetBodyY,
        limbLambda,
        dt,
      );
      hero.bodyPivot.rotation.x = THREE.MathUtils.damp(
        hero.bodyPivot.rotation.x,
        targetTiltX,
        14.0,
        dt,
      );
      hero.bodyPivot.rotation.z = THREE.MathUtils.damp(
        hero.bodyPivot.rotation.z,
        targetTiltZ,
        14.0,
        dt,
      );

      // Full 360° Somersault ("Mortal") spin around center of mass ONLY while airborne during a somersault jump.
      // CRITICAL FIX: When grounded or not in a somersault jump, wrap rotation modulo 2*PI into [-PI, +PI] first
      // so a completed ±2*PI flip NEVER unwinds back from 6.28 -> 0 (which previously caused a second flip after landing!).
      if (!char.grounded && !char.flightActive && char.isSomersaultJump) {
        const rawFlip = Math.max(
          0,
          Math.min(1, char.jumpElapsedSec / Math.max(0.45, char.jumpDurationSec || 0.56)),
        );
        // Smooth cubic ease-in-out for a snappy acrobatic 360° mortal that finishes cleanly before touchdown
        const easedFlip =
          rawFlip < 0.5
            ? 2 * rawFlip * rawFlip
            : 1 - Math.pow(-2 * rawFlip + 2, 2) / 2;
        hero.spinPivot.rotation.x = char.somersaultDir * easedFlip * Math.PI * 2;
      } else {
        const twoPi = Math.PI * 2;
        let wrappedSpin = ((hero.spinPivot.rotation.x + Math.PI) % twoPi);
        if (wrappedSpin < 0) wrappedSpin += twoPi;
        wrappedSpin -= Math.PI;
        if (Math.abs(wrappedSpin) < 0.08) {
          hero.spinPivot.rotation.x = 0;
        } else {
          hero.spinPivot.rotation.x = THREE.MathUtils.damp(wrappedSpin, 0, 22.0, dt);
        }
      }

      const sx = THREE.MathUtils.damp(hero.bodyPivot.scale.x, targetScaleX, 16.0, dt);
      const sy = THREE.MathUtils.damp(hero.bodyPivot.scale.y, targetScaleY, 16.0, dt);
      hero.bodyPivot.scale.set(sx, sy, sx);

      // 3. Update Pooled Particles in-place (Zero GC, only uploads to GPU when particles are active)
      let anyParticleChanged = false;
      for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
        const p = particles[i];
        if (!p.active) continue;
        anyParticleChanged = true;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          dummy.position.set(0, -999, 0);
          dummy.scale.setScalar(0.001);
          dummy.updateMatrix();
          particleInstanced.setMatrixAt(i, dummy.matrix);
          continue;
        }
        p.vy -= 9.8 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const fade = 1 - p.life / p.maxLife;
        dummy.position.set(p.x, p.y, p.z);
        dummy.scale.setScalar(p.scale * fade);
        dummy.updateMatrix();
        particleInstanced.setMatrixAt(i, dummy.matrix);
        _particleColor.setHex(p.colorHex);
        particleInstanced.setColorAt(i, _particleColor);
      }
      if (anyParticleChanged) {
        particleInstanced.instanceMatrix.needsUpdate = true;
        if (particleInstanced.instanceColor) {
          particleInstanced.instanceColor.needsUpdate = true;
        }
      }

      // 4. Sliding-Window Platform Pool + On-Platform Numbers + Dynamic Stepped-On Platform Coloring
      const visitedList = updated.visitedSteps;
      let colorDirty = false;
      let needsFullWindowColorRefresh = false;

      if (visitedList !== prevVisitedStepsRef) {
        prevVisitedStepsRef = visitedList;
        const nextVisitedSet = new Set<number>(visitedList);

        // Uncolor any platform removed when the character goes back down or restarts
        coloredStepsSet.forEach((oldStep) => {
          if (!nextVisitedSet.has(oldStep)) {
            coloredStepsSet.delete(oldStep);
            const slot = oldStep - currentWindowStartStep;
            if (slot >= 0 && slot < STEP_WINDOW_SIZE) {
              applyWindowSlotColor(slot, oldStep - 1, false);
              colorDirty = true;
            }
          }
        });

        // Color any newly stepped-on platform
        for (let i = 0; i < visitedList.length; i++) {
          const sNum = visitedList[i];
          if (!coloredStepsSet.has(sNum)) {
            coloredStepsSet.add(sNum);
            const slot = sNum - currentWindowStartStep;
            if (slot >= 0 && slot < STEP_WINDOW_SIZE) {
              applyWindowSlotColor(slot, sNum - 1, true);
              colorDirty = true;
            }
          }
        }

        if (visitedList.length <= 1) {
          needsFullWindowColorRefresh = true;
        }
      }

      const minVisibleStep = Math.max(1, char.currentStep - 8);
      if (minVisibleStep !== prevMinVisibleStep) {
        prevMinVisibleStep = minVisibleStep;
        syncPlatformWindow(minVisibleStep);
        syncPlatformNumberPool(minVisibleStep);
      } else if (colorDirty || needsFullWindowColorRefresh) {
        if (needsFullWindowColorRefresh) {
          const startIdx = currentWindowStartStep - 1;
          for (let slot = 0; slot < STEP_WINDOW_SIZE; slot++) {
            const s = steps[startIdx + slot];
            if (s) {
              applyWindowSlotColor(slot, startIdx + slot, coloredStepsSet.has(s.stepNumber));
            }
          }
        }
        if (stepsInstanced.instanceColor) {
          stepsInstanced.instanceColor.needsUpdate = true;
        }
      }

      // Keep Platform 1,000 Summit Crown visible whenever within range and pulse its beacons & gold color
      const summitVisible = char.currentStep >= Math.max(1, steps.length - STEP_WINDOW_SIZE - 8);
      summitCrownGroup.visible = summitVisible;
      if (summitVisible) {
        const isSummitVisited = coloredStepsSet.has(summitStep.stepNumber);
        summitDeckMat.color.setHex(isSummitVisited ? 0xf59e0b : 0xd9a74a);
        summitDeckMat.emissive.setHex(isSummitVisited ? 0xd97706 : 0x78350f);
        summitDeckMat.emissiveIntensity = isSummitVisited ? 0.36 : 0.14;
        for (let b = 0; b < summitBeacons.length; b++) {
          const beacon = summitBeacons[b];
          beacon.rotation.y += dt * 2.1;
          beacon.position.y = 2.75 + Math.sin(nowMs * 0.004 + b) * 0.18;
        }
      }

      // 5. Dynamic Altitude Atmosphere (Ground Meadow -> Sunny Sky -> Cloud Sea -> Stratosphere) & Drifting Clouds
      cloudGroup.rotation.y += dt * 0.006;
      skyDomeMesh.position.set(char.x, char.y, char.z);

      const altRatio = Math.max(0, Math.min(1, char.y / 520));
      if (altRatio < 0.45) {
        const t = altRatio / 0.45;
        skyBgColor.lerpColors(lowSkyBg, midSkyBg, t);
        fogColor.lerpColors(lowFog, midFog, t);
        skyDomeMat.color.lerpColors(lowSkyTint, midSkyTint, t);
      } else {
        const t = (altRatio - 0.45) / 0.55;
        skyBgColor.lerpColors(midSkyBg, highSkyBg, t);
        fogColor.lerpColors(midFog, highFog, t);
        skyDomeMat.color.lerpColors(midSkyTint, highSkyTint, t);
      }
      sceneFog.color.copy(fogColor);

      // 6. Strictly FIXED Camera Angle — locked straight during jumps so jumps never look curved!
      const activeStep = updated.steps[Math.max(0, char.currentStep - 1)];
      const viewYaw =
        char.grounded || char.flightActive
          ? getStepTangentYaw(updated.steps, char.currentStep)
          : char.jumpLaunchYaw;
      const camDist = 7.4;
      const camHeight = 3.6;

      // Anchor radial outward offset to the current step's fixed angle while airborne so jumping
      // straight forward never introduces an artificial camera curve!
      const radialAngle = char.flightActive
        ? Math.atan2(char.z, char.x)
        : activeStep.angleRad;
      const outwardX = Math.cos(radialAngle) * 2.8;
      const outwardZ = Math.sin(radialAngle) * 2.8;

      _camTargetPos.set(
        char.x - Math.sin(viewYaw) * camDist + outwardX,
        char.y + camHeight,
        char.z - Math.cos(viewYaw) * camDist + outwardZ,
      );
      _camLookAt.set(
        char.x + Math.sin(viewYaw) * 3.4,
        char.y + 1.55,
        char.z + Math.cos(viewYaw) * 3.4,
      );

      if (!cameraInitialized || Math.abs(camera.position.y - _camTargetPos.y) > 30) {
        camera.position.copy(_camTargetPos);
        _curLookAt.copy(_camLookAt);
        cameraInitialized = true;
      } else {
        const dampFactor = 1 - Math.exp(-7.0 * dt);
        camera.position.lerp(_camTargetPos, dampFactor);
        _curLookAt.lerp(_camLookAt, dampFactor);
      }
      camera.lookAt(_curLookAt);

      keyLight.position.set(char.x + 22, char.y + 36, char.z + 16);
      keyLight.target.position.set(char.x, char.y, char.z);
      keyLight.target.updateMatrixWorld();

      rimLight.position.set(char.x - 22, char.y + 20, char.z - 20);
      rimLight.target.position.set(char.x, char.y, char.z);
      rimLight.target.updateMatrixWorld();

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    frameId = window.requestAnimationFrame(tick);

    const resizeObserver = new ResizeObserver((entries) => {
      if (disposed) return;
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(260, Math.floor(entry.contentRect.width));
      const h = Math.max(260, Math.floor(entry.contentRect.height));
      camera.fov = w < h ? 65 : 54;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.render(scene, camera);
    });
    resizeObserver.observe(container);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keydown', unlockAudioOnGesture);
      window.removeEventListener('pointerdown', unlockAudioOnGesture);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearAllHeldInputs);
      canvasEl.removeEventListener('contextmenu', onContextMenu);
      resizeObserver.disconnect();
      texPack.dispose();
      skyDomeGeo.dispose();
      skyDomeMat.dispose();
      meadowGeo.dispose();
      meadowMat.dispose();
      plazaGeo.dispose();
      plazaMat.dispose();
      curbGeo.dispose();
      rockGeo.dispose();
      rockMat.dispose();
      hillGeo.dispose();
      hillMat.dispose();
      trunkGeo.dispose();
      trunkMat.dispose();
      canopyGeo.dispose();
      canopyMat.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      envTarget?.dispose();
      stepNumberGeo.dispose();
      for (const entry of stepNumberPool) entry.material.dispose();
      for (const tex of stepNumberTextureCache.values()) tex.dispose();
      stepNumberTextureCache.clear();
      stepGeo.dispose();
      stepMat.dispose();
      summitDeckGeo.dispose();
      summitDeckMat.dispose();
      summitRingGeo.dispose();
      summitRingMat.dispose();
      pillarGeo.dispose();
      beaconGeo.dispose();
      summitPillarMat.dispose();
      summitNumberGeo.dispose();
      summitNumberMat.dispose();
      summitNumberTex.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={canvasMountRef}
      data-testid="spiral-tower-canvas-3d"
      className="w-full h-full bg-sky-400 overflow-hidden select-none"
      aria-label="Cena 3D da Torre Espiral com 1.000 plataformas flutuantes"
    />
  );
});

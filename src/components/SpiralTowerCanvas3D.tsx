import { memo, useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  getDistinctStepColorHsl,
  getStepTangentYaw,
  resolveHeroGroundShadowState,
} from '../game/spiralTowerEngine';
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

const CONCRETE_STEP_HEX = 0x647894;
const STEP_WINDOW_SIZE = 64; // Sliding window of 64 visible platforms instead of shading all 2,000 every frame
const STEP_NUMBER_POOL_SIZE = 64;
const STEP_NUMBER_TEXTURE_CACHE_LIMIT = 200;
const MAX_NEW_STEP_TEXTURES_PER_FRAME = 4;

function createPlatformSurfaceNumberTexture(
  stepNumber: number,
  isSummit: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);

    const text = String(stepNumber);
    const fontSize = text.length >= 4 ? 86 : text.length === 3 ? 104 : 122;

    // High-contrast recessed dark plaque with metallic rim on the platform surface
    const grad = ctx.createLinearGradient(0, 50, 0, 206);
    if (isSummit) {
      grad.addColorStop(0, 'rgba(146, 64, 14, 0.78)');
      grad.addColorStop(1, 'rgba(69, 26, 3, 0.88)');
    } else {
      grad.addColorStop(0, 'rgba(15, 23, 42, 0.62)');
      grad.addColorStop(1, 'rgba(2, 6, 23, 0.76)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(20, 52, 216, 152, 30);
    ctx.fill();

    ctx.lineWidth = 6;
    ctx.strokeStyle = isSummit ? 'rgba(253, 224, 71, 0.95)' : 'rgba(226, 232, 240, 0.72)';
    ctx.stroke();

    ctx.font = `900 ${fontSize}px ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Crisp anti-aliased dark outline + bright white/gold fill
    ctx.lineJoin = 'round';
    ctx.lineWidth = 14;
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.96)';
    ctx.strokeText(text, 128, 131);

    ctx.fillStyle = isSummit ? '#fef08a' : '#ffffff';
    ctx.fillText(text, 128, 131);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Builds a high-craft articulated 3D Cyber-Parkour Climber Hero (`THREE.Group`) with:
 * - Sculpted aerodynamic helmet (titanium brow/jaw frame, cyber-optic HUD visor, rear aero-spoiler & LED bar, ear-comms & swept fins, dorsal crest)
 * - V-tapered crimson racing armor chest + carbon-kevlar abdominal core + front reactor + rear glowing spinal conduit
 * - Twin angled vector-jetpack thrusters with articulated aero-winglets & dual-core plasma exhaust cones
 * - Beveled shoulder pauldrons, elbow guards, telemetry wrist gauntlets, tactical belt pouches & hip tassets
 * - Articulated thighs, hexagonal knee guards, shin greaves, calf vents, and ankle-pivoted two-tone propulsion boots
 */
function buildHeroCharacterGroup(
  heroTex: SpiralTowerTexturePack['hero'],
) {
  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    disposables.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    disposables.push(mat);
    return mat;
  };

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Spin pivot centered at the character's center of mass (y = 0.72) for crisp 360° somersaults
  const spinPivot = new THREE.Group();
  spinPivot.position.set(0, 0.72, 0);
  bodyPivot.add(spinPivot);

  const rigGroup = new THREE.Group();
  rigGroup.position.set(0, -0.66, 0);
  spinPivot.add(rigGroup);

  const armorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: heroTex.armorMap,
      normalMap: heroTex.armorNormalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: heroTex.armorRoughnessMap,
      metalnessMap: heroTex.armorMetalnessMap,
      roughness: 0.44,
      metalness: 0.36,
    }),
  );
  const darkSuitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: heroTex.weaveMap,
      normalMap: heroTex.weaveNormalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: heroTex.weaveRoughnessMap,
      roughness: 0.82,
      metalness: 0.14,
    }),
  );
  const titaniumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.34,
      metalness: 0.42,
    }),
  );
  const goldTrimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xb45309,
      emissiveIntensity: 0.28,
      roughness: 0.24,
      metalness: 0.48,
    }),
  );
  const energyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.35,
      roughness: 0.18,
      metalness: 0.18,
    }),
  );
  const visorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: heroTex.visorMap,
      emissiveMap: heroTex.visorEmissiveMap,
      emissive: 0x7dd3fc,
      emissiveIntensity: 1.35,
      roughness: 0.14,
      metalness: 0.2,
    }),
  );

  // --- Pelvis, Tactical Utility Belt, Hip Pouches & Armor Tassets ---
  const pelvisGeo = trackGeo(new THREE.CapsuleGeometry(0.145, 0.14, 8, 16));
  pelvisGeo.rotateZ(Math.PI / 2);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, darkSuitMat);
  pelvisMesh.position.set(0, 0.46, 0);
  rigGroup.add(pelvisMesh);

  const beltGeo = trackGeo(new THREE.CylinderGeometry(0.225, 0.215, 0.075, 24));
  const beltMesh = new THREE.Mesh(beltGeo, titaniumMat);
  beltMesh.position.set(0, 0.51, 0);
  beltMesh.scale.set(1.06, 1, 0.84);
  rigGroup.add(beltMesh);

  const buckleGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.082, 0.05));
  const buckleMesh = new THREE.Mesh(buckleGeo, goldTrimMat);
  buckleMesh.position.set(0, 0.51, 0.18);
  rigGroup.add(buckleMesh);

  const pouchGeo = trackGeo(new THREE.BoxGeometry(0.075, 0.095, 0.11));
  const leftPouch = new THREE.Mesh(pouchGeo, titaniumMat);
  leftPouch.position.set(-0.23, 0.49, 0.02);
  const rightPouch = new THREE.Mesh(pouchGeo, titaniumMat);
  rightPouch.position.set(0.23, 0.49, 0.02);
  rigGroup.add(leftPouch, rightPouch);

  const tassetGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.14, 0.16));
  const leftTasset = new THREE.Mesh(tassetGeo, armorMat);
  leftTasset.position.set(-0.225, 0.41, 0);
  leftTasset.rotation.z = 0.22;
  const rightTasset = new THREE.Mesh(tassetGeo, armorMat);
  rightTasset.position.set(0.225, 0.41, 0);
  rightTasset.rotation.z = -0.22;
  rigGroup.add(leftTasset, rightTasset);

  // --- Articulated Upper Torso Pivot (Abdominal Core + Sculpted V-Chest + Spinal Conduit) ---
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.52, 0);
  rigGroup.add(torsoGroup);

  const abdomenGeo = trackGeo(new THREE.CylinderGeometry(0.205, 0.175, 0.18, 18));
  const abdomenMesh = new THREE.Mesh(abdomenGeo, darkSuitMat);
  abdomenMesh.position.set(0, 0.09, 0);
  abdomenMesh.scale.set(1.06, 1, 0.8);
  torsoGroup.add(abdomenMesh);

  const chestGeo = trackGeo(new THREE.CapsuleGeometry(0.225, 0.22, 10, 22));
  const chestMesh = new THREE.Mesh(chestGeo, armorMat);
  chestMesh.position.set(0, 0.28, 0);
  chestMesh.scale.set(1.18, 1.0, 0.82);
  torsoGroup.add(chestMesh);

  // Titanium shoulder harness straps framing chest & back
  const strapGeo = trackGeo(new THREE.BoxGeometry(0.068, 0.34, 0.36));
  const leftStrap = new THREE.Mesh(strapGeo, titaniumMat);
  leftStrap.position.set(-0.145, 0.29, 0);
  leftStrap.rotation.z = -0.14;
  const rightStrap = new THREE.Mesh(strapGeo, titaniumMat);
  rightStrap.position.set(0.145, 0.29, 0);
  rightStrap.rotation.z = 0.14;
  torsoGroup.add(leftStrap, rightStrap);

  // Front Chest Hexagonal Arc Reactor Core
  const reactorBezelGeo = trackGeo(new THREE.CylinderGeometry(0.088, 0.098, 0.042, 6));
  reactorBezelGeo.rotateX(Math.PI / 2);
  const reactorBezelMesh = new THREE.Mesh(reactorBezelGeo, goldTrimMat);
  reactorBezelMesh.position.set(0, 0.3, 0.178);
  const reactorCoreGeo = trackGeo(new THREE.CylinderGeometry(0.054, 0.054, 0.048, 6));
  reactorCoreGeo.rotateX(Math.PI / 2);
  const reactorCoreMesh = new THREE.Mesh(reactorCoreGeo, energyMat);
  reactorCoreMesh.position.set(0, 0.3, 0.184);
  torsoGroup.add(reactorBezelMesh, reactorCoreMesh);

  // Rear Glowing Spinal Energy Conduit (key visual focal line in chase camera!)
  const spineRidgeGeo = trackGeo(new THREE.BoxGeometry(0.095, 0.36, 0.055));
  const spineRidgeMesh = new THREE.Mesh(spineRidgeGeo, titaniumMat);
  spineRidgeMesh.position.set(0, 0.24, -0.175);
  const spineConduitGeo = trackGeo(new THREE.BoxGeometry(0.04, 0.32, 0.062));
  const spineConduitMesh = new THREE.Mesh(spineConduitGeo, energyMat);
  spineConduitMesh.position.set(0, 0.24, -0.18);
  torsoGroup.add(spineRidgeMesh, spineConduitMesh);

  // Armored Neck Collar Guard
  const collarBaseGeo = trackGeo(new THREE.CylinderGeometry(0.165, 0.195, 0.075, 20));
  const collarBaseMesh = new THREE.Mesh(collarBaseGeo, titaniumMat);
  collarBaseMesh.position.set(0, 0.49, 0);
  const collarRimGeo = trackGeo(new THREE.TorusGeometry(0.155, 0.026, 10, 24));
  collarRimGeo.rotateX(Math.PI / 2);
  const collarRimMesh = new THREE.Mesh(collarRimGeo, goldTrimMat);
  collarRimMesh.position.set(0, 0.52, 0);
  torsoGroup.add(collarBaseMesh, collarRimMesh);

  // --- Sculpted Aerodynamic Helmet Head ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.69, 0);

  const helmetGeo = trackGeo(new THREE.SphereGeometry(0.225, 28, 22));
  const helmetMesh = new THREE.Mesh(helmetGeo, armorMat);
  helmetMesh.scale.set(0.96, 1.0, 1.12);
  headGroup.add(helmetMesh);

  // Recessed Titanium Brow & Chin Guard framing the Visor
  const browGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.055, 0.16));
  const browMesh = new THREE.Mesh(browGeo, titaniumMat);
  browMesh.position.set(0, 0.095, 0.145);
  browMesh.rotation.x = 0.22;
  const chinGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.07, 0.15));
  const chinMesh = new THREE.Mesh(chinGeo, titaniumMat);
  chinMesh.position.set(0, -0.115, 0.14);
  chinMesh.rotation.x = -0.18;
  headGroup.add(browMesh, chinMesh);

  // Panoramic Glowing Cyber-Optic HUD Visor
  const visorGeo = trackGeo(new THREE.CapsuleGeometry(0.078, 0.18, 8, 18));
  visorGeo.rotateZ(Math.PI / 2);
  const visorMesh = new THREE.Mesh(visorGeo, visorMat);
  visorMesh.position.set(0, 0.005, 0.165);
  visorMesh.scale.set(1.0, 1.05, 0.65);
  headGroup.add(visorMesh);

  // Dorsal Gold Fin Crest
  const crestGeo = trackGeo(new THREE.BoxGeometry(0.044, 0.075, 0.28));
  const crestMesh = new THREE.Mesh(crestGeo, goldTrimMat);
  crestMesh.position.set(0, 0.225, -0.01);
  crestMesh.rotation.x = -0.08;
  headGroup.add(crestMesh);

  // Rear Helmet Aero-Spoiler & Glowing Tail Light Bar (distinctive silhouette from behind!)
  const spoilerGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.055, 0.14));
  const spoilerMesh = new THREE.Mesh(spoilerGeo, titaniumMat);
  spoilerMesh.position.set(0, 0.125, -0.215);
  spoilerMesh.rotation.x = 0.28;
  const rearHeadLedGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.028, 0.04));
  const rearHeadLedMesh = new THREE.Mesh(rearHeadLedGeo, energyMat);
  rearHeadLedMesh.position.set(0, 0.06, -0.245);
  headGroup.add(spoilerMesh, rearHeadLedMesh);

  // Side Ear-Comm Pods + Swept Aero-Fins
  const earPodGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.045, 16));
  earPodGeo.rotateZ(Math.PI / 2);
  const earLedGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.052, 12));
  earLedGeo.rotateZ(Math.PI / 2);
  const finGeo = trackGeo(new THREE.BoxGeometry(0.025, 0.14, 0.075));

  const leftEarPod = new THREE.Mesh(earPodGeo, titaniumMat);
  leftEarPod.position.set(-0.215, 0, -0.01);
  const leftEarLed = new THREE.Mesh(earLedGeo, energyMat);
  leftEarLed.position.set(-0.22, 0, -0.01);
  const leftAntennaFin = new THREE.Mesh(finGeo, goldTrimMat);
  leftAntennaFin.position.set(-0.23, 0.105, -0.05);
  leftAntennaFin.rotation.x = -0.35;
  leftAntennaFin.rotation.z = 0.14;

  const rightEarPod = new THREE.Mesh(earPodGeo, titaniumMat);
  rightEarPod.position.set(0.215, 0, -0.01);
  const rightEarLed = new THREE.Mesh(earLedGeo, energyMat);
  rightEarLed.position.set(0.22, 0, -0.01);
  const rightAntennaFin = new THREE.Mesh(finGeo, goldTrimMat);
  rightAntennaFin.position.set(0.23, 0.105, -0.05);
  rightAntennaFin.rotation.x = -0.35;
  rightAntennaFin.rotation.z = -0.14;

  headGroup.add(
    leftEarPod,
    leftEarLed,
    leftAntennaFin,
    rightEarPod,
    rightEarLed,
    rightAntennaFin,
  );
  torsoGroup.add(headGroup);

  // --- Twin Vector-Jetpack with Articulated Aero-Winglets & Dual Plasma Exhaust ---
  const packCoreGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.29, 0.12));
  const packCoreMesh = new THREE.Mesh(packCoreGeo, titaniumMat);
  packCoreMesh.position.set(0, 0.25, -0.225);
  torsoGroup.add(packCoreMesh);

  const podGeo = trackGeo(new THREE.CapsuleGeometry(0.068, 0.21, 8, 14));
  const podGaugeGeo = trackGeo(new THREE.BoxGeometry(0.024, 0.14, 0.032));
  const nozzleGeo = trackGeo(new THREE.CylinderGeometry(0.046, 0.072, 0.105, 16));

  const leftPodGroup = new THREE.Group();
  leftPodGroup.position.set(-0.135, 0.24, -0.245);
  leftPodGroup.rotation.z = 0.1;
  const leftPodMesh = new THREE.Mesh(podGeo, armorMat);
  const leftPodGauge = new THREE.Mesh(podGaugeGeo, energyMat);
  leftPodGauge.position.set(-0.045, 0.01, -0.052);
  const leftNozzle = new THREE.Mesh(nozzleGeo, goldTrimMat);
  leftNozzle.position.set(0, -0.175, 0);
  leftPodGroup.add(leftPodMesh, leftPodGauge, leftNozzle);

  const rightPodGroup = new THREE.Group();
  rightPodGroup.position.set(0.135, 0.24, -0.245);
  rightPodGroup.rotation.z = -0.1;
  const rightPodMesh = new THREE.Mesh(podGeo, armorMat);
  const rightPodGauge = new THREE.Mesh(podGaugeGeo, energyMat);
  rightPodGauge.position.set(0.045, 0.01, -0.052);
  const rightNozzle = new THREE.Mesh(nozzleGeo, goldTrimMat);
  rightNozzle.position.set(0, -0.175, 0);
  rightPodGroup.add(rightPodMesh, rightPodGauge, rightNozzle);
  torsoGroup.add(leftPodGroup, rightPodGroup);

  // Articulated Mini Aero-Winglets mounted cleanly on the outer flanks of the jetpack pods
  const wingGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.09, 0.028));
  const wingTipGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.062, 0.032));

  const leftWingPivot = new THREE.Group();
  leftWingPivot.position.set(-0.195, 0.32, -0.245);
  const leftWingBlade = new THREE.Mesh(wingGeo, armorMat);
  leftWingBlade.position.set(-0.12, 0.015, -0.01);
  leftWingBlade.rotation.z = -0.24;
  const leftWingTip = new THREE.Mesh(wingTipGeo, goldTrimMat);
  leftWingTip.position.set(-0.235, 0.042, -0.01);
  leftWingTip.rotation.z = -0.32;
  leftWingPivot.add(leftWingBlade, leftWingTip);

  const rightWingPivot = new THREE.Group();
  rightWingPivot.position.set(0.195, 0.32, -0.245);
  const rightWingBlade = new THREE.Mesh(wingGeo, armorMat);
  rightWingBlade.position.set(0.12, 0.015, -0.01);
  rightWingBlade.rotation.z = 0.24;
  const rightWingTip = new THREE.Mesh(wingTipGeo, goldTrimMat);
  rightWingTip.position.set(0.235, 0.042, -0.01);
  rightWingTip.rotation.z = 0.32;
  rightWingPivot.add(rightWingBlade, rightWingTip);
  torsoGroup.add(leftWingPivot, rightWingPivot);

  // Dual Multi-Layer Thruster Plasma Flames (outer + bright inner plasma core per nozzle)
  const outerFlameGeo = trackGeo(new THREE.ConeGeometry(0.082, 0.44, 14));
  outerFlameGeo.rotateX(Math.PI);
  outerFlameGeo.translate(0, -0.22, 0);
  const innerFlameGeo = trackGeo(new THREE.ConeGeometry(0.042, 0.28, 12));
  innerFlameGeo.rotateX(Math.PI);
  innerFlameGeo.translate(0, -0.14, 0);

  const outerFlameMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );
  const innerFlameMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfef9c3,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    }),
  );

  const leftOuterFlame = new THREE.Mesh(outerFlameGeo, outerFlameMat);
  leftOuterFlame.position.set(0, -0.21, 0);
  const leftInnerFlame = new THREE.Mesh(innerFlameGeo, innerFlameMat);
  leftInnerFlame.position.set(0, -0.21, 0);
  leftPodGroup.add(leftOuterFlame, leftInnerFlame);

  const rightOuterFlame = new THREE.Mesh(outerFlameGeo, outerFlameMat);
  rightOuterFlame.position.set(0, -0.21, 0);
  const rightInnerFlame = new THREE.Mesh(innerFlameGeo, innerFlameMat);
  rightInnerFlame.position.set(0, -0.21, 0);
  rightPodGroup.add(rightOuterFlame, rightInnerFlame);

  const flameGroup = {
    setVisible: (visible: boolean) => {
      leftOuterFlame.visible = visible;
      leftInnerFlame.visible = visible;
      rightOuterFlame.visible = visible;
      rightInnerFlame.visible = visible;
    },
    setIntensity: (scaleY: number, isOverdrive: boolean) => {
      leftOuterFlame.scale.set(1, scaleY, 1);
      rightOuterFlame.scale.set(1, scaleY, 1);
      leftInnerFlame.scale.set(1, scaleY * 1.08, 1);
      rightInnerFlame.scale.set(1, scaleY * 1.08, 1);
      outerFlameMat.color.setHex(isOverdrive ? 0x38bdf8 : 0xf59e0b);
      innerFlameMat.color.setHex(isOverdrive ? 0xe0f2fe : 0xfef9c3);
    },
  };
  flameGroup.setVisible(false);

  // --- Articulated Arms (Beveled Pauldron -> Weave Bicep -> Elbow Guard -> Telemetry Gauntlet -> Combat Glove) ---
  const pauldronCapGeo = trackGeo(new THREE.BoxGeometry(0.165, 0.105, 0.21));
  const pauldronTrimGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.032, 0.22));
  const upperArmGeo = trackGeo(new THREE.CapsuleGeometry(0.062, 0.145, 8, 14));
  const elbowGeo = trackGeo(new THREE.BoxGeometry(0.095, 0.08, 0.095));
  const forearmGeo = trackGeo(new THREE.CapsuleGeometry(0.066, 0.14, 8, 14));
  const wristStripGeo = trackGeo(new THREE.BoxGeometry(0.026, 0.11, 0.092));
  const handGeo = trackGeo(new THREE.BoxGeometry(0.095, 0.1, 0.105));
  const knuckleGeo = trackGeo(new THREE.BoxGeometry(0.105, 0.035, 0.095));

  const buildArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.34, 0.4, 0);

    const pauldronCap = new THREE.Mesh(pauldronCapGeo, armorMat);
    pauldronCap.position.set(side * 0.02, 0.03, 0);
    pauldronCap.rotation.z = side * -0.26;
    const pauldronTrim = new THREE.Mesh(pauldronTrimGeo, goldTrimMat);
    pauldronTrim.position.set(side * 0.028, -0.018, 0);
    pauldronTrim.rotation.z = side * -0.26;

    const upperArmMesh = new THREE.Mesh(upperArmGeo, darkSuitMat);
    upperArmMesh.position.y = -0.115;

    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(0, -0.215, 0);

    const elbowMesh = new THREE.Mesh(elbowGeo, titaniumMat);
    elbowMesh.position.set(0, 0, -0.015);
    const forearmMesh = new THREE.Mesh(forearmGeo, armorMat);
    forearmMesh.position.y = -0.1;
    const wristStrip = new THREE.Mesh(wristStripGeo, energyMat);
    wristStrip.position.set(side * 0.048, -0.1, 0);
    const handMesh = new THREE.Mesh(handGeo, titaniumMat);
    handMesh.position.y = -0.22;
    const knuckleMesh = new THREE.Mesh(knuckleGeo, goldTrimMat);
    knuckleMesh.position.set(0, -0.23, 0.02);

    forearmPivot.add(elbowMesh, forearmMesh, wristStrip, handMesh, knuckleMesh);
    armPivot.add(pauldronCap, pauldronTrim, upperArmMesh, forearmPivot);
    torsoGroup.add(armPivot);
    return { armPivot, forearmPivot };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // --- Articulated Legs (Thigh + Plate -> Hex Knee Guard -> Shin Greave + Calf Vent -> Ankle-Pivoted Propulsion Boot) ---
  const thighGeo = trackGeo(new THREE.CapsuleGeometry(0.082, 0.15, 8, 16));
  const thighPlateGeo = trackGeo(new THREE.BoxGeometry(0.045, 0.18, 0.11));
  const kneeBaseGeo = trackGeo(new THREE.CylinderGeometry(0.072, 0.072, 0.048, 6));
  kneeBaseGeo.rotateX(Math.PI / 2);
  const kneeCapGeo = trackGeo(new THREE.BoxGeometry(0.088, 0.082, 0.04));
  const shinGeo = trackGeo(new THREE.CapsuleGeometry(0.074, 0.15, 8, 16));
  const calfVentGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.08, 0.045));
  const ankleCuffGeo = trackGeo(new THREE.CylinderGeometry(0.084, 0.088, 0.048, 14));
  const bootSoleGeo = trackGeo(new THREE.BoxGeometry(0.155, 0.055, 0.275));
  const bootUpperGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.082, 0.235));
  const bootToeGeo = trackGeo(new THREE.BoxGeometry(0.138, 0.065, 0.11));

  const buildLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.145, 0.44, 0);

    const thighMesh = new THREE.Mesh(thighGeo, darkSuitMat);
    thighMesh.position.y = -0.105;
    const thighPlate = new THREE.Mesh(thighPlateGeo, armorMat);
    thighPlate.position.set(side * 0.068, -0.1, 0.01);

    const shinPivot = new THREE.Group();
    shinPivot.position.set(0, -0.21, 0);

    const kneeBase = new THREE.Mesh(kneeBaseGeo, titaniumMat);
    kneeBase.position.set(0, 0, 0.062);
    const kneeCap = new THREE.Mesh(kneeCapGeo, armorMat);
    kneeCap.position.set(0, 0, 0.082);

    const shinMesh = new THREE.Mesh(shinGeo, armorMat);
    shinMesh.position.y = -0.105;
    const calfVent = new THREE.Mesh(calfVentGeo, energyMat);
    calfVent.position.set(0, -0.09, -0.065);

    const bootPivot = new THREE.Group();
    bootPivot.position.set(0, -0.2, 0);

    const ankleCuff = new THREE.Mesh(ankleCuffGeo, goldTrimMat);
    ankleCuff.position.set(0, 0.015, 0);
    const bootUpper = new THREE.Mesh(bootUpperGeo, titaniumMat);
    bootUpper.position.set(0, -0.02, 0.032);
    const bootToe = new THREE.Mesh(bootToeGeo, armorMat);
    bootToe.position.set(0, -0.025, 0.105);
    const bootSole = new THREE.Mesh(bootSoleGeo, titaniumMat);
    bootSole.position.set(0, -0.058, 0.038);

    bootPivot.add(ankleCuff, bootUpper, bootToe, bootSole);
    shinPivot.add(kneeBase, kneeCap, shinMesh, calfVent, bootPivot);
    legPivot.add(thighMesh, thighPlate, shinPivot);
    rigGroup.add(legPivot);
    return { legPivot, shinPivot, bootPivot };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // --- Ground Contact Shadow Disc (mounted in world scene below feet for accurate altitude depth cues) ---
  const contactShadowGeo = trackGeo(new THREE.CircleGeometry(0.62, 24));
  contactShadowGeo.rotateX(-Math.PI / 2);
  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: heroTex.contactShadowMap,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const contactShadowMesh = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  contactShadowMesh.renderOrder = 2;

  // --- Shield Aura (visible when Follower Shield is active) ---
  const shieldGeo = trackGeo(new THREE.SphereGeometry(0.98, 28, 22));
  const shieldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.85,
      transparent: true,
      opacity: 0.3,
      roughness: 0.08,
      depthWrite: false,
    }),
  );
  const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
  shieldMesh.position.y = 0.72;
  shieldMesh.visible = false;
  root.add(shieldMesh);

  // --- Dynamic 3D Gift Interaction Energy Ring ---
  const giftRingGeo = trackGeo(new THREE.TorusGeometry(0.76, 0.055, 12, 42));
  giftRingGeo.rotateX(Math.PI / 2);
  const giftRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }),
  );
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
    leftArmPivot: leftArm.armPivot,
    rightArmPivot: rightArm.armPivot,
    leftForearmPivot: leftArm.forearmPivot,
    rightForearmPivot: rightArm.forearmPivot,
    leftLegPivot: leftLeg.legPivot,
    rightLegPivot: rightLeg.legPivot,
    leftShinPivot: leftLeg.shinPivot,
    rightShinPivot: rightLeg.shinPivot,
    leftBootPivot: leftLeg.bootPivot,
    rightBootPivot: rightLeg.bootPivot,
    leftWingPivot,
    rightWingPivot,
    energyMat,
    visorMat,
    shieldMesh,
    giftRingMesh,
    giftRingMat,
    contactShadowMesh,
    contactShadowMat,
    flameGroup,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}

export const SpiralTowerCanvas3D = memo(function SpiralTowerCanvas3D() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = Math.max(180, container.clientWidth || 960);
    const height = Math.max(180, container.clientHeight || 600);
    const isMobileDevice =
      width < 768 ||
      (typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: isSoftwareGl,
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(
      isSoftwareGl
        ? 1
        : Math.min(window.devicePixelRatio || 1, isMobileDevice ? 1.5 : 1.75),
    );
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = false;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const skyBgColor = new THREE.Color(0x1e88e5);
    const fogColor = new THREE.Color(0x52b0f8);
    const lowSkyBg = new THREE.Color(0x1e88e5);
    const midSkyBg = new THREE.Color(0x1565c0);
    const highSkyBg = new THREE.Color(0x0f2d8a);
    const lowFog = new THREE.Color(0x58b4f9);
    const midFog = new THREE.Color(0x3b86eb);
    const highFog = new THREE.Color(0x2148c7);
    const lowSkyTint = new THREE.Color(0xffffff);
    const midSkyTint = new THREE.Color(0xdbeafe);
    const highSkyTint = new THREE.Color(0x93c5fd);

    scene.background = skyBgColor;
    // Crisp low fog density so platform colors and distant clouds stay vivid and contrast-rich
    const sceneFog = new THREE.FogExp2(fogColor.getHex(), 0.00105);
    scene.fog = sceneFog;

    const initialFov = width < height ? 62 : 52;
    const camera = new THREE.PerspectiveCamera(initialFov, width / height, 0.2, 650);
    camera.position.set(22, 6, 22);

    // Vibrant sunlit sky-to-ground lighting rig (high visual contrast without real-time shadow-pass GPU heat)
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.52);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x1e3a8a, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff8e7, 1.65);
    keyLight.position.set(24, 42, 18);
    scene.add(keyLight);
    scene.add(keyLight.target);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.88);
    rimLight.position.set(-22, 18, -20);
    scene.add(rimLight);
    scene.add(rimLight.target);

    const maxAniso = isSoftwareGl
      ? 1
      : Math.min(isMobileDevice ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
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
    const maxTowerY = Math.max(580, (steps[steps.length - 1]?.y ?? 680) + 30);
    const cloudClusterCount = 96;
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
        : 40 + ((c - 18) / (cloudClusterCount - 18)) * (maxTowerY - 40);

      const angle = isLowWelcomeCloud ? 0.08 + c * 0.42 : c * 2.39996;
      const placeInside = !isLowWelcomeCloud && c % 4 === 0 && cy < maxTowerY - 50;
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

        if (cy > maxTowerY * 0.72) {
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

    // --- 4. Sliding-Window 64-Instance PBR Floating Platforms (Crisp metallic-edged slate until stepped on -> vivid distinct jewel color) ---
    const stepGeo = new THREE.BoxGeometry(1, 1, 1);
    const stepMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: texPack.platform.map,
      normalMap: texPack.platform.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: texPack.platform.roughnessMap,
      roughness: 0.42,
      metalness: 0.14,
    });
    const stepsInstanced = new THREE.InstancedMesh(stepGeo, stepMat, STEP_WINDOW_SIZE);
    stepsInstanced.castShadow = false;
    stepsInstanced.receiveShadow = false;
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
      roughness: 0.44,
      metalness: 0.18,
    });
    const summitDeckMesh = new THREE.Mesh(summitDeckGeo, summitDeckMat);
    summitDeckMesh.position.y = -summitStep.thickness * 0.5;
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
    summitNumberMesh.renderOrder = 1;
    summitCrownGroup.add(summitNumberMesh);
    summitCrownGroup.visible = storeState.currentStep >= Math.max(1, steps.length - STEP_WINDOW_SIZE - 8);
    scene.add(summitCrownGroup);

    // Pooled On-Platform Step Number Decals written directly on TOP of every visible platform (1..2000)
    // Orientation: rotated flat in XZ with text upright when viewed from behind looking forward (+Z local)
    const stepNumberGeo = new THREE.PlaneGeometry(1, 1);
    stepNumberGeo.rotateX(-Math.PI / 2);
    stepNumberGeo.rotateY(Math.PI);

    const stepNumberTextureCache = new Map<number, THREE.CanvasTexture>();
    const getOrCreateStepNumberTexture = (
      stepNumber: number,
      isSummit: boolean,
      budgetRef?: { remaining: number },
    ): THREE.CanvasTexture | null => {
      const existing = stepNumberTextureCache.get(stepNumber);
      if (existing) {
        // Refresh LRU order
        stepNumberTextureCache.delete(stepNumber);
        stepNumberTextureCache.set(stepNumber, existing);
        return existing;
      }
      if (budgetRef) {
        if (budgetRef.remaining <= 0) return null;
        budgetRef.remaining -= 1;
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
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const mesh = new THREE.Mesh(stepNumberGeo, material);
      mesh.visible = false;
      mesh.renderOrder = 1;
      scene.add(mesh);
      stepNumberPool.push({ mesh, material, assignedStep: -1 });
    }

    let numberPoolHasPendingBackfill = false;
    const syncPlatformNumberPool = (
      startStepNumber: number,
      focusStepNumber: number,
      generationBudget = STEP_NUMBER_POOL_SIZE,
    ) => {
      const startIdx = Math.max(0, startStepNumber - 1);
      const budget = { remaining: generationBudget };
      let missingAny = false;

      // Build slot order sorted closest to focusStepNumber so the player's current & upcoming platforms always render first
      const orderedSlots: number[] = [];
      for (let slot = 0; slot < stepNumberPool.length; slot++) {
        orderedSlots.push(slot);
      }
      orderedSlots.sort((a, b) => {
        const distA = Math.abs(startIdx + 1 + a - focusStepNumber);
        const distB = Math.abs(startIdx + 1 + b - focusStepNumber);
        return distA - distB;
      });

      for (let k = 0; k < orderedSlots.length; k++) {
        const slot = orderedSlots[k];
        const entry = stepNumberPool[slot];
        const stepIdx = startIdx + slot;
        const s = steps[stepIdx];
        if (!s || s.isSummit) {
          entry.mesh.visible = false;
          entry.assignedStep = -1;
          continue;
        }
        if (entry.assignedStep !== s.stepNumber) {
          const tex = getOrCreateStepNumberTexture(s.stepNumber, s.isSummit, budget);
          if (!tex) {
            entry.mesh.visible = false;
            entry.assignedStep = -1;
            missingAny = true;
            continue;
          }
          entry.assignedStep = s.stepNumber;
          entry.material.map = tex;
          entry.material.needsUpdate = true;
        }
        entry.mesh.visible = true;
        const decalSpan = Math.min(s.width * 0.56, s.depth * 0.78);
        entry.mesh.position.set(s.x, s.y + 0.016, s.z);
        entry.mesh.rotation.set(0, s.rotationY, 0);
        entry.mesh.scale.set(decalSpan, 1, decalSpan);
      }
      numberPoolHasPendingBackfill = missingAny;
    };
    syncPlatformNumberPool(currentWindowStartStep, storeState.currentStep, 6);

    // Sculpted Hero 3D Character + Ground Contact Shadow Disc
    const hero = buildHeroCharacterGroup(texPack.hero);
    scene.add(hero.root);
    scene.add(hero.contactShadowMesh);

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
      if (useSpiralTowerStore.getState().liveGateBlocked) return;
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
    let smoothViewYaw = getStepTangentYaw(steps, storeState.currentStep);
    let smoothRadialAngle = steps[Math.max(0, storeState.currentStep - 1)].angleRad;
    let victorySpinAngle = 0;

    let lastTimeMs = performance.now();
    let walkCyclePhase = 0;
    let prevWalkStrideCount = 0;
    let prevCharX = storeState.character.x;
    let prevCharZ = storeState.character.z;
    let prevCharYaw = storeState.character.rotationY;
    let prevStepNum = storeState.currentStep;
    let prevVisitedCount = storeState.visitedSteps.length;
    let prevVisitedStepsRef = storeState.visitedSteps;
    let prevMatchState = storeState.matchState;
    let prevCountdownSec = storeState.countdownDisplaySec;
    let prevBannerQueueId: string | null = storeState.lastBannerGift?.queueId ?? null;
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

    const onVisibilityChange = () => {
      if (!document.hidden) {
        lastTimeMs = performance.now();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const tick = () => {
      if (disposed) return;
      if (!isSoftwareGl && typeof document !== 'undefined' && document.hidden) {
        frameId = window.setTimeout(tick, 250);
        return;
      }
      const nowMs = performance.now();
      const rawDt = Math.max(0.001, Math.min((nowMs - lastTimeMs) / 1000, 0.25));
      lastTimeMs = nowMs;

      let shouldThrottleMobile = false;
      try {
      // 1. Advance physics in safe sub-steps <= 0.025s with at most ONE React HUD commit per frame
      const store = useSpiralTowerStore.getState();
      store.tickSimulationFrame(rawDt);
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
        clearAllHeldInputs();
        spawnParticles(char.x, char.y + 1.2, char.z, 26, 0xfbbf24, 5.4);
        towerAudio.playVictory();
      }
      prevMatchState = updated.matchState;

      // 2. Update Hero 3D Transform, Ground Contact Shadow & Physics-Reactive Animation
      hero.root.position.set(char.x, char.y, char.z);
      hero.root.rotation.y = char.rotationY;

      const groundShadow = resolveHeroGroundShadowState(
        char.x,
        char.y,
        char.z,
        char.currentStep,
        updated.steps,
      );
      hero.contactShadowMesh.visible = groundShadow.visible;
      if (groundShadow.visible) {
        hero.contactShadowMesh.position.set(char.x, groundShadow.shadowY + 0.012, char.z);
        hero.contactShadowMesh.scale.setScalar(groundShadow.scale);
        hero.contactShadowMat.opacity = groundShadow.opacity;
      }

      const hasThruster = updated.activeEffects.some(
        (e) =>
          e.effectType === 'foguete' ||
          e.effectType === 'turbo' ||
          e.effectType === 'superpulo',
      );
      hero.shieldMesh.visible = false;

      // Sync armor spinal conduit & visor energy glow to active combat state (Hero=Emerald, Villain=Rose, Climb=Cyan)
      if (char.flightActive) {
        hero.energyMat.emissive.setHex(char.pushDirection === 1 ? 0x10b981 : 0xf43f5e);
        hero.energyMat.emissiveIntensity = 1.65 + Math.sin(nowMs * 0.02) * 0.3;
      } else {
        hero.energyMat.emissive.setHex(0x0ea5e9);
        hero.energyMat.emissiveIntensity = 1.25;
      }

      // Dynamic 3D Gift Interaction Energy Ring during Hero boosts or Villain shoves
      if (char.flightActive) {
        hero.giftRingMesh.visible = true;
        hero.giftRingMat.color.setHex(char.pushDirection === 1 ? 0x10b981 : 0xf43f5e);
        const ringPulse = 1 + Math.sin(nowMs * 0.018) * 0.24;
        hero.giftRingMesh.scale.setScalar(ringPulse);
        hero.giftRingMesh.position.y = 0.25 + Math.abs(Math.sin(nowMs * 0.014)) * 0.65;
        hero.giftRingMat.opacity = 0.78;
      } else {
        hero.giftRingMesh.visible = false;
      }

      const jetActive =
        hasThruster || (char.flightActive && char.pushDirection === 1) || char.isSomersaultJump;
      hero.flameGroup.setVisible(jetActive);
      if (jetActive) {
        const overdrive = Boolean(char.flightActive && char.pushDirection === 1) || char.isSomersaultJump;
        const flicker = (overdrive ? 1.22 : 0.95) + Math.sin(nowMs * 0.045) * 0.24;
        hero.flameGroup.setIntensity(flicker, overdrive);
      }

      // Sync stride cycle strictly to actual distance traveled so feet never skate & footsteps stay synced
      const distMoved = Math.hypot(char.x - prevCharX, char.z - prevCharZ);
      prevCharX = char.x;
      prevCharZ = char.z;
      const horizSpeed = Math.hypot(char.vx, char.vz);

      // Compute yaw angular turn rate for realistic cornering bank lean
      let yawDelta = ((char.rotationY - prevCharYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
      prevCharYaw = char.rotationY;
      const turnRate = Math.max(-6, Math.min(6, yawDelta / Math.max(0.008, dt)));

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

      // Compute target limb rotations (shoulders, elbows, hips, knees, ankles, torso twist, wing flare, head look)
      let targetLeftLegX = 0;
      let targetRightLegX = 0;
      let targetLeftShinX = 0.08;
      let targetRightShinX = 0.08;
      let targetLeftBootX = 0;
      let targetRightBootX = 0;
      let targetLeftArmX = 0;
      let targetRightArmX = 0;
      let targetLeftArmZ = 0.08;
      let targetRightArmZ = -0.08;
      let targetLeftForearmX = -0.22;
      let targetRightForearmX = -0.22;
      let targetTorsoTwistY = 0;
      let targetHeadPitchX = 0;
      let targetHeadYawY = 0;
      let targetBodyY = 0;
      let targetTiltX = 0;
      let targetTiltZ = 0;
      let targetWingFlare = 0;
      let targetScaleX = 1;
      let targetScaleY = 1;

      if (char.animState === 'victory') {
        const bounce = Math.abs(Math.sin(nowMs * 0.008));
        targetBodyY = bounce * 0.42;
        victorySpinAngle += dt * 3.0;
        hero.root.rotation.y = char.rotationY + victorySpinAngle;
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
        targetWingFlare = 0.42;
      } else {
        victorySpinAngle = 0;
      }
      if (char.animState === 'victory') {
        // Handled above
      } else if (char.animState === 'pushed_forward') {
        if (char.airAnimStyle === 'helicopter') {
          // Helicopter Rotor Spin while propelled forward: arms outstretched horizontally like rotor blades
          const rotorBob = Math.sin(nowMs * 0.03);
          targetTiltX = 0.14;
          targetLeftArmX = 0;
          targetRightArmX = 0;
          targetLeftArmZ = 1.48;
          targetRightArmZ = -1.48;
          targetLeftForearmX = -0.08;
          targetRightForearmX = -0.08;
          targetLeftLegX = -0.18 + rotorBob * 0.12;
          targetRightLegX = -0.18 - rotorBob * 0.12;
          targetLeftShinX = 0.34;
          targetRightShinX = 0.34;
          targetLeftBootX = 0.25;
          targetRightBootX = 0.25;
          targetWingFlare = 0.56;
          targetScaleX = 0.96;
          targetScaleY = 1.06;
        } else {
          // Physically pushed/propelled forward up the spiral: jet-powered athletic sprint & flared aero-winglets
          const stride = Math.sin(nowMs * 0.022);
          targetTiltX = 0.36;
          targetLeftArmX = 0.72 + stride * 0.42;
          targetRightArmX = 0.72 - stride * 0.42;
          targetLeftForearmX = -0.75;
          targetRightForearmX = -0.75;
          targetLeftLegX = stride * 0.82;
          targetRightLegX = -stride * 0.82;
          targetLeftShinX = Math.max(0.15, -stride * 0.85);
          targetRightShinX = Math.max(0.15, stride * 0.85);
          targetLeftBootX = 0.32;
          targetRightBootX = 0.32;
          targetTorsoTwistY = -stride * 0.18;
          targetHeadPitchX = -0.18;
          targetWingFlare = 0.48;
          targetScaleX = 0.95;
          targetScaleY = 1.07;
        }
      } else if (char.animState === 'pushed_back') {
        // Physically shoved backward down the spiral: knocked-back lean, flailing balance arms, bent knees
        const flail = Math.sin(nowMs * 0.026);
        targetTiltX = -0.42;
        targetTiltZ = Math.cos(nowMs * 0.018) * 0.22;
        targetLeftArmX = -1.55 + flail * 0.65;
        targetRightArmX = -1.35 - flail * 0.65;
        targetLeftForearmX = -0.55;
        targetRightForearmX = -0.55;
        targetLeftLegX = -0.52 + flail * 0.5;
        targetRightLegX = -0.52 - flail * 0.5;
        targetLeftShinX = 0.68;
        targetRightShinX = 0.68;
        targetLeftBootX = -0.25;
        targetRightBootX = -0.25;
        targetWingFlare = -0.15;
        targetScaleX = 1.05;
        targetScaleY = 0.94;
      } else if (!char.grounded) {
        if (char.airAnimStyle === 'helicopter') {
          // Helicopter Spin Pose ("Giro Helicóptero no próprio eixo"):
          // Arms extended horizontally at 90 degrees like helicopter blades while spinning around the vertical Y axis
          const flipT = Math.max(
            0,
            Math.min(1, char.jumpElapsedSec / Math.max(0.45, char.jumpDurationSec || 0.54)),
          );
          const rotorPulse = Math.sin(flipT * Math.PI);
          targetLeftArmX = 0;
          targetRightArmX = 0;
          targetLeftArmZ = 1.48;
          targetRightArmZ = -1.48;
          targetLeftForearmX = -0.05;
          targetRightForearmX = -0.05;
          targetLeftLegX = -0.22 * rotorPulse;
          targetRightLegX = -0.22 * rotorPulse;
          targetLeftShinX = 0.38 * rotorPulse + 0.1;
          targetRightShinX = 0.38 * rotorPulse + 0.1;
          targetLeftBootX = 0.28 * rotorPulse;
          targetRightBootX = 0.28 * rotorPulse;
          targetHeadPitchX = -0.08 * rotorPulse;
          targetWingFlare = 0.55 * rotorPulse + 0.15;
          targetScaleX = 1 - rotorPulse * 0.04;
          targetScaleY = 1 + rotorPulse * 0.06;
          targetTiltX = 0.08 * rotorPulse;
        } else if (char.isSomersaultJump) {
          // Acrobatic 360° Somersault ("Mortal") pose: tight tuck at apex, flared wings, pointed toes
          const flipT = Math.max(
            0,
            Math.min(1, char.jumpElapsedSec / Math.max(0.45, char.jumpDurationSec || 0.54)),
          );
          const tuckPhase = Math.sin(flipT * Math.PI);
          targetLeftLegX = -1.38 * tuckPhase;
          targetRightLegX = -1.38 * tuckPhase;
          targetLeftShinX = 1.44 * tuckPhase + 0.12;
          targetRightShinX = 1.44 * tuckPhase + 0.12;
          targetLeftBootX = 0.38 * tuckPhase;
          targetRightBootX = 0.38 * tuckPhase;
          targetLeftArmX = -1.2 * tuckPhase - 0.25;
          targetRightArmX = -1.2 * tuckPhase - 0.25;
          targetLeftForearmX = -1.28 * tuckPhase - 0.2;
          targetRightForearmX = -1.28 * tuckPhase - 0.2;
          targetHeadPitchX = 0.34 * tuckPhase;
          targetWingFlare = 0.45 * tuckPhase;
          targetScaleX = 1 + tuckPhase * 0.05;
          targetScaleY = 1 - tuckPhase * 0.07;
          targetTiltX = 0;
        } else {
          // Vertical / falling jump: dynamic air stretch on rise, brace on fall
          const airBlend = Math.max(-1, Math.min(1, char.vy / 8.5));
          targetScaleX = 1 - Math.max(0, airBlend) * 0.07;
          targetScaleY = 1 + Math.max(0, airBlend) * 0.11;
          targetLeftArmX = -1.35 - airBlend * 0.45;
          targetRightArmX = -1.05 + airBlend * 0.35;
          targetLeftArmZ = 0.22;
          targetRightArmZ = -0.22;
          targetLeftForearmX = -0.55;
          targetRightForearmX = -0.55;
          targetLeftLegX = 0.42 * airBlend - 0.2;
          targetRightLegX = -0.35 * airBlend - 0.15;
          targetLeftShinX = 0.48;
          targetRightShinX = 0.58;
          targetLeftBootX = airBlend > 0 ? 0.3 : -0.15;
          targetRightBootX = airBlend > 0 ? 0.25 : -0.1;
          targetWingFlare = 0.28;
          targetTiltX = Math.min(0.16, horizSpeed * 0.025);
        }
      } else if (char.animState === 'land') {
        // Cushioned athletic parkour knee-absorption squash on touchdown
        targetScaleX = 1.09;
        targetScaleY = 0.87;
        targetBodyY = -0.075;
        targetLeftLegX = -0.5;
        targetRightLegX = -0.5;
        targetLeftShinX = 0.92;
        targetRightShinX = 0.92;
        targetLeftBootX = -0.36;
        targetRightBootX = -0.36;
        targetLeftArmX = 0.38;
        targetRightArmX = 0.38;
        targetLeftArmZ = 0.16;
        targetRightArmZ = -0.16;
        targetLeftForearmX = -0.72;
        targetRightForearmX = -0.72;
        targetTiltX = 0.18;
        targetWingFlare = 0.12;
      } else if (char.animState === 'slip') {
        targetTiltZ = Math.sin(nowMs * 0.018) * 0.28;
        targetLeftArmX = -1.1;
        targetRightArmX = 1.1;
        targetLeftArmZ = 0.32;
        targetRightArmZ = -0.32;
      } else if (horizSpeed > 0.15) {
        // Athletic parkour walk/run cycle with heel-toe ankle articulation, knee drive & corner banking
        const strideIntensity = Math.min(1, horizSpeed / 5.4);
        const swing = Math.sin(walkCyclePhase);
        const cosSwing = Math.cos(walkCyclePhase);
        const amp = 0.38 + strideIntensity * 0.56;

        targetLeftLegX = swing * amp;
        targetRightLegX = -swing * amp;
        targetLeftShinX = 0.14 + Math.max(0, -cosSwing) * amp * 0.96 + Math.max(0, swing) * 0.22;
        targetRightShinX = 0.14 + Math.max(0, cosSwing) * amp * 0.96 + Math.max(0, -swing) * 0.22;
        targetLeftBootX = -swing * 0.26 * strideIntensity;
        targetRightBootX = swing * 0.26 * strideIntensity;

        targetLeftArmX = -swing * amp * 0.85;
        targetRightArmX = swing * amp * 0.85;
        targetLeftArmZ = 0.09 + strideIntensity * 0.06;
        targetRightArmZ = -0.09 - strideIntensity * 0.06;
        targetLeftForearmX = -0.3 - strideIntensity * 0.48 - Math.max(0, swing) * 0.35;
        targetRightForearmX = -0.3 - strideIntensity * 0.48 - Math.max(0, -swing) * 0.35;

        targetTorsoTwistY = -swing * 0.18 * strideIntensity;
        targetTiltZ = cosSwing * 0.035 * strideIntensity - turnRate * 0.038;
        targetBodyY = Math.abs(Math.sin(walkCyclePhase)) * 0.056 * strideIntensity;
        targetTiltX = strideIntensity * 0.15;
        targetHeadPitchX = -strideIntensity * 0.07;
        targetHeadYawY = turnRate * 0.045;
        targetWingFlare = strideIntensity * 0.16;
      } else {
        // Alert athletic idle stance with subtle breathing & visor scan look
        const breath = Math.sin(nowMs * 0.0032);
        const lookWave = Math.sin(nowMs * 0.0014);
        targetLeftArmX = breath * 0.045;
        targetRightArmX = -breath * 0.045;
        targetLeftForearmX = -0.24 - breath * 0.04;
        targetRightForearmX = -0.24 - breath * 0.04;
        targetLeftShinX = 0.08;
        targetRightShinX = 0.08;
        targetLeftBootX = -0.04;
        targetRightBootX = -0.04;
        targetBodyY = 0.006 + breath * 0.008;
        targetHeadYawY = lookWave * 0.14;
        targetHeadPitchX = breath * 0.03;
      }

      const limbLambda = 19.0;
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
      hero.leftBootPivot.rotation.x = THREE.MathUtils.damp(
        hero.leftBootPivot.rotation.x,
        targetLeftBootX,
        limbLambda,
        dt,
      );
      hero.rightBootPivot.rotation.x = THREE.MathUtils.damp(
        hero.rightBootPivot.rotation.x,
        targetRightBootX,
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
      hero.leftWingPivot.rotation.z = THREE.MathUtils.damp(
        hero.leftWingPivot.rotation.z,
        -targetWingFlare,
        12.0,
        dt,
      );
      hero.rightWingPivot.rotation.z = THREE.MathUtils.damp(
        hero.rightWingPivot.rotation.z,
        targetWingFlare,
        12.0,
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

      // Alternating Aerial Rotations:
      // Cycle 1 ('jump_fly'): 360° Somersault ("Mortal") spin around X axis during a somersault jump
      // Cycle 2 ('helicopter'): 720° Helicopter spin around vertical Y axis on own axis!
      const twoPi = Math.PI * 2;
      if (!char.grounded && char.airAnimStyle === 'helicopter') {
        const rawFlip = Math.max(
          0,
          Math.min(1, char.jumpElapsedSec / Math.max(0.45, char.jumpDurationSec || 0.54)),
        );
        const easedHeli =
          rawFlip < 0.5
            ? 2 * rawFlip * rawFlip
            : 1 - Math.pow(-2 * rawFlip + 2, 2) / 2;
        hero.spinPivot.rotation.y = easedHeli * Math.PI * 4;
        hero.spinPivot.rotation.x = THREE.MathUtils.damp(hero.spinPivot.rotation.x, 0, 22.0, dt);
      } else if (!char.grounded && !char.flightActive && char.isSomersaultJump) {
        const rawFlip = Math.max(
          0,
          Math.min(1, char.jumpElapsedSec / Math.max(0.45, char.jumpDurationSec || 0.54)),
        );
        const easedFlip =
          rawFlip < 0.5
            ? 2 * rawFlip * rawFlip
            : 1 - Math.pow(-2 * rawFlip + 2, 2) / 2;
        hero.spinPivot.rotation.x = char.somersaultDir * easedFlip * Math.PI * 2;
        let wrappedY = ((hero.spinPivot.rotation.y + Math.PI) % twoPi);
        if (wrappedY < 0) wrappedY += twoPi;
        wrappedY -= Math.PI;
        hero.spinPivot.rotation.y =
          Math.abs(wrappedY) < 0.08 ? 0 : THREE.MathUtils.damp(wrappedY, 0, 22.0, dt);
      } else {
        let wrappedSpinX = ((hero.spinPivot.rotation.x + Math.PI) % twoPi);
        if (wrappedSpinX < 0) wrappedSpinX += twoPi;
        wrappedSpinX -= Math.PI;
        if (Math.abs(wrappedSpinX) < 0.08) {
          hero.spinPivot.rotation.x = 0;
        } else {
          hero.spinPivot.rotation.x = THREE.MathUtils.damp(wrappedSpinX, 0, 22.0, dt);
        }

        let wrappedSpinY = ((hero.spinPivot.rotation.y + Math.PI) % twoPi);
        if (wrappedSpinY < 0) wrappedSpinY += twoPi;
        wrappedSpinY -= Math.PI;
        if (Math.abs(wrappedSpinY) < 0.08) {
          hero.spinPivot.rotation.y = 0;
        } else {
          hero.spinPivot.rotation.y = THREE.MathUtils.damp(wrappedSpinY, 0, 22.0, dt);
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
        syncPlatformNumberPool(
          minVisibleStep,
          char.currentStep,
          MAX_NEW_STEP_TEXTURES_PER_FRAME,
        );
      } else {
        if (numberPoolHasPendingBackfill) {
          syncPlatformNumberPool(
            minVisibleStep,
            char.currentStep,
            MAX_NEW_STEP_TEXTURES_PER_FRAME,
          );
        }
        if (colorDirty || needsFullWindowColorRefresh) {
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

      const altRatio = Math.max(0, Math.min(1, char.y / Math.max(520, summitStep.y * 0.92)));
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

      // 6. Strictly Constant-Distance Follow Camera — anchored directly to character's live cylindrical coordinates
      // Eliminates any lag or drift as the character climbs higher or travels farther around the 28m spiral.
      const exactRadialAngle = Math.atan2(char.z, char.x);
      const exactTangentYaw = Math.atan2(-Math.sin(exactRadialAngle), Math.cos(exactRadialAngle));

      if (!cameraInitialized) {
        smoothViewYaw = exactTangentYaw;
        smoothRadialAngle = exactRadialAngle;
        cameraInitialized = true;
      } else {
        smoothViewYaw = exactTangentYaw;
        smoothRadialAngle = exactRadialAngle;
      }

      const isPortraitCam = camera.aspect < 1;
      const camDist = isPortraitCam ? 9.8 : 9.6;
      const camHeight = isPortraitCam ? 5.2 : 4.8;
      const lookAtHeight = isPortraitCam ? 3.5 : 3.2;
      const lookAheadDist = isPortraitCam ? 4.4 : 4.6;
      const outwardDist = isPortraitCam ? 2.6 : 2.7;

      const outwardX = Math.cos(smoothRadialAngle) * outwardDist;
      const outwardZ = Math.sin(smoothRadialAngle) * outwardDist;

      _camTargetPos.set(
        char.x - Math.sin(smoothViewYaw) * camDist + outwardX,
        char.y + camHeight,
        char.z - Math.cos(smoothViewYaw) * camDist + outwardZ,
      );
      _camLookAt.set(
        char.x + Math.sin(smoothViewYaw) * lookAheadDist,
        char.y + lookAtHeight,
        char.z + Math.cos(smoothViewYaw) * lookAheadDist,
      );

      // Lock camera position strictly to the fixed-distance offset from (char.x, char.y, char.z)
      camera.position.copy(_camTargetPos);
      _curLookAt.copy(_camLookAt);
      camera.lookAt(_curLookAt);
      canvasEl.dataset.cameraDistance = camera.position
        .distanceTo(hero.root.position)
        .toFixed(3);

      keyLight.position.set(char.x + 22, char.y + 36, char.z + 16);
      keyLight.target.position.set(char.x, char.y, char.z);
      keyLight.target.updateMatrixWorld();

      rimLight.position.set(char.x - 22, char.y + 20, char.z - 20);
      rimLight.target.position.set(char.x, char.y, char.z);
      rimLight.target.updateMatrixWorld();

      renderer.render(scene, camera);

      shouldThrottleMobile =
        isMobileDevice &&
        updated.matchState !== 'VITORIA' &&
        char.grounded &&
        !char.flightActive &&
        !anyParticleChanged &&
        !updated.autoPlayEnabled &&
        updated.manualInput.moveX === 0 &&
        updated.manualInput.moveZ === 0 &&
        horizSpeed < 0.05;
      } catch (frameError) {
        console.error('[SpiralTowerCanvas3D] Frame tick error:', frameError);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else if (shouldThrottleMobile) {
        frameId = window.setTimeout(() => {
          if (!disposed) {
            frameId = window.requestAnimationFrame(tick);
          }
        }, 50);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    frameId = window.requestAnimationFrame(tick);

    const handleViewportResize = () => {
      if (disposed) return;
      const w = Math.max(180, Math.floor(container.clientWidth || 320));
      const h = Math.max(180, Math.floor(container.clientHeight || 560));
      const mobileNow =
        w < 768 ||
        (typeof window.matchMedia === 'function' &&
          window.matchMedia('(pointer: coarse)').matches);
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, mobileNow ? 1.5 : 1.75),
      );
      camera.fov = w < h ? 62 : 52;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.render(scene, camera);
    };

    const resizeObserver = new ResizeObserver((entries) => {
      if (disposed) return;
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(180, Math.floor(entry.contentRect.width));
      const h = Math.max(180, Math.floor(entry.contentRect.height));
      camera.fov = w < h ? 62 : 52;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.render(scene, camera);
    });
    resizeObserver.observe(container);
    window.addEventListener('orientationchange', handleViewportResize);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keydown', unlockAudioOnGesture);
      window.removeEventListener('pointerdown', unlockAudioOnGesture);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearAllHeldInputs);
      window.removeEventListener('orientationchange', handleViewportResize);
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
      hero.dispose();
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
      aria-label="Cena 3D da Torre Espiral com 2.000 plataformas flutuantes"
    />
  );
});

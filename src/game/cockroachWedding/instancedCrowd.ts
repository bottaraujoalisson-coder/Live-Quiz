import * as THREE from 'three';
import { PARTY_CONFIG } from './partyConfig';
import type { ProceduralTextureSet } from './proceduralTextures';
import type { AccessoryId, OutfitId, PartyGuest } from './types';

const MAX_INSTANCES = PARTY_CONFIG.MAX_GUESTS_HARD_CAP + 24;

interface TaggedGeoPart {
  geo: THREE.BufferGeometry;
  partId: number;
  matrix?: THREE.Matrix4;
}

/**
 * Mescla várias geometrias em um único BufferGeometry não-indexado com atributo `aPart`
 * (0 = pernas/calçados, 1 = torso/roupa, 2 = braço esq., 3 = braço dir.,
 *  4 = cabeça/chapéus/óculos, 5 = antenas, 6 = olhos, 7 = boca).
 * Permite animar 500 baratas + 13 roupas + 12 acessórios 100% no vertex shader da GPU!
 */
function mergeTaggedGeometries(parts: readonly TaggedGeoPart[]): THREE.BufferGeometry {
  const expanded: {
    pos: Float32Array;
    norm: Float32Array;
    uv: Float32Array;
    count: number;
    partId: number;
  }[] = [];

  let totalVerts = 0;

  for (const item of parts) {
    const raw = item.geo.index ? item.geo.toNonIndexed() : item.geo.clone();
    if (item.matrix) {
      raw.applyMatrix4(item.matrix);
    }
    if (!raw.getAttribute('normal')) {
      raw.computeVertexNormals();
    }
    const posAttr = raw.getAttribute('position');
    const normAttr = raw.getAttribute('normal');
    const uvAttr = raw.getAttribute('uv');
    const count = posAttr.count;

    const pos = new Float32Array(count * 3);
    const norm = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);

    for (let i = 0; i < count; i += 1) {
      pos[i * 3] = posAttr.getX(i);
      pos[i * 3 + 1] = posAttr.getY(i);
      pos[i * 3 + 2] = posAttr.getZ(i);

      norm[i * 3] = normAttr.getX(i);
      norm[i * 3 + 1] = normAttr.getY(i);
      norm[i * 3 + 2] = normAttr.getZ(i);

      if (uvAttr) {
        uv[i * 2] = uvAttr.getX(i);
        uv[i * 2 + 1] = uvAttr.getY(i);
      }
    }

    expanded.push({ pos, norm, uv, count, partId: item.partId });
    totalVerts += count;
    raw.dispose();
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const partIds = new Float32Array(totalVerts);

  let offset = 0;
  for (const chunk of expanded) {
    positions.set(chunk.pos, offset * 3);
    normals.set(chunk.norm, offset * 3);
    uvs.set(chunk.uv, offset * 2);
    partIds.fill(chunk.partId, offset, offset + chunk.count);
    offset += chunk.count;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setAttribute('aPart', new THREE.BufferAttribute(partIds, 1));
  merged.computeBoundingSphere();
  return merged;
}

function makeTransform(
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
  return m;
}

interface CrowdShaderUniforms {
  uTime: { value: number };
  uBeatPulse: { value: number };
  uBeatPhase: { value: number };
  uDanceEnergy: { value: number };
  uWaveAngle: { value: number };
  uWaveStrength: { value: number };
}

/**
 * Injeta animação procedural de dança, onda ("ola"), caminhada, piscar de olhos,
 * balanço de antenas e fala diretamente no vertex shader de um MeshStandardMaterial.
 */
function attachCrowdDanceShader(
  material: THREE.MeshStandardMaterial,
  uniforms: CrowdShaderUniforms,
  cacheKey: string,
): void {
  material.customProgramCacheKey = () => `crowd_dance_v1_${cacheKey}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uBeatPulse = uniforms.uBeatPulse;
    shader.uniforms.uBeatPhase = uniforms.uBeatPhase;
    shader.uniforms.uDanceEnergy = uniforms.uDanceEnergy;
    shader.uniforms.uWaveAngle = uniforms.uWaveAngle;
    shader.uniforms.uWaveStrength = uniforms.uWaveStrength;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      attribute float aPart;
      attribute vec4 aAnim; // x: phase, y: style (0..3), z: jumpArc (0..1), w: >0 walkFactor | <0 talkIntensity
      attribute vec4 aMeta; // x: radialAngle, y: blinkSeed, z: flashGlow, w: unused
      uniform float uTime;
      uniform float uBeatPulse;
      uniform float uBeatPhase;
      uniform float uDanceEnergy;
      uniform float uWaveAngle;
      uniform float uWaveStrength;

      mat2 rot2d(float a) {
        float c = cos(a);
        float s = sin(a);
        return mat2(c, -s, s, c);
      }
      `,
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float phase = aAnim.x;
      float style = aAnim.y;
      float jumpP = aAnim.z;
      float walkF = max(0.0, aAnim.w);
      float talkI = max(0.0, -aAnim.w);
      float energy = max(0.22, uDanceEnergy);

      float beatAngle = uBeatPhase * 6.2831853 + phase * 0.22;
      float speed = style > 2.5 ? 5.25 : 4.55;
      float t = uTime * speed + phase;

      // Onda ("ola") percorrendo a roda em círculo
      float angDiff = atan(sin(aMeta.x - uWaveAngle), cos(aMeta.x - uWaveAngle));
      float waveLift = uWaveStrength * exp(-(angDiff * angDiff) * 3.8);

      // Pulo de chegada/presente + batida BPM + onda
      float jumpArc = jumpP > 0.001 ? sin(clamp(jumpP, 0.0, 1.0) * 3.1415926) * 0.85 : 0.0;
      float walkBounce = walkF * abs(sin(uTime * 11.0 + phase)) * 0.11;
      float hop = (abs(sin(beatAngle * 0.5)) * 0.075 + uBeatPulse * 0.115) * energy * (1.0 - walkF * 0.75);
      float totalLift = hop + jumpArc + waveLift * 0.34 + walkBounce;

      // Balanço lateral e rebolado por estilo
      float swayAmp = (style > 1.5 && style < 2.5) ? 0.19 : 0.125;
      float sway = sin(t) * swayAmp * energy * (1.0 - walkF * 0.55);
      float twist = sin(t * 0.5) * 0.18 * energy * (1.0 - walkF * 0.7) + jumpP * 6.2831853;

      // Pernas (aPart < 0.5): passo na caminhada ou leve flexão de joelhos no ritmo
      if (aPart < 0.5) {
        float sideSign = transformed.x >= 0.0 ? 1.0 : -1.0;
        float stride = walkF > 0.02
          ? sin(uTime * 11.0 + phase + (sideSign > 0.0 ? 0.0 : 3.14159)) * 0.16 * walkF
          : sin(beatAngle + (sideSign > 0.0 ? 0.0 : 3.14159)) * 0.055 * energy;
        float hMask = clamp((0.36 - transformed.y) * 2.8, 0.0, 1.0);
        transformed.z += stride * hMask;
        transformed.y += max(0.0, stride * 0.45) * hMask + jumpArc * 0.85 + waveLift * 0.12;
      } else {
        // Olhos (aPart ~ 6.0): piscar aleatório independente por barata
        if (aPart > 5.5 && aPart < 6.5) {
          float bPeriod = 3.2 + mod(aMeta.y * 7.13, 2.7);
          float bLocal = mod(uTime + aMeta.y * 2.31, bPeriod);
          if (bLocal < 0.14) {
            float blinkClose = sin((bLocal / 0.14) * 3.1415926);
            float eyeCenterY = 1.24;
            transformed.y = eyeCenterY + (transformed.y - eyeCenterY) * max(0.12, 1.0 - blinkClose * 0.88);
          }
        }

        // Boca (aPart ~ 7.0): sorri na batida e mexe rápido quando tem balão de fala ativo!
        if (aPart > 6.5) {
          float mouthCenterY = 1.135;
          float chatter = talkI > 0.05
            ? (0.55 + abs(sin(uTime * 18.0 + phase)) * 1.15 * talkI)
            : (0.9 + uBeatPulse * 0.28 * energy);
          transformed.y = mouthCenterY + (transformed.y - mouthCenterY) * chatter;
        }

        // Antenas (aPart ~ 5.0): física secundária defasada
        if (aPart > 4.5 && aPart < 5.5) {
          float antPivotY = 1.36;
          float antH = max(0.0, transformed.y - antPivotY);
          float lagT = t - 0.42;
          transformed.x += sin(lagT * 1.45) * 0.24 * antH * energy;
          transformed.z += cos(lagT * 1.25) * 0.18 * antH * energy + uBeatPulse * 0.12 * antH;
        }

        // Braços esquerdo (2.0) e direito (3.0): alternam, batem palmas ou sobem na onda/pulo
        if (aPart > 1.5 && aPart < 3.5) {
          float isRight = aPart > 2.5 ? 1.0 : -1.0;
          vec3 sh = vec3(isRight * 0.23, 0.86, 0.02);
          vec3 rel = transformed - sh;
          float armRaise = 0.0;
          if (jumpP > 0.001 || waveLift > 0.08) {
            armRaise = 1.65 * max(waveLift, jumpP > 0.001 ? sin(jumpP * 3.1415926) : 0.0);
          } else if (walkF > 0.02) {
            armRaise = sin(uTime * 11.0 + phase + (isRight > 0.0 ? 3.14159 : 0.0)) * 0.55 * walkF;
          } else if (style < 0.5) {
            armRaise = (0.35 + sin(beatAngle + (isRight > 0.0 ? 3.14159 : 0.0)) * 0.55) * energy;
          } else if (style < 1.5) {
            armRaise = (1.15 + uBeatPulse * 0.45) * energy;
          } else if (style < 2.5) {
            armRaise = (0.28 + sin(t + isRight) * 0.35) * energy;
          } else {
            armRaise = (0.85 + sin(t * 1.35 + isRight * 1.57) * 0.55) * energy;
          }
          rel.yz = rot2d(-armRaise) * rel.yz;
          rel.xy = rot2d(isRight * (0.14 + waveLift * 0.35)) * rel.xy;
          transformed = sh + rel;
        }

        // Cabeça + chapéus + óculos (aPart >= 4.0): balanço independente no ritmo
        if (aPart > 3.5) {
          vec3 hp = vec3(0.0, 1.04, 0.04);
          vec3 hrel = transformed - hp;
          hrel.xy = rot2d(-sway * 0.65) * hrel.xy;
          hrel.yz = rot2d((sin(t) * 0.09 + uBeatPulse * 0.13) * energy) * hrel.yz;
          transformed = hp + hrel;
        }

        // Corpo inteiro (acima dos quadris) recebe sway, twist, flash pop e vertical hop
        float flashPop = 1.0 + aMeta.z * 0.16;
        vec3 hip = vec3(0.0, 0.34, 0.0);
        vec3 brel = (transformed - hip) * flashPop;
        brel.xy = rot2d(sway) * brel.xy;
        brel.xz = rot2d(twist) * brel.xz;
        transformed = hip + brel;
        transformed.y += totalLift;
      }
      `,
    );
  };
}

interface BucketEntry {
  mesh: THREE.InstancedMesh;
  animAttr: THREE.InstancedBufferAttribute;
  metaAttr: THREE.InstancedBufferAttribute;
  animArr: Float32Array;
  metaArr: Float32Array;
  count: number;
  isDetailLod: boolean;
}

export interface InstancedGuestVisualState {
  guest: PartyGuest;
  currentX: number;
  currentZ: number;
  currentYaw: number;
  walkProgress: number; // 0..1 (1 = arrived)
  startX: number;
  startZ: number;
  arrivalPoofSent: boolean;
  lastOutfitChangeAt: number;
  distanceToCam: number;
  visible: boolean;
}

const CARAPACE_TONES = [
  new THREE.Color('#7a4326'),
  new THREE.Color('#8c4f2d'),
  new THREE.Color('#6b3820'),
  new THREE.Color('#965833'),
];

const OUTFIT_KEYS: readonly OutfitId[] = [
  'tutu_pink',
  'yellow_polka',
  'leopard_dress',
  'denim_jacket',
  'plaid_shirt',
  'suspenders',
  'purple_suit',
  'gala_dress',
  'fitness_crop',
  'overalls',
  'disco_glam',
  'party_chic',
  'vip_royal',
];

const ACCESSORY_KEYS: readonly AccessoryId[] = [
  'pink_wide_hat',
  'cowboy_hat',
  'red_beret',
  'sunglasses',
  'bowtie',
  'hair_bow',
  'necklace',
  'heels',
  'sneakers',
  'bucket_hat',
  'fedora_hat',
  'crown_vip',
];

const DETAIL_LOD_ACCESSORIES = new Set<AccessoryId>([
  'sunglasses',
  'bowtie',
  'hair_bow',
  'necklace',
  'heels',
  'sneakers',
]);

export class InstancedCockroachCrowd {
  public readonly group = new THREE.Group();
  public readonly uniforms: CrowdShaderUniforms;

  private readonly bodyCarapace: BucketEntry;
  private readonly bodyBelly: BucketEntry;
  private readonly bodyEyesWhite: BucketEntry;
  private readonly bodyEyesDark: BucketEntry;
  private readonly contactShadowMesh: THREE.InstancedMesh;
  private readonly vipRingMesh: THREE.InstancedMesh;

  private readonly outfitBuckets = new Map<OutfitId, BucketEntry>();
  private readonly accessoryBuckets = new Map<AccessoryId, BucketEntry>();

  private readonly guestMap = new Map<string, InstancedGuestVisualState>();
  private readonly guestList: InstancedGuestVisualState[] = [];

  private readonly geometriesToDispose: THREE.BufferGeometry[] = [];
  private readonly materialsToDispose: THREE.Material[] = [];

  // Scratch objects (zero allocation per frame)
  private readonly dummyMatrix = new THREE.Matrix4();
  private readonly dummyPos = new THREE.Vector3();
  private readonly dummyQuat = new THREE.Quaternion();
  private readonly dummyScale = new THREE.Vector3();
  private readonly dummyEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly shadowEuler = new THREE.Euler(-Math.PI / 2, 0, 0);
  private readonly shadowQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

  public visibleCount = 0;

  constructor(textures: ProceduralTextureSet, enableShadows: boolean) {
    this.uniforms = {
      uTime: { value: 0 },
      uBeatPulse: { value: 0 },
      uBeatPhase: { value: 0 },
      uDanceEnergy: { value: 1.0 },
      uWaveAngle: { value: -10.0 },
      uWaveStrength: { value: 0.0 },
    };

    // --- 1. Base Cockroach Body (4 draw calls para TODAS as 500 baratas!) ---
    const carapaceGeo = this.buildCarapaceBodyGeo();
    const bellyGeo = this.buildBellyBodyGeo();
    const eyesWhiteGeo = this.buildEyesWhiteGeo();
    const eyesDarkGeo = this.buildEyesDarkGeo();

    const carapaceMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: textures.carapaceWing,
      roughness: 0.62,
      metalness: 0.04,
    });
    attachCrowdDanceShader(carapaceMat, this.uniforms, 'carapace');

    const bellyMat = new THREE.MeshStandardMaterial({
      color: '#c88c5c',
      roughness: 0.74,
      metalness: 0.02,
    });
    attachCrowdDanceShader(bellyMat, this.uniforms, 'belly');

    const eyesWhiteMat = new THREE.MeshStandardMaterial({
      color: '#fffef8',
      roughness: 0.28,
      metalness: 0.02,
    });
    attachCrowdDanceShader(eyesWhiteMat, this.uniforms, 'eyes_w');

    const eyesDarkMat = new THREE.MeshStandardMaterial({
      color: '#1b110d',
      roughness: 0.22,
      metalness: 0.05,
    });
    attachCrowdDanceShader(eyesDarkMat, this.uniforms, 'eyes_d');

    this.materialsToDispose.push(carapaceMat, bellyMat, eyesWhiteMat, eyesDarkMat);

    this.bodyCarapace = this.createBucket(carapaceGeo, carapaceMat, enableShadows, true, false);
    this.bodyBelly = this.createBucket(bellyGeo, bellyMat, false, true, false);
    this.bodyEyesWhite = this.createBucket(eyesWhiteGeo, eyesWhiteMat, false, false, false);
    this.bodyEyesDark = this.createBucket(eyesDarkGeo, eyesDarkMat, false, false, false);

    // --- 2. Contact Shadows & VIP Golden Floor Rings (2 draw calls no total) ---
    const shadowGeo = new THREE.PlaneGeometry(1.06, 1.06);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    this.geometriesToDispose.push(shadowGeo);
    this.materialsToDispose.push(shadowMat);
    this.contactShadowMesh = new THREE.InstancedMesh(shadowGeo, shadowMat, MAX_INSTANCES);
    this.contactShadowMesh.count = 0;
    this.contactShadowMesh.frustumCulled = false;
    this.contactShadowMesh.renderOrder = 2;
    this.group.add(this.contactShadowMesh);

    const vipRingGeo = new THREE.RingGeometry(0.46, 0.64, 24);
    const vipRingMat = new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.geometriesToDispose.push(vipRingGeo);
    this.materialsToDispose.push(vipRingMat);
    this.vipRingMesh = new THREE.InstancedMesh(vipRingGeo, vipRingMat, MAX_INSTANCES);
    this.vipRingMesh.count = 0;
    this.vipRingMesh.frustumCulled = false;
    this.vipRingMesh.renderOrder = 3;
    this.group.add(this.vipRingMesh);

    // --- 3. 13 Outfit InstancedMesh Buckets ---
    this.buildOutfitBuckets(textures);

    // --- 4. 12 Combinable Accessory InstancedMesh Buckets ---
    this.buildAccessoryBuckets();
  }

  private createBucket(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    castShadow: boolean,
    receiveShadow: boolean,
    isDetailLod: boolean,
    capacity = MAX_INSTANCES,
  ): BucketEntry {
    const animArr = new Float32Array(capacity * 4);
    const metaArr = new Float32Array(capacity * 4);
    const animAttr = new THREE.InstancedBufferAttribute(animArr, 4);
    const metaAttr = new THREE.InstancedBufferAttribute(metaArr, 4);
    animAttr.setUsage(THREE.DynamicDrawUsage);
    metaAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aAnim', animAttr);
    geo.setAttribute('aMeta', metaAttr);
    this.geometriesToDispose.push(geo);

    const mesh = new THREE.InstancedMesh(geo, mat, capacity);
    mesh.count = 0;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(mesh);

    return { mesh, animAttr, metaAttr, animArr, metaArr, count: 0, isDetailLod };
  }

  private buildCarapaceBodyGeo(): THREE.BufferGeometry {
    const parts: TaggedGeoPart[] = [];

    // Torso esguio cartoon (parte 1)
    const torso = new THREE.CapsuleGeometry(0.24, 0.38, 6, 12);
    parts.push({ geo: torso, partId: 1, matrix: makeTransform(0, 0.67, -0.01, 0, 0, 0, 1.0, 1.04, 0.86) });

    // Carapaça / asas segmentadas nas costas (parte 1)
    const shell = new THREE.SphereGeometry(0.255, 12, 10);
    parts.push({ geo: shell, partId: 1, matrix: makeTransform(0, 0.64, -0.1, 0.14, 0, 0, 0.96, 1.32, 0.52) });

    // Cabeça expressiva (parte 4)
    const head = new THREE.SphereGeometry(0.21, 12, 10);
    parts.push({ geo: head, partId: 4, matrix: makeTransform(0, 1.2, 0.04, 0, 0, 0, 1.04, 0.96, 0.96) });

    // Pernas esquerda e direita (parte 0)
    const leg = new THREE.CapsuleGeometry(0.042, 0.28, 4, 6);
    parts.push({ geo: leg, partId: 0, matrix: makeTransform(-0.11, 0.19, 0, 0, 0, 0.04) });
    parts.push({ geo: leg, partId: 0, matrix: makeTransform(0.11, 0.19, 0, 0, 0, -0.04) });

    // Braço esquerdo (parte 2) e direito (parte 3)
    const arm = new THREE.CapsuleGeometry(0.036, 0.28, 4, 6);
    parts.push({ geo: arm, partId: 2, matrix: makeTransform(-0.26, 0.72, 0.04, -0.22, 0, 0.34) });
    parts.push({ geo: arm, partId: 3, matrix: makeTransform(0.26, 0.72, 0.04, -0.22, 0, -0.34) });

    // Antenas curvas articuladas (parte 5)
    const antL = new THREE.CylinderGeometry(0.008, 0.014, 0.38, 5);
    parts.push({ geo: antL, partId: 5, matrix: makeTransform(-0.11, 1.52, 0.09, 0.35, 0, 0.34) });
    const antR = new THREE.CylinderGeometry(0.008, 0.014, 0.38, 5);
    parts.push({ geo: antR, partId: 5, matrix: makeTransform(0.11, 1.52, 0.09, 0.35, 0, -0.34) });

    const merged = mergeTaggedGeometries(parts);
    for (const p of parts) p.geo.dispose();
    return merged;
  }

  private buildBellyBodyGeo(): THREE.BufferGeometry {
    const parts: TaggedGeoPart[] = [];
    const belly = new THREE.SphereGeometry(0.205, 10, 8);
    parts.push({ geo: belly, partId: 1, matrix: makeTransform(0, 0.65, 0.1, 0, 0, 0, 0.88, 1.24, 0.56) });

    const hand = new THREE.SphereGeometry(0.052, 7, 6);
    parts.push({ geo: hand, partId: 2, matrix: makeTransform(-0.33, 0.58, 0.09) });
    parts.push({ geo: hand, partId: 3, matrix: makeTransform(0.33, 0.58, 0.09) });

    const foot = new THREE.SphereGeometry(0.055, 7, 6);
    parts.push({ geo: foot, partId: 0, matrix: makeTransform(-0.11, 0.05, 0.04, 0, 0, 0, 0.9, 0.65, 1.35) });
    parts.push({ geo: foot, partId: 0, matrix: makeTransform(0.11, 0.05, 0.04, 0, 0, 0, 0.9, 0.65, 1.35) });

    const merged = mergeTaggedGeometries(parts);
    for (const p of parts) p.geo.dispose();
    return merged;
  }

  private buildEyesWhiteGeo(): THREE.BufferGeometry {
    const parts: TaggedGeoPart[] = [];
    const sclera = new THREE.SphereGeometry(0.068, 9, 8);
    parts.push({ geo: sclera, partId: 6, matrix: makeTransform(-0.075, 1.245, 0.2, 0, 0, 0, 0.96, 1.12, 0.72) });
    parts.push({ geo: sclera, partId: 6, matrix: makeTransform(0.075, 1.245, 0.2, 0, 0, 0, 0.96, 1.12, 0.72) });

    // Sorriso simpático (dentes brancos, parte 7)
    const smile = new THREE.CapsuleGeometry(0.02, 0.08, 4, 6);
    parts.push({ geo: smile, partId: 7, matrix: makeTransform(0, 1.135, 0.228, 0, 0, Math.PI / 2, 0.85, 1.0, 0.45) });

    const merged = mergeTaggedGeometries(parts);
    for (const p of parts) p.geo.dispose();
    return merged;
  }

  private buildEyesDarkGeo(): THREE.BufferGeometry {
    const parts: TaggedGeoPart[] = [];
    const pupil = new THREE.SphereGeometry(0.036, 8, 7);
    parts.push({ geo: pupil, partId: 6, matrix: makeTransform(-0.072, 1.245, 0.244, 0, 0, 0, 1, 1.08, 0.65) });
    parts.push({ geo: pupil, partId: 6, matrix: makeTransform(0.072, 1.245, 0.244, 0, 0, 0, 1, 1.08, 0.65) });

    // Sobrancelhas expressivas inclináveis (parte 4)
    const brow = new THREE.CapsuleGeometry(0.012, 0.06, 3, 5);
    parts.push({ geo: brow, partId: 4, matrix: makeTransform(-0.078, 1.33, 0.215, 0, 0, 1.38) });
    parts.push({ geo: brow, partId: 4, matrix: makeTransform(0.078, 1.33, 0.215, 0, 0, -1.38) });

    // Cavidade da boca (parte 7)
    const mouthBg = new THREE.SphereGeometry(0.056, 8, 6);
    parts.push({ geo: mouthBg, partId: 7, matrix: makeTransform(0, 1.132, 0.212, 0, 0, 0, 1.25, 0.7, 0.48) });

    const merged = mergeTaggedGeometries(parts);
    for (const p of parts) p.geo.dispose();
    return merged;
  }

  private buildOutfitBuckets(textures: ProceduralTextureSet): void {
    const addOutfit = (
      id: OutfitId,
      parts: TaggedGeoPart[],
      matParams: THREE.MeshStandardMaterialParameters,
      capacity = MAX_INSTANCES,
    ) => {
      const geo = mergeTaggedGeometries(parts);
      for (const p of parts) p.geo.dispose();
      const mat = new THREE.MeshStandardMaterial({
        roughness: 0.62,
        metalness: 0.04,
        side: THREE.DoubleSide,
        ...matParams,
      });
      attachCrowdDanceShader(mat, this.uniforms, `outfit_${id}`);
      this.materialsToDispose.push(mat);
      this.outfitBuckets.set(id, this.createBucket(geo, mat, false, true, false, capacity));
    };

    // 1. Tutu Rosa
    addOutfit(
      'tutu_pink',
      [
        { geo: new THREE.CylinderGeometry(0.245, 0.22, 0.34, 12), partId: 1, matrix: makeTransform(0, 0.72, 0.01) },
        { geo: new THREE.ConeGeometry(0.46, 0.25, 14, 1, true), partId: 1, matrix: makeTransform(0, 0.46, 0.01) },
      ],
      { color: '#f472b6', roughness: 0.58 },
    );

    // 2. Vestido Amarelo de Bolinha
    addOutfit(
      'yellow_polka',
      [
        { geo: new THREE.CylinderGeometry(0.23, 0.42, 0.64, 14), partId: 1, matrix: makeTransform(0, 0.56, 0.01) },
      ],
      { color: '#ffffff', map: textures.yellowPolka, roughness: 0.6 },
    );

    // 3. Estampa de Onça
    addOutfit(
      'leopard_dress',
      [
        { geo: new THREE.CylinderGeometry(0.235, 0.39, 0.66, 14), partId: 1, matrix: makeTransform(0, 0.56, 0.01) },
      ],
      { color: '#ffffff', map: textures.leopardPrint, roughness: 0.64 },
    );

    // 4. Jaqueta Jeans
    addOutfit(
      'denim_jacket',
      [
        { geo: new THREE.CylinderGeometry(0.265, 0.275, 0.48, 12), partId: 1, matrix: makeTransform(0, 0.68, 0.01) },
        { geo: new THREE.CylinderGeometry(0.06, 0.055, 0.24, 7), partId: 2, matrix: makeTransform(-0.26, 0.75, 0.04, -0.2, 0, 0.32) },
        { geo: new THREE.CylinderGeometry(0.06, 0.055, 0.24, 7), partId: 3, matrix: makeTransform(0.26, 0.75, 0.04, -0.2, 0, -0.32) },
      ],
      { color: '#ffffff', map: textures.denimFabric, roughness: 0.74 },
    );

    // 5. Camisa Xadrez
    addOutfit(
      'plaid_shirt',
      [
        { geo: new THREE.CylinderGeometry(0.262, 0.27, 0.46, 12), partId: 1, matrix: makeTransform(0, 0.69, 0.01) },
      ],
      { color: '#ffffff', map: textures.plaidShirt, roughness: 0.72 },
    );

    // 6. Suspensório (camisa clara + alças)
    addOutfit(
      'suspenders',
      [
        { geo: new THREE.CylinderGeometry(0.255, 0.265, 0.32, 12), partId: 1, matrix: makeTransform(0, 0.76, 0.01) },
        { geo: new THREE.BoxGeometry(0.045, 0.38, 0.045), partId: 1, matrix: makeTransform(-0.1, 0.72, 0.23) },
        { geo: new THREE.BoxGeometry(0.045, 0.38, 0.045), partId: 1, matrix: makeTransform(0.1, 0.72, 0.23) },
        { geo: new THREE.CylinderGeometry(0.268, 0.25, 0.24, 12), partId: 1, matrix: makeTransform(0, 0.48, 0.01) },
      ],
      { color: '#dc2626', roughness: 0.65 },
    );

    // 7. Terno Roxo
    addOutfit(
      'purple_suit',
      [
        { geo: new THREE.CylinderGeometry(0.268, 0.285, 0.54, 12), partId: 1, matrix: makeTransform(0, 0.66, 0.01) },
        { geo: new THREE.BoxGeometry(0.11, 0.26, 0.05), partId: 1, matrix: makeTransform(0, 0.78, 0.24) },
      ],
      { color: '#7e22ce', roughness: 0.52, metalness: 0.08 },
    );

    // 8. Vestido de Gala Longo
    addOutfit(
      'gala_dress',
      [
        { geo: new THREE.CylinderGeometry(0.225, 0.44, 0.78, 14), partId: 1, matrix: makeTransform(0, 0.51, 0.01) },
      ],
      { color: '#059669', roughness: 0.46, metalness: 0.1 },
    );

    // 9. Conjunto Fitness Cropped
    addOutfit(
      'fitness_crop',
      [
        { geo: new THREE.CylinderGeometry(0.255, 0.24, 0.2, 12), partId: 1, matrix: makeTransform(0, 0.8, 0.01) },
        { geo: new THREE.CylinderGeometry(0.265, 0.26, 0.22, 12), partId: 1, matrix: makeTransform(0, 0.46, 0.01) },
      ],
      { color: '#06b6d4', roughness: 0.5 },
    );

    // 10. Macacão Colorido
    addOutfit(
      'overalls',
      [
        { geo: new THREE.CylinderGeometry(0.26, 0.275, 0.5, 12), partId: 1, matrix: makeTransform(0, 0.62, 0.01) },
        { geo: new THREE.BoxGeometry(0.2, 0.22, 0.06), partId: 1, matrix: makeTransform(0, 0.84, 0.22) },
      ],
      { color: '#f97316', roughness: 0.68 },
    );

    // 11. Disco Glam
    addOutfit(
      'disco_glam',
      [
        { geo: new THREE.CylinderGeometry(0.25, 0.36, 0.56, 12), partId: 1, matrix: makeTransform(0, 0.61, 0.01) },
      ],
      { color: '#d946ef', roughness: 0.32, metalness: 0.35 },
    );

    // 12. Festa Chique Coral
    addOutfit(
      'party_chic',
      [
        { geo: new THREE.CylinderGeometry(0.235, 0.4, 0.62, 14), partId: 1, matrix: makeTransform(0, 0.58, 0.01) },
      ],
      { color: '#fb7185', roughness: 0.52 },
    );

    // 13. VIP Traje Real + Capa
    addOutfit(
      'vip_royal',
      [
        { geo: new THREE.CylinderGeometry(0.27, 0.29, 0.54, 12), partId: 1, matrix: makeTransform(0, 0.66, 0.01) },
        { geo: new THREE.BoxGeometry(0.46, 0.62, 0.05), partId: 1, matrix: makeTransform(0, 0.58, -0.25, 0.16, 0, 0) },
      ],
      { color: '#b91c1c', roughness: 0.42, metalness: 0.18, emissive: '#450a0a', emissiveIntensity: 0.28 },
      MAX_INSTANCES,
    );
  }

  private buildAccessoryBuckets(): void {
    const addAcc = (
      id: AccessoryId,
      parts: TaggedGeoPart[],
      matParams: THREE.MeshStandardMaterialParameters,
      capacity = MAX_INSTANCES,
    ) => {
      const geo = mergeTaggedGeometries(parts);
      for (const p of parts) p.geo.dispose();
      const mat = new THREE.MeshStandardMaterial({
        roughness: 0.5,
        metalness: 0.08,
        side: THREE.DoubleSide,
        ...matParams,
      });
      attachCrowdDanceShader(mat, this.uniforms, `acc_${id}`);
      this.materialsToDispose.push(mat);
      this.accessoryBuckets.set(
        id,
        this.createBucket(geo, mat, false, false, DETAIL_LOD_ACCESSORIES.has(id), capacity),
      );
    };

    // 1. Chapéu de aba larga rosa
    addAcc(
      'pink_wide_hat',
      [
        { geo: new THREE.CylinderGeometry(0.38, 0.4, 0.032, 14), partId: 4, matrix: makeTransform(0, 1.38, 0.02, -0.08, 0, 0.08) },
        { geo: new THREE.SphereGeometry(0.18, 10, 8), partId: 4, matrix: makeTransform(0, 1.44, 0.02, 0, 0, 0.08, 1, 0.72, 1) },
      ],
      { color: '#ec4899', roughness: 0.58 },
    );

    // 2. Chapéu Cowboy
    addAcc(
      'cowboy_hat',
      [
        { geo: new THREE.CylinderGeometry(0.35, 0.37, 0.036, 12), partId: 4, matrix: makeTransform(0, 1.38, 0.02, -0.1, 0, 0, 1.1, 1, 0.9) },
        { geo: new THREE.CylinderGeometry(0.14, 0.19, 0.19, 10), partId: 4, matrix: makeTransform(0, 1.48, 0.02) },
      ],
      { color: '#b45309', roughness: 0.75 },
    );

    // 3. Boina Vermelha
    addAcc(
      'red_beret',
      [
        { geo: new THREE.SphereGeometry(0.22, 10, 8), partId: 4, matrix: makeTransform(0.03, 1.41, 0.03, 0.1, 0, -0.26, 1.12, 0.42, 1.06) },
        { geo: new THREE.CylinderGeometry(0.015, 0.015, 0.07, 5), partId: 4, matrix: makeTransform(0.05, 1.5, 0.03, 0, 0, -0.26) },
      ],
      { color: '#dc2626', roughness: 0.68 },
    );

    // 4. Óculos Escuros
    addAcc(
      'sunglasses',
      [
        { geo: new THREE.BoxGeometry(0.11, 0.068, 0.03), partId: 4, matrix: makeTransform(-0.075, 1.245, 0.25) },
        { geo: new THREE.BoxGeometry(0.11, 0.068, 0.03), partId: 4, matrix: makeTransform(0.075, 1.245, 0.25) },
        { geo: new THREE.BoxGeometry(0.06, 0.02, 0.025), partId: 4, matrix: makeTransform(0, 1.255, 0.25) },
      ],
      { color: '#0f172a', roughness: 0.12, metalness: 0.55 },
    );

    // 5. Gravata-Borboleta
    addAcc(
      'bowtie',
      [
        { geo: new THREE.ConeGeometry(0.055, 0.11, 6), partId: 1, matrix: makeTransform(-0.055, 0.94, 0.23, 0, 0, -Math.PI / 2) },
        { geo: new THREE.ConeGeometry(0.055, 0.11, 6), partId: 1, matrix: makeTransform(0.055, 0.94, 0.23, 0, 0, Math.PI / 2) },
        { geo: new THREE.SphereGeometry(0.028, 6, 5), partId: 1, matrix: makeTransform(0, 0.94, 0.24) },
      ],
      { color: '#e11d48', roughness: 0.45 },
    );

    // 6. Laço na cabeça
    addAcc(
      'hair_bow',
      [
        { geo: new THREE.SphereGeometry(0.075, 8, 6), partId: 4, matrix: makeTransform(-0.09, 1.4, 0.06, 0, 0, 0.22, 1.2, 0.72, 0.55) },
        { geo: new THREE.SphereGeometry(0.075, 8, 6), partId: 4, matrix: makeTransform(0.09, 1.4, 0.06, 0, 0, -0.22, 1.2, 0.72, 0.55) },
        { geo: new THREE.SphereGeometry(0.038, 6, 5), partId: 4, matrix: makeTransform(0, 1.39, 0.08) },
      ],
      { color: '#f43f5e', roughness: 0.45 },
    );

    // 7. Colar de pérolas/dourado
    addAcc(
      'necklace',
      [
        { geo: new THREE.TorusGeometry(0.185, 0.026, 6, 14), partId: 1, matrix: makeTransform(0, 0.96, 0.05, Math.PI / 2 + 0.18, 0, 0) },
      ],
      { color: '#fef3c7', roughness: 0.25, metalness: 0.4 },
    );

    // 8. Salto Alto
    addAcc(
      'heels',
      [
        { geo: new THREE.BoxGeometry(0.09, 0.055, 0.16), partId: 0, matrix: makeTransform(-0.11, 0.04, 0.04) },
        { geo: new THREE.CylinderGeometry(0.015, 0.01, 0.07, 5), partId: 0, matrix: makeTransform(-0.11, 0.03, -0.03) },
        { geo: new THREE.BoxGeometry(0.09, 0.055, 0.16), partId: 0, matrix: makeTransform(0.11, 0.04, 0.04) },
        { geo: new THREE.CylinderGeometry(0.015, 0.01, 0.07, 5), partId: 0, matrix: makeTransform(0.11, 0.03, -0.03) },
      ],
      { color: '#e11d48', roughness: 0.26, metalness: 0.2 },
    );

    // 9. Tênis Estiloso
    addAcc(
      'sneakers',
      [
        { geo: new THREE.BoxGeometry(0.115, 0.072, 0.19), partId: 0, matrix: makeTransform(-0.11, 0.045, 0.05) },
        { geo: new THREE.BoxGeometry(0.115, 0.072, 0.19), partId: 0, matrix: makeTransform(0.11, 0.045, 0.05) },
      ],
      { color: '#f8fafc', roughness: 0.55 },
    );

    // 10. Chapéu Bucket
    addAcc(
      'bucket_hat',
      [
        { geo: new THREE.CylinderGeometry(0.24, 0.31, 0.07, 12), partId: 4, matrix: makeTransform(0, 1.38, 0.03) },
        { geo: new THREE.CylinderGeometry(0.18, 0.21, 0.15, 12), partId: 4, matrix: makeTransform(0, 1.46, 0.03) },
      ],
      { color: '#14b8a6', roughness: 0.68 },
    );

    // 11. Chapéu Fedora
    addAcc(
      'fedora_hat',
      [
        { geo: new THREE.CylinderGeometry(0.31, 0.32, 0.032, 12), partId: 4, matrix: makeTransform(0, 1.38, 0.03, -0.06, 0, -0.08) },
        { geo: new THREE.CylinderGeometry(0.15, 0.18, 0.18, 10), partId: 4, matrix: makeTransform(0, 1.47, 0.03, -0.06, 0, -0.08) },
      ],
      { color: '#f5e6c8', roughness: 0.65 },
    );

    // 12. Coroa VIP Dourada (sempre visível em qualquer distância)
    addAcc(
      'crown_vip',
      [
        { geo: new THREE.CylinderGeometry(0.18, 0.165, 0.09, 10), partId: 4, matrix: makeTransform(0, 1.42, 0.03) },
        { geo: new THREE.ConeGeometry(0.052, 0.13, 5), partId: 4, matrix: makeTransform(0, 1.52, 0.17) },
        { geo: new THREE.ConeGeometry(0.052, 0.13, 5), partId: 4, matrix: makeTransform(-0.14, 1.52, 0.03) },
        { geo: new THREE.ConeGeometry(0.052, 0.13, 5), partId: 4, matrix: makeTransform(0.14, 1.52, 0.03) },
        { geo: new THREE.ConeGeometry(0.052, 0.13, 5), partId: 4, matrix: makeTransform(0, 1.52, -0.11) },
      ],
      {
        color: '#fbbf24',
        roughness: 0.24,
        metalness: 0.82,
        emissive: '#92400e',
        emissiveIntensity: 0.35,
      },
      MAX_INSTANCES,
    );
  }

  public syncGuests(guests: readonly PartyGuest[]): void {
    const activeIds = new Set<string>();

    for (const g of guests) {
      activeIds.add(g.userId);
      const existing = this.guestMap.get(g.userId);
      if (existing) {
        existing.guest = g;
      } else {
        const shouldWalk = Boolean(g.shouldWalkIn);
        const slotAngle = Math.atan2(g.worldX, g.worldZ);
        const outerRadius = 15.8;
        const startX = shouldWalk ? Math.sin(slotAngle) * outerRadius : g.worldX;
        const startZ = shouldWalk ? Math.cos(slotAngle) * outerRadius : g.worldZ;
        const entry: InstancedGuestVisualState = {
          guest: g,
          currentX: startX,
          currentZ: startZ,
          currentYaw: shouldWalk ? Math.atan2(g.worldX - startX, g.worldZ - startZ) : g.facingAngle,
          walkProgress: shouldWalk ? 0 : 1,
          startX,
          startZ,
          arrivalPoofSent: !shouldWalk,
          lastOutfitChangeAt: g.outfitChangeAt,
          distanceToCam: 10,
          visible: true,
        };
        this.guestMap.set(g.userId, entry);
      }
    }

    for (const key of this.guestMap.keys()) {
      if (!activeIds.has(key)) {
        this.guestMap.delete(key);
      }
    }

    this.guestList.length = 0;
    for (const entry of this.guestMap.values()) {
      this.guestList.push(entry);
    }
  }

  public getGuestVisuals(): readonly InstancedGuestVisualState[] {
    return this.guestList;
  }

  public getGuestPosition(userId: string): { x: number; z: number } | null {
    const item = this.guestMap.get(userId);
    if (!item) return null;
    return { x: item.currentX, z: item.currentZ };
  }

  private pushToBucket(
    bucket: BucketEntry,
    matrix: THREE.Matrix4,
    animX: number,
    animY: number,
    animZ: number,
    animW: number,
    metaX: number,
    metaY: number,
    metaZ: number,
    color?: THREE.Color,
  ): void {
    const idx = bucket.count;
    if (idx >= bucket.mesh.instanceMatrix.count) return;
    bucket.mesh.setMatrixAt(idx, matrix);
    if (color) {
      bucket.mesh.setColorAt(idx, color);
    }
    const o = idx * 4;
    bucket.animArr[o] = animX;
    bucket.animArr[o + 1] = animY;
    bucket.animArr[o + 2] = animZ;
    bucket.animArr[o + 3] = animW;
    bucket.metaArr[o] = metaX;
    bucket.metaArr[o + 1] = metaY;
    bucket.metaArr[o + 2] = metaZ;
    bucket.metaArr[o + 3] = 0;
    bucket.count = idx + 1;
  }

  /**
   * Atualiza caminhadas de entrada, reorganização suave, LOD, culling e preenche os buffers
   * das instâncias sem nenhuma alocação de objetos por frame.
   */
  public update(
    dt: number,
    elapsedSec: number,
    nowMs: number,
    beatPulse: number,
    beatPhase: number,
    danceEnergy: number,
    cameraPos: THREE.Vector3,
    bandShotActive: boolean,
    onGuestArrived?: (x: number, z: number, isVip: boolean) => void,
  ): void {
    // Atualiza uniforms compartilhados da GPU
    this.uniforms.uTime.value = elapsedSec;
    this.uniforms.uBeatPulse.value = beatPulse;
    this.uniforms.uBeatPhase.value = beatPhase;
    this.uniforms.uDanceEnergy.value = danceEnergy;

    // "Ola" periódica percorrendo toda a roda circular!
    const waveCycleSec = PARTY_CONFIG.WAVE_INTERVAL_MS / 1000;
    const waveDurSec = PARTY_CONFIG.WAVE_DURATION_MS / 1000;
    const waveLocal = elapsedSec % waveCycleSec;
    if (waveLocal < waveDurSec) {
      const wP = waveLocal / waveDurSec;
      this.uniforms.uWaveAngle.value = wP * Math.PI * 2 - Math.PI;
      this.uniforms.uWaveStrength.value = Math.sin(wP * Math.PI);
    } else {
      this.uniforms.uWaveStrength.value = 0;
    }

    // Zera contadores de todos os buckets
    this.bodyCarapace.count = 0;
    this.bodyBelly.count = 0;
    this.bodyEyesWhite.count = 0;
    this.bodyEyesDark.count = 0;
    let shadowCount = 0;
    let vipRingCount = 0;
    for (const b of this.outfitBuckets.values()) b.count = 0;
    for (const b of this.accessoryBuckets.values()) b.count = 0;

    const walkStep = dt / (PARTY_CONFIG.ARRIVAL_WALK_MS / 1000);
    const smoothLerp = 1 - Math.exp(-dt * 4.5);
    const lodDistSq = PARTY_CONFIG.QUALITY.LOD_SIMPLIFIED_DIST * PARTY_CONFIG.QUALITY.LOD_SIMPLIFIED_DIST;

    // Cone de visão do palco na câmera Banda (para jamais obstruir a banda!)
    const camX = cameraPos.x;
    const camY = cameraPos.y;
    const camZ = cameraPos.z;

    let visibleTotal = 0;

    for (let i = 0; i < this.guestList.length; i += 1) {
      const item = this.guestList[i];
      const g = item.guest;

      // 1. Caminhada de entrada ou reorganização suave de vaga
      let walkFactor = 0;
      if (item.walkProgress < 1) {
        item.walkProgress = Math.min(1, item.walkProgress + walkStep);
        const eased = 1 - Math.pow(1 - item.walkProgress, 2.2);
        item.currentX = item.startX + (g.worldX - item.startX) * eased;
        item.currentZ = item.startZ + (g.worldZ - item.startZ) * eased;
        const walkYaw = Math.atan2(g.worldX - item.startX, g.worldZ - item.startZ);
        if (item.walkProgress > 0.82) {
          const turnT = (item.walkProgress - 0.82) / 0.18;
          let diff = g.facingAngle - walkYaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          item.currentYaw = walkYaw + diff * turnT;
        } else {
          item.currentYaw = walkYaw;
        }
        walkFactor = Math.max(0, 1 - Math.max(0, (item.walkProgress - 0.88) / 0.12));

        if (item.walkProgress >= 1 && !item.arrivalPoofSent) {
          item.arrivalPoofSent = true;
          item.currentX = g.worldX;
          item.currentZ = g.worldZ;
          item.currentYaw = g.facingAngle;
          onGuestArrived?.(item.currentX, item.currentZ, g.isVip);
        }
      } else {
        // Reorganização suave quando abre vaga ou promove VIP
        const dxSlot = g.worldX - item.currentX;
        const dzSlot = g.worldZ - item.currentZ;
        if (dxSlot * dxSlot + dzSlot * dzSlot > 0.0004) {
          item.currentX += dxSlot * smoothLerp;
          item.currentZ += dzSlot * smoothLerp;
          walkFactor = Math.min(0.65, Math.hypot(dxSlot, dzSlot) * 0.8);
        } else {
          item.currentX = g.worldX;
          item.currentZ = g.worldZ;
        }
        let yawDiff = g.facingAngle - item.currentYaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        item.currentYaw += yawDiff * Math.min(1, dt * 8);
      }

      // 2. Culling de proximidade de câmera e cone de visão do palco
      const dxCam = item.currentX - camX;
      const dyCam = 0.7 - camY;
      const dzCam = item.currentZ - camZ;
      const distSq = dxCam * dxCam + dyCam * dyCam + dzCam * dzCam;
      item.distanceToCam = Math.sqrt(distSq);

      if (distSq < 2.25) {
        item.visible = false;
        continue;
      }
      if (bandShotActive && item.currentZ < -1.2 && Math.abs(item.currentX) < 3.6) {
        item.visible = false;
        continue;
      }

      item.visible = true;
      visibleTotal += 1;

      // 3. Parâmetros de animação por instância
      const jumpElapsed = nowMs - g.jumpTriggerAt;
      const jumpProgress =
        g.jumpTriggerAt > 0 && jumpElapsed >= 0 && jumpElapsed < 920
          ? jumpElapsed / 920
          : 0;
      const outfitFlashElapsed = nowMs - g.outfitChangeAt;
      const flashGlow =
        g.outfitChangeAt > 0 && outfitFlashElapsed >= 0 && outfitFlashElapsed < 650
          ? Math.sin((outfitFlashElapsed / 650) * Math.PI)
          : 0;

      const isTalking = g.speechBubble !== null && g.speechBubble.expiresAt > nowMs;
      const animW = walkFactor > 0.02 ? walkFactor : isTalking ? -1.0 : 0.0;
      const radialAngle = Math.atan2(item.currentX, item.currentZ);
      const blinkSeed = g.phaseOffset + 0.7;

      // Monta matriz do corpo (zero alocações)
      this.dummyPos.set(item.currentX, 0, item.currentZ);
      this.dummyEuler.set(0, item.currentYaw, 0);
      this.dummyQuat.setFromEuler(this.dummyEuler);
      this.dummyScale.setScalar(g.scale);
      this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);

      const toneColor = CARAPACE_TONES[g.toneVariant % CARAPACE_TONES.length];

      this.pushToBucket(
        this.bodyCarapace,
        this.dummyMatrix,
        g.phaseOffset,
        g.danceStyle,
        jumpProgress,
        animW,
        radialAngle,
        blinkSeed,
        flashGlow,
        toneColor,
      );
      this.pushToBucket(
        this.bodyBelly,
        this.dummyMatrix,
        g.phaseOffset,
        g.danceStyle,
        jumpProgress,
        animW,
        radialAngle,
        blinkSeed,
        flashGlow,
      );
      this.pushToBucket(
        this.bodyEyesWhite,
        this.dummyMatrix,
        g.phaseOffset,
        g.danceStyle,
        jumpProgress,
        animW,
        radialAngle,
        blinkSeed,
        flashGlow,
      );
      this.pushToBucket(
        this.bodyEyesDark,
        this.dummyMatrix,
        g.phaseOffset,
        g.danceStyle,
        jumpProgress,
        animW,
        radialAngle,
        blinkSeed,
        flashGlow,
      );

      // Roupa instanciada
      const outfitBucket = this.outfitBuckets.get(g.outfitId);
      if (outfitBucket) {
        this.pushToBucket(
          outfitBucket,
          this.dummyMatrix,
          g.phaseOffset,
          g.danceStyle,
          jumpProgress,
          animW,
          radialAngle,
          blinkSeed,
          flashGlow,
        );
      }

      // Acessório instanciado com LOD por distância
      const accId: AccessoryId = g.isVip || g.isTopGifter ? 'crown_vip' : g.accessoryId;
      const accBucket = this.accessoryBuckets.get(accId);
      if (accBucket && (!accBucket.isDetailLod || distSq < lodDistSq)) {
        this.pushToBucket(
          accBucket,
          this.dummyMatrix,
          g.phaseOffset,
          g.danceStyle,
          jumpProgress,
          animW,
          radialAngle,
          blinkSeed,
          flashGlow,
        );
      }

      // Sombra de contato no chão
      if (shadowCount < MAX_INSTANCES) {
        this.dummyPos.set(item.currentX, 0.025, item.currentZ);
        this.dummyScale.setScalar(g.scale);
        this.dummyMatrix.compose(this.dummyPos, this.shadowQuat, this.dummyScale);
        this.contactShadowMesh.setMatrixAt(shadowCount, this.dummyMatrix);
        shadowCount += 1;
      }

      // Anel dourado no piso para VIPs e Top Gifter
      if ((g.isVip || g.isTopGifter) && vipRingCount < MAX_INSTANCES) {
        const ringPulse = g.scale * (1.0 + beatPulse * 0.14 + Math.sin(elapsedSec * 3.5 + g.phaseOffset) * 0.04);
        this.dummyPos.set(item.currentX, 0.032, item.currentZ);
        this.dummyEuler.set(-Math.PI / 2, 0, elapsedSec * 0.9 + g.phaseOffset);
        this.dummyQuat.setFromEuler(this.dummyEuler);
        this.dummyScale.setScalar(ringPulse);
        this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.vipRingMesh.setMatrixAt(vipRingCount, this.dummyMatrix);
        vipRingCount += 1;
      }
    }

    this.visibleCount = visibleTotal;

    // Commit apenas nos buckets ativos
    const commitBucket = (b: BucketEntry, hasColor = false) => {
      b.mesh.count = b.count;
      if (b.count > 0) {
        b.mesh.instanceMatrix.needsUpdate = true;
        b.animAttr.needsUpdate = true;
        b.metaAttr.needsUpdate = true;
        if (hasColor && b.mesh.instanceColor) {
          b.mesh.instanceColor.needsUpdate = true;
        }
      }
    };

    commitBucket(this.bodyCarapace, true);
    commitBucket(this.bodyBelly);
    commitBucket(this.bodyEyesWhite);
    commitBucket(this.bodyEyesDark);

    for (const key of OUTFIT_KEYS) {
      const b = this.outfitBuckets.get(key);
      if (b) commitBucket(b);
    }
    for (const key of ACCESSORY_KEYS) {
      const b = this.accessoryBuckets.get(key);
      if (b) commitBucket(b);
    }

    this.contactShadowMesh.count = shadowCount;
    if (shadowCount > 0) this.contactShadowMesh.instanceMatrix.needsUpdate = true;

    this.vipRingMesh.count = vipRingCount;
    if (vipRingCount > 0) this.vipRingMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    for (const g of this.geometriesToDispose) g.dispose();
    for (const m of this.materialsToDispose) m.dispose();
    this.bodyCarapace.mesh.dispose();
    this.bodyBelly.mesh.dispose();
    this.bodyEyesWhite.mesh.dispose();
    this.bodyEyesDark.mesh.dispose();
    this.contactShadowMesh.dispose();
    this.vipRingMesh.dispose();
    for (const b of this.outfitBuckets.values()) b.mesh.dispose();
    for (const b of this.accessoryBuckets.values()) b.mesh.dispose();
  }
}

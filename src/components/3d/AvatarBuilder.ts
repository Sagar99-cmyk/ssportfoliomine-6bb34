import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createConfiguredGLTFLoader, disposeObject3D } from './gltfLoader';

export type AvatarExpressionKey = 'confident' | 'happy' | 'thinking' | 'winking' | 'talking';

export interface SagarHumanoidRig {
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  armature: THREE.Object3D | null;
  pelvis: THREE.Object3D;
  spine: THREE.Object3D;
  chest: THREE.Object3D;
  neck: THREE.Object3D;
  head: THREE.Object3D;
  eyeL: THREE.Object3D;
  eyeR: THREE.Object3D;
  shoulderL: THREE.Object3D;
  shoulderR: THREE.Object3D;
  upperArmL: THREE.Object3D;
  upperArmR: THREE.Object3D;
  elbowL: THREE.Object3D;
  elbowR: THREE.Object3D;
  handL: THREE.Object3D;
  handR: THREE.Object3D;
  hipL: THREE.Object3D;
  hipR: THREE.Object3D;
  kneeL: THREE.Object3D;
  kneeR: THREE.Object3D;
  footL: THREE.Object3D;
  footR: THREE.Object3D;
  pelvisBaseY: number;
  headMesh: THREE.Mesh | null;
  morphDict: Record<string, number>;
  mixer: THREE.AnimationMixer | null;
  actions: Record<string, THREE.AnimationAction>;
  activeClipName: string;
  contactShadow: THREE.Mesh;
  materials: THREE.Material[];
  isLoaded: boolean;
  setOpacity: (opacity: number) => void;
  setContactShadowVisible: (visible: boolean) => void;
  dispose: () => void;
}

export interface AvatarPoseInput {
  elapsed: number;
  dt?: number;
  speedNorm: number; // 0 = idle, ~0.55 = walk, 1.0 = run
  isRunning: boolean;
  isSitting?: boolean;
  isDriving?: boolean;
  steerAngle?: number; // -1..+1 while driving
  throttleNorm?: number; // -1..+1 while driving
  reachAmount?: number; // 0..1 natural hand-reach gesture during object interaction
  isInspectingDesk?: boolean; // gentle leaning / conversational hand state
  headYawTarget?: number;
  headPitchTarget?: number;
  expression?: AvatarExpressionKey;
}

// Module-level reusable math temporaries to avoid per-frame GC allocations
const _qParent = new THREE.Quaternion();
const _qBoneModel = new THREE.Quaternion();
const _qDesired = new THREE.Quaternion();
const _qDelta = new THREE.Quaternion();
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0.0, 'rgba(8, 10, 16, 0.52)');
  grad.addColorStop(0.5, 'rgba(8, 10, 16, 0.22)');
  grad.addColorStop(1.0, 'rgba(8, 10, 16, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function getModelSpaceQuaternion(
  node: THREE.Object3D | null,
  stopAt: THREE.Object3D,
  out: THREE.Quaternion
): THREE.Quaternion {
  out.set(0, 0, 0, 1);
  if (!node || node === stopAt) return out;
  const chain: THREE.Object3D[] = [];
  let cur: THREE.Object3D | null = node;
  while (cur && cur !== stopAt) {
    chain.push(cur);
    cur = cur.parent;
  }
  for (let i = chain.length - 1; i >= 0; i--) {
    out.multiply(chain[i].quaternion);
  }
  return out;
}

/**
 * Applies a rotation around an axis defined in avatar model space (+X left, +Y up, +Z front),
 * independent of Blender bone rest roll/orientation.
 */
function applyModelSpaceRotation(
  bone: THREE.Object3D,
  modelRoot: THREE.Object3D,
  axis: THREE.Vector3,
  angleRad: number
): void {
  if (Math.abs(angleRad) < 1e-4 || !bone.parent) return;
  getModelSpaceQuaternion(bone.parent, modelRoot, _qParent);
  _qBoneModel.copy(_qParent).multiply(bone.quaternion);
  _qDelta.setFromAxisAngle(axis, angleRad);
  _qDesired.copy(_qDelta).multiply(_qBoneModel);
  bone.quaternion.copy(_qParent).invert().multiply(_qDesired);
}

/**
 * Loads Sagar's custom Blender-crafted `sagar-executive-avatar.glb`
 * (`Armature_Sagar` with 21 real bones, 5 embedded NLA clips: Idle/Walk/Run/Sit_Executive/Talk_Gesture,
 * and 5 facial shape keys on `Mesh_SagarHead`: Blink_L/Blink_R/Smile/Talk_Open/BrowUp).
 */
export function createSagarHumanoid(
  loader?: GLTFLoader,
  options: {
    castShadow?: boolean;
    modelUrl?: string;
    onLoaded?: (rig: SagarHumanoidRig) => void;
    onError?: (err: unknown) => void;
  } = {}
): SagarHumanoidRig {
  const {
    castShadow = true,
    modelUrl = '/models/sagar-executive-avatar.glb',
    onLoaded,
    onError,
  } = options;

  const root = new THREE.Group();
  root.name = 'SagarExecutiveAvatar';

  const allMaterials: THREE.Material[] = [];
  const matOriginalOpacity = new WeakMap<THREE.Material, { opacity: number; transparent: boolean }>();

  // Soft ground contact shadow disc (keeps avatar anchored even when directional shadows are off in Lite tier)
  const shadowTex = createContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(0.86, 0.86);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.008;
  contactShadow.name = 'AvatarContactShadow';
  root.add(contactShadow);

  const rig: SagarHumanoidRig = {
    root,
    modelRoot: root,
    armature: null,
    pelvis: new THREE.Group(),
    spine: new THREE.Group(),
    chest: new THREE.Group(),
    neck: new THREE.Group(),
    head: new THREE.Group(),
    eyeL: new THREE.Group(),
    eyeR: new THREE.Group(),
    shoulderL: new THREE.Group(),
    shoulderR: new THREE.Group(),
    upperArmL: new THREE.Group(),
    upperArmR: new THREE.Group(),
    elbowL: new THREE.Group(),
    elbowR: new THREE.Group(),
    handL: new THREE.Group(),
    handR: new THREE.Group(),
    hipL: new THREE.Group(),
    hipR: new THREE.Group(),
    kneeL: new THREE.Group(),
    kneeR: new THREE.Group(),
    footL: new THREE.Group(),
    footR: new THREE.Group(),
    pelvisBaseY: 0.88,
    headMesh: null,
    morphDict: {},
    mixer: null,
    actions: {},
    activeClipName: '',
    contactShadow,
    materials: allMaterials,
    isLoaded: false,
    setOpacity: (op: number) => {
      const clamped = Math.max(0, Math.min(1, op));
      shadowMat.opacity = 0.72 * clamped;
      for (const m of allMaterials) {
        const orig = matOriginalOpacity.get(m);
        if ('transparent' in m && 'opacity' in m) {
          const baseOp = orig ? orig.opacity : 1;
          const baseTrans = orig ? orig.transparent : false;
          m.transparent = clamped < 0.99 || baseTrans;
          m.opacity = baseOp * clamped;
        }
      }
    },
    setContactShadowVisible: (visible: boolean) => {
      contactShadow.visible = visible;
    },
    dispose: () => {
      rig.mixer?.stopAllAction();
      disposeObject3D(root);
      shadowTex.dispose();
    },
  };

  const activeLoader = loader || createConfiguredGLTFLoader();

  activeLoader.load(
    modelUrl,
    (gltf) => {
      const model = gltf.scene;
      rig.modelRoot = model;

      model.traverse((child) => {
        switch (child.name) {
          case 'Armature_Sagar':
            rig.armature = child;
            break;
          case 'Hips':
          case 'Joint_Pelvis':
            rig.pelvis = child;
            if (child.position.y > 0.35) rig.pelvisBaseY = child.position.y;
            break;
          case 'Spine':
          case 'Joint_Spine':
            rig.spine = child;
            break;
          case 'Chest':
            rig.chest = child;
            break;
          case 'Neck':
          case 'Joint_Neck':
            rig.neck = child;
            break;
          case 'Head':
          case 'Joint_Head':
            rig.head = child;
            break;
          case 'Eye_L':
            rig.eyeL = child;
            break;
          case 'Eye_R':
            rig.eyeR = child;
            break;
          case 'Shoulder_L':
          case 'Joint_Shoulder_L':
            rig.shoulderL = child;
            break;
          case 'Shoulder_R':
          case 'Joint_Shoulder_R':
            rig.shoulderR = child;
            break;
          case 'UpperArm_L':
            rig.upperArmL = child;
            break;
          case 'UpperArm_R':
            rig.upperArmR = child;
            break;
          case 'Forearm_L':
          case 'Joint_Elbow_L':
            rig.elbowL = child;
            break;
          case 'Forearm_R':
          case 'Joint_Elbow_R':
            rig.elbowR = child;
            break;
          case 'Hand_L':
          case 'Joint_Hand_L':
            rig.handL = child;
            break;
          case 'Hand_R':
          case 'Joint_Hand_R':
            rig.handR = child;
            break;
          case 'Thigh_L':
          case 'Joint_Hip_L':
            rig.hipL = child;
            break;
          case 'Thigh_R':
          case 'Joint_Hip_R':
            rig.hipR = child;
            break;
          case 'Shin_L':
          case 'Joint_Knee_L':
            rig.kneeL = child;
            break;
          case 'Shin_R':
          case 'Joint_Knee_R':
            rig.kneeR = child;
            break;
          case 'Foot_L':
          case 'Joint_Foot_L':
            rig.footL = child;
            break;
          case 'Foot_R':
          case 'Joint_Foot_R':
            rig.footR = child;
            break;
        }

        if ((child as THREE.Mesh).isMesh) {
          const mesh = child as THREE.Mesh;
          const isLens = mesh.name.startsWith('GlassLens');
          mesh.castShadow = castShadow && !isLens;
          mesh.receiveShadow = !isLens;
          mesh.frustumCulled = false; // Skinned bounding boxes can clip near camera otherwise

          if (mesh.name === 'Mesh_SagarHead' && mesh.morphTargetDictionary) {
            rig.headMesh = mesh;
            rig.morphDict = mesh.morphTargetDictionary;
          }

          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            if (!m) continue;
            if (!matOriginalOpacity.has(m)) {
              if (isLens && 'opacity' in m) {
                m.transparent = true;
                m.opacity = Math.min(0.28, m.opacity || 0.24);
              }
              matOriginalOpacity.set(m, {
                opacity: 'opacity' in m ? m.opacity : 1,
                transparent: 'transparent' in m ? Boolean(m.transparent) : false,
              });
              allMaterials.push(m);
            }
          }
        }
      });

      // Initialize AnimationMixer with all embedded NLA animation clips
      if (gltf.animations && gltf.animations.length > 0) {
        const mixer = new THREE.AnimationMixer(model);
        rig.mixer = mixer;
        for (const clip of gltf.animations) {
          const action = mixer.clipAction(clip);
          action.enabled = true;
          action.setEffectiveWeight(clip.name === 'Idle' ? 1 : 0);
          action.play();
          rig.actions[clip.name] = action;
        }
        rig.activeClipName = rig.actions.Idle ? 'Idle' : gltf.animations[0].name;
      }

      rig.isLoaded = true;
      root.add(model);
      onLoaded?.(rig);
    },
    undefined,
    (err) => {
      onError?.(err);
    }
  );

  return rig;
}

function setMorphValue(rig: SagarHumanoidRig, key: string, target: number, lerpAlpha = 0.35): void {
  const mesh = rig.headMesh;
  if (!mesh || !mesh.morphTargetInfluences) return;
  const idx = rig.morphDict[key];
  if (idx === undefined) return;
  const cur = mesh.morphTargetInfluences[idx] ?? 0;
  mesh.morphTargetInfluences[idx] = THREE.MathUtils.lerp(cur, target, lerpAlpha);
}

/**
 * Updates articulated skeletal clips + character-space procedural bio-motion:
 * - Blends `Idle`, `Walk`, `Run`, `Sit_Executive`, and `Talk_Gesture` smoothly via THREE.AnimationMixer
 * - Drives real `Blink_L`/`Blink_R`, `Smile`, `Talk_Open`, `BrowUp` morph targets on `Mesh_SagarHead`
 * - Applies character-space quaternion overrides for gaze tracking, desk reach, and car driving
 */
export function updateHumanoidPose(rig: SagarHumanoidRig, input: AvatarPoseInput): void {
  if (!rig.isLoaded) return;

  const {
    elapsed,
    dt = 0.016,
    speedNorm,
    isRunning,
    isSitting = false,
    isDriving = false,
    steerAngle = 0,
    throttleNorm = 0,
    reachAmount = 0,
    isInspectingDesk = false,
    headYawTarget = 0,
    headPitchTarget = 0,
    expression = 'confident',
  } = input;

  // 1. Facial Morph Targets: Natural randomized blink + occasional double-blink + expression
  const cyclePos = elapsed % 4.65;
  const primaryBlink = cyclePos > 4.46 && cyclePos < 4.60;
  const doubleBlink = Math.floor(elapsed / 4.65) % 4 === 1 && cyclePos > 4.66 && cyclePos < 4.78;
  const isBlinking = primaryBlink || doubleBlink;

  const blinkLeftTarget = isBlinking ? 1.0 : 0.0;
  const blinkRightTarget = expression === 'winking' ? 0.96 : isBlinking ? 1.0 : 0.0;

  let smileTarget = 0.22;
  let browTarget = 0.04;
  let talkTarget = 0.0;

  if (expression === 'happy') {
    smileTarget = 0.85;
    browTarget = 0.14;
  } else if (expression === 'thinking') {
    smileTarget = 0.06;
    browTarget = 0.42;
  } else if (expression === 'winking') {
    smileTarget = 0.70;
    browTarget = 0.18;
  } else if (expression === 'talking') {
    smileTarget = 0.32;
    talkTarget = 0.12 + (Math.sin(elapsed * 9.5) * 0.5 + 0.5) * 0.28;
  } else if (isInspectingDesk) {
    smileTarget = 0.28;
    browTarget = 0.12;
  }

  setMorphValue(rig, 'Blink_L', blinkLeftTarget, 0.55);
  setMorphValue(rig, 'Blink_R', blinkRightTarget, 0.55);
  setMorphValue(rig, 'Smile', smileTarget, 0.12);
  setMorphValue(rig, 'BrowUp', browTarget, 0.12);
  setMorphValue(rig, 'Talk_Open', talkTarget, 0.25);

  // 2. AnimationMixer Clip Selection & Smooth Weight Blending
  if (rig.mixer) {
    let targetClip = 'Idle';
    if (isDriving || isSitting) {
      targetClip = rig.actions.Sit_Executive ? 'Sit_Executive' : 'Idle';
    } else if (speedNorm > 0.70 || (isRunning && speedNorm > 0.25)) {
      targetClip = rig.actions.Run ? 'Run' : rig.actions.Walk ? 'Walk' : 'Idle';
    } else if (speedNorm > 0.05) {
      targetClip = rig.actions.Walk ? 'Walk' : 'Idle';
    } else if (isInspectingDesk && rig.actions.Talk_Gesture) {
      targetClip = 'Talk_Gesture';
    }

    const blendAlpha = Math.min(1, dt * 8.5);
    for (const [name, action] of Object.entries(rig.actions)) {
      const targetWeight = name === targetClip ? 1 : 0;
      const curWeight = action.getEffectiveWeight();
      const nextWeight = THREE.MathUtils.lerp(curWeight, targetWeight, blendAlpha);
      action.setEffectiveWeight(nextWeight < 0.005 && targetWeight === 0 ? 0 : nextWeight);

      if (name === 'Walk') {
        action.setEffectiveTimeScale(0.75 + Math.min(1, speedNorm) * 0.95);
      } else if (name === 'Run') {
        action.setEffectiveTimeScale(0.95 + Math.min(1, speedNorm) * 0.55);
      } else if (name === 'Sit_Executive' && isDriving) {
        action.setEffectiveTimeScale(0.35);
      } else {
        action.setEffectiveTimeScale(1.0);
      }
    }

    rig.activeClipName = targetClip;
    rig.mixer.update(Math.min(dt, 0.05));
  }

  // Hide ground disc while seated inside car cabin
  rig.contactShadow.visible = !isDriving;

  // 3. Character-Space Procedural Overrides (applied cleanly on top of current AnimationMixer frame)
  const breath = Math.sin(elapsed * 1.65);

  if (isDriving) {
    // Drop slightly into GT Coupe driver seat cushion and extend arms to steering wheel
    const roadJitter = Math.sin(elapsed * 22.0) * 0.002 * Math.min(1, Math.abs(throttleNorm));
    rig.pelvis.position.y -= 0.065 - roadJitter;
    rig.pelvis.position.x -= steerAngle * 0.015;

    applyModelSpaceRotation(rig.chest, rig.modelRoot, _axisX, -0.06 + breath * 0.01);
    applyModelSpaceRotation(rig.chest, rig.modelRoot, _axisZ, -steerAngle * 0.05);

    // Raise arms forward toward 10-and-2 steering wheel grip
    const wheelRoll = steerAngle * 0.28;
    applyModelSpaceRotation(rig.upperArmL, rig.modelRoot, _axisX, -0.72 + wheelRoll);
    applyModelSpaceRotation(rig.elbowL, rig.modelRoot, _axisX, -0.22);
    applyModelSpaceRotation(rig.upperArmR, rig.modelRoot, _axisX, -0.72 - wheelRoll);
    applyModelSpaceRotation(rig.elbowR, rig.modelRoot, _axisX, -0.22);

    // Extend legs slightly toward pedals
    applyModelSpaceRotation(rig.hipL, rig.modelRoot, _axisX, 0.16);
    applyModelSpaceRotation(rig.kneeL, rig.modelRoot, _axisX, -0.32);
    applyModelSpaceRotation(rig.hipR, rig.modelRoot, _axisX, 0.16 - Math.max(0, throttleNorm) * 0.08);
    applyModelSpaceRotation(rig.kneeR, rig.modelRoot, _axisX, -0.32);
    applyModelSpaceRotation(rig.footR, rig.modelRoot, _axisX, Math.max(0, throttleNorm) * 0.18);

    applyModelSpaceRotation(rig.neck, rig.modelRoot, _axisY, steerAngle * 0.18);
    applyModelSpaceRotation(rig.head, rig.modelRoot, _axisY, headYawTarget + steerAngle * 0.16);
    applyModelSpaceRotation(rig.head, rig.modelRoot, _axisX, -headPitchTarget - 0.02);
    return;
  }

  // Natural hand-reach gesture when opening laptops, doors, phone, or CV book
  const r = Math.max(0, Math.min(1, reachAmount));
  if (r > 0.01) {
    applyModelSpaceRotation(rig.chest, rig.modelRoot, _axisX, r * 0.07);
    applyModelSpaceRotation(rig.upperArmR, rig.modelRoot, _axisX, -r * 0.68);
    applyModelSpaceRotation(rig.elbowR, rig.modelRoot, _axisX, -r * 0.42);
  }

  // Subtle gaze & idle head/eye life
  const idleGlanceYaw = speedNorm < 0.05 && !isSitting ? Math.sin(elapsed * 0.55) * 0.045 : 0;
  const clampedYaw = THREE.MathUtils.clamp(headYawTarget + idleGlanceYaw, -0.55, 0.55);
  const clampedPitch = THREE.MathUtils.clamp(headPitchTarget, -0.32, 0.32);

  if (Math.abs(clampedYaw) > 1e-4) {
    applyModelSpaceRotation(rig.neck, rig.modelRoot, _axisY, clampedYaw * 0.35);
    applyModelSpaceRotation(rig.head, rig.modelRoot, _axisY, clampedYaw * 0.65);
    applyModelSpaceRotation(rig.eyeL, rig.modelRoot, _axisY, clampedYaw * 0.18);
    applyModelSpaceRotation(rig.eyeR, rig.modelRoot, _axisY, clampedYaw * 0.18);
  }
  if (Math.abs(clampedPitch) > 1e-4 || isBlinking) {
    const pitchDelta = -clampedPitch + (isBlinking ? 0.015 : 0);
    applyModelSpaceRotation(rig.neck, rig.modelRoot, _axisX, pitchDelta * 0.3);
    applyModelSpaceRotation(rig.head, rig.modelRoot, _axisX, pitchDelta * 0.7);
  }
}

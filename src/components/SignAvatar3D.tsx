import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { HAND_SHAPE_MAP } from '../data/bdslDataset';
import type {
  BodyZone,
  FingerDirection,
  FingerRigPose,
  HandPoseSpec,
  MotionType,
  PalmOrientation,
  SignSequenceStep,
} from '../types/signtalk';

interface SignAvatar3DProps {
  steps: SignSequenceStep[];
  currentStepIndex: number;
  isPlaying: boolean;
  playbackSpeed: number; // 0.35 | 0.6 | 1.0
  onStepComplete?: () => void;
  highlightSignName?: string;
}

interface FingerBones {
  proximal: THREE.Group;
  middle: THREE.Group;
  distal: THREE.Group;
  baseSpreadZ: number;
  restCurl: number;
}

interface ArmRig {
  side: 'right' | 'left';
  baseShoulderPos: THREE.Vector3;
  shoulderPos: THREE.Vector3;
  clavicleOffset: THREE.Vector3;
  upperArm: THREE.Group;
  forearm: THREE.Group;
  wrist: THREE.Group;
  handRoot: THREE.Group;
  thumbBase: THREE.Group;
  thumbProx: THREE.Group;
  thumbDist: THREE.Group;
  fingers: FingerBones[];
}

const UPPER_LEN = 0.275;
const FORE_LEN = 0.248;

// Reusable module-scope math objects (zero GC in render loop)
const _targetPos = new THREE.Vector3();
const _shoulderToTarget = new THREE.Vector3();
const _poleDir = new THREE.Vector3();
const _elbowPos = new THREE.Vector3();
const _upperDir = new THREE.Vector3();
const _foreDir = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, -1, 0);
const _quatA = new THREE.Quaternion();
const _quatB = new THREE.Quaternion();
const _euler = new THREE.Euler();

// Anatomically balanced anchors relative to character root (y = 0.05 pedestal top)
const ZONE_ANCHORS_RIGHT: Record<BodyZone, [number, number, number]> = {
  waist: [0.16, 0.78, 0.22],
  chest: [0.125, 1.04, 0.275],
  shoulder: [0.215, 1.21, 0.22],
  chin: [0.065, 1.33, 0.245],
  mouth: [0.05, 1.375, 0.255],
  nose: [0.04, 1.415, 0.265],
  cheek: [0.105, 1.39, 0.225],
  ear: [0.145, 1.42, 0.11],
  forehead: [0.095, 1.48, 0.22],
  head: [0.15, 1.505, 0.165],
  face: [0.08, 1.4, 0.275],
};

function getZoneAnchor(zone: BodyZone, side: 'right' | 'left', out: THREE.Vector3): THREE.Vector3 {
  const base = ZONE_ANCHORS_RIGHT[zone] || ZONE_ANCHORS_RIGHT.chest;
  const xSign = side === 'right' ? 1 : -1;
  out.set(-base[0] * xSign, base[1], base[2]);
  return out;
}

function getTargetWristEuler(
  palm: PalmOrientation,
  direction: FingerDirection,
  side: 'right' | 'left',
  out: THREE.Euler,
): THREE.Euler {
  const s = side === 'right' ? 1 : -1;
  let rx = 0;
  let ry = 0;
  let rz = 0;

  if (direction === 'up') {
    rx = -0.06;
  } else if (direction === 'down') {
    rx = Math.PI * 0.96;
  } else if (direction === 'front') {
    rx = Math.PI * 0.46;
  } else if (direction === 'back') {
    rx = -Math.PI * 0.42;
  } else if (direction === 'inward') {
    rz = -Math.PI * 0.46 * s;
  } else if (direction === 'outward') {
    rz = Math.PI * 0.44 * s;
  } else if (direction === 'facing') {
    rz = -Math.PI * 0.4 * s;
  }

  if (palm === 'front') {
    ry = -0.08 * s;
  } else if (palm === 'back') {
    ry = Math.PI;
  } else if (palm === 'inward' || palm === 'facing') {
    ry = -Math.PI * 0.46 * s;
  } else if (palm === 'outward') {
    ry = Math.PI * 0.46 * s;
  } else if (palm === 'down') {
    if (direction === 'front') ry = 0;
    else if (direction === 'inward') rx = Math.PI * 0.44;
    else ry = Math.PI * 0.85;
  } else if (palm === 'up') {
    if (direction === 'front') {
      rx = Math.PI * 0.48;
      ry = Math.PI;
    } else {
      ry = Math.PI * 0.48 * s;
    }
  }

  out.set(rx, ry, rz, 'YXZ');
  return out;
}

function easeInOutSine(t: number): number {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

function applyMotionOffset(
  motion: MotionType,
  phase: number,
  side: 'right' | 'left',
  pos: THREE.Vector3,
  euler: THREE.Euler,
): number {
  const s = side === 'right' ? 1 : -1;
  const tau = Math.PI * 2;
  const smoothP = easeInOutSine(phase);
  let morphProgress = 0;

  switch (motion) {
    case 'circle':
    case 'circle2': {
      const cycles = motion === 'circle2' ? 2 : 1;
      const a = smoothP * tau * cycles;
      pos.x += Math.cos(a) * 0.062 * s;
      pos.z += Math.sin(a) * 0.048;
      pos.y += Math.sin(a) * 0.025;
      euler.z += Math.sin(a) * 0.06 * s;
      break;
    }
    case 'tap2':
    case 'tap3': {
      const taps = motion === 'tap3' ? 3 : 2;
      const wave = Math.abs(Math.sin(phase * Math.PI * taps));
      pos.z -= wave * 0.036;
      pos.y -= wave * 0.018;
      euler.x += wave * 0.06;
      break;
    }
    case 'forward': {
      const p = Math.sin(phase * Math.PI);
      pos.z += p * 0.125;
      euler.x += p * 0.08;
      break;
    }
    case 'backward': {
      const p = Math.sin(phase * Math.PI);
      pos.z -= p * 0.095;
      pos.y += p * 0.04;
      break;
    }
    case 'up': {
      const p = Math.sin(phase * Math.PI);
      pos.y += p * 0.12;
      break;
    }
    case 'down': {
      const p = Math.sin(phase * Math.PI);
      pos.y -= p * 0.11;
      morphProgress = Math.min(1, phase * 1.4);
      break;
    }
    case 'upDown': {
      const wave = Math.sin(smoothP * tau * 2);
      pos.y += wave * 0.045;
      break;
    }
    case 'sideToSide': {
      const wave = Math.sin(smoothP * tau * 1.5);
      pos.x += wave * 0.075 * s;
      euler.y += wave * 0.12 * s;
      break;
    }
    case 'arcOut': {
      const a = smoothP * Math.PI;
      pos.x -= Math.sin(a) * 0.105 * s;
      pos.y += Math.sin(a) * 0.06;
      pos.z += Math.sin(a) * 0.05;
      euler.y -= Math.sin(a) * 0.16 * s;
      morphProgress = Math.min(1, phase * 1.3);
      break;
    }
    case 'arcIn': {
      const a = smoothP * Math.PI;
      pos.x += Math.sin(a) * 0.088 * s;
      pos.z += Math.sin(a) * 0.042;
      break;
    }
    case 'spreadOut': {
      const p = Math.sin(phase * Math.PI);
      pos.x -= p * 0.12 * s;
      morphProgress = Math.min(1, phase * 1.3);
      break;
    }
    case 'comeTogether': {
      const p = Math.sin(phase * Math.PI);
      pos.x += (1 - p) * 0.08 * s;
      break;
    }
    case 'wristTwist': {
      const tw = Math.sin(smoothP * tau);
      euler.y += tw * 0.65 * s;
      morphProgress = Math.min(1, phase * 1.3);
      break;
    }
    case 'shake': {
      const vib = Math.sin(phase * tau * 3.5);
      pos.x += vib * 0.018;
      pos.y += Math.cos(phase * tau * 3.5) * 0.012;
      break;
    }
    case 'rectDraw': {
      const seg = phase * 4;
      const r = 0.065;
      if (seg < 1) {
        pos.x -= seg * r * s;
      } else if (seg < 2) {
        pos.x -= r * s;
        pos.y -= (seg - 1) * r;
      } else if (seg < 3) {
        pos.x -= (1 - (seg - 2)) * r * s;
        pos.y -= r;
      } else {
        pos.y -= (1 - (seg - 3)) * r;
      }
      break;
    }
    case 'xDraw': {
      if (phase < 0.5) {
        const t = phase * 2;
        pos.x += 0.05 - t * 0.1;
        pos.y += 0.05 - t * 0.1;
      } else {
        const t = (phase - 0.5) * 2;
        pos.x += -0.05 + t * 0.1;
        pos.y += 0.05 - t * 0.1;
      }
      break;
    }
    case 'morph': {
      morphProgress = (Math.sin(phase * Math.PI - Math.PI / 2) + 1) * 0.5;
      pos.z += Math.sin(phase * Math.PI) * 0.035;
      break;
    }
    case 'wave': {
      euler.z += Math.sin(smoothP * tau * 2) * 0.2;
      break;
    }
    default:
      break;
  }
  return morphProgress;
}

function solveTwoBoneIK(
  shoulderPos: THREE.Vector3,
  targetWristPos: THREE.Vector3,
  side: 'right' | 'left',
  upperArm: THREE.Group,
  forearm: THREE.Group,
): void {
  _shoulderToTarget.subVectors(targetWristPos, shoulderPos);
  const rawDist = _shoulderToTarget.length();
  const maxReach = UPPER_LEN + FORE_LEN - 0.018;
  const minReach = 0.12;
  const d = Math.max(minReach, Math.min(maxReach, rawDist));

  if (rawDist > 1e-4) {
    _shoulderToTarget.multiplyScalar(1 / rawDist);
  } else {
    _shoulderToTarget.set(0, -1, 0);
  }

  const cosAngle = Math.max(
    -1,
    Math.min(1, (UPPER_LEN * UPPER_LEN + d * d - FORE_LEN * FORE_LEN) / (2 * UPPER_LEN * d)),
  );
  const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

  const s = side === 'right' ? 1 : -1;
  // Natural outward-downward-rear elbow pole so elbows never clip the ribs
  _poleDir.set(-0.72 * s, -0.74, -0.28).normalize();
  const dot = _poleDir.dot(_shoulderToTarget);
  _poleDir.addScaledVector(_shoulderToTarget, -dot);
  if (_poleDir.lengthSq() < 1e-4) {
    _poleDir.set(-1 * s, 0, -0.2).normalize();
  } else {
    _poleDir.normalize();
  }

  _elbowPos
    .copy(shoulderPos)
    .addScaledVector(_shoulderToTarget, UPPER_LEN * cosAngle)
    .addScaledVector(_poleDir, UPPER_LEN * sinAngle);

  _upperDir.subVectors(_elbowPos, shoulderPos).normalize();
  _foreDir.subVectors(targetWristPos, _elbowPos).normalize();

  upperArm.position.copy(shoulderPos);
  _quatA.setFromUnitVectors(_upAxis, _upperDir);
  upperArm.quaternion.copy(_quatA);

  forearm.position.set(0, -UPPER_LEN, 0);
  _quatB.copy(_quatA).invert();
  _foreDir.applyQuaternion(_quatB).normalize();
  forearm.quaternion.setFromUnitVectors(_upAxis, _foreDir);
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Procedural soft radial studio backdrop vignette texture for clear silhouette & hair separation */
function createStudioBackdropTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(w * 0.5, h * 0.36, 40, w * 0.5, h * 0.45, w * 0.72);
  grad.addColorStop(0, '#33445f');
  grad.addColorStop(0.45, '#1e2a3f');
  grad.addColorStop(1, '#0e1522');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** High-resolution warm South Asian portrait skin texture with micro-grain, subsurface tones, feathered brows, nostrils & natural lips */
function createRealisticFaceTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Base warm golden-olive South Asian skin tone
  ctx.fillStyle = '#c88d68';
  ctx.fillRect(0, 0, w, h);

  // Subtle deterministic skin pore/tone variation
  for (let i = 0; i < 4200; i++) {
    const px = ((i * 7331) % 1000) / 1000 * w;
    const py = ((i * 4999) % 1000) / 1000 * h;
    const r = 1 + (i % 3) * 0.65;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(235, 190, 155, 0.045)' : 'rgba(130, 76, 52, 0.05)';
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Matches SphereGeometry(1, 72, 56, -Math.PI * 0.5, Math.PI * 2) UV mapping (front = +Z)
  const toXY = (phiOffset: number, theta: number): [number, number] => {
    const u = 0.5 + phiOffset / (Math.PI * 2);
    const v = 1 - theta / Math.PI;
    return [u * w, (1 - v) * h];
  };

  // Forehead soft illumination
  const [fx, fy] = toXY(0, 1.28);
  const foreGrad = ctx.createRadialGradient(fx, fy, 12, fx, fy, 130);
  foreGrad.addColorStop(0, 'rgba(232, 185, 150, 0.44)');
  foreGrad.addColorStop(1, 'rgba(232, 185, 150, 0)');
  ctx.fillStyle = foreGrad;
  ctx.fillRect(0, 0, w, h);

  // Jaw & chin warm shadow contouring
  const [jx, jy] = toXY(0, 2.38);
  const jawGrad = ctx.createRadialGradient(jx, jy, 18, jx, jy, 175);
  jawGrad.addColorStop(0, 'rgba(132, 74, 48, 0.34)');
  jawGrad.addColorStop(1, 'rgba(132, 74, 48, 0)');
  ctx.fillStyle = jawGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft temples contour
  [-0.65, 0.65].forEach((phi) => {
    const [tx, ty] = toXY(phi, 1.55);
    const tGrad = ctx.createRadialGradient(tx, ty, 12, tx, ty, 120);
    tGrad.addColorStop(0, 'rgba(128, 72, 48, 0.25)');
    tGrad.addColorStop(1, 'rgba(128, 72, 48, 0)');
    ctx.fillStyle = tGrad;
    ctx.fillRect(0, 0, w, h);
  });

  // Natural warm cheek blush (subsurface blood flow)
  [-0.36, 0.36].forEach((phi) => {
    const [cx, cy] = toXY(phi, 1.72);
    const blush = ctx.createRadialGradient(cx, cy, 4, cx, cy, 62);
    blush.addColorStop(0, 'rgba(196, 98, 86, 0.26)');
    blush.addColorStop(1, 'rgba(196, 98, 86, 0)');
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.arc(cx, cy, 64, 0, Math.PI * 2);
    ctx.fill();
  });

  // Subtle nose bridge highlight & nostril shadows
  const [nbx, nby] = toXY(0, 1.66);
  const noseHi = ctx.createRadialGradient(nbx, nby - 20, 2, nbx, nby, 42);
  noseHi.addColorStop(0, 'rgba(242, 200, 168, 0.38)');
  noseHi.addColorStop(1, 'rgba(242, 200, 168, 0)');
  ctx.fillStyle = noseHi;
  ctx.fillRect(nbx - 45, nby - 60, 90, 90);

  [-0.085, 0.085].forEach((phi) => {
    const [nx, ny] = toXY(phi, 1.81);
    const nShadow = ctx.createRadialGradient(nx, ny, 1, nx, ny, 12);
    nShadow.addColorStop(0, 'rgba(92, 46, 32, 0.6)');
    nShadow.addColorStop(1, 'rgba(92, 46, 32, 0)');
    ctx.fillStyle = nShadow;
    ctx.beginPath();
    ctx.ellipse(nx, ny, 10, 6, phi > 0 ? 0.25 : -0.25, 0, Math.PI * 2);
    ctx.fill();
  });

  // Soft philtrum depression between nose and upper lip
  const [phx, phy] = toXY(0, 1.89);
  const phGrad = ctx.createLinearGradient(phx - 8, phy, phx + 8, phy);
  phGrad.addColorStop(0, 'rgba(122, 68, 46, 0)');
  phGrad.addColorStop(0.5, 'rgba(122, 68, 46, 0.22)');
  phGrad.addColorStop(1, 'rgba(122, 68, 46, 0)');
  ctx.fillStyle = phGrad;
  ctx.fillRect(phx - 10, phy - 14, 20, 26);

  // Eye socket AO & soft upper crease
  [-0.29, 0.29].forEach((phi) => {
    const [ex, ey] = toXY(phi, 1.49);
    const eyeShade = ctx.createRadialGradient(ex, ey - 2, 4, ex, ey, 38);
    eyeShade.addColorStop(0, 'rgba(104, 58, 42, 0.36)');
    eyeShade.addColorStop(0.65, 'rgba(128, 72, 52, 0.14)');
    eyeShade.addColorStop(1, 'rgba(128, 72, 52, 0)');
    ctx.fillStyle = eyeShade;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 40, 24, 0, 0, Math.PI * 2);
    ctx.fill();
  });

  // Feathered individual-hair eyebrows
  [-1, 1].forEach((side) => {
    const [bx0, by0] = toXY(side * 0.135, 1.355);
    const [bx1, by1] = toXY(side * 0.295, 1.305);
    const [bx2, by2] = toXY(side * 0.435, 1.348);

    ctx.save();
    for (let i = 0; i < 42; i++) {
      const t = i / 41;
      const omt = 1 - t;
      const px = omt * omt * bx0 + 2 * omt * t * bx1 + t * t * bx2;
      const py = omt * omt * by0 + 2 * omt * t * by1 + t * t * by2;
      const dx = 2 * omt * (bx1 - bx0) + 2 * t * (bx2 - bx1);
      const dy = 2 * omt * (by1 - by0) + 2 * t * (by2 - by1);
      const len = Math.hypot(dx, dy) || 1;
      const thickness = (1 - Math.abs(t - 0.35) * 1.1) * 7 + 2;

      ctx.strokeStyle = i % 3 === 0 ? 'rgba(40, 26, 20, 0.72)' : 'rgba(22, 15, 12, 0.88)';
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px, py + thickness * 0.45);
      ctx.lineTo(px + (dx / len) * 6, py - thickness * 0.55);
      ctx.stroke();
    }
    ctx.restore();
  });

  // Natural South Asian warm rose-terracotta lips with soft Cupid's bow & light sheen
  const [lx, ly] = toXY(0, 1.985);
  ctx.save();
  ctx.fillStyle = 'rgba(154, 72, 68, 0.88)';
  ctx.beginPath();
  ctx.moveTo(lx - 34, ly + 1);
  ctx.quadraticCurveTo(lx - 13, ly - 10, lx, ly - 4);
  ctx.quadraticCurveTo(lx + 13, ly - 10, lx + 34, ly + 1);
  ctx.quadraticCurveTo(lx, ly + 5, lx - 34, ly + 1);
  ctx.fill();

  ctx.fillStyle = 'rgba(176, 88, 82, 0.9)';
  ctx.beginPath();
  ctx.moveTo(lx - 30, ly + 2);
  ctx.quadraticCurveTo(lx, ly + 19, lx + 30, ly + 2);
  ctx.quadraticCurveTo(lx, ly + 5, lx - 30, ly + 2);
  ctx.fill();

  // Subtle lower-lip moist highlight
  const lipHi = ctx.createRadialGradient(lx, ly + 9, 1, lx, ly + 9, 14);
  lipHi.addColorStop(0, 'rgba(252, 210, 198, 0.4)');
  lipHi.addColorStop(1, 'rgba(252, 210, 198, 0)');
  ctx.fillStyle = lipHi;
  ctx.beginPath();
  ctx.ellipse(lx, ly + 9, 16, 6, 0, 0, Math.PI * 2);
  ctx.fill();

  // Lip parting line
  ctx.strokeStyle = 'rgba(84, 34, 32, 0.72)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(lx - 33, ly + 1.5);
  ctx.quadraticCurveTo(lx, ly + 4.8, lx + 33, ly + 1.5);
  ctx.stroke();

  // Soft mouth corner dimples
  [-34, 34].forEach((ox) => {
    const cg = ctx.createRadialGradient(lx + ox, ly + 1, 1, lx + ox, ly + 1, 8);
    cg.addColorStop(0, 'rgba(98, 52, 38, 0.35)');
    cg.addColorStop(1, 'rgba(98, 52, 38, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(lx + ox, ly + 1, 8, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();

  // Subtle hairline shadow across top forehead so hair blends organically
  const [hx, hy] = toXY(0, 1.05);
  const hlShadow = ctx.createLinearGradient(hx, hy - 35, hx, hy + 55);
  hlShadow.addColorStop(0, 'rgba(28, 18, 14, 0.52)');
  hlShadow.addColorStop(0.5, 'rgba(42, 24, 18, 0.16)');
  hlShadow.addColorStop(1, 'rgba(42, 24, 18, 0)');
  ctx.fillStyle = hlShadow;
  ctx.fillRect(0, 0, w, hy + 60);

  // Subtle small dark bindi (cultural touch optional — very delicate dot)
  const [bdx, bdy] = toXY(0, 1.38);
  ctx.fillStyle = 'rgba(130, 32, 38, 0.85)';
  ctx.beginPath();
  ctx.arc(bdx, bdy, 3.6, 0, Math.PI * 2);
  ctx.fill();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  // Linear micro-pore bump map
  const bCanvas = document.createElement('canvas');
  bCanvas.width = 512;
  bCanvas.height = 512;
  const bCtx = bCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6000; i++) {
    const px = ((i * 6131) % 1000) / 1000 * 512;
    const py = ((i * 3571) % 1000) / 1000 * 512;
    const v = 116 + (i % 24);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(px, py, 1.6, 1.6);
  }
  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  // Linear roughness map (slightly smoother on forehead/nose/lips, matte on cheeks)
  const rCanvas = document.createElement('canvas');
  rCanvas.width = 512;
  rCanvas.height = 512;
  const rCtx = rCanvas.getContext('2d')!;
  rCtx.fillStyle = '#9e9e9e'; // ~0.62 roughness base
  rCtx.fillRect(0, 0, 512, 512);
  const tZone = rCtx.createRadialGradient(256, 235, 10, 256, 235, 110);
  tZone.addColorStop(0, '#727272'); // softer specular on nose/forehead
  tZone.addColorStop(1, 'rgba(158,158,158,0)');
  rCtx.fillStyle = tZone;
  rCtx.fillRect(0, 0, 512, 512);
  const roughnessMap = new THREE.CanvasTexture(rCanvas);

  return { map, bumpMap, roughnessMap };
}

/** High-resolution realistic warm skin texture for arms/hands/neck */
function createBodySkinTexture(baseHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 1600; i++) {
    const x = ((i * 2131) % 1000) / 1000 * size;
    const y = ((i * 4219) % 1000) / 1000 * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,220,190,0.04)' : 'rgba(95,52,32,0.045)';
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** Detailed radial-fiber dark-brown South Asian iris with limbal ring and crisp sclera */
function createIrisTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = size / 2;

  // Natural warm-tinted sclera (not sterile flat white)
  const scleraGrad = ctx.createRadialGradient(c, c, size * 0.14, c, c, size * 0.48);
  scleraGrad.addColorStop(0, '#f5f1ec');
  scleraGrad.addColorStop(0.65, '#ece4dc');
  scleraGrad.addColorStop(1, '#d8c5be');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(0, 0, size, size);

  const irisRadius = size * 0.148;
  const grad = ctx.createRadialGradient(c, c, 8, c, c, irisRadius);
  grad.addColorStop(0, '#090605');
  grad.addColorStop(0.32, '#24140d');
  grad.addColorStop(0.75, '#4b2c1a');
  grad.addColorStop(0.92, '#24130b');
  grad.addColorStop(1, '#0e0907'); // strong natural limbal ring

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(c, c, irisRadius, 0, Math.PI * 2);
  ctx.fill();

  // Radial iris fibers
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(138, 92, 54, 0.34)' : 'rgba(58, 34, 18, 0.45)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * 14, c + Math.sin(a) * 14);
    ctx.lineTo(c + Math.cos(a) * (irisRadius * 0.9), c + Math.sin(a) * (irisRadius * 0.9));
    ctx.stroke();
  }

  // Deep pupil
  ctx.fillStyle = '#050404';
  ctx.beginPath();
  ctx.arc(c, c, size * 0.064, 0, Math.PI * 2);
  ctx.fill();

  // Crisp studio window catchlight
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.beginPath();
  ctx.ellipse(c - size * 0.044, c - size * 0.046, size * 0.022, size * 0.015, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.beginPath();
  ctx.arc(c + size * 0.036, c + size * 0.038, size * 0.009, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createFabricTexture(
  baseHex: string,
  weaveHex: string,
  maxAnisotropy: number,
  repeat = 6,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = weaveHex;
  ctx.lineWidth = 1;
  for (let i = 0; i < size; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createHairTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#120e0d';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = (i / 420) * size;
    ctx.strokeStyle =
      i % 5 === 0
        ? 'rgba(72, 50, 38, 0.55)'
        : i % 2 === 0
          ? 'rgba(38, 26, 20, 0.65)'
          : 'rgba(10, 8, 8, 0.72)';
    ctx.lineWidth = 1 + (i % 3) * 0.45;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 5, size * 0.33, x - 5, size * 0.66, x + ((i % 5) - 2), size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/** High-resolution sculpted female head with natural jawline, cheekbones, brow ridge, nose & lips */
function createSculptedFemaleHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 72, 56, -Math.PI * 0.5, Math.PI * 2);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Graceful oval jaw taper (less egg-shaped)
    const lowerT = smoothstep(0.08, -0.9, y);
    x *= 1 - 0.34 * lowerT;
    z *= 1 - 0.16 * lowerT;

    // Slight forehead width refinement & gentle cranial depth
    if (y > 0.35) {
      x *= 1 - 0.06 * smoothstep(0.35, 0.95, y);
    }
    if (z < 0) {
      z *= 1.04;
    }

    if (z > 0.25) {
      // Flatten front face plane subtly so eyes/nose read organically
      z -= 0.038 * smoothstep(0.25, 0.92, z) * smoothstep(0.68, -0.68, y);
    }

    if (z > 0.42) {
      // Gentle brow ridge
      const brow = Math.exp(-((x) ** 2) / 0.16 - ((y - 0.22) ** 2) / 0.015);
      z += 0.032 * brow;

      // Eye socket recesses
      const leftSocket = Math.exp(-((x - 0.275) ** 2) / 0.022 - ((y - 0.075) ** 2) / 0.014);
      const rightSocket = Math.exp(-((x + 0.275) ** 2) / 0.022 - ((y - 0.075) ** 2) / 0.014);
      z -= 0.082 * (leftSocket + rightSocket);

      // Sculpted cheekbones
      const leftCheek = Math.exp(-((x - 0.42) ** 2) / 0.045 - ((y + 0.11) ** 2) / 0.032);
      const rightCheek = Math.exp(-((x + 0.42) ** 2) / 0.045 - ((y + 0.11) ** 2) / 0.032);
      z += 0.062 * (leftCheek + rightCheek);
      x += 0.028 * (leftCheek - rightCheek);

      // Refined nose bridge, tip & alar wings
      const bridge = Math.exp(-(x ** 2) / 0.008 - ((y + 0.03) ** 2) / 0.04);
      const tip = Math.exp(-(x ** 2) / 0.009 - ((y + 0.205) ** 2) / 0.0075);
      const wings =
        Math.exp(-((x - 0.088) ** 2) / 0.0045 - ((y + 0.225) ** 2) / 0.0045) +
        Math.exp(-((x + 0.088) ** 2) / 0.0045 - ((y + 0.225) ** 2) / 0.0045);
      z += 0.13 * bridge + 0.175 * tip + 0.048 * wings;

      // Sculpted upper & lower lips with soft crease
      const upperLip = Math.exp(-(x ** 2) / 0.034 - ((y + 0.375) ** 2) / 0.0038);
      const lowerLip = Math.exp(-(x ** 2) / 0.028 - ((y + 0.44) ** 2) / 0.0048);
      const mouthCrease = Math.exp(-(x ** 2) / 0.036 - ((y + 0.405) ** 2) / 0.0009);
      z += 0.072 * upperLip + 0.068 * lowerLip - 0.038 * mouthCrease;

      // Soft feminine chin definition
      const chinLift = Math.exp(-(x ** 2) / 0.042 - ((y + 0.68) ** 2) / 0.026);
      z += 0.078 * chinLift;
    }

    pos.setXYZ(i, x * 0.084, y * 0.11, z * 0.095);
  }

  geo.computeVertexNormals();
  return geo;
}

/** Cleanly lofted torso with smooth sloping shoulders (zero floating clipping tubes) */
function createLoftedFemaleTorsoGeometry(): THREE.BufferGeometry {
  const rings: Array<{ y: number; rx: number; rz: number; zOffset: number }> = [
    { y: 0.54, rx: 0.158, rz: 0.106, zOffset: -0.005 },
    { y: 0.71, rx: 0.125, rz: 0.092, zOffset: 0.0 },
    { y: 0.87, rx: 0.146, rz: 0.108, zOffset: 0.008 },
    { y: 1.0, rx: 0.168, rz: 0.126, zOffset: 0.016 },
    { y: 1.12, rx: 0.186, rz: 0.108, zOffset: 0.005 },
    { y: 1.19, rx: 0.198, rz: 0.088, zOffset: -0.004 },
    { y: 1.235, rx: 0.138, rz: 0.07, zOffset: -0.002 },
    { y: 1.265, rx: 0.068, rz: 0.056, zOffset: 0.0 },
  ];

  const segs = 48;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  rings.forEach((r, ri) => {
    const v = ri / (rings.length - 1);
    for (let si = 0; si <= segs; si++) {
      const u = si / segs;
      const theta = u * Math.PI * 2 - Math.PI * 0.5;
      const x = Math.cos(theta) * r.rx;
      let z = Math.sin(theta) * r.rz + r.zOffset;
      let y = r.y;

      // Subtle bust contour at chest ring
      if (ri === 3 && Math.sin(theta) > 0) {
        const front = Math.sin(theta);
        const twin = Math.abs(Math.cos(theta));
        z += 0.016 * front * (0.35 + 0.65 * twin);
      }
      // Natural shoulder slope
      if (ri === 5) {
        y -= Math.abs(Math.cos(theta)) * 0.022;
      }
      if (ri === 6 && Math.sin(theta) > 0.2) {
        y -= 0.012 * Math.sin(theta);
      }

      positions.push(x, y, z);
      uvs.push(u, v);
    }
  });

  const stride = segs + 1;
  for (let ri = 0; ri < rings.length - 1; ri++) {
    for (let si = 0; si < segs; si++) {
      const a = ri * stride + si;
      const b = a + 1;
      const c = (ri + 1) * stride + si;
      const d = c + 1;
      indices.push(a, d, b, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Interpolate the exact front-surface Z of the lofted torso rings for zero-clipping garment layering */
function approxTorsoFrontZ(x: number, y: number): number {
  const rings = [
    { y: 0.87, rx: 0.146, rz: 0.108, zOffset: 0.008, bust: 0 },
    { y: 1.0, rx: 0.168, rz: 0.126, zOffset: 0.016, bust: 0.016 },
    { y: 1.12, rx: 0.186, rz: 0.108, zOffset: 0.005, bust: 0 },
    { y: 1.19, rx: 0.198, rz: 0.088, zOffset: -0.004, bust: 0 },
    { y: 1.235, rx: 0.138, rz: 0.07, zOffset: -0.002, bust: 0 },
    { y: 1.265, rx: 0.068, rz: 0.056, zOffset: 0.0, bust: 0 },
  ];
  const cy = Math.max(rings[0].y, Math.min(rings[rings.length - 1].y, y));
  let idx = 0;
  while (idx < rings.length - 2 && cy > rings[idx + 1].y) idx++;
  const r0 = rings[idx];
  const r1 = rings[idx + 1];
  const t = (cy - r0.y) / Math.max(1e-5, r1.y - r0.y);
  const rx = r0.rx + (r1.rx - r0.rx) * t;
  const rz = r0.rz + (r1.rz - r0.rz) * t;
  const zOff = r0.zOffset + (r1.zOffset - r0.zOffset) * t;
  const bust = r0.bust + (r1.bust - r0.bust) * t;

  const nx = Math.max(-0.98, Math.min(0.98, x / Math.max(0.01, rx)));
  const sinT = Math.sqrt(Math.max(0, 1 - nx * nx));
  const bustAdd = bust * sinT * (0.35 + 0.65 * Math.abs(nx));
  return sinT * rz + zOff + bustAdd;
}

/** Surface-hugging tailored inner blouse V-panel with guaranteed forward clearance (zero clipping!) */
function createCleanBlousePanelGeometry(): THREE.BufferGeometry {
  const rows = 14;
  const cols = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const v = r / rows; // 0 = bottom point of V (1.035), 1 = collarbone (1.248)
    const y = 1.035 + v * 0.213;
    const halfW = 0.008 + Math.pow(v, 0.85) * 0.056;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const x = (u * 2 - 1) * halfW;
      const z = approxTorsoFrontZ(x, y) + 0.007;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = (r + 1) * stride + c;
      const e = d + 1;
      indices.push(a, b, e, a, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Layered sculptural lapel ribbons projected directly onto torso chest surface (no scale distortion or shoulder clipping) */
function createTailoredLapelMesh(
  sideSign: number,
  mat: THREE.Material,
): THREE.Mesh {
  const rows = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const v = r / rows; // 0 = bottom clasp (1.028), 1 = collar top (1.25)
    const y = 1.028 + v * 0.222;
    const innerX = (0.006 + Math.pow(v, 0.85) * 0.055) * sideSign;
    const width = (0.02 + Math.sin(v * Math.PI) * 0.018) * sideSign;
    const outerX = innerX + width;

    const x0 = sideSign > 0 ? innerX : outerX;
    const x1 = sideSign > 0 ? outerX : innerX;
    const z0 = approxTorsoFrontZ(x0, y) + 0.012;
    const z1 = approxTorsoFrontZ(x1, y) + 0.012;

    positions.push(x0, y, z0, x1, y, z1);
    uvs.push(0, v, 1, v);
  }

  for (let r = 0; r < rows; r++) {
    const a = r * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, d, a, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Sculpted anatomical palm with rounded metacarpal ridge and thenar thumb pad */
function createSculptedPalmGeometry(): THREE.BufferGeometry {
  const w = 0.031;
  const h = 0.074;
  const shape = new THREE.Shape();
  shape.moveTo(-w * 0.68, 0.004);
  shape.quadraticCurveTo(-w * 0.94, h * 0.42, -w * 0.88, h * 0.88);
  shape.quadraticCurveTo(-w * 0.45, h * 1.02, 0, h * 1.01);
  shape.quadraticCurveTo(w * 0.45, h * 1.02, w * 0.88, h * 0.88);
  shape.quadraticCurveTo(w * 0.94, h * 0.42, w * 0.68, 0.004);
  shape.quadraticCurveTo(0, -0.007, -w * 0.68, 0.004);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.011,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.0042,
    bevelSegments: 5,
    curveSegments: 14,
  });
  geo.translate(0, 0, -0.0055);
  return geo;
}

function buildArmRig(
  side: 'right' | 'left',
  skinMat: THREE.Material,
  nailMat: THREE.Material,
  sleeveMat: THREE.Material,
  cuffMat: THREE.Material,
  palmGeo: THREE.BufferGeometry,
): ArmRig {
  const s = side === 'right' ? 1 : -1;
  const baseShoulderPos = new THREE.Vector3(-0.188 * s, 1.185, -0.006);
  const shoulderPos = baseShoulderPos.clone();

  const upperArm = new THREE.Group();

  // Seamless shoulder deltoid cap nestled smoothly into torso armhole
  const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.052, 24, 20), sleeveMat);
  shoulderCap.scale.set(0.95, 1.02, 0.96);
  shoulderCap.castShadow = true;
  upperArm.add(shoulderCap);

  const sleeveMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.049, 0.038, UPPER_LEN, 24),
    sleeveMat,
  );
  sleeveMesh.position.y = -UPPER_LEN * 0.5;
  sleeveMesh.castShadow = true;
  upperArm.add(sleeveMesh);

  const elbowSleeve = new THREE.Mesh(new THREE.SphereGeometry(0.0385, 20, 16), sleeveMat);
  elbowSleeve.position.y = -UPPER_LEN;
  upperArm.add(elbowSleeve);

  const forearm = new THREE.Group();
  forearm.position.y = -UPPER_LEN;

  // Tailored 3/4 sleeve smoothly meeting bare forearm skin
  const foreSleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0375, 0.0325, FORE_LEN * 0.56, 22),
    sleeveMat,
  );
  foreSleeve.position.y = -FORE_LEN * 0.28;
  foreSleeve.castShadow = true;
  forearm.add(foreSleeve);

  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.0332, 0.0315, 0.02, 22), cuffMat);
  cuff.position.y = -FORE_LEN * 0.565;
  forearm.add(cuff);

  const foreSkin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0285, 0.0218, FORE_LEN * 0.45, 22),
    skinMat,
  );
  foreSkin.position.y = -FORE_LEN * 0.785;
  foreSkin.castShadow = true;
  forearm.add(foreSkin);

  const wrist = new THREE.Group();
  wrist.position.y = -FORE_LEN;
  forearm.add(wrist);

  const handRoot = new THREE.Group();
  wrist.add(handRoot);

  // Seamless wrist-to-palm joint bridge (eliminates visible gap)
  const wristBridge = new THREE.Mesh(new THREE.SphereGeometry(0.022, 18, 16), skinMat);
  wristBridge.scale.set(1.12, 0.92, 0.66);
  handRoot.add(wristBridge);

  const palmMesh = new THREE.Mesh(palmGeo, skinMat);
  palmMesh.castShadow = true;
  handRoot.add(palmMesh);

  // Natural thenar thumb muscle pad on palm front
  const thenarPad = new THREE.Mesh(new THREE.SphereGeometry(0.0175, 16, 14), skinMat);
  thenarPad.scale.set(0.88, 1.32, 0.58);
  thenarPad.position.set(0.016 * s, 0.028, 0.0065);
  handRoot.add(thenarPad);

  // Opposable anatomically proportioned thumb (3 segments + subtle nail)
  const thumbBase = new THREE.Group();
  thumbBase.position.set(0.028 * s, 0.022, 0.009);
  handRoot.add(thumbBase);

  const thumbMeta = new THREE.Mesh(new THREE.CapsuleGeometry(0.0092, 0.021, 10, 14), skinMat);
  thumbMeta.position.y = 0.013;
  thumbMeta.castShadow = true;
  thumbBase.add(thumbMeta);

  const thumbProx = new THREE.Group();
  thumbProx.position.y = 0.026;
  thumbBase.add(thumbProx);

  const thumbKnuckle1 = new THREE.Mesh(new THREE.SphereGeometry(0.0086, 12, 10), skinMat);
  thumbProx.add(thumbKnuckle1);

  const thumbProxMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.0082, 0.019, 10, 14), skinMat);
  thumbProxMesh.position.y = 0.013;
  thumbProxMesh.castShadow = true;
  thumbProx.add(thumbProxMesh);

  const thumbDist = new THREE.Group();
  thumbDist.position.y = 0.024;
  thumbProx.add(thumbDist);

  const thumbKnuckle2 = new THREE.Mesh(new THREE.SphereGeometry(0.0076, 12, 10), skinMat);
  thumbDist.add(thumbKnuckle2);

  const thumbDistMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.0073, 0.0155, 10, 14), skinMat);
  thumbDistMesh.position.y = 0.0105;
  thumbDistMesh.castShadow = true;
  thumbDist.add(thumbDistMesh);

  const thumbNail = new THREE.Mesh(new THREE.SphereGeometry(0.0052, 10, 10), nailMat);
  thumbNail.scale.set(0.95, 1.3, 0.34);
  thumbNail.position.set(0, 0.019, -0.0052);
  thumbDist.add(thumbNail);

  // Anatomically proportional index, middle, ring, pinky with natural rest curvature
  const fingerSpecs = [
    { x: 0.0215 * s, y: 0.072, len: [0.036, 0.024, 0.018], r: 0.0079, baseSpreadZ: 0.11 * s, restCurl: 0.09 },
    { x: 0.0072 * s, y: 0.075, len: [0.041, 0.027, 0.0195], r: 0.0082, baseSpreadZ: 0.032 * s, restCurl: 0.1 },
    { x: -0.0075 * s, y: 0.073, len: [0.038, 0.025, 0.018], r: 0.0078, baseSpreadZ: -0.04 * s, restCurl: 0.12 },
    { x: -0.0218 * s, y: 0.068, len: [0.03, 0.02, 0.015], r: 0.0069, baseSpreadZ: -0.105 * s, restCurl: 0.14 },
  ];

  const fingers: FingerBones[] = fingerSpecs.map((spec) => {
    const proximal = new THREE.Group();
    proximal.position.set(spec.x, spec.y, 0);
    handRoot.add(proximal);

    // Seamless MCP knuckle sphere
    const mcp = new THREE.Mesh(new THREE.SphereGeometry(spec.r * 1.06, 12, 10), skinMat);
    proximal.add(mcp);

    const pMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(spec.r, Math.max(0.008, spec.len[0] - spec.r), 10, 14),
      skinMat,
    );
    pMesh.position.y = spec.len[0] * 0.5;
    pMesh.castShadow = true;
    proximal.add(pMesh);

    const middle = new THREE.Group();
    middle.position.y = spec.len[0];
    proximal.add(middle);

    const pip = new THREE.Mesh(new THREE.SphereGeometry(spec.r * 0.94, 12, 10), skinMat);
    middle.add(pip);

    const mMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(spec.r * 0.89, Math.max(0.006, spec.len[1] - spec.r * 0.72), 10, 14),
      skinMat,
    );
    mMesh.position.y = spec.len[1] * 0.5;
    mMesh.castShadow = true;
    middle.add(mMesh);

    const distal = new THREE.Group();
    distal.position.y = spec.len[1];
    middle.add(distal);

    const dip = new THREE.Mesh(new THREE.SphereGeometry(spec.r * 0.84, 10, 10), skinMat);
    distal.add(dip);

    const dMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(spec.r * 0.79, Math.max(0.005, spec.len[2] - spec.r * 0.7), 10, 14),
      skinMat,
    );
    dMesh.position.y = spec.len[2] * 0.5;
    dMesh.castShadow = true;
    distal.add(dMesh);

    const nail = new THREE.Mesh(new THREE.SphereGeometry(spec.r * 0.62, 10, 10), nailMat);
    nail.scale.set(0.92, 1.32, 0.3);
    nail.position.set(0, spec.len[2] * 0.72, -spec.r * 0.56);
    distal.add(nail);

    return { proximal, middle, distal, baseSpreadZ: spec.baseSpreadZ, restCurl: spec.restCurl };
  });

  upperArm.add(forearm);

  return {
    side,
    baseShoulderPos,
    shoulderPos,
    clavicleOffset: new THREE.Vector3(),
    upperArm,
    forearm,
    wrist,
    handRoot,
    thumbBase,
    thumbProx,
    thumbDist,
    fingers,
  };
}

function dampHandFingers(arm: ArmRig, rig: FingerRigPose, dt: number): void {
  const s = arm.side === 'right' ? 1 : -1;
  const lambda = 11.5;

  const curls = [rig.index, rig.middle, rig.ring, rig.pinky];
  const mcpBend = rig.mcpBend ?? 0;

  arm.fingers.forEach((f, idx) => {
    // Organic minimum micro-curl so straight fingers never look stiff/robotic
    const c = Math.max(0.03, curls[idx]);
    const targetProxX = mcpBend > 0.1 ? mcpBend * 1.18 : c * 1.28 + f.restCurl * 0.45;
    const targetMidX = mcpBend > 0.4 ? c * 0.48 : c * 1.48 + f.restCurl * 0.55;
    const targetDistX = mcpBend > 0.4 ? c * 0.32 : c * 1.04 + f.restCurl * 0.35;
    const targetSpreadZ = f.baseSpreadZ * (0.2 + rig.spread * 0.85);

    f.proximal.rotation.x = THREE.MathUtils.damp(f.proximal.rotation.x, targetProxX, lambda, dt);
    f.proximal.rotation.z = THREE.MathUtils.damp(f.proximal.rotation.z, -targetSpreadZ, lambda, dt);
    f.middle.rotation.x = THREE.MathUtils.damp(f.middle.rotation.x, targetMidX, lambda, dt);
    f.distal.rotation.x = THREE.MathUtils.damp(f.distal.rotation.x, targetDistX, lambda, dt);
  });

  const thumbBaseZ = (-0.52 + rig.thumbOpposed * 0.48) * s;
  const thumbBaseX = 0.24 + rig.thumbOpposed * 0.52;
  arm.thumbBase.rotation.z = THREE.MathUtils.damp(arm.thumbBase.rotation.z, thumbBaseZ, lambda, dt);
  arm.thumbBase.rotation.x = THREE.MathUtils.damp(arm.thumbBase.rotation.x, thumbBaseX, lambda, dt);
  arm.thumbProx.rotation.x = THREE.MathUtils.damp(arm.thumbProx.rotation.x, Math.max(0.06, rig.thumb * 0.9), lambda, dt);
  arm.thumbDist.rotation.x = THREE.MathUtils.damp(arm.thumbDist.rotation.x, Math.max(0.08, rig.thumb * 1.05), lambda, dt);
}

/** Build voluminous, layered hair from overlapping curves wrapping cleanly outside the sculpted skull */
function buildLayeredHair(headGroup: THREE.Group, hairMat: THREE.Material): void {
  // Smooth fitted scalp cap with natural hairline
  const crown = new THREE.Mesh(
    new THREE.SphereGeometry(0.098, 40, 28, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat,
  );
  crown.scale.set(0.95, 1.08, 1.05);
  crown.rotation.x = -0.34;
  crown.position.set(0, 0.02, -0.012);
  crown.castShadow = true;
  headGroup.add(crown);

  // Soft side-swept parted hair volume framing face cleanly outside cheeks (head half-width = 0.084)
  const sideStrands: Array<{ side: number; xMid: number; zOff: number; endY: number; radius: number }> = [
    { side: 1, xMid: 0.088, zOff: 0.036, endY: -0.14, radius: 0.017 },
    { side: 1, xMid: 0.095, zOff: 0.018, endY: -0.165, radius: 0.02 },
    { side: 1, xMid: 0.099, zOff: -0.004, endY: -0.185, radius: 0.022 },
    { side: 1, xMid: 0.095, zOff: -0.028, endY: -0.195, radius: 0.023 },
    { side: 1, xMid: 0.084, zOff: -0.052, endY: -0.205, radius: 0.024 },
    { side: -1, xMid: 0.086, zOff: 0.038, endY: -0.135, radius: 0.017 },
    { side: -1, xMid: 0.094, zOff: 0.02, endY: -0.16, radius: 0.02 },
    { side: -1, xMid: 0.098, zOff: -0.002, endY: -0.182, radius: 0.022 },
    { side: -1, xMid: 0.094, zOff: -0.026, endY: -0.194, radius: 0.023 },
    { side: -1, xMid: 0.083, zOff: -0.05, endY: -0.205, radius: 0.024 },
  ];

  sideStrands.forEach((st) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3((st.side === 1 ? 0.014 : 0.006) * st.side, 0.112, 0.018),
      new THREE.Vector3(st.xMid * 0.72 * st.side, 0.082, st.zOff + 0.012),
      new THREE.Vector3(st.xMid * st.side, -0.012, st.zOff - 0.012),
      new THREE.Vector3((st.xMid - 0.004) * st.side, st.endY * 0.62, st.zOff * 0.35 - 0.032),
      new THREE.Vector3((st.xMid - 0.008) * st.side, st.endY, -0.048),
    ]);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, st.radius, 12, false), hairMat);
    mesh.castShadow = true;
    headGroup.add(mesh);
  });

  // Soft side-swept top bang softening the hairline
  const bangCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.012, 0.108, 0.032),
    new THREE.Vector3(-0.026, 0.092, 0.068),
    new THREE.Vector3(-0.068, 0.064, 0.056),
    new THREE.Vector3(-0.084, 0.022, 0.026),
  ]);
  const bangMesh = new THREE.Mesh(new THREE.TubeGeometry(bangCurve, 18, 0.016, 10, false), hairMat);
  bangMesh.castShadow = true;
  headGroup.add(bangMesh);

  // Natural flowing back hair veil hugging behind neck & upper shoulders
  for (let i = -3; i <= 3; i++) {
    const xSpread = i * 0.025;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(xSpread * 0.65, 0.096, -0.038),
      new THREE.Vector3(xSpread * 1.05, 0.022, -0.094),
      new THREE.Vector3(xSpread * 1.15, -0.092, -0.104),
      new THREE.Vector3(xSpread * 1.24, -0.21, -0.092),
    ]);
    const strand = new THREE.Mesh(new THREE.TubeGeometry(curve, 22, 0.024, 10, false), hairMat);
    strand.castShadow = true;
    headGroup.add(strand);
  }
}

export function SignAvatar3D({
  steps,
  currentStepIndex,
  isPlaying,
  playbackSpeed,
  onStepComplete,
}: SignAvatar3DProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const stateRef = useRef({
    steps,
    currentStepIndex,
    isPlaying,
    playbackSpeed,
    onStepComplete,
    cyclePhase: 0,
    lastStepId: '',
  });

  stateRef.current.steps = steps;
  stateRef.current.currentStepIndex = currentStepIndex;
  stateRef.current.isPlaying = isPlaying;
  stateRef.current.playbackSpeed = playbackSpeed;
  stateRef.current.onStepComplete = onStepComplete;

  useEffect(() => {
    const step = steps[currentStepIndex];
    const nextId = step ? `${step.id}_${currentStepIndex}` : '';
    if (nextId !== stateRef.current.lastStepId) {
      stateRef.current.lastStepId = nextId;
      stateRef.current.cyclePhase = 0;
    }
  }, [steps, currentStepIndex]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL is unavailable in this browser context.');
      return;
    }

    const width = mount.clientWidth || 640;
    const height = mount.clientHeight || 480;

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    mount.appendChild(renderer.domElement);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    const backdropTex = createStudioBackdropTexture();
    scene.background = backdropTex;
    scene.fog = new THREE.FogExp2(0x162133, 0.04);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Unobstructed centered portrait framing with full headroom and hand signing space
    const camera = new THREE.PerspectiveCamera(31, width / height, 0.1, 30);
    camera.position.set(0, 1.24, 1.82);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.18, 0.03);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 0.85;
    controls.maxDistance = 2.6;
    controls.maxPolarAngle = Math.PI * 0.56;
    controls.minPolarAngle = Math.PI * 0.24;
    controls.update();

    // Studio 3-point + warm/cool contrast lighting
    const hemi = new THREE.HemisphereLight(0xfff2e6, 0x1e293b, 0.72);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff3e4, 1.48);
    keyLight.position.set(1.25, 2.3, 2.35);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -1.1;
      keyLight.shadow.camera.right = 1.1;
      keyLight.shadow.camera.top = 1.9;
      keyLight.shadow.camera.bottom = -0.3;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdce8ff, 0.56);
    fillLight.position.set(-1.55, 1.5, 1.7);
    scene.add(fillLight);

    const hairRimLight = new THREE.DirectionalLight(0xffe7b8, 0.82);
    hairRimLight.position.set(-1.05, 2.15, -1.65);
    scene.add(hairRimLight);

    const rightRimLight = new THREE.DirectionalLight(0x93c5fd, 0.44);
    rightRimLight.position.set(1.25, 1.6, -1.5);
    scene.add(rightRimLight);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const softbox = new THREE.RectAreaLight(0xfff8f0, 2.1, 1.5, 1.8);
      softbox.position.set(0.9, 1.48, 1.85);
      softbox.lookAt(0, 1.28, 0);
      scene.add(softbox);
    }

    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0f1726,
      roughness: 0.86,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(5, 48), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x1b263b,
      roughness: 0.55,
      metalness: 0.25,
    });
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.05, 48), pedestalMat);
    pedestal.position.y = 0.025;
    pedestal.receiveShadow = true;
    scene.add(pedestal);

    // Procedural PBR textures
    const faceTextures = createRealisticFaceTextures(maxAniso);
    const bodySkinTex = createBodySkinTexture('#c88d68', maxAniso);
    const irisTex = createIrisTexture(maxAniso);
    const blazerTex = createFabricTexture('#1c3c4f', 'rgba(255,255,255,0.032)', maxAniso, 8);
    const blouseTex = createFabricTexture('#efe7de', 'rgba(180,145,115,0.075)', maxAniso, 6);
    const hairTex = createHairTexture(maxAniso);

    const character = new THREE.Group();
    character.position.y = 0.05;
    scene.add(character);

    const faceMat = new THREE.MeshPhysicalMaterial({
      map: faceTextures.map,
      bumpMap: faceTextures.bumpMap,
      bumpScale: 0.0018,
      roughnessMap: faceTextures.roughnessMap,
      roughness: 0.62,
      metalness: 0.0,
      sheen: 0.36,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(0xf4c2a2),
    });

    const skinMat = new THREE.MeshPhysicalMaterial({
      map: bodySkinTex,
      roughness: 0.58,
      metalness: 0.0,
      sheen: 0.34,
      sheenRoughness: 0.74,
      sheenColor: new THREE.Color(0xf4c2a2),
    });

    const nailMat = new THREE.MeshPhysicalMaterial({
      color: 0xeac7b5,
      roughness: 0.24,
      metalness: 0.02,
      clearcoat: 0.6,
      clearcoatRoughness: 0.16,
    });

    const blazerMat = new THREE.MeshPhysicalMaterial({
      map: blazerTex,
      roughness: 0.78,
      metalness: 0.04,
      sheen: 0.68,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color(0x6ba2b8),
    });

    const blouseMat = new THREE.MeshPhysicalMaterial({
      map: blouseTex,
      roughness: 0.66,
      metalness: 0.02,
      sheen: 0.52,
      sheenRoughness: 0.6,
      sheenColor: new THREE.Color(0xfff7ed),
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    const hairMat = new THREE.MeshPhysicalMaterial({
      map: hairTex,
      roughness: 0.42,
      metalness: 0.06,
      sheen: 0.72,
      sheenRoughness: 0.38,
      sheenColor: new THREE.Color(0x5a4232),
    });

    const eyeballMat = new THREE.MeshPhysicalMaterial({
      map: irisTex,
      roughness: 0.08,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
    });

    const lashMat = new THREE.MeshStandardMaterial({
      color: 0x16100e,
      roughness: 0.5,
    });

    const trouserMat = new THREE.MeshStandardMaterial({
      color: 0x131b2c,
      roughness: 0.85,
      metalness: 0.02,
    });

    const lowerBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.145, 0.172, 0.56, 36),
      trouserMat,
    );
    lowerBody.position.y = 0.28;
    lowerBody.scale.set(1.06, 1, 0.74);
    lowerBody.castShadow = true;
    character.add(lowerBody);

    // Upper torso group tilts subtly with breathing & lateral signing
    const torsoGroup = new THREE.Group();
    character.add(torsoGroup);

    const torsoGeo = createLoftedFemaleTorsoGeometry();
    const torso = new THREE.Mesh(torsoGeo, blazerMat);
    torso.castShadow = true;
    torso.receiveShadow = true;
    torsoGroup.add(torso);

    // Cleanly contoured V-neck blouse panel (zero clipping!)
    const blouseGeo = createCleanBlousePanelGeometry();
    const blousePanel = new THREE.Mesh(blouseGeo, blouseMat);
    blousePanel.receiveShadow = true;
    torsoGroup.add(blousePanel);

    // Tailored blazer lapels sitting strictly outside chest contour
    const leftLapel = createTailoredLapelMesh(1, blazerMat);
    const rightLapel = createTailoredLapelMesh(-1, blazerMat);
    torsoGroup.add(leftLapel, rightLapel);

    // Subtle metallic blazer clasp accent button
    const buttonMat = new THREE.MeshStandardMaterial({
      color: 0xd6b984,
      roughness: 0.28,
      metalness: 0.8,
    });
    const claspButton = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.005, 18), buttonMat);
    claspButton.rotation.x = Math.PI / 2;
    claspButton.position.set(0, 0.96, approxTorsoFrontZ(0, 0.96) + 0.012);
    torsoGroup.add(claspButton);

    // Smooth tapered anatomical neck + trapezius flare
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.056, 0.145, 28), skinMat);
    neck.position.set(0, 1.29, 0.006);
    neck.castShadow = true;
    torsoGroup.add(neck);

    // Head group with realistic sculpted anatomy
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.405, 0.016);
    torsoGroup.add(headGroup);

    const headGeo = createSculptedFemaleHeadGeometry();
    const headMesh = new THREE.Mesh(headGeo, faceMat);
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    // Realistic eyes with glossy cornea, upper/lower eyelids & curved lashline
    const eyeballs: THREE.Mesh[] = [];
    const upperLids: THREE.Mesh[] = [];
    [-1, 1].forEach((sideSign) => {
      const ex = 0.024 * sideSign;
      const ey = 0.0095;
      const ez = 0.0755;

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0124, 24, 20), eyeballMat);
      eye.rotation.y = -Math.PI / 2;
      eye.position.set(ex, ey, ez);
      headGroup.add(eye);
      eyeballs.push(eye);

      const upperLid = new THREE.Mesh(
        new THREE.SphereGeometry(0.0131, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.54),
        skinMat,
      );
      upperLid.position.set(ex, ey, ez);
      upperLid.rotation.x = -0.68;
      headGroup.add(upperLid);
      upperLids.push(upperLid);

      // Subtle lower eyelid contour
      const lowerLid = new THREE.Mesh(
        new THREE.SphereGeometry(0.0129, 16, 10, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.25),
        skinMat,
      );
      lowerLid.position.set(ex, ey - 0.001, ez - 0.0005);
      headGroup.add(lowerLid);

      // Soft curved upper eyelash arc
      const lashCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(ex - 0.0105, ey + 0.003, ez + 0.0085),
        new THREE.Vector3(ex, ey + 0.0072, ez + 0.0115),
        new THREE.Vector3(ex + 0.0105, ey + 0.0028, ez + 0.0082),
      ]);
      const lash = new THREE.Mesh(new THREE.TubeGeometry(lashCurve, 12, 0.0016, 8, false), lashMat);
      headGroup.add(lash);
    });

    // Sculpted ears + delicate gold studs
    const earGeo = new THREE.SphereGeometry(0.0165, 16, 14);
    const leftEar = new THREE.Mesh(earGeo, skinMat);
    leftEar.scale.set(0.36, 1.2, 0.68);
    leftEar.position.set(0.081, -0.004, -0.006);
    const rightEar = leftEar.clone();
    rightEar.position.x = -0.081;
    headGroup.add(leftEar, rightEar);

    const earringMat = new THREE.MeshStandardMaterial({
      color: 0xf6d591,
      roughness: 0.18,
      metalness: 0.85,
    });
    const earringGeo = new THREE.SphereGeometry(0.0046, 12, 12);
    const leftEarring = new THREE.Mesh(earringGeo, earringMat);
    leftEarring.position.set(0.084, -0.019, 0.0);
    const rightEarring = leftEarring.clone();
    rightEarring.position.x = -0.084;
    headGroup.add(leftEarring, rightEarring);

    // Layered voluminous flowing hair
    buildLayeredHair(headGroup, hairMat);

    // Anatomically seamless arm & 5-finger hand rigs
    const palmGeo = createSculptedPalmGeometry();
    const rightArm = buildArmRig('right', skinMat, nailMat, blazerMat, blouseMat, palmGeo);
    const leftArm = buildArmRig('left', skinMat, nailMat, blazerMat, blouseMat, palmGeo);
    torsoGroup.add(rightArm.upperArm, leftArm.upperArm);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const handleResize = () => {
      if (!mount) return;
      const nw = mount.clientWidth || 640;
      const nh = mount.clientHeight || 480;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', handleResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    resizeObserver?.observe(mount);

    const restRight: HandPoseSpec = {
      shapeId: 14,
      palm: 'inward',
      direction: 'down',
      zone: 'waist',
      motion: 'static',
    };
    const restLeft: HandPoseSpec = {
      shapeId: 14,
      palm: 'inward',
      direction: 'down',
      zone: 'waist',
      motion: 'static',
    };

    const currentRightPos = new THREE.Vector3(-0.21, 0.78, 0.16);
    const currentLeftPos = new THREE.Vector3(0.21, 0.78, 0.16);
    const currentRightQuat = new THREE.Quaternion();
    const currentLeftQuat = new THREE.Quaternion();

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateArm(
      arm: ArmRig,
      spec: HandPoseSpec,
      phase: number,
      dt: number,
      curPos: THREE.Vector3,
      curQuat: THREE.Quaternion,
      isActive: boolean,
    ) {
      getZoneAnchor(spec.zone, arm.side, _targetPos);
      if (spec.offset) {
        const s = arm.side === 'right' ? 1 : -1;
        _targetPos.x -= spec.offset[0] * s;
        _targetPos.y += spec.offset[1];
        _targetPos.z += spec.offset[2];
      }

      getTargetWristEuler(spec.palm, spec.direction, arm.side, _euler);
      const morphT = applyMotionOffset(spec.motion, phase, arm.side, _targetPos, _euler);

      // Subtle natural clavicle/shoulder elevation when raising hand above chest
      const targetLiftY = isActive ? Math.max(0, (_targetPos.y - 1.0) * 0.045) : 0;
      const targetProtractZ = isActive ? Math.max(0, (_targetPos.z - 0.16) * 0.07) : 0;
      arm.clavicleOffset.y = THREE.MathUtils.damp(arm.clavicleOffset.y, targetLiftY, 6, dt);
      arm.clavicleOffset.z = THREE.MathUtils.damp(arm.clavicleOffset.z, targetProtractZ, 6, dt);
      arm.shoulderPos.copy(arm.baseShoulderPos).add(arm.clavicleOffset);

      const posLambda = isActive ? 7.2 : 5.2;
      curPos.x = THREE.MathUtils.damp(curPos.x, _targetPos.x, posLambda, dt);
      curPos.y = THREE.MathUtils.damp(curPos.y, _targetPos.y, posLambda, dt);
      curPos.z = THREE.MathUtils.damp(curPos.z, _targetPos.z, posLambda, dt);

      if (!isActive) {
        curPos.y += Math.sin(clock.elapsedTime * 1.45) * 0.0012;
      }

      solveTwoBoneIK(arm.shoulderPos, curPos, arm.side, arm.upperArm, arm.forearm);

      _quatA.setFromEuler(_euler);
      curQuat.slerp(_quatA, 1 - Math.exp(-8.5 * dt));
      arm.upperArm.updateMatrixWorld(true);
      arm.forearm.getWorldQuaternion(_quatB).invert();
      arm.wrist.quaternion.copy(_quatB).multiply(curQuat);

      const activeShapeId =
        spec.endShapeId && morphT > 0.45 ? spec.endShapeId : spec.shapeId;
      const shapeSpec = HAND_SHAPE_MAP.get(activeShapeId) || HAND_SHAPE_MAP.get(13)!;
      dampHandFingers(arm, shapeSpec.rig, dt);
    }

    function tick() {
      if (disposed) return;
      const dt = Math.min(0.08, clock.getDelta());
      const elapsed = clock.elapsedTime;
      const st = stateRef.current;
      const activeStep = st.steps[st.currentStepIndex];

      if (activeStep && st.isPlaying) {
        const baseDurationSec = 2.65;
        st.cyclePhase += (dt * st.playbackSpeed) / baseDurationSec;
        if (st.cyclePhase >= 1) {
          st.cyclePhase = 0;
          if (st.onStepComplete) {
            st.onStepComplete();
          }
        }
      }

      const rSpec = activeStep ? activeStep.sign.rightHand : restRight;
      const lSpec =
        activeStep && activeStep.sign.twoHanded && activeStep.sign.leftHand
          ? activeStep.sign.leftHand
          : restLeft;

      updateArm(
        rightArm,
        rSpec,
        st.cyclePhase,
        dt,
        currentRightPos,
        currentRightQuat,
        Boolean(activeStep),
      );
      updateArm(
        leftArm,
        lSpec,
        st.cyclePhase,
        dt,
        currentLeftPos,
        currentLeftQuat,
        Boolean(activeStep && activeStep.sign.twoHanded),
      );

      // Natural organic breathing & gentle upper-torso sway coupled to signing hand
      const breath = Math.sin(elapsed * 1.42) * 0.004;
      torsoGroup.position.y = breath;
      const targetTorsoYaw = activeStep
        ? THREE.MathUtils.clamp(-currentRightPos.x * 0.14, -0.07, 0.07)
        : Math.sin(elapsed * 0.5) * 0.01;
      torsoGroup.rotation.y = THREE.MathUtils.damp(torsoGroup.rotation.y, targetTorsoYaw, 3.8, dt);

      // Subtle human head nod, tilt & eye contact tracking
      const headPitch = activeStep
        ? Math.sin(st.cyclePhase * Math.PI) * 0.052 + Math.sin(elapsed * 1.1) * 0.012
        : Math.sin(elapsed * 0.78) * 0.015;
      const headYaw = activeStep
        ? THREE.MathUtils.clamp(-currentRightPos.x * 0.16, -0.09, 0.09) + Math.sin(st.cyclePhase * Math.PI * 2) * 0.03
        : Math.sin(elapsed * 0.42) * 0.022;
      const headRoll = activeStep ? Math.sin(st.cyclePhase * Math.PI) * 0.028 : Math.sin(elapsed * 0.55) * 0.01;

      headGroup.rotation.x = THREE.MathUtils.damp(headGroup.rotation.x, headPitch, 4.5, dt);
      headGroup.rotation.y = THREE.MathUtils.damp(headGroup.rotation.y, headYaw, 4.5, dt);
      headGroup.rotation.z = THREE.MathUtils.damp(headGroup.rotation.z, headRoll, 4.0, dt);

      // Subtle natural micro-gaze saccades toward viewer / hand
      const eyeYaw = Math.sin(elapsed * 0.7) * 0.035;
      const eyePitch = Math.sin(elapsed * 0.52) * 0.02;
      eyeballs.forEach((eye) => {
        eye.rotation.y = -Math.PI / 2 + eyeYaw;
        eye.rotation.x = eyePitch;
      });

      // Natural blinking rhythm (occasional natural double blink)
      const blinkSlot = elapsed % 4.4;
      let blinkAmt = 0;
      if (blinkSlot < 0.14) {
        blinkAmt = Math.sin((blinkSlot / 0.14) * Math.PI);
      } else if (blinkSlot > 2.8 && blinkSlot < 2.94) {
        blinkAmt = Math.sin(((blinkSlot - 2.8) / 0.14) * Math.PI) * 0.92;
      }
      upperLids.forEach((lid) => {
        lid.rotation.x = -0.68 + blinkAmt * 1.32;
      });

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      resizeObserver?.disconnect();
      controls.dispose();
      backdropTex.dispose();
      headGeo.dispose();
      torsoGeo.dispose();
      blouseGeo.dispose();
      palmGeo.dispose();
      faceTextures.map.dispose();
      faceTextures.bumpMap.dispose();
      faceTextures.roughnessMap.dispose();
      bodySkinTex.dispose();
      irisTex.dispose();
      blazerTex.dispose();
      blouseTex.dispose();
      hairTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglError) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900 text-slate-200 p-6 text-center">
        <p className="text-base font-semibold">3D AI Interpreter Stage Unavailable</p>
        <p className="text-sm text-slate-400 mt-1">{webglError}</p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#162133]">
      <div ref={canvasMountRef} className="w-full h-full" />
    </div>
  );
}

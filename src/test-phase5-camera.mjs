import assert from 'node:assert/strict';
import * as THREE from 'three';
import { segmentSphereIntersection, pushCameraOutside, dynamicNear, cameraSafetyForFrame } from './camera-safety.js';
import { OrientationGizmo } from './gizmo.js';

const center = new THREE.Vector3();
const start = new THREE.Vector3(-2, 0, 0), end = new THREE.Vector3(2, 0, 0);
const t = segmentSphereIntersection(start, end, center, 1);
assert(Math.abs(t - 0.25) < 1e-12);
assert.equal(segmentSphereIntersection(new THREE.Vector3(-2, 1, 0), new THREE.Vector3(2, 1, 0), center, 0.5), null);
const pushed = pushCameraOutside(start, new THREE.Vector3(0.1, 0, 0), center, 1);
assert(pushed.collided && pushed.position.distanceTo(center) >= 1.019999);
assert(pushed.normal.every(Number.isFinite));
const untouched = pushCameraOutside(start, new THREE.Vector3(-3, 0, 0), center, 1);
assert.equal(untouched.collided, false);
assert(dynamicNear(10, 0.1) > 0 && Number.isFinite(dynamicNear(10, 0.1)));
const calls = [];
const context = new Proxy({}, { get: (target, key) => (...args) => calls.push([key, ...args]), set: () => true });
const canvas = { width: 120, height: 84, getContext: () => context };
const gizmo = new OrientationGizmo(canvas);
const camera = new THREE.PerspectiveCamera();
gizmo.update(camera);
const first = calls.filter(call => call[0] === 'lineTo').map(call => call.slice(1));
calls.length = 0;
camera.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
gizmo.update(camera, 'GAL');
const second = calls.filter(call => call[0] === 'lineTo').map(call => call.slice(1));
assert.notDeepEqual(first, second, 'El gizmo debe responder a la quaternion real');
assert(calls.some(call => call[0] === 'fillText' && call[1] === 'GAL'));

const safetyCamera = new THREE.PerspectiveCamera();
const controls = { target: new THREE.Vector3() };
const visuals = new Map([['sun', {
  body: { id: 'sun' }, radius: 2.5, collisionRadius: 2.5,
  group: { position: new THREE.Vector3() },
}]]);
safetyCamera.position.set(0.1, 0, 0);
assert.equal(cameraSafetyForFrame({ previous: new THREE.Vector3(5, 0, 0), camera: safetyCamera, controls, visuals, galaxyMode: true }), false, 'El Sol oculto no debe bloquear el modo galáctico');
assert.equal(safetyCamera.position.x, 0.1);
assert.equal(cameraSafetyForFrame({ previous: new THREE.Vector3(5, 0, 0), camera: safetyCamera, controls, visuals, galaxyMode: false }), true, 'El Sol sí debe protegerse en el Sistema Solar');
assert(safetyCamera.position.length() >= 2.55 - 1e-9);
console.log(JSON.stringify({ segmentSphere: true, outsidePush: true, dynamicNear: true, gizmoQuaternion: true, galaxySkipsHiddenBodies: true, localSunProtected: true }));

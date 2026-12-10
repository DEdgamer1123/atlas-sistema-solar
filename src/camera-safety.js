export function segmentSphereIntersection(start, end, center, radius) {
  const direction = end.clone().sub(start), offset = start.clone().sub(center);
  const a = direction.lengthSq();
  if (a === 0) return offset.length() < radius ? 0 : null;
  const b = 2 * offset.dot(direction), c = offset.lengthSq() - radius * radius;
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return null;
  const root = Math.sqrt(discriminant);
  const t0 = (-b - root) / (2 * a), t1 = (-b + root) / (2 * a);
  if (t0 >= 0 && t0 <= 1) return t0;
  if (t1 >= 0 && t1 <= 1) return t1;
  return null;
}

export function pushCameraOutside(previous, desired, center, radius, margin = 1.02) {
  const safeRadius = radius * margin;
  const intersection = segmentSphereIntersection(previous, desired, center, safeRadius);
  const inside = desired.distanceTo(center) < safeRadius;
  if (intersection === null && !inside) return { position: desired.clone(), collided: false };
  let contact = intersection === null ? desired.clone() : previous.clone().lerp(desired, intersection);
  let normal = contact.clone().sub(center);
  if (normal.lengthSq() < 1e-20) normal = previous.clone().sub(center);
  if (normal.lengthSq() < 1e-20) normal = desired.clone().sub(center);
  if (normal.lengthSq() < 1e-20) normal.set(1, 0, 0);
  normal.normalize();
  contact = center.clone().add(normal.multiplyScalar(safeRadius * (1 + 1e-7)));
  return { position: contact, collided: true, normal: normal.toArray(), safeRadius };
}

export function dynamicNear(distance, radius) {
  return Math.max(1e-8, Math.min(Math.max(distance, 1e-8) / 1e6, Math.max(radius, 1e-8) / 80));
}

/** Seguridad de cámara sin dependencias de escena ni de texturas. */
export function cameraSafetyForFrame({
  previous, camera, controls, visuals, catalogProtected = null,
  galaxyMode = false, focusedId = null, onCollision = () => {},
}) {
  if (galaxyMode) {
    // Los cuerpos locales están ocultos y pertenecen a otro marco de coordenadas.
    camera.near = 0.0001;
    camera.updateProjectionMatrix();
    return false;
  }
  let collided = false;
  for (const visual of visuals.values()) {
    const radius = visual.collisionRadius ?? visual.radius;
    if (!(radius > 0)) continue;
    const result = pushCameraOutside(previous, camera.position, visual.group.position, radius, 1.02);
    if (result.collided) {
      camera.position.copy(result.position);
      collided = true;
      onCollision(visual.body.id);
    }
  }
  if (catalogProtected) {
    const result = pushCameraOutside(previous, camera.position, catalogProtected.position, catalogProtected.radius, 1.02);
    if (result.collided) {
      camera.position.copy(result.position);
      collided = true;
      onCollision(catalogProtected.canonicalId);
    }
  }
  const focused = focusedId ? visuals.get(focusedId) : null;
  const distance = camera.position.distanceTo(controls.target);
  camera.near = dynamicNear(distance, focused?.radius ?? 1e-8);
  camera.updateProjectionMatrix();
  return collided;
}

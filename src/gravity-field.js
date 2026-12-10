export const BARNES_HUT_THETA = 0.5;

function norm3(value) { return Math.hypot(value[0], value[1], value[2]); }
function distance(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }

export function directPotentialForce(point, bodies) {
  let potential = 0;
  const force = [0, 0, 0];
  for (const body of bodies) {
    const delta = [point[0] - body.position[0], point[1] - body.position[1], point[2] - body.position[2]];
    const softening2 = body.softening * body.softening;
    const r2 = delta[0] ** 2 + delta[1] ** 2 + delta[2] ** 2 + softening2;
    const inverse = 1 / Math.sqrt(r2);
    potential += body.gm * inverse;
    const factor = body.gm * inverse ** 3;
    for (let axis = 0; axis < 3; axis++) force[axis] += delta[axis] * factor;
  }
  return { potential, force };
}

/** Octree binario de ocho hijos, orden DFS y enlace skip para recorrido sin pila. */
export function buildBarnesHutTree(inputBodies) {
  const bodies = inputBodies.filter(body => body.gm > 0 && body.position.every(Number.isFinite) && body.softening >= 0);
  if (!bodies.length) throw new Error('El octree exige al menos una masa publicada');
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const body of bodies) for (let axis = 0; axis < 3; axis++) {
    min[axis] = Math.min(min[axis], body.position[axis]);
    max[axis] = Math.max(max[axis], body.position[axis]);
  }
  const size = Math.max(...max.map((value, axis) => value - min[axis]), 1e-9) * (1 + 1e-9);
  const center = min.map((value, axis) => value + (max[axis] - value) / 2);
  const nodes = [];
  function addNode(indices, nodeCenter, nodeSize, depth) {
    const index = nodes.length;
    const node = { index, center: nodeCenter, massCenter: [0, 0, 0], size: nodeSize, gm: 0, softening: 0, firstChild: -1, skip: -1, childCount: 0, bodyIndex: indices.length === 1 ? indices[0] : -1, depth };
    nodes.push(node);
    for (const bodyIndex of indices) {
      const body = bodies[bodyIndex];
      node.gm += body.gm;
      for (let axis = 0; axis < 3; axis++) node.massCenter[axis] += body.position[axis] * body.gm;
      node.softening = Math.max(node.softening, body.softening);
    }
    for (let axis = 0; axis < 3; axis++) node.massCenter[axis] /= node.gm;
    if (indices.length === 1 || depth >= 48) return index;
    const groups = Array.from({ length: 8 }, () => []);
    for (const bodyIndex of indices) {
      const position = bodies[bodyIndex].position;
      const octant = (position[0] >= nodeCenter[0] ? 1 : 0) | (position[1] >= nodeCenter[1] ? 2 : 0) | (position[2] >= nodeCenter[2] ? 4 : 0);
      groups[octant].push(bodyIndex);
    }
    const children = [];
    for (let octant = 0; octant < 8; octant++) {
      if (!groups[octant].length) continue;
      const childCenter = nodeCenter.map((value, axis) => value + (octant & (1 << axis) ? 1 : -1) * nodeSize / 4);
      children.push(addNode(groups[octant], childCenter, nodeSize / 2, depth + 1));
    }
    node.firstChild = children[0] ?? -1;
    node.childCount = children.length;
    for (let childIndex = 0; childIndex < children.length; childIndex++) nodes[children[childIndex]].nextSibling = children[childIndex + 1] ?? -1;
    return index;
  }
  addNode(bodies.map((_, index) => index), center, size, 0);
  function assignSkip(index) {
    const node = nodes[index];
    let next = index + 1;
    if (node.childCount) {
      let child = node.firstChild;
      while (child >= 0) { next = assignSkip(child); child = nodes[child].nextSibling; }
    }
    node.skip = next;
    return next;
  }
  assignSkip(0);
  return { nodes, bodies };
}

export function evaluateBarnesHut(tree, point, theta = BARNES_HUT_THETA) {
  let potential = 0;
  const force = [0, 0, 0];
  const add = (position, gm, softening) => {
    const delta = [point[0] - position[0], point[1] - position[1], point[2] - position[2]];
    const r2 = delta[0] ** 2 + delta[1] ** 2 + delta[2] ** 2 + softening * softening;
    const inverse = 1 / Math.sqrt(r2);
    potential += gm * inverse;
    const factor = gm * inverse ** 3;
    for (let axis = 0; axis < 3; axis++) force[axis] += delta[axis] * factor;
  };
  let index = 0, visits = 0;
  while (index >= 0 && index < tree.nodes.length) {
    if (++visits > tree.nodes.length * 4) throw new Error('Recorrido Barnes–Hut no convergente');
    const node = tree.nodes[index];
    if (!node.childCount) {
      const body = tree.bodies[node.bodyIndex];
      add(body.position, body.gm, body.softening);
      index = node.skip;
      continue;
    }
    const separation = distance(point, node.massCenter);
    if (separation > 0 && node.size / separation < theta) {
      add(node.massCenter, node.gm, node.softening);
      index = node.skip;
    } else index = node.firstChild;
  }
  return { potential, force, visits };
}

function percentile(sorted, fraction) { return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * fraction))]; }
function halton(index, base) { let result = 0, fraction = 1, value = index; while (value > 0) { fraction /= base; result += fraction * (value % base); value = Math.floor(value / base); } return result; }

export function stratifiedSamples(bodies, count = 10000) {
  const samples = [];
  const radius = Math.max(1, ...bodies.map(body => norm3(body.position))) * 2;
  for (let index = 1; index <= count; index++) {
    if (index % 5 === 0) {
      const body = bodies[index % bodies.length];
      samples.push([body.position[0] + (halton(index, 2) - 0.5) * radius * 0.02, body.position[1] + (halton(index, 3) - 0.5) * radius * 0.02, body.position[2] + (halton(index, 5) - 0.5) * radius * 0.02]);
    } else samples.push([(halton(index, 2) * 2 - 1) * radius, (halton(index, 3) * 2 - 1) * radius, (halton(index, 5) * 2 - 1) * radius]);
  }
  return samples;
}

export function validateBarnesHut(tree, { theta = BARNES_HUT_THETA, count = 10000 } = {}) {
  const potentialErrors = [], forceErrors = [];
  let maximumPotential = { error: -1, point: null }, maximumForce = { error: -1, point: null }, maxVisits = 0;
  for (const point of stratifiedSamples(tree.bodies, count)) {
    const direct = directPotentialForce(point, tree.bodies);
    const approximate = evaluateBarnesHut(tree, point, theta);
    const potentialError = Math.abs(approximate.potential - direct.potential) / Math.max(Math.abs(direct.potential), 1e-24);
    const forceError = norm3(approximate.force.map((value, axis) => value - direct.force[axis])) / Math.max(norm3(direct.force), 1e-24);
    potentialErrors.push(potentialError); forceErrors.push(forceError);
    if (potentialError > maximumPotential.error) maximumPotential = { error: potentialError, point, direct: direct.potential, approximate: approximate.potential };
    if (forceError > maximumForce.error) maximumForce = { error: forceError, point, direct: direct.force, approximate: approximate.force };
    maxVisits = Math.max(maxVisits, approximate.visits);
  }
  potentialErrors.sort((a, b) => a - b); forceErrors.sort((a, b) => a - b);
  const result = {
    schema: 'atlas-phase3-barnes-hut-validation/v1', theta, samples: count,
    potentialP99: percentile(potentialErrors, 0.99), potentialMax: maximumPotential.error,
    forceP99: percentile(forceErrors, 0.99), maximumPotential, maximumForce, maxVisits,
  };
  result.pass = result.theta === 0.5 && result.potentialP99 <= 0.01 && result.potentialMax <= 0.05 && result.forceP99 <= 0.01;
  return result;
}

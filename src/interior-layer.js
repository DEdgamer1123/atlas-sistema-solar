import * as THREE from 'three';
import DATA from './interiors-data.json' with { type: 'json' };

export const INTERIOR_PALETTE = Object.freeze([0xc68d62, 0x7594a5, 0x8d7fa8, 0xa59c78, 0x6f9890, 0xa77f86, 0x7f96b5]);
export function interiorModel(id) {
  const model = DATA.models[id];
  if (!model) return null;
  return {
    ...model,
    sources: (model.sourceIds ?? []).map(sourceId => {
      const source = DATA.sources[sourceId];
      if (!source) throw new Error(`${id}: fuente desconocida ${sourceId}`);
      return { id: sourceId, ...source };
    }),
  };
}

function finitePositive(value) { return Number.isFinite(value) && value > 0; }
function radiusPrefix(provenance) {
  if (provenance === 'upper-bound') return '≤ ';
  if (provenance === 'lower-bound') return '≥ ';
  return ['approximate', 'derived', 'range', 'range-endpoint'].includes(provenance) ? '≈ ' : '';
}

/** Resuelve radios sin sustituir desconocidos por el radio exterior. */
export function interiorLayers(model, solution = null) {
  const sourceLayers = solution?.layers ?? model.layers ?? [];
  return sourceLayers.map((layer, index) => {
    let outerRadiusKm = Number.isFinite(layer.outerRadiusKm) ? layer.outerRadiusKm : null;
    let radiusProvenance = layer.provenance ?? 'published';
    let radiusFormula = layer.formula ?? null;
    if (outerRadiusKm === null && finitePositive(layer.outerRadiusFraction) && finitePositive(model.referenceRadiusKm)) {
      outerRadiusKm = layer.outerRadiusFraction * model.referenceRadiusKm;
      radiusProvenance = 'derived';
      radiusFormula = `${layer.outerRadiusFraction} × ${model.referenceRadiusKm} km`;
    }
    return { ...layer, index, resolvedOuterRadiusKm: outerRadiusKm, radiusProvenance, radiusFormula };
  });
}

/** El corte es un plano z=0; la tapa frontal mira hacia +Z. */
const CUT_AZIMUTH = Math.PI / 2;
const SURFACE_SEGMENTS = 128;
const SURFACE_RINGS = 80;
const FACE_SEGMENTS = 96;

function makeLabel(text) {
  if (typeof document === 'undefined') return null;
  const label = document.createElement('div');
  label.className = 'interior-label';
  label.textContent = text;
  label.setAttribute('role', 'button');
  label.setAttribute('tabindex', '0');
  return label;
}

function disposeObject(object) {
  object.traverse?.(child => {
    child.geometry?.dispose();
    if (Array.isArray(child.material)) child.material.forEach(material => material.dispose());
    else child.material?.dispose();
  });
  object.geometry?.dispose();
  if (Array.isArray(object.material)) object.material.forEach(material => material.dispose());
  else object.material?.dispose();
}

export class InteriorLayer {
  constructor(solar, { textureFor = null } = {}) {
    this.solar = solar;
    this.textureFor = textureFor;
    this.group = new THREE.Group();
    this.group.name = 'Interior publicado · medio sólido con tapa frontal';
    this.group.visible = false;
    this.angle = 0;
    this.separation = 0;
    this.arc = Math.PI;
    this.model = null;
    this.layers = [];
    this.layerGroups = [];
    this.labelElements = [];
    this.baseVisualRadius = null;
    this.frameRadius = null;
    this.selectedLayer = null;
  }

  clear() {
    for (const child of [...this.group.children]) {
      disposeObject(child);
      this.group.remove(child);
    }
    for (const label of this.labelElements) label.remove();
    this.labelElements = [];
    this.layers = [];
    this.layerGroups = [];
    this.model = null;
    this.baseVisualRadius = null;
    this.frameRadius = null;
    this.selectedLayer = null;
    this.fillLight = null;
    this.group.visible = false;
    this.group.scale.setScalar(1);
    this.group.rotation.y = 0;
  }

  /** Devuelve un medio sólido esférico con tapa frontal. */
  buildLayerSolid({ index, radius, innerRadius, arc, texture, color, approximate, unlit = false }) {
    const layerGroup = new THREE.Group();
    layerGroup.name = `Capa ${index + 1} · medio sólido y tapa frontal`;
    layerGroup.userData = { role: 'layer', layerIndex: index, outerRadius: radius, innerRadius };
    const layerColor = new THREE.Color(color);
    if (approximate) layerColor.lerp(new THREE.Color(0x7f8b93), 0.24);
    const outerColor = layerColor.clone().lerp(new THREE.Color(0xffffff), 0.08);
    const faceColor = layerColor.clone().lerp(new THREE.Color(0xdce9ef), 0.12);
    const phiStart = CUT_AZIMUTH + (Math.PI * 2 - arc) / 2;

    const outerMaterial = index === this.layers.length - 1 && texture
      ? (unlit
        ? new THREE.MeshBasicMaterial({ map: texture, color: 0xffffff })
        : new THREE.MeshStandardMaterial({ map: texture, color: 0xffffff, roughness: 0.92, metalness: 0.01 }))
      : new THREE.MeshStandardMaterial({ color: outerColor, roughness: 0.82, metalness: 0.02 });
    if (index === this.layers.length - 1 && texture) {
      // La textura se asigna al tramo de longitud visible, no se estira sobre los 180°.
      const geometry = new THREE.SphereGeometry(radius, SURFACE_SEGMENTS, SURFACE_RINGS, phiStart, arc);
      const uv = geometry.attributes.uv;
      for (let vertex = 0; vertex < uv.count; vertex++) {
        uv.setX(vertex, (phiStart + uv.getX(vertex) * arc) / (Math.PI * 2));
      }
      uv.needsUpdate = true;
      const outer = new THREE.Mesh(geometry, outerMaterial);
      outer.name = 'Superficie exterior texturizada';
      outer.userData = { role: 'outer', layerIndex: index };
      layerGroup.add(outer);
    } else {
      const outer = new THREE.Mesh(new THREE.SphereGeometry(radius, SURFACE_SEGMENTS, SURFACE_RINGS, phiStart, arc), outerMaterial);
      outer.name = 'Superficie exterior de la capa';
      outer.userData = { role: 'outer', layerIndex: index };
      layerGroup.add(outer);
    }

    // Tapa frontal única: el corte es un plano z=0 y muestra el disco
    // completo de cada capa, sin huecos ni superficies interiores.
    const faceMaterial = new THREE.MeshStandardMaterial({
      color: faceColor, emissive: faceColor.clone().multiplyScalar(0.38),
      roughness: 0.86, metalness: 0.01, side: THREE.DoubleSide,
    });
    const faceGeometry = innerRadius > 0
      ? new THREE.RingGeometry(innerRadius, radius, FACE_SEGMENTS, 1)
      : new THREE.CircleGeometry(radius, FACE_SEGMENTS);
    const face = new THREE.Mesh(faceGeometry, faceMaterial);
    face.name = 'Tapa frontal del corte';
    face.userData = { role: 'face', layerIndex: index };
    face.position.z = 0;
    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(faceGeometry, 12),
      new THREE.LineBasicMaterial({ color: 0xdce9ef, transparent: true, opacity: 0.38, depthWrite: false }),
    );
    outline.name = 'Borde de la tapa frontal';
    outline.userData = { role: 'face-edge', layerIndex: index };
    face.add(outline);
    layerGroup.add(face);
    return layerGroup;
  }

  show(id, { angle = this.angle, separation = this.separation, solution = null } = {}) {
    this.clear();
    const model = interiorModel(id);
    if (!model) return { status: 'no-published-model', model: null };
    if (model.solutions.length && !solution) {
      this.model = { id, model, solution: null, requiresSolution: true };
      return { status: 'solution-required', model: this.model };
    }
    if (solution) {
      const canonicalSolution = model.solutions.find(item => item.id === solution.id);
      if (!canonicalSolution) throw new Error(`${id}: solución desconocida ${solution.id ?? '(sin id)'}`);
      solution = canonicalSolution;
    } else if (model.solutions.length) {
      throw new Error(`${id}: selección de solución obligatoria`);
    }
    const visual = this.solar.visuals.get(id);
    if (!visual || !finitePositive(visual.radius)) return { status: 'missing-visual', model: null };

    const layers = interiorLayers(model, solution);
    const renderable = layers.filter(layer => layer.render !== false);
    if (!renderable.length) throw new Error(`${id}: el modelo no contiene capas renderizables publicadas`);
    let previousRadius = 0;
    for (const layer of renderable) {
      if (!finitePositive(layer.resolvedOuterRadiusKm)) throw new Error(`${id}/${layer.name}: frontera exterior no publicada`);
      if (layer.resolvedOuterRadiusKm <= previousRadius) throw new Error(`${id}/${layer.name}: fronteras radiales no estrictamente crecientes`);
      previousRadius = layer.resolvedOuterRadiusKm;
    }

    this.model = { id, model, solution };
    this.layers = renderable;
    this.angle = angle;
    this.separation = separation;
    this.baseVisualRadius = visual.radius;
    this.arc = Math.PI;
    this.group.rotation.y = angle;
    const referenceRadiusKm = model.referenceRadiusKm;
    if (!finitePositive(referenceRadiusKm)) throw new Error(`${id}: radio de referencia exterior no publicado`);

    const radii = renderable.map(layer => visual.radius * layer.resolvedOuterRadiusKm / referenceRadiusKm);
    let cumulativeRadius = 0;
    let previousLayerRadius = 0;
    const explodedCenters = radii.map((radius, index) => {
      if (index > 0) cumulativeRadius += previousLayerRadius + radius;
      previousLayerRadius = radius;
      return cumulativeRadius;
    });
    const gapBase = this.separation * visual.radius * 0.14;
    const offsets = explodedCenters.map((center, index) => this.separation * center + index * gapBase);
    const minEdge = Math.min(...offsets.map((offset, index) => offset - radii[index]));
    const maxEdge = Math.max(...offsets.map((offset, index) => offset + radii[index]));
    const centerX = (minEdge + maxEdge) / 2;
    this.frameRadius = Math.max(...offsets.map((offset, index) => Math.abs(offset - centerX) + radii[index]));

    const texture = this.textureFor?.(id) ?? null;
    renderable.forEach((layer, index) => {
      const radiusKm = layer.resolvedOuterRadiusKm;
      const radius = radii[index];
      const innerRadius = index === 0 ? 0 : radii[index - 1];
      const color = layer.color ?? INTERIOR_PALETTE[index % INTERIOR_PALETTE.length];
      const approximate = ['approximate', 'derived', 'upper-bound', 'lower-bound', 'range', 'range-endpoint'].includes(layer.radiusProvenance);
      const layerGroup = this.buildLayerSolid({
        index, radius, innerRadius, arc: this.arc, texture, color, approximate, unlit: id === 'sun',
      });
      layerGroup.position.x = offsets[index] - centerX;
      this.group.add(layerGroup);
      this.layerGroups.push(layerGroup);

      const label = makeLabel(layer.name);
      if (label) {
        label.style.borderLeftColor = new THREE.Color(color).getStyle();
        label.dataset.layerIndex = String(index);
        label.addEventListener('click', event => {
          event.stopPropagation();
          this.selectLayer(index);
          this.solar.callbacks?.onInteriorLayer?.(id, index);
        });
        label.addEventListener('keydown', event => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          this.selectLayer(index);
          this.solar.callbacks?.onInteriorLayer?.(id, index);
        });
        this.solar.labelContainer?.appendChild(label);
        this.labelElements.push(label);
      }
    });
    this.syncPosition();
    this.group.visible = true;
    if (!this.fillLight) {
      // Luz de presentación: el corte debe leerse también cuando el cuerpo
      // muestra su cara nocturna. No representa iluminación física.
      this.fillLight = new THREE.PointLight(0xd7e6ee, 0.85, 0, 0);
      this.fillLight.name = 'Luz de presentación del corte';
      this.group.add(this.fillLight);
    }
    this.fillLight.position.set(visual.radius * 1.9, visual.radius * 1.1, visual.radius * 2.4);
    const geometry = this.validateGeometry();
    if (!geometry.capClosed || !geometry.finite) throw new Error(`${id}: geometría de corte/tapas inválida`);
    return {
      status: 'visible', model: this.model, capClosed: geometry.capClosed,
      outerRadiusKm: referenceRadiusKm, coreRadiusKm: renderable[0].resolvedOuterRadiusKm,
      layerCount: renderable.length, radiiKm: renderable.map(layer => layer.resolvedOuterRadiusKm),
      frameRadius: this.frameRadius, arcDegrees: this.arc * 180 / Math.PI,
    };
  }

  /** Mantiene el modelo acoplado al cuerpo y a cualquier cambio de escala visual. */
  syncPosition() {
    if (!this.model?.id || !this.baseVisualRadius) return;
    const visual = this.solar.visuals.get(this.model.id);
    if (!visual) return;
    this.group.position.copy(visual.group.position);
    this.group.scale.setScalar(visual.radius / this.baseVisualRadius);
  }

  updateLabels(camera) {
    if (!this.group.visible || !camera || !this.labelElements.length) {
      for (const label of this.labelElements) label.style.display = 'none';
      return;
    }
    const height = this.solar.container?.clientHeight ?? 0;
    if (!height) return;
    const x = 8;
    this.labelElements.forEach((label, index) => {
      const y = 66 + index * 38;
      const visible = y > 8 && y < height - 8;
      label.style.display = visible ? 'block' : 'none';
      if (visible) label.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(0,-50%)`;
    });
  }

  setAngle(value) {
    if (!Number.isFinite(value)) throw new Error('Ángulo de corte no finito');
    this.angle = value;
    this.group.rotation.y = value;
    return this.angle;
  }

  setSeparation(value, id, solution) {
    if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error('Separación fuera de rango');
    this.separation = value;
    return this.show(id, { angle: this.angle, separation: value, solution });
  }

  layerInfo(index) {
    const layer = this.layers[index];
    if (!layer) return null;
    return {
      index,
      name: layer.name,
      outerRadiusKm: layer.resolvedOuterRadiusKm,
      innerRadiusKm: index === 0 ? 0 : this.layers[index - 1].resolvedOuterRadiusKm,
      color: layer.color ?? INTERIOR_PALETTE[index % INTERIOR_PALETTE.length],
      state: layer.state ?? null,
      composition: layer.composition ?? null,
      temperature: layer.temperature ?? null,
      pressure: layer.pressure ?? null,
      density: layer.density ?? layer.densityKgM3 ?? null,
      provenance: layer.radiusProvenance,
      sourceIds: layer.sourceIds ?? [],
    };
  }

  selectLayer(index) {
    if (index !== null && (!Number.isInteger(index) || index < 0 || index >= this.layers.length)) return null;
    this.selectedLayer = index;
    this.layerGroups.forEach((group, layerIndex) => {
      group.traverse(object => {
        const material = object.material;
        if (!material || !material.emissive) return;
        if (!material.userData.baseEmissive) material.userData.baseEmissive = material.emissive.clone();
        material.emissive.copy(material.userData.baseEmissive);
        if (layerIndex === index) material.emissive.add(new THREE.Color(0x16323f));
      });
    });
    return index === null ? null : this.layerInfo(index);
  }

  pick(raycaster) {
    if (!this.group.visible || !raycaster) return null;
    const hits = raycaster.intersectObject(this.group, true);
    for (const hit of hits) {
      // Los bordes son LineSegments: con el umbral por defecto de Raycaster
      // pueden "acertar" en el centro del disco y robar la selección.
      if (!['face', 'outer'].includes(hit.object.userData.role)) continue;
      const layerIndex = hit.object.userData.layerIndex ?? hit.object.parent?.userData.layerIndex;
      if (Number.isInteger(layerIndex)) return { index: layerIndex, ...this.layerInfo(layerIndex) };
    }
    return null;
  }

  validateGeometry() {
    const layerGroups = this.group.children.filter(child => child.userData.role === 'layer');
    let finite = [this.group.position.x, this.group.position.y, this.group.position.z, this.group.scale.x, this.group.scale.y, this.group.scale.z].every(Number.isFinite);
    for (const child of this.group.children) {
      child.traverse?.(object => {
        const positions = object.geometry?.attributes?.position?.array;
        if (positions && !positions.every(Number.isFinite)) finite = false;
      });
      const positions = child.geometry?.attributes?.position?.array;
      if (positions && !positions.every(Number.isFinite)) finite = false;
    }
    if (!this.model?.model || !finitePositive(this.baseVisualRadius)) {
      return { finite, hemispheres: false, capsMatch: false, capsAligned: false, capClosed: false, cutCount: layerGroups.length, capCount: 0, faceCount: 0 };
    }
    const referenceRadiusKm = this.model.model.referenceRadiusKm;
    const expectedArc = this.arc;
    const hemispheres = layerGroups.length === this.layers.length && layerGroups.every((group, index) => {
      const outer = group.children.find(child => child.userData.role === 'outer');
      if (!outer || outer.geometry.type !== 'SphereGeometry') return false;
      const parameters = outer.geometry.parameters;
      return Math.abs(parameters.phiLength - expectedArc) < 1e-9
        && Math.abs(parameters.thetaLength - Math.PI) < 1e-9
        && Math.abs(parameters.radius * referenceRadiusKm / this.baseVisualRadius - this.layers[index].resolvedOuterRadiusKm) < 1e-6;
    });
    let faceCount = 0;
    const capsMatch = layerGroups.length === this.layers.length && layerGroups.every((group, index) => {
      const faces = group.children.filter(child => child.userData.role === 'face');
      faceCount += faces.length;
      if (faces.length !== 1) return false;
      const outer = group.children.find(child => child.userData.role === 'outer');
      const outerRadius = outer.geometry.parameters.radius;
      const innerRadius = index === 0 ? 0 : layerGroups[index - 1].children.find(child => child.userData.role === 'outer').geometry.parameters.radius;
      return faces.every(face => {
        const parameters = face.geometry.parameters;
        const isCore = index === 0;
        if (isCore && face.geometry.type !== 'CircleGeometry') return false;
        if (!isCore && face.geometry.type !== 'RingGeometry') return false;
        if (Math.abs((parameters.outerRadius ?? parameters.radius) - outerRadius) > 1e-9) return false;
        if (!isCore && Math.abs(parameters.innerRadius - innerRadius) > 1e-9) return false;
        if (Math.abs((parameters.thetaLength ?? Math.PI * 2) - Math.PI * 2) > 1e-9) return false;
        return face.position.lengthSq() === 0 && Math.abs(face.rotation.y) < 1e-12;
      });
    });
    const capsAligned = layerGroups.every(group => {
      const faces = group.children.filter(child => child.userData.role === 'face');
      return faces.length === 1 && faces.every(face => face.position.lengthSq() === 0 && Math.abs(face.rotation.y) < 1e-12);
    });
    return {
      finite, hemispheres, capsMatch, capsAligned,
      capClosed: this.group.visible && finite && hemispheres && capsMatch && capsAligned,
      cutCount: layerGroups.length, capCount: faceCount, faceCount,
    };
  }

  diagnostics() {
    const geometry = this.validateGeometry();
    const visual = this.model?.id ? this.solar.visuals.get(this.model.id) : null;
    return {
      visible: this.group.visible,
      children: this.layerGroups.length,
      angle: this.angle,
      separation: this.separation,
      arcDegrees: this.arc * 180 / Math.PI,
      frameRadius: this.frameRadius,
      selectedLayer: this.selectedLayer,
      model: this.model?.id ?? null,
      solution: this.model?.solution?.id ?? null,
      layerCount: this.layers.length,
      radiiKm: this.layers.map(layer => layer.resolvedOuterRadiusKm),
      labelCount: this.labelElements.length,
      positionError: visual ? this.group.position.distanceTo(visual.group.position) : null,
      scaleRatio: this.baseVisualRadius && visual ? this.group.scale.x / (visual.radius / this.baseVisualRadius) : null,
      ...geometry,
    };
  }
}

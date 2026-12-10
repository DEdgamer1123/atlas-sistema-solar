import * as THREE from 'three';
import { smallBodyState } from './small-body.js';
import { GM_SUN_AU } from './astro.js';

const AU_SCALE = 20;
const BLOCK_ROWS = 50000;
const FIELDS = ['spkid', 'epoch', 'e', 'a', 'q', 'i', 'om', 'w', 'ma', 'tp', 'n'];
const KIND_COLORS = { 1: 0x8ab4ff, 2: 0x77d6aa, 3: 0xf4b06a, 4: 0xe5a0ff };
const INTERSTELLAR = new Set([50788063, 1003639, 1004083]);
const PICK_MIN_SIZE_CSS_PX = 6;

// El ID 0 queda reservado al fondo; los vértices usan globalRow + 1 en RGB de 24 bits.
export function encodeCatalogPickId(globalRow) {
  if (!Number.isSafeInteger(globalRow) || globalRow < 0 || globalRow >= 0xffffff) {
    throw new RangeError(`globalRow fuera del espacio RGB de 24 bits: ${globalRow}`);
  }
  const id = globalRow + 1;
  return [(id >>> 16) & 0xff, (id >>> 8) & 0xff, id & 0xff];
}

export function decodeCatalogPickId(red, green, blue) {
  const bytes = typeof red === 'number' ? [red, green, blue] : red;
  if (!bytes || bytes.length < 3) throw new TypeError('Se requieren tres componentes RGB');
  const [r, g, b] = bytes;
  if (![r, g, b].every(value => Number.isInteger(value) && value >= 0 && value <= 255)) {
    throw new RangeError('Componente RGB fuera de UnsignedByte');
  }
  return (r * 256 + g) * 256 + b;
}

export function canonicalForCatalogSPKID(spkid) {
  const numeric = Number(spkid);
  if (!Number.isSafeInteger(numeric) || numeric <= 0) throw new TypeError(`SPK-ID inválido: ${spkid}`);
  return numeric === 20134340 ? 'atlas:pluto' : `sbdb:${numeric}`;
}

export class CatalogLayer {
  constructor(solar, runtime) {
    this.solar = solar;
    this.runtime = runtime;
    this.group = new THREE.Group();
    this.group.name = 'Catálogo SBDB · puntos GPU LOD';
    this.blocks = new Map();
    this.points = new Map();
    this.sampleGroups = new Map();
    this.sampleIndex = new Map();
    this.sampleGlobalRows = new Uint32Array();
    this.sampleElements = new Float64Array();
    this.sampleMasks = new Uint32Array();
    this.samplePositions = null;
    this.visibleTarget = 100000;
    this.visibleCount = 0;
    this.loadedCount = 0;
    this.packagedCount = 1593317;
    this.enabled = true;
    this.ready = false;
    this.scaleMode = 'real';
    this.maxR = 0;
    this.maxRow = null;
    this.maxDisplayR = 0;
    this.lastComputedJD = null;
    this.snapshotDateUTC = null;
    this.pendingJD = null;
    this.busy = false;
    this.worker = null;
    this.catalogFocus = null;
    this.customOrbit = null;
    this.lastFrameJD = null;
    this.rebuilding = false;
    this.focusHidden = false;
    this.pickTarget = null;
    this.pickMaterial = null;
    this.pickOccluderMaterial = null;
    this.pickRingMaterial = null;
    this.pickBufferSize = new THREE.Vector2();
    this.pickPixel = new Uint8Array(4);
    this.pickBackgroundPixel = new Uint8Array(4);
    this.pickBackgroundZero = null;
    this.pickDPR = this.solar.renderer.getPixelRatio();
    this.pickLastCanonicalId = null;
    this.pickLastOccluded = null;
  }

  async init(jd) {
    this.solar.catalogLayer = this;
    this.solar.scene.add(this.group);
    await this.runtime.resolveCanonical('atlas:pluto');
    this.loadedCount = this.packagedCount;
    await this.buildSample(this.visibleTarget);
    this.createWorker();
    await this.compute(jd);
    this.ready = true;
    this.updateDOM();
    return this;
  }

  updateDOM() {
    const set = (id, value) => { const element = document.getElementById(id); if (element) element.textContent = value; };
    const integer = value => new Intl.NumberFormat('es-ES').format(value);
    set('catalogCounts', `visibles ${integer(this.group.visible ? this.visibleCount : 0)} / cargados ${integer(this.loadedCount)} / empaquetados ${integer(this.packagedCount)}`);
    set('catalogVisibleCount', integer(this.group.visible ? this.visibleCount : 0));
    set('catalogRange', this.ready
      ? `Modelo cónico dos cuerpos · fecha de cálculo JD(TDB) ${this.lastComputedJD?.toFixed(6)} · r máx ${this.maxR.toFixed(2)} UA · LOD ${integer(this.visibleTarget)} · no es efeméride exacta.`
      : 'Cargando índice y bloques orbitales locales…');
    set('catalogScaleNote', this.scaleMode === 'real'
      ? 'Escala real del catálogo: 1 UA = 20 unidades. El encuadre informa del LOD.'
      : 'Escala logarítmica global opcional: distancia visual log(1+r); coordenadas científicas float64 sin cambios.');
  }

  async buildSample(target) {
    this.rebuilding = true;
    const mandatoryCanonical = ['sbdb:20000001', 'sbdb:20136108', 'sbdb:20136472', 'sbdb:20136199', 'sbdb:50788063', 'sbdb:1003639', 'sbdb:1004083', 'sbdb:1000566', 'sbdb:1000589', 'sbdb:54352837'];
    const mandatory = mandatoryCanonical.map(id => {
      const source = this.runtime.state.identity.sourceLocator(id);
      if (source.status !== 'unique') throw new Error(`No se puede localizar ${id}`);
      return source.orbitRow;
    });
    const rows = [];
    const used = new Set();
    for (const row of mandatory) if (!used.has(row)) { used.add(row); rows.push(row); }
    const targetCount = Math.min(target, this.packagedCount - 1);
    for (let index = 0; rows.length < targetCount && index < this.packagedCount * 2; index++) {
      const row = Math.floor(index * (this.packagedCount - 1) / Math.max(1, targetCount - 1));
      if (row === 138428 || used.has(row)) continue;
      used.add(row); rows.push(row);
    }
    if (rows.length !== targetCount) throw new Error(`LOD incompleto ${rows.length}/${targetCount}`);
    this.visibleTarget = target;
    this.visibleCount = rows.length;
    this.sampleGlobalRows = Uint32Array.from(rows);
    this.sampleIndex = new Map(rows.map((row, index) => [row, index]));
    this.sampleElements = new Float64Array(rows.length * FIELDS.length);
    this.sampleMasks = new Uint32Array(rows.length);
    this.sampleGroups = new Map();
    for (let blockIndex = 0; blockIndex < 32; blockIndex++) {
      const block = await this.runtime.loadOrbitBlock(blockIndex);
      if (blockIndex === 0) this.snapshotDateUTC = block.header.snapshotDateUTC ?? null;
      rows.forEach((row, index) => {
        if (Math.floor(row / BLOCK_ROWS) !== blockIndex) return;
        const record = block.record(row % BLOCK_ROWS);
        FIELDS.forEach((field, fieldIndex) => {
          this.sampleElements[index * FIELDS.length + fieldIndex] = record[field] ?? 0;
          if (record[field] !== null) this.sampleMasks[index] |= 2 ** fieldIndex;
        });
        const kind = block.kind(row % BLOCK_ROWS);
        if (!this.sampleGroups.has(kind)) this.sampleGroups.set(kind, []);
        this.sampleGroups.get(kind).push(index);
      });
    }
    for (const points of this.points.values()) {
      points.geometry.dispose();
      points.material.dispose();
      this.group.remove(points);
    }
    this.points.clear();
    for (const [kind, indices] of this.sampleGroups) {
      const geometry = new THREE.BufferGeometry();
      const pickColors = new Uint8Array(indices.length * 3);
      indices.forEach((sampleIndex, output) => pickColors.set(encodeCatalogPickId(this.sampleGlobalRows[sampleIndex]), output * 3));
      geometry.setAttribute('catalogPickId', new THREE.BufferAttribute(pickColors, 3, true));
      const material = new THREE.PointsMaterial({ color: KIND_COLORS[kind] ?? 0xffffff, size: 2.0, sizeAttenuation: false, transparent: true, opacity: 0.86, depthWrite: false });
      const points = new THREE.Points(geometry, material);
      points.frustumCulled = false;
      points.name = `SBDB kind ${kind} · ${indices.length} puntos`;
      this.points.set(kind, points);
      this.group.add(points);
    }
    this.syncVisibility();
    this.rebuilding = false;
  }

  createWorker() {
    if (this.worker) this.worker.terminate();
    const source = globalThis.__ATLAS_POSITION_WORKER_SOURCE__;
    if (!source) throw new Error('Falta el Worker cónico modular');
    this.workerURL = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    this.worker = new Worker(this.workerURL);
  }

  async compute(jd) {
    if (this.rebuilding) { this.pendingJD = jd; return; }
    if (this.busy) { this.pendingJD = jd; return; }
    this.busy = true;
    this.pendingJD = null;
    try {
      const result = await new Promise((resolve, reject) => {
        const elements = this.sampleElements.slice();
        const masks = this.sampleMasks.slice();
        const globalRows = this.sampleGlobalRows.slice();
        this.worker.onmessage = event => {
          if (event.data.error) reject(new Error(event.data.error));
          else resolve(event.data);
        };
        this.worker.onerror = event => reject(new Error(event.message || 'Worker de posiciones falló'));
        this.worker.postMessage({ elements, masks, globalRows, jd }, [elements.buffer, masks.buffer, globalRows.buffer]);
      });
      this.samplePositions = result.positions;
      this.maxR = result.maxR;
      this.maxRow = result.maxRow;
      this.lastComputedJD = jd;
      this.applyRenderPositions();
    } finally {
      this.busy = false;
      if (this.pendingJD !== null && this.pendingJD !== jd) await this.compute(this.pendingJD);
    }
  }

  displayComponent(x, y, z, r, component) {
    if (this.scaleMode === 'log') {
      const factor = AU_SCALE * Math.log1p(r) / r;
      return component * factor;
    }
    return component * AU_SCALE;
  }

  applyRenderPositions() {
    if (!this.samplePositions) return;
    for (const [kind, indices] of this.sampleGroups) {
      const array = new Float32Array(indices.length * 3);
      for (let output = 0; output < indices.length; output++) {
        const index = indices[output], offset = index * 3;
        const x = this.samplePositions[offset], y = this.samplePositions[offset + 1], z = this.samplePositions[offset + 2];
        const r = Math.hypot(x, y, z);
        array[output * 3] = this.displayComponent(x, y, z, r, x);
        array[output * 3 + 1] = this.displayComponent(x, y, z, r, z);
        array[output * 3 + 2] = this.displayComponent(x, y, z, r, -y);
      }
      const points = this.points.get(kind);
      points.geometry.setAttribute('position', new THREE.BufferAttribute(array, 3));
    }
    this.maxDisplayR = this.scaleMode === 'log' ? AU_SCALE * Math.log1p(this.maxR) : AU_SCALE * this.maxR;
    this.solar.camera.far = Math.max(20000, this.requiredFar());
    this.solar.controls.maxDistance = Math.max(9000, this.requiredMaxDistance());
    this.solar.camera.updateProjectionMatrix();
    this.updateDOM();
  }

  frame(jd) {
    if (!this.ready || this.rebuilding) return;
    if (!this.busy && this.lastComputedJD !== null && Math.abs(jd - this.lastComputedJD) >= 0.25) this.compute(jd).catch(error => { throw error; });
    if (this.catalogFocus) this.followFocus(jd);
  }

  requiredFar(overviewDistance = 0) { return Math.max(20000, this.maxDisplayR * 1.5 + 1000, overviewDistance + this.maxDisplayR * 1.5 + 1000); }
  requiredMaxDistance(overviewDistance = 0) { return Math.max(9000, this.maxDisplayR * 2.5, overviewDistance * 2.5); }
  getOverviewDistance(fit) { return this.maxDisplayR > 0 ? fit(this.maxDisplayR * 1.08) : 0; }

  syncVisibility() {
    // La malla y el enfoque son vistas de cuerpo: el LOD no debe tapar el disco.
    this.group.visible = this.enabled && !this.solar.showGravity && !this.solar.galaxyMode && !this.focusHidden && !this.solar.showHeliosphere;
    this.updateDOM();
  }

  setFocusHidden(value) {
    this.focusHidden = Boolean(value);
    this.syncVisibility();
  }

  setEnabled(value) {
    this.enabled = Boolean(value);
    this.syncVisibility();
  }

  async setLOD(target) {
    const allowed = [25000, 50000, 100000];
    if (!allowed.includes(Number(target))) throw new RangeError('LOD no soportado');
    await this.buildSample(Number(target));
    await this.compute(this.lastComputedJD ?? 2451545);
  }

  async setScaleMode(mode) {
    if (!['real', 'log'].includes(mode)) throw new RangeError('Escala de catálogo desconocida');
    this.scaleMode = mode;
    this.applyRenderPositions();
    if (this.customOrbit) {
      this.solar.scene.remove(this.customOrbit);
      this.customOrbit.geometry.dispose();
      this.customOrbit.material.dispose();
      this.customOrbit = null;
    }
    this.solar.setView(this.solar.viewMode);
  }

  clearFocus() { this.catalogFocus = null; this.solar.catalogProtected = null; this.focusHidden = false; this.syncVisibility(); }

  async positionForCanonical(canonicalId, jd) {
    if (canonicalId === 'atlas:pluto') {
      const state = this.solar.ephemeris.planetState('pluto', jd);
      return { canonicalId, position: state.position, velocity: state.velocity, r: Math.hypot(...state.position), epoch: jd, calculationJD: jd, model: 'SPK tipo 2', source: 'NAIF SPK PLU060', quality: 'Efeméride SPK de Nivel A; no se duplica el punto SBDB.', duplicateSuppressed: true, visibleInLOD: false };
    }
    const resolved = await this.runtime.loadOrbit(canonicalId);
    if (resolved.status !== 'unique') return resolved;
    if (!resolved.record) return { ...resolved, status: 'no-sbdb-orbit' };
    const state = smallBodyState(resolved.record, jd);
    const interstellar = INTERSTELLAR.has(Number(resolved.record.spkid));
    return {
      canonicalId, position: state.position, velocity: state.velocity, r: Math.hypot(...state.position),
      epoch: resolved.record.epoch, calculationJD: jd, model: 'Posición calculada por modelo cónico de dos cuerpos',
      source: 'JPL SBDB Query API 1.0, full-prec=1', quality: resolved.quality,
      warning: interstellar ? 'Objeto interestelar: la solución JPL incluye parámetros no gravitacionales que el modelo de dos cuerpos no reproduce.' : 'Elementos osculadores; finitud no implica precisión fuera del arco observacional.',
      globalRow: resolved.orbitRow, visibleInLOD: this.sampleIndex.has(resolved.orbitRow), branch: state.branch,
    };
  }

  displayPosition(position) {
    const r = Math.hypot(...position);
    return new THREE.Vector3(
      this.displayComponent(position[0], position[1], position[2], r, position[0]),
      this.displayComponent(position[0], position[1], position[2], r, position[2]),
      this.displayComponent(position[0], position[1], position[2], r, -position[1]),
    );
  }

  async focusCanonical(canonicalId, jd) {
    this.focusHidden = false;
    this.syncVisibility();
    const info = await this.positionForCanonical(canonicalId, jd);
    if (!info.position) return info;
    const target = this.displayPosition(info.position);
    const distanceUI = Math.max(2, info.r * 0.02); // Ayuda de selección; no es radio físico.
    const direction = new THREE.Vector3(1, 0.45, 1).normalize();
    this.solar.focusedId = null;
    this.solar.cameraTween = null;
    this.solar.camera.near = Math.max(1e-8, distanceUI / 1e6);
    this.solar.camera.far = Math.max(this.requiredFar(), distanceUI * 100);
    this.solar.controls.maxDistance = Math.max(this.solar.controls.maxDistance, distanceUI * 100);
    this.solar.camera.position.copy(target).add(direction.multiplyScalar(distanceUI));
    this.solar.controls.target.copy(target);
    this.solar.controls.update();
    this.solar.enforceCameraSafety(this.solar.camera.position.clone());
    this.solar.camera.updateMatrixWorld(true);
    this.solar.camera.updateProjectionMatrix();
    const focusRecord = canonicalId === 'atlas:pluto' ? null : (await this.runtime.loadFicha(canonicalId)).record;
    const publishedDiameter = Number(focusRecord?.diameter);
    this.solar.catalogProtected = focusRecord && Number.isFinite(publishedDiameter) && publishedDiameter > 0
      ? { position: target.clone(), radius: publishedDiameter / 2 / 149597870.7 * (info.r > 0 ? target.length() / info.r : 0), canonicalId }
      : null;
    this.catalogFocus = { canonicalId, target, distanceUI, record: focusRecord };
    return { ...info, focus: true, distanceUI, near: this.solar.camera.near, far: this.solar.camera.far, maxDistance: this.solar.controls.maxDistance, target: target.toArray(), collisionRadiusPublished: this.solar.catalogProtected?.radius ?? null };
  }

  followFocus(jd) {
    const focus = this.catalogFocus;
    if (!focus) return;
    let position;
    if (focus.canonicalId === 'atlas:pluto') position = this.solar.ephemeris.planetState('pluto', jd).position;
    else position = smallBodyState(focus.record, jd).position;
    const target = this.displayPosition(position);
    const delta = target.clone().sub(focus.target);
    this.solar.camera.position.add(delta);
    this.solar.controls.target.copy(target);
    focus.target = target;
  }

  async orbitForCanonical(canonicalId, jd) {
    if (canonicalId === 'atlas:pluto') return { canonicalId, duplicateSuppressed: 'level-a:pluto' };
    const resolved = await this.runtime.loadOrbit(canonicalId);
    if (resolved.status !== 'unique' || !resolved.record) return resolved;
    if (this.customOrbit) {
      this.solar.scene.remove(this.customOrbit);
      this.customOrbit.geometry.dispose();
      this.customOrbit.material.dispose();
      this.customOrbit = null;
    }
    const record = resolved.record;
    const e = Number(record.e);
    const period = e < 1 ? 360 / Math.abs(Number(record.n)) : null;
    const scale = Math.sqrt(2 * Number(record.q) ** 3 / GM_SUN_AU);
    const span = e < 1 ? period : Math.min(10000, Math.max(365, scale * 5));
    const start = e < 1 ? jd - period / 2 : Number(record.tp) - span;
    const segments = 256;
    const points = [];
    for (let index = 0; index <= segments; index++) {
      const date = e < 1 ? start + index / segments * period : start + index / segments * (2 * span);
      const state = smallBodyState(record, date);
      points.push(this.displayPosition(state.position));
    }
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.85, depthWrite: false });
    this.customOrbit = new THREE.Line(geometry, material);
    this.customOrbit.name = `Órbita bajo demanda ${canonicalId} · ${e === 1 ? 'parabólica abierta' : e > 1 ? 'hiperbólica abierta' : 'elíptica'}`;
    this.customOrbit.frustumCulled = false;
    this.solar.scene.add(this.customOrbit);
    return { canonicalId, branch: e < 1 ? 'elliptic' : e === 1 ? 'parabolic' : 'hyperbolic', open: e >= 1, segments: points.length, startJDTDB: start, endJDTDB: start + (e < 1 ? period : 2 * span), model: 'cónico dos cuerpos' };
  }

  canonicalForPickId(pickId) {
    if (pickId === 0) return null;
    const sampleIndex = this.sampleIndex.get(pickId - 1);
    if (sampleIndex === undefined) return null;
    return canonicalForCatalogSPKID(this.sampleElements[sampleIndex * FIELDS.length]);
  }

  ensurePickResources(width, height) {
    if (!this.pickTarget) {
      this.pickTarget = new THREE.WebGLRenderTarget(width, height, {
        format: THREE.RGBAFormat, type: THREE.UnsignedByteType,
        minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
        depthBuffer: true, stencilBuffer: false, generateMipmaps: false,
      });
      this.pickTarget.texture.generateMipmaps = false;
      this.pickTarget.texture.colorSpace = THREE.NoColorSpace;
      this.pickTarget.samples = 0;
    } else if (this.pickTarget.width !== width || this.pickTarget.height !== height) {
      this.pickTarget.setSize(width, height);
    }
    if (!this.pickMaterial) {
      this.pickMaterial = new THREE.ShaderMaterial({
        uniforms: { pickPointSize: { value: 1 } },
        vertexShader: `
          #include <common>
          #include <logdepthbuf_pars_vertex>
          attribute vec3 catalogPickId;
          uniform float pickPointSize;
          varying vec3 vCatalogPickId;
          void main() {
            vCatalogPickId = catalogPickId;
            vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            gl_PointSize = pickPointSize;
            #include <logdepthbuf_vertex>
          }
        `,
        fragmentShader: `
          #include <common>
          #include <logdepthbuf_pars_fragment>
          varying vec3 vCatalogPickId;
          void main() {
            #include <logdepthbuf_fragment>
            gl_FragColor = vec4(vCatalogPickId, 1.0);
          }
        `,
        blending: THREE.NoBlending, transparent: false, toneMapped: false,
        depthTest: true, depthWrite: true,
      });
    }
    const visibleSize = this.points.values().next().value?.material.size ?? 2;
    this.pickMaterial.uniforms.pickPointSize.value = Math.max(visibleSize, PICK_MIN_SIZE_CSS_PX) * this.pickDPR;
    if (!this.pickOccluderMaterial) {
      this.pickOccluderMaterial = new THREE.MeshBasicMaterial({
        color: 0x000000, colorWrite: true, blending: THREE.NoBlending, transparent: false, toneMapped: false,
        depthTest: true, depthWrite: true,
      });
    }
  }

  addPickOccluders(group) {
    if (!this.pickRingMaterial) {
      const source = [...this.solar.visuals.values()].find(visual => visual.rings)?.rings.material;
      this.pickRingMaterial = new THREE.MeshBasicMaterial({
        color: 0x000000, map: source?.map ?? null, alphaMap: source?.alphaMap ?? null,
        alphaTest: Math.max(0.5, source?.alphaTest ?? 0), side: source?.side ?? THREE.DoubleSide,
        colorWrite: true, blending: THREE.NoBlending, transparent: false, toneMapped: false,
        depthTest: true, depthWrite: true,
      });
    }
    const copyTransform = (source, target) => {
      target.matrixAutoUpdate = false;
      target.matrix.copy(source.matrixWorld);
      target.matrixWorld.copy(source.matrixWorld);
      target.matrixWorldNeedsUpdate = true;
      target.frustumCulled = source.frustumCulled;
      target.renderOrder = source.renderOrder;
      group.add(target);
    };
    for (const visual of this.solar.visuals.values()) {
      if (!visual.group.visible) continue;
      if (visual.mesh.visible) {
        copyTransform(visual.mesh, new THREE.Mesh(visual.mesh.geometry, this.pickOccluderMaterial));
      }
      if (visual.rings?.visible) {
        copyTransform(visual.rings, new THREE.Mesh(visual.rings.geometry, this.pickRingMaterial));
      }
    }
  }

  // Picking RGB real, exclusivamente bajo demanda. No existe un raycast CPU del catálogo.
  pick(event) {
    const renderer = this.solar.renderer;
    if (!renderer?.isWebGLRenderer) throw new Error('El picking SBDB requiere WebGL; no hay fallback CPU silencioso.');
    this.pickDPR = renderer.getPixelRatio();
    this.pickBackgroundZero = null;
    this.pickLastCanonicalId = null;
    this.pickLastOccluded = null;
    if (!this.enabled || !this.ready || !this.group.visible || this.rebuilding || !this.samplePositions) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    if (!(rect.width > 0 && rect.height > 0)) return null;
    const size = renderer.getDrawingBufferSize(this.pickBufferSize);
    const width = size.x, height = size.y;
    const topX = Math.max(0, Math.min(width - 1, Math.floor((event.clientX - rect.left) / rect.width * width)));
    const topY = Math.max(0, Math.min(height - 1, Math.floor((event.clientY - rect.top) / rect.height * height)));
    const x = topX, y = height - 1 - topY;
    this.ensurePickResources(width, height);
    this.solar.scene.updateMatrixWorld(true);

    const pickScene = new THREE.Scene();
    const occluders = new THREE.Group();
    pickScene.add(occluders);
    this.addPickOccluders(occluders);
    for (const source of this.points.values()) {
      if (!source.visible || !source.geometry.attributes.position) continue;
      const points = new THREE.Points(source.geometry, this.pickMaterial);
      points.matrixAutoUpdate = false;
      points.matrix.copy(source.matrixWorld);
      points.matrixWorld.copy(source.matrixWorld);
      points.matrixWorldNeedsUpdate = true;
      points.frustumCulled = false;
      pickScene.add(points);
    }

    const previousTarget = renderer.getRenderTarget();
    const previousCubeFace = renderer.getActiveCubeFace();
    const previousMipmapLevel = renderer.getActiveMipmapLevel();
    const previousClearColor = renderer.getClearColor(new THREE.Color());
    const previousClearAlpha = renderer.getClearAlpha();
    const previousAutoClear = renderer.autoClear;
    const previousToneMapping = renderer.toneMapping;
    const previousInfoAutoReset = renderer.info.autoReset;
    const previousInfoRender = { ...renderer.info.render };
    try {
      renderer.autoClear = false;
      renderer.info.autoReset = false;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(this.pickTarget);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, true);
      renderer.readRenderTargetPixels(this.pickTarget, 0, 0, 1, 1, this.pickBackgroundPixel);
      this.pickBackgroundZero = decodeCatalogPickId(this.pickBackgroundPixel) === 0;
      if (!this.pickBackgroundZero) throw new Error('El fondo del picking RGB no es el ID 0');

      // Una única pasada comparte cámara y depth con los oclusores reales.
      // ID 0 significa que ningún punto seleccionable sobrevivió; no distingue fondo vacío de oclusión total.
      renderer.render(pickScene, this.solar.camera);
      renderer.readRenderTargetPixels(this.pickTarget, x, y, 1, 1, this.pickPixel);
      const visibleId = decodeCatalogPickId(this.pickPixel);
      if (visibleId === 0) {
        this.pickLastOccluded = null;
        return null;
      }
      const visibleCanonical = this.canonicalForPickId(visibleId);
      if (!visibleCanonical) throw new Error(`ID visible fuera del LOD activo: ${visibleId}`);
      this.pickLastCanonicalId = visibleCanonical;
      this.pickLastOccluded = false;
      return visibleCanonical;
    } finally {
      renderer.setRenderTarget(previousTarget, previousCubeFace, previousMipmapLevel);
      renderer.setClearColor(previousClearColor, previousClearAlpha);
      renderer.autoClear = previousAutoClear;
      renderer.toneMapping = previousToneMapping;
      Object.assign(renderer.info.render, previousInfoRender);
      renderer.info.autoReset = previousInfoAutoReset;
    }
  }

  diagnostics() {
    return {
      ready: this.ready, visible: this.group.visible ? this.visibleCount : 0, loaded: this.loadedCount, packaged: this.packagedCount,
      visibleTarget: this.visibleTarget, scaleMode: this.scaleMode, maxR: this.maxR, maxRow: this.maxRow,
      maxDisplayR: this.maxDisplayR, cameraFar: this.solar.camera.far, controlsMaxDistance: this.solar.controls.maxDistance,
      pointsDrawCalls: this.points.size,
      // La residencia real es la caché LRU del runtime modular, no el Map legado de CatalogLayer.
      orbitBlocksResident: this.runtime.state?.orbit?.size ?? null,
      worker: Boolean(this.worker),
      customOrbitOpen: this.customOrbit ? !this.customOrbit.name.includes('elíptica') : null,
      duplicatePlutoSuppressed: !this.sampleIndex.has(138428), catalogFocus: this.catalogFocus?.canonicalId ?? null,
      pickBackgroundZero: this.pickBackgroundZero, pickDPR: this.pickDPR,
      pickLastCanonicalId: this.pickLastCanonicalId, pickLastOccluded: this.pickLastOccluded,
      rendererInfo: { ...this.solar.renderer.info.render },
    };
  }
}

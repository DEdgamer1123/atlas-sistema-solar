import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ATLAS_BODY_BY_ID as BODY_BY_ID, ATLAS_BODIES as BODIES, CATALOG_CANONICAL_TO_BODY_ID } from './data.js';
import { AU_KM, GM_SUN_AU, J2000, planetState, moonState, sampleOrbit } from './astro.js';
import { TEXTURE_URLS, BODY_TEXTURES } from './textures.js';
import { GravityGrid } from './gravity.js';
import { threeFromBodyMatrix, rotationElements } from './rotation.js';
import { smallBodyState } from './small-body.js';
import PUBLISHED_MASSES from './gravity-masses.json' with { type: 'json' };
import { GalaxyLayer } from './galaxy-layer.js';
import { cameraSafetyForFrame } from './camera-safety.js';
import { OrientationGizmo } from './gizmo.js';
import { InteriorLayer } from './interior-layer.js';
import { HeliosphereLayer } from './heliosphere.js';

const AU_SCALE = 20;
const SPHERE = new THREE.SphereGeometry(1, 64, 40);
const LOW_SPHERE = new THREE.SphereGeometry(1, 12, 8);
const toThree = (v, target = new THREE.Vector3()) => target.set(v[0], v[2], -v[1]);
const smooth = t => t * t * (3 - 2 * t);

function atmosphereMaterial(color, opacity = 0.45) {
  return new THREE.ShaderMaterial({
    uniforms: { glowColor: { value: new THREE.Color(color) }, strength: { value: opacity } },
    vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vNormal;
void main(){
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`,
    fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 glowColor;
uniform float strength;
varying vec3 vNormal;
void main(){
  #include <logdepthbuf_fragment>
  float rim = pow(max(0.0, 0.78 - dot(vNormal, vec3(0.0, 0.0, 1.0))), 2.4);
  gl_FragColor = vec4(glowColor, rim * strength);
}`,
    side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false
  });
}

function coronaTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(128, 128, 12, 128, 128, 128);
  gradient.addColorStop(0, 'rgba(255,220,160,0.55)');
  gradient.addColorStop(0.25, 'rgba(255,184,90,0.19)');
  gradient.addColorStop(0.55, 'rgba(255,135,45,0.055)');
  gradient.addColorStop(1, 'rgba(255,110,30,0)');
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(canvas);
}

export class SolarScene {
  constructor(container, labelContainer, callbacks = {}) {
    this.container = container;
    this.labelContainer = labelContainer;
    this.callbacks = callbacks;
    this.visuals = new Map();
    this.textures = {};
    this.scaleMode = 'educational';
    this.modelMode = 'ephemeris';
    this.ephemeris = null;
    this.selectedId = 'earth';
    this.focusedId = null;
    this.showOrbits = true;
    this.showLabels = true;
    this.showStars = true;
    this.showGravity = false;
    this.showHeliosphere = false;
    this.gravityDirty = true;
    this.gravityJD = null;
    this.viewMode = 'perspective';
    this.cameraPresetActive = true;
    this.motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducedMotion = this.motionQuery.matches;
    this.motionQuery.addEventListener('change', event => { this.reducedMotion = event.matches; if (event.matches) this.cameraTween = null; });
    this.physicalPositions = new Map();
    this.relativePositions = new Map();
    this.cameraTween = null;
    this.preHeliosphereView = null;
    this.lastFocusPosition = null;
    this.frameNumber = 0;
    this.pointerStart = null;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.projected = new THREE.Vector3();
    this.interiorExteriorStates = new Map();
  }

  async init(progress = () => {}) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance', logarithmicDepthBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x010204);
    this.gravity = new GravityGrid();
    this.scene.add(this.gravity.lines);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.000001, 20000);
    this.camera.position.set(0, 210, 300);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = 0.0000001;
    this.controls.maxDistance = 9000;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomSpeed = 0.8;
    this.controls.addEventListener('start', () => { this.cameraTween = null; this.cameraPresetActive = false; });
    this.gizmo = new OrientationGizmo(document.getElementById('orientationGizmo'));
    this.scene.add(new THREE.AmbientLight(0x91a2b3, 0.09));
    this.sunLight = new THREE.PointLight(0xfff1df, 2.6, 0, 0);
    this.scene.add(this.sunLight);

    const entries = Object.entries(TEXTURE_URLS);
    const loader = new THREE.TextureLoader();
    let loaded = 0;
    await Promise.all(entries.map(async ([key, url]) => {
      const texture = await loader.loadAsync(url);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      if (key === 'stars') texture.mapping = THREE.EquirectangularReflectionMapping;
      this.textures[key] = texture;
      loaded++; progress(loaded / entries.length, `Cartografía ${loaded} / ${entries.length}`);
    }));

    // Fondo de cielo en el infinito: no tiene radio ni borde visible al alejar.
    this.scene.background = this.textures.stars;
    this.starSphere = null;
    this.heliosphere = new HeliosphereLayer();
    this.scene.add(this.heliosphere.group);

    for (const body of BODIES) this.createBody(body);
    this.interior = new InteriorLayer(this, { textureFor: id => this.textures[BODY_TEXTURES[id]] ?? null });
    this.scene.add(this.interior.group);
    this.createOrbits();
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();
    this.setView(this.viewMode, true);
    this.setSelected(this.selectedId);
  }

  createBody(body) {
    const group = new THREE.Group();
    group.name = body.name;
    const tilt = new THREE.Group();
    tilt.name = `${body.name} · marco IAU/PCK dependiente de TDB`;
    group.add(tilt);
    const texture = this.textures[BODY_TEXTURES[body.id]];
    let material;
    if (body.id === 'sun') {
      material = new THREE.MeshBasicMaterial({ map: texture, color: 0xffe0b0 });
    } else if (body.id === 'earth') {
      material = new THREE.ShaderMaterial({
        uniforms: { dayMap: { value: this.textures.earthDay }, nightMap: { value: this.textures.earthNight }, sunWorldPosition: { value: new THREE.Vector3() } },
        vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;
void main(){
  vUv = uv;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPosition = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
  #include <logdepthbuf_vertex>
}`,
        fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D dayMap;
uniform sampler2D nightMap;
uniform vec3 sunWorldPosition;
varying vec2 vUv;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;
void main(){
  #include <logdepthbuf_fragment>
  vec3 n = normalize(vWorldNormal);
  vec3 l = normalize(sunWorldPosition - vWorldPosition);
  float ndl = dot(n, l);
  float daylight = smoothstep(-0.12, 0.18, ndl);
  vec3 day = texture2D(dayMap, vUv).rgb;
  vec3 night = texture2D(nightMap, vUv).rgb;
  vec3 nightColor = night * vec3(1.15, 1.05, 0.88) * 1.65;
  vec3 dayColor = day * (0.08 + 0.95 * max(ndl, 0.0));
  gl_FragColor = vec4(mix(nightColor, dayColor, daylight), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
      });
    } else {
      const parameters = { roughness: 1, metalness: 0, color: texture ? 0xffffff : new THREE.Color(body.color ?? '#9fb3c8') };
      if (texture) parameters.map = texture;
      material = new THREE.MeshStandardMaterial(parameters);
    }
    const mesh = new THREE.Mesh(SPHERE, material);
    mesh.name = `${body.name} · superficie`;
    tilt.add(mesh);

    const hit = new THREE.Mesh(LOW_SPHERE, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    hit.userData.bodyId = body.id;
    hit.frustumCulled = false;
    group.add(hit);
    this.scene.add(group);

    const visual = { body, group, tilt, mesh, hit, radius: 1, orbitRadius: body.elements ? body.elements[0] : body.plutoElements?.a || 0, orbitLine: null, spin: 0 };
    if (body.id === 'sun') {
      const corona = new THREE.Sprite(new THREE.SpriteMaterial({ map: coronaTexture(), color: 0xffc378, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      group.add(corona); visual.corona = corona;
    }
    if (body.id === 'earth') {
      const clouds = new THREE.Mesh(SPHERE, new THREE.MeshStandardMaterial({ alphaMap: this.textures.earthClouds, transparent: true, opacity: 0.63, color: 0xf4f6f8, roughness: 1, depthWrite: false }));
      tilt.add(clouds); visual.clouds = clouds;
      const atmosphere = new THREE.Mesh(SPHERE, atmosphereMaterial(0x6da9d8, 0.7));
      tilt.add(atmosphere); visual.atmosphere = atmosphere;
    }
    if (body.id === 'venus') {
      const clouds = new THREE.Mesh(SPHERE, new THREE.MeshStandardMaterial({ map: this.textures.venusAtmosphere, transparent: true, opacity: 0.88, roughness: 1, depthWrite: false }));
      tilt.add(clouds); visual.clouds = clouds;
      const atmosphere = new THREE.Mesh(SPHERE, atmosphereMaterial(0xe7c991, 0.5));
      tilt.add(atmosphere); visual.atmosphere = atmosphere;
    }
    if (body.id === 'titan') {
      const atmosphere = new THREE.Mesh(SPHERE, atmosphereMaterial(0xd89c4a, 0.45));
      tilt.add(atmosphere); visual.atmosphere = atmosphere;
    }
    if (['uranus', 'neptune'].includes(body.id)) {
      const atmosphere = new THREE.Mesh(SPHERE, atmosphereMaterial(body.id === 'uranus' ? 0x83c5ce : 0x416fd0, 0.28));
      tilt.add(atmosphere); visual.atmosphere = atmosphere;
    }
    if (body.id === 'saturn') this.createRings(visual);
    const label = document.createElement('button');
    label.className = `body-label ${body.kind === 'moon' ? 'moon' : ''}`;
    label.innerHTML = `<i></i><span>${body.name}</span>`;
    label.setAttribute('aria-label', `Seleccionar ${body.name}`);
    label.addEventListener('click', event => { event.stopPropagation(); this.callbacks.onSelect?.(body.id, true); });
    this.labelContainer.appendChild(label);
    visual.label = label;
    this.visuals.set(body.id, visual);
  }

  createRings(visual) {
    const inner = 1.24, outer = 2.27;
    const geometry = new THREE.RingGeometry(inner, outer, 192, 4);
    const pos = geometry.attributes.position, uv = geometry.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getY(i));
      uv.setXY(i, (r - inner) / (outer - inner), 0.5);
    }
    const material = new THREE.MeshBasicMaterial({ map: this.textures.saturnRing, color: 0xd8cbb5, transparent: true, opacity: 0.96, side: THREE.DoubleSide, depthWrite: false });
    const rings = new THREE.Mesh(geometry, material);
    rings.rotation.x = -Math.PI / 2;
    visual.tilt.add(rings);
    visual.rings = rings;
    visual.ringOuter = outer;
  }

  createOrbits() {
    for (const visual of this.visuals.values()) {
      if (visual.body.id === 'sun') continue;
      const geometry = new THREE.BufferGeometry();
      const material = new THREE.LineBasicMaterial({ color: 0x6d7e88, transparent: true, opacity: visual.body.kind === 'moon' ? 0.16 : 0.2, depthWrite: false });
      const line = new THREE.Line(geometry, material);
      line.frustumCulled = false;
      this.scene.add(line);
      visual.orbitLine = line;
    }
  }

  rebuildOrbits(jd) {
    for (const visual of this.visuals.values()) {
      const body = visual.body;
      if (!visual.orbitLine) continue;
      const points = this.sampleDisplayedOrbit(body, jd, body.kind === 'moon' ? 160 : 320);
      const array = new Float32Array(points.length * 3);
      const v = new THREE.Vector3();
      for (let i = 0; i < points.length; i++) {
        this.localDisplayVector(body, points[i], v);
        array[i * 3] = v.x; array[i * 3 + 1] = v.y; array[i * 3 + 2] = v.z;
      }
      visual.orbitLine.geometry.dispose();
      visual.orbitLine.geometry = new THREE.BufferGeometry();
      visual.orbitLine.geometry.setAttribute('position', new THREE.BufferAttribute(array, 3));
    }
  }

  displayA(body) {
    const a = body.elements?.[0] ?? body.plutoElements?.a ?? body.semiMajorAxisAU ?? 1;
    return 20 * Math.pow(a, 0.55);
  }

  moonDisplayA(body) {
    const parent = BODY_BY_ID[body.parent];
    const parentVisual = this.visuals.get(parent.id);
    const ratio = body.orbit.aKm / parent.radiusKm;
    return parentVisual.radius * (1.65 + Math.log2(Math.max(1.2, ratio)) * 0.48);
  }

  localDisplayVector(body, physical, target) {
    toThree(physical, target);
    if (this.scaleMode === 'true') return target.multiplyScalar(AU_SCALE);
    if (body.kind === 'moon') {
      const aAU = body.orbit.aKm / AU_KM;
      return target.multiplyScalar(this.moonDisplayA(body) / aAU);
    }
    const a = body.elements?.[0] ?? body.plutoElements?.a ?? body.semiMajorAxisAU;
    return target.multiplyScalar(this.displayA(body) / a);
  }

  radiusFor(body) {
    if (this.scaleMode === 'true') return body.radiusKm / AU_KM * AU_SCALE;
    if (body.id === 'sun') return 2.5;
    return Math.max(0.16, 0.55 * Math.pow(body.radiusKm / 6371, 0.45));
  }

  updateScale() {
    for (const visual of this.visuals.values()) {
      const body = visual.body;
      visual.radius = this.radiusFor(body);
      visual.collisionRadius = visual.radius;
      visual.mesh.scale.setScalar(visual.radius);
      if (body.ellipsoidAxesKm) {
        const [a, b, c] = body.ellipsoidAxesKm;
        visual.mesh.scale.set(visual.radius * a / body.radiusKm, visual.radius * b / body.radiusKm, visual.radius * c / body.radiusKm);
        visual.collisionRadius = visual.radius * Math.max(a, b, c) / body.radiusKm;
      }
      if (visual.corona) visual.corona.scale.setScalar(visual.radius * 5.2);
      if (visual.clouds) visual.clouds.scale.setScalar(visual.radius * (body.id === 'venus' ? 1.008 : 1.016));
      if (visual.atmosphere) visual.atmosphere.scale.setScalar(visual.radius * 1.065);
      if (visual.rings) visual.rings.scale.setScalar(visual.radius);
      if (visual.orbitLine) visual.orbitLine.position.set(0, 0, 0);
    }
    this.interior?.syncPosition();
    this.heliosphere?.updateScale(this.scaleMode);
  }

  setScaleMode(mode, jd, states) {
    this.scaleMode = mode;
    this.updateScale();
    this.updatePositions(jd, states);
    this.rebuildOrbits(jd);
    this.gravityDirty = true;
    this.setView(this.viewMode);
  }

  setEphemeris(value) { this.ephemeris = value; this.gravityDirty = true; }
  setModelMode(mode) { this.modelMode = mode; this.gravityDirty = true; }

  /** Carga una única vez las órbitas SBDB de los enanos Nivel A y evita duplicar sus GM. */
  async hydrateCatalogBodies(jd = J2000) {
    if (!this.catalogLayer) throw new Error('El catálogo SBDB debe inicializarse antes de los enanos Nivel A');
    const bodies = BODIES.filter(body => body.catalogCanonicalId);
    for (const body of bodies) {
      const resolved = await this.catalogLayer.runtime.loadOrbit(body.catalogCanonicalId);
      if (resolved.status !== 'unique' || !resolved.record) throw new Error(`No se pudo cargar la órbita SBDB de ${body.id}`);
      body.catalogRecord = resolved.record;
      const a = Number(resolved.record.a);
      if (Number.isFinite(a) && a > 0) body.semiMajorAxisAU = a;
      const period = Number(resolved.record.per);
      body.periodDays = Number.isFinite(period) && period !== 0
        ? Math.abs(period)
        : 2 * Math.PI * Math.sqrt(body.semiMajorAxisAU ** 3 / GM_SUN_AU);
      const diameter = Number(resolved.record.diameter);
      if (Number.isFinite(diameter) && diameter > 0 && !body.ellipsoidAxesKm) body.radiusKm = diameter / 2;
      body.gmAU = PUBLISHED_MASSES.records.find(item => item.canonicalId === body.catalogCanonicalId)?.gmAU ?? 0;
    }
    this.catalogBodiesReady = true;
    this.updateScale();
    this.updatePositions(jd, null);
    this.rebuildOrbits(jd);
    this.gravityDirty = true;
    return { hydrated: bodies.length, withGM: bodies.filter(body => body.gmAU > 0).map(body => body.id) };
  }

  sampleDisplayedOrbit(body, jd, segments) {
    if (body.catalogCanonicalId) {
      if (!body.catalogRecord || !Number.isFinite(body.periodDays) || body.periodDays <= 0) return [];
      const period = body.periodDays, start = jd - period / 2, points = [];
      for (let k = 0; k <= segments; k++) points.push(smallBodyState(body.catalogRecord, start + k / segments * period).position);
      return points;
    }
    if (this.modelMode === 'kepler') return sampleOrbit(body, jd, segments);
    const period = body.kind === 'moon' ? body.orbit.period : body.periodDays;
    const start = Math.max(this.ephemeris.coverage.startJDTDB, Math.min(jd, this.ephemeris.coverage.endJDTDB - period));
    const points = [];
    for (let k = 0; k <= segments; k++) {
      const date = start + k / segments * period;
      points.push((body.kind === 'moon' ? this.ephemeris.moonState(body.id, date) : this.ephemeris.planetState(body.id, date)).position);
    }
    return points;
  }

  updatePositions(jd, states) {
    const sunState = this.modelMode === 'nbody' ? states?.get('sun') : null;
    const sunR = sunState?.r || [0, 0, 0];
    const relative = new Map();
    for (const body of BODIES) {
      if (body.id === 'sun') { relative.set('sun', [0, 0, 0]); continue; }
      if (body.catalogCanonicalId) {
        // SBDB ya es heliocéntrico; no se le vuelve a restar el Sol del modo N-cuerpos.
        relative.set(body.id, body.catalogRecord ? smallBodyState(body.catalogRecord, jd).position : [0, 0, 0]);
        continue;
      }
      if (body.kind === 'moon') continue;
      let r;
      if (this.modelMode === 'nbody') {
        const state = states?.get(body.id);
        r = state ? state.r.map((x, k) => x - sunR[k]) : planetState(body, jd).position;
      } else if (this.modelMode === 'ephemeris') r = this.ephemeris.planetState(body.id, jd).position;
      else r = planetState(body, jd).position;
      relative.set(body.id, r);
    }
    for (const body of BODIES) {
      if (body.kind !== 'moon') continue;
      const local = (this.modelMode === 'kepler' ? moonState(body, jd, BODY_BY_ID[body.parent].gmAU) : this.ephemeris.moonState(body.id, jd)).position;
      this.relativePositions.set(body.id, local);
      relative.set(body.id, relative.get(body.parent).map((x, k) => x + local[k]));
    }
    this.physicalPositions = relative;
    for (const visual of this.visuals.values()) {
      const body = visual.body;
      if (body.id === 'sun') visual.group.position.set(0, 0, 0);
      else if (body.kind === 'moon') {
        const parentPos = this.visuals.get(body.parent).group.position;
        this.localDisplayVector(body, this.relativePositions.get(body.id), visual.group.position).add(parentPos);
        visual.orbitLine.position.copy(parentPos);
      } else this.localDisplayVector(body, relative.get(body.id), visual.group.position);
    }
    this.sunLight.position.set(0, 0, 0);
    this.interior?.syncPosition();
    const earth = this.visuals.get('earth');
    if (earth?.mesh.material.uniforms) earth.mesh.material.uniforms.sunWorldPosition.value.set(0, 0, 0);
  }

  updateRotation(jd) {
    const matrix4 = new THREE.Matrix4();
    for (const visual of this.visuals.values()) {
      if (visual.body.catalogCanonicalId) {
        // No se inventa un polo PCK para los cuatro enanos SBDB.
        visual.tilt.quaternion.identity();
        visual.spin = 0;
        continue;
      }
      const { w } = rotationElements(visual.body.id, jd);
      const matrix = threeFromBodyMatrix(visual.body.id, jd);
      matrix4.set(
        matrix[0][0], matrix[0][1], matrix[0][2], 0,
        matrix[1][0], matrix[1][1], matrix[1][2], 0,
        matrix[2][0], matrix[2][1], matrix[2][2], 0,
        0, 0, 0, 1,
      );
      visual.tilt.quaternion.setFromRotationMatrix(matrix4);
      visual.spin = w;
      // La superficie no añade un giro independiente: W ya está en el marco completo.
      visual.mesh.rotation.set(0, 0, 0);
      // Sin meteorología sintética: nubes y atmósfera conservan el mismo registro UV.
      if (visual.clouds) visual.clouds.rotation.set(0, 0, 0);
    }
  }

  frame(jd, states, options = {}) {
    this.frameNumber++;
    if (this.galaxyMode) {
      this.galaxyLayer?.frame({ running: options.running, direction: options.direction, speedIndex: options.speedIndex, tdb: jd });
      const previous = this.camera.position.clone();
      this.controls.update();
      this.enforceCameraSafety(previous);
      this.gizmo.update(this.camera, 'GAL');
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.updatePositions(jd, states);
    if (this.showGravity && (this.gravityDirty || (jd !== this.gravityJD && this.frameNumber % 4 === 1))) {
      this.updateGravity(jd);
      this.gravityDirty = false;
    }
    this.updateRotation(jd);
    this.heliosphere?.update(performance.now());
    this.catalogLayer?.frame(jd);
    if (this.frameNumber % 240 === 1 && this.modelMode !== 'nbody') this.rebuildOrbits(jd);
    this.updateCamera();
    const previous = this.camera.position.clone();
    this.controls.update();
    this.enforceCameraSafety(previous);
    this.gizmo.update(this.camera, 'ECL/J2000');
    this.interior?.updateLabels(this.camera);
    this.updateLabelsAndPicking();
    this.renderer.render(this.scene, this.camera);
  }

  updateCamera() {
    if (this.cameraTween?.toCamera && this.cameraTween?.toTarget) {
      const t = Math.min(1, (performance.now() - this.cameraTween.start) / this.cameraTween.duration);
      const k = smooth(t);
      this.camera.position.lerpVectors(this.cameraTween.fromCamera, this.cameraTween.toCamera, k);
      this.controls.target.lerpVectors(this.cameraTween.fromTarget, this.cameraTween.toTarget, k);
      if (t >= 1) this.cameraTween = null;
      return;
    }
    if (this.cameraTween) {
      const t = Math.min(1, (performance.now() - this.cameraTween.start) / this.cameraTween.duration);
      const k = smooth(t);
      let target;
      if (this.cameraTween.bodyId) target = this.visuals.get(this.cameraTween.bodyId).group.position;
      else target = new THREE.Vector3();
      const desired = target.clone().add(this.cameraTween.offset);
      this.camera.position.lerpVectors(this.cameraTween.fromCamera, desired, k);
      this.controls.target.lerpVectors(this.cameraTween.fromTarget, target, k);
      if (t >= 1) {
        this.focusedId = this.cameraTween.bodyId;
        this.lastFocusPosition = this.focusedId ? this.visuals.get(this.focusedId).group.position.clone() : null;
        this.cameraTween = null;
      }
    } else if (this.focusedId) {
      const position = this.visuals.get(this.focusedId).group.position;
      if (this.lastFocusPosition) {
        const delta = position.clone().sub(this.lastFocusPosition);
        this.camera.position.add(delta);
      }
      this.controls.target.copy(position);
      this.lastFocusPosition = position.clone();
    }
  }

  updateLabelsAndPicking() {
    const width = this.container.clientWidth, height = this.container.clientHeight;
    const occupied = [];
    const ordered = [...this.visuals.values()].sort((a, b) => Number(b.body.id === this.selectedId) - Number(a.body.id === this.selectedId));
    for (const visual of ordered) {
      const body = visual.body;
      const world = visual.group.position;
      const cameraDistance = this.camera.position.distanceTo(world);
      const physicalA = body.kind === 'moon' ? body.orbit.aKm / AU_KM : body.elements?.[0] ?? body.plutoElements?.a ?? body.semiMajorAxisAU ?? 1;
      const maximumHit = this.scaleMode === 'true' ? physicalA * AU_SCALE * (body.kind === 'moon' ? 0.18 : 0.08) : body.kind === 'moon' ? this.moonDisplayA(body) * 0.18 : this.displayA(body) * 0.08;
      const hitRadius = this.scaleMode === 'true' ? Math.max(visual.radius, Math.min(cameraDistance * 0.004, maximumHit)) : Math.max(visual.radius * 1.25, Math.min(cameraDistance * 0.004, maximumHit));
      visual.hit.scale.setScalar(hitRadius);
      let visible = this.showLabels;
      if (this.focusedId && body.id !== this.focusedId) visible = false;
      if (body.kind === 'moon') {
        const context = this.focusedId || this.selectedId;
        visible = visible && (context === body.id || context === body.parent || BODY_BY_ID[context]?.parent === body.parent);
      }
      this.projected.copy(world).project(this.camera);
      const x = (this.projected.x * 0.5 + 0.5) * width;
      const y = (-this.projected.y * 0.5 + 0.5) * height;
      if (this.projected.z < -1 || this.projected.z > 1 || x < 10 || x > width - 10 || y < 5 || y > height - 10) visible = false;
      if (visible && body.id !== this.selectedId) {
        for (const rect of occupied) if (Math.abs(rect.x - x) < 52 && Math.abs(rect.y - y) < 16) { visible = false; break; }
      }
      visual.label.style.display = visible ? 'flex' : 'none';
      if (visible) {
        visual.label.style.transform = `translate(${x.toFixed(1)}px,${(y - visual.radius * 2 - 10).toFixed(1)}px) translate(-50%,-50%)`;
        occupied.push({ x, y });
      }
    }
  }

  updateGravity(jd = this.gravityJD) {
    const calculationJD = Number.isFinite(jd) ? jd : J2000;
    this.gravityJD = calculationJD;
    const all = [...this.visuals.values()].filter(visual => visual.body.gmAU > 0);
    // Una sola malla global: seleccionar o enfocar nunca cambia su encuadre.
    const center = new THREE.Vector3();
    const extent = this.scaleMode === 'true' ? 1100 : 175;
    const catalogMasses = PUBLISHED_MASSES.records
      // Ceres/Haumea/Makemake/Eris ya son visuales: sus GM no se suman dos veces.
      .filter(item => !CATALOG_CANONICAL_TO_BODY_ID[item.canonicalId])
      .map(item => {
      const state = smallBodyState(item.record, calculationJD);
      const position = this.catalogLayer?.displayPosition(state.position) ?? (() => {
        const r = Math.hypot(...state.position);
        const factor = this.scaleMode === 'true' ? AU_SCALE : 20 * Math.pow(Math.max(r, 1e-12), 0.55) / Math.max(r, 1e-12);
        return toThree(state.position).multiplyScalar(factor);
      })();
      const radius = item.record.diameter === null || item.record.diameter === undefined ? 0 : Number(item.record.diameter) / 2 / AU_KM * (this.scaleMode === 'true' ? AU_SCALE : 1);
      return { id: item.canonicalId, kind: 'sbdb', position, radius, gmAU: item.gmAU };
    });
    const bodies = [
      ...all.map(visual => ({
        id: visual.body.id, kind: visual.body.kind, color: visual.body.color,
        position: visual.group.position, radius: visual.radius, gmAU: visual.body.gmAU,
      })),
      ...catalogMasses,
    ];
    this.gravity.update({
      center, extent, bodies,
      real: this.scaleMode === 'true', unknownMassCount: PUBLISHED_MASSES.counts.unknown, estimatedMassCount: PUBLISHED_MASSES.counts.estimated,
    });
  }

  enforceCameraSafety(previous) {
    if (!this.camera || !this.visuals) return false;
    return cameraSafetyForFrame({
      previous,
      camera: this.camera,
      controls: this.controls,
      visuals: this.visuals,
      catalogProtected: this.catalogProtected,
      galaxyMode: this.galaxyMode,
      focusedId: this.focusedId,
      onCollision: id => this.callbacks.onCameraSafety?.(id),
    });
  }

  exteriorComponents(visual) {
    return Object.fromEntries(['tilt', 'mesh', 'clouds', 'atmosphere', 'rings', 'corona']
      .filter(key => visual?.[key])
      .map(key => [key, visual[key]]));
  }

  setExteriorVisible(visual, visible) {
    for (const component of Object.values(this.exteriorComponents(visual))) component.visible = visible;
  }

  hideExteriorForInterior(visual) {
    if (!visual) return;
    const components = this.exteriorComponents(visual);
    this.interiorExteriorStates.set(visual.body.id, Object.fromEntries(Object.entries(components).map(([key, component]) => [key, component.visible])));
    this.setExteriorVisible(visual, false);
  }

  restoreExteriors() {
    for (const [id, states] of this.interiorExteriorStates) {
      const components = this.exteriorComponents(this.visuals.get(id));
      for (const [key, visible] of Object.entries(states)) if (components[key]) components[key].visible = visible;
    }
    this.interiorExteriorStates.clear();
  }

  hideInterior() {
    this.interior?.clear();
    this.restoreExteriors();
    this.callbacks.onInteriorVisibility?.(false);
    return { status: 'hidden' };
  }

  showInterior(id, options = {}) {
    const visual = this.visuals.get(id);
    if (!visual || !this.interior) return { status: 'missing-visual' };
    this.restoreExteriors();
    const result = this.interior.show(id, options);
    if (result.status === 'visible') {
      this.hideExteriorForInterior(visual);
      this.callbacks.onInteriorVisibility?.(true);
    }
    return result;
  }

  toggleInterior(id, options = {}) {
    if (!this.visuals.get(id) || !this.interior) return { status: 'missing-visual' };
    if (this.interior.group.visible && this.interior.model?.id === id) {
      const result = this.hideInterior();
      if (options.focus !== false) this.focus(id, options.immediate === true, false);
      return result;
    }
    const result = this.showInterior(id, options);
    if (result.status === 'visible' && options.focus !== false) this.focus(id, options.immediate === true, true);
    return result;
  }

  /** Reencuadra el corte cuando cambia la separación didáctica. */
  reframeInterior(immediate = false) {
    const id = this.interior?.model?.id;
    if (!id || !this.interior.group.visible) return false;
    this.focus(id, immediate, true);
    return true;
  }

  setRayFromEvent(event) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return this.raycaster;
  }

  setSelected(id) {
    this.hideInterior();
    this.selectedId = id;
    for (const visual of this.visuals.values()) {
      const active = visual.body.id === id;
      visual.label.classList.toggle('active', active);
      if (visual.orbitLine) {
        visual.orbitLine.material.opacity = active ? 0.58 : visual.body.kind === 'moon' ? 0.14 : 0.2;
        visual.orbitLine.material.color.set(active ? 0x9fb8c3 : 0x657680);
      }
    }
  }

  async setGalacticMode(enabled) {
    if (enabled) {
      this.hideInterior();
      if (!this.galaxyLayer) this.galaxyLayer = await new GalaxyLayer(this).init();
      this.localViewMode = this.viewMode === 'galactic' ? 'perspective' : this.viewMode;
      this.galaxyMode = true;
      this.preHeliosphereView = null;
      for (const visual of this.visuals.values()) {
        visual.group.visible = false;
        visual.label.style.display = 'none';
      }
      this.syncGlobalVisibility();
      this.scene.background = new THREE.Color(0x010204);
      this.galaxyLayer.setEnabled(true);
      this.viewMode = 'galactic';
      this.focusedId = null;
      this.cameraTween = null;
      const galacticFocus = this.galaxyLayer.focusPosition();
      this.camera.position.copy(galacticFocus).add(new THREE.Vector3(12, 7, 12));
      this.controls.target.copy(galacticFocus);
      this.camera.near = 0.0001;
      this.camera.far = 5000;
      this.controls.minDistance = 0.01;
      this.controls.maxDistance = 2000;
      this.camera.updateProjectionMatrix();
      this.callbacks.onView?.('galactic');
      this.callbacks.onGalacticMode?.(true);
      this.callbacks.onGalacticTime?.(this.galaxyLayer.clockMyr);
    } else {
      this.galaxyLayer?.setEnabled(false);
      this.galaxyMode = false;
      for (const visual of this.visuals.values()) visual.group.visible = true;
      this.catalogLayer?.syncVisibility();
      this.scene.background = this.showStars ? this.textures.stars : new THREE.Color(0x010204);
      this.setView(this.localViewMode || 'perspective', true);
      this.updateLabelsAndPicking();
      this.callbacks.onGalacticMode?.(false);
    }
  }

  setOrbitsVisible(value) {
    this.showOrbits = value;
    for (const visual of this.visuals.values()) if (visual.orbitLine) visual.orbitLine.visible = value;
  }
  setLabelsVisible(value) { this.showLabels = value; }
  setStarsVisible(value) {
    this.showStars = value;
    this.scene.background = value && !this.galaxyMode ? this.textures.stars : new THREE.Color(0x010204);
  }
  setGravityVisible(value) {
    this.showGravity = value;
    this.gravityDirty = true;
    if (value) this.updateGravity();
    this.syncGlobalVisibility();
  }

  /** Oculta las capas globales al enfocar un cuerpo y las restaura al volver. */
  syncGlobalVisibility() {
    const focused = Boolean(this.focusedId);
    this.gravity.lines.visible = this.showGravity && !focused && !this.galaxyMode;
    this.heliosphere?.setVisible(this.showHeliosphere && !focused && !this.galaxyMode);
    this.catalogLayer?.syncVisibility();
  }

  frameHeliosphere() {
    if (!this.heliosphere || this.galaxyMode) return false;
    const distance = this.heliosphere.radiusUnits / Math.tan(this.camera.fov * Math.PI / 360) * 1.12;
    const direction = new THREE.Vector3(0.38, 0.32, 1).normalize();
    const toCamera = direction.multiplyScalar(distance);
    this.controls.maxDistance = Math.max(this.controls.maxDistance, distance * 2.2);
    this.camera.far = Math.max(this.camera.far, distance * 3);
    this.camera.updateProjectionMatrix();
    this.cameraTween = {
      toCamera, toTarget: new THREE.Vector3(),
      start: performance.now(), duration: this.reducedMotion ? 1 : 950,
      fromCamera: this.camera.position.clone(), fromTarget: this.controls.target.clone(),
    };
    this.focusedId = null;
    this.lastFocusPosition = null;
    this.cameraPresetActive = false;
    this.callbacks.onFocus?.(null);
    this.syncGlobalVisibility();
    return true;
  }

  setHeliosphereVisible(value) {
    const wasVisible = this.showHeliosphere;
    this.showHeliosphere = value;
    if (value && !wasVisible && !this.focusedId && !this.galaxyMode) {
      this.preHeliosphereView = {
        position: this.camera.position.clone(),
        target: this.controls.target.clone(),
        viewMode: this.viewMode,
      };
      this.frameHeliosphere();
    } else if (!value && this.preHeliosphereView && !this.focusedId) {
      const saved = this.preHeliosphereView;
      this.cameraTween = {
        toCamera: saved.position, toTarget: saved.target,
        start: performance.now(), duration: this.reducedMotion ? 1 : 950,
        fromCamera: this.camera.position.clone(), fromTarget: this.controls.target.clone(),
      };
      this.preHeliosphereView = null;
    } else if (!value) {
      this.preHeliosphereView = null;
    }
    this.syncGlobalVisibility();
  }

  focus(id, immediate = false, cutaway = false) {
    this.catalogLayer?.clearFocus();
    this.catalogLayer?.setFocusHidden(true);
    const visual = this.visuals.get(id);
    if (!visual) return;
    this.focusedId = id;
    for (const other of this.visuals.values()) if (other.orbitLine) other.orbitLine.visible = false;
    const radius = visual.collisionRadius ?? visual.radius;
    this.cameraPresetActive = false;
    const ringFactor = visual.ringOuter || 1;
    const interiorRadius = cutaway ? (this.interior?.frameRadius ?? radius) : radius;
    const fitFactor = cutaway && (this.interior?.separation ?? 0) > 0.001 ? 0.9 : 1.28;
    const distance = Math.max(interiorRadius / Math.tan(this.camera.fov * Math.PI / 360) * fitFactor, radius * ringFactor * 1.2, this.scaleMode === 'true' ? radius * 8 : 0.8);
    this.controls.minDistance = Math.max(radius * ringFactor * 1.05, 1e-8);
    const separated = cutaway && (this.interior?.separation ?? 0) > 0.001;
    const direction = cutaway
      ? (separated ? new THREE.Vector3(0.04, 0.2, 1) : new THREE.Vector3(0.12, 0.3, 1))
      : id === 'sun' ? new THREE.Vector3(1, 0.45, 1) : visual.group.position.clone().multiplyScalar(-1);
    if (direction.lengthSq() < 1e-12) direction.set(1, 0.45, 1);
    direction.normalize().add(new THREE.Vector3(0, 0.18, 0)).normalize();
    const offset = direction.multiplyScalar(distance);
    this.camera.near = Math.max(interiorRadius / 90, 0.00000001);
    this.camera.far = Math.max(10000, distance * 100);
    this.camera.updateProjectionMatrix();
    this.gravityDirty = true;
    this.cameraTween = { bodyId: id, offset, start: performance.now(), duration: immediate || this.reducedMotion ? 1 : 950, fromCamera: this.camera.position.clone(), fromTarget: this.controls.target.clone() };
    if (immediate) { this.focusedId = id; this.camera.position.copy(visual.group.position).add(offset); this.controls.target.copy(visual.group.position); this.lastFocusPosition = visual.group.position.clone(); this.cameraTween = null; }
    this.syncGlobalVisibility();
    this.callbacks.onFocus?.(id);
  }

  setView(view = 'perspective', immediate = false) {
    this.catalogLayer?.clearFocus();
    this.catalogLayer?.setFocusHidden(false);
    for (const visual of this.visuals.values()) if (visual.orbitLine) visual.orbitLine.visible = this.showOrbits;
    const real = this.scaleMode === 'true';
    const aspect = Math.max(0.35, this.camera.aspect || 1);
    const tangent = Math.tan(this.camera.fov * Math.PI / 360);
    const fit = radius => Math.max(radius / tangent, radius / (tangent * aspect)) * 1.12;
    // La vista del sistema encuadra el Sistema Solar, no los 1,59 M de puntos del LOD.
    const systemDistance = fit(real ? 1100 : 200);
    const direction = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
    let offset;
    if (view === 'top') offset = new THREE.Vector3(0, systemDistance, systemDistance * 0.0001);
    else if (view === 'edge') offset = direction(0, 0.025, 1).multiplyScalar(systemDistance);
    else if (view === 'inner') {
      const distance = fit(35);
      offset = direction(0, 55, real ? 75 : 78).multiplyScalar(distance);
    } else if (view === 'outer') {
      offset = direction(0, real ? 1050 : 165, real ? 1750 : 245).multiplyScalar(systemDistance);
    } else {
      view = 'perspective';
      offset = direction(0, real ? 1550 : 210, real ? 2450 : 300).multiplyScalar(systemDistance);
    }
    this.viewMode = view;
    this.controls.minDistance = 1e-8;
    this.cameraPresetActive = true;
    this.camera.near = real ? (view === 'inner' ? 0.001 : 0.02) : 0.01;
    this.camera.far = Math.max(20000, this.catalogLayer?.requiredFar(systemDistance) ?? systemDistance * 2 + 1000);
    this.controls.maxDistance = Math.max(9000, this.catalogLayer?.requiredMaxDistance(systemDistance) ?? systemDistance * 2.5);
    this.camera.updateProjectionMatrix();
    this.focusedId = null;
    this.lastFocusPosition = null;
    this.preHeliosphereView = null;
    this.gravityDirty = true;
    if (immediate) {
      this.cameraTween = null;
      this.camera.position.copy(offset);
      this.controls.target.set(0, 0, 0);
    } else {
      this.cameraTween = { bodyId: null, offset, start: performance.now(), duration: this.reducedMotion ? 1 : 950, fromCamera: this.camera.position.clone(), fromTarget: this.controls.target.clone() };
    }
    this.callbacks.onFocus?.(null);
    this.callbacks.onView?.(view);
    this.syncGlobalVisibility();
  }

  overview() { this.setView('perspective'); }

  pick(event) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects([...this.visuals.values()].map(v => v.hit), false);
    return hits[0]?.object.userData.bodyId || null;
  }

  selectAt(event, focus) {
    const raycaster = this.setRayFromEvent(event);
    if (this.interior?.group.visible) {
      const layerHit = this.interior.pick(raycaster);
      if (layerHit) {
        this.interior.selectLayer(layerHit.index);
        this.callbacks.onInteriorLayer?.(this.interior.model.id, layerHit.index);
        return;
      }
    }
    const canonicalId = this.catalogLayer?.pick(event) ?? null;
    if (canonicalId) {
      this.callbacks.onCatalogSelect?.(canonicalId, focus);
      return;
    }
    // Si el punto no existe o no sobrevive el depth real, se conserva el picking legacy.
    const id = this.pick(event);
    if (id) this.callbacks.onSelect?.(id, focus);
  }

  bindEvents() {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', event => { this.pointerStart = { x: event.clientX, y: event.clientY }; });
    canvas.addEventListener('pointerup', event => {
      if (!this.pointerStart || Math.hypot(event.clientX - this.pointerStart.x, event.clientY - this.pointerStart.y) > 5) return;
      this.selectAt(event, false);
    });
    canvas.addEventListener('dblclick', event => {
      this.selectAt(event, true);
    });
  }

  resize() {
    const width = Math.max(1, this.container.clientWidth), height = Math.max(1, this.container.clientHeight);
    const previousAspect = this.camera.aspect;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.cameraPresetActive && Math.abs(previousAspect - this.camera.aspect) > 1e-6) this.setView(this.viewMode, true);
  }
}

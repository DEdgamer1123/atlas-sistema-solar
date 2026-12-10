import * as THREE from 'three';
import { ModularBinaryView } from './modular-binary.js';
import { eclipticToGalactic, icrsToGalactic } from './galactic.js';
import ORBIT_EVIDENCE from '../data/phase4/mwpotential2014-vertical-validation-v1.json' with { type: 'json' };

export const GALACTIC_SCALE_PC = 0.04;
export const GALACTIC_VERTICAL_EXAGGERATION = 20;
export const SUN_GALACTIC_PC = Object.freeze([8000, 0, 20]);

/** Gaia: pc heliocéntricos → presentación Three (Y arriba). */
export const toThreePc = (position, scale = GALACTIC_SCALE_PC) => new THREE.Vector3(position[0] * scale, position[2] * scale, -position[1] * scale);
/** MWPotential2014: kpc galactocéntricos → pc → presentación Three. */
export const toThreeKpc = (position, scale = GALACTIC_SCALE_PC, verticalScale = 1) => toThreePc([position[0] * 1000, position[1] * 1000, position[2] * 1000 * verticalScale], scale);
export const heliocentricToGalactocentric = position => position.map((value, index) => value + SUN_GALACTIC_PC[index]);

export class GalaxyLayer {
  constructor(solar) {
    this.solar = solar;
    this.runtime = solar.runtime ?? globalThis.__ATLAS_MODULAR__;
    this.group = new THREE.Group();
    this.group.name = 'Contexto galáctico · marco galactocéntrico · Gaia local + MWPotential2014';
    this.group.visible = false;
    this.localGroup = new THREE.Group();
    this.localGroup.name = 'Vecindario Gaia local · inset trasladado con el Sol; no propagación estelar';
    this.group.add(this.localGroup);
    this.solarGlyph = new THREE.Group();
    this.solarGlyph.name = 'Sistema Solar · esquema no a escala, viaja con el marcador';
    this.localGroup.add(this.solarGlyph);
    this.ready = false;
    this.clockMyr = 0;
    this.lastTime = null;
    this.localMaxRadius = 0;
  }

  async init() {
    const { bytes } = await this.runtime.loadPackageBytes('gaia-dr3');
    const view = new ModularBinaryView(bytes, 'ATLJSON1', this.runtime.state.manifest.packages['gaia-dr3'].schemaSHA256);
    this.data = view.json();
    const positions = new Float32Array(this.data.records.length * 3);
    this.data.records.forEach((record, index) => {
      // Gaia se conserva en pc heliocéntricos dentro de un inset local.
      const point = toThreePc(record.positionGalactic);
      this.localMaxRadius = Math.max(this.localMaxRadius, point.length());
      positions.set(point.toArray(), index * 3);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.stars = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xc5d8e8, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.88, depthWrite: false }));
    this.stars.name = `Gaia DR3 · ${this.data.records.length} estrellas reales · vecindario local ≤50 pc`;
    this.stars.frustumCulled = false;
    this.localGroup.add(this.stars);
    this.localGroup.add(this.plane(eclipticToGalactic([0, 0, 1]), 0xb59a65, 'Eclíptica local · inset', 4));
    this.localGroup.add(this.plane(icrsToGalactic([0, 0, 1]), 0x7187b8, 'Ecuador ICRS local · inset', 4));
    this.buildSolarGlyph();

    // Marco galactocéntrico: 1 pc = 0.04 unidades; la órbita se convierte desde kpc.
    this.group.add(this.plane([0, 0, 1], 0x668899, 'Plano galáctico · esquema 20 kpc', 800));
    this.bulge = new THREE.Mesh(
      new THREE.SphereGeometry(40, 32, 16),
      new THREE.MeshBasicMaterial({ color: 0x8a6d4d, transparent: true, opacity: 0.16, depthWrite: false }),
    );
    this.bulge.name = 'Bulbo del potencial · esquema, no imagen observacional';
    this.group.add(this.bulge);
    this.disk = new THREE.Mesh(
      new THREE.CylinderGeometry(320, 320, 8, 128, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x35566a, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.disk.name = 'Disco del potencial · esquema 8 kpc de radio, no mapa estelar';
    this.group.add(this.disk);
    this.galacticCenter = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffc378 }));
    this.galacticCenter.name = 'Centro galáctico · origen del marco';
    this.group.add(this.galacticCenter);

    const orbitPoints = ORBIT_EVIDENCE.orbitSamples.map(sample => toThreeKpc(sample.positionGalactic, GALACTIC_SCALE_PC, GALACTIC_VERTICAL_EXAGGERATION));
    this.orbitRadiusUnits = orbitPoints[0].length();
    this.orbitRadiusUnitsPhysical = toThreeKpc(ORBIT_EVIDENCE.orbitSamples[0].positionGalactic).length();
    this.orbit = new THREE.Line(new THREE.BufferGeometry().setFromPoints(orbitPoints), new THREE.LineBasicMaterial({ color: 0xe0b76c, transparent: true, opacity: 0.9 }));
    this.orbit.name = 'Órbita 3D idealizada con oscilación vertical · MWPotential2014 · W=7.25 km/s · z×20 presentación';
    this.group.add(this.orbit);
    this.marker = new THREE.Mesh(new THREE.SphereGeometry(0.8, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffdf94 }));
    this.marker.name = 'Sol · marcador de escenario idealizado';
    this.group.add(this.marker);
    this.marker.position.copy(toThreeKpc(ORBIT_EVIDENCE.orbitSamples[0].positionGalactic, GALACTIC_SCALE_PC, GALACTIC_VERTICAL_EXAGGERATION));
    this.localGroup.position.copy(this.marker.position);
    this.solar.scene.add(this.group);
    this.ready = true;
    return this;
  }

  buildSolarGlyph() {
    const glyph = this.solarGlyph;
    const sun = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffdf94 }));
    sun.name = 'Sol · glifo del Sistema Solar';
    glyph.add(sun);
    const radii = [0.34, 0.46, 0.6, 0.78, 1.0, 1.24, 1.5, 1.78];
    const colors = [0xb9a58e, 0xd8b48b, 0x7eb6d8, 0xc58a72, 0xd6b28a, 0xcbb58a, 0x9bc7cf, 0x789fd0];
    radii.forEach((radius, index) => {
      const points = [];
      for (let step = 0; step < 96; step++) {
        const angle = step / 96 * Math.PI * 2;
        points.push(new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius));
      }
      const ring = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: colors[index], transparent: true, opacity: 0.42, depthWrite: false }));
      ring.name = `Órbita esquemática ${index + 1}`;
      glyph.add(ring);
      const planet = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: colors[index] }));
      const angle = index * 0.9;
      planet.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      planet.name = `Planeta esquemático ${index + 1}`;
      glyph.add(planet);
    });
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = 512; canvas.height = 96;
      const context = canvas.getContext('2d');
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.font = '600 30px Inter, Segoe UI, sans-serif';
      context.fillStyle = '#e6d7ad';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('SISTEMA SOLAR', canvas.width / 2, canvas.height / 2);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
      label.name = 'Etiqueta del Sistema Solar esquemático';
      label.position.set(0, 2.15, 0);
      label.scale.set(4.8, 0.9, 1);
      glyph.add(label);
    }
    glyph.userData = { schematic: true, scale: 'no a escala; no es una efeméride planetaria' };
  }

  plane(normal, color, name, size) {
    const grid = new THREE.GridHelper(size, 20, color, color);
    grid.name = name;
    grid.material.transparent = true;
    grid.material.opacity = 0.45;
    const direction = toThreePc(normal).normalize();
    grid.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
    return grid;
  }

  setEnabled(value) { this.group.visible = Boolean(value); }

  focusPosition() {
    return this.marker?.position.clone() ?? toThreeKpc([8, 0, 0.02], GALACTIC_SCALE_PC, GALACTIC_VERTICAL_EXAGGERATION);
  }

  frame({ running = true, direction = 1, speedIndex = 5, tdb = null } = {}) {
    if (!this.ready) return;
    const now = performance.now();
    if (this.lastTime === null) this.lastTime = now;
    const elapsed = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (running) {
      // Time-lapse de presentación, no la fecha TDB. La velocidad de la simulación lo controla.
      const rate = [0.05, 0.1, 0.2, 0.4, 0.7, 1, 2, 4][speedIndex] ?? 1;
      this.clockMyr = (this.clockMyr + direction * elapsed * rate + 250) % 250;
      this.galacticRateMyrPerSecond = rate;
    }
    this.galacticRunning = running;
    this.galacticDirection = direction;
    this.galacticTDB = tdb;
    const index = Math.min(ORBIT_EVIDENCE.orbitSamples.length - 1, Math.floor(this.clockMyr / 250 * (ORBIT_EVIDENCE.orbitSamples.length - 1)));
    const previousMarker = this.marker.position.clone();
    this.marker.position.copy(toThreeKpc(ORBIT_EVIDENCE.orbitSamples[index].positionGalactic, GALACTIC_SCALE_PC, GALACTIC_VERTICAL_EXAGGERATION));
    const delta = this.marker.position.clone().sub(previousMarker);
    // El inset local acompaña al Sol; no se propaga el movimiento de las estrellas Gaia.
    this.localGroup.position.copy(this.marker.position);
    if (this.solar.camera && this.solar.controls) {
      this.solar.camera.position.add(delta);
      this.solar.controls.target.copy(this.marker.position);
    }
    this.solar.callbacks.onGalacticTime?.(this.clockMyr, { rate: this.galacticRateMyrPerSecond ?? 1, running, direction, tdb });
  }

  diagnostics() {
    return {
      ready: this.ready,
      stars: this.data?.records.length ?? 0,
      radialVelocityNull: this.data ? this.data.records.filter(record => record.radialVelocity === null).length : null,
      orbitSamples: ORBIT_EVIDENCE.orbitSamples.length,
      energyMaxRelativeDrift: ORBIT_EVIDENCE.energyMaxRelativeDrift,
      radiusMinKpc: ORBIT_EVIDENCE.radiusMinKpc,
      radiusMaxKpc: ORBIT_EVIDENCE.radiusMaxKpc,
      zMinKpc: ORBIT_EVIDENCE.zMinKpc,
      zMaxKpc: ORBIT_EVIDENCE.zMaxKpc,
      verticalRangeKpc: ORBIT_EVIDENCE.verticalRangeKpc,
      verticalVelocitySource: ORBIT_EVIDENCE.verticalVelocitySource,
      scenario: ORBIT_EVIDENCE.scenario,
      clockMyr: this.clockMyr,
      galacticRateMyrPerSecond: this.galacticRateMyrPerSecond ?? null,
      galacticRunning: this.galacticRunning ?? null,
      galacticDirection: this.galacticDirection ?? null,
      galacticTDB: this.galacticTDB ?? null,
      scale: '1 pc = 0.04 unidades de presentación; la órbita kpc se convierte a pc antes de dibujarse',
      frame: 'galactocéntrico; Gaia local en inset heliocéntrico trasladado con el Sol',
      markerPosition: this.marker?.position.toArray() ?? null,
      localCenter: this.localGroup.position.toArray(),
      markerLocalSeparation: this.marker ? this.marker.position.distanceTo(this.localGroup.position) : null,
      orbitRadiusUnits: this.orbitRadiusUnits ?? null,
      orbitRadiusUnitsPhysical: this.orbitRadiusUnitsPhysical ?? null,
      verticalExaggeration: GALACTIC_VERTICAL_EXAGGERATION,
      verticalScaleNote: 'La componente z se multiplica ×20 solo para legibilidad; los datos científicos conservan kpc reales.',
      localMaxRadiusUnits: this.localMaxRadius,
      localStarsPropagated: false,
      solarGlyph: { visible: Boolean(this.solarGlyph?.visible), planets: 8, scale: 'esquema no a escala; no es una efeméride planetaria' },
      model: 'Gaia DR3 local real; MWPotential2014 3D idealizado con oscilación vertical W=7.25 km/s, no solución observacional; inset local no propagado',
    };
  }
}

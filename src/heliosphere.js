import * as THREE from 'three';

/**
 * Heliosfera esquemática y animada. La heliopausa real no es una esfera ni una
 * superficie medida; esta malla solo comunica la escala aproximada de la burbuja
 * solar y la modulación de los rayos cósmicos galácticos.
 */
export class HeliosphereLayer {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'Heliosfera · esquema idealizado, no superficie medida';
    this.group.visible = false;
    this.radiusUnits = 1;
    this.lastUpdate = null;

    const shell = new THREE.Mesh(this.shapeGeometry(1, 160, 96), this.shellMaterial(0x62c7d9, 0.5));
    shell.name = 'Burbuja heliosférica · superficie esquemática';
    const sheath = new THREE.Mesh(this.shapeGeometry(0.94, 160, 96), new THREE.MeshBasicMaterial({
      color: 0x4f9bb5, transparent: true, opacity: 0.008, side: THREE.DoubleSide,
      depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    sheath.name = 'Heliofunda · región entre el choque y la heliopausa';
    const shock = new THREE.Mesh(this.shapeGeometry(0.82, 144, 80), this.shellMaterial(0x8fe0ea, 0.16));
    shock.name = 'Choque de terminación · esquema';
    this.group.add(shell, sheath, shock);
    this.shell = shell;
    this.sheath = sheath;
    this.shock = shock;

    this.wind = this.createWindParticles(700);
    this.cosmic = this.createCosmicParticles(460);
    this.group.add(this.wind.points, this.cosmic.points);
  }

  shellMaterial(color, opacity) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uOpacity: { value: opacity },
      },
      vertexShader: `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vNormal;
varying vec3 vView;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`,
      fragmentShader: `#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor;
uniform float uOpacity;
varying vec3 vNormal;
varying vec3 vView;
void main(){
  #include <logdepthbuf_fragment>
  float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.4);
  gl_FragColor = vec4(uColor, rim * uOpacity + 0.003);
}`,
      transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
    });
  }

  shapeGeometry(radius, widthSegments, heightSegments) {
    const geometry = new THREE.SphereGeometry(radius, widthSegments, heightSegments);
    const position = geometry.attributes.position;
    for (let index = 0; index < position.count; index++) {
      const x = position.getX(index), y = position.getY(index), z = position.getZ(index);
      const tail = Math.max(0, -x / radius);
      position.setX(index, x * (1 + 0.9 * tail));
      position.setY(index, y * (1 - 0.28 * tail));
      position.setZ(index, z * (1 - 0.28 * tail));
    }
    geometry.computeVertexNormals();
    return geometry;
  }

  createWindParticles(count) {
    const positions = new Float32Array(count * 3);
    const previous = new Float32Array(count * 3);
    const trailPositions = new Float32Array(count * 6);
    const radii = new Float32Array(count);
    const directions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const u = Math.random() * 2 - 1, phi = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      directions[i * 3] = s * Math.cos(phi);
      directions[i * 3 + 1] = u;
      directions[i * 3 + 2] = s * Math.sin(phi);
      radii[i] = 0.22 + Math.random() * 0.78;
      speeds[i] = 0.2 + Math.random() * 0.24;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const points = new THREE.Points(geometry, new THREE.PointsMaterial({
      color: 0xff9d3d, size: 0.78, sizeAttenuation: true, transparent: true,
      opacity: 0.4, depthWrite: false, blending: THREE.NormalBlending,
    }));
    points.name = 'Viento solar · partículas animadas de presentación';
    const trailGeometry = new THREE.BufferGeometry();
    trailGeometry.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
    const trails = new THREE.LineSegments(trailGeometry, new THREE.LineBasicMaterial({
      color: 0xffa84d, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.NormalBlending,
    }));
    trails.name = 'Estelas del viento solar';
    points.add(trails);
    return { points, trails, geometry, trailGeometry, positions, previous, trailPositions, radii, directions, speeds, count, initialized: false };
  }

  createCosmicParticles(count) {
    const positions = new Float32Array(count * 3);
    const previous = new Float32Array(count * 3);
    const trailPositions = new Float32Array(count * 6);
    const radii = new Float32Array(count);
    const directions = new Float32Array(count * 3);
    const tangents = new Float32Array(count * 3);
    const state = new Uint8Array(count);
    const penetrate = new Uint8Array(count);
    const ages = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const u = Math.random() * 2 - 1, phi = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const dx = s * Math.cos(phi), dy = u, dz = s * Math.sin(phi);
      directions[i * 3] = dx; directions[i * 3 + 1] = dy; directions[i * 3 + 2] = dz;
      // Tangente alrededor del eje Y para desviar la trayectoria en la heliopausa.
      const tx = -dz, tz = dx, length = Math.hypot(tx, tz) || 1;
      tangents[i * 3] = tx / length; tangents[i * 3 + 1] = 0; tangents[i * 3 + 2] = tz / length;
      radii[i] = 1.25 + Math.random() * 0.55;
      penetrate[i] = Math.random() < 0.18 ? 1 : 0;
      ages[i] = Math.random() * 2;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const points = new THREE.Points(geometry, new THREE.PointsMaterial({
      color: 0x9b7bff, size: 0.95, sizeAttenuation: true, transparent: true,
      opacity: 0.42, depthWrite: false, blending: THREE.NormalBlending,
    }));
    points.name = 'Rayos cósmicos galácticos · modulación esquemática';
    const trailGeometry = new THREE.BufferGeometry();
    trailGeometry.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
    const trails = new THREE.LineSegments(trailGeometry, new THREE.LineBasicMaterial({
      color: 0x8a6bff, transparent: true, opacity: 0.26, depthWrite: false, blending: THREE.NormalBlending,
    }));
    trails.name = 'Estelas de rayos cósmicos';
    points.add(trails);
    return { points, trails, geometry, trailGeometry, positions, previous, trailPositions, radii, directions, tangents, state, penetrate, ages, count, initialized: false };
  }

  windPoint(directionX, directionY, directionZ, radius, target) {
    const tail = Math.max(0, -directionX);
    target.set(
      directionX * (1 + 0.9 * tail) * radius,
      directionY * (1 - 0.28 * tail) * radius,
      directionZ * (1 - 0.28 * tail) * radius,
    );
    return target;
  }

  update(now = performance.now()) {
    const delta = this.lastUpdate === null ? 0 : Math.min(0.08, (now - this.lastUpdate) / 1000);
    this.lastUpdate = now;
    this.particlesRotation = (this.particlesRotation ?? 0) + delta * 0.045;
    this.wind.points.rotation.y = this.particlesRotation;
    this.cosmic.points.rotation.y = this.particlesRotation * 0.6;
    this.sheath.rotation.y -= delta * 0.006;
    this.wind.points.material.opacity = 0.25 + 0.06 * (0.5 + 0.5 * Math.sin(now * 0.0011));
    this.cosmic.points.material.opacity = 0.32 + 0.06 * (0.5 + 0.5 * Math.sin(now * 0.00135 + 1.7));
    if (!this.group.visible) return;

    const point = new THREE.Vector3();
    for (let i = 0; i < this.wind.count; i++) {
      this.wind.radii[i] += delta * this.wind.speeds[i];
      if (this.wind.radii[i] > 1.02) this.wind.radii[i] = 0.12 + Math.random() * 0.08;
      const dx = this.wind.directions[i * 3], dy = this.wind.directions[i * 3 + 1], dz = this.wind.directions[i * 3 + 2];
      this.windPoint(dx, dy, dz, this.wind.radii[i], point);
      const p = i * 3, q = i * 6;
      this.wind.positions[p] = point.x;
      this.wind.positions[p + 1] = point.y;
      this.wind.positions[p + 2] = point.z;
      const streak = 0.045;
      this.wind.trailPositions[q] = point.x + dx * streak;
      this.wind.trailPositions[q + 1] = point.y + dy * streak;
      this.wind.trailPositions[q + 2] = point.z + dz * streak;
      this.wind.trailPositions[q + 3] = point.x;
      this.wind.trailPositions[q + 4] = point.y;
      this.wind.trailPositions[q + 5] = point.z;
    }
    this.wind.initialized = true;
    this.wind.geometry.attributes.position.needsUpdate = true;
    this.wind.trailGeometry.attributes.position.needsUpdate = true;

    for (let i = 0; i < this.cosmic.count; i++) {
      const dx = this.cosmic.directions[i * 3], dy = this.cosmic.directions[i * 3 + 1], dz = this.cosmic.directions[i * 3 + 2];
      if (this.cosmic.state[i] === 0) {
        this.cosmic.radii[i] -= delta * (0.14 + (i % 7) * 0.007);
        const floor = this.cosmic.penetrate[i] ? 0.22 : 1.045;
        if (this.cosmic.radii[i] <= floor) {
          if (this.cosmic.penetrate[i]) {
            this.cosmic.radii[i] = 1.3 + Math.random() * 0.5;
            this.cosmic.ages[i] = 0;
          } else {
            this.cosmic.state[i] = 1;
            this.cosmic.ages[i] = 0;
            this.cosmic.radii[i] = 1.045;
          }
        }
        this.windPoint(dx, dy, dz, this.cosmic.radii[i], point);
      } else {
        this.cosmic.ages[i] += delta;
        const sweep = this.cosmic.ages[i] * 0.55;
        const tx = this.cosmic.tangents[i * 3], tz = this.cosmic.tangents[i * 3 + 2];
        this.windPoint(dx, dy, dz, 1.045, point);
        point.x += tx * sweep;
        point.z += tz * sweep;
        point.y += Math.sin(sweep * 3.1 + i) * 0.012;
        if (this.cosmic.ages[i] > 0.9) {
          this.cosmic.state[i] = 0;
          this.cosmic.radii[i] = 1.35 + Math.random() * 0.55;
          this.cosmic.ages[i] = 0;
        }
      }
      const p = i * 3, q = i * 6;
      this.cosmic.positions[p] = point.x;
      this.cosmic.positions[p + 1] = point.y;
      this.cosmic.positions[p + 2] = point.z;
      const deflected = this.cosmic.state[i] === 1;
      const streak = 0.07;
      const tx = deflected ? this.cosmic.tangents[i * 3] : dx;
      const ty = deflected ? 0 : dy;
      const tz = deflected ? this.cosmic.tangents[i * 3 + 2] : dz;
      const sign = deflected ? -1 : 1;
      this.cosmic.trailPositions[q] = point.x + tx * streak * sign;
      this.cosmic.trailPositions[q + 1] = point.y + ty * streak * sign;
      this.cosmic.trailPositions[q + 2] = point.z + tz * streak * sign;
      this.cosmic.trailPositions[q + 3] = point.x;
      this.cosmic.trailPositions[q + 4] = point.y;
      this.cosmic.trailPositions[q + 5] = point.z;
    }
    this.cosmic.initialized = true;
    this.cosmic.geometry.attributes.position.needsUpdate = true;
    this.cosmic.trailGeometry.attributes.position.needsUpdate = true;
  }

  updateScale(scaleMode) {
    // 120 UA es una escala de presentación, no una frontera esférica medida.
    this.radiusUnits = scaleMode === 'true' ? 120 * 20 : 20 * Math.pow(120, 0.55);
    this.group.scale.setScalar(this.radiusUnits);
    const size = Math.max(1.1, this.radiusUnits * 0.012);
    if (this.wind) this.wind.points.material.size = size;
    if (this.cosmic) this.cosmic.points.material.size = size * 1.15;
  }

  setVisible(value) { this.group.visible = Boolean(value); }

  diagnostics() {
    const shellTriangles = this.shell.geometry.index ? this.shell.geometry.index.count / 3 : this.shell.geometry.attributes.position.count / 3;
    return {
      visible: this.group.visible,
      radiusUnits: this.radiusUnits,
      particles: this.shell?.geometry.attributes.position.count ?? 0,
      solarWindParticles: this.wind.count,
      cosmicRayParticles: this.cosmic.count,
      deflectedCosmicRays: [...this.cosmic.state].filter(value => value === 1).length,
      penetratingCosmicRays: [...this.cosmic.penetrate].filter(value => value === 1).length,
      polygons: Math.round(shellTriangles),
      animated: true,
      shellStyle: 'smooth-rim-no-wireframe',
      shielding: 'La heliosfera modula el flujo de rayos cósmicos; no es un escudo total ni una superficie medida.',
      note: 'Heliosfera esquemática y animada; la heliopausa no es una esfera medida.',
    };
  }
}

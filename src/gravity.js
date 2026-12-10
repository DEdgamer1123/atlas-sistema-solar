import * as THREE from 'three';
import { BARNES_HUT_THETA, buildBarnesHutTree, evaluateBarnesHut } from './gravity-field.js';

const AU_SCALE = 20;
const MAX_WELLS = 64;

/**
 * Una sola malla continua. Cada masa aporta un pozo local normalizado; la suma
 * se representa sobre la misma superficie. Es una visualización multiescala,
 * no una comparación de profundidades físicas ni una métrica de curvatura.
 */
export class GravityGrid {
  constructor(divisions = 480) {
    this.divisions = divisions;
    const side = divisions + 1, positions = [], indices = [];
    for (let z = 0; z < side; z++) for (let x = 0; x < side; x++) {
      const index = z * side + x;
      positions.push(x / divisions * 2 - 1, 0, z / divisions * 2 - 1);
      if (x < divisions) indices.push(index, index + 1);
      if (z < divisions) indices.push(index, index + side);
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    this.geometry.setIndex(indices);
    this.nodesA = null; this.nodesB = null;
    this.wells = Array.from({ length: MAX_WELLS }, () => new THREE.Vector4());
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uCenter: { value: new THREE.Vector3() }, uExtent: { value: 1 }, uDistanceScale: { value: 1 },
        uMaxDepth: { value: 1 }, uFieldScale: { value: 1 }, uLogRange: { value: 1 },
        uTheta: { value: BARNES_HUT_THETA }, uNodeCount: { value: 0 },
        uNodesA: { value: null }, uNodesB: { value: null },
        uWells: { value: this.wells }, uWellCount: { value: 0 },
      },
      vertexShader: `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        uniform vec3 uCenter;
        uniform float uExtent, uMaxDepth;
        uniform vec4 uWells[${MAX_WELLS}];
        uniform int uWellCount;
        varying vec3 vColor;
        varying vec2 vLocal;
        void main() {
          vec2 gridPoint = uCenter.xz + position.xz * uExtent;
          vLocal = position.xz;
          float sum = 0.0;
          for (int i = 0; i < ${MAX_WELLS}; i++) {
            if (i >= uWellCount) break;
            vec4 well = uWells[i];
            vec2 delta = gridPoint - well.xy;
            float sigma = max(well.z, 1e-6);
            sum += well.w * exp(-dot(delta, delta) / (2.0 * sigma * sigma));
          }
          float depth = uMaxDepth * (1.0 - exp(-1.6 * sum));
          float t = clamp(depth / max(uMaxDepth, 1e-6), 0.0, 1.0);
          vColor = vec3(0.08 + 0.32 * t, 0.24 + 0.55 * t, 0.34 + 0.55 * t);
          vec3 transformed = vec3(uCenter.x + position.x * uExtent, uCenter.y - depth, uCenter.z + position.z * uExtent);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
          #include <logdepthbuf_vertex>
        }
      `,
      fragmentShader: `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        varying vec3 vColor;
        varying vec2 vLocal;
        void main() {
          #include <logdepthbuf_fragment>
          float radius = length(vLocal);
          float fade = 1.0 - smoothstep(0.88, 1.0, radius);
          gl_FragColor = vec4(vColor, 0.62 * fade);
        }
      `,
      transparent: true, blending: THREE.NormalBlending, depthWrite: false,
    });
    this.lines = new THREE.LineSegments(this.geometry, this.material);
    this.lines.name = 'Potencial newtoniano multiescala · una malla con 35 pozos normalizados';
    this.lines.frustumCulled = false;
    this.lines.renderOrder = -1;
    this.lines.visible = false;
    this.extent = 0; this.maxDepth = 0; this.bodyCount = 0; this.wellCount = 0;
    this.unknownMassCount = 0; this.estimatedMassCount = 0;
    this.theta = BARNES_HUT_THETA;
    this.lastTree = null;
  }

  updateTextures(tree) {
    const count = tree.nodes.length;
    if (!this.nodesA || this.nodesA.image.height !== count) {
      this.nodesA?.dispose(); this.nodesB?.dispose();
      this.nodesA = new THREE.DataTexture(new Float32Array(count * 4), 1, count, THREE.RGBAFormat, THREE.FloatType);
      this.nodesB = new THREE.DataTexture(new Float32Array(count * 4), 1, count, THREE.RGBAFormat, THREE.FloatType);
      for (const texture of [this.nodesA, this.nodesB]) {
        texture.minFilter = texture.magFilter = THREE.NearestFilter;
        texture.generateMipmaps = false; texture.needsUpdate = true;
      }
    }
    const a = this.nodesA.image.data, b = this.nodesB.image.data;
    tree.nodes.forEach((node, index) => {
      a.set([...node.massCenter, node.size], index * 4);
      b.set([node.gm, node.softening, node.firstChild, node.skip], index * 4);
    });
    this.nodesA.needsUpdate = this.nodesB.needsUpdate = true;
    this.material.uniforms.uNodesA.value = this.nodesA;
    this.material.uniforms.uNodesB.value = this.nodesB;
    this.material.uniforms.uNodeCount.value = count;
  }

  update({ center, extent, bodies, real, unknownMassCount = 0, estimatedMassCount = 0 }) {
    if (!(extent > 0) || !bodies.length) return;
    this.extent = extent; this.bodyCount = bodies.length;
    this.unknownMassCount = unknownMassCount; this.estimatedMassCount = estimatedMassCount;
    this.maxDepth = extent * 0.22;
    const distanceScale = real ? 1 / AU_SCALE : 1;
    const samples = bodies.map(body => ({
      position: [body.position.x * distanceScale, (body.position.y - center.y) * distanceScale, body.position.z * distanceScale],
      gm: body.gmAU,
      softening: Math.max(body.radius * 1.08, extent / 400) * distanceScale,
    }));
    this.lastTree = buildBarnesHutTree(samples);
    this.updateTextures(this.lastTree);

    // Amplitud y ancho normalizados: todas las masas se ven en la misma malla.
    const logs = bodies.map(body => Math.log10(Math.max(body.gmAU, 1e-30)));
    const minLog = Math.min(...logs), maxLog = Math.max(...logs);
    const logRange = Math.max(maxLog - minLog, 1e-12);
    const count = Math.min(bodies.length, MAX_WELLS);
    this.wellCount = count;
    this.wells.forEach((well, index) => {
      if (index >= count) { well.set(0, 0, 1, 0); return; }
      const body = bodies[index];
      const sigma = Math.max(body.radius * 7, extent * 0.02);
      const amplitude = 0.65 + 0.35 * (logs[index] - minLog) / logRange;
      well.set(body.position.x, body.position.z, sigma, amplitude);
    });
    // El rango absoluto se conserva para potentialAt, pero no domina la malla.
    const maxRatio = Math.max(...samples.map(body => body.gm / body.softening), 1e-20);
    const fieldScale = maxRatio * 0.002;
    const uniforms = this.material.uniforms;
    uniforms.uCenter.value.copy(center);
    uniforms.uExtent.value = extent;
    uniforms.uDistanceScale.value = distanceScale;
    uniforms.uMaxDepth.value = this.maxDepth;
    uniforms.uFieldScale.value = fieldScale;
    uniforms.uLogRange.value = Math.log1p(maxRatio / fieldScale);
    uniforms.uTheta.value = BARNES_HUT_THETA;
    uniforms.uWellCount.value = count;
    uniforms.uWells.value = this.wells;
  }

  potentialAt(point, theta = BARNES_HUT_THETA) {
    if (!this.lastTree) return null;
    return evaluateBarnesHut(this.lastTree, point, theta).potential;
  }

  dispose() {
    this.geometry.dispose(); this.material.dispose();
    this.nodesA?.dispose(); this.nodesB?.dispose();
  }
}

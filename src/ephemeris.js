// Offline JPL/NAIF SPK type-2 ephemeris. Browser bytes live in a non-executable
// script block; Node tests read the same local asset. No runtime network APIs.

export const J2000 = 2451545.0;
export const AU_KM = 149597870.7;
export const SECONDS_PER_DAY = 86400.0;
export const EPHEMERIS_IDS = Object.freeze({
  sun: 10,
  mercury: 199, venus: 299, earth: 399, mars: 499, jupiter: 599,
  saturn: 699, uranus: 799, neptune: 899, pluto: 999,
  moon: 301, io: 501, europa: 502, ganymede: 503, callisto: 504,
  titan: 606, triton: 801,
});

const MAGIC = 'JPLSPK2\0';
const textDecoder = new TextDecoder('utf-8');
let singletonPromise = null;

function decodeBase64Chunks(base64) {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const bytes = new Uint8Array(base64.length / 4 * 3 - padding);
  const chunkCharacters = 4 * 1024 * 1024;
  let output = 0;
  for (let offset = 0; offset < base64.length; offset += chunkCharacters) {
    const chunk = atob(base64.slice(offset, offset + chunkCharacters));
    for (let i = 0; i < chunk.length; i++) bytes[output++] = chunk.charCodeAt(i);
  }
  if (output !== bytes.length) throw new Error('Invalid embedded JPL base64 length');
  return bytes;
}

async function embeddedBytes() {
  if (typeof globalThis !== 'undefined' && globalThis.__ATLAS_MODULAR_SPK_BYTES__) {
    const bytes = globalThis.__ATLAS_MODULAR_SPK_BYTES__;
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) throw new Error('Invalid modular JPL byte array');
    return bytes;
  }
  if (typeof globalThis !== 'undefined' && globalThis.__ATLAS_MODULAR_SPK_PROMISE__) {
    const bytes = await globalThis.__ATLAS_MODULAR_SPK_PROMISE__;
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) throw new Error('Invalid modular JPL promise result');
    return bytes;
  }
  if (typeof document !== 'undefined') {
    const payload = document.getElementById('jplPayload');
    if (!payload) throw new Error('Missing non-executable #jplPayload asset');
    const bytes = decodeBase64Chunks(payload.textContent);
    payload.remove();
    return bytes;
  }
  if (typeof process !== 'undefined' && process.versions?.node) {
    const fs = process.getBuiltinModule('node:fs');
    const path = process.getBuiltinModule('node:path');
    const filename = 'jpl-1800-2050.jplbin';
    const candidates = [
      path.resolve(process.cwd(), '.build/ephemeris/generated', filename),
      path.resolve(process.cwd(), '../../ephemeris/generated', filename),
      path.resolve(process.cwd(), 'generated', filename)
    ];
    const file = candidates.find(candidate => fs.existsSync(candidate));
    if (file) return fs.readFileSync(file);
    throw new Error(`Cannot locate ${filename} for Node ephemeris tests`);
  }
  throw new Error('No embedded JPL asset source is available');
}

function finiteJD(jdTDB) {
  if (!Number.isFinite(jdTDB)) {
    throw new TypeError(`JD TDB must be a finite number; received ${jdTDB}`);
  }
}

export class JPLEphemeris {
  /**
   * Normally constructed by loadEphemeris(). Public for reproducible tests.
   * @param {Uint8Array|ArrayBuffer} bytes embedded .jplbin contents
   */
  constructor(bytes) {
    const view = bytes instanceof Uint8Array
      ? bytes
      : new Uint8Array(bytes);
    if (!(view instanceof Uint8Array) || view.byteLength < 12) {
      throw new Error('Invalid JPL ephemeris asset: truncated header');
    }
    this._bytes = view;
    this._view = new DataView(view.buffer, view.byteOffset, view.byteLength);
    const magic = textDecoder.decode(view.subarray(0, 8));
    if (magic !== MAGIC) throw new Error(`Invalid JPL ephemeris magic: ${JSON.stringify(magic)}`);
    const headerLength = this._view.getUint32(8, true);
    const payloadStart = 12 + headerLength;
    if (payloadStart > view.byteLength) throw new Error('Invalid JPL ephemeris asset: truncated metadata');
    const header = JSON.parse(textDecoder.decode(view.subarray(12, payloadStart)));
    if (header.format !== 'jpl-spk-type2-float64' || header.version !== 1) {
      throw new Error(`Unsupported JPL ephemeris format ${header.format} version ${header.version}`);
    }
    if (payloadStart + header.payloadBytes !== view.byteLength) {
      throw new Error('Invalid JPL ephemeris asset: payload size mismatch');
    }

    this.metadata = header;
    this.coverage = Object.freeze({
      timeScale: 'TDB',
      startJDTDB: header.startJDTDB,
      endJDTDB: header.endJDTDB,
      note: header.coverageNote,
      frame: header.outputFrame,
      positionUnit: 'AU',
      velocityUnit: 'AU/day',
    });
    this._payloadStart = payloadStart;
    this._groups = new Map();
    this._routeGroups = new Map();
    this._parent = new Map();
    this._paths = new Map([[0, [0]]]);
    this._aliases = new Map();
    this._scratch = new Float64Array(6);
    this._relativePlans = new Map();
    const epsilon = header.obliquityDegrees * Math.PI / 180;
    this._cosEcliptic = Math.cos(epsilon);
    this._sinEcliptic = Math.sin(epsilon);

    let maxCoefficients = 0;
    for (const segment of header.segments) {
      if (segment.dataType !== 2) throw new Error(`Unsupported SPK type ${segment.dataType}`);
      if (!Number.isInteger(segment.coefficientsPerComponent) || segment.coefficientsPerComponent < 2) {
        throw new Error(`Invalid coefficient count in segment ${segment.id}`);
      }
      if (segment.byteOffset < 0 || segment.byteOffset + segment.byteLength > header.payloadBytes || segment.byteOffset % 8) {
        throw new Error(`Invalid payload range/alignment in segment ${segment.id}`);
      }
      const expectedBytes = segment.coefficientCount * 8;
      if (segment.byteLength !== expectedBytes || segment.coefficientCount !== segment.recordCount * 3 * segment.coefficientsPerComponent) {
        throw new Error(`Coefficient layout mismatch in segment ${segment.id}`);
      }
      const prepared = {
        ...segment,
        absoluteByteOffset: payloadStart + segment.byteOffset,
        velocityFactor: 2 * SECONDS_PER_DAY / segment.recordLengthSeconds,
      };
      if (!this._groups.has(segment.target)) this._groups.set(segment.target, []);
      this._groups.get(segment.target).push(prepared);
      if (this._parent.has(segment.target) && this._parent.get(segment.target) !== segment.center) {
        throw new Error(`Conflicting centers for NAIF ${segment.target}`);
      }
      this._parent.set(segment.target, segment.center);
      maxCoefficients = Math.max(maxCoefficients, segment.coefficientsPerComponent);
    }
    for (const [target, group] of this._groups) {
      group.sort((a, b) => a.startSecondJ2000 - b.startSecondJ2000);
      const routes = new Map();
      for (const segment of group) {
        if (!routes.has(segment.kernel)) routes.set(segment.kernel, []);
        routes.get(segment.kernel).push(segment);
      }
      this._routeGroups.set(target, routes);
    }
    this._wlist = new Float64Array(Math.max(1, maxCoefficients - 1));

    for (const [id, naif] of Object.entries(EPHEMERIS_IDS)) this._aliases.set(id, naif);
    this._aliases.set('ssb', 0);
    this._aliases.set('solar-system-barycenter', 0);
    for (const [naif, name] of Object.entries(header.naifNames)) {
      this._aliases.set(name.toLowerCase().replace(/_/g, ' ').trim(), Number(naif));
      this._aliases.set(name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), Number(naif));
    }
  }

  _resolveNAIF(value) {
    if (typeof value === 'number' && Number.isInteger(value)) return value;
    if (typeof value === 'string') {
      const key = value.trim().toLowerCase();
      if (/^-?\d+$/.test(key)) return Number(key);
      const normalized = key.replace(/_/g, ' ');
      if (this._aliases.has(normalized)) return this._aliases.get(normalized);
      const dashed = key.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      if (this._aliases.has(dashed)) return this._aliases.get(dashed);
      if (this._aliases.has(key)) return this._aliases.get(key);
    }
    throw new RangeError(`Unknown NAIF target/center identifier: ${value}`);
  }

  _validateTime(jdTDB) {
    finiteJD(jdTDB);
    if (jdTDB < this.coverage.startJDTDB || jdTDB > this.coverage.endJDTDB) {
      throw new RangeError(
        `JD TDB ${jdTDB} is outside common JPL coverage ` +
        `[${this.coverage.startJDTDB}, ${this.coverage.endJDTDB}] ` +
        '(1800-01-02 through 2051-01-01 TDB; no extrapolation)'
      );
    }
  }

  _path(target) {
    if (this._paths.has(target)) return this._paths.get(target);
    const path = [target];
    let node = target;
    const seen = new Set(path);
    while (node !== 0) {
      if (!this._parent.has(node)) throw new RangeError(`NAIF ${target} has no exported chain to SSB (at ${node})`);
      node = this._parent.get(node);
      if (seen.has(node)) throw new Error(`Cycle in SPK center chain for NAIF ${target}`);
      path.push(node);
      seen.add(node);
    }
    this._paths.set(target, path);
    return path;
  }

  _segmentFor(target, seconds, preferredKernel = null) {
    const group = this._groups.get(target);
    if (!group) throw new RangeError(`No exported SPK segment for NAIF ${target}`);
    const routes = this._routeGroups.get(target);
    const defaultKernel = this.metadata.defaultKernelByTarget[target] || group[0].kernel;
    const selectedKernel = preferredKernel && routes.has(preferredKernel)
      ? preferredKernel
      : defaultKernel;
    const candidates = routes.get(selectedKernel);
    for (const segment of candidates) {
      if (seconds <= segment.endSecondJ2000) {
        if (seconds < segment.startSecondJ2000) {
          throw new RangeError(
            `JD TDB ${J2000 + seconds / SECONDS_PER_DAY} precedes coverage for ` +
            `${segment.center}->${target} (starts ${segment.startJDTDB})`
          );
        }
        return segment;
      }
    }
    const last = candidates[candidates.length - 1];
    throw new RangeError(
      `JD TDB ${J2000 + seconds / SECONDS_PER_DAY} exceeds coverage for ` +
      `${last.center}->${target} (ends ${last.endJDTDB})`
    );
  }

  /** Evaluate one original type-2 segment and add it to a relative state. */
  _addSegment(segment, seconds, output, sign) {
    const interval = segment.recordLengthSeconds;
    const offset = seconds - segment.initialEpochSecondsJ2000;
    let record = Math.floor(offset / interval);
    const count = segment.recordCount;
    if (record === count) {
      // jplephem's documented endpoint behavior: final record at x=+1.
      record -= 1;
    } else if (record < 0 || record >= count) {
      throw new RangeError(`No Chebyshev record for segment ${segment.id} at JD TDB ${J2000 + seconds / SECONDS_PER_DAY}`);
    }
    const x = 2 * (offset - record * interval) / interval - 1;
    const x2 = 2 * x;
    const n = segment.coefficientsPerComponent;
    const recordStride = 3 * n;
    const wlist = this._wlist;

    for (let component = 0; component < 3; component++) {
      const first = segment.absoluteByteOffset + (record * recordStride + component * n) * 8;
      let w0 = 0, w1 = 0;
      // Binary coefficients are c0,c1,...; Clenshaw consumes cn,...,c1.
      for (let k = n - 1, j = 0; k >= 1; k--, j++) {
        const w2 = w1;
        w1 = w0;
        w0 = this._view.getFloat64(first + k * 8, true) + x2 * w1 - w2;
        wlist[j] = w1;
      }
      const positionKM = this._view.getFloat64(first, true) + x * w0 - w1;
      let dw0 = 0, dw1 = 0;
      for (let k = 0; k < n - 1; k++) {
        const dw2 = dw1;
        dw1 = dw0;
        dw0 = 2 * wlist[k] + dw1 * x2 - dw2;
      }
      const derivative = w0 + x * dw0 - dw1;
      // This is exactly jplephem's type-2 differentiation: km/day, then AU/day.
      const velocityAUDay = derivative * segment.velocityFactor / AU_KM;
      output[component] += sign * positionKM / AU_KM;
      output[component + 3] += sign * velocityAUDay;
    }
  }

  _addChain(target, ancestor, seconds, output, sign, preferredKernel) {
    let node = target;
    while (node !== ancestor) {
      const segment = this._segmentFor(node, seconds, preferredKernel);
      this._addSegment(segment, seconds, output, sign);
      node = segment.center;
    }
  }

  _relativeEquatorial(target, center, jdTDB, output) {
    const planKey = `${target}:${center}`;
    let plan = this._relativePlans.get(planKey);
    if (!plan) {
      const pathTarget = this._path(target);
      const pathCenter = this._path(center);
      const centerNodes = new Set(pathCenter);
      const ancestor = pathTarget.find(node => centerNodes.has(node));
      if (ancestor === undefined) throw new Error(`No common SPK center for ${target} and ${center}`);
      // DE442 system kernels include their own Sun segment. Use it for both
      // sides of a heliocentric difference, avoiding mixed dynamical references.
      const preferredKernel = this.metadata.kernelPreferences[target] ||
        this.metadata.kernelPreferences[center] || null;
      plan = { ancestor, preferredKernel };
      this._relativePlans.set(planKey, plan);
    }
    output.fill(0);
    const seconds = (jdTDB - J2000) * SECONDS_PER_DAY;
    this._addChain(target, plan.ancestor, seconds, output, 1, plan.preferredKernel);
    this._addChain(center, plan.ancestor, seconds, output, -1, plan.preferredKernel);
  }

  /**
   * Geometric state target-center, in ECLIPJ2000 AU and AU/day.
   * targetNAIF/centerNAIF can be integer NAIF IDs, scene IDs, or official names.
   * jdTDB is Julian Date in Barycentric Dynamical Time, NOT UTC.
   */
  stateRelative(targetNAIF, centerNAIF, jdTDB) {
    this._validateTime(jdTDB);
    const target = this._resolveNAIF(targetNAIF);
    const center = this._resolveNAIF(centerNAIF);
    const relative = this._scratch;
    this._relativeEquatorial(target, center, jdTDB, relative);
    const c = this._cosEcliptic, s = this._sinEcliptic;
    const position = new Array(3), velocity = new Array(3);
    position[0] = relative[0];
    position[1] = c * relative[1] + s * relative[2];
    position[2] = -s * relative[1] + c * relative[2];
    velocity[0] = relative[3];
    velocity[1] = c * relative[4] + s * relative[5];
    velocity[2] = -s * relative[4] + c * relative[5];
    if (![...position, ...velocity].every(Number.isFinite)) {
      throw new Error(`Non-finite JPL state for ${target}-${center} at JD TDB ${jdTDB}`);
    }
    return { position, velocity };
  }

  /** Heliocentric physical planet/dwarf-planet center; the Sun is exactly zero. */
  planetState(id, jdTDB) {
    this._validateTime(jdTDB);
    if (id === 'sun') return { position: [0, 0, 0], velocity: [0, 0, 0] };
    if (!Object.hasOwn(this.metadata.planets, id)) throw new RangeError(`Unknown planet scene ID: ${id}`);
    return this.stateRelative(this.metadata.planets[id], 10, jdTDB);
  }

  /** State relative to the physical center of the scene's parent planet. */
  moonState(id, jdTDB) {
    this._validateTime(jdTDB);
    if (!Object.hasOwn(this.metadata.moons, id)) throw new RangeError(`Unknown moon scene ID: ${id}`);
    const { target, center } = this.metadata.moons[id];
    return this.stateRelative(target, center, jdTDB);
  }

  /** Serializable diagnostics without returning the large coefficient payload. */
  diagnostics() {
    return {
      format: this.metadata.format,
      version: this.metadata.version,
      sourceFrame: this.metadata.sourceFrame,
      outputFrame: this.metadata.outputFrame,
      timeScale: this.metadata.timeScale,
      coverage: this.coverage,
      segmentCount: this.metadata.segments.length,
      pairCount: new Set(this.metadata.coverage.map(route => `${route.center}:${route.target}`)).size,
      routeCount: this.metadata.coverage.length,
      spkTypes: [...new Set(this.metadata.segments.map(segment => segment.dataType))],
      kernels: [...new Set(this.metadata.segments.map(segment => segment.kernel))],
      payloadBytes: this.metadata.payloadBytes,
      planets: Object.keys(this.metadata.planets),
      moons: Object.keys(this.metadata.moons),
      runtimeNetworkRequests: 0,
    };
  }

  /** Metadata for one target's original (possibly split) SPK segments. */
  segmentInfo(targetNAIF) {
    const target = this._resolveNAIF(targetNAIF);
    return (this._groups.get(target) || []).map(segment => {
      const { absoluteByteOffset, velocityFactor, ...publicMetadata } = segment;
      return { ...publicMetadata };
    });
  }
}

/**
 * Decode the embedded asset once. All state methods are synchronous after this
 * promise resolves. jdTDB arguments must already be TDB, never UTC-as-TDB.
 */
export async function loadEphemeris(progress) {
  if (!singletonPromise) {
    singletonPromise = (async () => {
      const notify = (fraction, text) => {
        if (typeof progress === 'function') progress(fraction, text);
      };
      notify(0, 'Reading embedded JPL SPK asset');
      const bytes = await embeddedBytes();
      notify(0.25, `Decoding original SPK metadata · ${(bytes.byteLength / 2 ** 20).toFixed(1)} MiB`);
      const ephemeris = new JPLEphemeris(bytes);
      await Promise.resolve();
      notify(0.8, `Indexing ${ephemeris.metadata.segments.length} Chebyshev segments`);
      notify(1, `JPL ready: JD TDB ${ephemeris.coverage.startJDTDB}–${ephemeris.coverage.endJDTDB}`);
      return ephemeris;
    })();
    singletonPromise.catch(() => { singletonPromise = null; });
  }
  return singletonPromise;
}

import { DEG, GM_SUN_AU, mod } from './astro.js';

const TAU = Math.PI * 2;
const present = value => value !== null && value !== undefined && !(typeof value === 'string' && value.trim() === '');
const finite = value => present(value) && Number.isFinite(Number(value));
const number = value => Number(value);
const SBDB_NUMERIC_FIELDS = Object.freeze(['epoch', 'e', 'a', 'q', 'i', 'om', 'w', 'ma', 'tp', 'n']);

function normalizedSBDBNumber(value, field) {
  if (!present(value)) return null;
  const normalized = Number(value);
  if (!Number.isFinite(normalized)) throw new TypeError(`Campo SBDB ${field} presente pero no finito`);
  return normalized;
}

function required(value, name) {
  if (!finite(value)) throw new TypeError(`Elemento orbital ${name} ausente o no finito`);
  return number(value);
}

export function solveElliptic(M, e) {
  if (!(e >= 0 && e < 1)) throw new RangeError('La solución elíptica exige 0 ≤ e < 1');
  const m = mod(M + Math.PI, TAU) - Math.PI;
  if (m === 0) return 0;
  const sign = Math.sign(m), target = Math.abs(m);
  let low = 0, high = Math.PI;
  let E = e < 0.8 ? target : Math.PI;
  for (let iteration = 0; iteration < 80; iteration++) {
    const f = E - e * Math.sin(E) - target;
    if (f > 0) high = E; else low = E;
    if (Math.abs(f) <= 2e-14) return sign * E;
    const derivative = 1 - e * Math.cos(E);
    const candidate = E - f / derivative;
    const next = candidate > low && candidate < high ? candidate : (low + high) / 2;
    if (next === E) break;
    E = next;
  }
  const residual = E - e * Math.sin(E) - target;
  if (Math.abs(residual) > 1e-12) throw new Error(`Kepler elíptico no convergió: residual ${residual}`);
  return sign * E;
}

function solveHyperbolicNearUnity(M, e) {
  const sign = Math.sign(M), target = Math.abs(M);
  let H = Math.cbrt(6 * target);
  let low = 0, high = Math.max(1, H * 2);
  let converged = false;
  const delta = e - 1;
  const f = value => {
    let term = value ** 3 / 6;
    let sum = term;
    for (let order = 1; order <= 8; order++) {
      term *= value * value / ((2 * order + 2) * (2 * order + 3));
      sum += term;
    }
    return delta * value + (1 + delta) * sum - target;
  };
  for (let iteration = 0; iteration < 200; iteration++) {
    const residual = f(H);
    if (residual > 0) high = H; else low = H;
    let derivativeTerm = H * H / 2;
    let derivativeSum = derivativeTerm;
    for (let order = 1; order <= 8; order++) {
      derivativeTerm *= H * H / ((2 * order + 1) * (2 * order + 2));
      derivativeSum += derivativeTerm;
    }
    const derivative = delta + (1 + delta) * derivativeSum;
    const candidate = H - residual / derivative;
    const previous = H;
    const next = Number.isFinite(candidate) && candidate > low && candidate < high ? candidate : (low + high) / 2;
    const step = Math.abs(next - previous);
    H = next;
    if (next === previous || step <= Number.EPSILON * Math.max(Math.abs(next), 1e-300)) { converged = true; break; }
  }
  if (!converged) throw new Error('Kepler casi parabólico no estabilizó la anomalía a precisión de máquina');
  const residual = f(H);
  const scale = Math.abs(e * Math.sinh(H)) + Math.abs(H) + target;
  if (Math.abs(residual) > 2e-14 * Math.max(scale, Number.MIN_VALUE)) throw new Error(`Kepler casi parabólico no convergió: residual ${residual}`);
  return sign * H;
}

export function solveHyperbolic(M, e) {
  if (!(e > 1)) throw new RangeError('La solución hiperbólica exige e > 1');
  if (M === 0) return 0;
  if (Math.abs(M) < 1e-6 && Math.abs(e - 1) < 1e-4) return solveHyperbolicNearUnity(M, e);
  const sign = Math.sign(M), target = Math.abs(M);
  let low = 0;
  let high = Math.max(1, Math.asinh(target / e) + 1);
  const f = H => e * Math.sinh(H) - H - target;
  let upper = f(high);
  for (let iteration = 0; upper < 0 && iteration < 32; iteration++) {
    low = high;
    high *= 2;
    upper = f(high);
  }
  if (!Number.isFinite(upper) || upper < 0) throw new RangeError('No se pudo acotar la anomalía hiperbólica');
  let H = (low + high) / 2;
  for (let iteration = 0; iteration < 100; iteration++) {
    const residual = f(H);
    if (residual > 0) high = H; else low = H;
    if (Math.abs(residual) <= 2e-14 * Math.max(1, target)) return sign * H;
    const derivative = e * Math.cosh(H) - 1;
    const candidate = H - residual / derivative;
    const next = Number.isFinite(candidate) && candidate > low && candidate < high ? candidate : (low + high) / 2;
    if (next === H) break;
    H = next;
  }
  const residual = f(H);
  if (Math.abs(residual) > 1e-11 * Math.max(1, target)) throw new Error(`Kepler hiperbólico no convergió: residual ${residual}`);
  return sign * H;
}

export function solveParabolic(B) {
  if (!Number.isFinite(B)) throw new TypeError('La ecuación de Barker exige un argumento finito');
  // D = tan(nu/2); B = D + D³/3. La forma hiperbólica evita restar raíces cúbicas.
  let D = 2 * Math.sinh(Math.asinh(1.5 * B) / 3);
  // Refinamiento de Newton en doble precisión reduce el redondeo para |B| grande.
  for (let iteration = 0; iteration < 2; iteration++) D -= (D + D ** 3 / 3 - B) / (1 + D * D);
  return D;
}

function hyperbolicCoshMinusOne(H) {
  if (Math.abs(H) > 1e-3) return Math.cosh(H) - 1;
  let term = H * H / 2;
  let sum = term;
  for (let order = 1; order <= 8; order++) {
    term *= H * H / ((2 * order + 1) * (2 * order + 2));
    sum += term;
  }
  return sum;
}

function rotatePerifocal(x, y, vx, vy, I, node, omega) {
  const cw = Math.cos(omega), sw = Math.sin(omega);
  const co = Math.cos(node), so = Math.sin(node);
  const ci = Math.cos(I), si = Math.sin(I);
  const rotate = (u, v) => {
    const x1 = cw * u - sw * v, y1 = sw * u + cw * v;
    const y2 = ci * y1, z2 = si * y1;
    return [co * x1 - so * y2, so * x1 + co * y2, z2];
  };
  return { position: rotate(x, y), velocity: rotate(vx, vy) };
}

function normalizedElements(record) {
  if (record.equinox != null && String(record.equinox).toUpperCase() !== 'J2000') throw new RangeError(`Equinoccio no soportado: ${record.equinox}; se exige J2000`);
  const e = required(record.e, 'e');
  if (e < 0) throw new RangeError('La excentricidad no puede ser negativa');
  const epoch = required(record.epoch, 'epoch');
  const I = required(record.i, 'i') * DEG;
  const node = required(record.om, 'om') * DEG;
  const omega = required(record.w, 'w') * DEG;
  let a = finite(record.a) ? number(record.a) : null;
  let q = finite(record.q) ? number(record.q) : null;
  if (q === null && a !== null) q = a * (1 - e);
  if (!(q > 0)) throw new RangeError('Se requiere q > 0 o elementos que lo determinen');
  const tp = finite(record.tp) ? number(record.tp) : null;
  if (tp !== null) {
    // Horizons usa internamente EC/QR/TP. Derivar a y n evita mezclar los redondeos
    // independientes de a/ma/n publicados por MPC en soluciones de baja precisión.
    a = e === 1 ? null : q / (1 - e);
  } else if (a === null && e !== 1) a = q / (1 - e);
  if (e < 1 && !(a > 0)) throw new RangeError('Una órbita elíptica exige a > 0');
  if (e > 1 && !(a < 0)) a = q / (1 - e);
  if (e === 1) a = null;
  return { e, epoch, I, node, omega, a, q, ma: tp === null && finite(record.ma) ? number(record.ma) * DEG : null,
    n: tp === null && finite(record.n) && number(record.n) !== 0 ? number(record.n) * DEG : null,
    tp };
}

export function smallBodyState(record, jd, mu = GM_SUN_AU) {
  if (!Number.isFinite(jd) || !(mu > 0)) throw new TypeError('Fecha o parámetro gravitatorio inválido');
  const el = normalizedElements(record);
  let position, velocity, anomaly, r, branch;
  if (el.e < 1) {
    branch = 'elliptic';
    const n = el.n ?? Math.sqrt(mu / el.a ** 3);
    const M0 = el.ma ?? (el.tp !== null ? n * (el.epoch - el.tp) : null);
    if (M0 === null) throw new TypeError('Órbita elíptica sin ma ni tp');
    const M = M0 + n * (jd - el.epoch);
    const E = solveElliptic(M, el.e);
    const root = Math.sqrt(1 - el.e * el.e);
    const x = el.a * (Math.cos(E) - el.e);
    const y = el.a * root * Math.sin(E);
    r = el.a * (1 - el.e * Math.cos(E));
    const factor = n * el.a * el.a / r;
    ({ position, velocity } = rotatePerifocal(x, y, -factor * Math.sin(E), factor * root * Math.cos(E), el.I, el.node, el.omega));
    anomaly = E;
  } else if (el.e > 1) {
    branch = 'hyperbolic';
    const n = el.n ?? Math.sqrt(mu / (-el.a) ** 3);
    const M0 = el.ma ?? (el.tp !== null ? n * (el.epoch - el.tp) : null);
    if (M0 === null) throw new TypeError('Órbita hiperbólica sin ma ni tp');
    const M = M0 + n * (jd - el.epoch);
    const H = solveHyperbolic(M, el.e);
    const root = Math.sqrt(el.e * el.e - 1);
    const delta = el.e - 1;
    const coshMinusOne = hyperbolicCoshMinusOne(H);
    const x = el.a * (coshMinusOne - delta);
    const y = -el.a * root * Math.sinh(H);
    r = -el.a * (delta + el.e * coshMinusOne);
    const factor = n * el.a * el.a / r;
    ({ position, velocity } = rotatePerifocal(x, y, -factor * Math.sinh(H), factor * root * Math.cosh(H), el.I, el.node, el.omega));
    anomaly = H;
  } else {
    branch = 'parabolic';
    if (el.tp === null) throw new TypeError('Una parábola exige tp; ma no es una anomalía media parabólica de SBDB');
    const scale = Math.sqrt(2 * el.q ** 3 / mu);
    const D = solveParabolic((jd - el.tp) / scale);
    const dDot = 1 / (scale * (1 + D * D));
    const x = el.q * (1 - D * D), y = 2 * el.q * D;
    r = el.q * (1 + D * D);
    ({ position, velocity } = rotatePerifocal(x, y, -2 * el.q * D * dDot, 2 * el.q * dDot, el.I, el.node, el.omega));
    anomaly = D;
  }
  if (![...position, ...velocity, r, anomaly].every(Number.isFinite)) throw new Error(`Estado ${branch} no finito`);
  return { position, velocity, r, anomaly, branch };
}

export function smallBodyElementsFromSBDB(fields, row) {
  if (!Array.isArray(fields) || !Array.isArray(row) || fields.length !== row.length) throw new TypeError('Fila SBDB incompatible');
  const object = Object.fromEntries(fields.map((field, index) => [field, row[index]]));
  const numeric = {};
  const presence = {};
  for (const field of SBDB_NUMERIC_FIELDS) {
    presence[field] = present(object[field]);
    numeric[field] = normalizedSBDBNumber(object[field], field);
  }
  return { ...object, ...numeric, presence };
}

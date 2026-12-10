export const J2000 = 2451545.0;
export const DAY_MS = 86400000;
export const AU_KM = 149597870.7;
export const MIN_JD = Date.UTC(1800, 0, 2) / DAY_MS + 2440587.5;
export const MAX_JD = Date.UTC(2050, 11, 31, 23, 59) / DAY_MS + 2440587.5;
export const DEG = Math.PI / 180;
export const GM_SUN_AU = 0.0002959122082855911;

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const mod = (x, m) => ((x % m) + m) % m;
export const jdFromDate = date => date.getTime() / DAY_MS + 2440587.5;
export const dateFromJD = jd => new Date((jd - 2440587.5) * DAY_MS);
export const daysToCenturies = days => days / 36525;

export function solveKepler(M, e) {
  const m = mod(M + Math.PI, Math.PI * 2) - Math.PI;
  let E = e < 0.8 ? m : Math.PI * Math.sign(m || 1);
  for (let i = 0; i < 12; i++) {
    const f = E - e * Math.sin(E) - m;
    const d = 1 - e * Math.cos(E);
    const delta = f / d;
    E -= delta;
    if (Math.abs(delta) < 1e-12) break;
  }
  return E;
}

export function elementsAt(body, jd) {
  const T = (jd - J2000) / 36525;
  const e0 = body.elements;
  const [a, e, I, L, peri, node] = e0.map((v, i) => v + body.rates[i] * T);
  return { a, e, I: I * DEG, L: L * DEG, peri: peri * DEG, node: node * DEG, omega: (peri - node) * DEG, M: (L - peri) * DEG };
}

export function stateFromElements(el, mu = GM_SUN_AU, basis = null) {
  const E = solveKepler(el.M, el.e);
  const cosE = Math.cos(E), sinE = Math.sin(E);
  const root = Math.sqrt(1 - el.e * el.e);
  const x = el.a * (cosE - el.e);
  const y = el.a * root * sinE;
  const r = Math.hypot(x, y);
  const n = Math.sqrt(mu / (el.a * el.a * el.a));
  const factor = n * el.a * el.a / r;
  const vx = -factor * sinE;
  const vy = factor * root * cosE;
  const cw = Math.cos(el.omega), sw = Math.sin(el.omega);
  const co = Math.cos(el.node), so = Math.sin(el.node);
  const ci = Math.cos(el.I), si = Math.sin(el.I);
  const rotate = (u, v) => {
    const x1 = cw * u - sw * v, y1 = sw * u + cw * v;
    const x2 = x1, y2 = ci * y1, z2 = si * y1;
    const q = [co * x2 - so * y2, so * x2 + co * y2, z2];
    if (!basis) return q;
    return [0, 1, 2].map(k => basis.u[k] * q[0] + basis.v[k] * q[1] + basis.n[k] * q[2]);
  };
  const position = rotate(x, y);
  const velocity = rotate(vx, vy);
  return { position, velocity, E, r };
}

export function planetState(body, jd, withVelocity = false) {
  if (body.id === 'pluto') {
    const el = { ...body.plutoElements };
    el.M = (el.M0 + el.n * (jd - el.epoch)) * DEG;
    el.I *= DEG; el.node *= DEG; el.omega *= DEG;
    return stateFromElements(el, GM_SUN_AU);
  }
  const el = elementsAt(body, jd);
  return stateFromElements(el, GM_SUN_AU + (withVelocity ? body.gmAU || 0 : 0));
}

function equatorialToEcliptic(v) {
  const eps = 23.439291111 * DEG;
  return [v[0], Math.cos(eps) * v[1] + Math.sin(eps) * v[2], -Math.sin(eps) * v[1] + Math.cos(eps) * v[2]];
}

export function referenceBasis(orbit) {
  if (orbit.frame === 'ecliptic') return null;
  const ra = orbit.poleRA * DEG, dec = orbit.poleDec * DEG;
  const nEq = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
  const len = Math.hypot(nEq[0], nEq[1]);
  const uEq = [-nEq[1] / len, nEq[0] / len, 0];
  const vEq = [
    nEq[1] * uEq[2] - nEq[2] * uEq[1],
    nEq[2] * uEq[0] - nEq[0] * uEq[2],
    nEq[0] * uEq[1] - nEq[1] * uEq[0]
  ];
  return { n: equatorialToEcliptic(nEq), u: equatorialToEcliptic(uEq), v: equatorialToEcliptic(vEq) };
}

export function moonState(body, jd, mu = GM_SUN_AU) {
  const o = body.orbit;
  const el = {
    a: o.aKm / AU_KM,
    e: o.e,
    I: o.i * DEG,
    node: o.node * DEG,
    omega: o.omega * DEG,
    M: (o.M + 360 * (jd - J2000) / o.period) * DEG
  };
  return stateFromElements(el, mu, referenceBasis(o));
}

export function sampleOrbit(body, jd, segments = 320) {
  const points = [];
  if (body.parent) {
    const base = body.orbit;
    for (let k = 0; k <= segments; k++) {
      const pseudo = J2000 + (k / segments) * base.period;
      points.push(moonState(body, pseudo).position);
    }
    return points;
  }
  if (body.id === 'pluto') {
    const period = body.plutoElements.period;
    for (let k = 0; k <= segments; k++) points.push(planetState(body, jd + (k / segments) * period).position);
    return points;
  }
  const el = elementsAt(body, jd);
  const period = 365.25 / Math.abs(body.rates[3]) * 360;
  for (let k = 0; k <= segments; k++) points.push(planetState(body, jd + (k / segments) * period).position);
  return points;
}

export function makeNbodyState(bodies, jd, stateProvider = null) {
  const dynamic = bodies.filter(b => b.nbody);
  const states = new Map();
  for (const body of dynamic) {
    if (body.id === 'sun') continue;
    const s = stateProvider ? stateProvider(body, jd) : planetState(body, jd, true);
    states.set(body.id, { r: [...s.position], v: [...s.velocity] });
  }
  let total = GM_SUN_AU;
  for (const body of dynamic) if (body.id !== 'sun') total += body.gmAU;
  const sunR = [0, 0, 0], sunV = [0, 0, 0];
  for (const body of dynamic) {
    if (body.id === 'sun') continue;
    const s = states.get(body.id);
    for (let k = 0; k < 3; k++) {
      sunR[k] -= body.gmAU * s.r[k] / total;
      sunV[k] -= body.gmAU * s.v[k] / total;
    }
  }
  states.set('sun', { r: sunR, v: sunV });
  for (const body of dynamic) {
    if (body.id === 'sun') continue;
    const s = states.get(body.id);
    for (let k = 0; k < 3; k++) { s.r[k] += sunR[k]; s.v[k] += sunV[k]; }
  }
  return states;
}

export function accelerations(dynamic, states) {
  const acc = new Map(dynamic.map(b => [b.id, [0, 0, 0]]));
  for (let i = 0; i < dynamic.length; i++) {
    for (let j = i + 1; j < dynamic.length; j++) {
      const a = dynamic[i], b = dynamic[j];
      const ra = states.get(a.id).r, rb = states.get(b.id).r;
      const dx = rb[0] - ra[0], dy = rb[1] - ra[1], dz = rb[2] - ra[2];
      const r2 = dx * dx + dy * dy + dz * dz + 1e-20;
      const invR3 = 1 / (r2 * Math.sqrt(r2));
      const aa = states.get(a.id).r ? acc.get(a.id) : null;
      const ab = acc.get(b.id);
      const fa = b.gmAU * invR3, fb = a.gmAU * invR3;
      aa[0] += dx * fa; aa[1] += dy * fa; aa[2] += dz * fa;
      ab[0] -= dx * fb; ab[1] -= dy * fb; ab[2] -= dz * fb;
    }
  }
  return acc;
}

export function verletStep(dynamic, states, dt) {
  const a0 = accelerations(dynamic, states);
  for (const body of dynamic) {
    const s = states.get(body.id), a = a0.get(body.id);
    for (let k = 0; k < 3; k++) {
      s.r[k] += s.v[k] * dt + 0.5 * a[k] * dt * dt;
      s.v[k] += 0.5 * a[k] * dt;
    }
  }
  const a1 = accelerations(dynamic, states);
  for (const body of dynamic) {
    const s = states.get(body.id), a = a1.get(body.id);
    for (let k = 0; k < 3; k++) s.v[k] += 0.5 * a[k] * dt;
  }
}

export function elementsFromState(position, velocity, mu = GM_SUN_AU) {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => Math.hypot(...a);
  const scale = (a, value) => a.map(x => x * value);
  const r = norm(position), v2 = dot(velocity, velocity);
  const h = cross(position, velocity), hNorm = norm(h);
  let node = cross([0, 0, 1], h), nodeNorm = norm(node);
  if (nodeNorm < 1e-14) { node = [1, 0, 0]; nodeNorm = 1; }
  const eccentricityVector = cross(velocity, h).map((value, k) => value / mu - position[k] / r);
  const e = norm(eccentricityVector);
  const energy = v2 / 2 - mu / r;
  const a = -mu / (2 * energy);
  const inclination = Math.acos(clamp(h[2] / hNorm, -1, 1));
  const nodeAngle = Math.atan2(node[1], node[0]);
  const angle = (from, to) => Math.atan2(dot(scale(cross(from, to), 1 / (norm(from) * norm(to))), h) / hNorm, dot(from, to) / (norm(from) * norm(to)));
  const omega = e < 1e-12 ? 0 : angle(node, eccentricityVector);
  const anomaly = angle(e < 1e-12 ? node : eccentricityVector, position);
  const E = 2 * Math.atan2(Math.sqrt(Math.max(0, 1 - e)) * Math.sin(anomaly / 2), Math.sqrt(1 + e) * Math.cos(anomaly / 2));
  const M = E - e * Math.sin(E);
  const period = energy < 0 ? 2 * Math.PI * Math.sqrt(a ** 3 / mu) : Infinity;
  return {
    a, e, I: inclination * 180 / Math.PI, node: mod(nodeAngle * 180 / Math.PI, 360),
    omega: mod(omega * 180 / Math.PI, 360), M: mod(M * 180 / Math.PI, 360), period,
    peri: a * (1 - e), ap: a * (1 + e)
  };
}

export function formatDate(jd, withTime = true) {
  const d = dateFromJD(jd);
  const date = new Intl.DateTimeFormat('es-ES', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
  if (!withTime) return date;
  return `${date} · ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} TDB`;
}

export function toDateInput(jd) {
  return dateFromJD(jd).toISOString().slice(0, 10);
}

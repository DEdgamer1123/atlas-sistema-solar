import { ATLAS_BODIES as BODIES, ATLAS_BODY_BY_ID as BODY_BY_ID, CATALOG_CANONICAL_TO_BODY_ID, DYNAMIC_BODIES } from './data.js';
import { SOURCES, FACTS } from './sources.js';
import { SolarScene } from './scene.js';
import {
  AU_KM, J2000, MIN_JD, MAX_JD, GM_SUN_AU, clamp, mod, jdFromDate, formatDate, toDateInput,
  planetState, moonState, elementsAt, elementsFromState, makeNbodyState, verletStep
} from './astro.js';
import { jdTDBFromDate } from './time.js';
import { loadEphemeris } from './ephemeris.js';
import HORIZONS_VALIDATION from '../ephemeris/horizons-validation.json';
import TEXTURE_MANIFEST from '../assets/manifest/textures-v3.json' with { type: 'json' };
import ATMOSPHERE from './atmosphere-data.json' with { type: 'json' };
import { TEXTURE_URLS, BODY_TEXTURES } from './textures.js';
import { rotationElements, threeFromBodyMatrix } from './rotation.js';
import { CatalogLayer } from './catalog-layer.js';
import { CatalogUI } from './catalog-ui.js';
import PUBLISHED_MASSES from './gravity-masses.json' with { type: 'json' };
import { interiorModel, interiorLayers, INTERIOR_PALETTE } from './interior-layer.js';
import { interiorCoverageFor, interiorSourcesFor, noInteriorTextFor } from './interior-coverage.js';
import { smallBodyState } from './small-body.js';

const $ = id => document.getElementById(id);
const ALL_SOURCES = { ...SOURCES, ...FACTS };
const SPEEDS = [1 / 86400, 60 / 86400, 3600 / 86400, 1, 7, 30, 365.25, 3652.5];
const SPEED_LABELS = ['1 segundo / s', '1 minuto / s', '1 hora / s', '1 día / s', '7 días / s', '1 mes / s', '1 año / s', '10 años / s'];
const state = {
  jd: J2000, running: !window.matchMedia('(prefers-reduced-motion: reduce)').matches, direction: 1, speedIndex: 5, selectedId: 'earth', tab: 'overview', model: 'ephemeris', states: null,
  selectedCanonicalId: 'atlas:earth', selectedEntity: null, catalogPosition: null, selectionVersion: 0,
  selectedSolutionByEntity: Object.create(null),
};
let scene, ephemeris, catalogLayer, catalogUI, lastFrame = 0, lastUI = 0, toastTimer, lastCameraSafetyId = null;
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (value, digits = 2) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value);
const compact = value => new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3, notation: 'compact' }).format(value);
const norm = v => Math.hypot(...v);
const mathBlock = body => `<math display="block" class="formula-math" xmlns="http://www.w3.org/1998/Math/MathML">${body}</math>`;
const vector = symbol => `<mover accent="true"><mi>${symbol}</mi><mo>→</mo></mover>`;
function formulaFor(body, model) {
  if (body.catalogCanonicalId) return mathBlock(`<mrow>${vector('r')}<mo>,</mo><mspace width="0.3em"/>${vector('v')}<mo>→</mo><mtext>elementos osculadores</mtext></mrow>`);
  if (model === 'ephemeris') return mathBlock(`<mrow><mi>v</mi><mo>=</mo><mfrac><mrow><mi>d</mi><mo stretchy="false">(</mo><mtext>Chebyshev</mtext><mo stretchy="false">)</mo></mrow><mrow><mi>d</mi><mi>t</mi></mrow></mfrac><mo>,</mo><mspace width="0.3em"/>${vector('r')}<mo>,</mo>${vector('v')}<mo>→</mo><mtext>elementos osculadores</mtext></mrow>`);
  if (model === 'nbody') return mathBlock(`<mrow><mi>Δ</mi><mi>t</mi><mo>≤</mo><mn>0,25</mn><mtext> días</mtext><mo>,</mo><mspace width="0.3em"/>${vector('r')}<mo>,</mo>${vector('v')}<mo>→</mo><mtext>elementos osculadores</mtext></mrow>`);
  if (body.kind === 'moon') return mathBlock(`<mrow><mi>M</mi><mo stretchy="false">(</mo><mi>t</mi><mo stretchy="false">)</mo><mo>=</mo><msub><mi>M</mi><mn>0</mn></msub><mo>+</mo><mfrac><mrow><mn>360</mn><mo>°</mo><mo stretchy="false">(</mo><mi>J</mi><mi>D</mi><mo>−</mo><mi>J</mi><mn>2000</mn><mo stretchy="false">)</mo></mrow><mi>P</mi></mfrac><mo>,</mo><mspace width="0.35em"/><mi>r</mi><mo>=</mo><mi>a</mi><mo stretchy="false">(</mo><mn>1</mn><mo>−</mo><mi>e</mi><mi>cos</mi><mi>E</mi><mo stretchy="false">)</mo></mrow>`);
  if (body.id === 'pluto') return mathBlock(`<mrow><mi>M</mi><mo stretchy="false">(</mo><mi>t</mi><mo stretchy="false">)</mo><mo>=</mo><msub><mi>M</mi><mn>0</mn></msub><mo>+</mo><mi>n</mi><mo stretchy="false">(</mo><mi>J</mi><mi>D</mi><mo>−</mo><mtext>época</mtext><mo stretchy="false">)</mo><mo>,</mo><mspace width="0.35em"/><mi>E</mi><mo>−</mo><mi>e</mi><mi>sin</mi><mi>E</mi><mo>=</mo><mi>M</mi></mrow>`);
  return mathBlock(`<mrow><mi>X</mi><mo stretchy="false">(</mo><mi>T</mi><mo stretchy="false">)</mo><mo>=</mo><msub><mi>X</mi><mn>0</mn></msub><mo>+</mo><mover accent="true"><mi>X</mi><mo>˙</mo></mover><mi>T</mi><mo>,</mo><mspace width="0.35em"/><mi>T</mi><mo>=</mo><mfrac><mrow><mi>J</mi><mi>D</mi><mo>−</mo><mn>2451545,0</mn></mrow><mn>36525</mn></mfrac><mo>,</mo><mspace width="0.35em"/><mi>E</mi><mo>−</mo><mi>e</mi><mi>sin</mi><mi>E</mi><mo>=</mo><mi>M</mi></mrow>`);
}

function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').classList.add('show');
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3400);
}

function syncResponsivePanels() {
  const mobile = window.innerWidth <= 850;
  for (const [panelId, toggleId, label] of [['catalog', 'catalogToggle', 'catálogo'], ['inspector', 'inspectorToggle', 'ficha']]) {
    const panel = $(panelId), toggle = $(toggleId);
    if (!mobile) panel.classList.remove('open');
    const open = !mobile || panel.classList.contains('open');
    if (!open && panel.contains(document.activeElement)) toggle.focus({ preventScroll: true });
    panel.inert = !open;
    panel.setAttribute('aria-hidden', String(!open));
    toggle.setAttribute('aria-expanded', String(mobile && open));
    toggle.setAttribute('aria-label', `${mobile && open ? 'Cerrar' : 'Abrir'} ${label}`);
  }
}

function precisionSourceKeys(body) {
  if (body.id === 'mars') return ['de440Spk', 'mar099Spk'];
  if (body.id === 'jupiter' || ['io', 'europa', 'ganymede', 'callisto'].includes(body.id)) return ['de440Spk', 'jup365Spk'];
  if (body.id === 'saturn' || body.id === 'titan') return ['de440Spk', 'sat441Spk'];
  if (body.id === 'uranus') return ['ura184Spk'];
  if (body.id === 'neptune' || body.id === 'triton') return ['nep098Spk'];
  if (body.id === 'pluto') return ['de440Spk', 'plu060Spk'];
  return ['de440Spk'];
}

function bodySources(body) {
  const keys = [body.factKey];
  keys.push(body.kind === 'moon' ? 'satPhys' : null);
  if (body.catalogCanonicalId) keys.push('sbdb');
  else if (state.model === 'kepler') keys.push(body.kind === 'moon' ? 'satElem' : body.id === 'pluto' ? 'sbdb' : body.id === 'sun' ? 'de440' : 'jpl');
  else keys.push(...precisionSourceKeys(body));
  if (state.model === 'nbody' && body.nbody) keys.push('de440');
  keys.push(body.textureKey, body.catalogCanonicalId ? null : 'wgccre');
  return [...new Set(keys.filter(Boolean))].map(key => ({ key, ...ALL_SOURCES[key] })).filter(source => source.title);
}

function liveData(body) {
  const r = scene.physicalPositions.get(body.id) || [0, 0, 0];
  if (body.id === 'sun') return { primary: '0,000', unit: 'UA', primaryLabel: 'CENTRO DE REFERENCIA HELIOCÉNTRICA', secondary: 'Polo y meridiano PCK en TDB · rotación diferencial declarada', distance: 0, speed: 0 };
  let velocity, distance, primary, unit, primaryLabel;
  if (body.kind === 'moon') {
    const local = scene.relativePositions.get(body.id) || [0, 0, 0];
    distance = norm(local) * AU_KM;
    velocity = (state.model === 'kepler' ? moonState(body, state.jd, BODY_BY_ID[body.parent].gmAU) : ephemeris.moonState(body.id, state.jd)).velocity;
    primary = compact(distance);
    unit = 'km';
    primaryLabel = `DISTANCIA MEDIA INSTANTÁNEA A ${BODY_BY_ID[body.parent].name.toUpperCase()}`;
  } else {
    distance = norm(r);
    if (body.catalogCanonicalId) velocity = smallBodyState(body.catalogRecord, state.jd).velocity;
    else if (state.model === 'nbody' && state.states) {
      const s = state.states.get(body.id), sun = state.states.get('sun');
      velocity = s.v.map((v, k) => v - sun.v[k]);
    } else if (state.model === 'ephemeris') velocity = ephemeris.planetState(body.id, state.jd).velocity;
    else velocity = planetState(body, state.jd, true).velocity;
    primary = fmt(distance, 4);
    unit = 'UA';
    primaryLabel = 'DISTANCIA HELIOCÉNTRICA CALCULADA';
  }
  const speed = norm(velocity) * AU_KM / 86400;
  return { primary, unit, primaryLabel, secondary: `Velocidad orbital del modelo · ${fmt(speed, 3)} km/s`, distance, speed };
}

function row(label, value) { return `<div class="data-row"><dt>${esc(label)}</dt><dd>${value}</dd></div>`; }
function liveRow(label, key, unit = '') { return `<div class="data-row"><dt>${esc(label)}</dt><dd><span data-live="${key}">—</span>${unit}</dd></div>`; }

function orbitRows(body) {
  if (body.id === 'sun') return `<div class="notice">El Sol es el origen de representación. En N-cuerpos se integra su movimiento reflejo baricéntrico, pero la cámara y las posiciones se muestran en coordenadas heliocéntricas.</div>`;
  if (state.model !== 'kepler') {
    let stateVector, mu;
    if (body.catalogCanonicalId) {
      stateVector = smallBodyState(body.catalogRecord, state.jd);
      mu = GM_SUN_AU;
    } else if (body.kind === 'moon') {
      stateVector = ephemeris.moonState(body.id, state.jd);
      mu = BODY_BY_ID[body.parent].gmAU + (body.gmAU || 0);
    } else if (state.model === 'nbody') {
      const object = state.states.get(body.id), sun = state.states.get('sun');
      stateVector = { position: object.r.map((value, k) => value - sun.r[k]), velocity: object.v.map((value, k) => value - sun.v[k]) };
      mu = GM_SUN_AU + (body.gmAU || 0);
    } else {
      stateVector = ephemeris.planetState(body.id, state.jd);
      mu = GM_SUN_AU + (body.gmAU || 0);
    }
    const el = elementsFromState(stateVector.position, stateVector.velocity, mu);
    return `<dl class="data-table">
      ${row('Semieje mayor · osculador', body.kind === 'moon' ? `${compact(el.a * AU_KM)} km` : `${fmt(el.a, 7)} UA`)}
      ${row('Excentricidad · osculadora', fmt(el.e, 7))}
      ${row('Inclinación · osculadora', `${fmt(el.I, 5)}°`)}
      ${row('Período osculador', `${fmt(el.period, 3)} días`)}
      ${row('Anomalía media osculadora', `${fmt(el.M, 3)}°`)}
      ${row('Periastro / perihelio', body.kind === 'moon' ? `${compact(el.peri * AU_KM)} km` : `${fmt(el.peri, 5)} UA`)}
      ${row('Apoastro / afelio', body.kind === 'moon' ? `${compact(el.ap * AU_KM)} km` : `${fmt(el.ap, 5)} UA`)}
      ${liveRow('Distancia actual', 'distance')}
      ${liveRow('Velocidad actual', 'speed')}
    </dl>`;
  }
  let a, e, inc, period, M, peri, ap;
  if (body.catalogCanonicalId) {
    const record = body.catalogRecord;
    a = `${fmt(Number(record.a), 6)} UA`;
    e = fmt(Number(record.e), 7);
    inc = `${fmt(Number(record.i), 5)}°`;
    period = `${fmt(Number(record.per) / 365.25, 3)} años`;
    M = mod(Number(record.ma) + Number(record.n) * (state.jd - Number(record.epoch)), 360);
    peri = `${fmt(Number(record.q), 5)} UA`;
    ap = `${fmt(Number(record.ad), 5)} UA`;
  } else if (body.kind === 'moon') {
    const o = body.orbit;
    a = `${compact(o.aKm)} km`; e = fmt(o.e, 4); inc = `${fmt(o.i, 2)}°`; period = `${fmt(o.period, 6)} días`;
    M = mod(o.M + 360 * (state.jd - J2000) / o.period, 360); peri = a; ap = a;
  } else if (body.id === 'pluto') {
    const o = body.plutoElements;
    a = `${fmt(o.a, 6)} UA`; e = fmt(o.e, 7); inc = `${fmt(o.I, 5)}°`; period = `${fmt(o.period / 365.25, 3)} años`;
    M = mod(o.M0 + o.n * (state.jd - o.epoch), 360); peri = `${fmt(o.a * (1 - o.e), 4)} UA`; ap = `${fmt(o.a * (1 + o.e), 4)} UA`;
  } else {
    const el = elementsAt(body, state.jd);
    a = `${fmt(el.a, 7)} UA`; e = fmt(el.e, 7); inc = `${fmt(el.I * 180 / Math.PI, 5)}°`; period = `${fmt(body.periodDays, 3)} días`;
    M = mod(el.M * 180 / Math.PI, 360); peri = `${fmt(el.a * (1 - el.e), 4)} UA`; ap = `${fmt(el.a * (1 + el.e), 4)} UA`;
  }
  return `<dl class="data-table">
    ${row('Semieje mayor · referencia', a)}
    ${row('Excentricidad · referencia', e)}
    ${row('Inclinación · referencia', inc)}
    ${row('Período sidéreo', period)}
    ${row('Anomalía media en fecha', `${fmt(M, 3)}°`)}
    ${row('Periastro / perihelio', peri)}
    ${row('Apoastro / afelio', ap)}
    ${liveRow('Distancia actual', 'distance')}
    ${liveRow('Velocidad actual', 'speed')}
  </dl>`;
}

function modelNotice(body) {
  if (state.model === 'ephemeris') return body.id === 'sun'
    ? 'Origen heliocéntrico del modo SPK. La textura solar y la actividad magnética no evolucionan con la efeméride.'
    : 'Vector geométrico SPK en TDB y ECLIPJ2000, sin corrección de tiempo de luz ni aberración. La apariencia es un modelo visual; polos y primeros meridianos usan PCK/WGCCRE dependiente de TDB.';
  if (state.model === 'nbody') return body.kind === 'moon'
    ? 'La luna sigue su efeméride SPK; solo el movimiento de su planeta se integra con N-cuerpos. No hay retorno gravitatorio satelital.'
    : 'Estado integrado newtoniano desde condiciones SPK. No es una efeméride JPL: carece de relatividad, achatamientos, asteroides y otras perturbaciones.';
  if (body.kind === 'moon') return 'Órbita media de dos cuerpos con fase J2000; no incluye precesión, libración ni perturbaciones completas.';
  if (body.id === 'pluto') return 'Propagación kepleriana de elementos SBDB en época 2016; no reproduce todas las perturbaciones ni la resonancia completa.';
  if (body.id === 'sun') return 'La textura solar es una representación de superficie; la actividad magnética no evoluciona con la fecha.';
  return 'Elementos JPL aproximados en 1800–2050. La visualización no implica precisión Horizons.';
}

function syncLayersMode() {
  const active = state.tab === 'layers' && !$('interiorControls').hidden;
  document.querySelector('.inspector')?.classList.toggle('layers-mode', active);
}

function renderLegacyInspector() {
  const body = BODY_BY_ID[state.selectedId];
  if (!body) return;
  const index = BODIES.indexOf(body);
  $('objectKind').textContent = body.kind === 'moon' ? 'SATÉLITE NATURAL' : body.kind === 'star' ? 'ESTRELLA' : body.type.toUpperCase();
  $('objectCode').textContent = `${String(index + 1).padStart(2, '0')} / ${BODIES.length}`;
  $('objectName').textContent = body.name;
  $('objectType').textContent = `${body.type}${body.parent ? ` · órbita de ${BODY_BY_ID[body.parent].name}` : body.kind === 'planet' ? body.elements?.[0] < 2 ? ' · Sistema interior' : ' · Sistema exterior' : body.kind === 'dwarf' ? ' · Posición SBDB' : ' · Centro del sistema'}`;
  document.querySelectorAll('.tab').forEach(tab => {
    const active = tab.dataset.tab === state.tab;
    tab.classList.toggle('active', active); tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  });
  $('inspectorContent').setAttribute('aria-labelledby', `tab-${state.tab}`);
  const live = liveData(body);
  let html = '';
  if (state.tab === 'overview') {
    html = `<p class="object-summary">${esc(body.summary)}</p>
      <div class="live-card"><div class="live-card-label">${esc(live.primaryLabel)}</div><div class="live-value"><span data-live="primary">${live.primary}</span> <small>${live.unit}</small></div><div class="live-sub" data-live="secondary">${esc(live.secondary)}</div></div>
      <section class="info-section"><h3>Notas del objeto</h3><ul class="fact-list">${body.highlights.map(item => `<li>${esc(item)}</li>`).join('')}</ul></section>
      <div class="notice"><strong>Lectura responsable.</strong> ${modelNotice(body)}</div>`;
  } else if (state.tab === 'physical') {
    const fields = [
      ['Masa', body.mass], ['Radio volumétrico medio', body.radiusKm ? `${fmt(body.radiusKm, 1)} km` : null],
      ['Densidad media', body.density ? `${fmt(body.density, 0)} kg/m³` : null], ['Gravedad superficial', body.gravity ? `${fmt(body.gravity, 2)} m/s²` : null],
      ['Velocidad de escape', body.escape ? `${fmt(body.escape, 2)} km/s` : null], ['Rotación sidérea', body.rotationHours ? `${fmt(body.rotationHours, 4)} h` : null],
      ['Oblicuidad media', body.obliquity != null ? `${fmt(body.obliquity, 2)}°` : null], ['Albedo geométrico', body.albedo != null ? fmt(body.albedo, 3) : null],
      ['Temperatura', body.temp], ['Presión / referencia', body.pressure]
    ].filter(([, value]) => value != null);
    html = `${interiorIllustration(body.id)}<section class="info-section" style="margin-top:0"><h3>Parámetros publicados</h3><dl class="data-table">${fields.map(([k, v]) => row(k, esc(v))).join('')}</dl></section>
      ${body.extra ? `<section class="info-section"><h3>Parámetros adicionales</h3><dl class="data-table">${body.extra.map(([k, v]) => row(k, esc(v))).join('')}</dl></section>` : ''}
      <div class="notice">Los valores son medios o redondeados según NSSDCA/JPL. En gigantes, «superficie» designa el nivel de presión de 1 bar cuando así lo indica la ficha. La orientación usa NAIF pck00011/WGCCRE con época J2000 y términos dependientes de TDB. La incertidumbre de orientación no se propaga; Tierra y Luna conservan el modelo anterior incluido por NAIF, no IERS de alta precisión.</div>
      ${renderInteriorDetails(body.id)}${renderAtmosphereDetails(body.id)}`;
  } else if (state.tab === 'layers') {
    const layerContent = interiorModel(body.id)
      ? `${interiorIllustration(body.id)}${renderAtmosphereDetails(body.id)}${renderInteriorDetails(body.id)}`
      : `<div class="notice"><strong>Capas internas.</strong> ${esc(noInteriorTextFor(body.id))}</div>${renderAtmosphereDetails(body.id)}`;
    html = layerContent;
  } else if (state.tab === 'orbit') {
    const formula = formulaFor(body, state.model);
    const notice = body.catalogCanonicalId ? 'Solución orbital SBDB congelada y propagada con un modelo cónico de dos cuerpos. No es una efeméride SPK ni una solución de precisión fuera del arco observacional.' : state.model === 'ephemeris' ? 'Elementos osculadores calculados con el GM adoptado a partir del vector SPK en la fecha; no son elementos medios. Vectores geométricos sin tiempo de luz ni aberración. Cobertura común desde 1800-01-02 TDB.' : state.model === 'nbody' ? 'Los elementos proceden del estado integrado, no de Horizons. Las lunas conservan SPK. La fecha se interpreta como TDB y el estado se reinicia desde JPL al editarla.' : body.kind === 'moon' ? `Marco: ${body.orbit.frame === 'ecliptic' ? 'eclíptica J2000' : body.orbit.frame === 'laplace' ? 'plano de Laplace definido por su polo ICRF' : 'plano ecuatorial de Neptuno en J2000'}. Sin precesión secular. JPL no destina estos elementos medios a efemérides de precisión.` : 'Los elementos se refieren a la eclíptica y equinoccio J2000. La fecha se interpreta como TDB; «Ahora» convierte desde UTC con segundos intercalares y corrección TT→TDB. Antes de 1972 se usa calendario gregoriano proléptico TDB, no UTC histórico.';
    html = `<section class="info-section" style="margin-top:0"><h3>${state.model === 'nbody' && body.nbody ? 'Elementos osculadores del estado integrado' : body.catalogCanonicalId ? 'Elementos SBDB en la fecha' : state.model === 'ephemeris' ? 'Elementos osculadores JPL en la fecha' : 'Elementos y estado en la fecha'}</h3>${orbitRows(body)}</section>
      <div class="formula-block">${formula}</div>
      <div class="notice">${notice}</div>`;
  } else {
    const sources = bodySources(body);
    const measured = HORIZONS_VALIDATION.perBody[body.id];
    const validation = state.model === 'ephemeris' && !body.catalogCanonicalId ? `<div class="notice"><strong>Validación Horizons.</strong> 80 estados geométricos, cinco fechas por objeto: máximo global ${HORIZONS_VALIDATION.overall.maxPositionErrorKM.toExponential(3)} km y ${HORIZONS_VALIDATION.overall.maxVelocityErrorKMSecond.toExponential(3)} km/s.${measured ? ` Máximo para ${esc(body.name)}: ${measured.maxPositionErrorKM.toExponential(3)} km y ${measured.maxVelocityErrorKMSecond.toExponential(3)} km/s.` : ' El Sol es el origen heliocéntrico y no requiere una comparación independiente en esta representación.'} Estas diferencias validan la integración; no certifican error físico cero.</div>` : '';
    const interiorCoverage = interiorCoverageFor(body.id);
    html = `<p class="source-intro">Referencias visibles para ${esc(body.name)}. Los enlaces se abren en una pestaña nueva y requieren conexión solo para consultar el documento original.</p>
      ${sources.map((source, i) => `<a class="source-item" href="${esc(source.url)}" target="_blank" rel="noopener noreferrer"><span class="source-number">[${i + 1}] ${esc(source.publisher)}</span><h4>${esc(source.title)}</h4><p>${esc(source.note)}</p><span class="source-url">${esc(source.url)}</span></a>`).join('')}
      ${interiorModel(body.id) ? `<section class="info-section"><h3>Fuentes de capas internas</h3>${interiorSourceCards(interiorModel(body.id))}</section>` : `<div class="notice">${esc(noInteriorTextFor(body.id))}</div><section class="info-section"><h3>Fuentes de cobertura interior</h3>${interiorSourceCards({ sources: interiorSourcesFor(interiorCoverage) })}</section>`}
      ${validation}
      <p class="source-footnote">Fuentes generales consultadas el 23 nov 2026; las fuentes de interiores declaran su propia fecha y snapshot. Las imágenes se han redimensionado e incrustado. Consulta la metodología para límites del modelo y licencias.</p>`;
  }
  $('inspectorContent').innerHTML = html;
  syncLayersMode();
  $('inspectorLive').textContent = body.catalogCanonicalId
    ? 'SBDB · POSICIÓN CALCULADA POR MODELO; NO EFEMÉRIDE SPK'
    : state.model === 'ephemeris'
    ? 'JPL SPK · POSICIÓN Y VELOCIDAD CALCULADAS EN TDB'
    : state.model === 'nbody'
      ? 'N-CUERPOS NEWTONIANO · ESTADO INTEGRADO; NO EFEMÉRIDE JPL'
      : 'KEPLER APROXIMADO · POSICIÓN CALCULADA; NO EFEMÉRIDE SPK';
  updateLiveFields();
}

function renderInspector() {
  if (!state.selectedId && state.selectedEntity) catalogUI?.renderInspector();
  else renderLegacyInspector();
}

function updateLiveFields() {
  if (!scene || !scene.physicalPositions.size) return;
  if (!state.selectedId) {
    catalogUI?.updateLiveFields();
    $('julianDate').textContent = `JD(TDB) ${fmt(state.jd, 4)}`;
    if (document.activeElement !== $('dateInput')) $('dateInput').value = toDateInput(state.jd);
    if (document.activeElement !== $('dateRange')) $('dateRange').value = Math.round((state.jd - MIN_JD) / (MAX_JD - MIN_JD) * 1000);
    return;
  }
  const body = BODY_BY_ID[state.selectedId];
  if (!body) return;
  const live = liveData(body);
  const set = (key, value) => { const el = document.querySelector(`[data-live="${key}"]`); if (el) el.textContent = value; };
  set('primary', live.primary); set('secondary', live.secondary);
  set('distance', body.kind === 'moon' ? `${compact(live.distance)} km` : `${fmt(live.distance, 6)} UA`);
  set('speed', `${fmt(live.speed, 4)} km/s`);
  $('distanceReadout').textContent = body.kind === 'moon' ? `${compact(live.distance)} KM · ${body.name.toUpperCase()}` : body.id === 'sun' ? 'ORIGEN HELIOCÉNTRICO' : `${fmt(live.distance, 3)} UA · ${body.name.toUpperCase()}`;
  $('julianDate').textContent = `JD(TDB) ${fmt(state.jd, 4)}`;
  if (document.activeElement !== $('dateInput')) $('dateInput').value = toDateInput(state.jd);
  if (document.activeElement !== $('dateRange')) $('dateRange').value = Math.round((state.jd - MIN_JD) / (MAX_JD - MIN_JD) * 1000);
}

const UNKNOWN_INTERIOR_VALUE = 'No publicado en este snapshot';
const interiorValue = (value, unit = '') => value === null || value === undefined || value === '' ? UNKNOWN_INTERIOR_VALUE : `${typeof value === 'number' ? fmt(value, 3) : value}${unit}`;
const interiorProvenance = Object.freeze({ published: 'Publicado', 'published-solution': 'Solución publicada', measured: 'Medido', derived: 'Derivado de fracción publicada', approximate: 'Aproximado', 'upper-bound': 'Cota superior; no es una frontera medida', 'lower-bound': 'Cota inferior; no es una frontera medida', range: 'Rango publicado', 'range-endpoint': 'Extremo de un rango publicado; no es una solución independiente medida' });

function selectedInteriorSolution(id, model = interiorModel(id)) {
  return model?.solutions?.find(solution => solution.id === state.selectedSolutionByEntity[`${id}Interior`]) ?? null;
}

function interiorSourceCards(model, offset = 0) {
  return (model?.sources ?? []).map((source, index) => `<a class="source-item interior-source" href="${esc(source.url)}" target="_blank" rel="noopener noreferrer"><span class="source-number">[I${index + 1 + offset}] ${esc(source.publisher ?? source.type ?? 'Literatura de interiores')}</span><h4>${esc(source.title)}</h4><p>${esc(source.locator ?? source.note ?? UNKNOWN_INTERIOR_VALUE)}</p>${source.doi ? `<p>DOI: ${esc(source.doi)}</p>` : ''}<p>Consulta: ${esc(source.consultedAt ?? UNKNOWN_INTERIOR_VALUE)} · Snapshot: ${esc(source.snapshotStatus ?? UNKNOWN_INTERIOR_VALUE)}</p>${source.version ? `<p>Versión: ${esc(source.version)}</p>` : ''}<p>Licencia: ${esc(source.license ?? 'no declarada en este registro')}. ${esc(source.licenseNote ?? '')}</p><span class="source-url">${esc(source.url)}</span>${source.snapshotSHA256 ? `<span class="source-hash">Snapshot SHA-256: ${esc(source.snapshotSHA256)}</span>` : ''}</a>`).join('');
}

function layerHex(layer, index) {
  const value = layer.color ?? INTERIOR_PALETTE[index % INTERIOR_PALETTE.length];
  return `#${Number(value).toString(16).padStart(6, '0')}`;
}

function layerBoundaryText(layer) {
  if (!Number.isFinite(layer.resolvedOuterRadiusKm)) return 'frontera no publicada';
  const prefix = layer.radiusProvenance === 'upper-bound' ? '≤ ' : layer.radiusProvenance === 'lower-bound' ? '≥ ' : ['approximate', 'derived', 'range', 'range-endpoint'].includes(layer.radiusProvenance) ? '≈ ' : '';
  return `${prefix}${fmt(layer.resolvedOuterRadiusKm, 1)} km`;
}

function shortText(value, max = 24) {
  const text = String(value ?? '');
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function iconSvg(name) {
  const paths = {
    cloud: '<path d="M4 14h9a3 3 0 0 0 .4-6 4.6 4.6 0 0 0-8.7 1.4A2.7 2.7 0 0 0 4 14Z"/>',
    shield: '<path d="M10 2 4 5v5c0 4 6 7 6 7s6-3 6-7V5Z"/><path d="m7.4 10 1.8 1.8 3.4-3.6"/>',
    meteor: '<path d="M2.5 17.5 14 6"/><path d="m12 3 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"/>',
    aurora: '<path d="M3 12c2-5 4 5 6 0s4 5 6 0 3 1 3 1"/><path d="M3 7c2-4 4 4 6 0s4 4 6 0"/>',
    satellite: '<rect x="7" y="7" width="6" height="6" rx="1"/><path d="M4 4 7 7M16 16l-3-3M4 16l3-3M16 4l-3 3"/>',
    wind: '<path d="M3 7h10a2.5 2.5 0 1 0-2.5-2.5"/><path d="M3 12h14a2.5 2.5 0 1 1-2.5 2.5"/><path d="M3 17h7"/>',
    haze: '<path d="M3 7c2-2 4 2 6 0s4 2 6 0"/><path d="M3 12c2-2 4 2 6 0s4 2 6 0"/><path d="M3 17c2-2 4 2 6 0s4 2 6 0"/>',
    ice: '<path d="M10 2v16M2 10h16M4 4l12 12M16 4 4 16"/>',
    volcano: '<path d="m3 17 5-9h4l5 9Z"/><path d="M8 8c0-3 1-5 3-6 1 2 2 3 2 5"/>',
    star: '<path d="m10 2 1.6 6.4L18 10l-6.4 1.6L10 18l-1.6-6.4L2 10l6.4-1.6Z"/>',
    sun: '<circle cx="10" cy="10" r="4"/><path d="M10 1v2M10 17v2M1 10h2M17 10h2M4 4l1.5 1.5M14.5 14.5 16 16M16 4l-1.5 1.5M5.5 14.5 4 16"/>',
  };
  return `<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round">${paths[name] ?? paths.star}</svg>`;
}

function interiorIllustration(id) {
  const model = interiorModel(id);
  if (!model) return '';
  const solution = selectedInteriorSolution(id, model);
  if (model.solutions.length && !solution) return '';
  const layers = interiorLayers(model, solution).filter(layer => layer.render !== false);
  if (!layers.length || !Number.isFinite(model.referenceRadiusKm)) return '';
  const reference = model.referenceRadiusKm;
  const cx = 106, cy = 124, maxRadius = 77;
  const height = Math.max(218, 46 + layers.length * 26);
  const labelSlot = index => {
    if (layers.length === 1) return cy;
    const top = cy - maxRadius * 0.72, bottom = cy + maxRadius * 0.72;
    return top + index * (bottom - top) / (layers.length - 1);
  };
  const rings = [...layers]
    .sort((a, b) => b.resolvedOuterRadiusKm - a.resolvedOuterRadiusKm)
    .map(layer => {
      const index = layers.indexOf(layer);
      const radius = Math.max(2.4, maxRadius * layer.resolvedOuterRadiusKm / reference);
      return `<circle cx="${cx}" cy="${cy}" r="${radius.toFixed(2)}" fill="${layerHex(layer, index)}" stroke="#091016" stroke-width="1.1"/>`;
    }).join('');
  const leaders = layers.map((layer, index) => {
    const inner = index === 0 ? 0 : layers[index - 1].resolvedOuterRadiusKm;
    const midRadius = maxRadius * ((inner + layer.resolvedOuterRadiusKm) / 2) / reference;
    const angle = layers.length === 1 ? 0 : (-72 + index * 144 / (layers.length - 1)) * Math.PI / 180;
    const ax = cx + midRadius * Math.cos(angle);
    const ay = cy + midRadius * Math.sin(angle);
    const y = labelSlot(index);
    const color = layerHex(layer, index);
    return `<g class="interior-figure-label" data-layer-index="${index}" tabindex="0" role="button" aria-label="${esc(layer.name)} · ${esc(layerBoundaryText(layer))}">
      <path d="M${ax.toFixed(1)} ${ay.toFixed(1)} L188 ${y.toFixed(1)} L197 ${y.toFixed(1)}" fill="none" stroke="${color}" stroke-width="1.1" stroke-opacity=".82"/>
      <circle cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="2.1" fill="${color}"/>
      <text x="204" y="${(y - 2).toFixed(1)}" class="figure-name">${esc(shortText(layer.name, 26))}</text>
      <text x="204" y="${(y + 9).toFixed(1)}" class="figure-value">${esc(layerBoundaryText(layer))}</text>
    </g>`;
  }).join('');
  return `<div class="interior-figure" data-body-id="${esc(id)}">
    <div class="figure-caption"><strong>Corte esquemático del interior</strong><span>Toca una etiqueta para leer la capa</span></div>
    <svg viewBox="0 0 420 ${height}" role="img" aria-label="Ilustración de las capas internas de ${esc(BODY_BY_ID[id]?.name ?? id)}">
      <defs>
        <radialGradient id="interiorShade-${esc(id)}" cx="38%" cy="32%" r="72%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity=".22"/>
          <stop offset="62%" stop-color="#ffffff" stop-opacity="0"/>
          <stop offset="100%" stop-color="#000000" stop-opacity=".42"/>
        </radialGradient>
      </defs>
      ${rings}
      <circle cx="${cx}" cy="${cy}" r="${maxRadius}" fill="url(#interiorShade-${esc(id)})" pointer-events="none"/>
      <circle cx="${cx}" cy="${cy}" r="${maxRadius}" fill="none" stroke="#dce9ef" stroke-opacity=".32" pointer-events="none"/>
      ${leaders}
      <text x="204" y="${height - 14}" class="figure-note">Colores funcionales, no albedo · corte no a escala</text>
    </svg>
  </div>`;
}

function atmosphereIllustration(id) {
  const data = ATMOSPHERE.bodies[id];
  const body = BODY_BY_ID[id];
  if (!data || !body) return '';
  const texture = TEXTURE_URLS[BODY_TEXTURES[id]];
  const cx = 98, cy = 132, planetRadius = 49;
  const count = data.layers.length;
  const height = Math.max(264, 58 + count * 36);
  const clipId = `atmosphereClip-${esc(id)}`;
  const bands = data.layers.map((layer, index) => {
    const radius = planetRadius + 8 + index * 7.4;
    return `<circle class="atmosphere-band" data-atmosphere-band="${index}" cx="${cx}" cy="${cy}" r="${radius.toFixed(1)}" fill="none" stroke="${layer.color}" stroke-width="8" stroke-opacity=".3"/>`;
  }).join('');
  const leaders = data.layers.map((layer, index) => {
    const radius = planetRadius + 8 + index * 7.4;
    const angle = (count === 1 ? -18 : -58 + index * 116 / (count - 1)) * Math.PI / 180;
    const ax = cx + radius * Math.cos(angle);
    const ay = cy + radius * Math.sin(angle);
    const y = 34 + index * 36;
    return `<g class="atmosphere-figure-label" data-atmosphere-index="${index}" tabindex="0" role="button" aria-label="${esc(layer.name)}">
      <path d="M${ax.toFixed(1)} ${ay.toFixed(1)} L191 ${y.toFixed(1)} L199 ${y.toFixed(1)}" fill="none" stroke="${layer.color}" stroke-width="1.1" stroke-opacity=".8"/>
      <circle cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="2" fill="${layer.color}"/>
      <text x="206" y="${(y - 2).toFixed(1)}" class="figure-name">${esc(shortText(layer.name, 24))}</text>
      <text x="206" y="${(y + 9).toFixed(1)}" class="figure-value">${esc(atmosphereRange(layer))}</text>
    </g>`;
  }).join('');
  return `<div class="atmosphere-figure" data-body-id="${esc(id)}">
    <svg viewBox="0 0 420 ${height}" role="img" aria-label="Ilustración esquemática de las capas externas de ${esc(body.name)}">
      <defs>
        <clipPath id="${clipId}"><circle cx="${cx}" cy="${cy}" r="${planetRadius}"/></clipPath>
        <radialGradient id="atmosphereShade-${esc(id)}" cx="36%" cy="30%" r="72%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity=".25"/>
          <stop offset="60%" stop-color="#ffffff" stop-opacity="0"/>
          <stop offset="100%" stop-color="#000000" stop-opacity=".5"/>
        </radialGradient>
      </defs>
      ${bands}
      <image href="${texture}" x="${cx - planetRadius}" y="${cy - planetRadius}" width="${planetRadius * 2}" height="${planetRadius * 2}" clip-path="url(#${clipId})" preserveAspectRatio="xMidYMid slice"/>
      <circle cx="${cx}" cy="${cy}" r="${planetRadius}" fill="url(#atmosphereShade-${esc(id)})"/>
      <circle cx="${cx}" cy="${cy}" r="${planetRadius}" fill="none" stroke="#dce9ef" stroke-opacity=".28"/>
      ${leaders}
      <text x="206" y="${height - 16}" class="figure-note">Bandas cualitativas · no a escala</text>
    </svg>
  </div>`;
}

function atmosphereRange(layer) {
  if (!layer.rangeKm) return 'sin frontera numérica publicada';
  const [low, high] = layer.rangeKm;
  if (high === null) return `≈ ${fmt(low, 0)} km en adelante`;
  return `≈ ${fmt(low, 0)}–${fmt(high, 0)} km`;
}

function renderAtmosphereDetails(id) {
  const data = ATMOSPHERE.bodies[id];
  if (!data) return '';
  const cards = data.layers.map((layer, index) => `<button type="button" class="atmosphere-layer-card" data-atmosphere-index="${index}" style="--band-color:${layer.color}">
    <span class="atmosphere-icon">${iconSvg(layer.icon)}</span>
    <span class="atmosphere-copy"><strong>${esc(layer.name)}</strong><span>${esc(layer.description)}</span><small>${esc(layer.example)}</small><em>${esc(atmosphereRange(layer))}</em></span>
  </button>`).join('');
  return `<section class="info-section atmosphere-section">
    <h3>Capas externas · ${esc(data.label)}</h3>
    <p class="field-note">${esc(data.summary)}</p>
    ${atmosphereIllustration(id)}
    <div class="atmosphere-layer-list">${cards}</div>
    <p class="atmosphere-disclaimer">${esc(ATMOSPHERE.disclaimer)}</p>
  </section>`;
}


function renderInteriorDetails(id) {
  const model = interiorModel(id);
  if (!model) return `<div class="notice"><strong>Capas internas.</strong> ${esc(noInteriorTextFor(id))}</div>`;
  const solution = selectedInteriorSolution(id, model);
  let content = `<section class="info-section interior-details"><h3>Modelo interior · ${esc(model.status)}</h3><p class="field-note">${esc(model.warning)}</p><dl class="data-table">${row('Densidad media global', model.globalMeanDensityKgM3 === null || model.globalMeanDensityKgM3 === undefined ? UNKNOWN_INTERIOR_VALUE : `${fmt(model.globalMeanDensityKgM3, 1)} kg/m³`)}${row('Radio de referencia', interiorValue(model.referenceRadiusKm, ' km'))}</dl>`;
  if (model.solutions.length && !solution) {
    content += `<div class="notice"><strong>Selección obligatoria.</strong> No hay una solución preseleccionada. Activa «Capas» y elige un modelo completo para ver sus fronteras.</div><ul class="fact-list">${model.solutions.map(item => `<li>${esc(item.label)}</li>`).join('')}</ul>`;
  } else {
    const layers = interiorLayers(model, solution);
    content += layers.map((layer, index) => {
      const sources = (layer.sourceIds ?? []).map(sourceId => model.sources.find(source => source.id === sourceId)).filter(Boolean);
      const sourceText = sources.length ? sources.map(source => esc(source.id)).join(', ') : UNKNOWN_INTERIOR_VALUE;
      const boundaryPrefix = layer.radiusProvenance === 'upper-bound' ? '≤ ' : layer.radiusProvenance === 'lower-bound' ? '≥ ' : ['approximate', 'derived', 'range', 'range-endpoint'].includes(layer.radiusProvenance) ? '≈ ' : '';
      const boundary = layer.resolvedOuterRadiusKm === null ? UNKNOWN_INTERIOR_VALUE : `${boundaryPrefix}${fmt(layer.resolvedOuterRadiusKm, 3)} km`;
      return `<section class="interior-layer-card"><h4>${index + 1}. ${esc(layer.name)}</h4><dl class="data-table">${row('Frontera exterior', boundary)}${row('Procedencia radial', esc(interiorProvenance[layer.radiusProvenance] ?? layer.radiusProvenance ?? UNKNOWN_INTERIOR_VALUE))}${layer.radiusFormula ? row('Fórmula', esc(layer.radiusFormula)) : ''}${row('Estado físico', esc(interiorValue(layer.state)))}${row('Composición', esc(interiorValue(layer.composition)))}${row('Densidad', layer.density !== null && layer.density !== undefined ? esc(interiorValue(layer.density)) : layer.densityKgM3 === null || layer.densityKgM3 === undefined ? UNKNOWN_INTERIOR_VALUE : `${fmt(layer.densityKgM3, 3)} kg/m³`)}${row('Presión', esc(interiorValue(layer.pressure)))}${row('Temperatura', esc(interiorValue(layer.temperature)))}${row('Incertidumbre', esc(interiorValue(layer.uncertainty)))}${row('Fuente por capa', sourceText)}${layer.render === false ? row('Visualización', 'Registro cualitativo; no se dibuja una frontera esférica inventada') : ''}</dl></section>`;
    }).join('');
  }
  content += `</section><section class="info-section"><h3>Fuentes del modelo interior</h3>${interiorSourceCards(model)}</section>`;
  return content;
}

function syncInteriorControls(id, result) {
  const model = interiorModel(id), visible = result?.status === 'visible', selectionRequired = result?.status === 'solution-required';
  $('interiorControls').hidden = !(visible || selectionRequired);
  $('interiorSolutionWrap').hidden = !(model?.solutions?.length && (visible || selectionRequired));
  $('interiorSolutionLabel').hidden = $('interiorSolutionWrap').hidden;
  $('layersButton').textContent = visible ? 'Cerrar capas' : 'Capas';
  $('layersButton').setAttribute('aria-expanded', String(visible || selectionRequired));
  $('interiorLegend').replaceChildren();
  $('interiorScale').replaceChildren();
  $('interiorLayerInfo').hidden = true;
  $('interiorLayerInfo').replaceChildren();
  if (visible) {
    const solution = selectedInteriorSolution(id, model), layers = interiorLayers(model, solution).filter(layer => layer.render !== false);
    $('interiorLegend').innerHTML = layers.map((layer, index) => {
      const color = layerHex(layer, index);
      return `<button type="button" class="interior-legend-item" data-layer-index="${index}" style="--layer-color:${color}"><i></i><span>${esc(layer.name)}</span><small>${esc(layerBoundaryText(layer))}</small></button>`;
    }).join('');
    const reference = model.referenceRadiusKm;
    $('interiorScale').innerHTML = `<div class="interior-scale-bar"><i></i><i></i><i></i></div><div class="interior-scale-ticks"><span>0 km</span><span>${fmt(reference / 2, 2)} km</span><span>${fmt(reference, 2)} km</span></div><small>Escala radial lineal · la separación es didáctica, no física</small>`;
  }
  syncLayersMode();
}

function showInteriorLayerInfo(id, index) {
  const model = interiorModel(id);
  if (!model) return;
  const solution = selectedInteriorSolution(id, model);
  const layers = interiorLayers(model, solution).filter(layer => layer.render !== false);
  const layer = layers[index];
  if (!layer) return;
  scene.interior?.selectLayer(index);
  const color = layerHex(layer, index);
  $('interiorLayerInfo').hidden = false;
  $('interiorLayerInfo').dataset.layerIndex = String(index);
  $('interiorLayerInfo').innerHTML = `<div class="layer-info-head"><i style="--layer-color:${color}"></i><strong>${esc(layer.name)}</strong><button type="button" class="layer-info-close" data-close-layer-info aria-label="Cerrar información de la capa">×</button></div>
    <p class="layer-info-boundary">Frontera exterior: ${esc(layerBoundaryText(layer))} · ${esc(interiorProvenance[layer.radiusProvenance] ?? layer.radiusProvenance ?? UNKNOWN_INTERIOR_VALUE)}</p>
    <dl class="data-table compact">${row('Estado', esc(interiorValue(layer.state)))}${row('Composición', esc(interiorValue(layer.composition)))}${row('Temperatura', esc(interiorValue(layer.temperature)))}${row('Presión', esc(interiorValue(layer.pressure)))}</dl>
    <small>Toca otra capa o gira el modelo. Los valores no publicados se muestran como desconocidos.</small>`;
}

function updateInteriorControls(id) {
  const model = interiorModel(id), coverage = interiorCoverageFor(id);
  $('interiorAvailability').hidden = false;
  $('interiorAvailability').textContent = model ? `${model.warning} Consulta «Física» para los campos por capa y «Fuentes» para su procedencia.` : noInteriorTextFor(id);
  $('layersButton').hidden = coverage ? !coverage.layersButton.show : false;
  $('layersButton').textContent = 'Capas';
  $('layersButton').title = model ? 'Abrir o cerrar el corte de capas publicado' : noInteriorTextFor(id);
  $('layersButton').setAttribute('aria-expanded', 'false');
  $('layersButton').setAttribute('aria-describedby', 'interiorAvailability');
  $('interiorControls').hidden = true;
  $('interiorSolutionWrap').hidden = true;
  $('interiorSolutionLabel').hidden = true;
  $('interiorLegend').replaceChildren();
  $('interiorScale').replaceChildren();
  $('interiorLayerInfo').hidden = true;
  $('interiorLayerInfo').replaceChildren();
  const options = model?.solutions?.length ? model.solutions : [];
  const selected = state.selectedSolutionByEntity[`${id}Interior`] ?? '';
  $('interiorSolution').innerHTML = '<option value="">Selecciona una solución…</option>' + options.map(solution => `<option value="${solution.id}" ${solution.id === selected ? 'selected' : ''}>${solution.label}</option>`).join('');
}

function selectBody(id, focus = false) {
  if (!BODY_BY_ID[id]) return null;
  state.selectionVersion++;
  state.selectedId = id;
  state.selectedCanonicalId = BODY_BY_ID[id].catalogCanonicalId ?? `atlas:${id}`;
  state.selectedEntity = null;
  state.catalogPosition = null;
  catalogLayer?.clearFocus();
  scene.focusedId = null;
  scene.lastFocusPosition = null;
  scene.cameraTween = null;
  $('focusHint').hidden = true;
  $('focusHint').textContent = '';
  catalogUI?.closeSearch(false);
  scene.setSelected(id);
  updateInteriorControls(id);
  renderInspector();
  renderBodyList();
  if (focus) scene.focus(id);
  if (window.innerWidth <= 850) {
    $('inspector').classList.add('open');
    $('catalog').classList.remove('open');
    syncResponsivePanels();
  }
  return { status: 'unique', canonicalId: state.selectedCanonicalId, level: 'A', canonicalEntityCount: 1 };
}

async function selectCanonical(canonicalId, focus = false) {
  if (canonicalId?.startsWith('atlas:') && BODY_BY_ID[canonicalId.slice(6)]) return selectBody(canonicalId.slice(6), focus);
  const catalogBodyId = CATALOG_CANONICAL_TO_BODY_ID[canonicalId];
  if (catalogBodyId) return selectBody(catalogBodyId, focus);
  const coverage = interiorCoverageFor(canonicalId);
  $('layersButton').hidden = coverage ? !coverage.layersButton.show : false;
  $('layersButton').textContent = 'Capas';
  $('layersButton').title = noInteriorTextFor(canonicalId);
  $('layersButton').setAttribute('aria-expanded', 'false');
  $('layersButton').setAttribute('aria-describedby', 'interiorAvailability');
  $('interiorControls').hidden = true;
  $('interiorLegend').replaceChildren();
  $('interiorScale').replaceChildren();
  $('interiorLayerInfo').hidden = true;
  $('interiorLayerInfo').replaceChildren();
  $('interiorAvailability').hidden = false;
  $('interiorAvailability').textContent = noInteriorTextFor(canonicalId);
  return catalogUI ? catalogUI.selectCanonical(canonicalId, focus) : null;
}

function focusSelection() {
  if (state.selectedId) return scene.focus(state.selectedId);
  return catalogUI?.focusSelection();
}

function renderBodyList() {
  const query = $('bodySearch').value.trim().toLocaleLowerCase('es');
  const matches = body => !query || `${body.name} ${body.type} ${body.parent ? BODY_BY_ID[body.parent].name : ''}`.toLocaleLowerCase('es').includes(query);
  const item = body => matches(body) ? `<button class="body-item ${body.kind === 'moon' ? 'moon' : ''} ${body.id === state.selectedId ? 'active' : ''}" data-body="${body.id}" style="--body-color:${body.color}"><span class="body-symbol"></span><span class="body-name">${body.name}</span><span class="body-meta">${body.kind === 'moon' ? BODY_BY_ID[body.parent].name.slice(0, 3).toUpperCase() : body.kind === 'star' ? 'G2V' : `${fmt(body.kind === 'moon' ? 0 : body.elements?.[0] ?? body.plutoElements?.a ?? body.semiMajorAxisAU ?? 0, 1)} UA`}</span></button>` : '';
  const planets = BODIES.filter(b => b.kind === 'planet' && b.id !== 'pluto');
  const dwarfs = BODIES.filter(b => b.id === 'pluto' || b.kind === 'dwarf');
  const moons = BODIES.filter(b => b.kind === 'moon');
  $('bodyList').innerHTML = `<div class="body-group-title">CENTRO</div>${item(BODY_BY_ID.sun)}<div class="body-group-title">PLANETAS</div>${planets.map(item).join('')}<div class="body-group-title">PLANETAS ENANOS</div>${dwarfs.map(item).join('')}<div class="body-group-title">SATÉLITES MOSTRADOS</div>${moons.map(item).join('')}`;
  $('bodyList').querySelectorAll('[data-body]').forEach(button => button.addEventListener('click', () => selectBody(button.dataset.body, true)));
  const count = BODIES.filter(matches).length;
  $('bodyCount').textContent = String(count).padStart(2, '0');
}

function updatePlaybackUI() {
  $('runStatus').textContent = state.running ? 'SIMULACIÓN ACTIVA' : 'SIMULACIÓN EN PAUSA';
  $('runDot').classList.toggle('paused', !state.running);
  $('playButton').setAttribute('aria-label', state.running ? 'Pausar' : 'Reproducir');
  $('playIcon').innerHTML = state.running ? '<path d="M8 5v14M16 5v14"/>' : '<path d="m8 5 11 7-11 7z"/>';
  $('reverseButton').style.color = state.direction < 0 ? '#e4edf1' : '';
}

function resetNbody() {
  if (state.model === 'nbody') state.states = makeNbodyState(DYNAMIC_BODIES, state.jd, body => ephemeris.planetState(body.id, state.jd));
  else state.states = null;
}

function setJD(value, notify = false) {
  const next = clamp(value, MIN_JD, MAX_JD);
  if (notify && next !== value) toast('Cobertura disponible: 1800-01-02 a 2050-12-31 TDB.');
  state.jd = next;
  catalogUI?.onDateChange(next);
  resetNbody();
  scene.rebuildOrbits(state.jd);
  updateLiveFields();
  if (state.tab === 'orbit') renderInspector();
}

function advanceTime(delta) {
  if (!state.running) return;
  let days = delta * SPEEDS[state.speedIndex] * state.direction;
  if (state.model === 'nbody') {
    let remaining = days;
    while (Math.abs(remaining) > 1e-10 && state.running) {
      const step = Math.sign(remaining) * Math.min(0.25, Math.abs(remaining));
      if ((step > 0 && state.jd + step > MAX_JD) || (step < 0 && state.jd + step < MIN_JD)) {
        const boundary = step > 0 ? MAX_JD : MIN_JD;
        const finalStep = boundary - state.jd;
        if (Math.abs(finalStep) > 1e-12) verletStep(DYNAMIC_BODIES, state.states, finalStep);
        state.jd = boundary; state.running = false; updatePlaybackUI(); toast('Límite temporal del modelo alcanzado.'); break;
      }
      verletStep(DYNAMIC_BODIES, state.states, step);
      state.jd += step; remaining -= step;
    }
  } else {
    const proposed = state.jd + days;
    state.jd = clamp(proposed, MIN_JD, MAX_JD);
    if (proposed !== state.jd) { state.running = false; updatePlaybackUI(); toast('Límite temporal del modelo alcanzado.'); }
  }
}

function animate(time) {
  const delta = Math.min(0.075, lastFrame ? (time - lastFrame) / 1000 : 0);
  lastFrame = time;
  advanceTime(delta);
  scene.frame(state.jd, state.states, { running: state.running, direction: state.direction, speedIndex: state.speedIndex });
  if (time - lastUI > 160) { updateLiveFields(); lastUI = time; }
  requestAnimationFrame(animate);
}

function bindControls() {
  syncResponsivePanels();
  window.addEventListener('resize', syncResponsivePanels);
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', event => { if (event.matches) { state.running = false; updatePlaybackUI(); } });
  $('playButton').addEventListener('click', () => { state.running = !state.running; updatePlaybackUI(); });
  $('reverseButton').addEventListener('click', () => { state.direction *= -1; updatePlaybackUI(); toast(state.direction < 0 ? 'Dirección temporal invertida.' : 'Dirección temporal hacia adelante.'); });
  $('nowButton').addEventListener('click', () => { setJD(clamp(jdTDBFromDate(new Date()), MIN_JD, MAX_JD)); toast('Fecha actual convertida de UTC a TDB.'); });
  $('speedRange').value = state.speedIndex;
  $('speedOutput').textContent = SPEED_LABELS[state.speedIndex];
  $('speedRange').addEventListener('input', event => { state.speedIndex = Number(event.target.value); $('speedOutput').textContent = SPEED_LABELS[state.speedIndex]; });
  $('dateInput').addEventListener('change', event => {
    const date = new Date(`${event.target.value}T00:00:00Z`);
    if (!Number.isNaN(date.getTime())) setJD(jdFromDate(date), true);
  });
  $('dateRange').addEventListener('input', event => setJD(MIN_JD + Number(event.target.value) / 1000 * (MAX_JD - MIN_JD)));
  $('scaleMode').addEventListener('change', event => {
    if (event.target.value === 'galactic') {
      $('scaleNote').textContent = 'Contexto galáctico: muestra Gaia local en pc como inset trasladado con el Sol; órbita 3D idealizada con oscilación vertical W=7,25 km/s (Schönrich et al. 2010), z×20 solo de presentación; no solución observacional. El reloj galáctico es un time-lapse de presentación (1–4 Myr/s según la velocidad) controlado por play/pausa/dirección; no es la fecha TDB.';
      toast('Cargando contexto galáctico offline…');
      scene.setGalacticMode(true).catch(error => toast(`No se pudo activar el contexto galáctico: ${error.message}`));
      return;
    }
    if (scene.galaxyMode) scene.setGalacticMode(false);
    const real = event.target.value === 'true';
    $('scaleNote').textContent = real ? 'Una única escala para posiciones y radios volumétricos. Enfoca un objeto para verlo de cerca.' : 'Distancias comprimidas y radios realzados para hacer visible todo el sistema.';
    $('scaleReadout').textContent = real ? 'ESCALA REAL · 1 UA = 20 UNIDADES' : 'VISTA DIDÁCTICA · RADIOS REALZADOS';
    scene.setScaleMode(event.target.value, state.jd, state.states);
    toast(real ? 'Escala real: usa «Enfocar objeto» para resolver los planetas.' : 'Vista didáctica restaurada.');
  });
  $('modelMode').addEventListener('change', event => {
    state.model = event.target.value;
    resetNbody();
    scene.setModelMode(state.model);
    $('modelBadge').textContent = state.model === 'nbody' ? 'NEWTON / VERLET · APROX.' : state.model === 'ephemeris' ? 'JPL SPK / CHEBYSHEV' : 'JPL / KEPLER APROX.';
    $('modelNote').textContent = state.model === 'nbody' ? 'Masas puntuales + GM DE440. Sin relatividad ni retorno de lunas. Estado inicial SPK; paso ≤ 0,25 días.' : state.model === 'ephemeris' ? 'Coeficientes SPK oficiales · TDB · 1800-01-02 a 2050-12-31. Validados contra Horizons.' : 'Modelo aproximado opcional. Posiciones heliocéntricas JPL en 1800–2050; no equivale a SPK/Horizons.';
    scene.rebuildOrbits(state.jd);
    renderInspector();
    toast(state.model === 'nbody' ? 'N-cuerpos reiniciado desde el estado SPK de esta fecha.' : state.model === 'ephemeris' ? 'Efemérides SPK de alta precisión activadas.' : 'Modo Kepler aproximado activado.');
  });
  $('orbitsToggle').addEventListener('change', event => scene.setOrbitsVisible(event.target.checked));
  $('labelsToggle').addEventListener('change', event => scene.setLabelsVisible(event.target.checked));
  $('starsToggle').addEventListener('change', event => scene.setStarsVisible(event.target.checked));
  $('gravityToggle').addEventListener('change', event => {
    const active = event.target.checked;
    scene.setGravityVisible(active);
    $('gravityNote').hidden = !active;
    $('gravityLegend').hidden = !active || Boolean(scene.focusedId);
    toast(active ? 'Malla activa: una sola superficie con los 35 pozos normalizados; se oculta al enfocar un cuerpo.' : 'Malla gravitatoria desactivada.');
  });
  $('heliosphereToggle').addEventListener('change', event => {
    scene.setHeliosphereVisible(event.target.checked);
    $('heliosphereNote').hidden = !event.target.checked;
    $('heliosphereLegend').hidden = !event.target.checked || Boolean(scene.focusedId);
    $('heliosphereViewButton').hidden = !event.target.checked;
    toast(event.target.checked ? 'Heliosfera activa: viento solar y rayos cósmicos; se oculta al enfocar un cuerpo.' : 'Heliosfera desactivada.');
  });
  $('heliosphereViewButton').addEventListener('click', () => {
    scene.frameHeliosphere();
    toast('Heliosfera encuadrada: cáscara exterior = heliopausa; interior = choque de terminación.');
  });
  $('catalogEnabled').addEventListener('change', event => catalogLayer?.setEnabled(event.target.checked));
  $('catalogLOD').addEventListener('change', event => catalogLayer?.setLOD(Number(event.target.value)));
  $('catalogScale').addEventListener('change', event => catalogLayer?.setScaleMode(event.target.value));
  $('catalogTypeFilter').addEventListener('change', event => {
    const type = event.target.value;
    $('catalogSearchInput').value = type ? `TYPE:${type}` : '';
    if (!type) { catalogUI?.closeSearch(false); return; }
    catalogUI?.search(`TYPE:${type}`, 0).catch(error => toast(`No se pudo aplicar el filtro: ${error.message}`));
  });
  $('viewMode').addEventListener('change', event => scene.setView(event.target.value));
  $('overviewButton').addEventListener('click', () => scene.overview());
  $('focusButton').addEventListener('click', focusSelection);
  $('closeFocusButton').addEventListener('click', () => scene.overview());
  $('layersButton').addEventListener('click', () => {
    const id = state.selectedId, canonicalId = state.selectedCanonicalId, model = interiorModel(id);
    if (!model) {
      const explanation = noInteriorTextFor(id || canonicalId);
      $('interiorAvailability').hidden = false;
      $('interiorAvailability').textContent = explanation;
      $('layersButton').setAttribute('aria-expanded', 'true');
      toast(explanation);
      return;
    }
    let result;
    if (model.solutions.length && !state.selectedSolutionByEntity[`${id}Interior`]) result = { status: 'solution-required' };
    else {
      const solution = selectedInteriorSolution(id, model);
      result = scene.toggleInterior(id, { solution });
    }
    syncInteriorControls(id, result);
    if (state.tab === 'physical' || state.tab === 'sources') renderInspector();
  });
  $('interiorSolution').addEventListener('change', event => {
    const id = state.selectedId, model = interiorModel(id);
    state.selectedSolutionByEntity[`${id}Interior`] = event.target.value || null;
    if (!event.target.value) {
      const result = scene.hideInterior();
      syncInteriorControls(id, result);
    } else {
      const solution = selectedInteriorSolution(id, model);
      const wasVisible = scene.interior.group.visible;
      const result = wasVisible ? scene.showInterior(id, { solution }) : scene.toggleInterior(id, { solution });
      syncInteriorControls(id, result);
    }
    if (state.tab === 'physical' || state.tab === 'sources') renderInspector();
  });
  $('interiorSeparation').addEventListener('input', event => {
    $('interiorSeparationValue').textContent = `${event.target.value}%`;
    if (!scene.interior.group.visible) return;
    const id = state.selectedId, model = interiorModel(id), solution = selectedInteriorSolution(id, model);
    const result = scene.interior.setSeparation(Number(event.target.value) / 100, id, solution);
    syncInteriorControls(id, result);
  });
  $('interiorSeparation').addEventListener('change', () => {
    if (scene.interior.group.visible) scene.reframeInterior();
  });
  $('interiorLegend').addEventListener('click', event => {
    const item = event.target.closest('[data-layer-index]');
    if (!item || !state.selectedId) return;
    showInteriorLayerInfo(state.selectedId, Number(item.dataset.layerIndex));
  });
  $('interiorLayerInfo').addEventListener('click', event => {
    if (!event.target.closest('[data-close-layer-info]')) return;
    $('interiorLayerInfo').hidden = true;
    scene.interior?.selectLayer(null);
  });
  $('inspectorContent').addEventListener('click', event => {
    const figureItem = event.target.closest('.interior-figure-label');
    if (figureItem) {
      const figure = figureItem.closest('.interior-figure');
      if (figure) showInteriorLayerInfo(figure.dataset.bodyId, Number(figureItem.dataset.layerIndex));
      return;
    }
    const atmosphereItem = event.target.closest('[data-atmosphere-index]');
    if (atmosphereItem) {
      const section = atmosphereItem.closest('.atmosphere-section');
      if (!section) return;
      const index = atmosphereItem.dataset.atmosphereIndex;
      section.querySelectorAll('.atmosphere-layer-card').forEach(card => card.classList.toggle('active', card.dataset.atmosphereIndex === index));
      section.querySelectorAll('[data-atmosphere-band]').forEach(band => band.classList.toggle('active', band.dataset.atmosphereBand === index));
    }
  });
  $('inspectorContent').addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const target = event.target.closest('.interior-figure-label, .atmosphere-figure-label');
    if (!target) return;
    event.preventDefault();
    target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => { state.tab = tab.dataset.tab; renderInspector(); $('inspectorContent').scrollTop = 0; });
    tab.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const tabs = [...document.querySelectorAll('.tab')];
      let index = tabs.indexOf(tab);
      if (event.key === 'ArrowLeft') index = (index + tabs.length - 1) % tabs.length;
      if (event.key === 'ArrowRight') index = (index + 1) % tabs.length;
      if (event.key === 'Home') index = 0;
      if (event.key === 'End') index = tabs.length - 1;
      tabs[index].click();
      tabs[index].focus();
    });
  });
  $('bodySearch').addEventListener('input', renderBodyList);
  $('catalogToggle').addEventListener('click', () => {
    const open = !$('catalog').classList.contains('open');
    $('catalog').classList.toggle('open', open);
    $('inspector').classList.remove('open');
    syncResponsivePanels();
    if (!open) $('catalogToggle').focus();
  });
  $('inspectorToggle').addEventListener('click', () => {
    const open = !$('inspector').classList.contains('open');
    $('inspector').classList.toggle('open', open);
    $('catalog').classList.remove('open');
    syncResponsivePanels();
    if (!open) $('inspectorToggle').focus();
  });
  $('methodButton').addEventListener('click', () => $('methodDialog').showModal());
  $('closeMethod').addEventListener('click', () => $('methodDialog').close());
  $('methodDialog').addEventListener('click', event => { if (event.target === $('methodDialog')) $('methodDialog').close(); });
  $('fullscreenButton').addEventListener('click', async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch { toast('El navegador no permitió cambiar a pantalla completa.'); }
  });
  document.addEventListener('keydown', event => {
    if ($('methodDialog').open) { if (event.key === 'Escape') { $('methodDialog').close(); $('methodButton').focus(); } return; }
    if (event.key === 'Escape') {
      if (!$('catalogSearchResults').hidden) { event.preventDefault(); catalogUI?.closeSearch(true); return; }
      if ($('inspector').classList.contains('open')) { $('inspector').classList.remove('open'); syncResponsivePanels(); $('inspectorToggle').focus(); }
      else if ($('catalog').classList.contains('open')) { $('catalog').classList.remove('open'); syncResponsivePanels(); $('catalogToggle').focus(); }
      return;
    }
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) return;
    if (event.code === 'Space') { event.preventDefault(); state.running = !state.running; updatePlaybackUI(); }
    else if (event.key.toLowerCase() === 'f') focusSelection();
    else if (event.key === 'Home') { event.preventDefault(); scene.overview(); }
    else if (event.key === 'ArrowLeft') setJD(state.jd - 1);
    else if (event.key === 'ArrowRight') setJD(state.jd + 1);
  });
}

async function init() {
  try {
    bindControls();
    renderBodyList();
    $('globalSources').innerHTML = ['de440Spk', 'mar099Spk', 'jup365Spk', 'sat441Spk', 'ura184Spk', 'nep098Spk', 'plu060Spk', 'spkDoc', 'horizons', 'jpl', 'sbdb', 'satElem', 'satPhys', 'de440', 'iau', 'iers', 'sofa', 'wgccre', 'textures', 'celestia', 'tritonTexture', 'plutoTexture'].map(key => `<a href="${ALL_SOURCES[key].url}" target="_blank" rel="noopener noreferrer">${esc(ALL_SOURCES[key].title)} ↗</a>`).join('');
    const report = HORIZONS_VALIDATION.overall;
    $('precisionReport').innerHTML = `<strong>Validación independiente Horizons:</strong> ${report.samples} estados, cinco fechas por objeto. Error máximo ${report.maxPositionErrorKM.toExponential(3)} km; RMSE ${report.rmsePositionErrorKM.toExponential(3)} km. Velocidad: máximo ${report.maxVelocityErrorKMSecond.toExponential(3)} km/s. El peor caso histórico es la Luna por la diferencia DE440/DE441. Son diferencias entre implementaciones/modelos, no una certificación de error físico cero.`;
    $('app').hidden = false;
    $('gravityNote').textContent = `Potencial newtoniano multiescala en una sola malla: los 35 pozos normalizados deforman la misma superficie y no comparan profundidades físicas. No es una métrica de curvatura. El LOD del catálogo se oculta mientras la malla está activa para no tapar los pozos. ${PUBLISHED_MASSES.records.length + 17} masas medidas; ${PUBLISHED_MASSES.counts.estimated} estimadas; ${PUBLISHED_MASSES.counts.unknown.toLocaleString('es-ES')} desconocidas fuera de la suma, no convertidas en cero físico.`;
    ephemeris = await loadEphemeris((fraction) => {
      $('loadingBar').style.width = `${Math.round(fraction * 55)}%`;
      $('loadingText').textContent = `Decodificando efemérides SPK locales · ${Math.round(fraction * 100)}%`;
    });
    scene = new SolarScene($('scene'), $('labels'), {
      onSelect: selectBody,
      onCatalogSelect: selectCanonical,
      onInteriorLayer: (id, index) => showInteriorLayerInfo(id, index),
      onFocus: id => {
        const focused = Boolean(id);
        $('focusHint').hidden = !focused;
        if (id) $('focusHint').textContent = `SEGUIMIENTO / ${BODY_BY_ID[id].name.toUpperCase()}`;
        $('gravityLegend').hidden = focused || !$('gravityToggle').checked;
        $('heliosphereLegend').hidden = focused || !$('heliosphereToggle').checked;
      },
      onView: view => { $('viewMode').value = view; },
      onGalacticTime: (value, info = {}) => {
        $('scaleReadout').textContent = `GAIA LOCAL ≤50 pc · ESCENARIO ${value.toFixed(2)} Myr · ${info.rate ?? 1} Myr/s · ${info.running === false ? 'PAUSA' : 'TDB ' + formatDate(info.tdb ?? state.jd)} · z×20`;
      },
      onGalacticMode: enabled => {
        $('scaleMode').value = enabled ? 'galactic' : scene.scaleMode;
        $('modelBadge').textContent = enabled ? 'GAIA DR3 + MWPOTENTIAL2014' : state.model === 'nbody' ? 'NEWTON / VERLET · APROX.' : state.model === 'ephemeris' ? 'JPL SPK / CHEBYSHEV' : 'JPL / KEPLER APROX.';
        if (enabled) $('scaleNote').textContent = 'Gaia local en pc como inset trasladado con el Sol; no es un mapa de toda la Vía Láctea. Órbita 3D idealizada con oscilación vertical W=7,25 km/s (Schönrich et al. 2010), z×20 solo de presentación; no solución observacional. El reloj galáctico es un time-lapse de presentación controlado por play/pausa/dirección/velocidad; no es la fecha TDB.';
        else {
          const real = scene.scaleMode === 'true';
          $('scaleNote').textContent = real ? 'Una única escala para posiciones y radios volumétricos. Enfoca un objeto para verlo de cerca.' : 'Distancias comprimidas y radios realzados para hacer visible todo el sistema.';
          $('scaleReadout').textContent = real ? 'ESCALA REAL · 1 UA = 20 UNIDADES' : 'VISTA DIDÁCTICA · RADIOS REALZADOS';
        }
      },
      onCameraSafety: id => { if (lastCameraSafetyId !== id) { toast(`Superficie segura de ${BODY_BY_ID[id]?.name ?? id}: cámara detenida en el exterior.`); lastCameraSafetyId = id; } }
    });
    scene.setEphemeris(ephemeris);
    scene.setModelMode(state.model);
    $('modelMode').value = state.model;
    await scene.init((fraction, text) => { $('loadingBar').style.width = `${Math.round(55 + fraction * 45)}%`; $('loadingText').textContent = text; });
    $('loadingText').textContent = 'Cargando índice y LOD del catálogo SBDB…';
    catalogLayer = new CatalogLayer(scene, window.__ATLAS_MODULAR__);
    await catalogLayer.init(state.jd);
    await scene.hydrateCatalogBodies(state.jd);
    const coverage = window.__ATLAS_MODULAR__.state.manifest.coverage;
    const snapshotDateUTC = catalogLayer.snapshotDateUTC ?? 'no publicada en este snapshot';
    const integer = value => Number(value).toLocaleString('es-ES');
    $('catalogEntityCount').textContent = integer(coverage.identityEntities);
    $('catalogSnapshot').textContent = `Snapshot UTC ${snapshotDateUTC} · unión canónica: ${integer(coverage.identityEntities)} entidades / ${integer(coverage.sourceRecords)} registros fuente.`;
    $('catalogUnionCounts').textContent = `SBDB ${integer(coverage.sbdbRecords)} · naturales ${integer(coverage.naturalSatelliteRows)} filas/${integer(coverage.naturalSatelliteEntities)} entidades · satélites menores ${integer(coverage.smallBodySatellites)} · lluvias ${integer(coverage.activeShowers)} activas, ${integer(coverage.showerArchiveRows)} archivo y ${integer(coverage.showerSolutions)} soluciones · ${integer(coverage.sourceRecords - coverage.identityEntities)} solapes conservados sin duplicar entidades.`;
    catalogUI = new CatalogUI({ state, scene, catalogLayer, renderBodyList, toast, syncPanels: syncResponsivePanels });
    catalogUI.init();
    scene.updateScale();
    scene.rebuildOrbits(state.jd);
    scene.resize();
    selectBody('earth');
    updatePlaybackUI();
    $('loadingBar').style.width = '100%';
    $('loadingText').textContent = 'Observatorio listo.';
    setTimeout(() => { $('loading').hidden = true; }, 180);
    window.__ATLAS__ = { state, scene, ephemeris, catalog: catalogLayer, catalogUI, validation: HORIZONS_VALIDATION, textureManifest: TEXTURE_MANIFEST, rotation: { rotationElements, threeFromBodyMatrix }, BODIES, setJD, selectBody, selectCanonical, syncPanels: syncResponsivePanels, version: '3.0.0' };
    requestAnimationFrame(animate);
  } catch (error) {
    console.error(error);
    $('loading').innerHTML = `<div class="error-box"><strong>No se pudo iniciar el observatorio.</strong>\n\n${esc(error.stack || error.message)}\n\nComprueba que el navegador tenga WebGL habilitado.</div>`;
  }
}

init();

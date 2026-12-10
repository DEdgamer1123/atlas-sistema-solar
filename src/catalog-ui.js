import { interiorCoverageFor, interiorSourcesFor, noInteriorTextFor } from './interior-coverage.js';

const $ = id => document.getElementById(id);
const esc = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const present = value => value !== null && value !== undefined && !(typeof value === 'string' && value.trim() === '');
const text = value => present(value) ? esc(typeof value === 'string' ? value.trim() : value) : '<span class="muted">No publicado en este snapshot</span>';
const row = (label, value) => `<div class="data-row"><dt>${esc(label)}</dt><dd>${text(value)}</dd></div>`;
const rows = entries => `<dl class="data-table">${entries.map(([label, value]) => row(label, value)).join('')}</dl>`;
const LEVELS = { 0: 'Sin nivel geométrico', 1: 'Nivel A', 2: 'Nivel B', 3: 'Nivel C', 4: 'Nivel D' };
const INTERSTELLAR = new Set([50788063, 1003639, 1004083]);

function displayName(entity) {
  const sbdb = entity.sbdb?.record;
  if (present(sbdb?.full_name)) return sbdb.full_name.trim();
  const natural = entity.natural?.meanElements.rows[0];
  if (present(natural?.satellite)) return natural.satellite;
  const small = entity.smallBody?.record?.sat;
  if (present(small?.sat_fullname)) return small.sat_fullname;
  if (present(small?.iau_name)) return small.iau_name;
  const shower = entity.shower?.archive[0];
  if (shower) return [shower.Name, shower.ProvName].filter(value => present(value) && value !== '-').join(' · ') || entity.canonicalId;
  return entity.canonicalId;
}

function entitySources(entity) {
  const sources = [];
  if (entity.sbdb) {
    const source = entity.sbdb.source;
    sources.push({
      title: 'JPL SBDB Query API 1.0 · full-prec=1', url: source.url,
      note: `Elementos osculadores y campos crudos del snapshot ${source.snapshotDateUTC}. Posición calculada por modelo cónico de dos cuerpos.`,
      snapshotDateUTC: source.snapshotDateUTC, sha256: source.snapshotSHA256, sha256Label: 'Snapshot SHA-256',
      packageId: source.packageId, packageSHA256: source.packageSHA256,
    });
  }
  if (entity.natural) {
    for (const [key, source] of Object.entries(entity.natural.sources)) sources.push({
      title: key === 'meanElements' ? 'JPL Planetary Satellite Mean Elements' : 'JPL Planetary Satellite Physical Parameters',
      url: source.url, note: `Snapshot ${entity.natural.snapshotDateUTC}; soluciones y física conservadas.`, snapshotDateUTC: entity.natural.snapshotDateUTC, sha256: source.sha256,
    });
  }
  if (entity.smallBody) sources.push({
    title: 'JPL Small-Body Satellite Database API', url: entity.smallBody.source.url,
    note: `${entity.smallBody.policy} Snapshot ${entity.smallBody.snapshotDateUTC}.`, snapshotDateUTC: entity.smallBody.snapshotDateUTC, sha256: entity.smallBody.source.sha256,
  });
  if (entity.shower) {
    for (const [key, source] of Object.entries(entity.shower.sources)) sources.push({
      title: `IAU Meteor Data Center · ${key}`, url: source.url,
      note: `${entity.shower.solutionPolicy} Snapshot ${entity.shower.snapshotDateUTC}.`, snapshotDateUTC: entity.shower.snapshotDateUTC, sha256: source.sha256,
    });
  }
  return sources;
}

function positionReason(entity) {
  if (entity.smallBody?.level === 'D') return 'Sin órbita publicada: Nivel D, sin posición artificial sobre el progenitor.';
  if (entity.shower) return 'Lluvia/flujo IAU MDC: no es un meteoroide individual ni tiene posición propagada en esta fase.';
  if (entity.natural) return 'Elementos medios JPL conservados; esta ficha no los presenta como efemérides de precisión ni inventa una posición.';
  if (entity.smallBody) return entity.smallBody.quality || 'Posición no propagada: faltan unidades/modelo validados.';
  return 'Posición no disponible para esta entidad en el runtime actual.';
}

export class CatalogUI {
  constructor({ state, scene, catalogLayer, renderBodyList, toast, syncPanels }) {
    this.state = state;
    this.scene = scene;
    this.catalogLayer = catalogLayer;
    this.renderBodyList = renderBodyList;
    this.toast = toast;
    this.syncPanels = syncPanels ?? (() => {});
    this.runtime = globalThis.__ATLAS_MODULAR__;
    this.searchVersion = 0;
    this.positionVersion = 0;
    this.searchOffset = 0;
    this.searchLimit = 50;
    this.lastQuery = '';
    this.lastResult = null;
  }

  init() {
    const input = $('catalogSearchInput');
    let timer = null;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      const value = input.value;
      if (!value.trim()) { this.closeSearch(false); return; }
      timer = setTimeout(() => this.search(value, 0), 350);
    });
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') { event.preventDefault(); clearTimeout(timer); this.search(input.value, 0); }
      else if (event.key === 'ArrowDown') {
        const first = $('catalogSearchResults').querySelector('.catalog-result');
        if (first) { event.preventDefault(); first.focus(); }
      }
    });
    $('catalogSearchPrev').addEventListener('click', () => this.search(this.lastQuery, Math.max(0, this.searchOffset - this.searchLimit)));
    $('catalogSearchNext').addEventListener('click', () => this.search(this.lastQuery, this.searchOffset + this.searchLimit));
    $('catalogSearchResults').addEventListener('keydown', event => this.navigateResults(event));
    $('catalogSearchResults').addEventListener('click', event => {
      const button = event.target.closest('[data-canonical]');
      if (button) this.selectCanonical(button.dataset.canonical, true);
    });
    $('inspectorContent').addEventListener('change', event => {
      const selector = event.target.closest('[data-solution-select]');
      if (!selector || !this.state.selectedEntity) return;
      this.state.selectedSolutionByEntity[this.state.selectedCanonicalId] = selector.value || null;
      this.renderInspector();
      const replacement = $('inspectorContent').querySelector('[data-solution-select]');
      if (replacement) { replacement.value = selector.value; replacement.focus(); }
    });
  }

  closeSearch(restoreFocus = true) {
    this.searchVersion++;
    this.lastResult = null;
    $('catalogSearchResults').hidden = true;
    $('catalogSearchResults').innerHTML = '';
    $('catalogSearchPagination').hidden = true;
    $('catalogSearchInput').setAttribute('aria-expanded', 'false');
    $('catalogSearchStatus').dataset.status = 'idle';
    $('catalogSearchStatus').textContent = $('catalogSearchInput').value.trim() ? 'Búsqueda cerrada.' : 'Escribe una consulta y pulsa Enter.';
    if (restoreFocus) $('catalogSearchInput').focus();
  }

  async search(query, offset = 0) {
    const normalized = String(query ?? '').trim();
    if (!normalized) { this.closeSearch(false); return null; }
    const version = ++this.searchVersion;
    this.lastQuery = normalized;
    this.searchOffset = offset;
    $('catalogSearchStatus').dataset.status = 'loading';
    $('catalogSearchStatus').textContent = 'Consultando el índice local…';
    try {
      const result = await this.runtime.catalogSearch(normalized, { limit: this.searchLimit, offset });
      if (version !== this.searchVersion) return { ...result, stale: true };
      this.lastResult = result;
      this.renderSearchResult(result);
      if (result.status === 'unique' && result.candidates.length === 1) await this.selectCanonical(result.candidates[0].canonicalId, true);
      return result;
    } catch (error) {
      if (version !== this.searchVersion) return null;
      $('catalogSearchStatus').dataset.status = 'not-found';
      $('catalogSearchStatus').textContent = `No se pudo completar la consulta local: ${error.message}`;
      throw error;
    }
  }

  renderSearchResult(result) {
    const results = $('catalogSearchResults');
    const sourceKinds = this.runtime.state.identity.header.sourceKinds;
    results.innerHTML = result.candidates.map((candidate, index) => {
      const entity = this.runtime.state.identity.entity(candidate.entity);
      const level = LEVELS[entity.level] ?? `Nivel ${entity.level}`;
      const parent = entity.parentId ? ` · progenitor ${entity.parentId}` : '';
      const sourceName = Object.keys(sourceKinds).find(key => sourceKinds[key] === entity.primarySource) ?? `DESCONOCIDA(${entity.primarySource})`;
      return `<button type="button" class="catalog-result" role="option" aria-selected="false" data-canonical="${esc(candidate.canonicalId)}" tabindex="${index === 0 ? 0 : -1}"><span class="catalog-result-id">${esc(candidate.canonicalId)}</span><span class="catalog-result-meta">${esc(level)} · fuente primaria ${sourceName}${esc(parent)}</span></button>`;
    }).join('');
    results.hidden = result.candidates.length === 0;
    $('catalogSearchInput').setAttribute('aria-expanded', String(!results.hidden));
    const status = $('catalogSearchStatus');
    status.dataset.status = result.status;
    if (result.status === 'not-found') status.textContent = 'not-found · Sin coincidencias en aliases, tipo o progenitor.';
    else if (result.status === 'unique') status.textContent = 'unique · Una entidad canónica; se abre una sola ficha.';
    else status.textContent = `ambiguous · ${result.totalCandidates.toLocaleString('es-ES')} coincidencias; mostradas ${result.offset + 1}–${result.offset + result.candidates.length}. No se elige una automáticamente.`;
    const paginated = result.totalCandidates > this.searchLimit;
    $('catalogSearchPagination').hidden = !paginated;
    if (paginated) {
      $('catalogSearchPrev').disabled = result.offset <= 0;
      $('catalogSearchNext').disabled = !result.hasMore;
      $('catalogSearchPage').textContent = `${result.offset + 1}–${result.offset + result.candidates.length} / ${result.totalCandidates.toLocaleString('es-ES')}`;
    }
  }

  navigateResults(event) {
    const current = event.target.closest('.catalog-result');
    if (!current) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); this.closeSearch(true); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const buttons = [...$('catalogSearchResults').querySelectorAll('.catalog-result')];
    let index = buttons.indexOf(current);
    if (event.key === 'ArrowDown') index = Math.min(buttons.length - 1, index + 1);
    if (event.key === 'ArrowUp') index = Math.max(0, index - 1);
    if (event.key === 'Home') index = 0;
    if (event.key === 'End') index = buttons.length - 1;
    buttons.forEach((button, buttonIndex) => { button.tabIndex = buttonIndex === index ? 0 : -1; });
    buttons[index]?.focus();
  }

  async selectCanonical(canonicalId, focus = false) {
    const version = ++this.state.selectionVersion;
    this.positionVersion++;
    this.state.selectedId = null;
    this.state.selectedCanonicalId = canonicalId;
    this.state.selectedEntity = null;
    this.state.catalogPosition = null;
    this.catalogLayer.clearFocus();
    this.scene.focusedId = null;
    this.scene.lastFocusPosition = null;
    this.scene.cameraTween = null;
    $('focusHint').hidden = true;
    $('focusHint').textContent = '';
    $('toast').classList.remove('show');
    $('toast').textContent = '';
    this.scene.setSelected(null);
    this.renderBodyList();
    this.closeSearch(false);
    this.renderLoading(canonicalId);
    const entity = await this.runtime.loadEntity(canonicalId);
    if (version !== this.state.selectionVersion) return { status: 'stale', canonicalId };
    if (entity.status !== 'unique') {
      this.renderUnavailable(entity);
      return entity;
    }
    this.state.selectedEntity = entity;
    this.renderInspector();
    if (entity.sbdb && !entity.levelA) await this.updatePosition();
    if (version !== this.state.selectionVersion) return { status: 'stale', canonicalId };
    this.renderInspector();
    if (focus) await this.focusSelection();
    if (window.innerWidth <= 850) {
      $('inspector').classList.add('open');
      $('catalog').classList.remove('open');
      this.syncPanels();
      $('objectName').focus({ preventScroll: true });
    }
    return {
      status: 'unique', canonicalId, entity, position: this.state.catalogPosition,
      visibleInLOD: this.state.catalogPosition?.visibleInLOD ?? null,
      canonicalEntityCount: 1, sourceRecordCount: entity.sources.length,
    };
  }

  renderLoading(canonicalId) {
    $('objectKind').textContent = 'CATÁLOGO';
    $('objectCode').textContent = canonicalId;
    $('objectName').textContent = 'Cargando entidad…';
    $('objectType').textContent = 'Lectura modular local, sin red';
    $('inspectorLive').textContent = 'CARGANDO ENTIDAD Y PROCEDENCIA LOCAL';
    $('focusButton').disabled = true;
    $('inspectorContent').innerHTML = '<p class="entity-loading">Cargando identidad, ficha y fuentes desde los paquetes locales…</p>';
  }

  renderUnavailable(entity) {
    $('objectKind').textContent = 'BÚSQUEDA NO RESUELTA';
    $('objectCode').textContent = entity.canonicalId;
    $('objectName').textContent = entity.status === 'ambiguous' ? 'Entidad ambigua' : 'Entidad no encontrada';
    $('objectType').textContent = `Estado ${entity.status}`;
    $('inspectorLive').textContent = 'ENTIDAD NO RESUELTA · SIN POSICIÓN CALCULADA';
    $('focusButton').disabled = true;
    $('inspectorContent').innerHTML = `<div class="notice entity-warning">Estado <strong>${esc(entity.status)}</strong>. No se seleccionó ninguna entidad ni se calculó una posición.</div>`;
  }

  async updatePosition() {
    const entity = this.state.selectedEntity;
    if (!entity?.sbdb || entity.levelA) return null;
    const canonicalId = entity.canonicalId;
    const version = ++this.positionVersion;
    const selectionVersion = this.state.selectionVersion;
    const info = await this.catalogLayer.positionForCanonical(canonicalId, this.state.jd);
    if (version !== this.positionVersion || selectionVersion !== this.state.selectionVersion || canonicalId !== this.state.selectedCanonicalId) return { ...info, stale: true };
    this.state.catalogPosition = info;
    this.renderInspector();
    return info;
  }

  onDateChange() {
    if (this.state.selectedEntity?.sbdb && !this.state.selectedEntity.levelA) this.updatePosition().catch(error => this.toast(`No se pudo actualizar la posición: ${error.message}`));
  }

  async focusSelection() {
    const entity = this.state.selectedEntity;
    if (!entity) return null;
    if (!entity.sbdb || entity.levelA) {
      const reason = positionReason(entity);
      this.toast(reason);
      return { canonicalId: entity.canonicalId, status: 'position-unavailable', position: null, reason };
    }
    const info = await this.catalogLayer.focusCanonical(entity.canonicalId, this.state.jd);
    this.state.catalogPosition = info;
    $('focusHint').hidden = false;
    $('focusHint').textContent = `SEGUIMIENTO / ${displayName(entity).toUpperCase()} · POSICIÓN CALCULADA POR MODELO`;
    this.renderInspector();
    return info;
  }

  renderInspector() {
    const entity = this.state.selectedEntity;
    if (!entity) return;
    const name = displayName(entity);
    const level = entity.smallBody?.level ? `Nivel ${entity.smallBody.level}` : LEVELS[entity.entity.level] ?? 'Catálogo';
    $('objectKind').textContent = entity.sourceTypes.join(' + ') || 'CATÁLOGO';
    $('objectCode').textContent = entity.canonicalId;
    $('objectName').textContent = name;
    $('objectType').textContent = `${level}${entity.entity.parentId ? ` · progenitor ${entity.entity.parentId}` : ''}`;
    document.querySelectorAll('.tab').forEach(tab => {
      const active = tab.dataset.tab === this.state.tab;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    $('inspectorContent').setAttribute('aria-labelledby', `tab-${this.state.tab}`);
    const position = this.state.catalogPosition;
    const focusable = Boolean(position?.position);
    $('focusButton').disabled = !focusable;
    $('focusButton').textContent = focusable ? 'Enfocar objeto' : entity.smallBody?.level === 'D' ? 'Sin órbita publicada' : 'Sin posición propagable';
    $('focusButton').title = focusable ? 'Encuadre de interfaz; no valida precisión física' : positionReason(entity);
    if (this.state.tab === 'overview') $('inspectorContent').innerHTML = this.overviewHTML(entity, name);
    else if (this.state.tab === 'physical') $('inspectorContent').innerHTML = this.physicalHTML(entity);
    else if (this.state.tab === 'orbit') $('inspectorContent').innerHTML = this.orbitHTML(entity);
    else $('inspectorContent').innerHTML = this.sourcesHTML(entity, name);
    this.updateLiveFields();
  }

  overviewHTML(entity, name) {
    const position = this.state.catalogPosition;
    const record = entity.sbdb?.record;
    const interstellar = record && INTERSTELLAR.has(Number(record.spkid));
    const positionCard = position?.position
      ? `<div class="live-card"><div class="live-card-label">POSICIÓN CALCULADA POR MODELO</div><div class="live-value">${Number(position.r).toPrecision(12)} <small>UA</small></div><div class="live-sub">Fecha de cálculo JD(TDB) ${position.calculationJD}; época de elementos ${record?.epoch ?? position.epoch}. ${position.visibleInLOD === false ? 'Fuera del LOD visible; cálculo bajo demanda.' : 'Incluida en el LOD visible.'}</div></div>`
      : `<div class="notice entity-warning"><strong>Sin posición inventada.</strong> ${esc(positionReason(entity))}</div>`;
    return `<p class="object-summary">${esc(name)} es una entidad canónica del snapshot local. Se conservan sus registros fuente, soluciones y desconocidos; no se añade geometría, radio, masa ni posición no publicada.</p>
      ${positionCard}
      <section class="info-section"><h3>Identidad y calidad</h3>${rows([
        ['ID canónico', entity.canonicalId], ['Progenitor', entity.entity.parentId], ['Nivel', entity.smallBody?.level ? `Nivel ${entity.smallBody.level}` : LEVELS[entity.entity.level]],
        ['Fuentes vinculadas', entity.sourceTypes.join(' + ')], ['SPK-ID', record?.spkid], ['Designación', record?.pdes || record?.full_name],
        ['Clase', record?.class], ['Solución orbital', record?.orbit_id], ['Código de condición', record?.condition_code],
        ['Arco de datos', record?.data_arc], ['Primera observación', record?.first_obs], ['Última observación', record?.last_obs],
        ['Calidad', entity.sbdb?.quality || entity.smallBody?.quality || entity.natural?.meanElements.warning || entity.shower?.solutionPolicy],
      ])}</section>
      ${record ? `<div class="notice"><strong>Modelo cónico de dos cuerpos.</strong> Elementos osculadores SBDB; posición calculada por modelo. La finitud y el encuadre no demuestran precisión ni trayectorias exactas hasta 2050.</div>` : ''}
      ${interstellar ? '<div class="notice entity-warning"><strong>Visitante interestelar.</strong> La solución JPL incluye parámetros no gravitacionales que el modelo de dos cuerpos no reproduce.</div>' : ''}`;
  }

  physicalHTML(entity) {
    const record = entity.sbdb?.record;
    const sections = [];
    if (record) sections.push(`<section class="info-section" style="margin-top:0"><h3>Física SBDB publicada</h3>${rows([
      ['Diámetro (km)', record.diameter], ['Incertidumbre de diámetro (km)', record.diameter_sigma], ['Extensión (km)', record.extent],
      ['GM (km³/s²)', record.GM], ['Densidad (g/cm³)', record.density], ['Rotación (h)', record.rot_per], ['Polo', record.pole],
      ['Albedo geométrico', record.albedo], ['Magnitud H', record.H], ['Parámetro G', record.G], ['Espectro B', record.spec_B], ['Espectro T', record.spec_T],
    ])}</section>`);
    if (entity.natural) {
      const physical = entity.natural.physical.records;
      sections.push(`<section class="info-section"><h3>Física JPL de satélites</h3>${physical.length ? physical.map((record, index) => `<h4>${text(record.satellite || `Registro ${index + 1}`)}</h4>${rows([
        ['GM', record.GM?.value?.text], ['σ GM', record.GM?.sigma?.text], ['Referencia GM', record.GM?.ref?.text],
        ['Radio medio', record.meanRadius?.value?.text], ['σ radio', record.meanRadius?.sigma?.text], ['Referencia radio', record.meanRadius?.ref?.text],
        ['Densidad media', record.meanDensity?.value?.text], ['σ densidad', record.meanDensity?.sigma?.text], ['Referencia densidad', record.meanDensity?.ref?.text],
      ])}`).join('') : '<p>No publicado en este snapshot.</p>'}</section>`);
    }
    if (entity.smallBody) {
      const physical = entity.smallBody.record?.phys_par;
      sections.push(`<section class="info-section"><h3>Parámetros físicos sb_sat</h3>${physical && Object.keys(physical).length ? rows(Object.entries(physical).map(([key, value]) => [key, value])) : '<p>No publicado en este snapshot.</p>'}</section>`);
    }
    if (!sections.length) sections.push('<p>No publicado en este snapshot. No se infieren radio, masa, densidad, albedo ni composición.</p>');
    return `${sections.join('')}<div class="notice">Los valores ausentes permanecen ausentes. Los lexemas, cotas y sigmas se muestran sin convertirlos en cero ni en mediciones exactas.</div>`;
  }

  orbitHTML(entity) {
    const record = entity.sbdb?.record;
    const sections = [];
    if (record) sections.push(`<section class="info-section" style="margin-top:0"><h3>Elementos osculadores SBDB</h3>${rows([
      ['Época (JD TDB)', record.epoch], ['Equinoccio', record.equinox], ['Excentricidad', record.e], ['Semieje mayor a (UA)', record.a],
      ['Perihelio q (UA)', record.q], ['Inclinación i (°)', record.i], ['Nodo Ω (°)', record.om], ['Argumento ω (°)', record.w],
      ['Anomalía media M (°)', record.ma], ['Perihelio tp (JD TDB)', record.tp], ['Movimiento medio n (°/día)', record.n],
      ['Período (días)', record.per], ['Afelio (UA)', record.ad], ['Fecha de solución', record.soln_date], ['Productor', record.producer],
      ['Observaciones usadas', record.n_obs_used], ['NEO', record.neo], ['PHA', record.pha],
    ])}</section><div class="notice">Posición calculada por modelo cónico de dos cuerpos. La época de elementos no se confunde con la fecha de cálculo ${this.state.jd}.</div>`);
    if (entity.natural) sections.push(this.naturalSolutionsHTML(entity));
    if (entity.smallBody) {
      const orbit = entity.smallBody.record?.orbit;
      sections.push(`<section class="info-section"><h3>Órbita sb_sat publicada</h3>${orbit && Object.keys(orbit).length ? rows(Object.entries(orbit).map(([key, value]) => [key, value])) : '<p>Sin órbita publicada.</p>'}</section><div class="notice entity-warning">${esc(positionReason(entity))}</div>`);
    }
    if (entity.shower) sections.push(this.showerSolutionsHTML(entity));
    if (!sections.length) sections.push('<p>Sin órbita publicada en este snapshot.</p>');
    return sections.join('');
  }

  naturalSolutionsHTML(entity) {
    const solutions = entity.natural.solutions;
    const selected = this.state.selectedSolutionByEntity[entity.canonicalId] ?? '';
    const solution = solutions.find(item => item.key === selected)?.record;
    return `<section class="info-section entity-solution"><h3>Soluciones de elementos medios</h3><label class="field-label" for="naturalSolutionSelector">Selecciona explícitamente una solución; ninguna está preseleccionada</label><div class="select-wrap"><select id="naturalSolutionSelector" data-solution-select><option value="">Selecciona una solución…</option>${solutions.map(item => `<option value="${esc(item.key)}" ${item.key === selected ? 'selected' : ''}>${esc(item.record.ephemeris)} · ${esc(item.record.epoch)}</option>`).join('')}</select></div>
      ${solution ? `<div class="entity-solution-detail">${rows([['Solución', solution.solutionId], ['Época TDB', solution.epoch], ['Efeméride', solution.ephemeris], ['Marco', solution.frame], ...solution.headers.map((header, index) => [header, solution.cells[index]])])}</div>` : '<p class="field-note">Sin solución seleccionada. No se calcula posición ni se escoge una época en silencio.</p>'}
      <div class="notice">${esc(entity.natural.meanElements.warning)}</div></section>`;
  }

  showerSolutionsHTML(entity) {
    const solutions = entity.shower.solutions;
    const selected = this.state.selectedSolutionByEntity[entity.canonicalId] ?? '';
    const solution = solutions.find(item => item.key === selected);
    const optionLabel = item => {
      const references = Array.isArray(item.record.References) ? item.record.References.filter(present) : [];
      return `${item.record.AdNo ?? item.key} · s=${item.record.s ?? '—'} · ${item.archiveMembership} · fila ${item.archiveRowIndex + 1} · registro ${item.record['sub.date'] ?? 'no publicado'} · época ${item.record.epoch ?? 'no publicada'} · referencia ${references[0] ?? 'no publicada'}`;
    };
    return `<section class="info-section entity-solution"><h3>Soluciones IAU MDC · lluvia/flujo</h3><label class="field-label" for="showerSolutionSelector">Selector obligatorio de solución</label><div class="select-wrap"><select id="showerSolutionSelector" data-solution-select><option value="">Selecciona una solución…</option>${solutions.map(item => `<option value="${esc(item.key)}" ${item.key === selected ? 'selected' : ''}>${esc(optionLabel(item))}</option>`).join('')}</select></div>
      ${solution ? `<div class="entity-solution-detail">${rows([['Clave de solución', solution.key], ['Membresía', solution.archiveMembership], ['Enlaces roster↔archivo', solution.links.length], ...Object.entries(solution.record).filter(([, value]) => typeof value !== 'object' || value === null).map(([key, value]) => [key, value])])}</div>` : '<p class="field-note">Ninguna solución preseleccionada. No se propaga una órbita ni se crean meteoroides individuales.</p>'}
      <div class="notice">${esc(entity.shower.solutionPolicy)}</div></section>`;
  }

  sourcesHTML(entity, name) {
    const sources = entitySources(entity);
    const coverage = interiorCoverageFor(entity.canonicalId), interiorSources = interiorSourcesFor(coverage);
    const snapshotDates = [...new Set(sources.map(source => source.snapshotDateUTC).filter(present))];
    const snapshotNotice = snapshotDates.length ? `Snapshot${snapshotDates.length > 1 ? 's' : ''}: ${snapshotDates.join(', ')}.` : 'Snapshot y procedencia conservados en los paquetes locales.';
    const interiorHTML = coverage ? `<section class="info-section"><h3>Cobertura de capas internas</h3><div class="notice">${esc(noInteriorTextFor(entity.canonicalId))}</div>${interiorSources.map((source, index) => `<a class="source-item interior-source" href="${esc(source.url)}" target="_blank" rel="noopener noreferrer"><span class="source-number">[I${index + 1}] ${esc(source.publisher)}</span><h4>${esc(source.title)}</h4><p>${esc(source.locator)}</p>${source.doi ? `<p>DOI: ${esc(source.doi)}</p>` : ''}<p>Consulta: ${esc(source.consultedAt)} · Snapshot: ${esc(source.snapshotStatus)}</p><p>Licencia: ${esc(source.license ?? 'no declarada en este registro')}. ${esc(source.licenseNote)}</p><span class="source-url">${esc(source.url)}</span>${source.snapshotSHA256 ? `<span class="source-hash">Snapshot SHA-256: ${esc(source.snapshotSHA256)}</span>` : ''}</a>`).join('')}</section>` : '';
    return `<p class="source-intro">Fuentes locales de ${esc(name)}. Los enlaces documentales solo requieren red si el usuario decide abrirlos.</p>
      ${sources.length ? sources.map((source, index) => `<a class="source-item" href="${esc(source.url)}" target="_blank" rel="noopener noreferrer"><span class="source-number">[${index + 1}] Fuente oficial</span><h4>${esc(source.title)}</h4><p>${esc(source.note)}</p><span class="source-url">${esc(source.url)}</span>${source.sha256 ? `<span class="source-hash">${esc(source.sha256Label ?? 'SHA-256')} ${esc(source.sha256)}</span>` : ''}${source.packageSHA256 ? `<span class="source-hash">Paquete ${esc(source.packageId)} SHA-256 ${esc(source.packageSHA256)}</span>` : ''}</a>`).join('') : '<p>No hay una fuente auxiliar adicional; la ficha Nivel A conserva sus fuentes curadas.</p>'}
      ${interiorHTML}
      <div class="notice">${esc(snapshotNotice)} Los datos desconocidos se muestran como «No publicado en este snapshot». El hash del manifiesto snapshot y el hash del contenedor del paquete son procedencias distintas; ninguno se presenta como hash de una respuesta JSON individual.</div>`;
  }

  updateLiveFields() {
    const entity = this.state.selectedEntity;
    if (!entity) return;
    const position = this.state.catalogPosition;
    $('distanceReadout').textContent = position?.position
      ? `${Number(position.r).toPrecision(10)} UA · ${displayName(entity).toUpperCase()} · POSICIÓN CALCULADA POR MODELO`
      : `${entity.smallBody?.level === 'D' ? 'SIN ÓRBITA PUBLICADA' : 'SIN POSICIÓN PROPAGADA'} · ${displayName(entity).toUpperCase()}`;
    $('inspectorLive').textContent = position?.position
      ? 'MODELO CÓNICO DE DOS CUERPOS · POSICIÓN CALCULADA; NO EFEMÉRIDE EXACTA'
      : entity.smallBody?.level === 'D'
        ? 'NIVEL D · SIN ÓRBITA PUBLICADA · SIN POSICIÓN ARTIFICIAL'
        : entity.shower
          ? 'LLUVIA/FLUJO IAU MDC · SIN POSICIÓN PROPAGADA'
          : entity.natural
            ? 'ELEMENTOS MEDIOS JPL · NO PROPAGADOS COMO EFEMÉRIDES DE PRECISIÓN'
            : entity.smallBody
              ? 'SATÉLITE DE CUERPO MENOR · POSICIÓN NO PROPAGADA'
              : 'POSICIÓN NO DISPONIBLE EN ESTE RUNTIME';
  }
}

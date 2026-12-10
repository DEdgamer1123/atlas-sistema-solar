import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { smallBodyState } from './small-body.js';
import {
  PHASE2_EXPECTED as EXPECTED, cometAliases, distance, hashFile, hasValue, normalizeIdentity,
  orderedPages, parseHorizonsStates, parseSatelliteMeanElements, readDailyComets,
  readDailyNumbered, readDailyUnnumbered, readJSON, rowRecord,
} from './phase2-evidence-lib.mjs';
import { codeInventoryPaths } from './phase2b-code-lib.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const phase2 = path.join(root, 'data/phase2');
const phase2b = path.join(root, 'data/phase2b');
const rawDir = path.join(phase2, 'raw');
const started = performance.now();

async function verifyInventory() {
  const inventoryPath = path.join(phase2b, 'evidence-inventory-v1.json');
  const inventoryBytes = await readFile(inventoryPath);
  const sidecar = (await readFile(path.join(phase2b, 'evidence-inventory-v1.sha256'), 'utf8')).trim();
  const inventoryHash = createHash('sha256').update(inventoryBytes).digest('hex');
  assert(sidecar.startsWith(inventoryHash), 'El hash publicado del inventario no coincide');
  const inventory = JSON.parse(inventoryBytes.toString('utf8'));
  assert.equal(inventory.schema, 'atlas-phase2b-evidence-inventory/v1');
  assert.equal(inventory.fileCount, EXPECTED.pages + 73);
  assert.equal(inventory.files.length, 233);
  assert.equal(new Set(inventory.files.map(record => record.path)).size, 233);
  assert(!inventory.files.some(record => record.path.includes('phase2b') || record.path.includes('..')));
  for (const record of inventory.files) {
    const file = path.join(root, record.path);
    const info = await stat(file);
    assert.equal(info.size, record.bytes, `Tamaño: ${record.path}`);
    assert.equal(await hashFile(file), record.sha256, `SHA-256: ${record.path}`);
  }
  const immutableReport = inventory.associatedReports.find(record => record.path === 'research/phase2/INFORME_FASE_2A.md');
  assert(immutableReport, 'Falta INFORME_FASE_2A.md en el inventario asociado');
  assert.equal(await hashFile(path.join(root, immutableReport.path)), immutableReport.sha256, 'INFORME_FASE_2A.md fue alterado');
  const pluto = inventory.files.find(record => record.path === 'data/phase2/horizons/20134340.json');
  assert.equal(pluto?.role, 'diagnostic-only');
  assert.equal(inventory.plutoDiagnostic?.finalReference, 'data/phase2/derived/pluto-cspice-reference.json');
  return { files: inventory.files.length, inventorySHA256: inventoryHash, immutableAssociatedReport: immutableReport.path };
}

async function verifyCodeInventory() {
  const inventory = await readJSON(path.join(phase2b, 'code-inventory-v1.json'));
  assert.equal(inventory.schema, 'atlas-phase2b-code-inventory/v1');
  const expectedPaths = await codeInventoryPaths(root);
  assert.deepEqual(inventory.files.map(record => record.path), expectedPaths, 'El inventario de código está desactualizado');
  for (const record of inventory.files) {
    const file = path.join(root, record.path);
    assert.equal((await stat(file)).size, record.bytes, `Tamaño código: ${record.path}`);
    assert.equal(await hashFile(file), record.sha256, `SHA-256 código: ${record.path}`);
  }
  return { files: inventory.files.length, separateFromImmutableData: true };
}

async function verifyLegacyManifest(manifest) {
  const legacy = await readJSON(path.join(phase2, 'SHA256SUMS.json'));
  for (const [file, record] of Object.entries(legacy.rawStaticSources)) {
    const target = path.join(rawDir, file);
    assert.equal((await stat(target)).size, record.bytes, `Tamaño legacy ${file}`);
    assert.equal(await hashFile(target), record.sha256, `Hash legacy ${file}`);
  }
  for (const [file, record] of Object.entries(legacy.sbdbPages)) {
    const target = path.join(phase2, file);
    assert.equal((await stat(target)).size, record.bytes, `Tamaño legacy ${file}`);
    assert.equal(await hashFile(target), record.sha256, `Hash legacy ${file}`);
  }
  for (const key of ['semanticReconciliation', 'sourceAudit', 'horizonsValidation']) {
    const control = manifest.control[key];
    assert(control?.sha256, `Falta control ${key}`);
    assert.equal(await hashFile(path.join(phase2, control.file)), control.sha256, `Enlace de manifiesto ${key}`);
  }
  return { rawStaticSources: 13, sbdbPages: 160, volatileLegacyCodeExcluded: true, volatileLegacyReportsExcluded: ['snapshot-v1.json', 'horizons-validation-v1.json', 'research/phase2/*'] };
}

async function verifyCatalog(manifest, reconciliation) {
  const [numbered, unnumbered, comets] = await Promise.all([
    readDailyNumbered(rawDir), readDailyUnnumbered(rawDir), readDailyComets(rawDir),
  ]);
  const dailyRows = { an: numbered.size, au: unnumbered.size, comets: comets.size };
  assert.deepEqual(dailyRows, EXPECTED.dailyRows);
  const remaining = { an: numbered, au: unnumbered, comets };
  const apiCounts = { an: 0, au: 0, cn: 0, cu: 0 };
  const matched = { an: 0, au: 0, comets: 0 };
  const branchCounts = { elliptic: 0, parabolic: 0, hyperbolic: 0, invalidEccentricity: 0 };
  const missingOrbitFields = { epoch: 0, e: 0, q: 0, i: 0, om: 0, w: 0, maAndTp: 0, aAndQ: 0 };
  const missingFields = Object.fromEntries([...manifest.api.fields, 'ma'].map(field => [field, 0]));
  const physicalPresence = { diameter: 0, extent: 0, GM: 0, density: 0, rot_per: 0, pole: 0, albedo: 0, H: 0 };
  const categories = { TNO: 0, NEO: 0, PHA: 0 };
  const unmatchedAPI = [];
  const primaryOwners = new Map();
  const special = { interstellar: {}, dwarfPlanets: {} };
  const identityHash = createHash('sha256');
  const pages = orderedPages(manifest);
  assert.equal(pages.length, EXPECTED.pages);
  let rows = 0;
  let previous = null;
  for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
    const pageRecord = pages[pageIndex];
    assert.equal(pageRecord.offset, pageIndex * EXPECTED.pageSize);
    const file = path.join(phase2, pageRecord.file);
    const bytes = await readFile(file);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), pageRecord.sha256, `Hash página ${pageRecord.file}`);
    assert.equal(bytes.length, pageRecord.bytes, `Tamaño página ${pageRecord.file}`);
    const page = JSON.parse(bytes.toString('utf8'));
    assert.equal(page.signature?.version, '1.0');
    assert.equal(page.count, EXPECTED.rows);
    assert.deepEqual(page.fields, manifest.api.fields);
    assert.equal(page.data.length, pageRecord.rows);
    assert.equal(page.data.length, pageIndex === pages.length - 1 ? EXPECTED.finalPageRows : EXPECTED.pageSize);
    assert.equal(pageRecord.firstSPKID, page.data[0][0]);
    assert.equal(pageRecord.lastSPKID, page.data.at(-1)[0]);
    for (const row of page.data) {
      assert.equal(row.length, page.fields.length);
      const record = rowRecord(page.fields, row);
      const spkid = Number(record.spkid);
      assert(Number.isSafeInteger(spkid) && spkid > 0);
      if (previous !== null) assert(spkid > previous, `SPK-ID duplicado/desordenado ${spkid}`);
      previous = spkid;
      rows++;
      const kind = record.kind;
      assert(kind in apiCounts, `Tipo desconocido ${kind}`);
      apiCounts[kind]++;
      const fullName = String(record.full_name).trim();
      const primary = record.pdes;
      const primaryKey = kind === 'an' || kind === 'au' ? `${kind}\0${normalizeIdentity(primary)}` : `${kind}\0${normalizeIdentity(fullName)}`;
      if (primaryOwners.has(primaryKey)) throw new Error(`Clave primaria API duplicada: ${primaryKey} (${primaryOwners.get(primaryKey)}, ${spkid})`);
      primaryOwners.set(primaryKey, spkid);
      const aliases = kind === 'an' ? [normalizeIdentity(primary)] : kind === 'au'
        ? [normalizeIdentity(primary), ...((record.prefix === 'A' || fullName.includes('A/')) ? [`A/${normalizeIdentity(primary)}`] : [])]
        : cometAliases(fullName, primary, record.name);
      const group = kind === 'an' || kind === 'au' ? kind : 'comets';
      const matchedKey = aliases.find(alias => remaining[group].has(alias));
      if (matchedKey === undefined) unmatchedAPI.push({ spkid, kind, fullName, pdes: primary, aliases });
      else { remaining[group].delete(matchedKey); matched[group]++; }
      identityHash.update(`${spkid}\0${kind}\0${primary}\0${fullName}\n`);
      const e = Number(record.e);
      if (!Number.isFinite(e) || e < 0) branchCounts.invalidEccentricity++;
      else if (e < 1) branchCounts.elliptic++;
      else if (e === 1) branchCounts.parabolic++;
      else branchCounts.hyperbolic++;
      for (const field of ['epoch', 'e', 'q', 'i', 'om', 'w']) if (!hasValue(record[field])) missingOrbitFields[field]++;
      if (!hasValue(record.ma) && !hasValue(record.tp)) missingOrbitFields.maAndTp++;
      if (!hasValue(record.a) && !hasValue(record.q)) missingOrbitFields.aAndQ++;
      for (const field of Object.keys(missingFields)) if (!hasValue(record[field])) missingFields[field]++;
      for (const field of Object.keys(physicalPresence)) if (hasValue(record[field])) physicalPresence[field]++;
      if (record.class === 'TNO') categories.TNO++;
      if (record.neo === 'Y' || record.neo === true) categories.NEO++;
      if (record.pha === 'Y' || record.pha === true) categories.PHA++;
      const interstellarIDs = { 50788063: '1I', 1003639: '2I', 1004083: '3I' };
      if (interstellarIDs[spkid]) special.interstellar[`${interstellarIDs[spkid]} · ${fullName}`] = record;
      if (/\b(Ceres|Pluto|Haumea|Makemake|Eris)\b/i.test(fullName)) special.dwarfPlanets[fullName] = record;
    }
  }
  assert.equal(rows, EXPECTED.rows);
  assert.deepEqual(apiCounts, EXPECTED.apiCounts);
  assert.deepEqual(branchCounts, EXPECTED.branchCounts);
  assert.deepEqual(categories, { TNO: EXPECTED.TNO, NEO: EXPECTED.NEO, PHA: EXPECTED.PHA });
  assert.equal(unmatchedAPI.length, EXPECTED.unmatchedAPI);
  assert(unmatchedAPI.every(record => record.kind === 'au'));
  const missingDaily = Object.fromEntries(Object.entries(remaining).map(([group, map]) => [group, [...map.values()]]));
  const missingDailyCounts = Object.fromEntries(Object.entries(missingDaily).map(([group, values]) => [group, values.length]));
  assert.deepEqual(missingDailyCounts, { an: 0, au: 0, comets: 0 });
  const expectedDailyDrift = { an: 0, au: EXPECTED.unmatchedAPI, comets: 0 };
  const computed = {
    dailyRows, apiCounts, totalAPIRows: rows, matched,
    dailyCountDrift: expectedDailyDrift, missingDailyCounts,
    unmatchedAPICount: unmatchedAPI.length, apiOnlyCounts: { au: unmatchedAPI.length },
    resolvedAPISuperset: true, branchCounts, missingOrbitFields, physicalPresence,
  };
  for (const [key, value] of Object.entries(computed)) assert.deepEqual(reconciliation[key], value, `Reconciliación ${key}`);
  assert.equal(reconciliation.pass, true);
  assert.equal(reconciliation.snapshotSHA256Basis.identityHash, identityHash.digest('hex'));
  assert.deepEqual(await readJSON(path.join(phase2, reconciliation.details.unmatchedAPI)), unmatchedAPI);
  assert.deepEqual(await readJSON(path.join(phase2, reconciliation.details.missingDaily)), missingDaily);
  assert.deepEqual(await readJSON(path.join(phase2, reconciliation.details.specialObjects)), special);
  assert.equal(missingFields.name, 1562704);
  assert.equal(missingFields.diameter, 1453629);
  assert.equal(missingFields.GM, 1593299);
  assert.equal(missingFields.albedo, 1454836);
  assert.equal(missingFields.H, 4596);
  for (const field of ['epoch', 'e', 'q', 'i', 'om', 'w', 'tp']) assert.equal(missingFields[field], 0, `Ausentes ${field}`);
  for (const field of ['a', 'n']) assert.equal(missingFields[field], 1763, `Ausentes ${field}`);
  assert.equal(missingFields.ma, 1764);
  return { rows, pages: pages.length, apiCounts, branchCounts, categories, matched, unmatchedAPI: unmatchedAPI.length, missingDailyCounts, missingFields, physicalPresence, identitySHA256: reconciliation.snapshotSHA256Basis.identityHash, duplicatePrimaryKeys: 0 };
}

async function verifySourceAudit(sourceAudit, reconciliation) {
  const satellites = parseSatelliteMeanElements(await readFile(path.join(rawDir, 'satellite-mean-elements.html'), 'utf8'));
  const byPlanet = {};
  const codeCounts = {};
  for (const row of satellites.rows) {
    byPlanet[row.planet] = (byPlanet[row.planet] ?? 0) + 1;
    const key = `${row.planet}:${row.code}`;
    codeCounts[key] = (codeCounts[key] ?? 0) + 1;
  }
  const duplicateCodes = Object.entries(codeCounts).filter(([, count]) => count > 1);
  const compositeKeys = new Set(satellites.rows.map(row => `${row.planet}|${row.code}|${row.ephemeris}|${row.epoch}`));
  const naturalSatellites = {
    rows: satellites.rows.length, uniquePlanetCodes: Object.keys(codeCounts).length, byPlanet,
    duplicateCodes: duplicateCodes.map(([key]) => key),
    duplicatePolicy: 'No se deduplica Puck: las soluciones URA182 y URA184 tienen épocas distintas y se conservan ambas.',
    compositeUniqueKeys: compositeKeys.size,
    ephemerisWarning: 'JPL: elementos medios de elipses precesantes; no destinados al cálculo de efemérides de precisión.',
    tables: satellites.tables.map(({ headers, ...table }) => table),
  };
  assert.deepEqual(sourceAudit.naturalSatellites, naturalSatellites);
  assert.equal(naturalSatellites.rows, 461);
  assert.equal(naturalSatellites.uniquePlanetCodes, 460);
  assert.deepEqual(naturalSatellites.duplicateCodes, ['Uranus:715']);
  const puck = satellites.rows.filter(row => row.planet === 'Uranus' && row.code === '715');
  assert.deepEqual(puck.map(row => row.ephemeris).sort(), ['URA182', 'URA184']);

  const smallSats = await readJSON(path.join(rawDir, 'small-body-satellites.json'));
  const confirmed = {};
  for (const row of smallSats.data) confirmed[row.sat.confirmed] = (confirmed[row.sat.confirmed] ?? 0) + 1;
  const withOrbit = smallSats.data.filter(row => row.orbit && Object.values(row.orbit).some(value => value !== null));
  const withPhys = smallSats.data.filter(row => row.phys_par && Object.values(row.phys_par).some(value => value !== null));
  const smallBodySatellites = {
    rows: smallSats.data.length, confirmed, withOrbitData: withOrbit.length,
    withoutOrbitData: smallSats.data.length - withOrbit.length, withPhysicalParameters: withPhys.length,
    distinctPrimaryDesignations: new Set(smallSats.data.map(row => `${row.sat.kind}:${row.sat.pdes}`)).size,
    warning: 'Los registros sin órbita permanecen en Nivel D; a/q están en km y per en horas en sb_sat.api.',
  };
  assert.deepEqual(sourceAudit.smallBodySatellites, smallBodySatellites);
  assert.deepEqual({ rows: smallSats.data.length, confirmed, withOrbit: withOrbit.length, withoutOrbit: smallSats.data.length - withOrbit.length }, { rows: 537, confirmed: { Y: 499, N: 38 }, withOrbit: 88, withoutOrbit: 449 });

  const full = await readJSON(path.join(rawDir, 'iau-mdc-streamfulldata.json'));
  const established = await readJSON(path.join(rawDir, 'iau-mdc-streamestablisheddata.json'));
  const working = await readJSON(path.join(rawDir, 'iau-mdc-streamworkingdata.json'));
  for (const dataset of [full, established, working]) {
    assert.equal(dataset.source, 'IAU Meteor Data Center');
    assert.equal(dataset.version, '2026-11-23');
    assert.equal(dataset.count, dataset.data.length);
  }
  const showerKey = row => `${row.IAUNo}|${row.Name}|${row.ProvName}`;
  const activeRoster = [...established.data, ...working.data];
  assert.equal(new Set(activeRoster.map(showerKey)).size, 947);
  const fullByKey = new Map(full.data.map(row => [showerKey(row), row]));
  const missingRosterInFull = activeRoster.filter(row => !fullByKey.has(showerKey(row))).map(showerKey);
  const activeKeySet = new Set(activeRoster.map(showerKey));
  const fullActive = full.data.filter(row => activeKeySet.has(showerKey(row)));
  const solutionCount = rows => rows.reduce((sum, row) => sum + (row.solution?.length ?? 0), 0);
  const activeSolutions = fullActive.flatMap(row => row.solution.map(solution => ({ shower: showerKey(row), ...solution })));
  const orbitalSolutions = activeSolutions.filter(solution => ['a', 'q', 'e', 'peri', 'node', 'inc'].every(field => solution[field] !== null));
  const meteorShowers = {
    roster: { established: established.data.length, working: working.data.length, total: activeRoster.length },
    fullArchiveRows: full.data.length, fullRowsOutsideActiveRoster: full.data.length - fullActive.length,
    solutions: { establishedPlusWorking: solutionCount(activeRoster), fullArchive: solutionCount(full.data), activeRosterInFullArchive: activeSolutions.length, withPublishedOrbitalElements: orbitalSolutions.length },
    missingRosterInFull, version: full.version,
    note: 'Working y established no son equivalentes. Se conserva el archivo completo y sus flags; no se inventa época ni se elige una única órbita por lluvia.',
  };
  assert.deepEqual(sourceAudit.meteorShowers, meteorShowers);
  assert.deepEqual(meteorShowers.roster, { established: 172, working: 775, total: 947 });
  assert.deepEqual(meteorShowers.solutions, { establishedPlusWorking: 1952, fullArchive: 2199, activeRosterInFullArchive: 2047, withPublishedOrbitalElements: 1578 });

  const interstellar = {};
  for (const [id, spkid] of Object.entries({ '1i': '50788063', '2i': '1003639', '3i': '1004083' })) {
    const record = await readJSON(path.join(rawDir, `sbdb-${id}.json`));
    const elements = Object.fromEntries(record.orbit.elements.map(element => [element.name, element.value]));
    const pass = record.signature?.version === '1.3' && record.object.spkid === spkid && Number(elements.e) > 1 && record.orbit.model_pars.length > 0;
    interstellar[id.toUpperCase()] = {
      spkid, fullname: record.object.fullname, orbitID: record.orbit.orbit_id, epochJDTDB: record.orbit.epoch,
      eccentricity: elements.e, semimajorAxisAU: elements.a, perihelionAU: elements.q,
      modelParameterNames: record.orbit.model_pars.map(parameter => parameter.name),
      nonGravitationalWarning: 'La solución JPL incluye parámetros no gravitacionales. Un propagador kepleriano de dos cuerpos no reproduce esa solución completa.', pass,
    };
  }
  assert.deepEqual(sourceAudit.interstellar, interstellar);
  assert(Object.values(interstellar).every(record => record.pass));
  const dailyManifest = await readJSON(path.join(rawDir, 'elem_files.json'));
  const dailyCounts = Object.fromEntries(dailyManifest.list.map(item => [item.name, Number(item.count)]));
  assert.deepEqual(sourceAudit.dailyManifest, { updated: dailyManifest.updated, counts: dailyCounts });
  assert.equal(dailyCounts['Numbered Asteroids'], reconciliation.dailyRows.an);
  assert.equal(dailyCounts['Unnumbered Asteroids'], reconciliation.dailyRows.au);
  assert.equal(dailyCounts.Comets, reconciliation.dailyRows.comets);
  assert(Object.values(sourceAudit.checks).every(Boolean));
  assert.equal(sourceAudit.pass, true);
  return { naturalSatellites: { rows: 461, uniqueCodes: 460, puckSolutions: 2 }, smallBodySatellites, meteorShowers, interstellar: Object.keys(interstellar), dailyManifest: dailyCounts };
}

async function verifyHorizons(validation) {
  assert.equal(validation.offlineReplay, true);
  assert.deepEqual(validation.thresholds, { epochPositionAU: 1e-6, epochVelocityAUDay: 1e-8, finiteAtEpochPlus30Days: true });
  assert.equal(validation.results.length, 48);
  assert.equal(validation.sampling.selectedUniqueObjects, 48);
  const v2Bytes = await readFile(path.join(phase2b, 'horizons-validation-v2.json'));
  const v2Hash = createHash('sha256').update(v2Bytes).digest('hex');
  const v2Sidecar = await readFile(path.join(phase2b, 'horizons-validation-v2.sha256'), 'utf8');
  assert(v2Sidecar.startsWith(v2Hash), 'Hash lateral Horizons v2');
  const v2 = JSON.parse(v2Bytes.toString('utf8'));
  assert.equal(v2.schema, 'atlas-phase2b-horizons-validation/v2');
  assert.equal(v2.offlineReplay, true);
  assert.equal(v2.smallBodySHA256, await hashFile(path.join(root, 'src/small-body.js')));
  assert.deepEqual(v2.thresholds, validation.thresholds);
  assert.equal(v2.results.length, 48);
  const v2BySPKID = new Map(v2.results.map(sample => [sample.spkid, sample]));
  const referenceFiles = new Set();
  let legacyMaxEpochPositionAU = 0;
  let legacyMaxEpochVelocityAUDay = 0;
  let legacyMaxPlus30PositionDeltaAU = 0;
  let maxEpochPositionAU = 0;
  let maxEpochVelocityAUDay = 0;
  let maxPlus30PositionDeltaAU = 0;
  for (const sample of validation.results) {
    const current = v2BySPKID.get(sample.spkid);
    assert(current, `Falta muestra Horizons v2 ${sample.spkid}`);
    const invariantKeys = Object.keys(sample).filter(key => !['epochErrors', 'twoBodyMinusHorizonsAtEpochPlus30Days', 'pass'].includes(key));
    for (const key of invariantKeys) assert.deepEqual(current[key], sample[key], `Muestra v2 ${sample.spkid}: ${key}`);
    const file = path.join(phase2, sample.responseFile);
    referenceFiles.add(sample.responseFile);
    assert.equal(await hashFile(file), sample.responseSHA256, `Hash referencia ${sample.spkid}`);
    const payload = await readJSON(file);
    const pluto = sample.spkid === 20134340;
    const states = pluto ? payload.states : parseHorizonsStates(payload.result);
    assert.equal(states.length, 2);
    assert.deepEqual(states, sample.horizonsStates);
    if (pluto) {
      assert.equal(payload.signature.version, 'CSPICE_N0067');
      assert.match(sample.referenceMode, /CSPICE_N0067/);
      assert.notEqual(sample.responseFile, 'horizons/20134340.json');
    } else assert.equal(sample.referenceMode, 'Horizons current catalog solution');
    const epoch = Number(sample.sbdbElements.epoch);
    const own = smallBodyState(sample.sbdbElements, epoch);
    const later = smallBodyState(sample.sbdbElements, epoch + 30);
    const positionAU = distance(own.position, states[0].position);
    const velocityAUDay = distance(own.velocity, states[0].velocity);
    const plus30AU = distance(later.position, states[1].position);
    const plus30VelocityAUDay = distance(later.velocity, states[1].velocity);
    // La evidencia 2A conserva sus valores originales. La corregida v2 se compara
    // exactamente con una recomputación independiente, sin ampliar tolerancias.
    assert.equal(positionAU, current.epochErrors.positionAU);
    assert.equal(velocityAUDay, current.epochErrors.velocityAUDay);
    assert.equal(plus30AU, current.twoBodyMinusHorizonsAtEpochPlus30Days.positionAU);
    assert.equal(plus30VelocityAUDay, current.twoBodyMinusHorizonsAtEpochPlus30Days.velocityAUDay);
    assert(positionAU <= validation.thresholds.epochPositionAU);
    assert(velocityAUDay <= validation.thresholds.epochVelocityAUDay);
    assert([...later.position, ...later.velocity, ...states[1].position, ...states[1].velocity].every(Number.isFinite));
    assert(Math.abs(states[0].jd - epoch) < 1e-7 && Math.abs(states[1].jd - epoch - 30) < 1e-7);
    assert.equal(sample.pass, true);
    assert.equal(current.pass, true);
    legacyMaxEpochPositionAU = Math.max(legacyMaxEpochPositionAU, sample.epochErrors.positionAU);
    legacyMaxEpochVelocityAUDay = Math.max(legacyMaxEpochVelocityAUDay, sample.epochErrors.velocityAUDay);
    legacyMaxPlus30PositionDeltaAU = Math.max(legacyMaxPlus30PositionDeltaAU, sample.twoBodyMinusHorizonsAtEpochPlus30Days.positionAU);
    maxEpochPositionAU = Math.max(maxEpochPositionAU, positionAU);
    maxEpochVelocityAUDay = Math.max(maxEpochVelocityAUDay, velocityAUDay);
    maxPlus30PositionDeltaAU = Math.max(maxPlus30PositionDeltaAU, plus30AU);
  }
  assert.equal(referenceFiles.size, 48);
  for (const [report, maxima] of [
    [validation, [legacyMaxEpochPositionAU, legacyMaxEpochVelocityAUDay, legacyMaxPlus30PositionDeltaAU]],
    [v2, [maxEpochPositionAU, maxEpochVelocityAUDay, maxPlus30PositionDeltaAU]],
  ]) {
    assert.equal(report.summary.total, 48);
    assert.equal(report.summary.passed, 48);
    assert.equal(report.summary.failed, 0);
    assert.equal(report.summary.maxEpochPositionAU, maxima[0]);
    assert.equal(report.summary.maxEpochVelocityAUDay, maxima[1]);
    assert.equal(report.summary.maxPlus30PositionDeltaAU, maxima[2]);
    assert.equal(report.summary.maxEpochPositionKM, maxima[0] * 149597870.7);
    assert.equal(report.pass, true);
  }
  const diagnostic = await readFile(path.join(phase2, 'horizons/20134340.json'), 'utf8');
  assert.match(diagnostic, /\{source: plu060_merged\}/);
  assert(!referenceFiles.has('horizons/20134340.json'));
  return { samples: 48, referenceHashes: referenceFiles.size, rawHorizonsResponses: 48, plutoDiagnosticExcluded: true, v2SHA256: v2Hash, maxEpochPositionAU, maxEpochVelocityAUDay, maxPlus30PositionDeltaAU };
}

async function verifyPhase2BArtifacts() {
  const readHashed = async (stem) => {
    const bytes = await readFile(path.join(phase2b, `${stem}.json`));
    const hash = createHash('sha256').update(bytes).digest('hex');
    const sidecar = await readFile(path.join(phase2b, `${stem}.sha256`), 'utf8');
    assert(sidecar.startsWith(hash), `Hash lateral ${stem}`);
    return { value: JSON.parse(bytes.toString('utf8')), hash };
  };
  const massive = await readHashed('catalog-propagation-v2');
  assert.equal(massive.value.rows, EXPECTED.rows);
  assert.equal(massive.value.evaluations, EXPECTED.rows * 4);
  assert.equal(massive.value.pass, true);
  assert.equal(massive.value.input.smallBodySHA256, await hashFile(path.join(root, 'src/small-body.js')));
  assert(Object.values(massive.value.dates).every(date => date.finite === EXPECTED.rows && date.nonFinite === 0 && date.exceptions === 0));
  assert.equal(massive.value.dates['own-epoch'].maxDistanceAU, 159.79094553547404);
  assert.equal(massive.value.nearParabolicReference.distanceAU, 4.308123445440972);
  assert.equal(massive.value.nearParabolicIndependentComparison.pass, true);
  assert.equal(massive.value.nearParabolicIndependentComparison.positionToleranceAU, 2e-12);
  assert.equal(massive.value.nearParabolicIndependentComparison.distanceToleranceAU, 2e-12);
  const nearParabolic = await readHashed('near-parabolic-mpmath-v1');
  assert.equal(massive.value.nearParabolicIndependentComparison.mpmathSHA256, nearParabolic.hash);
  assert.equal(nearParabolic.value.schema, 'atlas-near-parabolic-independent-mpmath/v1');
  assert.equal(nearParabolic.value.source.spkid, 1000566);
  assert.equal(nearParabolic.value.javascriptSolverUsed, false);
  assert.equal(nearParabolic.value.pass, true);
  assert(nearParabolic.value.errors.maxPositionComponentAU <= nearParabolic.value.reference.positionToleranceAU);
  assert(nearParabolic.value.errors.distanceAU <= nearParabolic.value.reference.distanceToleranceAU);
  const crosswalk = await readHashed('identity-crosswalk-v1');
  assert.equal(crosswalk.value.coverage.sbdbRecords, EXPECTED.rows);
  assert.equal(crosswalk.value.coverage.canonicalEntitiesIncludingShowerFlows, 1595397);
  assert.equal(crosswalk.value.coverage.duplicateOrOverlapRows, 14);
  assert.equal(crosswalk.value.entities.filter(entity => entity.canonicalId === 'natural-satellite:Uranus:715').length, 1);
  assert.equal(crosswalk.value.entities.find(entity => entity.canonicalId === 'natural-satellite:Uranus:715').meanOrbitSolutions.length, 2);
  const roundtrip = await readHashed('catalog-roundtrip-v1');
  assert.equal(roundtrip.value.rows, EXPECTED.rows);
  assert.equal(roundtrip.value.cellsChecked, EXPECTED.rows * 43);
  assert.equal(roundtrip.value.pass, true);
  const generated = path.join(root, 'research/phase2b1-prototype/generated');
  const container = await readJSON(path.join(generated, 'catalog-container-manifest.json'));
  assert.equal(container.rowCount, EXPECTED.rows);
  assert.equal(container.sha256, roundtrip.value.containerSHA256);
  assert.equal(await hashFile(path.join(generated, 'catalog.atlasbin')), container.sha256);
  const chunks = await readJSON(path.join(generated, 'chunk-manifest.json'));
  assert.equal(chunks.totalBinaryBytes, container.bytes);
  assert.equal(chunks.chunkCount, chunks.chunks.length);
  assert.equal(chunks.chunkEncoding, 'gzip-base64');
  for (const chunk of chunks.chunks) {
    const file = path.join(generated, chunk.file);
    assert.equal((await stat(file)).size, chunk.scriptBytes);
    assert.equal(await hashFile(file), chunk.scriptSHA256, `Chunk ${chunk.index}`);
  }
  const browser = await readJSON(path.join(root, 'research/phase2b1-prototype/report.json'));
  assert.equal(browser.pass, true);
  assert.equal(browser.summary.runs, 3);
  assert.equal(browser.summary.under120Seconds, true);
  assert.equal(browser.summary.zeroErrorsAndNetwork, true);
  assert.equal(browser.html.sha256Before, browser.html.sha256After);
  assert.equal(browser.html.sha256After, '168fcab1d1addef1373e4901611f66a0129460de281af5402171d71b3b060c31');
  const compression = await readJSON(path.join(root, 'research/phase2b1-prototype/compression-measurements.json'));
  assert.equal(compression.results.length, 4);
  for (const result of compression.results) assert.equal(await hashFile(path.join(generated, result.file)), result.sha256);
  const atlas = path.resolve(root, '..', 'sistema_solar.html');
  assert.equal((await stat(atlas)).size, 468944154);
  assert.equal(await hashFile(atlas), '168fcab1d1addef1373e4901611f66a0129460de281af5402171d71b3b060c31');
  return {
    massive: { rows: massive.value.rows, evaluations: massive.value.evaluations, ownEpochMaxAU: massive.value.dates['own-epoch'].maxDistanceAU, sha256: massive.hash },
    nearParabolicMpmath: { spkid: 1000566, maxPositionComponentAU: nearParabolic.value.errors.maxPositionComponentAU, javascriptVersusMpmathMaxPositionComponentAU: massive.value.nearParabolicIndependentComparison.maxPositionComponentErrorAU, javascriptVersusMpmathToleranceAU: 2e-12, sha256: nearParabolic.hash },
    crosswalk: { entities: crosswalk.value.coverage.canonicalEntitiesIncludingShowerFlows, overlaps: 14, sha256: crosswalk.hash },
    roundtrip: { cells: roundtrip.value.cellsChecked, aliases: roundtrip.value.aliasesChecked, sha256: roundtrip.hash },
    container: { bytes: container.bytes, sha256: container.sha256 },
    chunks: { count: chunks.chunkCount, scriptBytes: chunks.totalScriptBytes, encoding: chunks.chunkEncoding },
    browser: { runs: browser.summary.runs, medianMs: browser.summary.medianTotalLoadMs, maxMs: browser.summary.maxTotalLoadMs, maxObservedPrivateBytes: browser.summary.maxObservedPrivateBytes },
    compression: compression.results.map(result => ({ file: result.file, bytes: result.bytes })),
    atlasUnchanged: true,
  };
}

const manifest = await readJSON(path.join(phase2, 'snapshot-v1.json'));
const reconciliation = await readJSON(path.join(phase2, 'reconciliation-v1.json'));
const sourceAudit = await readJSON(path.join(phase2, 'source-audit-v1.json'));
const horizons = await readJSON(path.join(phase2, 'horizons-validation-v1.json'));
assert.equal(manifest.status, 'snapshot-frozen');
assert.equal(manifest.control.initial.queryCount, EXPECTED.rows);
assert.equal(Object.keys(manifest.staticSources).length, EXPECTED.staticSources);
for (const source of Object.values(manifest.staticSources)) {
  const file = path.join(rawDir, source.file);
  assert.equal((await stat(file)).size, source.bytes);
  assert.equal(await hashFile(file), source.sha256, `Fuente ${source.file}`);
}

const report = {
  schema: 'atlas-phase2b-independent-evidence-verification/v1',
  readOnly: true,
  inventory: await verifyInventory(),
  code: await verifyCodeInventory(),
  legacy: await verifyLegacyManifest(manifest),
  catalog: await verifyCatalog(manifest, reconciliation),
  sources: await verifySourceAudit(sourceAudit, reconciliation),
  horizons: await verifyHorizons(horizons),
  phase2b: await verifyPhase2BArtifacts(),
};
report.elapsedMs = performance.now() - started;
report.pass = true;
console.log(JSON.stringify(report, null, 2));

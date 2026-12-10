export const LEVEL_A_NAIF = Object.freeze({
  moon: 301, io: 501, europa: 502, ganymede: 503, callisto: 504, titan: 606, triton: 801,
});

export const NATURAL_LEVEL_A = Object.freeze({
  'Earth:301': 'moon',
  'Jupiter:501': 'io',
  'Jupiter:502': 'europa',
  'Jupiter:503': 'ganymede',
  'Jupiter:504': 'callisto',
  'Saturn:606': 'titan',
  'Neptune:801': 'triton',
});

export const PHYSICAL_PARENT_BODY = Object.freeze({
  Earth: 'earth', Mars: 'mars', Jupiter: 'jupiter', Saturn: 'saturn', Uranus: 'uranus', Neptune: 'neptune', Pluto: 'pluto',
});

export function canonicalForBody(id) {
  return `atlas:${id}`;
}

export function canonicalForSBDB(spkid) {
  const numeric = Number(spkid);
  if (!Number.isSafeInteger(numeric) || numeric <= 0) throw new TypeError(`SPK-ID inválido: ${spkid}`);
  return numeric === 20134340 ? canonicalForBody('pluto') : `sbdb:${numeric}`;
}

export function canonicalForNaturalSatellite(row) {
  const curated = NATURAL_LEVEL_A[`${row.planet}:${row.code}`];
  return curated ? canonicalForBody(curated) : `natural-satellite:${row.planet}:${row.code}`;
}

export function smallBodySatelliteSubstituteKey(sat) {
  const part = value => value === null || value === undefined || value === '' ? 'null' : String(value).trim().replace(/\s+/g, ' ');
  const designation = part(sat.iau_name || sat.sat_fullname);
  return `small-body-satellite:${part(sat.kind)}:${part(sat.pdes)}:${part(sat.prov_year)}:${part(sat.prov_num)}:${designation}:${part(sat.ref)}`;
}

export function canonicalForSmallBodySatellite(row, sourceRowIndex = null) {
  const sat = row.sat;
  if (sat.kind === 'an' && String(sat.pdes) === '134340' && Number.isInteger(sat.iau_num) && sat.iau_num >= 1 && sat.iau_num <= 5) {
    return `natural-satellite:Pluto:${900 + sat.iau_num}`;
  }
  const base = smallBodySatelliteSubstituteKey(sat);
  if (!sat.iau_name && !sat.sat_fullname) {
    if (!Number.isInteger(sourceRowIndex) || sourceRowIndex < 0) throw new TypeError('Un satélite sin nombre/designación exige su localizador de fila fuente');
    return `${base}:source-row-${sourceRowIndex}`;
  }
  return base;
}

export function showerIdentity(row) {
  return `${row.IAUNo}|${row.Name}|${row.ProvName}`;
}

export function canonicalForShower(row) {
  return `iau-mdc:${showerIdentity(row)}`;
}

export function normalizeAlias(value) {
  return String(value).normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\s+/g, ' ').trim().toUpperCase();
}

export function naturalSolutionRecord(row) {
  return {
    rowIndex: row.rowIndex,
    planet: row.planet,
    satellite: row.satellite,
    code: row.code,
    epoch: row.epoch,
    ephemeris: row.ephemeris,
    frame: row.frame,
    headers: [...row.headers],
    cells: [...row.cells],
    ephemerisWarning: 'Elementos medios JPL; no aptos para efemérides de precisión.',
  };
}

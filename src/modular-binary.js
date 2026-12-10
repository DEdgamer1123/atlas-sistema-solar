import { normalizeAlias } from './identity-crosswalk.js';

const decoder = new TextDecoder('utf-8');
const hex = bytes => [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
const littleEndianHost = (() => { const bytes = new Uint8Array(4); new Uint32Array(bytes.buffer)[0] = 1; return bytes[0] === 1; })();

export class ModularBinaryView {
  constructor(input, expectedMagic, expectedSchemaSHA256 = null) {
    if (!littleEndianHost) throw new Error('La implementación actual requiere plataforma little-endian');
    this.bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (this.bytes.byteLength < 128) throw new Error('Contenedor modular truncado');
    this.view = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
    this.magic = decoder.decode(this.bytes.subarray(0, 8));
    if (this.magic !== expectedMagic) throw new Error(`Magic ${this.magic}; se esperaba ${expectedMagic}`);
    if (this.view.getUint16(8, true) !== 1 || this.view.getUint32(12, true) !== 0x01020304) throw new Error('Versión/endian incompatibles');
    this.headerBytes = this.view.getUint32(16, true);
    this.recordCount = this.view.getUint32(20, true);
    this.sectionCount = this.view.getUint32(24, true);
    this.schemaSHA256 = hex(this.bytes.subarray(32, 64));
    this.snapshotSHA256 = hex(this.bytes.subarray(64, 96));
    this.payloadSHA256 = hex(this.bytes.subarray(96, 128));
    if (expectedSchemaSHA256 && expectedSchemaSHA256 !== this.schemaSHA256) throw new Error(`Schema hash ${this.schemaSHA256}`);
    this.dataOffset = 128 + this.headerBytes;
    this.header = JSON.parse(decoder.decode(this.bytes.subarray(128, this.dataOffset)));
    if (this.header.sections.length !== this.sectionCount) throw new Error('Conteo de secciones incompatible');
    this.sections = new Map();
    let previousEnd = 0;
    for (const section of this.header.sections) {
      if (section.relativeOffset !== previousEnd + section.paddingBytesBefore || section.relativeOffset % 8) throw new Error(`Offset inválido ${section.name}`);
      const absolute = this.dataOffset + section.relativeOffset;
      if (absolute + section.length > this.bytes.byteLength) throw new Error(`Sección fuera de rango ${section.name}`);
      this.sections.set(section.name, { ...section, absolute, end: absolute + section.length });
      previousEnd = section.relativeOffset + section.length;
    }
    if (this.dataOffset + previousEnd !== this.bytes.byteLength) throw new Error('Longitud modular incompatible');
    if (this.sections.has('dict-offsets')) {
      this.dictionaryOffsets = this.uint32('dict-offsets');
      this.dictionaryBytes = this.section('dict-bytes').bytes;
    }
  }
  section(name) {
    const section = this.sections.get(name);
    if (!section) throw new Error(`Falta sección ${name}`);
    return { ...section, bytes: this.bytes.subarray(section.absolute, section.end) };
  }
  uint32(name) { const section = this.section(name); return new Uint32Array(this.bytes.buffer, this.bytes.byteOffset + section.absolute, section.length / 4); }
  uint16(name) { const section = this.section(name); return new Uint16Array(this.bytes.buffer, this.bytes.byteOffset + section.absolute, section.length / 2); }
  uint8(name) { const section = this.section(name); return new Uint8Array(this.bytes.buffer, this.bytes.byteOffset + section.absolute, section.length); }
  float64(name) { const section = this.section(name); return new Float64Array(this.bytes.buffer, this.bytes.byteOffset + section.absolute, section.length / 8); }
  string(index) {
    if (!this.dictionaryOffsets || index < 0 || index >= this.header.dictionaryCount) throw new RangeError(`String ${index}`);
    return decoder.decode(this.dictionaryBytes.subarray(this.dictionaryOffsets[index], this.dictionaryOffsets[index + 1]));
  }
  json() { return JSON.parse(decoder.decode(this.section('json').bytes)); }
}

export class OrbitBlockView extends ModularBinaryView {
  constructor(input, expectedSchemaSHA256 = null) {
    super(input, 'ATLSORB1', expectedSchemaSHA256);
    this.fields = this.header.fields;
    this.rowStart = this.header.rowStart;
    this.rowCount = this.header.rowCount;
    if (this.rowCount !== this.recordCount || !Array.isArray(this.fields)) throw new Error('Bloque orbital incompatible');
  }
  record(localRow) {
    if (!Number.isInteger(localRow) || localRow < 0 || localRow >= this.rowCount) throw new RangeError(`Fila orbital ${localRow}`);
    const mask = this.uint32('presence')[localRow];
    const record = { equinox: this.header.equinox };
    for (let index = 0; index < this.fields.length; index++) {
      const field = this.fields[index];
      record[field] = mask & (2 ** index) ? this.float64(`number:${field}`)[localRow] : null;
    }
    return record;
  }
  globalRow(localRow) { return this.rowStart + localRow; }
  kind(localRow) { return this.uint8('kind')[localRow]; }
  categoryFlags(localRow) { return this.uint16('category-flags')[localRow]; }
}

export class IdentityIndexView extends ModularBinaryView {
  constructor(input, expectedSchemaSHA256 = null) {
    super(input, 'ATLSIDX1', expectedSchemaSHA256);
    this.entityCount = this.header.entityCount;
    this.sourceRecordCount = this.header.sourceRecordCount;
    this.aliasCount = this.header.aliasCount;
    this.aliasGroupCount = this.header.aliasGroupCount;
    if (this.entityCount !== this.recordCount) throw new Error('Conteo de entidades incompatible');
  }
  entity(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.entityCount) throw new RangeError(`Entidad ${index}`);
    return {
      index, canonicalId: this.string(this.uint32('canonical-id')[index]),
      parentId: this.uint32('parent-id')[index] ? this.string(this.uint32('parent-id')[index]) : null,
      level: this.uint8('level')[index], primarySource: this.uint8('primary-source')[index],
      sourceCount: this.uint32('entity-source-offset')[index + 1] - this.uint32('entity-source-offset')[index],
    };
  }
  sources(index) {
    const offsets = this.uint32('entity-source-offset');
    const links = this.uint32('entity-source-link');
    const entities = this.uint32('source-entity'), kinds = this.uint8('source-kind');
    const rows = this.uint32('source-row'), locators = this.uint32('source-locator'), flags = this.uint16('source-flags');
    const result = [];
    for (let link = offsets[index]; link < offsets[index + 1]; link++) {
      const source = links[link];
      result.push({ source, entity: entities[source], kind: kinds[source], row: rows[source], locator: locators[source], flags: flags[source] });
    }
    return result;
  }
  search(query, kindMask = null) {
    const normalized = normalizeAlias(query);
    const groups = this.uint32('alias-group-dict');
    let low = 0, high = groups.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      const value = this.string(groups[middle]);
      if (value < normalized) low = middle + 1; else high = middle;
    }
    if (low >= groups.length || this.string(groups[low]) !== normalized) return { query: normalized, status: 'not-found', candidates: [] };
    const starts = this.uint32('alias-group-start'), counts = this.uint32('alias-group-count');
    const entities = this.uint32('alias-post-entity'), kinds = this.uint16('alias-post-kind'), sources = this.uint16('alias-post-source');
    const candidates = [];
    for (let index = starts[low]; index < starts[low] + counts[low]; index++) {
      if (kindMask !== null && !(kinds[index] & kindMask)) continue;
      candidates.push({ entity: entities[index], kindMask: kinds[index], sourceMask: sources[index], canonicalId: this.entity(entities[index]).canonicalId });
    }
    return { query: normalized, status: candidates.length === 0 ? 'not-found' : candidates.length === 1 ? 'unique' : 'ambiguous', candidates };
  }
  sourceLocator(canonicalId) {
    const found = this.search(canonicalId, this.header.aliasKinds.CANONICAL);
    if (found.status !== 'unique') return found;
    const index = found.candidates[0].entity;
    const entity = this.entity(index);
    const sources = this.sources(index);
    const sbdb = sources.find(source => source.kind === this.header.sourceKinds.SBDB);
    return { ...found, entity, sources, orbitBlock: sbdb ? Math.floor(sbdb.row / this.header.sbdbBlockRows) : null, orbitRow: sbdb ? sbdb.row : null, fichaBlock: sbdb ? Math.floor(sbdb.row / this.header.sbdbBlockRows) : null };
  }
}

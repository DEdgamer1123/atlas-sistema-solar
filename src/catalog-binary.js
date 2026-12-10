const textDecoder = new TextDecoder('utf-8');
const hex = bytes => [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
const littleEndianHost = (() => { const bytes = new Uint8Array(4); new Uint32Array(bytes.buffer)[0] = 1; return bytes[0] === 1; })();

export class AtlasCatalogView {
  constructor(input, expectedSchemaSHA256 = null) {
    if (!littleEndianHost) throw new Error('El decoder v1 exige una plataforma little-endian; los datos permanecen disponibles mediante DataView en una adaptación futura');
    this.bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (this.bytes.byteLength < 128) throw new Error('Contenedor truncado');
    this.view = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
    const magic = textDecoder.decode(this.bytes.subarray(0, 8));
    if (magic !== 'ATLSB2B1') throw new Error(`Magic inválido: ${magic}`);
    this.version = this.view.getUint16(8, true);
    if (this.version !== 1) throw new Error(`Versión binaria no soportada: ${this.version}`);
    if (this.view.getUint32(12, true) !== 0x01020304) throw new Error('Endianness incompatible');
    this.headerBytes = this.view.getUint32(16, true);
    this.rowCount = this.view.getUint32(20, true);
    this.sectionCount = this.view.getUint32(24, true);
    this.schemaSHA256 = hex(this.bytes.subarray(32, 64));
    this.snapshotSHA256 = hex(this.bytes.subarray(64, 96));
    this.payloadSHA256 = hex(this.bytes.subarray(96, 128));
    if (expectedSchemaSHA256 && this.schemaSHA256 !== expectedSchemaSHA256) throw new Error(`Schema hash distinto: ${this.schemaSHA256}`);
    this.dataOffset = 128 + this.headerBytes;
    if (this.dataOffset > this.bytes.byteLength) throw new Error('Cabecera JSON truncada');
    this.header = JSON.parse(textDecoder.decode(this.bytes.subarray(128, this.dataOffset)));
    if (this.header.schema !== 'atlas-catalog-binary/v1') throw new Error(`Esquema inesperado: ${this.header.schema}`);
    if (this.header.rowCount !== this.rowCount || this.header.sections.length !== this.sectionCount) throw new Error('Conteos de cabecera incompatibles');
    this.sections = new Map();
    let previousEnd = 0;
    for (const section of this.header.sections) {
      if (!Number.isSafeInteger(section.relativeOffset) || !Number.isSafeInteger(section.length) || section.relativeOffset < previousEnd || section.relativeOffset % 8) throw new Error(`Layout inválido en ${section.name}`);
      const absolute = this.dataOffset + section.relativeOffset;
      if (absolute + section.length > this.bytes.byteLength) throw new Error(`Sección fuera de rango: ${section.name}`);
      const record = { ...section, absolute, end: absolute + section.length };
      this.sections.set(section.name, record);
      previousEnd = section.relativeOffset + section.length;
    }
    if (this.dataOffset + previousEnd !== this.bytes.byteLength) throw new Error('Longitud de payload incompatible');
    this.fieldIndex = Object.fromEntries(this.header.fields.map((field, index) => [field, index]));
    this.numericIndex = Object.fromEntries(this.header.numericFields.map((field, index) => [field, index]));
    this.dictionaryOffsets = this.uint32('dict-offsets');
    this.dictionaryBytes = this.section('dict-bytes').bytes;
  }

  section(name) {
    const section = this.sections.get(name);
    if (!section) throw new Error(`Falta sección ${name}`);
    return { ...section, bytes: this.bytes.subarray(section.absolute, section.end) };
  }

  uint32(name) { return new Uint32Array(this.bytes.buffer, this.bytes.byteOffset + this.section(name).absolute, this.section(name).length / 4); }
  uint16(name) { return new Uint16Array(this.bytes.buffer, this.bytes.byteOffset + this.section(name).absolute, this.section(name).length / 2); }
  uint8(name) { return new Uint8Array(this.bytes.buffer, this.bytes.byteOffset + this.section(name).absolute, this.section(name).length); }
  float64(name) { return new Float64Array(this.bytes.buffer, this.bytes.byteOffset + this.section(name).absolute, this.section(name).length / 8); }
  numeric(field) { return this.float64(`number:${field}`); }
  rawNumericIndex(field) { return this.uint32(`raw:${field}`); }
  rawNumericLength(field) { return this.uint8(`raw:${field}:length`); }
  rawNumericBytes(field) { return this.section(`raw:${field}:bytes`).bytes; }
  rawNumericString(field, row) {
    const offset = this.rawNumericIndex(field)[row];
    const length = this.rawNumericLength(field)[row];
    return textDecoder.decode(this.rawNumericBytes(field).subarray(offset, offset + length));
  }
  textIndex(field) { return this.uint32(`text:${field}`); }

  string(index) {
    if (!Number.isInteger(index) || index < 0 || index >= this.header.dictionaryCount) throw new RangeError(`Índice de diccionario ${index}`);
    return textDecoder.decode(this.dictionaryBytes.subarray(this.dictionaryOffsets[index], this.dictionaryOffsets[index + 1]));
  }

  present(row, field) {
    const index = typeof field === 'number' ? field : this.fieldIndex[field];
    if (!Number.isInteger(index) || index < 0 || index >= this.header.fields.length) throw new RangeError(`Campo desconocido ${field}`);
    const masks = index < 32 ? this.uint32('presence-lo') : this.uint32('presence-hi');
    return Boolean(masks[row] & (2 ** (index % 32)));
  }

  scalarPresent(row, field) {
    const index = this.numericIndex[field];
    if (index === undefined) throw new RangeError(`Campo no numérico ${field}`);
    return Boolean(this.uint32('numeric-presence')[row] & (2 ** index));
  }

  sparseRow(field, row) {
    const rows = this.uint32(`sparse:${field}:rows`);
    let low = 0, high = rows.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (rows[middle] < row) low = middle + 1; else high = middle;
    }
    return low < rows.length && rows[low] === row ? low : -1;
  }

  physicalValue(field, row) {
    const sparse = this.sparseRow(field, row);
    if (sparse < 0) return null;
    if (this.header.rawNumericStringFields.includes(field) || this.header.jsonNumberFields.includes(field)) return this.float64(`sparse:${field}:values`)[sparse];
    return this.string(this.uint32(`sparse:${field}:dict`)[sparse]);
  }

  rawRow(row) {
    if (!Number.isInteger(row) || row < 0 || row >= this.rowCount) throw new RangeError(`Fila ${row}`);
    const output = {};
    for (const field of this.header.fields) {
      if (!this.present(row, field)) { output[field] = null; continue; }
      if (this.header.jsonNumberFields.includes(field)) output[field] = this.numeric(field)[row];
      else if (this.header.rawNumericStringFields.includes(field)) output[field] = this.rawNumericString(field, row);
      else output[field] = this.string(this.textIndex(field)[row]);
    }
    return output;
  }

  computationalRow(row) {
    const raw = this.rawRow(row);
    const presence = {};
    for (const field of this.header.numericFields) {
      presence[field] = this.scalarPresent(row, field);
      if (this.header.denseNumericFields.includes(field)) raw[field] = this.numeric(field)[row];
      else raw[field] = this.physicalValue(field, row);
      if (!presence[field]) raw[field] = null;
    }
    return { ...raw, presence };
  }

  canonicalId(row) { return this.string(this.uint32('canonical-id')[row]); }
  parentId(row) { return this.string(this.uint32('parent-id')[row]); }
  kind(row) { return this.uint8('kind')[row]; }
  level(row) { return this.uint8('level')[row]; }
  categoryFlags(row) { return this.uint16('category-flags')[row]; }
  sourcePage(row) { return this.uint16('source-page')[row]; }

  aliases(row) {
    const rows = this.uint32('alias-row');
    const dictionary = this.uint32('alias-dict');
    const kinds = this.uint8('alias-kind');
    const sources = this.uint8('alias-source');
    let low = 0, high = rows.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (rows[middle] < row) low = middle + 1; else high = middle;
    }
    const aliases = [];
    for (let index = low; index < rows.length && rows[index] === row; index++) aliases.push({
      value: this.string(dictionary[index]), kind: this.header.aliasKinds[kinds[index]], source: this.header.aliasSources[sources[index]],
    });
    return aliases;
  }
}

export function schemaHashBytes(bytes) {
  return hex(bytes.subarray(32, 64));
}

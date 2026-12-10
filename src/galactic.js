export const ECLIPJ2000_OBLIQUITY_ARCSEC = 84381.448;
export const GALACTIC_TO_ICRS = Object.freeze([
  [-0.0548755604162154, -0.8734370902348850, -0.4838350155487132],
  [0.4941094278755837, -0.4448296299600112, 0.7469822444972189],
  [-0.8676661490190047, -0.1980763734312015, 0.4559837761750669],
]);
export const ICRS_TO_GALACTIC = Object.freeze(GALACTIC_TO_ICRS[0].map((_, column) => GALACTIC_TO_ICRS.map(row => row[column])));

export function matrixVector(matrix, vector) { return matrix.map(row => row[0] * vector[0] + row[1] * vector[1] + row[2] * vector[2]); }
export function eclipticToICRS(vector) {
  const epsilon = ECLIPJ2000_OBLIQUITY_ARCSEC / 3600 * Math.PI / 180;
  return [vector[0], Math.cos(epsilon) * vector[1] + Math.sin(epsilon) * vector[2], -Math.sin(epsilon) * vector[1] + Math.cos(epsilon) * vector[2]];
}
export function icrsToEcliptic(vector) {
  const epsilon = ECLIPJ2000_OBLIQUITY_ARCSEC / 3600 * Math.PI / 180;
  return [vector[0], Math.cos(epsilon) * vector[1] - Math.sin(epsilon) * vector[2], Math.sin(epsilon) * vector[1] + Math.cos(epsilon) * vector[2]];
}
export const icrsToGalactic = vector => matrixVector(ICRS_TO_GALACTIC, vector);
export const galacticToICRS = vector => matrixVector(GALACTIC_TO_ICRS, vector);
export const eclipticToGalactic = vector => icrsToGalactic(eclipticToICRS(vector));
export const galacticToEcliptic = vector => icrsToEcliptic(galacticToICRS(vector));
export function equatorialPosition(raDeg, decDeg, parallaxMas) {
  if (!(parallaxMas > 0)) throw new RangeError('Paralaje positiva requerida');
  const ra = raDeg * Math.PI / 180, dec = decDeg * Math.PI / 180, distance = 1000 / parallaxMas;
  return [distance * Math.cos(dec) * Math.cos(ra), distance * Math.cos(dec) * Math.sin(ra), distance * Math.sin(dec)];
}

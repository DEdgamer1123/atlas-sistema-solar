const DAY_MS = 86400000;
const JD_UNIX_EPOCH = 2440587.5;
const J2000 = 2451545.0;
const DEG = Math.PI / 180;

// TAI−UTC publicado por IERS. La tabla llega hasta 2017-01-01 (37 s);
// debe revisarse si el IERS anuncia un nuevo segundo intercalar.
const LEAP_SECONDS = [
  ['1972-01-01', 10], ['1972-07-01', 11], ['1973-01-01', 12],
  ['1974-01-01', 13], ['1975-01-01', 14], ['1976-01-01', 15],
  ['1977-01-01', 16], ['1978-01-01', 17], ['1979-01-01', 18],
  ['1980-01-01', 19], ['1981-07-01', 20], ['1982-07-01', 21],
  ['1983-07-01', 22], ['1985-07-01', 23], ['1988-01-01', 24],
  ['1990-01-01', 25], ['1991-01-01', 26], ['1992-07-01', 27],
  ['1993-07-01', 28], ['1994-07-01', 29], ['1996-01-01', 30],
  ['1997-07-01', 31], ['1999-01-01', 32], ['2006-01-01', 33],
  ['2009-01-01', 34], ['2012-07-01', 35], ['2015-07-01', 36],
  ['2017-01-01', 37]
].map(([date, seconds]) => [Date.parse(`${date}T00:00:00Z`), seconds]);

export function taiMinusUTCSeconds(date) {
  const time = date.getTime();
  let seconds = null;
  for (const [start, value] of LEAP_SECONDS) if (time >= start) seconds = value;
  if (seconds === null) throw new RangeError('UTC uniforme solo está definido aquí desde 1972; introduce fechas históricas directamente en TDB.');
  return seconds;
}

// Serie periódica corta de Fairhead–Bretagnon. Los términos omitidos son
// inferiores a unas decenas de microsegundos; la entrada de Date llega en ms.
export function tdbMinusTTSeconds(jdTT) {
  const days = jdTT - J2000;
  return 0.001657 * Math.sin((357.53 + 0.9856003 * days) * DEG)
    + 0.000022417 * Math.sin((246.0 + 0.90251792 * days) * DEG)
    + 0.000013840 * Math.sin((355.05 + 0.98399918 * days) * DEG)
    + 0.000004771 * Math.sin((191.95 + 1.15189387 * days) * DEG)
    + 0.000004674 * Math.sin((185.16 + 1.45709287 * days) * DEG);
}

export function jdTDBFromDate(date) {
  const jdUTC = date.getTime() / DAY_MS + JD_UNIX_EPOCH;
  const jdTT = jdUTC + (taiMinusUTCSeconds(date) + 32.184) / 86400;
  return jdTT + tdbMinusTTSeconds(jdTT) / 86400;
}

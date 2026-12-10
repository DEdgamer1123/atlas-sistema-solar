import assert from 'node:assert/strict';
import { jdTDBFromDate, taiMinusUTCSeconds, tdbMinusTTSeconds } from './time.js';

const j2000UTC = new Date('2000-01-01T11:58:55.816Z');
const jd = jdTDBFromDate(j2000UTC);
const residual = jd - tdbMinusTTSeconds(2451545) / 86400 - 2451545;
assert(Math.abs(residual) < 1e-10);
assert.equal(taiMinusUTCSeconds(new Date('1972-01-01T00:00:00Z')), 10);
assert.equal(taiMinusUTCSeconds(new Date('2017-01-01T00:00:00Z')), 37);
assert.equal(taiMinusUTCSeconds(new Date('2026-11-23T00:00:00Z')), 37);
assert.throws(() => taiMinusUTCSeconds(new Date('1900-01-01T00:00:00Z')), RangeError);
assert(Number.isFinite(jdTDBFromDate(new Date())));
console.log(JSON.stringify({ j2000ResidualDays: residual, taiUTC2026: 37, pre1972: 'error explícito; usar TDB proléptico' }));

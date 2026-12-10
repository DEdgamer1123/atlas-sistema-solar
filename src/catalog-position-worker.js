import { smallBodyState } from './small-body.js';

const FIELDS = ['spkid', 'epoch', 'e', 'a', 'q', 'i', 'om', 'w', 'ma', 'tp', 'n'];
self.onmessage = event => {
  const { elements, masks, globalRows, jd } = event.data;
  try {
    const count = globalRows.length;
    const positions = new Float64Array(count * 3);
    let maxR = 0, maxRow = null;
    const failures = [];
    for (let index = 0; index < count; index++) {
      const mask = masks[index];
      const record = { equinox: 'J2000' };
      for (let field = 0; field < FIELDS.length; field++) record[FIELDS[field]] = mask & (2 ** field) ? elements[index * FIELDS.length + field] : null;
      try {
        const state = smallBodyState(record, jd);
        if (![...state.position, ...state.velocity, state.r].every(Number.isFinite) || !(state.r > 0)) throw new Error('Estado no finito');
        positions.set(state.position, index * 3);
        const distanceAU = Math.hypot(...state.position);
        if (distanceAU > maxR) { maxR = distanceAU; maxRow = globalRows[index]; }
      } catch (error) {
        failures.push({ row: globalRows[index], message: error.message });
        if (failures.length >= 20) break;
      }
    }
    if (failures.length) throw new Error(`Fallos de propagación: ${JSON.stringify(failures)}`);
    self.postMessage({ positions, maxR, maxRow, evaluations: count, jd }, [positions.buffer]);
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};

import json
from pathlib import Path
from datetime import datetime, timezone
import numpy as np
from galpy import potential
from galpy.orbit import Orbit
from galpy.util import conversion

root = Path(__file__).resolve().parent
out = root / 'data' / 'phase4'
out.mkdir(parents=True, exist_ok=True)
model = potential.MWPotential2014
vc = float(model.vcirc(1.0)) * 220.0
rforce = float(model.Rforce(1.0, 0.0)) * 220.0**2 / 8.0
zforce = float(model.zforce(1.0, 0.02 / 8.0)) * 220.0**2 / 8.0
initial = {'R_kpc': 8.0, 'vR_kms': 0.0, 'vT_kms': 220.0, 'z_kpc': 0.02, 'vZ_kms': 0.0, 'phi_rad': 0.0}
o = Orbit([1.0, 0.0, 1.0, initial['z_kpc'] / 8.0, 0.0, 0.0], ro=8.0, vo=220.0)
time_unit_gyr = conversion.time_in_Gyr(ro=8.0, vo=220.0)
times = np.linspace(0.0, 0.250 / time_unit_gyr, 1001)
o.integrate(times, model, method='dop853')
energies = np.asarray(o.E(times)).reshape(-1)
drift = float(np.max(np.abs(energies - energies[0])) / abs(energies[0]))
radii = np.asarray(o.R(times))
phis = np.asarray(o.phi(times))
zs = np.asarray(o.z(times))
radius_min = float(np.min(radii))
radius_max = float(np.max(radii))
result = {
    'schema': 'atlas-phase4-mwpotential2014-validation/v1',
    'generatedAt': datetime.now(timezone.utc).isoformat().replace('+00:00', 'Z'),
    'model': 'MWPotential2014',
    'galpy': '1.12.0',
    'backend': 'Fallback Python; libgalpy C extension no disponible en este entorno',
    'reference': 'https://docs.galpy.org/en/v1.12.0/tutorials/potentials/milky_way_potentials.html',
    'components': {
        'bulge': {'class': 'PowerSphericalPotentialwCutoff', 'alpha': 1.8, 'rc': 1.9/8, 'normalize': 0.05},
        'disk': {'class': 'MiyamotoNagaiPotential', 'a': 3/8, 'b': 0.28/8, 'normalize': 0.6},
        'halo': {'class': 'NFWPotential', 'a': 16/8, 'normalize': 0.35},
    },
    'vcirc8_kms': vc,
    'Rforce8_kms2_kpc': rforce,
    'zforce8_002_kms2_kpc': zforce,
    'scenario': 'Órbita idealizada circular; no solución observacional del movimiento solar',
    'initialConditions': initial,
    'integrator': 'dop853',
    'timesMyr': {'start': 0.0, 'end': 250.0, 'samples': len(times), 'naturalTimeUnitGyr': time_unit_gyr},
    'radiusMinKpc': radius_min,
    'radiusMaxKpc': radius_max,
    'energyInitial': float(energies[0]),
    'energyFinal': float(energies[-1]),
    'energyMaxRelativeDrift': drift,
    'energyTolerancePredeclared': 1e-8,
    'orbitSamples': [
        {
            'tMyr': float(times[index] * time_unit_gyr * 1000.0),
            'positionGalactic': [
                float(radii[index] * np.cos(phis[index])),
                float(radii[index] * np.sin(phis[index])),
                float(zs[index]),
            ],
        }
        for index in range(len(times))
    ],
}
result['pass'] = abs(vc - 220.0) < 1e-9 and drift <= result['energyTolerancePredeclared'] and 7.9 <= radius_min <= radius_max <= 8.1
(out / 'mwpotential2014-validation-v1.json').write_text(json.dumps(result, indent=2) + '\n', encoding='utf-8')
print(json.dumps(result, indent=2))
if not result['pass']:
    raise SystemExit(1)

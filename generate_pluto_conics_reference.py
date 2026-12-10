import json
from datetime import datetime, timezone
from pathlib import Path

import spiceypy

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data" / "phase2"
SPECIAL = json.loads((DATA / "derived" / "special-objects-v1.json").read_text(encoding="utf-8"))
record = next(row for row in SPECIAL["dwarfPlanets"].values() if int(row["spkid"]) == 20134340)

AU_KM = 149597870.7
DAY_S = 86400.0
J2000 = 2451545.0
GM_SUN_AU = 0.0002959122082855911
mu_km_s = GM_SUN_AU * AU_KM**3 / DAY_S**2
q_km = float(record["q"]) * AU_KM
tp = float(record["tp"])
elts = [
    q_km,
    float(record["e"]),
    spiceypy.rpd() * float(record["i"]),
    spiceypy.rpd() * float(record["om"]),
    spiceypy.rpd() * float(record["w"]),
    0.0,
    (tp - J2000) * DAY_S,
    mu_km_s,
]
states = []
for jd in [float(record["epoch"]), float(record["epoch"]) + 30.0]:
    state = spiceypy.conics(elts, (jd - J2000) * DAY_S)
    states.append({
        "jd": jd,
        "position": [float(value) / AU_KM for value in state[:3]],
        "velocity": [float(value) * DAY_S / AU_KM for value in state[3:]],
    })

output = {
    "schema": "atlas-pluto-cspice-conics-reference/v1",
    "generatedAt": datetime.now(timezone.utc).isoformat(),
    "signature": {"source": "NAIF CSPICE conics", "version": spiceypy.tkvrsn("TOOLKIT")},
    "spiceypy": spiceypy.__version__,
    "source": {
        "publisher": "NASA/JPL Solar System Dynamics",
        "query": "https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=134340&full-prec=1",
        "record": record,
        "note": "SBDB orbital solution only; PLU060 is not used in this reference.",
    },
    "routine": "CSPICE conics: state from q, e, i, Omega, omega, M0=0 at tp, mu",
    "units": {"position": "au", "velocity": "au/day", "anglesInput": "radians", "muInput": "km^3/s^2"},
    "states": states,
}
target = DATA / "derived" / "pluto-cspice-reference.json"
target.write_text(json.dumps(output, indent=2) + "\n", encoding="utf-8")
print(json.dumps({"file": str(target), "toolkit": output["signature"]["version"], "states": len(states)}))

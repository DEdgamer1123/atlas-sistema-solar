const planet = (id, name, options) => ({
  id, name, kind: 'planet', type: 'Planeta', parent: null, nbody: true,
  textureKey: 'textures', factKey: id, ...options
});

export const BODIES = [
  {
    id: 'sun', name: 'Sol', kind: 'star', type: 'Estrella G2 V', parent: null, nbody: true,
    radiusKm: 695700, mass: '1,9884 × 10³⁰ kg', density: 1408, gravity: 274, escape: 617.6,
    rotationHours: 609.12, obliquity: 7.25, poleRA: 286.13, poleDec: 63.87, temp: '5772 K (fotosfera efectiva)',
    color: '#ffd7a0', gm: 132712440041.2794, factKey: 'sun', textureKey: 'textures',
    summary: 'El Sol contiene casi toda la masa del Sistema Solar y convierte hidrógeno en helio en su núcleo. Su fotosfera visible tiene una temperatura efectiva de 5772 K; la rotación es diferencial y el período adoptado aquí corresponde a 16° de latitud, no a todo el globo.',
    highlights: ['Luminosidad nominal IAU: 3,828 × 10²⁶ W', 'Rotación diferencial: el ecuador gira más rápido que los polos', 'La corona y los destellos no se simulan como fenómenos magnetohidrodinámicos'],
    extra: [['Tipo espectral', 'G2 V'], ['Luminosidad nominal', '3,828 × 10²⁶ W'], ['Emisión superficial', '62,94 × 10⁶ W/m²']]
  },
  planet('mercury', 'Mercurio', {
    radiusKm: 2439.7, mass: '3,30 × 10²³ kg', density: 5429, gravity: 3.70, escape: 4.3,
    rotationHours: 1407.6, obliquity: 0.034, poleRA: 281.010, poleDec: 61.414, albedo: 0.142,
    temp: '167 °C (media)', pressure: '≈ 0 bar', color: '#aaa39a', gm: 22031.868551,
    elements: [0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593],
    rates: [0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
    summary: 'El planeta más interior combina una órbita excéntrica con una resonancia espín–órbita 3:2: realiza tres rotaciones sidéreas por cada dos revoluciones. Su exosfera es extremadamente tenue y la superficie conserva una densa historia de impactos.',
    highlights: ['Un año dura unos 88 días terrestres', 'La resonancia 3:2 produce un día solar de unos 176 días', 'La excentricidad cambia apreciablemente su velocidad heliocéntrica']
  }),
  planet('venus', 'Venus', {
    radiusKm: 6051.8, mass: '4,87 × 10²⁴ kg', density: 5243, gravity: 8.87, escape: 10.36,
    rotationHours: -5832.6, obliquity: 177.4, poleRA: 272.76, poleDec: 67.16, albedo: 0.689,
    temp: '464 °C (media)', pressure: '92 bar', color: '#d8bd88', gm: 324858.592,
    elements: [0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255],
    rates: [0.00000390, -0.00004107, -0.00078890, 58517.81538729, 0.00268329, -0.27769418],
    summary: 'Venus rota lentamente en sentido retrógrado. Una atmósfera densa de CO₂ y nubes de ácido sulfúrico sostienen un intenso efecto invernadero. La capa visible en esta simulación corresponde a sus nubes; el mapa del relieve subyacente no equivale a la vista exterior.',
    highlights: ['Rotación sidéreas retrógrada: −5832,6 h', 'Presión superficial media: unas 92 veces la terrestre', 'Albedo geométrico elevado: 0,689']
  }),
  planet('earth', 'Tierra', {
    radiusKm: 6371.0, mass: '5,97 × 10²⁴ kg', density: 5514, gravity: 9.82, escape: 11.186,
    rotationHours: 23.9345, obliquity: 23.44, poleRA: 0, poleDec: 90, albedo: 0.434,
    temp: '15 °C (media)', pressure: '1 bar', color: '#6c9db8', gm: 403503.235625,
    elements: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0],
    rates: [0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
    summary: 'La Tierra presenta agua líquida estable en superficie, una atmósfera dominada por nitrógeno y oxígeno y un campo magnético global. Su oblicuidad produce las estaciones. El modo SPK usa el centro físico terrestre; solo el modo Kepler aproximado adopta el baricentro Tierra–Luna como sustituto.',
    highlights: ['Día sidéreo: 23,9345 h', 'Oblicuidad media usada: 23,44°', 'Mapas diurno, nocturno y de nubes independientes']
  }),
  planet('mars', 'Marte', {
    radiusKm: 3389.5, mass: '6,42 × 10²³ kg', density: 3934, gravity: 3.73, escape: 5.03,
    rotationHours: 24.6229, obliquity: 25.19, poleRA: 317.681, poleDec: 52.887, albedo: 0.170,
    temp: '−65 °C (media)', pressure: '0,01 bar', color: '#b7694d', gm: 42828.375816,
    elements: [1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891],
    rates: [0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
    summary: 'Marte es un mundo rocoso frío con una atmósfera tenue rica en CO₂. Los óxidos de hierro dan su color característico. Conserva evidencia de una historia hidrológica más activa y posee grandes volcanes, cañones y casquetes polares.',
    highlights: ['Día sidéreo muy parecido al terrestre: 24,6229 h', 'Oblicuidad media: 25,19°', 'Fobos y Deimos no están incluidos en esta edición']
  }),
  planet('jupiter', 'Júpiter', {
    radiusKm: 69911, mass: '1,898 × 10²⁷ kg', density: 1326, gravity: 23.1, escape: 59.5,
    rotationHours: 9.9250, obliquity: 3.13, poleRA: 268.057, poleDec: 64.495, albedo: 0.538,
    temp: '−110 °C (media)', pressure: 'Nivel de referencia: 1 bar', color: '#c5a58a', gm: 126712764.1,
    elements: [5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909],
    rates: [-0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
    summary: 'Júpiter es el mayor planeta, dominado por hidrógeno y helio. Sus bandas nubosas y la Gran Mancha Roja revelan una atmósfera dinámica. Las cuatro lunas galileanas usan JUP365 en el modo SPK y órbitas medias en el modo aproximado; no se integra el sistema joviano completo.',
    highlights: ['Rotación rápida: 9,925 h', 'Radio y gravedad referidos al nivel de 1 bar', 'Io, Europa, Ganimedes y Calisto son seleccionables']
  }),
  planet('saturn', 'Saturno', {
    radiusKm: 58232, mass: '5,68 × 10²⁶ kg', density: 687, gravity: 9.0, escape: 35.5,
    rotationHours: 10.656, obliquity: 26.73, poleRA: 40.589, poleDec: 83.537, albedo: 0.499,
    temp: '−140 °C (media)', pressure: 'Nivel de referencia: 1 bar', color: '#d5c59c', gm: 37940584.8418,
    elements: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448],
    rates: [-0.00125060, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
    summary: 'Saturno es un gigante de hidrógeno y helio con una densidad media menor que la del agua. Sus anillos contienen principalmente hielo de agua con material rocoso. Se representa su textura radial real, no cada partícula ni las interacciones gravitatorias de los anillos.',
    highlights: ['Anillos inclinados con el polo de rotación', 'Titán usa SAT441 en modo SPK y una órbita media en modo aproximado', 'Densidad media: 687 kg/m³']
  }),
  planet('uranus', 'Urano', {
    radiusKm: 25362, mass: '8,68 × 10²⁵ kg', density: 1270, gravity: 8.7, escape: 21.3,
    rotationHours: -17.24, obliquity: 97.77, poleRA: 257.311, poleDec: -15.175, albedo: 0.488,
    temp: '−195 °C (media)', pressure: 'Nivel de referencia: 1 bar', color: '#9bcbd0', gm: 5794556.4,
    elements: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.95427630, 74.01692503],
    rates: [-0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
    summary: 'Urano es un gigante de hielos con una oblicuidad cercana a 98°: su eje queda casi en el plano orbital. Esto produce estaciones extremas. La textura visible es deliberadamente suave porque sus bandas tienen bajo contraste en luz visible.',
    highlights: ['Oblicuidad media: 97,77°', 'Rotación retrógrada respecto a su órbita', 'Sus anillos tenues y lunas no se muestran en esta edición']
  }),
  planet('neptune', 'Neptuno', {
    radiusKm: 24622, mass: '1,02 × 10²⁶ kg', density: 1638, gravity: 11.0, escape: 23.5,
    rotationHours: 16.11, obliquity: 28.32, poleRA: 299.348, poleDec: 42.95, albedo: 0.442,
    temp: '−200 °C (media)', pressure: 'Nivel de referencia: 1 bar', color: '#4b72c4', gm: 6836527.10058,
    elements: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574],
    rates: [0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664],
    summary: 'Neptuno es el gigante de hielos más externo. Su atmósfera de hidrógeno, helio y metano presenta nubes y vientos muy rápidos. Tritón, su mayor satélite, sigue una órbita retrógrada: usa NEP098 en modo SPK y un plano ecuatorial idealizado en el modo aproximado.',
    highlights: ['Año orbital: unos 164,8 años', 'Rotación sidérea: 16,11 h', 'Tritón es seleccionable y tiene movimiento retrógrado']
  }),
  planet('pluto', 'Plutón', {
    radiusKm: 1188, mass: '1,30 × 10²² kg', density: 1854, gravity: 0.62, escape: 1.21,
    rotationHours: -153.2928, obliquity: 119.5, poleRA: 132.99, poleDec: -6.16, albedo: 0.52,
    temp: '−225 °C (media)', pressure: '≈ 10⁻⁵ bar', color: '#b69c83', gm: 975.5, factKey: 'pluto', textureKey: 'plutoTexture', type: 'Planeta enano',
    plutoElements: { epoch: 2457588.5, a: 39.58862938517124, e: 0.2518378778576892, I: 17.14771140999114, node: 110.2923840543057, omega: 113.7090015158565, M0: 38.68366347318184, n: 0.003956838955553025, period: 90981.71647718345 },
    summary: 'Plutón es un planeta enano del cinturón de Kuiper con una órbita excéntrica e inclinada. Su superficie contiene hielos de nitrógeno, metano y monóxido de carbono. El atlas usa el mosaico PIA11707; las áreas sin cobertura aparecen en gris neutro con máscara explícita, no como geología observada.',
    highlights: ['Efeméride PLU060 en modo SPK; propagación SBDB de dos cuerpos solo en modo aproximado', 'La resonancia 3:2 con Neptuno no se garantiza en el modo Kepler simplificado', 'Caronte y los otros satélites no se muestran']
  }),
  {
    id: 'moon', name: 'Luna', kind: 'moon', type: 'Satélite natural', parent: 'earth', radiusKm: 1737.4,
    mass: '7,346 × 10²² kg', density: 3344, gravity: 1.62, escape: 2.38, rotationHours: 655.720,
    obliquity: 6.68, poleRA: 269.995, poleDec: 66.539, albedo: 0.12, temp: '95–390 K (rango ecuatorial)', color: '#b7b7b2',
    gm: 4902.800, factKey: 'moon', textureKey: 'textures',
    orbit: { aKm: 384400, e: 0.0554, omega: 318.15, M: 135.27, i: 5.16, node: 125.08, period: 27.322, frame: 'ecliptic' },
    summary: 'La Luna está en rotación síncrona aproximada: muestra siempre una región semejante hacia la Tierra. Los maria son grandes cuencas rellenas de basalto y las tierras altas conservan cráteres antiguos. Su distancia media aumenta unos 3,8 cm/año; el modo SPK evalúa DE440 y el modo aproximado no integra esa evolución secular.',
    highlights: ['Período sidéreo medio: 27,322 días', 'Órbita media eclíptica disponible solo en el modo aproximado', 'Libración visual no modelada; las perturbaciones solares solo se omiten en el modo aproximado']
  },
  {
    id: 'io', name: 'Io', kind: 'moon', type: 'Satélite galileano', parent: 'jupiter', radiusKm: 1821.5,
    mass: '8,932 × 10²² kg', density: 3530, albedo: 0.62, rotationHours: 1.762732 * 24, color: '#d5c26d', gm: 5959.91547, factKey: 'galilean', textureKey: 'celestia',
    orbit: { aKm: 421800, e: 0.004, omega: 49.1, M: 330.9, i: 0, node: 0, period: 1.762732, frame: 'laplace', poleRA: 268.1, poleDec: 64.5 },
    summary: 'Io es el mundo con mayor actividad volcánica conocida del Sistema Solar. El calentamiento de marea producido por Júpiter y la resonancia de Laplace con Europa y Ganimedes mantiene parcialmente fundido su interior. Sus tonos amarillos reflejan abundantes compuestos de azufre.',
    highlights: ['Rotación síncrona idealizada', 'Período orbital medio JPL: 1,762732 días', 'Plumas y cambios volcánicos no animados']
  },
  {
    id: 'europa', name: 'Europa', kind: 'moon', type: 'Satélite galileano', parent: 'jupiter', radiusKm: 1560.8,
    mass: '4,800 × 10²² kg', density: 3010, albedo: 0.68, rotationHours: 3.525463 * 24, color: '#c8bda9', gm: 3202.71210, factKey: 'galilean', textureKey: 'celestia',
    orbit: { aKm: 671100, e: 0.009, omega: 45.0, M: 345.4, i: 0.5, node: 184.0, period: 3.525463, frame: 'laplace', poleRA: 268.1, poleDec: 64.5 },
    summary: 'Europa posee una corteza de hielo de agua surcada por lineamientos. Evidencias geológicas, magnéticas y de gravedad respaldan la existencia de un océano salado global bajo la superficie, aunque su espesor y la dinámica del hielo siguen siendo objeto de investigación.',
    highlights: ['Albedo geométrico: 0,68', 'Resonancia de Laplace no integrada explícitamente', 'Período orbital medio JPL: 3,525463 días']
  },
  {
    id: 'ganymede', name: 'Ganimedes', kind: 'moon', type: 'Satélite galileano', parent: 'jupiter', radiusKm: 2631.2,
    mass: '1,4819 × 10²³ kg', density: 1940, albedo: 0.44, rotationHours: 7.155588 * 24, color: '#8f8375', gm: 9887.83275, factKey: 'galilean', textureKey: 'celestia',
    orbit: { aKm: 1070400, e: 0.001, omega: 198.3, M: 324.8, i: 0.2, node: 58.5, period: 7.155588, frame: 'laplace', poleRA: 268.2, poleDec: 64.6 },
    summary: 'Ganimedes es el mayor satélite del Sistema Solar, incluso mayor en diámetro que Mercurio. Su superficie combina terrenos oscuros antiguos y regiones más claras con surcos. Es el único satélite conocido con un campo magnético intrínseco.',
    highlights: ['Radio medio: 2631,2 km', 'Rotación síncrona idealizada', 'Período orbital medio JPL: 7,155588 días']
  },
  {
    id: 'callisto', name: 'Calisto', kind: 'moon', type: 'Satélite galileano', parent: 'jupiter', radiusKm: 2410.3,
    mass: '1,0759 × 10²³ kg', density: 1830, albedo: 0.19, rotationHours: 16.690440 * 24, color: '#77716b', gm: 7179.28340, factKey: 'galilean', textureKey: 'celestia',
    orbit: { aKm: 1882700, e: 0.007, omega: 43.8, M: 87.4, i: 0.3, node: 309.1, period: 16.690440, frame: 'laplace', poleRA: 268.7, poleDec: 64.8 },
    summary: 'Calisto tiene una superficie oscura y densamente craterizada que registra una larga historia de impactos. Su interior contiene hielo y roca; a diferencia de los tres satélites galileanos interiores, no participa en la resonancia de Laplace.',
    highlights: ['Albedo geométrico: 0,19', 'El satélite galileano más externo', 'Período orbital medio JPL: 16,690440 días']
  },
  {
    id: 'titan', name: 'Titán', kind: 'moon', type: 'Satélite de Saturno', parent: 'saturn', radiusKm: 2575,
    mass: '1,3455 × 10²³ kg', density: 1880, albedo: 0.22, rotationHours: 15.945448 * 24, color: '#c89246', gm: 8978.13710, factKey: 'titan', textureKey: 'celestia',
    orbit: { aKm: 1221900, e: 0.029, omega: 78.3, M: 11.7, i: 0.3, node: 78.6, period: 15.945448, frame: 'laplace', poleRA: 36.4, poleDec: 84.0 },
    summary: 'Titán posee una atmósfera densa dominada por nitrógeno y un ciclo activo de metano con nubes, lluvia, ríos y lagos. El mapa de superficie procede de observaciones que atraviesan su bruma; no representa únicamente lo visible para un ojo humano desde fuera.',
    highlights: ['Radio medio: 2575 km', 'Rotación síncrona idealizada', 'Período orbital medio JPL: 15,945448 días']
  },
  {
    id: 'triton', name: 'Tritón', kind: 'moon', type: 'Satélite de Neptuno', parent: 'neptune', radiusKm: 1353.4,
    mass: '2,14 × 10²² kg', density: 2050, albedo: 0.72, rotationHours: 5.8792 * 24, color: '#c5b8ae', gm: 1428.49546, factKey: 'triton', textureKey: 'tritonTexture',
    orbit: { aKm: 354800, e: 0, omega: 0, M: 63.0, i: 157.3, node: 177.7, period: 5.8792, frame: 'equatorial', poleRA: 299.348, poleDec: 42.95 },
    summary: 'Tritón orbita Neptuno en sentido retrógrado, una evidencia compatible con su captura desde la población de objetos transneptunianos. Voyager 2 no observó gran parte del hemisferio norte: el mapa conserva esa cobertura incompleta y rellena solo el 38,571310 % sin datos con gris neutro declarado, sin reconstruir el norte.',
    highlights: ['Inclinación media: 157,3° en el plano ecuatorial', 'Rotación síncrona idealizada', 'Período orbital medio JPL: 5,8792 días']
  }
];

/**
 * Cuerpos Nivel A cuya posición procede de SBDB, no de los SPK curados.
 * Se mantienen fuera de BODIES para no duplicarlos en el crosswalk SBDB.
 * Los radios nominales se corrigen con el registro congelado al hidratar la escena.
 */
export const CATALOG_DWARF_BODIES = [
  {
    id: 'ceres', name: 'Ceres', kind: 'dwarf', type: 'Planeta enano', parent: null, nbody: false,
    catalogCanonicalId: 'sbdb:20000001', semiMajorAxisAU: 2.767, periodDays: null,
    radiusKm: 469.7, gmAU: 0, mass: null, density: null, gravity: null, escape: null,
    rotationHours: null, obliquity: null, albedo: null, temp: null, pressure: null,
    color: '#a9b4bd', factKey: null, textureKey: null, highlights: [], extra: [],
    summary: 'Ceres es un planeta enano del cinturón principal. Su posición se calcula con la solución orbital SBDB congelada; las capas solo se activan con un modelo interior publicado y revisado.'
  },
  {
    id: 'haumea', name: 'Haumea', kind: 'dwarf', type: 'Planeta enano', parent: null, nbody: false,
    catalogCanonicalId: 'sbdb:20136108', semiMajorAxisAU: 43.0, periodDays: null,
    radiusKm: 779.5, ellipsoidAxesKm: [1050, 840, 537], gmAU: 0,
    mass: null, density: null, gravity: null, escape: null,
    rotationHours: null, obliquity: null, albedo: null, temp: null, pressure: null,
    color: '#c2b8a8', factKey: null, textureKey: null, highlights: [], extra: [],
    radiusNote: 'Radio equivalente en volumen; ejes triaxiales 1050×840×537 km, no una esfera física.',
    summary: 'Haumea es un planeta enano triaxial. La escena conserva sus ejes publicados como ayuda geométrica; no inventa una esfera ni una orientación de rotación no publicada. Las capas equivalentes se identifican como tales.'
  },
  {
    id: 'makemake', name: 'Makemake', kind: 'dwarf', type: 'Planeta enano', parent: null, nbody: false,
    catalogCanonicalId: 'sbdb:20136472', semiMajorAxisAU: 45.56, periodDays: null,
    radiusKm: 715, gmAU: 0, mass: null, density: null, gravity: null, escape: null,
    rotationHours: null, obliquity: null, albedo: null, temp: null, pressure: null,
    color: '#b9a18e', factKey: null, textureKey: null, highlights: [], extra: [],
    radiusNote: 'Radio nominal del registro SBDB; el modelo radial interior permanece bloqueado por falta de evidencia admisible.',
    summary: 'Makemake es un planeta enano del cinturón de Kuiper. Su posición SBDB no demuestra un modelo interior: el perfil radial permanece bloqueado mientras no exista una fuente científicamente admisible.'
  },
  {
    id: 'eris', name: 'Eris', kind: 'dwarf', type: 'Planeta enano', parent: null, nbody: false,
    catalogCanonicalId: 'sbdb:20136199', semiMajorAxisAU: 67.86, periodDays: null,
    radiusKm: 1163, gmAU: 0, mass: null, density: null, gravity: null, escape: null,
    rotationHours: null, obliquity: null, albedo: null, temp: null, pressure: null,
    color: '#c5cbd2', factKey: null, textureKey: null, highlights: [], extra: [],
    radiusNote: 'R=1163±6 km en el modelo de Nimmo & Brown 2023; las fronteras interiores derivadas no son mediciones directas.',
    summary: 'Eris es un planeta enano del disco disperso. Su posición procede de SBDB; las capas derivadas se presentan con su incertidumbre y nunca como fronteras medidas.'
  }
];

export const ATLAS_BODIES = [...BODIES, ...CATALOG_DWARF_BODIES];
export const ATLAS_BODY_BY_ID = Object.fromEntries(ATLAS_BODIES.map(body => [body.id, body]));
export const CATALOG_CANONICAL_TO_BODY_ID = Object.fromEntries(CATALOG_DWARF_BODIES.map(body => [body.catalogCanonicalId, body.id]));

export const BODY_BY_ID = Object.fromEntries(BODIES.map(body => [body.id, body]));
export const DYNAMIC_BODIES = BODIES.filter(body => body.nbody);

// Conversión de GM publicado en km³/s² a au³/día². No se derivan de masas redondeadas.
const KM_PER_AU = 149597870.7;
for (const body of BODIES) {
  if (body.gm) body.gmAU = body.gm * 86400 * 86400 / (KM_PER_AU ** 3);
  if (body.elements) body.periodDays = 360 / Math.abs(body.rates[3]) * 36525;
  if (body.id === 'pluto') body.periodDays = body.plutoElements.period;
}

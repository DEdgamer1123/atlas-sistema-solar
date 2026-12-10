export const SOURCES = {
  jpl: {
    title: 'Approximate Positions of the Planets — Table 1',
    publisher: 'NASA/JPL Solar System Dynamics',
    url: 'https://ssd.jpl.nasa.gov/planets/approx_pos.html',
    note: 'Elementos y tasas keplerianas, eclíptica y equinoccio J2000. Dominio: 1800–2050. La entrada terrestre es el baricentro Tierra–Luna.'
  },
  sbdb: {
    title: 'Small-Body Database: 134340 Pluto',
    publisher: 'NASA/JPL Solar System Dynamics',
    url: 'https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=134340&full-prec=true',
    note: 'Solución orbital DE441, época JD 2457588.5 TDB. Propagación local de dos cuerpos.'
  },
  satElem: {
    title: 'Planetary Satellite Mean Orbital Parameters',
    publisher: 'NASA/JPL Solar System Dynamics',
    url: 'https://ssd.jpl.nasa.gov/sats/elem/sep.html',
    note: 'Elipses medias en precesión, época 2000-01-01.5 TDB. JPL advierte que no sustituyen a Horizons para efemérides precisas.'
  },
  satPhys: {
    title: 'Planetary Satellite Physical Parameters',
    publisher: 'NASA/JPL Solar System Dynamics',
    url: 'https://ssd.jpl.nasa.gov/sats/phys_par/',
    note: 'GM, radios y densidades con incertidumbre y referencia bibliográfica.'
  },
  de440: {
    title: 'Astrodynamic Parameters — DE440',
    publisher: 'NASA/JPL Solar System Dynamics',
    url: 'https://ssd.jpl.nasa.gov/astro_par.html',
    note: 'Parámetros GM empleados por el integrador newtoniano opcional.'
  },
  de440Spk: {
    title: 'DE440 Planetary Ephemeris — de440.bsp',
    publisher: 'NASA/JPL NAIF',
    url: 'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/de440.bsp',
    note: 'Coeficientes SPK tipo 2 originales, recortados por fecha sin reajuste. Rama DE440 usada por el asset offline.'
  },
  mar099Spk: {
    title: 'MAR099 — Mars Satellite/Planetary SPK',
    publisher: 'NASA/JPL NAIF',
    url: 'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/mar099.bsp',
    note: 'Centro físico de Marte y su cadena baricéntrica; coeficientes originales incrustados.'
  },
  jup365Spk: {
    title: 'JUP365 — Jovian System SPK',
    publisher: 'NASA/JPL NAIF',
    url: 'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/jup365.bsp',
    note: 'Júpiter físico, Io, Europa, Ganimedes y Calisto. Efemérides satelitales de alta precisión.'
  },
  sat441Spk: {
    title: 'SAT441 — Saturnian System SPK',
    publisher: 'NASA/JPL NAIF',
    url: 'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/sat441.bsp',
    note: 'Saturno físico y Titán; coeficientes SPK originales y derivadas analíticas.'
  },
  ura184Spk: {
    title: 'URA184 — Uranian System SPK, part 3',
    publisher: 'NASA/JPL NAIF',
    url: 'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/ura184_part-3.bsp',
    note: 'Rama DE442 operativa para Urano y su Sol asociado, evitando mezclar referencias dinámicas.'
  },
  nep098Spk: {
    title: 'NEP098 — Neptunian System SPK, part 1',
    publisher: 'NASA/JPL NAIF',
    url: 'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/nep098_part-1.bsp',
    note: 'Rama DE442 operativa para Neptuno y Tritón. Sustituye a NEP097 para coincidir con Horizons.'
  },
  plu060Spk: {
    title: 'PLU060 — Pluto System SPK',
    publisher: 'NASA/JPL NAIF',
    url: 'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/plu060.bsp',
    note: 'Centro físico de Plutón. Su cobertura limita el inicio común al 2 de enero de 1800 TDB.'
  },
  spkDoc: {
    title: 'SPK Required Reading — Type 2 Chebyshev States',
    publisher: 'NASA/JPL NAIF',
    url: 'https://naif.jpl.nasa.gov/pub/naif/toolkit_docs/C/req/spk.html',
    note: 'Formato, centros y evaluación de coeficientes Chebyshev. El runtime conserva float64 y deriva el polinomio analíticamente.'
  },
  horizons: {
    title: 'Horizons System',
    publisher: 'NASA/JPL Solar System Dynamics',
    url: 'https://ssd.jpl.nasa.gov/horizons/',
    note: 'Referencia recomendada para efemérides vectoriales de alta fidelidad.'
  },
  iau: {
    title: 'IAU 2015 Resolution B3 — Nominal Conversion Constants',
    publisher: 'International Astronomical Union',
    url: 'https://www.iau.org/common/Uploaded%20files/IAUGA2015-Resolution-B3-recommended-nominal-conversion.pdf',
    note: 'Constantes nominales exactas por definición; no equivalen a mediciones instantáneas.'
  },
  iers: {
    title: 'IERS Bulletin C — UTC−TAI y segundos intercalares',
    publisher: 'International Earth Rotation and Reference Systems Service',
    url: 'https://datacenter.iers.org/data/latestVersion/bulletinC.txt',
    note: 'Tabla TAI−UTC usada por «Ahora». Bulletin C 72 (6 jul 2026): 37 s y sin nuevo salto al final de diciembre de 2026.'
  },
  sofa: {
    title: 'IAU SOFA — Time Scale and Calendar Tools',
    publisher: 'International Astronomical Union / SOFA',
    url: 'https://www.iausofa.org/current-software',
    note: 'Referencia de escalas TT, TDB y TAI. La conversión «Ahora» usa la serie periódica corta documentada en el código.'
  },
  textures: {
    title: 'Free Planet Maps',
    publisher: 'Solar System Scope',
    url: 'https://www.solarsystemscope.com/textures/',
    note: 'Texturas de Sol, planetas, Luna y cielo. CC BY 4.0; reducidas e incrustadas para uso sin conexión.'
  },
  celestia: {
    title: 'CelestiaContent — Texture maps and credits',
    publisher: 'Celestia Project / autores indicados',
    url: 'https://github.com/CelestiaProject/CelestiaContent/blob/master/README',
    note: 'Io: ItzImcool, NASA/JPL/USGS y colaboradores (CC BY 4.0). Europa: John van Vliet. Ganimedes: Askaniy, USGS, Björn Jónsson y Brian Swift (CC BY 3.0). Calisto: Askaniy/John van Vliet. Titán: Askaniy y fuentes Cassini (CC BY 3.0). Mapas reducidos.'
  },
  tritonTexture: {
    title: 'Triton Global Mosaic',
    publisher: 'Lunar and Planetary Institute / Paul Schenk / NASA Voyager 2',
    url: 'https://www.lpi.usra.edu/icy_moons/neptune/triton/',
    note: 'Voyager 2 no observó gran parte del hemisferio norte. Máscara binaria y gris neutro solo en el 38,571310 % sin cobertura; el gris declara ausencia de datos, no albedo medido. CC BY 4.0; crédito conservado.'
  },
  plutoTexture: {
    title: 'PIA11707 — Pluto Color Map',
    publisher: 'NASA/JHUAPL/SwRI — New Horizons Ralph/MVIC',
    url: 'https://photojournal.jpl.nasa.gov/catalog/PIA11707',
    note: 'Mosaico global 5926×2963 recortado a 2:1 y convertido a sRGB. Máscara binaria y gris neutro solo en el 30,234194 % sin cobertura; el gris no es terreno observado. Crédito NASA/JHUAPL/SwRI.'
  },
  wgccre: {
    title: 'pck00011.tpc — IAU WGCCRE 2015 y modelos NAIF asociados',
    publisher: 'NASA/JPL NAIF · IAU WGCCRE · DOI 10.1007/s10569-017-9805-5',
    url: 'https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc',
    note: 'Polo y primer meridiano dependientes de TDB, con términos periódicos. Referencia J2000. Tierra y Luna conservan el modelo anterior incluido por NAIF, no un modelo IERS de alta precisión. Incertidumbre de orientación no propagada; valores de referencia, no medidas instantáneas.'
  }
};

const fact = (body, file) => ({
  title: `${body} Fact Sheet`,
  publisher: 'NASA/NSSDCA — Dr. David R. Williams',
  url: `https://nssdc.gsfc.nasa.gov/planetary/factsheet/${file}`,
  note: 'Valores físicos redondeados y parámetros medios; consultar las notas metodológicas de cada ficha.'
});

export const FACTS = {
  sun: fact('Sun', 'sunfact.html'),
  mercury: fact('Mercury', 'mercuryfact.html'),
  venus: fact('Venus', 'venusfact.html'),
  earth: fact('Earth', 'earthfact.html'),
  moon: fact('Moon', 'moonfact.html'),
  mars: fact('Mars', 'marsfact.html'),
  jupiter: fact('Jupiter', 'jupiterfact.html'),
  saturn: fact('Saturn', 'saturnfact.html'),
  uranus: fact('Uranus', 'uranusfact.html'),
  neptune: fact('Neptune', 'neptunefact.html'),
  pluto: fact('Pluto', 'plutofact.html'),
  galilean: fact('Jovian Satellite', 'joviansatfact.html'),
  titan: fact('Saturnian Satellite', 'saturniansatfact.html'),
  triton: fact('Neptunian Satellite', 'neptuniansatfact.html')
};

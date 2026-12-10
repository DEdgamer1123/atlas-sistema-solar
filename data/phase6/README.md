# Evidencia científica de interiores

Este directorio conserva los contratos, oráculos, coberturas y manifiestos
usados por la aplicación y por las pruebas geométricas.

Los PDF/HTML originales de las fuentes (PREM, papers de Marte, Júpiter, Saturno,
Urano, Neptuno, lunas, etc.) **no se incluyen en este repositorio** para mantener
el clon dentro de los límites de GitHub. Sus URLs, localizadores y SHA-256
congelados están en:

- `interiors-source-manifest-v1.json`
- `interiors-scientific-oracles-v1.json`
- `interior-coverage-v1.json`

La prueba `frozen-source-manifest` del test completo necesita esos archivos y
por eso no se ejecuta en el repositorio público/privado sin la evidencia
externa. Las pruebas `--geometry-only`, `test:features` y la puerta de build
funcionan con los manifiestos incluidos.

La fuente PREM usada para las cuatro capas de la Tierra es:

- Dziewonski, A. M. & Anderson, D. L. (1981), *Preliminary Reference Earth
  Model*, Physics of the Earth and Planetary Interiors 25, 297–356.
- SHA-256 del PDF congelado:
  `3ed8c90ddcaa356662f569e6ddc53cc0c00e0c81a0bf6c69b0ecc8cacce7e914`

No se inventan valores ausentes: los campos desconocidos permanecen `null` y la
interfaz los muestra como «No publicado en este snapshot».

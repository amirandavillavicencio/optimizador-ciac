# Distribución horaria configurable · CIAC v5 (18-12-2026)

## Decisión operativa

El cálculo académico v4 se mantiene: firmas normalizadas por paralelo y contexto, evidencia de presencia potencial, factor 1/√2 para consultorías combinadas, frontera semanal/diaria, búsqueda local y MILP HiGHS en WebAssembly. Se conservan datos, CSS, HTML, tres ventanas, restricciones y tutorías. No se ha cambiado la reconstrucción curricular. Los resultados siguen condicionados por información parcial y enumeración limitada, no son probabilidades de asistencia ni estudiantes únicos.

En Planificación el usuario elige la preferencia (comparar ambas, franjas, tarde o solo académico), alcance de la preferencia (consultorías, reforzamientos o ambos), referencia (semanal, diaria o punto representativo) y pérdida máxima L en puntos porcentuales entre 0 y 100. Por defecto L=0, sin autorización para pérdida positiva. El usuario decide qué propuesta adoptar; no se impone una tarde ni se modifica el horario confirmado.

## Formulación

Para cada servicio solicitado t, sean Q_t los cupos del alcance académico (incluidos los indeterminados), W_t y D_t las unidades ponderadas por cobertura semanal y diaria respectivamente. Los índices existentes son I_W,t = 100 W_t / Q_t e I_D,t = 100 D_t / Q_t. D usa los días de funcionamiento del CIAC, no el número de bloques seleccionados. Si Q_t = 0 el índice no es evaluable y se muestra como tal.

Sea R la planificación académica de referencia encontrada por el motor híbrido. Una alternativa S debe ser factible según constraints.js, conservar los números de actividades por tipo y por reserva de R y cumplir, para cada servicio solicitado:

- I_W,t(S) ≥ I_W,t(R) − L.
- I_D,t(S) ≥ I_D,t(R) − L.

Se reportan ambas diferencias firmadas (referencia menos alternativa), incluso cuando una mejora produce pérdida negativa. No se admite compensar una pérdida excesiva de un servicio o indicador con una mejora de otro. No se altera el conjunto académico Pareto por razones operativas. El límite corresponde a la referencia calculada, no a un óptimo global desconocido. La tolerancia numérica de comparación es 10⁻⁷ pp.

Mañana comprende los bloques 1–8; almuerzo es el bloque 0; tarde comprende 9–16. Para el conjunto de servicios elegido sea n_tb el número de actividades en la franja b. Se comparan dos órdenes lexicográficos:

1. Franjas: maximizar ∑ 1[n_tb > 0], luego minimizar ∑ n_tb² y, en caso de empate, maximizar las actividades de tarde.
2. Tarde: maximizar ∑ n_t,tarde, luego maximizar las franjas ocupadas y minimizar ∑ n_tb².

Son criterios operativos explícitos, no pesos académicos. No se exige un mínimo por franja; si no se encuentra una mejora factible se informa y se conserva la referencia.

La búsqueda posterior parte de hasta cinco soluciones académicas factibles; ensaya reemplazos de una actividad por vez conservando el bucket y las fijaciones, con evaluación incremental de unidades. Cuando corresponde verifica asignación directa o repara simultáneamente los tutores con el método existente. Comprueba nuevamente las restricciones y los índices recomputados antes de mostrar la alternativa. Límite adicional por objetivo: 1,4 s, 12 millones de visitas de unidades, hasta 12 iteraciones por semilla y 24 reparaciones de asignación. La búsqueda corre en el Web Worker del motor; el resultado parcial también incluye las alternativas de búsqueda local si falla el MILP. Las alternativas operativas son aproximadas: no se certifica su óptimo ni una imposibilidad si no aparecen. No se añaden dependencias.

## Resultados reproducibles

npm test: 19 pruebas aprobadas, incluidas las 15 originales y cuatro nuevas. Las nuevas verifican tolerancias 0, 0,6 y 2 pp con 10 consultorías en ambos campus, frontera intacta, modo desactivado, rechazo de tolerancia inválida, índices recalculados, reservas, fijaciones, bloqueos, tutores con capacidad limitada, y escenarios de consulta/refuerzo incompletos de 6 de 7 actividades. Los valores positivos son escenarios de prueba, no valores predeterminados.

Búsqueda local, 10 consultorías, 5 días, apertura 3–11 lunes a miércoles y 3–9 jueves y viernes, referencia semanal, tolerancia 0,6 pp:

| Campus | Plan | Mañana / almuerzo / tarde | I semanal (%) | I diario (%) |
|---|---|---|---:|---:|
| Vitacura | Referencia | 5 / 5 / 0 | 91,6049 | 52,7666 |
| Vitacura | Franjas | 4 / 4 / 2 | 91,3203 | 52,2958 |
| San Joaquín | Referencia | 5 / 4 / 1 | 98,3219 | 48,8227 |
| San Joaquín | Franjas | 3 / 3 / 4 | 97,8161 | 49,3953 |

En ambos campus las opciones respetan 0,6 pp por indicador; en San Joaquín mejora el índice diario. Con L=0 el ensayo local no encontró otra distribución superior bajo las dos restricciones simultáneas; no es una prueba de inexistencia. El MILP académico puede mejorar la referencia y cambiar la alternativa.

## Límites vigentes

El cálculo conserva 70/120 contextos truncados en Vitacura y 351/663 en San Joaquín en la revisión precedente. Son índices de las firmas modeladas y no un censo de todas las trayectorias. La validez operativa del nuevo criterio no depende de afirmar exhaustividad curricular. Validación institucional posterior recomendada con datos de asistencia reales, sin usarlos ficticiamente en esta versión. La preferencia temporal hace explícito el intercambio decidido por el CIAC; no demuestra que una franja produzca más asistencia real.

## Validación Chromium (158, headless)

Nueve escenarios de ejecución híbrida reales, incluidos ocho combinando campus/modo/reforzamientos y uno con descarga WASM fallida (HTTP 503). Todos respetaron restricciones y tolerancia; la frontera académica no presentó dominación interna, las fijaciones persistieron y no hubo errores de página.

| Campus | Modalidad | Refuerzos solicitados | Fallo WASM | Tiempo (s) | RSS pico MiB | Pulso máximo (ms) | Alternativas operativas |
|---|---|---:|---|---:|---:|---:|---:|
| Santiago Vitacura | academic | 0 | no | 13.69 | 1044 | 130 | 1 |
| Santiago Vitacura | staffed | 0 | no | 12.35 | 740 | 28 | 0 |
| Santiago Vitacura | academic | 4 | no | 9.79 | 1025 | 28 | 1 |
| Santiago Vitacura | staffed | 3 | no | 11.85 | 823 | 31 | 0 |
| Santiago San Joaquín | academic | 0 | no | 13.29 | 984 | 36 | 1 |
| Santiago San Joaquín | staffed | 0 | no | 6.47 | 625 | 25 | 0 |
| Santiago San Joaquín | academic | 4 | no | 8.44 | 826 | 29 | 1 |
| Santiago San Joaquín | staffed | 3 | no | 8.90 | 704 | 27 | 0 |
| Santiago Vitacura | academic | 0 | sí | 1.17 | 702 | 25 | 1 |

RSS sumado de procesos Chromium, incluye memoria compartida y no representa el consumo exclusivo del motor. La medición incluye concurrencia de pruebas; no garantiza el desempeño en equipos institucionales. Fallo WASM: se obtuvo una alternativa local sin perder las propuestas académicas.

Caso Vitacura híbrido, L=0,6 pp: referencia semanal 5/5/0, W=1855, D=1109,64; alternativa 5/4/1, W=1849,24, D=1110,08; pérdida semanal 0,2847 pp y mejora diaria 0,0215 pp.

Flujo real de interfaz: selección de campus, apertura, 10 bloques, configuración de 2 pp, generación híbrida, comparación, elección de la alternativa, análisis integrado y persistencia tras recarga, sin errores, en ambos campus. Santiago Vitacura: 14.36 s; Santiago San Joaquín: 13.58 s.

Reproducir con npm test y, con Python/Playwright y Chromium instalados, tests/browser_validation.py y tests/browser_distribution.py. La publicación se autoriza como herramienta de planificación, no como certificación de disponibilidad individual.

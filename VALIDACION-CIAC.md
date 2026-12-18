# Informe de validación prepublicación · CIAC · 18/12/2026

**Resultado de la puerta de publicación: mantener en rama independiente.** Se resuelve el defecto de eliminación de dominios horarios conocidos; las pruebas operativas y matemáticas del modelo de testigos devuelto son satisfactorias. No se certifica estabilidad académica frente a los límites de reconstrucción ni la completitud de la fuente. No corresponde presentar estos resultados como una estimación estable de disponibilidad de las trayectorias curriculares completas. No se integra en main, no se despliega GitHub Pages ni se declara verificada una versión pública nueva.

## 1. Integridad: omisión anterior y corrección

Comparación sobre el mismo JSON 2027-1, sin modificar sus valores. La versión v3 omitía un dominio conocido cuando la combinación excedía las cotas; además, volvía al horario base cuando faltaba un testigo curricular. La variante corregida explora todos los dominios observados mediante DFS memoizada y solo admite testigos terminales compatibles. No sustituye contextos coincidentes incompatibles o sin testigo por el horario base aislado. La corrección evita que el límite computacional, por sí mismo, elimine una clase conocida de un testigo. No descubre las asignaturas faltantes en la fuente.

| Campus | Firmas v3 → v4 | Cupos modelados v3 → v4 | Paralelos v4 verificables/parciales/indeterminados | Contextos enumerados | Truncados | Incompatibles |
|---|---:|---:|---:|---:|---:|---:|
| Vitacura | 5.668 → 19.546 | 2.025 → 1.855 | 0 / 42 / 4 | 120 | 70 | 10 |
| San Joaquín | 6.389 → 20.298 | 5.959 → 5.859 | 0 / 124 / 2 | 663 | 351 | 260 |

El historial v3 contiene 140 etiquetas curriculares de Vitacura y 1.185 de San Joaquín con al menos un dominio omitido por cómputo (etiquetas, no contextos distintos: una misma combinación puede repetirse en mallas). En v4 ningún testigo omite dominios conocidos por presupuesto.

Comparación de celdas paralelo/franja con evidencia positiva de oportunidad en v3 pero sin testigo positivo en v4: 77 Vitacura, 451 San Joaquín. A la inversa: 39 Vitacura, 667 San Joaquín. Esto evidencia que la omisión alteraba las recomendaciones en ambas direcciones; las celdas sin testigo v4 no demuestran imposibilidad real.

Manteniendo el **mismo horario** de alcance semanal encontrado en v3, el nuevo cálculo reduce su W de 2.024,26 a 1.844,89 en Vitacura (−179,37 unidades, −8,86%) y de 5.945,10 a 5.785,63 en San Joaquín (−159,47, −2,68%). Para el mismo horario de máximo diario v3, D pasa de 1.270,17 a 1.277,11 en Vitacura y de 3.716,80 a 3.870,43 en San Joaquín. No toda diferencia es una sobreestimación: reconstituir clases puede revelar presencia potencial, además de conflictos. La máxima cobertura semanal de v4 está acotada por los cupos con testigo, 1.855 y 5.859. Respecto de todos los cupos, los techos de evidencia son 91,60% y 98,32%. No son techos de disponibilidad real.

## 2. Sensibilidad

Restricciones comunes: diez consultorías, sin refuerzos ni tutores, apertura 3-4 a 11-12 lunes a miércoles y 3-4 a 9-10 jueves y viernes. Sin cuotas, bloqueos adicionales ni reservas. W y D se expresan en unidades estructurales ponderadas por cupo. Se reporta el mejor W o D **hallado por búsqueda local** y la distribución de cada horario (M/A/T: mañana, almuerzo, tarde), no se afirma certificado global.


### Santiago Vitacura

| Escenario | Firmas | Contextos truncados | W máx local | M/A/T (W) | D máx local | M/A/T (D) |
|---|---:|---:|---:|---|---:|---|
| Base 32.000 | 19546 | 70 | 1855.00 | 5/5/0 | 1282.62 | 5/5/0 |
| Límite bajo 8.000 | 5154 | 85 | 1855.00 | 5/5/0 | 1290.98 | 5/5/0 |
| Límite alto 64.000 | 35833 | 59 | 1854.07 | 5/4/1 | 1278.03 | 5/5/0 |
| Solo entre clases | 13215 | 70 | 1783.73 | 4/5/1 | 1085.13 | 5/5/0 |
| Mismo día | 19793 | 70 | 1855.00 | 3/5/2 | 1517.66 | 4/5/1 |
| Combinada = 0,5 | 19546 | 70 | 1855.00 | 5/5/0 | 1226.25 | 5/5/0 |
| Combinada = 1 | 19546 | 70 | 1855.00 | 5/5/0 | 1576.32 | 5/5/0 |
| Peso igual por firma de la unión | 19546 | 70 | 1854.77 | 6/4/0 | 1308.22 | 5/5/0 |

### Santiago San Joaquín

| Escenario | Firmas | Contextos truncados | W máx local | M/A/T (W) | D máx local | M/A/T (D) |
|---|---:|---:|---:|---|---:|---|
| Base 32.000 | 20298 | 351 | 5859.00 | 5/4/1 | 4159.76 | 5/4/1 |
| Límite bajo 8.000 | 5390 | 381 | 5859.00 | 3/5/2 | 4145.60 | 5/4/1 |
| Límite alto 64.000 | 38797 | 340 | 5855.54 | 4/5/1 | 4107.35 | 5/4/1 |
| Solo entre clases | 16876 | 351 | 5768.38 | 4/5/1 | 3572.01 | 4/5/1 |
| Mismo día | 20417 | 351 | 5859.00 | 3/5/2 | 4674.07 | 4/5/1 |
| Combinada = 0,5 | 20298 | 351 | 5859.00 | 4/4/2 | 4071.11 | 5/4/1 |
| Combinada = 1 | 20298 | 351 | 5859.00 | 6/3/1 | 5235.47 | 5/4/1 |
| Peso igual por firma de la unión | 20298 | 351 | 5859.00 | 5/4/1 | 4163.66 | 5/4/1 |

Las variantes de presupuesto cambian estados/transiciones/firmas respectivamente: bajo 256/32.768/8.000, base 2.048/262.144/32.000, alto 8.192/1.048.576/64.000. Las demás variantes mantienen el presupuesto base. La definición mismo día es exploratoria y concede presencia potencial con evidencia menos fuerte; no es una mejora empíricamente verificada. El factor 1 no aplica ningún ajuste a la actividad combinada; se mantiene 1/√2 en el motor.

El límite alto frente al base añade evidencia positiva en 17 celdas de Vitacura y 188 de San Joaquín; modifica la fracción estructural de 976 y 3.156 celdas respectivamente. Vitacura pasa de 70 a 59 contextos truncados; San Joaquín de 351 a 340. Los mejores puntajes semanales son cercanos al techo del alcance modelado, lo que permite muchos empates. Aun así, las franjas seleccionadas y la otra coordenada de algunas propuestas cambian notablemente. Las diferencias no permiten atribuir el efecto solo al solver: también cambia el universo evaluado. El límite alto es más costoso y no resuelve la incertidumbre. El método propuesto siguiente es enumerar firmas mediante proyección exacta sobre las franjas de decisión, usando un diagrama de decisión/memoización por dominios pendientes y cotas de existencia por franja; si no se obtiene exhaustividad, declarar una cota o intervalo por conjunto de testigos y evitar interpretar su media como distribución. Se requiere comprobar vinculación de componentes y los horarios faltantes con la fuente académica. No se aplica una nueva ponderación ni una cuota para ocultar esa sensibilidad.

## 3. Vitacura: mejores planes con y sin al menos un bloque de tarde

Aquí se exige exactamente diez consultorías. La única restricción experimental cambia entre cero bloques de tarde y al menos uno. Esas filas MILP existen exclusivamente en el script de auditoría, nunca en el planificador normal. Los horarios tienen el mismo J y conjunto de cupos. Ambos problemas se resolvieron por separado para cada objetivo, manteniendo todos los recursos. Se documentan los estados y cotas de HiGHS; la certificación es del modelo finito de testigos, no de la trayectoria real.

| Objetivo primario | Sin tarde | Con tarde | Diferencia | Estado del primario |
|---|---:|---:|---:|---|
| W | 1.855,00 | 1.855,00 | 0,00 | Óptimo en ambos |
| D | 1.282,62 | 1.270,61 | 12,01 | Óptimo en ambos |

Para maximizar W sin tarde, el solver encontró M/A/T 5/5/0; con tarde 4/5/1. Para D, respectivamente 5/5/0 y 4/5/1. El índice diario sobre todos los cupos es 63,34% frente a 62,75% (0,59 puntos porcentuales). La tarde no está descartada por el alcance semanal: el máximo es idéntico. Si la prioridad es el diario, forzar una tarde sí pierde 12,01 unidades ponderadas en estos testigos. No son 12 personas ni una probabilidad.

Refinamiento al máximo W: el mejor D sin tarde es 1.138,112868 (estado óptimo, cota 1.138,112871). Con tarde se obtiene D=1.114,322731, cota 1.114,322742, estado óptimo de HiGHS pero diferencia 0,000011 ligeramente superior a la tolerancia absoluta de 0,00001 del script independiente; se informa como factible con esa cota, no se etiqueta certificado por ese script. La pérdida del segundo objetivo es al menos 23,790126 frente al mejor D sin tarde al mantener W máximo. En términos matemáticos, la unión de firmas semanales admite cubrir el mismo alcance con tarde: la actividad sustituida cambia qué firmas se atienden en días diferentes; la cobertura diaria suma máximos por día, por lo que su beneficio marginal es distinto.

Interpretación: no existe un único horario correcto. Otras definiciones de presencia, factor o presupuestos sí seleccionan tardes. No se trata de una recomendación universal sobre la tarde en Vitacura.

## 4. Sensibilidad al límite del MILP

| Tiempo solicitado | Tiempo observado de optimización (s) | W extremo | D de ese plan W extremo | Máximo D encontrado |
|---:|---:|---:|---:|---:|
| 1 s | 0.58 | 1855.00 | 1068.52 | 1282.62 |
| 5 s | 4.93 | 1855.00 | 1068.52 | 1282.62 |
| 12 s | 11.92 | 1855.00 | 1109.64 | 1282.62 |

Con 1 o 5 s se mantiene la frontera local; con 12 s se encuentra una mejora de D manteniendo W, no se prueba la frontera completa. El solver puede conservar los puntos locales con mejor resultado si el candidato de MILP no los domina. El refinamiento numérico y la validación de condiciones impiden etiquetar heurísticas como óptimos.

## 5. Tutorías y restricciones

Caso abstracto de regresión: tres actividades, tutores a/b/c con carga máxima uno, actividades iniciales 0:3→a, 0:5→b y pendiente 0:7 solo admisible para a. Ninguna adición directa es factible. Reasignación simultánea del nuevo buscador: 0:3→b, 0:5→c y 0:7→a. Es factible con los límites originales; fijar la primera asignación hace imposible esa reparación. Este caso matemático no representa datos de tutores reales.

En ambos campus, en casos pequeños con dos actividades y tutores se enumeraron las asignaciones posibles y se contrastaron los puntos retornados por MILP con la frontera exacta. Se comprobó la suma de servicios sin tutores con recálculo independiente y la validación original. En escenarios restringidos de Chromium, se aplicó una reserva Matemática y (si procede) otra MAT070, bloqueos, fijación con tutor, descarte, dos tutores con cargas máximas tres, máximo dos consultorías y un reforzamiento cada uno, límite diario y consecutivo dos, pares deshabilitados. Sin refuerzo se completan cuatro; con 4 consultorías y 3 reforzamientos se completan seis (4+2): uno queda pendiente. Los extremos de ese caso limitado reciben certificados de subproblema. No se añadió tutor ni se relajó regla alguna.

## 6. Chromium real y rendimiento

Chromium 158.0.8127.0 headless, aplicación servida por HTTP local, Linux del entorno de trabajo. El script usa una página real, workers de módulos y el WASM original limitado. Ocho combinaciones campus/servicio/modo y fallo HTTP 503 del WASM. Las pruebas académicas solicitan 10/0 o 10/4; con tutores 4/0 o 4/3. Se comprueban cantidad, restricciones, fijaciones y no dominancia en las propuestas retornadas. Los dos casos académicos mixtos inicialmente tuvieron un exceso de presupuesto MILP en Vitacura; se corrigió con separación matemática de los servicios sin tutores, y se volvieron a ejecutar ambos. En la versión final se ejecutaron ambos subproblemas primarios y se completó el worker.

| Campus | Modalidad | C/R solicitados | Actividades | Parseo (ms) | Local (s) | Final (s) | Mayor pausa de pulso (ms) | Pico RSS árbol Chromium (MiB) | W máx | D máx |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Santiago Vitacura | academic | 10/0 | 10 | 338 | 1.04 | 13.57 | 204 | 1030 | 1855.00 | 1282.62 |
| Santiago Vitacura | staffed | 4/0 | 4 | 239 | 0.45 | 12.11 | 28 | 824 | 1752.97 | 691.65 |
| Santiago Vitacura | staffed | 4/3 | 6 | 286 | 0.50 | 11.84 | 29 | 800 | 1992.97 | 787.65 |
| Santiago San Joaquín | academic | 10/0 | 10 | 252 | 1.07 | 13.01 | 34 | 1000 | 5859.00 | 4169.68 |
| Santiago San Joaquín | staffed | 4/0 | 4 | 254 | 0.44 | 6.69 | 26 | 806 | 5595.54 | 2094.76 |
| Santiago San Joaquín | staffed | 4/3 | 6 | 272 | 0.54 | 9.10 | 28 | 649 | 6785.54 | 2570.76 |
| Santiago Vitacura | academic | 10/4 | 14 | 347 | 1.60 | 9.80 | 171 | 1018 | 2834.05 | 1491.97 |
| Santiago San Joaquín | academic | 10/4 | 14 | 264 | 1.40 | 7.89 | 32 | 986 | 9878.52 | 5121.68 |
| Santiago Vitacura | academic fallo WASM | 10/0 | 10 | 367 | 1.00 | 1.03 | 229 | 493 | 1855.00 | 1282.62 |

El RSS sumado del árbol Chromium incluye memoria compartida y memoria de procesos retenidos entre casos; no mide memoria exclusiva del motor. El pico observado cercano a 1 GiB y los pulsos ocasionales sobre 200 ms justifican pruebas en equipos institucionales antes de despliegue. Se midió un pulso JavaScript cada 25 ms desde el envío al worker; parseo curricular en el hilo de página se mide por separado, no se afirma que sea asíncrono. Los tiempos dependen de carga y ejecución headless. Prueba de fallo: 503 en descarga WASM, el worker devuelve diez actividades locales válidas en ~1 s, sin error de página. Recuperación por watchdog también observada durante una iteración previa del modelo mixto. No se simulan fallos de memoria de todo el navegador.

Se ejercitó también la UI real en ambos campus: tres secciones Planificación, Horarios recomendados, Tutores, cambio de campus, apertura/cantidad, generación, comparación, análisis integrado, detalle curricular y marginal, sin errores de página. No se han probado todos los navegadores, tamaños o equipos institucionales. Ninguna prueba se ejecutó en GitHub Pages porque no se publica esta revisión.

## 7. Regresión y decisión

15 pruebas automatizadas, incluidas las siete regresiones originales, cuatro de la revisión anterior y cuatro de validación adicional. El modelo de testigos finito y las asignaciones operativas son válidos en los escenarios ensayados. Para códigos y datos se verifican los hashes de git de datos originales, CSS, constraints e index, respectivamente `79be7ecd7df6fde12496a8431a09a7d04163d128`, `b8f2ce2c2297c91f9fecff04536474f590e9ad1c`, `e29640eeea37008b39b2e7b72412dadea96d4d2f`, `8a9e5285f0c634d23d00ba154f9feba4c2bf7788`.

Condición de publicación no satisfecha: 70 de 120 y 351 de 663 contextos enumerados siguen truncados, y no hay contextos completos verificables en la fuente actual. Aunque la omisión artificial de dominios se ha resuelto, las decisiones de franja y algunas coordenadas cambian al ampliar el límite. El peso uniforme de los testigos retenidos depende de un conjunto no exhaustivo, no es una estimación de la distribución de trayectorias completas. Publicar como nuevo motor institucional sin resolver esta sensibilidad supondría dar una certeza que las pruebas no respaldan. Se conserva el trabajo en la rama, con los resultados reproducibles. Próximo paso: reducir la dependencia de orden y presupuesto por representación exacta de firmas o cotas explícitas de incertidumbre, y validar en equipos del CIAC. El aspecto visual, las tres ventanas, funcionalidades y los datos originales permanecen.

Resultados sin datos personales: [sensibilidad](tests/results/sensitivity.jsonl), [refinamiento tarde](tests/results/afternoon-lex.jsonl) y [mediciones Chromium](tests/results/browser.jsonl). Las métricas de rendimiento proceden de diferentes ejecuciones y algunos casos coincidieron con otros análisis de cálculo; son orientativas, no garantía de desempeño.

## 8. Decisión posterior (18-12-2026)

La suspensión anterior corresponde al commit feae9b4 y permanece como antecedente. El responsable del CIAC autorizó continuar con una preferencia operativa configurable sin exigir nueva investigación curricular previa al despliegue. Las limitaciones y resultados de sensibilidad anteriores siguen vigentes. La revisión y validación de la nueva preferencia se documentan en [DISTRIBUCION-CIAC.md](DISTRIBUCION-CIAC.md).

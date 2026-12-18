# Motor híbrido de planificación CIAC · 2027-1

Rama de revisión `feature/motor-hibrido-ciac`, base `9f5737e5e1d0836743e9b46a4c6145841d63250f`. El archivo de horarios, CSS, estructura HTML y autoridad operativa `constraints.js` permanecen sin cambios. No se publican nuevas versiones en main desde esta rama.

## 1. Unidad académica y calidad de los datos

Sea p un paralelo base con cupo registrado q_p. Se agrupan dos bloques académicos consecutivos como una franja CIAC; el almuerzo es independiente. No se cuentan complementarios como nuevos paralelos base. No se conoce la inscripción individual, la asignación real de secciones ni la demanda. El cupo es un peso de la oferta registrada y no es una persona ni un estudiante único.

Una trayectoria candidata fija el paralelo p y elige una alternativa horaria compatible por cada asignatura/componente observado en la malla correspondiente al campus, carrera, plan y semestre. Se comprueban códigos, componentes (incluidos correquisitos explícitos observados), equivalencias no ambiguas, filas por tipo de actividad y ausencia de cruces horarios. No se supone que todos los alumnos siguen la malla ni que cualquier combinación es realmente inscribible. Se deduplican máscaras de horario. Horarios sin cupo positivo, sin filas o con filas inválidas no aportan dominios válidos.

Estados:

- Verificable **en el alcance curricular registrado**: más de una asignatura declarada, todos los dominios y componentes requeridos resueltos, sin discrepancias de filas y sin omisiones de cálculo; compatibilidad con el paralelo. No certifica matrícula individual.
- Parcial: falta una asignatura, componente, equivalencia inequívoca, consistencia de filas o dominio omitido por el presupuesto. Se enumeran solo las combinaciones de los dominios retenidos y se documentan faltantes. Si ningún contexto compatible queda, puede evaluarse el paralelo y los componentes observados como proyección parcial. No se reconstruye una trayectoria completa ficticia.
- Indeterminado: ni siquiera una proyección compatible puede establecerse. Se excluye del índice condicionado, que informa los cupos excluidos y la cantidad de contextos no resueltos. No equivale a disponibilidad cero ni confirmada.

Para evitar explosión de combinaciones, el cálculo limita a 512 máscaras por contexto (también ajustado al presupuesto por paralelo), 65.536 transiciones, 4.096 contextos y 24.000 firmas en total. Se procesan dominios por número de máscaras, luego por código; si un dominio excede el límite se omite por completo y se registra. No se toma una muestra aleatoria como si fuera el universo. Esta proyección puede cambiar los límites de oportunidad: no son garantías para las trayectorias completas desconocidas. Los índices de ambos campus son condicionales porque no hay contextos curriculares completos que superen las comprobaciones. La comparación es sobre el universo modelado y la misma información, no sobre asistencia real.

## 2. Oportunidad estructural, presencia y proximidad

Para cada patrón observado r y franja s:

- A(r,s)=1 si no hay choque entre s y las clases/componentes observados del patrón. En un contexto parcial, A no acredita disponibilidad académica: falta conocer asignaturas y actividades.
- V(r,s)=1 si hay clase anterior y posterior el mismo día (ventana entre clases).
- B(r,s)=1 si la franja inmediatamente anterior o posterior de la grilla contiene clase (adyacencia). La grilla incluye almuerzo.
- H(r,s)=1 si existe actividad académica observada ese día. H por sí sola no acredita presencia en la franja.
- E(r,s)=A(r,s) × indicador(V(r,s) o B(r,s)). Se interpreta como evidencia de oportunidad estructural condicionada a lo observado. No acredita presencia efectiva; traslados o compromisos fuera del horario son desconocidos.
- La distancia en minutos a la última clase anterior y a la siguiente posterior, donde se conocen horas, es descriptiva, separada de E. No hay 1/Δ ni ponderaciones por ventana anterior, posterior o intermedia.

A, V, B, H y la distancia se muestran como evidencia separada; el mapa de calor cuenta paralelos con al menos una firma que permite E, no la suma de beneficios marginales semanales. Para cada contexto, se usa una firma formada por la máscara E y la máscara de días de actividad académica. Se deduplican firmas dentro del contexto y contextos con idéntico conjunto de firmas. No se pondera la frecuencia combinatoria ni la multiplicidad de carreras/menciones equivalentes: C_p contextos distintos, cada uno con R_pc firmas distintas, reciben peso q_p/(C_p R_pc). Así la suma de pesos vuelve a q_p una vez por paralelo y tipo de servicio. Consultoría y reforzamiento se consideran dos oportunidades de apoyo distintas; sumar sus objetivos no suma personas únicas ni cupos de atención CIAC. El conjunto de paralelos de cada tipo respeta sus reservas y asignaturas habilitadas.

## 3. Objetivos e indicadores

Sea X un conjunto de actividades seleccionadas y T el tipo de servicio. Una actividad pertenece al alcance del paralelo si coincide con su disciplina (consultoría) o asignatura (reforzamiento). Para una actividad k en s, se define v(r,k)=E(r,s) si coincide; en otro caso 0. Para consultorías combinadas se conserva a_k=1/√2; para las demás a_k=1. Este ajuste académico estimado no altera E ni los índices estructurales. No hay evidencia empírica de que mida capacidad de atención o asistencia.

- Cobertura estructural semanal de una firma: w_r=indicador(existe k en X_T con v(r,k)=1).
- Cobertura estructural en día d: h_rd=indicador(existe k ese día con v(r,k)=1).
- Alcance semanal ajustado: W_r=max_k(a_k v(r,k)), con máximo vacío = 0.
- Oportunidad diaria ajustada: D_r=(1/J) suma_d max_{k del día d}(a_k v(r,k)), donde J es la cantidad de días de funcionamiento del CIAC según apertura y cierre. Bloqueos restringen el dominio de candidatos, no modifican el calendario de funcionamiento general. Se evita sumar repetidamente las mismas oportunidades en un día o semana.
- Objetivos W(X)=suma_{T,p,c,r} q_p/(C_p R_pc) W_r y D(X)=suma análoga de D_r. Unidades ponderadas por cupo. El factor combinado se implementa como dos capas exactas de máxima cobertura: capa de cualquier actividad con peso a=1/√2 y capa individual con peso 1−a. Ambas idénticas para los reforzamientos, por lo que su suma es uno. Si una individual ya cubre la firma, agregar una combinada no vuelve a contar el cupo.
- Índice semanal/diario ajustado por servicio: 100 × objetivo de ese servicio / suma de cupos modelados del servicio. Si el denominador es cero se devuelve null.
- Mínimo, media estructural y máximo por paralelo: min_r, media por contexto y firma, max_r de w_r y de (suma_d h_rd)/J. Se agregan por cupo y se dividen por cupos modelados. No son límites de disponibilidad real ni proporciones de estudiantes. El mínimo no es objetivo exclusivo; penalizaría todos los contextos por la existencia de una firma extrema.
- Diario complementario: para cada firma con días abiertos que tienen actividad académica observada, se divide suma_d h_rd por el número de esos días; se promedia solo sobre firmas con denominador positivo, normalizado por paralelo. Se indica la base de cupos correspondiente. También se calcula una versión ajustada. Este indicador permite interpretar oportunidades en días académicos; el diario principal representa alcance respecto de los días de funcionamiento del CIAC y compara calendarios con los mismos recursos. No se imputan días desconocidos.

## 4. Problema entero, búsqueda y frontera

Variables binarias x_k (actividad), y_kt (actividad/tutor competente y disponible). Cada unidad u es un conjunto de candidatos intercambiables para una capa de cobertura; se agregan conjuntos de candidatos iguales. Variable de cobertura z_u continua entre 0 y 1, z_u ≤ suma_{k cubre u} x_k. Las ponderaciones no negativas garantizan la máxima cobertura en la coordenada maximizada. W=sum_u w_u z_u; D=sum_u d_u z_u; en la verificación independiente se recalculan exactamente ambas coordenadas a partir de las actividades.

Restricciones: topes por reserva/recurso, número de actividades del mismo tipo por franja ≤1, apertura y bloqueos, disciplinas/combinaciones/asignaturas permitidas, fijaciones y descartes. En modo con tutores, sum_t y_kt = x_k; y solo para competencia/disponibilidad, carga semanal y por tipo, carga diaria, una actividad por tutor/franja y ventanas de consecutividad. Consultoría y reforzamiento pueden coexistir con tutores distintos. Las reservas no ocupadas quedan pendientes; no se transfieren a otras disciplinas. Todos los resultados retornados se validan con `constraints.js`, igual que las ediciones manuales. Sin solución completa se prioriza el número máximo encontrado dentro de las capacidades solicitadas; el óptimo de cantidad solo se certifica si se llega al total solicitado o el MILP lo demuestra.

La construcción local prueba tres órdenes (intercalado y ambos órdenes por servicio), seguida de hasta ocho iteraciones de sustitución, traslado, intercambio de franjas y reparación de carga, con presupuesto de 25 millones de visitas de unidades en cada búsqueda. Evalúa ambos extremos lexicográficos y umbrales intermedios semanales. Se prefiere mayor cantidad completada y, a igualdad, la coordenada primaria y luego la secundaria. Los desempates deterministas de candidatas equivalentes usan disciplina individual y clave estable; no hay cuota horaria. El conjunto de soluciones encontradas se filtra por dominancia (W y D, con tolerancia numérica 1e-7). Se conservan hasta cinco representantes, extremos y puntos interiores. Los cuartos del intervalo semanal sirven para elegir subproblemas ε, no son pesos de objetivos ni cuotas. El punto representativo es el central por orden de los encontrados, no una suma de índices ni una recomendación superior a todos.

MILP inicia desde una solución local, prueba cantidad cuando faltan actividades, los extremos y subproblemas ε con resolución lexicográfica si hay certificado primario. Un punto con certificado lexicográfico se etiqueta certificado **solo respecto del subproblema y universo de firmas modelados**; una solución con tiempo agotado es factible sin certificado. No se certifica el Pareto completo. Se reemplaza un punto local solo si otra solución válida lo domina o tiene el mismo vector y certificado superior; también pueden añadirse puntos no dominados. Las alternativas manuales se indican como tales.

`worker.js` entrega primero la solución local; el worker hijo ejecuta HiGHS. Límite entero de 12 s (por llamada 2,4 s; watchdog 12,6 s desde el inicio del worker hijo), tiempo externo de 19 s; la lectura/modelado y la finalización pueden añadir tiempo. La memoria lineal WASM está limitada a 8.192 páginas de 64 KiB = 512 MiB, verificada en su sección de memoria antes de instanciar. No es un límite de memoria total del proceso del navegador: los objetos JS quedan acotados por 40.000 variables, 45.000 filas, 700.000 términos, 10 millones de caracteres LP y las cotas de enumeración. Se rechazan modelos que excedan el presupuesto o formatos de memoria no reconocidos. Si hay error, bloqueo o tiempo agotado se termina el worker y se retiene la frontera factible disponible. El navegador debe admitir workers de módulos, BigInt, WASM y DecompressionStream; ante incompatibilidad de MILP queda la solución local. No se promete un óptimo global ni una cota temporal idéntica en todos los equipos.

## 5. Explicación por actividad

Para k en X, aporte marginal vectorial Δ_k=(W(X)−W(X\\{k}), D(X)−D(X\\{k})). Para cada candidato k' de la misma reserva/recurso, se comprueba `constraints.js` al reemplazar k por k', incluida la asignación de tutor compatible; se muestran representaciones no dominadas de ese menú de sustituciones, sus ganancias/pérdidas respecto al horario actual, evidencia curricular y disciplina. No se confunde un bloque con muchos paralelos posibles con alto beneficio marginal. Las alternativas son cambios de una actividad, no una nueva búsqueda global con reasignación integral de tutores. Los bloqueos y fijaciones se conservan hasta modificación explícita.

## 6. Dependencias y reproducibilidad

`highs@1.16.1` (HiGHS-JS, MIT): paquete local; wrapper original `vendor/highs.mjs`, WASM comprimido en `vendor/highs.wasm.gz`, licencia `vendor/HiGHS-JS-LICENSE.txt`. Se descomprime en navegador, se limita la memoria y se crea una URL temporal Blob del WASM; no hay CDN ni dependencia de un servicio externo. SHA-256 del wrapper: `2ff9053ac85e9474a4ad9b373c5ed85b71e3c49c549b61d4551301debb6bbaf5`. SHA-256 WASM comprimido: `b623ed2131ae478954507ae8229ae4f565eeaa79d11cc553dce596b8c010a19c`.

`npm test` ejecuta la regresión original y la comparación independiente de objetivos, deduplicación, mínimos/media/máximos, denominador, frontera, contrafactual y MILP vs enumeración exacta de un bloque de datos reales en ambos campus. Pruebas de navegador: desde la raíz, con Python y Playwright instalados (solo desarrollo), ejecutar `python tests/browser_academic.py` y `python tests/browser_staffed.py`; opcional `CHROMIUM_PATH` apunta al ejecutable Chromium local. Los tutores de las pruebas son únicamente la configuración de prueba aislada de la regresión original, no registros reales ni datos académicos originales. Las mediciones dependen de equipo y carga.

## 7. Resultados de verificación

11 de 11 pruebas Node superadas (7 originales y 4 nuevas); en ambos campus un caso MILP pequeño certificado coincide con la enumeración exacta. Chromium 158, navegador headless real con aplicación servida localmente por HTTP. No se probaron otros navegadores ni equipos institucionales.

| Campus | Paralelos verificables / parciales / indeterminados | Cupos modelados | Firmas | Contextos enumerados | Mallas completas según comprobaciones |
|---|---:|---:|---:|---:|---:|
| Santiago Vitacura | 0 / 46 / 0 | 2025 | 5668 | 124 | 0 de 31 |
| Santiago San Joaquín | 0 / 126 / 0 | 5959 | 6389 | 665 | 0 de 63 |

Apertura común: lunes a miércoles 3-4 a 11-12, jueves y viernes 3-4 a 9-10; sin reservas ni tutores, 10 consultorías con 0 o 4 reforzamientos. No se fijó distribución por franja. Los objetivos están en unidades ponderadas por cupo, no porcentajes.

| Campus | C/R | Local (s)* | Híbrido (s)* | Mejor W local → híbrido | Mejor D local → híbrido |
|---|---:|---:|---:|---:|---:|
| Santiago Vitacura | 10/0 | 0.50 | 12.42 | 2024.26 → 2024.26 | 1270.17 → 1270.17 |
| Santiago Vitacura | 10/4 | 0.63 | 13.12 | 2999.09 → 2999.09 | 1467.08 → 1467.08 |
| Santiago San Joaquín | 10/0 | 0.47 | 12.31 | 5945.10 → 5959.00 | 3716.80 → 3735.17 |
| Santiago San Joaquín | 10/4 | 0.67 | 12.74 | 9760.19 → 9881.98 | 4668.80 → 4687.17 |

* Incluye parseo, preparación, y envío de mensajes al worker desde la página; algunos ciclos coinciden con la otra prueba de navegador. No es una promesa de tiempo en otros equipos. En Vitacura, con 10 consultorías, el solver añade un punto interior (W=1788,48, D=1258,45); con 4 refuerzos conserva la frontera local. En San Joaquín mejora los extremos de ambas cargas. No se certifica la frontera completa en estos cuatro escenarios. Todos los horarios retornados tienen la cantidad solicitada y pasan validatePlan.

| Campus | C/R | Propuesta | W | D | Semanal ajustado C/R (%) | Diario ajustado C/R (%) | Consultorías mañana / almuerzo / tarde | Estado |
|---|---:|---|---:|---:|---:|---:|---:|---|
| Santiago Vitacura | 10/0 | weekly | 2024.26 | 832.86 | 99.96 / — | 41.13 / — | 6 / 4 / 0 | local |
| Santiago Vitacura | 10/0 | daily | 1697.21 | 1270.17 | 83.81 / — | 62.72 / — | 5 / 5 / 0 | local |
| Santiago Vitacura | 10/0 | balanced | 1871.36 | 1221.10 | 92.41 / — | 60.30 / — | 5 / 5 / 0 | local |
| Santiago Vitacura | 10/0 | pareto-1 | 1943.42 | 1139.43 | 95.97 / — | 56.27 / — | 5 / 5 / 0 | local |
| Santiago Vitacura | 10/0 | pareto-2 | 1788.48 | 1258.45 | 88.32 / — | 62.15 / — | 5 / 5 / 0 | milp-feasible |
| Santiago Vitacura | 10/4 | weekly | 2999.09 | 1027.82 | 99.96 / 48.14 | 41.13 / 9.63 | — | local |
| Santiago Vitacura | 10/4 | daily | 2457.21 | 1467.08 | 83.81 / 37.53 | 62.72 / 9.72 | — | local |
| Santiago Vitacura | 10/4 | balanced | 2763.31 | 1453.41 | 88.32 / 48.14 | 62.15 / 9.63 | — | local |
| Santiago Vitacura | 10/4 | pareto-1 | 2863.72 | 1370.70 | 93.28 / 48.14 | 58.06 / 9.63 | — | local |
| Santiago Vitacura | 10/4 | pareto-2 | 2672.04 | 1465.14 | 83.81 / 48.14 | 62.72 / 9.63 | — | local |
| Santiago San Joaquín | 10/0 | weekly | 5959.00 | 1848.35 | 100.00 / — | 31.02 / — | 3 / 4 / 3 | milp-feasible |
| Santiago San Joaquín | 10/0 | daily | 5081.32 | 3735.17 | 85.27 / — | 62.68 / — | 7 / 3 / 0 | milp-feasible |
| Santiago San Joaquín | 10/0 | balanced | 5520.16 | 3634.93 | 92.64 / — | 61.00 / — | 7 / 3 / 0 | local |
| Santiago San Joaquín | 10/0 | pareto-1 | 5704.26 | 3462.77 | 95.73 / — | 58.11 / — | 7 / 3 / 0 | local |
| Santiago San Joaquín | 10/0 | pareto-2 | 5294.69 | 3703.18 | 88.85 / — | 62.14 / — | 7 / 3 / 0 | local |
| Santiago San Joaquín | 10/4 | weekly | 9881.98 | 2713.78 | 99.94 / 65.90 | 32.36 / 13.18 | — | milp-feasible |
| Santiago San Joaquín | 10/4 | daily | 7461.32 | 4687.17 | 85.27 / 39.94 | 62.68 / 15.98 | — | milp-feasible |
| Santiago San Joaquín | 10/4 | balanced | 9187.81 | 4434.35 | 90.16 / 64.02 | 61.61 / 12.80 | — | local |
| Santiago San Joaquín | 10/4 | pareto-1 | 8661.45 | 4614.53 | 88.85 / 56.50 | 62.14 / 15.29 | — | local |

La distribución por franja en la tabla se indica solo para consultorías sin refuerzos; en el escenario mixto no se separó el tipo en las franjas registradas en esta medición.

**Restricciones y asignación de tutores (Chromium):** dos tutores de la regresión con tope de tres bloques, tope de dos consultorías y un reforzamiento por tutor, límites diario y consecutivo de dos. Solicitud 4 consultorías + 3 reforzamientos; reserva Matemática y reserva MAT070, viernes completamente bloqueado, lunes 3-4 consultoría bloqueada, combinaciones deshabilitadas, una reserva fijada con tutor y una actividad descartada. Sin inventar matrícula ni disponibilidad real.

| Campus | Local (s) | Híbrido (s) | Asignadas C/R | Pendientes | Sin tutor disponible | Certificación de extremos |
|---|---:|---:|---:|---:|---:|---|
| Santiago Vitacura | 0.21 | 7.92 | 4/2 | 1 | 0 asignadas | certified, certified |
| Santiago San Joaquín | 0.25 | 2.50 | 4/2 | 1 | 0 asignadas | certified, certified |

En ambas pruebas todos los puntos retornados tienen seis actividades, ninguna violación, preservan el bloque y el tutor fijados, excluyen el descarte y dejan un reforzamiento pendiente. El máximo total de seis es demostrado por MILP en estos escenarios; no se extiende la conclusión a otros equipos. Se verificó también el flujo de la aplicación real: tres secciones, generación, comparador, análisis, detalle contextual y aporte marginal, sin errores JavaScript en esa sesión. La regresión original verifica persistencia, reservas y conflictos.

**Integridad de archivos:** Git blob hashes originales: datos `79be7ecd7df6fde12496a8431a09a7d04163d128`; CSS `b8f2ce2c2297c91f9fecff04536474f590e9ad1c`; constraints.js `e29640eeea37008b39b2e7b72412dadea96d4d2f`; index.html `8a9e5285f0c634d23d00ba154f9feba4c2bf7788`.

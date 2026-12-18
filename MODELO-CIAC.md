# CIAC · Modelo matemático y computacional v5

Revisión de la rama `feature/motor-hibrido-ciac`, posterior a `d788c7b` (motor híbrido v3). La evaluación histórica previa a la distribución operativa figura en [VALIDACION-CIAC.md](VALIDACION-CIAC.md). El [modelo anterior](https://github.com/amirandavillavicencio/optimizador-ciac/blob/d788c7be661aac01c3db8a6482c39a1ffdafb044/MODELO-CIAC.md) queda disponible como antecedente.

## 1. Evidencia curricular

Sea p un paralelo base con q_p cupos registrados. El cupo no mide asistencia ni identifica estudiantes. Los componentes no se cuentan como nuevos paralelos base. Se reconstruyen contextos por campus, carrera, plan, semestre y equivalencias no ambiguas, fijando el paralelo p y eligiendo un horario compatible por cada dominio observado, incluidas las actividades complementarias identificadas. Se comprueban requisitos de horas contra las filas observadas, se registran faltantes, discrepancias y contextos incompatibles. No se afirma que una combinación pueda inscribirse realmente: faltan la inscripción, las vinculaciones oficiales de ciertos componentes, cursos no presentes y horarios individuales.

Un testigo de dominio observado completo selecciona exactamente una máscara horaria de cada dominio conocido, sin superposición de bloques académicos. El algoritmo fija primero la máscara p, filtra dominios incompatibles con ella, los ordena por tamaño ascendente y código, y explora en profundidad. El estado (profundidad, máscara de ocupación) se memoiza: dos prefijos con la misma ocupación y dominios pendientes tienen idénticas posibilidades de extensión. Los testigos terminales se deduplican por máscara. Este método no elimina asignaturas para cumplir un límite.

Valores de producción: 2.048 máscaras terminales por contexto como máximo, también acotadas por su cuota de firmas derivada de 32.000 firmas globales repartidas entre paralelos y dominios de contexto; 262.144 transiciones por contexto y 4.096 contextos enumerados. Si se alcanza una cota, los testigos retenidos contienen todos los dominios conocidos, pero el universo puede estar incompleto. La búsqueda determinista no constituye una muestra estadística representativa: la selección puede depender del orden de los dominios y las secciones. No se atribuye una frecuencia poblacional a las firmas. La enumeración exacta de dominios observados no repara asignaturas ausentes en la fuente.

- Verificable: todos los dominios curriculares de la malla registrada están disponibles y son consistentes, sin truncamiento; no significa matrícula individual conocida.
- Parcial: faltantes, discrepancias, contexto limitado o combinación no comprobada completamente en todos los contextos.
- Indeterminado: sin testigo válido observado. Si existe una malla coincidente pero no tiene testigo, no se sustituye por el horario base aislado. Si no existe ningún contexto curricular coincidente, se declara la proyección de los componentes observados como parcial, no disponibilidad confirmada.

Se agrupan firmas por (máscara de oportunidad, máscara de días académicos). Los contextos con idéntico conjunto observado de firmas se deduplican; no se afirma identidad de trayectorias desconocidas. En el modelo base cada contexto distinto recibe peso igual y cada firma distinta dentro de él también. La suma del peso q_p se conserva por paralelo y servicio. Como sensibilidad se ensaya un peso igual para la unión de las firmas de cada paralelo, independiente del número de contextos. El peso sigue siendo una convención estructural; ninguna de las dos es una distribución de matrícula.

## 2. Presencia potencial

En el testigo r y franja s se define A_rs=1 si no hay conflicto con clases observadas. V_rs=1 si la franja libre está entre una clase anterior y una posterior del mismo día; B_rs=1 si es inmediatamente adyacente a una clase en la grilla CIAC; H_rs=1 si existe clase observada ese día. La grilla agrupa pares de bloques académicos y contempla almuerzo. Distancia en minutos anterior/posterior se registra descriptivamente, nunca modifica los pesos.

Escenarios de sensibilidad, todos con A=1:

- Entre clases: E=A V, más restrictivo, no supone presencia antes de la primera clase ni después de la última.
- Entre clases o adyacencia (base): E=A 1(V o B). La adyacencia es evidencia de presencia potencial, no presencia asegurada.
- Mismo día: E=A H. Relaja la evidencia de presencia a cualquier franja libre de ese día; es un escenario exploratorio, no una constatación ni el criterio de producción.

No se imputan clases ausentes, no se aplica 1/Δ, ni se introducen coeficientes temporales. Ningún escenario impone mañana, almuerzo o tarde.

## 3. Cobertura estructural y objetivos

Para el servicio T (consultoría o reforzamiento) la actividad k en franja s puede cubrir un paralelo por disciplina o asignatura respectivamente. Sea v_rk=E_rs si pertenece al alcance académico, y 0 en otro caso. a_k=1 para actividad individual o refuerzo, a_k=1/√2 para consultoría combinada. Este último es un ajuste académico estimado y separado de presencia y disponibilidad. La sensibilidad usa 0,5 y 1 sin alterar la evidencia E.

- Semanal estructural w_r=1 si existe k con v_rk=1, en otro caso 0.
- Diario estructural h_rd=1 si existe k de ese día con v_rk=1.
- Semanal ajustado W_r=max_k(a_k v_rk), máximo vacío 0.
- Diario ajustado D_r=(1/J) suma_d max_{k del día d}(a_k v_rk), con J número de días abiertos del CIAC; los bloqueos afectan las actividades permitidas, no la definición general de día abierto.

Con C_p contextos observados distintos y R_pc firmas distintas por contexto, peso base q_p/(C_p R_pc). W(X) y D(X) son las sumas por servicio, paralelo, contexto y firma de los productos peso × W_r y peso × D_r. Las actividades repetidas no suman de nuevo la misma firma dentro de su semana o día. Los dos servicios son oportunidades institucionales distintas, no personas únicas.

**Denominador revisado:** el índice principal por servicio es 100 × objetivo / suma de cupos de todos los paralelos del alcance. Los indeterminados no aportan evidencia; no se declaran indisponibles. Se informa también 100 × objetivo / suma de cupos con testigos modelados, índice condicionado a la evidencia disponible. Los valores mínimo, media y máximo se calculan sobre testigos encontrados y se agregan por cupo con el denominador general; el máximo no es una cota de disponibilidad real. El diario alternativo divide por los días con actividad académica observada y funcionamiento del CIAC de cada firma con denominador positivo. Se informa la base de cupos aplicable. La normalización entre contextos modelados es condicional: un contexto sin testigo permanece registrado como no resuelto, no es imputado.

## 4. Optimización y restricciones

El modelo de cobertura usa x_k binarias para seleccionar actividades y y_kt binarias para asignar tutor cuando corresponde. Cada unidad u agrupa candidatos con la misma posibilidad de cobertura: z_u continua en [0,1], z_u ≤ suma x_k que cubren u. La capa de cualquier actividad recibe a=1/√2 y la capa de actividad individual recibe 1−a, por lo que el máximo ajustado se representa exactamente para ambos objetivos. Unidades de candidatos idénticos se agregan. Se recalculan ambos puntajes desde las actividades seleccionadas.

Se prioriza completar el número de bloques dentro de los recursos solicitados; a igual cantidad se comparan W y D sin suma ponderada. Se aplican las restricciones originales de apertura, bloqueo, cantidad, reserva, competencia, materias y pares habilitados, asignaciones fijadas, descartes, colisión de tutor, límites diarios, semanales, por actividad y consecutividad. Se inspecciona cada solución con `constraints.js`, que no se modifica.

La búsqueda local usa construcción por tres órdenes, reemplazo, traslado, intercambio y reparación acotada. La reparación nueva resuelve simultáneamente la asignación de todas las actividades de un conjunto mediante búsqueda con variable de menor dominio (MRV), primero preservando las fijaciones y luego seleccionando tutores compatibles con las reglas originales. Se permiten reasignaciones encadenadas al insertar o reemplazar una actividad. Límites: 2.500 nodos por intento, 20.000 nodos y 96 intentos por búsqueda, hasta 24 candidatos ordenados por el objetivo lexicográfico. Un fallo acotado no demuestra imposibilidad. La búsqueda local no certifica optimalidad global.

HiGHS MILP en worker: parte de incumbentes locales. Cuando hay dos servicios sin tutores, no comparten variables de capacidad: W y D son sumas de objetivos de dos subproblemas independientes. Se resuelven por separado, primero reforzamientos y luego consultorías, con presupuesto restante compartido y objetivos primarios, y se compone el producto cartesiano de las fronteras encontradas. La composición se valida, y sus valores se calculan como suma de las coordenadas por servicio. No se etiqueta como óptimo una composición de fronteras incompletas. En modo dotado, no se separan los servicios: las restricciones de tutores los conectan. Para modelos de un servicio o con tutores se prueban extremos y subproblemas ε, y refinamientos lexicográficos cuando hay certificación.

Se certifica un subproblema solo con estado óptimo de HiGHS, cota dual compatible con el valor independiente dentro de la tolerancia numérica, cantidad certificada, y restricciones de cantidad/cobertura verificadas. No es certificado sobre estudiantes reales ni sobre el universo completo de trayectorias. Los puntos se filtran por dominancia sobre cardinalidad y (W,D), con tolerancia 1e-7, dentro del archivo de propuestas devueltas por las búsquedas. Se muestran hasta cinco representantes de la frontera encontrada, no todos los movimientos intermedios ni toda la frontera global. Planes manuales se distinguen.

## 5. Límites técnicos

Tiempo MILP de 12 s, por subproblema hasta 2,4 s (1,6 s en separación académica), watchdog de worker hijo de 12,6 s, límite exterior de 19 s. El parseo, la construcción y las comunicaciones pueden aumentar el tiempo total; el solver también puede exceder levemente un límite interno durante preparación. En caso de fallo se conservan propuestas válidas de búsqueda local o la frontera factible alcanzada. WASM usa 8.192 páginas × 64 KiB = 512 MiB de memoria lineal máxima; no es el máximo de RSS del navegador. Límites del MILP: 40.000 variables, 45.000 filas, 700.000 términos y 10 millones de caracteres LP. Si excede presupuesto se rechaza sin falsear una solución. El recurso se sirve localmente sin CDN, HiGHS-JS 1.16.1 MIT; ningún cambio al binario ni a su licencia.

Para una actividad retirada k se calcula el aporte marginal (W(X)−W(X sin k), D(X)−D(X sin k)). El detalle ofrece alternativas de reemplazo individual verificadas operativamente; no afirma una nueva reasignación global certificada al editar una actividad.

## 6. Reproducción

Desde la raíz, `npm test` ejecuta regresión, enumeración exacta pequeña, prueba de testigos completos con truncamiento, reasignación encadenada, frente contrastado y validación MILP con restricciones y composición académica. Los tutores de prueba y dominios abstractos son fixtures aislados, nunca datos personales ni cambios al JSON académico.

`node tests/sensitivity.mjs` ejecuta el análisis de límites, presencia, factor, pesos, comparación explícita de no tarde/tarde y tiempos. Para comparar con v3, apuntar `PREVIOUS_ENGINE` al URL file:// de un checkout del commit anterior (independiente). `node tests/afternoon_lex.mjs <resultado-jsonl>` comprueba el empate semanal y prueba el refinamiento diario, usando los incumbentes del estudio. `python tests/browser_validation.py` usa Playwright y psutil; `CHROMIUM_PATH` es opcional. `CIAC_BROWSER_CASES=mixed` o `fault` selecciona esos subconjuntos. Las pruebas de UI anteriores también se conservan.

La interpretación comparativa, la decisión de publicación y el detalle de las pruebas se encuentran en [VALIDACION-CIAC.md](VALIDACION-CIAC.md).


## 8. Preferencia operativa de distribución (v5)

La cobertura y los objetivos académicos de las secciones anteriores permanecen sin cambios. La selección de distribución por franjas o presencia de tarde es una etapa posterior, configurable y no académica: no impone cuotas. Se comparan alternativas factibles con la referencia académica seleccionada por el usuario y se exige que la pérdida en cada índice semanal y diario, por servicio, no exceda su límite en puntos porcentuales. Por defecto el límite es cero; no se presupone una tolerancia positiva. La referencia y las alternativas conservan los recuentos por reserva y tipo de actividad. Las alternativas operativas pueden estar dominadas académicamente y se presentan fuera de la frontera. No se les atribuye certificado de optimalidad. Para formulación, pruebas y alcance de la publicación, véase [DISTRIBUCION-CIAC.md](DISTRIBUCION-CIAC.md).

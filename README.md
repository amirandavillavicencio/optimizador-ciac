# Optimizador CIAC

Desarrollado por Andrés Miranda

Planificador académico estático para Vitacura y San Joaquín. Funciona
directamente en GitHub Pages, sin cuentas, servidor ni dependencias de
producción. Los tutores y las planificaciones se guardan en el navegador.

## Flujo

1. **Planificación:** selecciona campus y período, define apertura y cierre,
   cantidad de bloques semanales de consultoría y reforzamiento, bloqueos
   puntuales y reservas opcionales. Las combinaciones automáticas disponibles
   se pueden habilitar o deshabilitar. El horario fijo no consume los bloques
   de atención.
2. **Horarios recomendados:** genera y compara las propuestas equilibrada,
   de alcance semanal y de oportunidad diaria; cambia entre análisis académico
   y con tutores. Filtra las actividades en el mismo calendario. Selecciona
   un bloque para revisar la justificación contrafactual, escoger una
   alternativa, editarlo, fijarlo o descartarlo. Confirma el horario y expórtalo
   a JSON o imprímelo como PDF. El análisis académico se despliega dentro de
   esta vista.
3. **Tutores:** registra competencias, funciones, disponibilidad y límites
   semanales, diarios, consecutivos y por tipo de actividad. Las clases
   opcionales del tutor bloquean los horarios que se conocen.

Cada campus y período guarda una configuración, propuestas y una planificación
confirmada independientes. La migración del almacenamiento anterior conserva
las aperturas y bloqueos por campus; las cantidades y reservas globales
anteriores se asignan únicamente al campus que estaba seleccionado. Las
planificaciones confirmadas quedan disponibles para restaurar; los cambios
de parámetros o tutores marcan las propuestas anteriores como desactualizadas.

## Datos académicos

Se conserva byte por byte el archivo original
`data/horarios-2027-1.json`, con fecha de generación 18/12/2026 a las
07:47:48 según sus metadatos. No se verifica por este medio la publicación
oficial ni la actualización de los horarios. El archivo contiene los
paralelos, cupos, días, bloques, salas y mallas, sin los campos de profesores.

MAT, FIS y QUI se clasifican por sigla; INF/IWI se incluyen cuando el nombre
identifica programación. Los componentes con sufijo L/Y/T y padre existente
no se contabilizan como paralelos base adicionales. Los paralelos sin horario
utilizable o sin cupo positivo quedan fuera del cálculo, y se informan en el
análisis. Vitacura tiene 46 paralelos base utilizables, San Joaquín 126.

No existen datos de inscripción o de horario individual completo. Un cupo
registrado no equivale a un estudiante diferente ni a una asistencia esperada.
No se conoce la vinculación exacta entre un paralelo base y sus complementarios.

## Índice académico

Para un paralelo p, una franja s y una actividad k, el índice elemental es

    a(p,s,k) = pertenencia(p,k) * phi(p,s) / distancia(p,s) * alpha(k)

- Si el paralelo no tiene actividad ese día o tiene un choque directo,
  el índice vale cero.
- phi multiplica, por cada tipo de componente, uno menos la fracción de
  cupos de sus secciones con choque. Es un supuesto estructural de
  independencia, no un cálculo de disponibilidad individual.
- La distancia es la mínima separación entre índices de la franja y los
  bloques de clase del paralelo, en la grilla CIAC. El almuerzo es una
  franja independiente. La proximidad decae con 1/distancia.
- alpha es 1 para una actividad individual y 1/sqrt(2) para una consultoría
  combinada. Es un ajuste heurístico de recurso compartido, no una medida
  empírica de capacidad real de atención. Una combinación necesita evidencia
  en ambas disciplinas y, en modalidad factible, un tutor competente en ambas.

El índice semanal de un paralelo es 1 menos el producto de (1-a) para
las actividades del mismo tipo. El índice diario es el promedio de
esa expresión para sus días con actividad académica.

La función objetivo pondera esos dos índices por el cupo del paralelo:

    F(X) = sum(q * (lambda * índice semanal + (1-lambda) * índice diario))

Se consideran consultorías y reforzamientos por separado. Lambda es 0,5
en Equilibrada, 1 en Alcance semanal y 0 en Oportunidad diaria. Se maximiza
primero la cantidad de bloques factibles, luego F(X). No hay cuotas ni
bonificaciones artificiales por día. Las métricas por tipo se normalizan por
los cupos de los paralelos del foco habilitado. Son índices de oportunidad,
no porcentajes de asistencia, cobertura real ni personas.

## Resolución y restricciones

El motor construye soluciones con tres órdenes (consultorías primero,
reforzamientos primero, e intercalado por ganancia marginal) y aplica
búsqueda local con movimientos, sustituciones, intercambios de franjas o
tutores y reparación de pendientes. La búsqueda se limita a 16 iteraciones
de mejora por arranque, con resultado determinista. No afirma que la
solución sea globalmente óptima ni que los bloques pendientes sean
matemáticamente imposibles de asignar.

Una consultoría y un reforzamiento pueden coexistir en una franja, pero
un tutor no puede ocupar ambos. Se respetan el funcionamiento fijo,
bloqueos, cantidades, reservas de ambos tipos, asignaturas habilitadas,
combinaciones permitidas, actividades fijadas y descartes. No se modelan
salas del CIAC, costos, asistencia observada ni presupuestos financieros.

Las justificaciones se calculan retirando el bloque de la planificación
completa, midiendo la diferencia de F y comparándola con candidatos
factibles para el mismo recurso o reserva.

## Arquitectura

- `data-model.js`: lectura, clasificación y evidencia horaria.
- `constraints.js`: restricciones, validación y elegibilidad de tutores.
- `engine.js`: función objetivo, búsqueda y explicación.
- `worker.js`: cálculo en segundo plano; respaldo síncrono si el
  navegador no admite el trabajador.
- `state.js`: estado y migración local por campus/período.
- `calendar.js`, `views.js`, `app.js`: calendario, vistas y coordinación.
- `index.html`, `styles.css`: estructura y presentación.

No se publica información personal de tutores. El JSON exportado contiene
identificadores locales de asignación, no nombres ni datos personales.
La impresión local puede mostrar el nombre del tutor que se haya registrado.

## Pruebas

Con Node.js:

```sh
npm test
```

Se prueban ambos campus, restricciones, tres criterios, fijaciones,
descartes, límites de tutores, reservas, fórmula y persistencia.

Comprobación estática con Google Closure Compiler (sin minificar ni
cambiar los archivos originales):

```sh
npx --yes --package=google-closure-compiler@20261216.0.0 \
  google-closure-compiler --js data-model.js --js constraints.js \
  --js state.js --js engine.js --js calendar.js --js views.js \
  --js app.js --js worker.js --checks_only --chunk_output_type=ES_MODULES \
  --language_in ECMASCRIPT_NEXT --language_out ECMASCRIPT_NEXT \
  --warning_level VERBOSE
```

Revisión de interacción con Chromium: se comprobaron ambos campus,
generación, comparador, fijaciones, recarga, descarte, confirmación,
exportación, análisis y modo con tutores, también a 390 px de ancho.
Se usó un contexto aislado de navegador, sin datos personales.

## Publicación

GitHub Pages desde `main`, directorio raíz. La aplicación no requiere
compilación ni servicios externos. El código sigue las convenciones
pertinentes de [Google Style Guide](https://github.com/google/styleguide);
se comprueba con
[Google Closure Compiler](https://github.com/google/closure-compiler).

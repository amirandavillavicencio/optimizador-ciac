# Optimizador CIAC

Desarrollado por Andrés Miranda

Planificador académico estático para Vitacura y San Joaquín. Funciona
directamente en GitHub Pages, sin cuentas ni servidor. HiGHS se distribuye localmente en WebAssembly, sin CDN. Los tutores y las planificaciones se guardan en el navegador.

## Flujo

1. **Planificación:** selecciona campus y período, define apertura y cierre,
   cantidad de bloques semanales de consultoría y reforzamiento, bloqueos
   puntuales y reservas opcionales. Configura la preferencia de distribución horaria y la pérdida académica máxima aceptable en puntos porcentuales (0 por defecto). Los perfiles de consultoría son MAT + FIS (siempre juntas), PROG y QUI, según los datos académicos del campus. El horario fijo no consume los bloques
   de atención.
2. **Horarios recomendados:** genera y compara las propuestas no dominadas de alcance semanal y oportunidad diaria; cambia entre análisis académico
   y con tutores. Compara también las alternativas operativas dentro del límite elegido, con el desglose mañana/almuerzo/tarde y sus diferencias respecto de la referencia. Filtra las actividades en el mismo calendario. Selecciona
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

## Modelo académico y motor híbrido

La formulación, integridad curricular, restricciones y certificación se documentan en [MODELO-CIAC.md](MODELO-CIAC.md). La revisión de sensibilidad y decisión prepublicación se documentan en [VALIDACION-CIAC.md](VALIDACION-CIAC.md).

- No se estima asistencia. Una oportunidad estructural exige compatibilidad con las clases observadas y evidencia de presencia potencial, sin ponderar por distancia temporal.
- Se distinguen contextos verificables, parciales e indeterminados. La deduplicación y normalización por contexto evitan multiplicar el cupo por el número de combinaciones.
- Se comparan dos objetivos independientes, semanal y diario. El factor 1/√2 solo ajusta la consultoría combinada.
- Búsqueda local primero, MILP en un Web Worker después. Se conserva la frontera factible ante los límites.
- `constraints.js` permanece como autoridad operativa.

## Arquitectura

- `data-model.js`, `trajectories.js`: lectura, integridad y evidencia curricular.
- `coverage.js`: firmas, objetivos, indicadores y cobertura ponderada.
- `constraints.js`: reglas operativas y elegibilidad de tutores.
- `engine.js`: búsqueda local, frontera, alternativas operativas y explicación contrafactual.
- `distribution.js`: preferencias de usuario, clasificación horaria y comprobación de tolerancia.
- `milp.js`, `milp-worker.js`, `worker.js`: MILP y ejecución aislada.
- `state.js`, `calendar.js`, `views.js`, `app.js`: estado, calendario y tres vistas.
- `index.html`, `styles.css`: estructura y estilo originales.
- `vendor/`: HiGHS 1.16.1 y licencia MIT.

No se publica información personal de tutores. El JSON exportado contiene identificadores locales, no nombres ni datos personales. La impresión local puede mostrar el nombre del tutor registrado.

## Pruebas

Ejecutar `npm test`. Pruebas de regresión de ambos campus, cobertura, restricciones, fijaciones, descartes, tutores, reservas, persistencia y comparación MILP frente a enumeración exacta de un bloque. Véanse las mediciones previas en VALIDACION-CIAC.md y la revisión de distribución en [DISTRIBUCION-CIAC.md](DISTRIBUCION-CIAC.md).

## Publicación

GitHub Pages desde `main`, directorio raíz. La aplicación no requiere
compilación ni servicios externos. El código sigue las convenciones
pertinentes de [Google Style Guide](https://github.com/google/styleguide);
se comprueba con
[Google Closure Compiler](https://github.com/google/closure-compiler).

## Perfiles de consultoría (v6)

MAT + FIS es un bloque combinado (factor 1/√2); PROG y QUI son individuales. La misma regla valida generación híbrida, reservas, edición y tutores. En Vitacura, el JSON 2027-1 no contiene paralelos utilizables de Química; el perfil no genera ni reserva bloques allí hasta contar con evidencia. En San Joaquín se habilitan los tres. Un tutor MAT + FIS requiere ambas competencias; los reforzamientos conservan su selección por asignatura. Se ignoran los selectores de combinaciones de versiones anteriores. Los horarios anteriores quedan desactualizados y las reservas incompatibles requieren revisión explícita, sin convertir automáticamente los perfiles ni borrar datos.

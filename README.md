# Optimizador CIAC

Desarrollado por Andrés Miranda

Planificador académico estático para GitHub Pages. No necesita servidor, instalación, cuentas ni servicios externos.

## Uso

1. Los horarios 2027-1 se cargan automáticamente. Selecciona campus y período. Puedes reemplazar el archivo desde el navegador.
2. Define el primer y último bloque de funcionamiento de cada día por campus (o déjalo cerrado). Indica la cantidad de bloques de consultoría y reforzamiento. Puedes aplicar restricciones de atención adicionales. El horario de apertura es fijo y nunca se recomienda ni se modifica por el motor. Cada bloque CIAC corresponde a dos bloques numerados consecutivos; almuerzo es una franja independiente sin numeración académica. Verifica esta equivalencia antes de planificar.
3. Define perfiles de consultoría individuales o combinados, o deja que el motor los sugiera. Selecciona las asignaturas de reforzamiento, o permite la selección automática.
4. Registra tutores con carrera, competencias, disponibilidad confirmada, horario académico opcional y cargas máximas. El equipo queda almacenado en el navegador por campus y período.
5. Genera una propuesta ideal o factible, compara ponderaciones, edita bloques y fija los que deben conservarse. La edición se valida con las mismas restricciones.
6. Exporta la planificación JSON o imprime el calendario como PDF desde el navegador.

## Método

Los cursos base se clasifican por sigla: MAT, FIS, QUI y cursos INF/IWI cuyo nombre contiene programación. Los componentes con sufijo L/Y/T y padre presente se contabilizan como actividades complementarias, no como nuevos estudiantes. No se incluyen cursos de informática que no estén identificados como programación. El archivo no contiene inscripciones ni vínculos entre paralelos.

Cada unidad de análisis es un paralelo base con horario y cupo positivo. Para un bloque candidato se comprueba si el paralelo tiene actividad ese día y si no tiene clases en la franja. La estimación se reduce por la proporción de cupos de componentes complementarios simultáneos, multiplicando los factores (supuesto de independencia). No se conoce el horario completo de cada estudiante ni se puede asegurar ausencia de topes. El almuerzo no tiene clases numeradas en el modelo.

Actividad = proporción de paralelos de la disciplina/asignatura con clases ese día. Disponibilidad = cupos ponderados sin conflicto propio / cupos de paralelos activos ese día. Cobertura = suma de cupos de paralelos ponderados por su mejor oportunidad semanal / suma de cupos de todos los paralelos base del foco CIAC. El alcance adicional usa la diferencia respecto de las oportunidades ya cubiertas. Los porcentajes nunca equivalen a estudiantes únicos ni a asistencia.

La búsqueda heurística compara dos órdenes de asignación de consultoría y reforzamiento, prioriza completar los bloques y compara cobertura. Respeta horarios permitidos, cuotas y perfiles, disponibilidad y competencias de tutores, máximos semanales, diarios, por función y consecutivos, ausencia de topes por tutor y el horario fijo de funcionamiento. Si no se logra completar un recurso, se informa cuántos quedan pendientes; no se afirma que exista una solución global óptima ni que sea matemáticamente imposible una alternativa.

La configuración inicial permite una consultoría y un reforzamiento por franja, con tutores distintos. No modela salas, demanda histórica o asistencia efectiva. Las coberturas de consultoría y reforzamiento son estimaciones de alcance académico; no se recomienda la apertura ni se exige un objetivo porcentual.

## Publicación

En Settings → Pages, selecciona Deploy from a branch, main y /(root). La disponibilidad de Pages en repositorios privados depende del plan de GitHub; no se cambia automáticamente la visibilidad. No hay workflows ni despliegues externos.

## Pruebas

`node test-engine.cjs /ruta/al/archivo-academico.json`

La prueba usa el JSON local y verifica los dos campus, la cobertura, el respeto de restricciones, la asignación de tutores y los bloques fijados. El archivo `data/horarios-2027-1.json` incluye la base académica de Vitacura y San Joaquín capturada el 18/12/2026, sin los campos de profesores. Conserva los paralelos, cupos, días, bloques, salas y mallas. Los registros de tutores no forman parte del repositorio.

## Revisión del código

El código fuente de JavaScript, HTML y CSS sigue las convenciones de formato de
[Google Style Guides](https://google.github.io/styleguide/). Se conserva sin
minificar para facilitar su lectura y mantenimiento.

Para repetir la comprobación estática con Closure Compiler:

```sh
npx --yes --package=google-closure-compiler@20261216.0.0 google-closure-compiler --js engine.js --js app.js --checks_only --warning_level VERBOSE --language_in ECMASCRIPT_NEXT --language_out ECMASCRIPT_2021
```

Para generar una compilación local, sin reemplazar los archivos fuente:

```sh
npx --yes --package=google-closure-compiler@20261216.0.0 google-closure-compiler --js engine.js --js app.js --compilation_level SIMPLE --language_in ECMASCRIPT_NEXT --language_out ECMASCRIPT_NEXT --rewrite_polyfills=false --js_output_file ciac.compiled.js
```

La aplicación sigue funcionando directamente desde GitHub Pages. Estas
herramientas requieren Node.js solo para revisar el código durante el desarrollo.

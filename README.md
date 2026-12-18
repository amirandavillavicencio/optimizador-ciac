# Optimizador CIAC

Desarrollado por Andrés Miranda

Planificador académico estático para GitHub Pages. No necesita servidor, instalación, cuentas ni servicios externos.

## Uso

1. Los horarios 2027-1 se cargan automáticamente. Selecciona campus y período. Puedes reemplazar el archivo desde el navegador.
2. Define el primer y último bloque de funcionamiento de cada día por campus (o déjalo cerrado). Indica la cantidad de bloques de consultoría y reforzamiento. Si hace falta, añade un bloqueo puntual de consultoría, reforzamiento o ambas actividades, para una franja o un día completo. Los bloqueos se guardan por campus y se pueden quitar. No es necesario volver a seleccionar los horarios de atención. El horario de apertura es fijo y nunca se recomienda ni se modifica por el motor. Cada bloque CIAC corresponde a dos bloques numerados consecutivos; almuerzo es una franja independiente sin numeración académica. Verifica esta equivalencia antes de planificar.
3. En Consultorías y Reforzamientos, indica las cantidades. Reserva parte de las consultorías para disciplinas concretas, si lo necesitas; los bloques restantes se recomiendan automáticamente. Para reforzamientos, selecciona asignaturas o vuelve al modo automático.
4. Registra tutores con carrera, competencias, disponibilidad confirmada, horario académico opcional y cargas máximas. El equipo queda almacenado en el navegador por campus y período.
5. Genera una propuesta ideal o factible. Revisa la justificación por bloque y día en las páginas de cada actividad; en Resultados puedes comparar criterios y ver el calendario. Edita, descarta, fija o deshaz las recomendaciones. El descarte excluye la combinación de franja, disciplina/asignatura y reserva del cálculo actual.
6. Exporta la planificación JSON o imprime el calendario como PDF desde el navegador.

## Método

Los cursos base se clasifican por sigla: MAT, FIS, QUI y cursos INF/IWI cuyo nombre contiene programación. Los componentes con sufijo L/Y/T y padre presente se contabilizan como actividades complementarias, no como nuevos estudiantes. No se incluyen cursos de informática que no estén identificados como programación. El archivo no contiene inscripciones ni vínculos entre paralelos.

Cada unidad de análisis es un paralelo base con horario y cupo positivo. Para un bloque candidato se comprueba si el paralelo tiene actividad ese día y si no tiene clases en la franja. La estimación se reduce por la proporción de cupos de componentes complementarios simultáneos, multiplicando los factores (supuesto de independencia). No se conoce el horario completo de cada estudiante ni se puede asegurar ausencia de topes. El almuerzo no tiene clases numeradas en el modelo.

La selección recomendada prioriza candidatos con nuevas oportunidades. Compara cupos asociados a actividad del día, cupos potencialmente libres y alcance adicional con un denominador común, no porcentajes relativos a cada disciplina. La ponderación predeterminada es 10/20/70, con el alcance adicional compuesto por 65% diario y 35% semanal. Es una decisión heurística, no una tasa de demanda observada. Una oportunidad diaria se estima por la mejor franja de cada paralelo ese día; un mismo paralelo puede aparecer en varios días. Se prefiere un aporte nuevo antes que repetir alcance cuando el criterio incluye cobertura. No se exige repartir bloques en todos los días.

El porcentaje de oportunidades diarias se calcula como la suma de cupos ponderados por la mejor franja de cada paralelo-día dividida por los cupos-paralelo-día del foco habilitado. El porcentaje semanal registrado en el JSON exportado, por separado, usa los paralelos de todo el foco CIAC. Ninguno de estos porcentajes equivale a estudiantes únicos, inscripciones, asistencia ni atención efectiva. La comparación de criterios conserva las mismas restricciones.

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

import {
  AREAS, AREA_SHORT, DAYS, BLOCKS, TYPES, TYPE_LABEL, activeAreas,
  activeCourses, blockLabel, slotLabel, slotParts, pairKey, isOpportunity,
} from './data-model.js';
import {openSlots, allowedPairs, allowedSlots, itemKey} from './constraints.js';
import {CRITERIA} from './engine.js';
import {MODEL_VERSION} from './coverage.js';
import {distributionCounts,distributionSettings} from './distribution.js';
import {esc, sel, chk, dis, options, areaClass, areaLabel, blockOption,
  calendarHtml, availabilityHtml} from './calendar.js';

export function activityChoices(model, config) {
  const areas = activeAreas(model);
  return [...areas.map((a) => [a]), ...areas.flatMap((a, i) =>
    areas.slice(i + 1).map((b) => [a, b]))];
}
const typeName = (type) => type === 'both' ? 'Ambas actividades' : TYPE_LABEL[type];
const number = (val) => Number(val || 0).toLocaleString('es-CL', {maximumFractionDigits: 1});
const pct = (val) => val==null?'—':`${number(val)} %`;
const qualityLabel=p=>p?.quality==='operational'?'Alternativa operativa factible, aproximada':p?.quality==='certified'?'Óptimo certificado para el subproblema de firmas modeladas':p?.quality==='milp-feasible'?'Solución MILP factible, sin certificado global':p?.quality==='manual'?'Edición manual, fuera de la frontera calculada':p?.modelVersion?'Solución local factible, aproximada':'Modelo anterior; recalcular';
const slotsCount = (config) => openSlots(config).length;
const labels = (model, config) => activeCourses(model)
  .map((c) => [c.sigla, `${c.sigla} · ${c.name}`]);

export function planningView(model, config, ui) {
  const choices = activityChoices(model, config);
  const courseOptions = labels(model, config);
  const enabledPairs = allowedPairs(model, config);
  const opened = slotsCount(config);
  const temporal=distributionSettings(config);
  const openDays = DAYS.map((day, i) => [i, day]).filter(([i]) =>
    openSlots(config).some((s) => slotParts(s)[0] === i));
  return `<div class="page-header"><div><h1>Planificación</h1>
    <p class="subtitle">${esc(model.campus)} · ${esc(model.period)}</p></div>
    <div class="actions"><button data-action="import">Cambiar JSON</button>
    <button class="primary" data-action="generate">Generar horarios</button></div></div>
    <div class="setup-layout">
    <section class="panel"><div class="panel-header"><h2>Horario de funcionamiento</h2>
    <span class="caption">${opened} bloques abiertos</span></div>
    <div class="panel-body">
      <div class="opening-grid">
        <span class="head">Día</span><span class="head">Apertura</span><span class="head">Cierre</span>
        ${DAYS.map((day, i) => {
          const value = config.opening[i];
          const ends = value ? BLOCKS.slice(BLOCKS.indexOf(value.start)) : [];
          return `<strong>${day.slice(0, 3)}</strong>
          <select data-change="open-start" data-day="${i}" aria-label="Apertura ${day}">
          ${options([['','Cerrado'], ...BLOCKS.map((b) => blockOption(b))], value?.start ?? '')}
          </select><select data-change="open-end" data-day="${i}" aria-label="Cierre ${day}"${dis(!value)}>
          ${options(ends.map((b) => blockOption(b,true)), value?.end ?? '')}</select>`;
        }).join('')}
      </div>
      <div class="rule"><div class="section-title"><h3>Bloqueos puntuales</h3></div>
      <div class="blocker-list">${config.blockers.length ? config.blockers.map((b, i) =>
        `<div class="blocker-row"><span>${esc(DAYS[b.day])} · ${b.block === '*' ? 'Día completo' : blockLabel(Number(b.block))} · ${esc(typeName(b.type))}</span>
        <button class="small text-button" data-action="remove-blocker" data-index="${i}">Quitar</button></div>`).join('') :
        '<p class="caption">Sin bloqueos adicionales.</p>'}</div>
      ${openDays.length ? `<form id="blocker-form" class="blocker-form">
        <label class="field">Actividad<select name="type">
        ${options([['both','Ambas'],['consult','Consultoría'],['reinforce','Reforzamiento']], 'both')}</select></label>
        <label class="field">Día<select name="day" data-change="blocker-day">${options(openDays, openDays[0][0])}</select></label>
        <label class="field">Bloque<select name="block" id="blocker-block">
        ${options([['*','Día completo'], ...openSlots(config).filter((s) =>
        slotParts(s)[0] === openDays[0][0]).map((s) => blockOption(slotParts(s)[1]))], '*')}</select></label>
        <button type="submit" class="small">Añadir</button></form>` : ''}
      </div>
    </div></section>
    <section class="panel"><div class="panel-header"><h2>Recursos académicos</h2><span class="caption">Bloques semanales</span></div>
      <div class="panel-body">
        <div class="fields-two">
        ${TYPES.map((type) => `<label class="field count-field">${TYPE_LABEL[type]}<input type="number" min="0" max="45" value="${esc(config.counts[type])}" data-change="count" data-type="${type}" aria-label="Bloques de ${TYPE_LABEL[type].toLowerCase()}"></label>`).join('')}
        </div>
        <div class="rule"><div class="section-title"><h3>Consultorías</h3>
          <button class="small" data-action="add-reserve" data-type="consult"${dis(!activeAreas(model).length)}>+ Reserva</button></div>
          <p class="caption">Los bloques sin reserva se distribuyen automáticamente.</p>
          ${config.profiles.map((profile, i) => `<div class="reserve-row">
            <select aria-label="Disciplina de la reserva" data-change="reserve-activity" data-type="consult" data-index="${i}">
              ${options(choices.map((a) => [pairKey(a), areaLabel(a)]), pairKey(profile.areas))}
            </select><input type="number" min="1" max="45" aria-label="Cantidad de reserva" value="${esc(profile.qty)}" data-change="reserve-count" data-type="consult" data-index="${i}">
            <button class="small danger" data-action="remove-reserve" data-type="consult" data-index="${i}">Quitar</button></div>`).join('')}
          ${config.profiles.length ? `<p class="caption" style="margin-top:8px">Reservados: ${config.profiles.reduce((sum,p)=>sum+p.qty,0)} / ${config.counts.consult}</p>` : ''}
          <details class="section-details" id="setup-pairs"${ui.setupPairsOpen ? ' open' : ''}><summary>Combinaciones automáticas</summary>
          <p class="caption">Cada combinación compite con las consultorías individuales y exige ambas competencias en el modo con tutores.</p>
          <div class="choice-list">${choices.filter((a) => a.length === 2).map((a) =>
            `<label class="check"><input type="checkbox" data-change="pair" value="${esc(pairKey(a))}"${chk(enabledPairs.includes(pairKey(a)))}>${esc(areaLabel(a))}</label>`).join('') || '<span class="caption">No hay combinaciones disponibles.</span>'}</div>
          </details>
        </div>
        <div class="rule"><div class="section-title"><h3>Reforzamientos</h3>
          <button class="small" data-action="add-reserve" data-type="reinforce"${dis(!courseOptions.length)}>+ Reserva</button></div>
          <p class="caption">Automático: todas las asignaturas con paralelos utilizables.</p>
          <details class="section-details" id="setup-subjects"${ui.setupSubjectsOpen || config.subjects.length ? ' open' : ''}>
            <summary>Asignaturas habilitadas${config.subjects.length ? ` · ${config.subjects.length}` : ' · Todas'}</summary>
            <label class="field">Selecciona asignaturas<select multiple size="6" data-change="subjects" aria-label="Asignaturas habilitadas">
              ${options(courseOptions, config.subjects)}</select></label>
            <button class="text-button small" data-action="clear-subjects">Todas (automático)</button></details>
          ${(config.reinforceProfiles || []).map((profile, i) =>
            `<div class="reserve-row"><select aria-label="Asignatura reservada" data-change="reserve-activity" data-type="reinforce" data-index="${i}">${options(courseOptions, profile.subject)}</select>
            <input type="number" min="1" max="45" aria-label="Bloques reservados de reforzamiento" data-change="reserve-count" data-type="reinforce" data-index="${i}" value="${esc(profile.qty)}">
            <button class="small danger" data-action="remove-reserve" data-type="reinforce" data-index="${i}">Quitar</button></div>`).join('')}
        </div>
        <div class="rule"><h3>Distribución horaria</h3>
          <label class="field">Preferencia operativa<select data-change="distribution-mode">
            ${options([['both','Comparar franjas y opciones de tarde'],['spread','Distribuir entre franjas'],['afternoon','Mayor presencia en la tarde'],['off','Solo criterio académico']],temporal.mode)}</select></label>
          <label class="field">Actividades<select data-change="distribution-scope"${dis(temporal.mode==='off')}>
            ${options([['both','Consultorías y reforzamientos'],['consult','Consultorías'],['reinforce','Reforzamientos']],temporal.scope)}</select></label>
          <label class="field">Referencia académica<select data-change="distribution-reference"${dis(temporal.mode==='off')}>
            ${options([['weekly','Mayor alcance semanal encontrado'],['daily','Mayor oportunidad diaria encontrada'],['balanced','Punto representativo de Pareto']],temporal.reference)}</select></label>
          <label class="field">Pérdida máxima aceptable (puntos porcentuales)<input type="number" min="0" max="100" step="any" data-change="distribution-loss" value="${esc(temporal.maxLoss)}"${dis(temporal.mode==='off')}></label>
          <p class="caption">0 = sin pérdida. El límite se aplica por separado a cada índice semanal y diario de consultorías y reforzamientos. Se conservan los recursos y reservas de la referencia.</p>
        </div>
        <div class="rule"><p class="caption">Se permite una consultoría y un reforzamiento simultáneos, con tutores diferentes. La apertura es fija.</p></div>
      </div>
    </section></div>`;
}
function shareLine(items, type) {
  const counts = new Map();
  for (const item of items.filter((x) => x.type === type)) {
    const key = item.type === 'consult' ? areaLabel(item.areas) : item.subject;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts].map(([key, count]) =>
    `<span><strong>${esc(key)}</strong> ${count}</span>`).join('');
}
function distinctEntries(plans,current){
  const entries=Object.entries(plans).sort(([a],[b])=>Number(b===current)-Number(a===current));
  return entries.filter(([k,p],i)=>k==='manual'||p.operational||!p.objectives||!entries.slice(0,i).some(([other,q])=>other!=='manual'&&!q.operational&&q.objectives&&q.items.length===p.items.length&&Math.abs(q.objectives.weekly-p.objectives.weekly)<1e-7&&Math.abs(q.objectives.daily-p.objectives.daily)<1e-7));
}
const signedPP=x=>x==null?'—':(x>=0?'+':'')+Number(x).toLocaleString('es-CL',{maximumFractionDigits:3})+' pp';
function operationalText(p){
  const o=p.operational;
  return `Referencia: ${esc(CRITERIA[o.reference].label)} · límite ${number(o.maxLoss)} pp<br>`+
    Object.entries(o.loss).map(([t,v])=>`${t==='consult'?'C':'R'}: pérdida semanal ${signedPP(v.weekly)}, diaria ${signedPP(v.daily)}`).join('<br>');
}
function compareView(plans, current) {
  return `<div class="panel comparison"><div class="panel-header">
    <h2>Comparar soluciones de Pareto</h2><button class="small" data-action="compare">Cerrar</button></div>
    <div class="table-scroll"><table class="comparison-table"><thead><tr>
    <th>Criterio</th><th>Consultorías</th><th>Refuerzos</th><th>Índice semanal C / R</th>
    <th>Índice diario C / R</th><th>Objetivos W / D</th><th>M / A / T · C / R</th><th>Diferencia respecto a referencia</th><th></th></tr></thead><tbody>
    ${distinctEntries(plans,current).map(([key,p]) => {
      if (!p.metrics) return '';
      const c = p.metrics.consult, r = p.metrics.reinforce, bands=distributionCounts(p.items);
      return `<tr class="${key === current ? 'selected-row' : ''}">
      <td><strong>${esc(CRITERIA[key]?.label||key)}</strong><br><small>${esc(qualityLabel(p))}</small></td><td>${c.assigned}/${c.requested}</td>
      <td>${r.assigned}/${r.requested}</td><td>${c.requested ? pct(c.weeklyIndex) : '—'} / ${r.requested ? pct(r.weeklyIndex) : '—'}</td>
      <td>${c.requested ? pct(c.dailyIndex) : '—'} / ${r.requested ? pct(r.dailyIndex) : '—'}</td>
      <td>${p.objectives?number(p.objectives.weekly)+' / '+number(p.objectives.daily):'—'}</td><td>C: ${bands.consult.join(' / ')}<br>R: ${bands.reinforce.join(' / ')}</td><td>${p.operational?operationalText(p):'—'}</td><td><button class="small" data-action="criterion" data-value="${key}"${dis(key === current)}>${key === current ? 'Actual' : 'Ver horario'}</button></td></tr>`;
    }).join('')}</tbody></table></div><div class="panel-body caption">
    C: consultorías. R: reforzamientos. M: mañana (1–8), A: almuerzo, T: tarde (9–16). Las alternativas académicas son no dominadas entre las soluciones encontradas, no necesariamente en toda la frontera. Las alternativas operativas se muestran por separado y pueden estar dominadas académicamente dentro del límite elegido. Cupos y firmas no representan estudiantes ni probabilidades.
    </div></div>`;
}
export function scheduleView(model, workspace, team, ui) {
  const config = workspace.config;
  const proposals = workspace.proposals[workspace.mode] || {};
  const plan = proposals[workspace.criterion];
  const items = plan?.items || [];
  const ready = Boolean(plan && !plan.errors?.length);
  const stale = workspace.dirty || !ready;
  const assigned = (type) => items.filter((x) => x.type === type).length;
  const staffed = items.filter((x) => x.tutor && team.some((t) => t.id === x.tutor)).length;
  const pending = TYPES.reduce((sum,type) => sum +
    Math.max(0,config.counts[type] - assigned(type)), 0);
  const isConfirmed = workspace.confirmed && !workspace.dirty &&
    workspace.confirmed.mode === workspace.mode &&
    workspace.confirmed.criterion === workspace.criterion &&
    JSON.stringify(workspace.confirmed.items) === JSON.stringify(items);
  return `<div class="page-header"><div><h1>Horarios recomendados</h1>
    <p class="subtitle">${esc(model.campus)} · ${esc(model.period)}
    ${isConfirmed ? ' · <span class="confirmed">Confirmado</span>' : plan && workspace.dirty ? ' · <span class="warning">Recalcular por cambios</span>' : ''}</p></div>
    <div class="actions">
    ${workspace.confirmed && !isConfirmed ? '<button data-action="restore-confirmed">Restaurar confirmado</button>' : ''}
    <button data-action="undo"${dis(!ui.undoAvailable)}>Deshacer</button>
    <button data-action="generate"${dis(ui.generating)}>${ui.generating ? 'Calculando…' : 'Generar propuestas'}</button>
    <button data-action="confirm" class="primary"${dis(stale || isConfirmed)}>Confirmar horario</button></div></div>
    <div class="metric-strip"><div class="metric"><span>Consultorías</span><strong>${assigned('consult')} / ${config.counts.consult}</strong></div>
      <div class="metric"><span>Reforzamientos</span><strong>${assigned('reinforce')} / ${config.counts.reinforce}</strong></div>
      <div class="metric"><span>Bloques pendientes</span><strong class="${pending ? 'pending' : 'ok'}">${pending}</strong></div>
      <div class="metric"><span>${workspace.mode === 'staffed' ? 'Con tutor asignado' : 'Modalidad'}</span><strong>${workspace.mode === 'staffed' ? `${staffed} / ${items.length}` : 'Académica'}</strong></div></div>
    <section class="panel schedule-panel">
      <div class="schedule-toolbar">
        <div class="toolbar"><div class="segment" aria-label="Modalidad">
          ${[['academic','Académica'],['staffed','Con tutores']].map(([mode,label]) =>
            `<button data-action="mode" data-value="${mode}" aria-pressed="${mode === workspace.mode}">${label}</button>`).join('')}</div>
          <select aria-label="Criterio de recomendación" data-change="criterion">
          ${options(Object.entries(CRITERIA).filter(([key])=>distinctEntries(proposals,workspace.criterion).some(([k])=>k===key)||!Object.keys(proposals).length&&['balanced','weekly','daily'].includes(key)).map(([key,c])=>[key,c.label]),workspace.criterion)}</select>
          <button class="small" data-action="compare"${dis(!ready)}>Comparar</button>
        </div>
        <div class="toolbar">
          <div class="segment" aria-label="Mostrar actividades">${[['all','Ambos'],['consult','Consultorías'],['reinforce','Refuerzos']].map(([key,label]) =>
            `<button data-action="filter" data-value="${key}" aria-pressed="${ui.filter === key}">${label}</button>`).join('')}</div>
          <button class="small" data-action="export"${dis(stale)}>JSON</button>
          <button class="small" data-action="print"${dis(stale)}>Imprimir</button>
        </div>
      </div>
      ${ui.compare && ready ? compareView(proposals, workspace.criterion) : ''}
      ${calendarHtml(config, items, team, ui.filter)}
      <div class="legend">${activeAreas(model).map((a)=>`<span class="${areaClass(a)}"><i></i>${esc(a)}</span>`).join('')}
      <span><i class="closed-swatch"></i>Cerrado</span><span><i class="dash"></i>Reforzamiento</span>
      ${items.some((x) => x['pinned']) ? '<span>⌑ Fijado</span>' : ''}
      </div>
    </section>
    ${plan ? `<p class="status-line">${esc(qualityLabel(plan))}${plan.search?.reason?' · '+esc(plan.search.reason):''}</p>` : ''}
    ${ready&&plan.distributionSearch&&plan.distributionSearch.mode!=='off'?'<p class="status-line">'+(plan.distributionSearch.found.length?'Alternativas operativas disponibles en el selector y en Comparar.':'No se encontró otra distribución dentro del límite elegido. La búsqueda aproximada no demuestra que sea imposible.')+'</p>':''}
    ${ready&&plan.operational?'<p class="status-line">'+operationalText(plan)+'</p>':''}
    ${!plan ? '<p class="status-line">Genera propuestas con los parámetros definidos en Planificación.</p>' : ''}
    ${plan && workspace.dirty ? '<p class="status-line warning">La configuración o los tutores cambiaron. El horario anterior se conserva para revisión; recalcula antes de confirmar.</p>' : ''}
    ${ready && !workspace.dirty && pending ? '<p class="status-line warning">Quedaron bloques pendientes con las restricciones y la búsqueda actual. No se presume que sea imposible otra solución.</p>' : ''}
    ${items.length ? `<div class="status-line">${shareLine(items, 'consult')}${shareLine(items,'reinforce')}</div>` : ''}
    <details id="academic-analysis" class="panel analysis-panel"${ui.analysisOpen ? ' open' : ''}>
      <summary>Análisis académico</summary><div id="analysis-content" class="analysis-content">${analysisView(model,config,ui,plan)}</div>
    </details>`;
}
export function analysisView(model, config, ui, plan) {
  const area = ui.analysisArea || 'all';
  const subject = ui.analysisSubject || 'all';
  const pool = model.groups.filter((g) => (area === 'all' || g.area === area) &&
    (subject === 'all' || g.sigla === subject));
  const poolSet = new Set(pool.map((g) => g.id));
  const counters = {};
  for (const [slot, statuses] of Object.entries(model.opportunities)) {
    counters[slot] = model.groups.filter((g, i) => poolSet.has(g.id) &&
      isOpportunity(statuses[i]) && model.access[slot][i].opportunity > 0).length;
  }
  const max = Math.max(1, ...Object.values(counters));
  const relevant = activeCourses(model).filter((c) => area === 'all' || c.area === area);
  const selectedSlot = ui.analysisSlot;
  return `<div class="toolbar"><label class="field">Disciplina<select data-change="analysis-area">
    ${options([['all','Todas'],...activeAreas(model).map((a)=>[a,a])],area)}</select></label>
    <label class="field">Asignatura<select data-change="analysis-subject">
    ${options([['all','Todas'],...relevant.map((c)=>[c.sigla,c.sigla])],subject)}</select></label>
    <div style="flex:1"></div><span class="caption">${pool.length} paralelos base · Cupos asociados: ${number(pool.reduce((s,p)=>s+p.cupo,0))}</span>
    </div><p class="caption">Paralelos con al menos una firma de oportunidad modelada. La información parcial condiciona los resultados. Selecciona un bloque para revisar la evidencia.</p>
    <div class="calendar-scroll"><div class="analysis-grid"><div class="heat-head">Bloque</div>
    ${DAYS.map((d)=>`<div class="heat-head">${d}</div>`).join('')}
    ${BLOCKS.map((b)=>`<div class="heat-head">${blockLabel(b)}</div>${DAYS.map((_,day)=>{
      const slot=`${day}:${b}`; const count=counters[slot]; const level=count ? Math.ceil(5*count/max) : 0;
      return `<button class="heat level-${level}" data-action="analysis-slot" data-slot="${slot}" data-selected="${slot===selectedSlot}" aria-label="${esc(slotLabel(slot))}: ${count} paralelos">${count}</button>`;
    }).join('')}`).join('')}</div></div>
    ${selectedSlot ? analysisSlotRows(model,poolSet,selectedSlot) : ''}
    <div class="rule"><h3>Integridad curricular</h3>
      <p class="caption">Paralelos: ${model.trajectories.summary.verifiable} verificables en el alcance curricular registrado · ${model.trajectories.summary.partial} parciales · ${model.trajectories.summary.indeterminate} indeterminados. Firmas modeladas: ${number(model.trajectories.summary.signatureCount)}. Contextos con enumeración limitada: ${number(model.trajectories.summary.truncatedContexts)}; incompatibles: ${number(model.trajectories.summary.incompatibleContexts)}. Ningún testigo omite dominios horarios conocidos. No acredita cargas individuales completas.</p>
      <p class="caption">Presencia potencial: ventana entre clases o franja adyacente, sin conflicto observado. Tener clase ese día, por sí solo, no acredita presencia en esta franja. La distancia temporal es descriptiva.</p></div>
    ${plan?.metrics && plan.modelVersion===MODEL_VERSION ? `<div class="rule"><h3>Índices de la propuesta</h3>
    <div class="table-scroll"><table class="comparison-table"><thead><tr><th>Recurso</th><th>Alcance semanal ajustado</th><th>Oportunidad diaria ajustada</th><th>Semanal mín / media / máx</th><th>Diaria mín / media / máx</th><th>Diaria por días académicos</th><th>Cupos modelados / asociados</th></tr></thead><tbody>
    ${TYPES.map(t=>{const m=plan.metrics[t];return `<tr><td>${TYPE_LABEL[t]}</td>
       <td>${m.requested?pct(m.weeklyIndex):'—'}</td><td>${m.requested?pct(m.dailyIndex):'—'}</td>
       <td>${m.requested?[m.weeklyMin,m.weeklyMean,m.weeklyMax].map(pct).join(' / '):'—'}</td>
       <td>${m.requested?[m.dailyMin,m.dailyMean,m.dailyMax].map(pct).join(' / '):'—'}</td>
       <td>${m.requested?pct(m.academicDayIndex):'—'}</td>
       <td>${number(m.associatedCupos)} / ${number(m.allCupos??m.associatedCupos)}</td></tr>
       <tr><td colspan="7"><small>Verificables: ${number(m.verifiableCupos)} cupos · Parciales: ${number(m.partialCupos)} · Indeterminados: ${number(m.unknownCupos)} · Índices condicionados a cupos modelados (semanal / diario): ${pct(m.weeklyConditional)} / ${pct(m.dailyConditional)} · Contextos sin resolver: ${number(m.unresolvedContexts)} · Días de funcionamiento: ${m.openDays??'—'} · Base con días académicos observados: ${number(m.academicDayCupos)} cupos</small></td></tr>`;}).join('')}
    </tbody></table></div>
    <p class="caption">Los índices ajustados aplican 1/√2 solo a consultorías combinadas. La cobertura mínima, media y máxima se calcula sobre firmas modeladas, no sobre estudiantes. El diario principal divide por los días abiertos del CIAC; el complementario divide por los días abiertos con actividad observada de cada firma. La ausencia de información no es disponibilidad confirmada. Los índices principales se dividen por todos los cupos del alcance; los indeterminados no aportan evidencia y no se declaran indisponibles. Los mínimos, medias y máximos son exclusivos de los testigos encontrados, no límites de trayectorias reales.</p></div>` : ''}
    <div class="rule"><h3>Fuente académica</h3><p class="caption">Fecha de generación del archivo: ${esc(model.date || 'No informada')}. No confirma la publicación oficial ni la vigencia de cada paralelo. Los bloques CIAC agrupan pares de bloques académicos; almuerzo es una franja independiente.</p>
    ${model.excluded.length ? `<p class="caption">Excluidos por información insuficiente: ${model.excluded.map((x)=>esc(`${x.sigla} / ${x.parallel} (${x.reason})`)).join('; ')}.</p>` : ''}
    ${model.invalidHours ? `<p class="caption">${model.invalidHours} filas horarias con formato no reconocido.</p>` : ''}</div>`;
}
function analysisSlotRows(model, poolSet, slot) {
  const rows=model.groups.flatMap((g,i)=>poolSet.has(g.id)?[{...g,...model.access[slot][i],status:model.opportunities[slot][i],
    record:model.trajectories.records[i]}]:[]);
  return `<div><h3>${esc(slotLabel(slot))} · ${rows.length} paralelos</h3>
    <div class="table-scroll"><table class="evidence-table"><thead><tr><th>Asignatura</th><th>Paralelo</th><th>Cupos</th><th>Situación</th></tr></thead><tbody>
    ${rows.map(p=>`<tr><td>${esc(p.sigla)}</td><td>${esc(p.parallel)}</td><td>${number(p.cupo)}</td>
    <td>${statusLabel(p)}<details><summary>Contextos y limitaciones</summary>${p.record.contexts.flatMap(c=>c.contexts).map(c=>`<p><small>${esc(c.label)} · ${c.quality==='verifiable'?'Verificable':'Parcial'}${c.missing.length?' · Faltantes: '+esc(c.missing.join(', ')):''}${c.discrepancies.length?' · Discrepancias: '+esc(c.discrepancies.join(', ')):''}${c.truncated?' · Enumeración parcial por límite computacional':''}</small></p>`).join('')}${p.record.unresolved.map(c=>`<p><small>${esc(c.label)}: ${esc(c.reason)}</small></p>`).join('')}</details></td></tr>`).join('')||'<tr><td colspan="4">Sin datos.</td></tr>'}</tbody></table></div></div>`;
}
export function statusLabel(a) {
  if(!a||a.quality==='indeterminate')return 'Indeterminado: información insuficiente.';
  const state=a.quality==='verifiable'?'Verificable en el alcance registrado':'Parcial: no confirma disponibilidad';
  const availability=a.observedFree===null?'Disponibilidad indeterminada':a.observedFree>0?'Sin choque en al menos un horario observado':'Conflicto en todos los horarios observados';
  const presence=[a.between?'Ventana entre clases':null,a.adjacent?'Franja adyacente':null,a.sameDay&&!a.between&&!a.adjacent?(a.status==='conflict'?'Clase registrada en la franja (choque)':'Clase ese día, sin evidencia en la franja'):null].filter(Boolean).join(' / ')||'Sin evidencia de presencia';
  const time=[a.before!=null?'Anterior: '+number(a.before)+' min':null,a.after!=null?'Posterior: '+number(a.after)+' min':null].filter(Boolean).join(' · ');
  return `<span>${state}. ${a.opportunity>0?'Oportunidad estructural modelada':a.status==='conflict'?'Choque directo registrado':'Sin oportunidad modelada'}.</span><br><small>${availability} · ${presence}${time?' · Distancia mínima entre franjas conocidas: '+time:''}</small>`;
}
export function tutorView(model, team, plan) {
  return `<div class="page-header"><div><h1>Tutores</h1>
    <p class="subtitle">${esc(model.campus)} · ${esc(model.period)} · ${team.length} registrados</p></div>
    <button class="primary" data-action="add-tutor">+ Registrar tutor</button></div>
    <section class="panel">${!team.length ? '<p class="empty">Aún no hay tutores registrados para este campus y período.</p>' :
      `<div class="table-scroll"><table class="list-table"><thead><tr><th>Nombre y carrera</th><th>Competencias</th><th>Disponibilidad</th><th>Carga asignada</th><th></th></tr></thead><tbody>
      ${team.map((t)=>`<tr><td><div class="tutor-name">${esc(t.name)}</div><small>${esc(t.career)}</small></td>
      <td><div class="pills">${t.roles.map((r)=>`<span class="tag">${TYPE_LABEL[r]}</span>`).join('')}
      ${[...t.areas.map(a=>AREA_SHORT[a]),...t.subjects].map(x=>`<span class="tag">${esc(x)}</span>`).join('')}</div></td>
      <td>${t.slots.length} bloques</td>
      <td>${plan ? plan.items.filter((x)=>x.tutor===t.id).length : '—'} / ${t.max}</td>
      <td><div class="actions"><button class="small" data-action="edit-tutor" data-id="${esc(t.id)}">Editar</button>
      <button class="small danger" data-action="delete-tutor" data-id="${esc(t.id)}">Eliminar</button></div></td></tr>`).join('')}</tbody></table></div>`}
    </section>`;
}
export function tutorForm(model, tutor, busy) {
  const t=tutor;
  return `<form id="tutor-form"><div class="dialog-head"><h2>${t.id ? 'Editar tutor' : 'Registrar tutor'}</h2>
    <button type="button" class="close" data-action="close-tutor" aria-label="Cerrar">×</button></div>
    <div class="dialog-body">
    <div class="fields-two"><label class="field">Nombre<input name="name" required autocomplete="off" value="${esc(t.name)}"></label>
    <label class="field">Carrera<input name="career" list="careers" required value="${esc(t.career)}"><datalist id="careers">${model.careers.map(c=>`<option value="${esc(c)}"></option>`).join('')}</datalist></label></div>
    <span class="caption">${esc(model.campus)} · ${esc(model.period)}</span>
    <div><h3>Funciones</h3><div class="choice-list">${TYPES.map(type=>`<label class="check"><input type="checkbox" name="roles" value="${type}"${chk(t.roles.includes(type))}>${TYPE_LABEL[type]}</label>`).join('')}</div></div>
    <div><h3>Disciplinas de consultoría</h3><div class="choice-list">${AREAS.map(a=>`<label class="check"><input type="checkbox" name="areas" value="${esc(a)}"${chk(t.areas.includes(a))}>${esc(a)}</label>`).join('')}</div></div>
    <label class="field">Asignaturas de reforzamiento<select name="subjects" multiple size="5">${options(labels(model,{}),t.subjects)}</select></label>
    <div class="fields-three">${[
      ['max','Máximo semanal',t.max,true],['daily','Máximo diario',t.daily,false],
      ['consecutive','Máximo consecutivo',t.consecutive,false],['consultLimit','Máx. consultorías',t.limits.consult,false],
      ['reinforceLimit','Máx. reforzamientos',t.limits.reinforce,false],
    ].map(([name,label,value,required])=>`<label class="field">${label}<input type="number" min="0" max="45" name="${name}" value="${esc(value??'')}"${required?' required':''}></label>`).join('')}</div>
    <details><summary>Clases del tutor (opcional)</summary><label class="field">Paralelos inscritos del tutor<select name="classes" multiple size="5" data-change="tutor-classes">
    ${options(model.all.flatMap(c=>c.parallels.map(p=>[p.id,`${c.sigla} · ${p.parallel} · ${c.name}`])),t.classes)}</select></label><p class="caption">Las clases seleccionadas bloquean las franjas correspondientes.</p></details>
    <div><h3>Disponibilidad semanal</h3><p class="caption">Selecciona los bloques confirmados por el tutor.</p>
    <div id="availability-grid">${availabilityHtml(t.slots,busy)}</div></div>
    <p id="tutor-error" class="warning" role="alert"></p></div>
    <div class="dialog-foot"><button type="button" data-action="close-tutor">Cancelar</button>
    <button type="submit" class="primary">Guardar tutor</button></div></form>`;
}

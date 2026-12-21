import {
  AREAS, AREA_SHORT, DAYS, BLOCKS, TYPES, TYPE_LABEL, activeCourses,
  campuses, periods, parseAcademic, canonicalAreas, blockLabel, slotParts,
  slotLabel, pairKey, itemsTitle, isOpportunity,
} from './data-model.js';
import {
  emptyConfig, openSlots, allowedSlots, consultProfiles, itemKey, configErrors,
  validatePlan, tutorEligible, tutorCanTake, tutorErrors,
} from './constraints.js';
import {CRITERIA, solveAlternatives, summarize, explain} from './engine.js';
import {MODEL_VERSION} from './coverage.js';
import {
  readState, writeState, workspaceFor, workspaceKey, teamFor, invalidateWorkspace,
  clone, newId,
} from './state.js';
import {esc, options, chk, dis, areaLabel, blockOption, availabilityHtml} from './calendar.js';
import {
  planningView, scheduleView, analysisView, tutorView, tutorForm,
  statusLabel,
} from './views.js';

const $ = (id) => document.getElementById(id);
const state = readState(window.localStorage);
const ui = {
  view: 'plan', filter: 'all', compare: false, analysisOpen: false,
  analysisArea: 'all', analysisSubject: 'all', analysisSlot: null,
  generating: false, undoAvailable: false,
};
const historyByWorkspace = new Map();
let raw = null;
let model = null;
let current = null;
let loadedName = 'Horarios académicos';
let tutorDraft = null;
let editContext = null;
let manualLoad = false;
const team = () => teamFor(state, model.campus, model.period);
const activePlan = () => current.proposals[current.mode]?.[current.criterion];
const excluded = () => current.excluded[current.mode] || [];
const currentKey = () => workspaceKey(model.campus, model.period);
const history = () => {
  const key = currentKey();
  if (!historyByWorkspace.has(key)) historyByWorkspace.set(key, []);
  return historyByWorkspace.get(key);
};
function notify(message = '', error = false) {
  const node = $('notice');
  node.hidden = !message;
  node.className = 'notice' + (error ? ' error' : '');
  node.textContent = message;
}
function persist() {
  try {
    writeState(window.localStorage, state);
  } catch {
    notify('No se pudo guardar localmente. Exporta el horario antes de cerrar.', true);
  }
}
function normalizeWorkspace(workspace) {
  workspace.config = {...emptyConfig(), ...workspace.config};
  workspace.config.distribution = {...emptyConfig().distribution,...workspace.config.distribution};
  workspace.config.counts = {...emptyConfig().counts, ...workspace.config.counts};
  workspace.proposals ||= {};
  workspace.staleModes ||= [];
  if (Array.isArray(workspace.excluded)) {
    workspace.excluded = {academic: workspace.excluded, staffed: []};
  }
  workspace.excluded ||= {academic: [], staffed: []};
  workspace.pins ||= {academic: [], staffed: []};
  workspace.mode = workspace.mode === 'staffed' ? 'staffed' : 'academic';
  if (!CRITERIA[workspace.criterion]) workspace.criterion = 'balanced';
  for(const mode of ['academic','staffed']){
    if(Object.values(workspace.proposals[mode]||{}).some(p=>p.modelVersion!==MODEL_VERSION)&&!workspace.staleModes.includes(mode))workspace.staleModes.push(mode);
  }
  workspace.dirty = workspace.staleModes.includes(workspace.mode);
}
function switchContext(campus, period) {
  const available = periods(raw, campus);
  if (!available.length) throw new Error('No hay períodos diurnos para el campus.');
  period = available.includes(period) ? period : available[0];
  model = parseAcademic(raw, campus, period);
  state.campus = campus;
  state.period = period;
  current = workspaceFor(state, campus, period);
  normalizeWorkspace(current);
  if (current.sourceDate !== undefined &&
      current.sourceDate !== model.date) invalidateWorkspace(current);
  current.sourceDate = model.date;
  $('campus').innerHTML = options(campuses(raw).map((c) =>
    [c, c.replace('Santiago ', '')]), campus);
  $('period').innerHTML = options(available.map((p) => [p,p]), period);
  $('campus').disabled = $('period').disabled = false;
  $('source-status').textContent = `${loadedName} · ${model.date?.slice(0,10) || 'Sin fecha'}`;
  ui.analysisArea = ui.analysisSubject = 'all';
  ui.analysisSlot = null;
  ui.compare = false;
  ui.analysisOpen = false;
  persist();
  render();
}
function loadAcademic(data, label) {
  if (!campuses(data).length) throw new Error('El archivo no contiene horarios diurnos utilizables.');
  raw = data;
  loadedName = label;
  const campus = campuses(data).includes(state.campus) ?
    state.campus : campuses(data)[0];
  switchContext(campus, state.period);
}
function navigate(view) {
  if (!['plan','schedule','tutors'].includes(view)) return;
  ui.view = view;
  window.history.replaceState(null, '', '#' + view);
  render();
}
function render() {
  if (!model || !current) return;
  ui.undoAvailable = history().length > 0;
  for (const anchor of document.querySelectorAll('[data-view]')) {
    if (anchor.dataset.view === ui.view) anchor.setAttribute('aria-current','page');
    else anchor.removeAttribute('aria-current');
  }
  const content = $('content');
  if (ui.view === 'plan') {
    if ($('setup-subjects')) ui.setupSubjectsOpen = $('setup-subjects').open;
    content.innerHTML = planningView(model,current.config,ui);
  }
  if (ui.view === 'schedule') {
    content.innerHTML = scheduleView(model,current,team(),ui);
    $('academic-analysis')?.addEventListener('toggle', (event) => {
      ui.analysisOpen = event.target.open;
    });
  }
  if (ui.view === 'tutors') {
    const plan = current.staleModes.includes('staffed') ? null :
      current.proposals.staffed?.[current.criterion];
    content.innerHTML = tutorView(model,team(),plan);
  }
}
function changedConfig() {
  invalidateWorkspace(current);
  history().length = 0;
  persist();
  notify('');
  render();
}
function remember() {
  history().push(clone({
    config: current.config, proposals: current.proposals, mode: current.mode,
    criterion: current.criterion, excluded: current.excluded, pins: current.pins,
    staleModes: current.staleModes, dirty: current.dirty,
    confirmed: current.confirmed,
  }));
  if (history().length > 12) history().shift();
}
function recomputeMetrics(plan) {
  Object.assign(plan, summarize(model,current.config,plan.items,plan.criterion),{quality:'manual',proof:null,search:null});
  delete plan.operational;delete plan.distributionSearch;
  plan.errors = validatePlan(model,current.config,plan.items,team(),
    current.mode,excluded());
}
function runSearch(input) {
  const local=()=>solveAlternatives(input.model,input.config,input.tutors,input.mode,input.locked,input.excluded);
  if(!window.Worker)return Promise.resolve().then(local);
  return new Promise((resolve,reject)=>{
    let worker,partial,finished=false;
    const finish=(result,error)=>{
      if(finished)return;finished=true;clearTimeout(timer);worker?.terminate();
      if(result){resolve(result);return;}
      try{resolve(local());}catch(e){reject(error||e);}
    };
    const timer=setTimeout(()=>finish(partial),27000);
    try{
      worker=new Worker(new URL('./worker.js',import.meta.url),{type:'module'});
      worker.onmessage=({data})=>{
        if(data.partial){partial=data.proposals;notify('Planificación factible obtenida. Comparando soluciones…');return;}
        if(data.error){finish(partial,new Error(data.error));return;}
        finish(data.proposals);
      };
      worker.onerror=()=>finish(partial);
      worker.postMessage(input);
    }catch(error){finish(null,error);}
  });
}
async function generate({keepUndo = true, preserveExisting = false} = {}) {
  if (ui.generating || !model) return;
  const errors = configErrors(model,current.config);
  if (errors.length) return notify(errors.join(' '),true);
  const locked = current.pins[current.mode] || [];
  const lockErrors = validatePlan(model,current.config,locked,team(),
    current.mode,excluded());
  if (lockErrors.length) {
    navigate('schedule');
    return notify('Revisa los bloques fijados: ' + lockErrors.join(' '),true);
  }
  const key = currentKey();
  const mode = current.mode;
  const workspace = current;
  ui.generating = true;
  navigate('schedule');
  notify('Calculando propuestas con las restricciones actuales…');
  $('campus').disabled = $('period').disabled = true;
  try {
    const result = await runSearch({
      model, config: clone(workspace.config), tutors: clone(team()), mode,
      locked: clone(locked), excluded: [...excluded()],
    });
    if (key !== currentKey()) return;
    const issues = Object.values(result).flatMap((p) => p.errors || []);
    if (issues.length) throw new Error([...new Set(issues)].join(' '));
    if (keepUndo) remember();
    const manual=preserveExisting&&!workspace.dirty?Object.values(workspace.proposals[mode]||{}).find(p=>p.quality==='manual'):null;
    workspace.proposals[mode]=manual?{...result,manual:{...manual,criterion:'manual'}}:result;
    if(!workspace.proposals[mode][workspace.criterion])workspace.criterion=manual?'manual':'balanced';
    workspace.staleModes = workspace.staleModes.filter((m) => m !== mode);
    workspace.dirty = workspace.staleModes.includes(workspace.mode);
    persist();
    notify('');
  } catch (error) {
    notify('No se pudo generar el horario: ' + error.message,true);
  } finally {
    ui.generating = false;
    $('campus').disabled = $('period').disabled = false;
    render();
  }
}
function changeMode(mode) {
  if (ui.generating || mode === current.mode) return;
  current.mode = mode;
  if(!current.proposals[mode]?.[current.criterion])current.criterion='balanced';
  current.dirty = current.staleModes.includes(mode);
  ui.compare = false;
  persist();
  render();
  if (!activePlan() && configErrors(model,current.config).length === 0) {
    generate();
  }
}
function setCriterion(criterion) {
  if (ui.generating || !CRITERIA[criterion]) return;
  current.criterion = criterion;
  persist();
  render();
  if (!activePlan() && configErrors(model,current.config).length === 0) {
    generate({preserveExisting:true});
  }
}
function downloadPlan() {
  const plan=activePlan();
  if (!plan || current.dirty) return;
  const payload = {
    campus:model.campus, period:model.period, sourceDate:model.date,
    config:current.config, mode:plan.mode, criterion:plan.criterion,
    modelVersion:plan.modelVersion, objectives:plan.objectives, quality:plan.quality, proof:plan.proof, search:plan.search,
    operational:plan.operational, distributionSearch:plan.distributionSearch, metrics:plan.metrics, items:plan.items.map((item)=>({...item})),
    confirmed: Boolean(current.confirmed &&
      JSON.stringify(current.confirmed.items)===JSON.stringify(plan.items)),
  };
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],
    {type:'application/json'}));
  const a=document.createElement('a');
  a.href=url;
  a.download=`planificacion-ciac-${model.campus.replaceAll(' ','-').toLowerCase()}-${model.period}.json`;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function confirmPlan() {
  const plan=activePlan();
  if (!plan || current.dirty) return;
  const errors=validatePlan(model,current.config,plan.items,team(),
    current.mode,excluded());
  if (errors.length) return notify(errors.join(' '),true);
  const pending=TYPES.reduce((sum,type)=>sum+plan.metrics[type].pending,0);
  if (pending && !window.confirm(`Quedan ${pending} bloques pendientes. ¿Confirmar esta planificación parcial?`)) return;
  current.confirmed={
    mode:plan.mode, criterion:plan.criterion, items:clone(plan.items),
    config:clone(current.config), sourceDate:model.date, at:new Date().toISOString(),
  };
  persist();
  notify('Horario confirmado y guardado en este navegador.');
  render();
}
function restoreConfirmed() {
  const saved=current.confirmed;
  if(!saved)return;
  if(!window.confirm('¿Restaurar el horario y la configuración confirmados? El equipo de tutores no se modificará.'))return;
  const errors=[...configErrors(model,saved.config),...validatePlan(model,saved.config,saved.items,team(),saved.mode,[])];
  if(errors.length)return notify('El horario confirmado ya no es factible: '+errors.join(' '),true);
  remember();
  current.config=clone(saved.config);
  current.config.distribution={...emptyConfig().distribution,...current.config.distribution};
  current.mode=saved.mode;
  current.criterion=CRITERIA[saved.criterion]?saved.criterion:'manual';
  current.excluded[saved.mode]=[];
  current.pins[saved.mode]=saved.items.filter(x=>x['pinned']).map(clone);
  const result={mode:saved.mode,criterion:saved.criterion,items:clone(saved.items),errors:[],quality:'manual',
    ...summarize(model,current.config,saved.items,saved.criterion)};
  current.proposals[saved.mode]={[saved.criterion]:result};
  current.staleModes=['academic','staffed'].filter(m=>m!==saved.mode);
  current.dirty=false;
  persist();render();notify('Horario confirmado restaurado.');
}
function profiles(type) {
  return type==='consult'?current.config.profiles:current.config.reinforceProfiles;
}
function updateAnalysis() {
  const container=$('analysis-content');
  if (container) container.innerHTML=analysisView(model,current.config,ui,activePlan());
}
function tutorBusy(classes) {
  return new Set(model.all.flatMap((c)=>c.parallels)
    .filter((p)=>classes.includes(p.id)).flatMap((p)=>p.busy));
}
function openTutor(id=null) {
  const existing=team().find((t)=>t.id===id);
  tutorDraft=existing?clone(existing):{
    id:null,name:'',career:'',campus:model.campus,period:model.period,
    roles:['consult'],areas:[],subjects:[],classes:[],slots:[],
    max:null,daily:null,consecutive:null,limits:{consult:null,reinforce:null},
  };
  tutorDraft.classes ||= [];
  tutorDraft.limits ||= {consult:null,reinforce:null};
  tutorDraft.slots=tutorDraft.slots.filter((s)=>!tutorBusy(tutorDraft.classes).has(s));
  $('tutor-dialog').innerHTML=tutorForm(model,tutorDraft,tutorBusy(tutorDraft.classes));
  $('tutor-dialog').showModal();
}
function refreshAvailability() {
  const busy=tutorBusy(tutorDraft.classes);
  tutorDraft.slots=tutorDraft.slots.filter((s)=>!busy.has(s));
  $('availability-grid').innerHTML=availabilityHtml(tutorDraft.slots,busy);
}
function readTutor(form) {
  const values=new FormData(form);
  const num=(name)=>values.get(name)===''?null:Number(values.get(name));
  return {
    id:tutorDraft.id||newId(),name:String(values.get('name')||'').trim(),
    career:String(values.get('career')||'').trim(),campus:model.campus,period:model.period,
    roles:values.getAll('roles'),areas:canonicalAreas(values.getAll('areas').flatMap(p=>p.split('|'))),
    subjects:values.getAll('subjects'),classes:values.getAll('classes'),
    slots:tutorDraft.slots.slice(),max:num('max'),daily:num('daily'),
    consecutive:num('consecutive'),limits:{consult:num('consultLimit'),reinforce:num('reinforceLimit')},
  };
}
function detailTutorOptions(item) {
  const other=activePlan().items.filter((x)=>itemKey(x)!==editContext.key);
  return team().filter((t)=>tutorCanTake(t,item,other)).map((t)=>[t.id,t.name]);
}
function editedItem() {
  const base=editContext.item;
  const slot=$('edit-slot').value;
  const activity=$('edit-activity').value;
  const item={...base,slot,pinned:$('edit-pin').checked};
  if (base.type==='consult') item.areas=canonicalAreas(activity.split('|'));
  else {
    item.subject=activity;
    item.areas=[model.courses.find((c)=>c.sigla===activity)?.area].filter(Boolean);
  }
  item.tutor=current.mode==='staffed'?$('edit-tutor').value||null:null;
  return item;
}
function refreshEditTutors() {
  if (current.mode!=='staffed') return;
  const selected=$('edit-tutor').value;
  const eligible=detailTutorOptions(editedItem());
  $('edit-tutor').innerHTML=options([['','Selecciona tutor'],...eligible],selected);
}
function openEvent(key) {
  const plan=activePlan();
  const item=plan?.items.find((x)=>itemKey(x)===key);
  if (!item) return;
  const explanation=explain(model,current.config,plan.items,item,team(),
    current.mode,plan.criterion,excluded());
  const rows=explanation.rows;
  const successful=rows.filter((r)=>r.access>1e-8);
  const direct=rows.filter((r)=>r.status==='conflict').length;
  const uncertain=rows.filter((r)=>r.status==='uncertain').length;
  const contributions=rows.filter((r)=>r.access>0);
  const slotChoices=allowedSlots(current.config,item.type);
  if (!slotChoices.includes(item.slot))slotChoices.unshift(item.slot);
  const choices=item.type==='consult'?
    (item.profile?consultProfiles(model).filter(a=>pairKey(a)===pairKey(current.config.profiles.find(p=>p.id===item.profile)?.areas)):consultProfiles(model)).map(a=>[pairKey(a),areaLabel(a)]):
    (item.profile?activeCourses(model).filter((c)=>c.sigla===item.subject):
      activeCourses(model).filter((c)=>!current.config.subjects.length||
        current.config.subjects.includes(c.sigla))).map(c=>[c.sigla,c.sigla+' · '+c.name]);
  const chosen=item.type==='consult'?pairKey(item.areas):item.subject;
  if(item.type!=='consult'&&!choices.some(([k])=>k===chosen)) choices.unshift([chosen,itemsTitle(item)]);
  editContext={key,item:clone(item),alternatives:explanation.alternatives};
  const detail=$('drawer');
  const number=(v)=>Number(v).toLocaleString('es-CL',{maximumFractionDigits:2});
  const signed=v=>(v>0?'+':'')+number(v);
  detail.innerHTML=`<form id="edit-form">
    <div class="dialog-head"><div><small>${TYPE_LABEL[item.type]}</small><h2>${esc(itemsTitle(item))}</h2></div>
    <button type="button" class="close" data-action="close-drawer" aria-label="Cerrar">×</button></div>
    <div class="dialog-body">
    <div class="detail-summary"><strong>${esc(slotLabel(item.slot))}</strong>
    <span>${successful.length} de ${rows.length} paralelos con aporte estructural</span>
    <span class="caption">${direct} choques directos · ${uncertain} con cobertura condicionada a información parcial.</span>
    <span class="caption">Aporte marginal al retirar el bloque: semanal ${number(explanation.contribution.weekly)} · diario ${number(explanation.contribution.daily)} unidades ponderadas por cupo. No representa personas.</span>
    ${item.areas.length===2?`<span class="caption">Recurso compartido: factor 1/√2 por disciplina.${current.mode==='academic'?' Aún no se valida un tutor.':''}</span>`:''}
    </div>
    ${current.dirty?'<p class="caption warning">Este horario quedó desactualizado; puedes quitar una fijación y volver a calcular.</p>':''}
    <div class="fields-two"><label class="field">Horario<select id="edit-slot" data-change="edit-tutor-filter">${options(slotChoices.map(s=>[s,slotLabel(s)]),item.slot)}</select></label>
    <label class="field">${item.type==='consult'?'Disciplina':'Asignatura'}<select id="edit-activity" data-change="edit-tutor-filter">${item.type==='consult'&&!choices.some(([k])=>k===chosen)?'<option value="" selected disabled>Perfil anterior: revisar o descartar</option>':''}${options(choices,chosen)}</select></label></div>
    ${current.mode==='staffed'?`<label class="field">Tutor<select id="edit-tutor">${options([['','Selecciona tutor'],...detailTutorOptions(item)],item.tutor)}</select></label>`:''}
    <label class="check"><input id="edit-pin" type="checkbox"${chk(item['pinned'])}>Fijar para los próximos cálculos</label>
    <div><h3>Mejores alternativas factibles</h3><div class="detail-list">
    ${explanation.alternatives.length?explanation.alternatives.map((a,i)=>
      `<div class="alternative"><div><strong>${esc(slotLabel(a.item.slot))} · ${esc(itemsTitle(a.item))}</strong><p>Variación semanal ${signed(a.delta.weekly)} · diaria ${signed(a.delta.daily)}</p></div>
      <button type="button" class="small" data-action="use-alternative" data-index="${i}">Mover</button></div>`).join(''):
      '<p class="empty-inline" style="padding:10px">No hay alternativas habilitadas para este bloque.</p>'}</div></div>
    <details><summary>Ver respaldo por paralelo (${rows.length})</summary>
    <div class="table-scroll"><table class="evidence-table"><thead><tr><th>Asignatura</th><th>Paralelo</th><th>Cupos</th><th>Situación</th></tr></thead><tbody>
    ${rows.map(r=>`<tr><td>${esc(r.sigla)}</td><td>${esc(r.parallel)}</td><td>${r.cupo}</td><td>${statusLabel(r)}</td></tr>`).join('')||'<tr><td colspan="4">Sin datos.</td></tr>'}</tbody></table></div></details>
    <p class="caption">Los cupos corresponden a paralelos, pueden coincidir entre asignaturas. No hay datos personales de matrícula ni horario individual completo.</p>
    <p id="edit-error" class="warning" role="alert"></p></div>
    <div class="dialog-foot"><button type="button" class="danger" data-action="discard">Descartar</button>
    <button type="button" data-action="close-drawer">Cancelar</button><button type="submit" class="primary">Guardar cambio</button></div></form>`;
  detail.showModal();
}
function saveItem(item) {
  const plan=activePlan();
  if (!editContext||!plan) return;
  const old=editContext.item;
  const next=plan.items.map((x)=>itemKey(x)===editContext.key?item:x);
  const errors=validatePlan(model,current.config,next,team(),current.mode,excluded());
  const unpinOnly=current.dirty&&old['pinned']&&!item['pinned']&&
    itemKey(old)===itemKey(item)&&old.tutor===item.tutor;
  if (errors.length&&!unpinOnly) {
    $('edit-error').textContent=errors.join(' ');
    return;
  }
  remember();
  plan.items=next;
  if(old['pinned']||item['pinned']){
    current.pins[current.mode]=(current.pins[current.mode]||[])
      .filter(x=>itemKey(x)!==editContext.key);
    if(item['pinned'])current.pins[current.mode].push({...item});
    // The other alternatives must be regenerated with the new fixed set.
    current.proposals[current.mode]={[current.criterion]:plan};
  }
  recomputeMetrics(plan);
  current.criterion='manual';plan.criterion='manual';
  current.proposals[current.mode]={manual:plan};
  persist();
  $('drawer').close();
  render();
}
async function discardItem() {
  if (!editContext||!activePlan()) return;
  const plan=activePlan();
  remember();
  current.excluded[current.mode]=[...new Set([...excluded(),editContext.key])];
  current.pins[current.mode]=(current.pins[current.mode]||[]).filter(x=>itemKey(x)!==editContext.key);
  plan.items=plan.items.filter((x)=>itemKey(x)!==editContext.key);
  recomputeMetrics(plan);
  // Discard applies to all variants in this mode; recomputation replaces them.
  $('drawer').close();
  persist();
  await generate({keepUndo:false});
}
document.addEventListener('click',(event)=>{
  const target=event.target.closest('[data-action],[data-view]');
  if (!target) return;
  if (target.dataset.view) {
    event.preventDefault();
    if (!ui.generating) navigate(target.dataset.view);
    return;
  }
  if (!current || ui.generating) return;
  const {action,value,type,index,id,key,slot}=target.dataset;
  const i=Number(index);
  const config=current.config;
  switch(action){
    case 'generate': generate(); break;
    case 'import': $('academic-file').click(); break;
    case 'mode': changeMode(value); break;
    case 'criterion': setCriterion(value); break;
    case 'filter': ui.filter=value;render();break;
    case 'compare': 
      ui.compare=!ui.compare;render();
      if(ui.compare&&Object.keys(current.proposals[current.mode]||{}).length<3) {
        generate({preserveExisting:true});
      }
      break;
    case 'confirm': confirmPlan();break;
    case 'restore-confirmed': restoreConfirmed();break;
    case 'export': downloadPlan();break;
    case 'print': window.print();break;
    case 'undo': {
      const previous=history().pop();
      if(previous){Object.assign(current,previous);persist();render();notify('Cambio deshecho.');}
      break;
    }
    case 'add-reserve': {
      if (!config.counts[type]) return notify('Indica primero la cantidad de bloques disponibles.',true);
      const remaining=config.counts[type]-profiles(type).reduce((n,p)=>n+p.qty,0);
      if(remaining<1)return notify('Todos los bloques de este recurso ya están reservados.',true);
      if(type==='consult'){
        const first=consultProfiles(model)[0];
        if(!first)return notify('No hay perfiles con datos académicos en este campus.',true);
        profiles(type).push({id:newId(),areas:[...first],qty:1});
      }
      else {
        const subject=activeCourses(model).find(c=>!config.subjects.length||config.subjects.includes(c.sigla));
        if(!subject)return notify('No hay asignaturas habilitadas.',true);
        profiles(type).push({id:newId(),subject:subject.sigla,qty:1});
      }
      changedConfig();break;
    }
    case 'remove-reserve': profiles(type).splice(i,1);changedConfig();break;
    case 'remove-blocker': config.blockers.splice(i,1);changedConfig();break;
    case 'clear-subjects': config.subjects=[];changedConfig();break;
    case 'event': openEvent(key);break;
    case 'close-drawer': $('drawer').close();break;
    case 'use-alternative': {
      const alt=editContext.alternatives[i];
      if(alt)saveItem({...alt.item,pinned:$('edit-pin').checked});
      break;
    }
    case 'discard': discardItem();break;
    case 'analysis-slot': ui.analysisSlot=slot;updateAnalysis();break;
    case 'add-tutor': openTutor();break;
    case 'edit-tutor': openTutor(id);break;
    case 'close-tutor': $('tutor-dialog').close();break;
    case 'delete-tutor': {
      if(!window.confirm('¿Eliminar este tutor del campus y período?'))break;
      state.tutors=state.tutors.filter((t)=>t.id!==id);
      changedConfig();break;
    }
    case 'availability': {
      if(!tutorDraft)break;
      tutorDraft.slots=tutorDraft.slots.includes(slot)?
        tutorDraft.slots.filter((s)=>s!==slot):[...tutorDraft.slots,slot];
      refreshAvailability();break;
    }
  }
});
document.addEventListener('change',(event)=>{
  if(!current||ui.generating)return;
  const el=event.target;
  const change=el.dataset['change'];
  const {type,index,day}=el.dataset;
  const d=Number(day),i=Number(index),config=current.config;
  const selected=()=>[...el.selectedOptions].map(o=>o.value);
  switch(change){
    case 'open-start': {
      if(el.value==='')delete config.opening[d];
      else {
        const start=Number(el.value),old=config.opening[d]?.end;
        config.opening[d]={start,end:BLOCKS.indexOf(old)>=BLOCKS.indexOf(start)?old:start};
      }
      changedConfig();break;
    }
    case 'open-end': config.opening[d].end=Number(el.value);changedConfig();break;
    case 'distribution-mode':config.distribution.mode=el.value;changedConfig();break;
    case 'distribution-scope':config.distribution.scope=el.value;changedConfig();break;
    case 'distribution-reference':config.distribution.reference=el.value;changedConfig();break;
    case 'distribution-loss':config.distribution.maxLoss=el.value===''?0:Number(el.value);changedConfig();break;
    case 'count': config.counts[type]=el.value===''?0:Number(el.value);changedConfig();break;
    case 'blocker-day': {
      const day=Number(el.value);
      $('blocker-block').innerHTML=options([['*','Día completo'],...openSlots(config)
        .filter(s=>slotParts(s)[0]===day).map(s=>blockOption(slotParts(s)[1]))],'*');break;
    }
    case 'reserve-activity':
      if(type==='consult')profiles(type)[i].areas=canonicalAreas(el.value.split('|'));
      else profiles(type)[i].subject=el.value;
      changedConfig();break;
    case 'reserve-count': profiles(type)[i].qty=Number(el.value);changedConfig();break;
    case 'subjects': config.subjects=selected();changedConfig();break;
    case 'criterion':setCriterion(el.value);break;
    case 'analysis-area':
      ui.analysisArea=el.value;ui.analysisSubject='all';updateAnalysis();break;
    case 'analysis-subject':ui.analysisSubject=el.value;updateAnalysis();break;
    case 'tutor-classes':tutorDraft.classes=selected();refreshAvailability();break;
    case 'edit-tutor-filter':refreshEditTutors();break;
  }
});
document.addEventListener('submit',(event)=>{
  const form=event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  if(form.id==='blocker-form'){
    const fd=new FormData(form);
    const blocker={type:fd.get('type'),day:Number(fd.get('day')),block:fd.get('block')};
    if(!current.config.blockers.some(b=>b.type===blocker.type&&
      b.day===blocker.day&&String(b.block)===blocker.block)){
      current.config.blockers.push(blocker);changedConfig();
    }
  }else if(form.id==='tutor-form'){
    const tutor=readTutor(form);
    const errors=tutorErrors(tutor);
    if(errors.length){$('tutor-error').textContent=errors.join(' ');return;}
    state.tutors=state.tutors.filter(t=>t.id!==tutor.id);
    state.tutors.push(tutor);
    $('tutor-dialog').close();changedConfig();
  }else if(form.id==='edit-form'){
    saveItem(editedItem());
  }
});
$('campus').addEventListener('change',()=>switchContext($('campus').value,state.period));
$('period').addEventListener('change',()=>switchContext(state.campus,$('period').value));
$('academic-file').addEventListener('change',async(event)=>{
  const file=event.target.files[0];
  if(!file)return;
  manualLoad=true;
  try{
    loadAcademic(JSON.parse(await file.text()),file.name);
    invalidateWorkspace(current);persist();render();
    notify('Archivo cargado en este navegador.');
  }catch(error){manualLoad=false;notify('No se pudo leer el archivo: '+error.message,true);}
  finally{event.target.value='';}
});
window.addEventListener('hashchange',()=>{
  if(model&&!ui.generating)navigate(window.location.hash.slice(1)||'plan');
});
async function init(){
  try{
    const response=await fetch('data/horarios-2027-1.json');
    if(!response.ok)throw new Error('No se pudo cargar el JSON incluido.');
    const data=await response.json();
    if(manualLoad)return;
    loadAcademic(data,'Horarios académicos');
    const requested=window.location.hash.slice(1);
    navigate(['plan','schedule','tutors'].includes(requested)?requested:
      activePlan()?'schedule':'plan');
  }catch(error){
    if(manualLoad)return;
    $('content').innerHTML='<div class="panel empty"><p>No se pudo cargar la base académica.</p><button id="retry-import">Seleccionar JSON</button></div>';
    $('retry-import').onclick=()=>$('academic-file').click();
    notify(error.message,true);
  }
}
init();

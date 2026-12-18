'use strict';
const engine = window.CIAC;
const byId = (id) => document.getElementById(id);
const queryAll = (s, p = document) => [...p.querySelectorAll(s)];
const TYPES = ['opening', 'consult', 'reinforce'];
const RESOURCE_NAMES = {
  opening: 'Funcionamiento CIAC',
  consult: 'Consultoría',
  reinforce: 'Reforzamiento',
};
const AREA_ABBREVIATIONS = ['MAT', 'FIS', 'QUI', 'PROG'];
const AREA_CLASSES = ['mat', 'fis', 'qui', 'prog'];
const escapeHtml = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]
  );
const options = (items, selected = []) =>
  items
    .map(
      ([v, t]) =>
        '<option value="' +
        escapeHtml(v) +
        '" ' +
        (selected.includes(String(v)) ? 'selected' : '') +
        '>' +
        escapeHtml(t) +
        '</option>'
    )
    .join('');
const selected = (id) => [...byId(id).selectedOptions].map((o) => o.value);
const readNumber = (id) =>
  byId(id).value === '' ? null : Number(byId(id).value);
const createId = () =>
  crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());
let raw = null;
let model = null;
let tutors = [];
let profiles = [];
let blockersByCampus = {};
let legacyBlockers = [];
let openingHours = {};
const DEFAULT_WEIGHTS = [10, 20, 70];
let weights = DEFAULT_WEIGHTS.slice();
let subjectChoices = {};
let excluded = [];
let undoStack = [];
let plans = {};
let solution = null;
let locked = [];
let editing = null;
let draftSlots = [];
let loadedName = '';
let savedFields = {};
try {
  const saved = JSON.parse(
    window.localStorage.getItem('ciac-settings-v1') || '{}'
  );
  tutors = Array.isArray(saved.tutors) ? saved.tutors : [];
  profiles = Array.isArray(saved.profiles) ? saved.profiles : [];
  blockersByCampus = saved.blockersByCampus || {};
  legacyBlockers = Array.isArray(saved.legacyBlockers)
    ? saved.legacyBlockers
    : migrateBlockers(saved);
  openingHours = saved.openingHours || {};
  // Old presets have different meanings; keep only new method presets.
  if (saved.methodVersion === 2 && Array.isArray(saved.weights))
    weights = saved.weights;
  subjectChoices = saved.subjectChoices || {};
  savedFields = saved.fields || {};
  for (const [id, v] of Object.entries(savedFields)) {
    if (byId(id)) {
      byId(id).type === 'checkbox'
        ? (byId(id).checked = v)
        : (byId(id).value = v);
    }
  }
} catch (e) {}
function persist() {
  try {
    window.localStorage.setItem(
      'ciac-settings-v1',
      JSON.stringify({
        tutors,
        profiles,
        blockersByCampus,
        legacyBlockers,
        openingHours,
        weights,
        methodVersion: 2,
        subjectChoices,
        fields: Object.fromEntries(
          ['campus', 'consult', 'reinforce'].map((id) => [
            id,
            byId(id).type === 'checkbox' ? byId(id).checked : byId(id).value,
          ])
        ),
      })
    );
  } catch (e) {
    notify('No se pudo guardar la configuración local.', true);
  }
}
function notify(s, warning = false) {
  byId('alerts').innerHTML = s
    ? '<div class="' +
      (warning ? 'warn' : 'info') +
      '">' +
      escapeHtml(s) +
      '</div>'
    : '';
}
function invalidate() {
  solution = null;
  plans = {};
  locked = [];
  excluded = [];
  undoStack = [];
  renderProfilesSummary();
  renderResult();
  persist();
}
function tableGrid(content, asTutor = false) {
  return (
    '<div class="timetable ' +
    (asTutor ? 'tutor-grid' : '') +
    '"><div class="cell weekday">Bloque</div>' +
    engine.DAYS.map((d) => '<div class="cell weekday">' + d + '</div>').join(
      ''
    ) +
    engine.BLOCKS.map(
      (b) =>
        '<div class="cell time-cell">' +
        engine.blockLabel(b) +
        '</div>' +
        engine.DAYS.map((_, d) => content(d + ':' + b)).join('')
    ).join('') +
    '</div>'
  );
}
function migrateBlockers(saved) {
  const days = Array.isArray(saved.days) ? saved.days : [0, 1, 2, 3, 4];
  const limits = saved.limits || {};
  const fields = saved.fields || {};
  const result = [];
  for (let day = 0; day < engine.DAYS.length; day++) {
    const blocked = { consult: [], reinforce: [] };
    for (const type of ['consult', 'reinforce']) {
      const start =
        limits[type + ':' + day + ':start'] || fields['start-block'] || '1';
      const end =
        limits[type + ':' + day + ':end'] || fields['end-block'] || '15';
      const a = engine.BLOCKS.indexOf(+start),
        b = engine.BLOCKS.indexOf(+end);
      blocked[type] =
        days.includes(day) && a >= 0 && b >= a
          ? engine.BLOCKS.filter((_, i) => i < a || i > b)
          : engine.BLOCKS.slice();
    }
    if (
      blocked.consult.length === engine.BLOCKS.length &&
      blocked.reinforce.length === engine.BLOCKS.length
    ) {
      result.push({ type: 'both', day, block: '*' });
      continue;
    }
    for (const type of ['consult', 'reinforce']) {
      if (blocked[type].length === engine.BLOCKS.length) {
        result.push({ type, day, block: '*' });
        blocked[type] = [];
      }
    }
    for (const block of engine.BLOCKS) {
      const c = blocked.consult.includes(block),
        r = blocked.reinforce.includes(block);
      if (c || r)
        result.push({
          type: c && r ? 'both' : c ? 'consult' : 'reinforce',
          day,
          block: String(block),
        });
    }
  }
  return result;
}
function campusBlockers() {
  const campus = byId('campus').value;
  return Object.hasOwn(blockersByCampus, campus)
    ? blockersByCampus[campus]
    : legacyBlockers;
}
function setCampusBlockers(items) {
  blockersByCampus[byId('campus').value] = items;
}
function blockedActivity(type, slot) {
  const [day, block] = slot.split(':');
  return campusBlockers().some(
    (r) =>
      (r.type === 'both' || r.type === type) &&
      r.day === +day &&
      (r.block === '*' || r.block === block)
  );
}
function renderBlockerSlots() {
  const day = byId('blocker-day').value;
  byId('blocker-slot').innerHTML = options([
    ['*', 'Todo el día'],
    ...fixedOpeningSlots()
      .filter((s) => s.split(':')[0] === day)
      .map((s) => {
        const b = Number(s.split(':')[1]);
        return [b, engine.blockLabel(b)];
      }),
  ]);
}
function renderBlockers() {
  const entries = campusBlockers();
  byId('blocker-empty').hidden = entries.length > 0;
  byId('add-blocker').disabled = !fixedOpeningSlots().length;
  byId('blocker-form').hidden = true;
  byId('blocker-list').innerHTML = entries
    .map((r, i) => {
      const type =
        r.type === 'both' ? 'Ambas actividades' : RESOURCE_NAMES[r.type];
      const when =
        engine.DAYS[r.day] +
        ' · ' +
        (r.block === '*' ? 'Todo el día' : engine.blockLabel(+r.block));
      return (
        '<div class="blocker-row"><div><strong>' +
        escapeHtml(when) +
        '</strong><span>' +
        escapeHtml(type) +
        '</span></div><button type="button" class="link-button" data-remove-blocker="' +
        i +
        '" aria-label="Quitar bloqueo de ' +
        escapeHtml(when) +
        '">Quitar</button></div>'
      );
    })
    .join('');
  queryAll('[data-remove-blocker]').forEach(
    (b) =>
      (b.onclick = () => {
        setCampusBlockers(
          campusBlockers().filter((_, i) => i !== +b.dataset['removeBlocker'])
        );
        renderBlockers();
        invalidate();
      })
  );
}
byId('add-blocker').onclick = () => {
  const openDays = engine.DAYS.map((day, i) => [i, day]).filter(([i]) =>
    fixedOpeningSlots().some((s) => s.startsWith(i + ':'))
  );
  if (!openDays.length) return;
  byId('blocker-day').innerHTML = options(openDays);
  byId('blocker-type').value = 'both';
  renderBlockerSlots();
  byId('blocker-form').hidden = false;
  byId('blocker-type').focus();
};
byId('blocker-day').onchange = renderBlockerSlots;
byId('cancel-blocker').onclick = () => {
  byId('blocker-form').hidden = true;
};
byId('blocker-form').onsubmit = (e) => {
  e.preventDefault();
  const rule = {
    type: byId('blocker-type').value,
    day: +byId('blocker-day').value,
    block: byId('blocker-slot').value,
  };
  const entries = campusBlockers();
  const covers = (a, b) =>
    a.day === b.day &&
    (a.type === 'both' || a.type === b.type) &&
    (a.block === '*' || a.block === b.block);
  if (!entries.some((r) => covers(r, rule))) {
    setCampusBlockers([...entries.filter((r) => !covers(rule, r)), rule]);
  }
  renderBlockers();
  invalidate();
};
function openingSchedule() {
  return openingHours[byId('campus').value] || {};
}
function fixedOpeningSlots() {
  const schedule = openingSchedule();
  return engine.DAYS.flatMap((_, d) => {
    const hours = schedule[d];
    if (!hours) return [];
    const start = engine.BLOCKS.indexOf(hours.start);
    const end = engine.BLOCKS.indexOf(hours.end);
    return start >= 0 && end >= start
      ? engine.BLOCKS.slice(start, end + 1).map((b) => d + ':' + b)
      : [];
  });
}
function renderOpeningHours() {
  const schedule = openingSchedule();
  const startTimes = {
    3: '09:40',
    5: '11:05',
    7: '12:30',
    0: '13:40',
    9: '14:40',
    11: '16:05',
  };
  const endTimes = {
    3: '10:50',
    5: '12:15',
    7: '13:40',
    0: '14:40',
    9: '15:50',
    11: '17:15',
  };
  const label = (block, times) =>
    engine.blockLabel(block) + (times[block] ? ' · ' + times[block] : '');
  byId('opening-hours').innerHTML =
    '<div class="opening-row opening-header"><span>Día</span><span>Apertura</span><span>Cierre</span></div>' +
    engine.DAYS.map((day, d) => {
      const hours = schedule[d];
      const ends = hours
        ? engine.BLOCKS.slice(engine.BLOCKS.indexOf(hours.start))
        : [];
      return (
        '<div class="opening-row"><span>' +
        day.slice(0, 3) +
        '</span><select data-open-day="' +
        d +
        '" aria-label="Apertura ' +
        day +
        '">' +
        options(
          [
            ['', 'Cerrado'],
            ...engine.BLOCKS.map((b) => [b, label(b, startTimes)]),
          ],
          [String(hours?.start ?? '')]
        ) +
        '</select><select data-close-day="' +
        d +
        '" aria-label="Cierre ' +
        day +
        '"' +
        (hours ? '' : ' disabled') +
        '>' +
        (hours
          ? options(
              ends.map((b) => [b, label(b, endTimes)]),
              [String(hours.end)]
            )
          : '<option>—</option>') +
        '</select></div>'
      );
    }).join('');
  queryAll('[data-open-day]').forEach((el) => {
    el.onchange = () => {
      const d = +el.dataset['openDay'];
      const current = { ...openingSchedule() };
      if (el.value === '') {
        delete current[d];
      } else {
        const start = +el.value;
        const oldEnd = current[d]?.end;
        current[d] = {
          start,
          end:
            engine.BLOCKS.indexOf(oldEnd) >= engine.BLOCKS.indexOf(start)
              ? oldEnd
              : start,
        };
      }
      openingHours[byId('campus').value] = current;
      renderOpeningHours();
      renderBlockers();
      invalidate();
    };
  });
  queryAll('[data-close-day]').forEach((el) => {
    el.onchange = () => {
      openingSchedule()[+el.dataset['closeDay']].end = +el.value;
      renderBlockers();
      invalidate();
    };
  });
}
function areaChoices() {
  const active = model
    ? engine.AREAS.filter((a) => model.groups.some((g) => g.area === a))
    : engine.AREAS;
  return active.flatMap((a, i) => [
    [a],
    ...active.slice(i + 1).map((b) => [a, b]),
  ]);
}
function renderProfilesSummary() {
  const count = readNumber('consult') || 0;
  const reserved = profiles.reduce((n, p) => n + (Number(p.qty) || 0), 0);
  byId('profile-summary').textContent =
    reserved > count
      ? 'Las reservas superan los bloques disponibles.'
      : reserved
        ? reserved + ' reservados · ' + (count - reserved) + ' automáticos'
        : 'Distribución automática de todos los bloques.';
}
function renderProfiles() {
  const choices = areaChoices().map((a) => [a.join('|'), a.join(' / ')]);
  byId('profiles').innerHTML = profiles
    .map((p, i) => {
      const value = p.areas.join('|');
      const valid = choices.some((c) => c[0] === value);
      return (
        '<div class="profile"><div class="profile-head">Reserva de disciplina<button type="button" data-remove-profile="' +
        i +
        '" aria-label="Eliminar reserva">×</button></div>' +
        '<label>Disciplina o combinación</label><select data-profile-choice="' +
        i +
        '">' +
        options(
          [
            ['', 'Seleccionar'],
            ...choices,
            ...(!valid && value
              ? [[value, p.areas.join(' / ') + ' (no disponible)']]
              : []),
          ],
          [value]
        ) +
        '</select>' +
        '<label>Bloques reservados</label><input type="number" min="1" max="45" data-profile-qty="' +
        i +
        '" value="' +
        escapeHtml(p.qty) +
        '" aria-label="Bloques reservados"></div>'
      );
    })
    .join('');
  queryAll('[data-remove-profile]').forEach(
    (b) =>
      (b.onclick = () => {
        profiles.splice(+b.dataset['removeProfile'], 1);
        renderProfiles();
        invalidate();
      })
  );
  queryAll('[data-profile-choice]').forEach(
    (el) =>
      (el.onchange = () => {
        profiles[+el.dataset['profileChoice']].areas = el.value
          ? el.value.split('|')
          : [];
        invalidate();
      })
  );
  queryAll('[data-profile-qty]').forEach(
    (el) =>
      (el.onchange = () => {
        profiles[+el.dataset['profileQty']].qty = +el.value;
        invalidate();
      })
  );
  byId('clear-profiles').disabled = !profiles.length;
  renderProfilesSummary();
}
function subjectKey() {
  return model ? model.campus + '|' + model.period : '';
}
function chosenSubjects() {
  return (subjectChoices[subjectKey()] || []).filter((sig) =>
    model?.courses.some((c) => c.sig === sig)
  );
}
function renderSubjects() {
  if (!model) return;
  const chosen = chosenSubjects();
  byId('subject-summary').textContent = chosen.length
    ? chosen.length + ' asignaturas seleccionadas. Solo se recomendarán estas.'
    : 'Automático: todas las asignaturas disponibles.';
  byId('clear-subjects').disabled = !chosen.length;
  byId('reinforce-subjects').innerHTML = model.courses
    .map(
      (c) =>
        '<label class="subject-option"><input type="checkbox" data-subject="' +
        escapeHtml(c.sig) +
        '" ' +
        (chosen.includes(c.sig) ? 'checked' : '') +
        '><span><strong>' +
        escapeHtml(c.sig) +
        '</strong> ' +
        escapeHtml(c.name) +
        '</span></label>'
    )
    .join('');
  queryAll('[data-subject]').forEach(
    (el) =>
      (el.onchange = () => {
        subjectChoices[subjectKey()] = queryAll('[data-subject]')
          .filter((x) => x.checked)
          .map((x) => x.dataset['subject']);
        renderSubjects();
        invalidate();
      })
  );
}
function rememberPlan() {
  if (!solution) return;
  undoStack.push(
    JSON.parse(
      JSON.stringify({
        solution,
        plans,
        locked,
        excluded,
        weights,
        scenario: solution.ideal ? 'ideal' : 'factible',
      })
    )
  );
}
function undoPlan() {
  const previous = undoStack.pop();
  if (!previous) return;
  ({ solution, plans, locked, excluded, weights } = previous);
  byId('scenario').value = previous.scenario;
  renderResult();
  persist();
  notify('');
}
function getConfig() {
  const openingSlots = fixedOpeningSlots();
  const counts = {
    opening: openingSlots.length,
    consult: readNumber('consult') ?? 0,
    reinforce: readNumber('reinforce') ?? 0,
  };
  if (
    Object.values(counts).some((x) => !Number.isInteger(x) || x < 0 || x > 45)
  ) {
    throw Error('Ingresa cantidades enteras entre 0 y 45.');
  }
  if (!openingSlots.length) {
    throw Error('Define primero el horario de apertura y cierre del CIAC.');
  }
  if (!counts.consult && !counts.reinforce) {
    throw Error(
      'Indica cuántos bloques de consultoría o reforzamiento tienes.'
    );
  }
  const allowed = { opening: openingSlots };
  for (const type of ['consult', 'reinforce']) {
    allowed[type] = openingSlots.filter((slot) => !blockedActivity(type, slot));
  }
  if (
    counts.consult &&
    profiles.length &&
    (profiles.some(
      (p) =>
        !p.areas.length ||
        p.areas.length > 2 ||
        p.areas.some((a) => !model?.groups.some((g) => g.area === a)) ||
        !Number.isInteger(p.qty) ||
        p.qty < 1
    ) ||
      profiles.reduce((n, p) => n + p.qty, 0) > counts.consult)
  ) {
    throw Error(
      'Selecciona disciplinas disponibles en las reservas y no superes la cantidad de bloques de consultoría.'
    );
  }
  return {
    counts,
    allowed,
    inside: true,
    openingSlots,
    profiles: counts.consult ? profiles.map((p) => ({ ...p })) : [],
    subjects: chosenSubjects(),
    excluded: excluded.slice(),
    weights,
  };
}
function updateModel() {
  if (!raw) {
    return;
  }
  try {
    const campus = byId('campus').value;
    const periods = Object.keys(
      raw['horario_asignaturas']?.[campus]?.Diurna || {}
    );
    if (!periods.length) {
      throw Error('Sin períodos para ese campus.');
    }
    const old = byId('period').value;
    byId('period').innerHTML = options(
      periods.map((x) => [x, x]),
      [old]
    );
    model = engine.parse(raw, campus, byId('period').value);
    byId('data-status').textContent = loadedName + ' · ' + model.period;
    byId('data-status').classList.add('ready');
    renderSubjects();
    renderProfiles();
    byId('career-options').innerHTML = options(
      model.careers.map((c) => [c, c])
    );
    renderAnalysis();
    renderOpeningHours();
    renderBlockers();
    invalidate();
  } catch (e) {
    model = null;
    notify(e.message, true);
  }
}
function loadAcademicData(data, label) {
  if (
    !data.horario_asignaturas ||
    !Object.keys(data.horario_asignaturas).length
  ) {
    throw Error('El JSON no contiene horario_asignaturas.');
  }
  raw = data;
  loadedName = label;
  byId('campus').innerHTML = options(
    Object.keys(raw['horario_asignaturas']).map((campus) => [campus, campus]),
    [byId('campus').value]
  );
  updateModel();
}

async function loadDefaultData() {
  try {
    const response = await window.fetch('data/horarios-2027-1.json');
    if (!response.ok) {
      throw Error('No se pudo obtener el archivo académico.');
    }
    const data = await response.json();
    // No reemplazar una carga manual iniciada durante la descarga.
    if (!raw && !manualUploadStarted) {
      loadAcademicData(data, 'Horarios académicos');
    }
  } catch (error) {
    if (!raw && !manualUploadStarted) {
      notify(
        'No se pudieron cargar los horarios incluidos. Puedes cargar el JSON manualmente.',
        true
      );
    }
  }
}

let manualUploadStarted = false;
byId('json-file').onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) {
    return;
  }
  manualUploadStarted = true;
  try {
    const data = JSON.parse(await file.text());
    loadAcademicData(data, file.name);
    if (model) {
      notify(
        'Archivo cargado: ' +
          model.courses.length +
          ' asignaturas del foco CIAC. Los datos se procesan en este navegador.'
      );
    }
  } catch (error) {
    notify('No se pudo leer el archivo: ' + error.message, true);
  } finally {
    event.target.value = '';
  }
};
byId('import-data').onclick = () => byId('json-file').click();
byId('campus').onchange = updateModel;
byId('period').onchange = updateModel;
function renderAnalysis() {
  if (!model) {
    return;
  }
  const rows = engine.AREAS.map((a) => {
    const cs = model.courses.filter((c) => c.area === a);
    const gs = model.groups.filter((g) => g.area === a);
    return { a, cs, gs, seats: gs.reduce((n, g) => n + g.cupo, 0) };
  });
  byId('analysis-body').className = '';
  byId('analysis-body').innerHTML =
    '<div class="analysis-grid">' +
    rows
      .map(
        (r) =>
          '<div class="discipline-card"><span>' +
          escapeHtml(r.a) +
          '</span><strong>' +
          r.gs.length +
          '</strong><span>paralelos base con horario · ' +
          r.seats +
          ' cupos</span></div>'
      )
      .join('') +
    '</div><div class="table-wrap"><table class="analysis-table"><thead><tr><th>Disciplina</th>' +
    engine.DAYS.map((d) => '<th>' + d + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows
      .map(
        (r) =>
          '<tr><td>' +
          r.a +
          '</td>' +
          engine.DAYS.map((_, d) => {
            const n = r.gs.filter((g) => g.days.has(d)).length;
            return (
              '<td style="background:rgba(96,91,196,' +
              (r.gs.length ? (0.22 * n) / r.gs.length : 0) +
              ')">' +
              n +
              '</td>'
            );
          }).join('') +
          '</tr>'
      )
      .join('') +
    '</tbody></table></div><p class="result-note">Paralelos base distintos por día. Un paralelo puede aparecer en varios días. Cupos no equivalen a personas.</p><div class="table-wrap"><table class="analysis-table"><thead><tr><th>Sigla</th><th>Asignatura</th><th>Disciplina</th><th>Paralelos</th><th>Cupos</th></tr></thead><tbody>' +
    model.courses
      .map(
        (c) =>
          '<tr><td>' +
          escapeHtml(c.sig) +
          '</td><td>' +
          escapeHtml(c.name) +
          '</td><td>' +
          escapeHtml(c.area) +
          '</td><td>' +
          c.parallels.length +
          '</td><td>' +
          c.parallels.reduce((n, p) => n + p.cupo, 0) +
          '</td></tr>'
      )
      .join('') +
    '</tbody></table></div>';
}
function compute() {
  if (!model) {
    notify('Carga el JSON académico primero.', true);
    return;
  }
  try {
    const cfg = getConfig();
    const team = tutors.filter(
      (t) => t.campus === model.campus && t.period === model.period
    );
    rememberPlan();
    plans = {
      ideal: engine.optimize(model, cfg, team, true),
      factible: engine.optimize(model, cfg, team, false),
    };
    if (locked.length) {
      const key = byId('scenario').value;
      plans[key] = engine.optimize(model, cfg, team, key === 'ideal', locked);
    }
    if (!team.length && !locked.length) {
      byId('scenario').value = 'ideal';
    } else if (!locked.length) {
      byId('scenario').value = 'factible';
    }
    solution = plans[byId('scenario').value];
    renderResult();
    notify('');
    return true;
  } catch (e) {
    notify(e.message, true);
    return false;
  }
}
byId('generate').onclick = compute;
queryAll('[data-generate]').forEach((b) => (b.onclick = compute));
byId('undo-plan').onclick = undoPlan;
queryAll('[data-undo]').forEach((b) => (b.onclick = undoPlan));
byId('scenario').onchange = () => {
  const key = byId('scenario').value;
  if (solution && (solution.ideal ? 'ideal' : 'factible') !== key) {
    rememberPlan();
    locked = [];
    if (!plans[key]) {
      try {
        const cfg = getConfig();
        const team = tutors.filter(
          (t) => t.campus === model.campus && t.period === model.period
        );
        plans[key] = engine.optimize(model, cfg, team, key === 'ideal');
      } catch (e) {
        notify(e.message, true);
        return;
      }
    }
    solution = plans[key];
  }
  renderResult();
};
queryAll('[data-scenario]').forEach(
  (el) =>
    (el.onchange = () => {
      byId('scenario').value = el.value;
      byId('scenario').onchange();
    })
);
function titleFor(x) {
  return x.type === 'opening'
    ? 'CIAC abierto'
    : x.type === 'consult'
      ? x.areas
          .map((a) => AREA_ABBREVIATIONS[engine.AREAS.indexOf(a)])
          .join(' / ')
      : x.subject;
}
function renderResult() {
  const openSlots = fixedOpeningSlots();
  byId('opening-preview').innerHTML = tableGrid(
    (s) =>
      '<div class="cell">' +
      (openSlots.includes(s)
        ? '<span class="block-chip chip-opening">CIAC abierto</span>'
        : '') +
      '</div>'
  );
  byId('undo-plan').disabled = !undoStack.length;
  queryAll('[data-scenario]').forEach(
    (el) => (el.value = byId('scenario').value)
  );
  queryAll('[data-undo]').forEach((b) => (b.disabled = !undoStack.length));
  const items =
    solution?.items ||
    openSlots.map((slot) => ({ type: 'opening', slot, areas: [] }));
  byId('metric-opening').textContent = String(openSlots.length);
  for (const t of ['consult', 'reinforce']) {
    byId('metric-' + t).textContent =
      items.filter((x) => x.type === t).length + ' / ' + (readNumber(t) || 0);
    byId('coverage-' + t).textContent =
      solution && readNumber(t)
        ? 'Oportunidades diarias estimadas: ' +
          engine.dailyCoverage(model, items, t, getConfig()).toFixed(1) +
          '%'
        : 'Bloques asignados / disponibles';
  }
  byId('metric-coverage').textContent = solution
    ? String(solution.missing.consult + solution.missing.reinforce)
    : '—';
  byId('schedule').innerHTML = tableGrid(
    (s) =>
      '<div class="cell" data-slot="' +
      s +
      '">' +
      items
        .map((x, i) =>
          x.slot === s && x.type === 'opening'
            ? '<span class="block-chip chip-opening">CIAC abierto</span>'
            : x.slot === s
              ? '<button class="block-chip chip-' +
                AREA_CLASSES[engine.AREAS.indexOf(x.areas[0])] +
                '" data-edit="' +
                i +
                '" title="Editar bloque">' +
                escapeHtml(titleFor(x)) +
                (x.type === 'reinforce' ? ' · Ref.' : '') +
                (x['tutor']
                  ? '<small>' +
                    escapeHtml(tutors.find((t) => t.id === x['tutor'])?.name) +
                    '</small>'
                  : '') +
                (locked.some((l) => l.type === x.type && l.slot === x.slot)
                  ? ' 🔒'
                  : '') +
                '</button>'
              : ''
        )
        .join('') +
      '</div>'
  );
  queryAll('[data-edit]').forEach(
    (b) => (b.onclick = () => editItem(+b.dataset['edit']))
  );
  byId('download-results').disabled = !solution;
  const criterion =
    weights[0] === 100
      ? 'Actividad académica'
      : weights[1] === 100
        ? 'Cupos libres'
        : weights[2] === 100
          ? 'Alcance adicional'
          : 'Alcance y disponibilidad';
  byId('calendar-caption').textContent = solution
    ? (solution.ideal ? 'Ideal · sin tutores' : 'Factible · con tutores') +
      ' · ' +
      criterion
    : 'Horario definido · sin recomendaciones';
  if (!solution) {
    for (const type of ['consult', 'reinforce']) {
      byId(type + '-output').className = 'empty-area';
      byId(type + '-output').textContent = 'Genera una recomendación.';
      byId(type + '-days').innerHTML = '';
    }
    byId('recommendations').className = 'empty-area';
    byId('recommendations').textContent = 'Aún no hay propuestas calculadas.';
    byId('result-note').textContent = model
      ? 'Define el horario del CIAC y los bloques disponibles para generar recomendaciones.'
      : 'Esperando los horarios académicos.';
    return;
  }
  const missing = Object.entries(solution.missing)
    .filter(([, n]) => n)
    .map(([t, n]) => RESOURCE_NAMES[t] + ': ' + n)
    .join(', ');
  byId('result-note').textContent =
    (missing
      ? 'Pendientes: ' + missing + '. '
      : 'Todos los bloques de atención asignados. ') +
    (solution.errors || []).join('; ') +
    ' Los porcentajes estiman el alcance académico, no la asistencia real.';
  byId('recommendations').className = '';
  const explanation = (type = null) => {
    const prior = [];
    const rows = items
      .map((x, i) => {
        if (x.type === 'opening') return null;
        const d = engine.assessment(model, x, prior);
        prior.push(x);
        return { x, i, d };
      })
      .filter((r) => r && (!type || r.x.type === type))
      .sort(
        (a, b) =>
          engine.slots.indexOf(a.x.slot) - engine.slots.indexOf(b.x.slot)
      );
    if (!rows.length)
      return '<div class="empty-area">No hay bloques asignados para esta actividad.</div>';
    return (
      '<div class="table-wrap"><table class="recommend-table"><thead><tr><th>Horario</th><th>Actividad</th><th>Tutor</th><th>Justificación</th><th></th></tr></thead><tbody>' +
      rows
        .map(
          ({ x, i, d }) =>
            '<tr><td>' +
            escapeHtml(engine.slotLabel(x.slot)) +
            '</td><td>' +
            escapeHtml(titleFor(x)) +
            (x.type === 'reinforce'
              ? '<small class="detail-line">' +
                escapeHtml(
                  model.courses.find((c) => c.sig === x.subject)?.name || ''
                ) +
                '</small>'
              : '') +
            '</td><td>' +
            escapeHtml(
              tutors.find((t) => t.id === x['tutor'])?.name || 'Sin asignar'
            ) +
            '</td><td><strong>' +
            Math.round(d.free) +
            ' cupos potencialmente libres</strong><small class="detail-line">' +
            d.parallels +
            ' paralelos · ' +
            d.seats +
            ' cupos asociados · ' +
            (d.availability * 100).toFixed(0) +
            '% disponibles.</small><small class="detail-line">' +
            (d['dailyGain'] > 0
              ? '+ ' +
                Math.round(d['dailyGain']) +
                ' oportunidades nuevas ese día.'
              : 'Repite alcance estimado de ese día; puede ofrecer otra franja.') +
            '</small></td><td><button class="button outline small" data-edit="' +
            i +
            '">Editar</button></td></tr>'
        )
        .join('') +
      '</tbody></table></div><p class="result-note">Cupos de paralelos, no personas inscritas. Los aportes se calculan según el orden de asignación y los horarios del JSON; no garantizan asistencia.</p>'
    );
  };
  const cfg = getConfig();
  for (const type of ['consult', 'reinforce']) {
    const output = byId(type + '-output');
    output.className = '';
    const assigned = items.filter((x) => x.type === type);
    const distribution = new Map();
    for (const x of assigned) {
      const label = titleFor(x);
      distribution.set(label, (distribution.get(label) || 0) + 1);
    }
    const shares = assigned.length
      ? '<div class="allocation-summary">' +
        [...distribution]
          .sort((a, b) => b[1] - a[1])
          .map(
            ([label, count]) =>
              '<span><strong>' +
              escapeHtml(label) +
              '</strong> ' +
              count +
              ' bloque' +
              (count === 1 ? '' : 's') +
              ' · ' +
              ((100 * count) / assigned.length).toFixed(0) +
              '%</span>'
          )
          .join('') +
        '</div>'
      : '';
    output.innerHTML =
      '<div class="activity-summary"><strong>' +
      assigned.length +
      ' / ' +
      cfg.counts[type] +
      ' bloques asignados</strong><span>' +
      (cfg.counts[type]
        ? engine.dailyCoverage(model, items, type, cfg).toFixed(1) +
          '% de oportunidades diarias estimadas del foco habilitado.'
        : 'Sin bloques solicitados.') +
      '</span><span>' +
      (solution.ideal
        ? 'Propuesta académica sin tutores'
        : 'Propuesta con disponibilidad de tutores') +
      '</span></div>' +
      shares +
      explanation(type);
    const selectedItems = items.filter((x) => x.type === type);
    const candidates = engine.candidatesFor(model, cfg, type);
    const team = tutors.filter(
      (t) => t.campus === model.campus && t.period === model.period
    );
    const openings = items.filter((x) => x.type === 'opening');
    const dailyRows = engine.DAYS.map((day, i) => {
      const placed = selectedItems.filter(
        (x) => Number(x.slot.split(':')[0]) === i
      );
      const dayCandidates = candidates.filter(
        (c) =>
          Number(c.slot.split(':')[0]) === i &&
          !cfg.excluded.includes(engine.candidateKey(c))
      );
      let best = 0;
      // Test each alternative on its own: current weekly loads can still prevent it.
      for (const c of dayCandidates) {
        const d = engine.detail(model, c);
        if (d.free <= best) continue;
        const eligible = solution.ideal ? [null] : team;
        if (
          eligible.some(
            (t) =>
              !engine.validate(
                model,
                cfg,
                [...openings, { ...c, tutor: t?.id || null }],
                team,
                solution.ideal
              ).length
          )
        )
          best = d.free;
      }
      const relevant = engine
        .relevantGroups(model, cfg, type)
        .filter((g) => g.days.has(i));
      const seats = relevant.reduce((n, g) => n + g.cupo, 0);
      let reason = placed.length
        ? 'Seleccionado según alcance y disponibilidad.'
        : !readNumber(type)
          ? 'No solicitaste bloques.'
          : !cfg.allowed[type].some((s) => Number(s.split(':')[0]) === i)
            ? 'Cerrado o fuera de restricciones.'
            : !best
              ? 'Sin oportunidad individual factible según restricciones.'
              : solution['missing'][type]
                ? 'Sin asignación; revisa reservas, topes o coincidencias de tutor.'
                : 'Sin asignación; otras alternativas fueron priorizadas con los bloques disponibles.';
      if (placed.length && !solution.ideal)
        reason = 'Asignado con tutor disponible.';
      return (
        '<tr><td>' +
        day +
        '</td><td>' +
        relevant.length +
        '</td><td>' +
        seats +
        '</td><td>' +
        Math.round(best) +
        '</td><td>' +
        placed.length +
        '</td><td>' +
        reason +
        '</td></tr>'
      );
    }).join('');
    byId(type + '-days').innerHTML =
      '<div class="panel-title">Por qué se asignó (o no) cada día</div><div class="table-wrap"><table class="recommend-table"><thead><tr><th>Día</th><th>Paralelos</th><th>Cupos</th><th>Mejor opción individual*</th><th>Bloques</th><th>Motivo</th></tr></thead><tbody>' +
      dailyRows +
      '</tbody></table></div><p class="result-note">* Cupos libres estimados de la mejor alternativa individual habilitada; no incluye los compromisos semanales ya asignados. No se exige un mínimo de atención por día.</p>';
  }
  byId('recommendations').innerHTML = explanation();
  queryAll('[data-edit]').forEach(
    (b) => (b.onclick = () => editItem(+b.dataset['edit']))
  );
}
function editItem(i) {
  const x = solution.items[i];
  const cfg = getConfig();
  const dialog = document.createElement('dialog');
  dialog.innerHTML =
    '<form method="dialog" class="edit-form"><h2>Editar ' +
    escapeHtml(titleFor(x)) +
    '</h2><label>Bloque</label><select id="edit-slot">' +
    options(
      cfg.allowed[x.type].map((s) => [s, engine.slotLabel(s)]),
      [x.slot]
    ) +
    '</select>' +
    (x.type === 'reinforce'
      ? '<label>Asignatura</label><select id="edit-activity">' +
        options(
          model.courses
            .filter((c) => !cfg.subjects.length || cfg.subjects.includes(c.sig))
            .map((c) => [c.sig, c.sig + ' · ' + c.name]),
          [x.subject]
        ) +
        '</select>'
      : x.profile == null
        ? '<label>Disciplina o combinación</label><select id="edit-activity">' +
          options(
            areaChoices().map((a) => [a.join('|'), a.join(' / ')]),
            [x.areas.join('|')]
          ) +
          '</select>'
        : '') +
    (x.type !== 'opening' && !solution.ideal
      ? '<label>Tutor</label><select id="edit-tutor">' +
        options(
          tutors
            .filter(
              (t) => t.campus === model.campus && t.period === model.period
            )
            .map((t) => [t.id, t.name]),
          [x['tutor']]
        ) +
        '</select>'
      : '') +
    '<label class="checkline"><input type="checkbox" id="edit-lock" ' +
    (locked.some((l) => l.type === x.type && l.slot === x.slot)
      ? 'checked'
      : '') +
    '> Fijar para el próximo cálculo</label><p id="edit-error" class="micro"></p><div class="dialog-foot"><button class="button outline" id="edit-discard" type="button">Descartar recomendación</button><button class="button outline" value="cancel">Cancelar</button><button class="button primary" id="edit-save" type="button">Guardar cambio</button></div></form>';
  document.body.append(dialog);
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
  byId('edit-discard').onclick = () => {
    rememberPlan();
    excluded.push(engine.candidateKey(x));
    locked = locked.filter(
      (l) => engine.candidateKey(l) !== engine.candidateKey(x)
    );
    const current = getConfig();
    const team = tutors.filter(
      (t) => t.campus === model.campus && t.period === model.period
    );
    plans = {
      ideal: engine.optimize(model, current, team, true),
      factible: engine.optimize(model, current, team, false),
    };
    const key = byId('scenario').value;
    if (locked.length)
      plans[key] = engine.optimize(
        model,
        current,
        team,
        key === 'ideal',
        locked
      );
    solution = plans[key];
    renderResult();
    dialog.close();
  };
  byId('edit-save').onclick = () => {
    const y = {
      ...x,
      slot: byId('edit-slot').value,
      tutor: byId('edit-tutor')?.value || x['tutor'],
    };
    const chosen = byId('edit-activity')?.value;
    if (chosen && y.type === 'consult') y.areas = chosen.split('|');
    if (chosen && y.type === 'reinforce') {
      y.subject = chosen;
      y.areas = [model.courses.find((c) => c.sig === chosen).area];
    }
    const newItems = solution.items.map((a, j) => (j === i ? y : a));
    const errs = engine.validate(model, cfg, newItems, tutors, solution.ideal);
    if (errs.length) {
      byId('edit-error').textContent = errs.join(' · ');
      return;
    }
    rememberPlan();
    locked = locked.filter((l) => !(l.type === x.type && l.slot === x.slot));
    if (byId('edit-lock').checked) {
      locked.push(y);
    }
    solution.items = newItems;
    solution.coverage = Object.fromEntries(
      TYPES.map((t) => [t, engine.coverage(model, newItems, t).pct])
    );
    solution.dailyCoverage = Object.fromEntries(
      ['consult', 'reinforce'].map((t) => [
        t,
        engine.dailyCoverage(model, newItems, t, cfg),
      ])
    );
    plans[byId('scenario').value] = solution;
    renderResult();
    dialog.close();
  };
}
byId('compare').onclick = () => {
  if (!model) {
    notify('Carga los datos primero.', true);
    return;
  }
  try {
    const cfg = getConfig();
    const team = tutors.filter(
      (t) => t.campus === model.campus && t.period === model.period
    );
    const criteria = [
      ['Recomendado: alcance y disponibilidad', DEFAULT_WEIGHTS],
      ['Mayor actividad académica', [100, 0, 0]],
      ['Mayor cantidad de cupos libres', [0, 100, 0]],
      ['Mayor alcance adicional', [0, 0, 100]],
    ];
    const comparisons = [];
    for (const [label, w] of criteria) {
      for (const ideal of [true, false]) {
        comparisons.push({
          label,
          result: engine.optimize(model, { ...cfg, weights: w }, team, ideal),
          w,
        });
      }
    }
    const dlg = document.createElement('dialog');
    dlg.innerHTML =
      '<div class="edit-form"><h2>Comparativa de propuestas</h2><p class="micro">Los porcentajes corresponden a oportunidades diarias de los paralelos base (no estudiantes únicos).</p><div class="table-wrap"><table class="recommend-table"><thead><tr><th>Criterio</th><th>Modalidad</th><th>Consulta</th><th>Refuerzo</th><th>Pendientes</th><th></th></tr></thead><tbody>' +
      comparisons
        .map(
          ({ label, result: r }, i) =>
            '<tr><td>' +
            label +
            '</td><td>' +
            (r.ideal ? 'Ideal' : 'Factible') +
            '</td>' +
            ['consult', 'reinforce']
              .map(
                (t) =>
                  '<td>' +
                  engine.dailyCoverage(model, r.items, t, cfg).toFixed(1) +
                  '%</td>'
              )
              .join('') +
            '<td>' +
            Object.values(r['missing']).reduce((a, b) => a + b, 0) +
            '</td><td><button class="button small outline" data-choice="' +
            i +
            '">Elegir</button></td></tr>'
        )
        .join('') +
      '</tbody></table></div><button class="button outline" id="close-compare">Cerrar</button></div>';
    document.body.append(dlg);
    dlg.onclose = () => dlg.remove();
    dlg.showModal();
    byId('close-compare').onclick = () => dlg.close();
    queryAll('[data-choice]', dlg).forEach(
      (b) =>
        (b.onclick = () => {
          const c = comparisons[+b.dataset['choice']];
          rememberPlan();
          weights = c.w;
          locked = [];
          plans = {};
          byId('scenario').value = c.result.ideal ? 'ideal' : 'factible';
          plans[byId('scenario').value] = c.result;
          solution = c.result;
          renderResult();
          persist();
          dlg.close();
        })
    );
  } catch (e) {
    notify(e.message, true);
  }
};
function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
byId('download-results').onclick = () => {
  if (!solution) {
    return;
  }
  download(
    'planificacion-ciac.json',
    JSON.stringify(
      {
        campus: model.campus,
        period: model.period,
        sourceDate: model.date,
        config: getConfig(),
        solution,
        items: solution.items.map((x) => ({
          ...x,
          tutorName: tutors.find((t) => t.id === x['tutor'])?.name || null,
        })),
      },
      null,
      2
    ),
    'application/json'
  );
};
byId('print').onclick = () => window.print();
function renderTutors() {
  byId('tutor-total').textContent = tutors.length;
  byId('tutor-list').innerHTML = tutors.length
    ? tutors
        .map(
          (t, i) =>
            '<article class="tutor-card"><h2>' +
            escapeHtml(t.name) +
            '</h2><p>' +
            escapeHtml(t.career) +
            ' · ' +
            escapeHtml(t.campus) +
            '</p><div class="tags">' +
            t.areas
              .map(
                (a) => '<span class="tag active">' + escapeHtml(a) + '</span>'
              )
              .join('') +
            t.subjects
              .map((a) => '<span class="tag">' + escapeHtml(a) + '</span>')
              .join('') +
            '</div><div class="stats"><span><b>' +
            t.max +
            '</b>Máximo semanal</span><span><b>' +
            t.slots.length +
            '</b>Disponibles</span></div><div class="tutor-actions"><button class="button outline small" data-tutor-edit="' +
            i +
            '">Editar</button><button class="button outline small" data-tutor-remove="' +
            i +
            '">Eliminar</button></div></article>'
        )
        .join('')
    : '<p class="empty-area">Aún no has registrado tutores.</p>';
  queryAll('[data-tutor-edit]').forEach(
    (b) => (b.onclick = () => openTutor(+b.dataset['tutorEdit']))
  );
  queryAll('[data-tutor-remove]').forEach(
    (b) =>
      (b.onclick = () => {
        if (confirm('¿Eliminar este tutor?')) {
          tutors.splice(+b.dataset['tutorRemove'], 1);
          invalidate();
          renderTutors();
        }
      })
  );
}
function blocked() {
  const sels = selected('tutor-classes');
  return new Set(
    model
      ? model.all.flatMap((c) =>
          c.parallels
            .filter((p) => sels.includes(p.id))
            .flatMap((p) => [...p.busy])
        )
      : []
  );
}
function renderAvailability() {
  const busy = blocked();
  draftSlots = draftSlots.filter((s) => !busy.has(s));
  byId('tutor-availability').innerHTML = tableGrid(
    (s) =>
      '<button type="button" class="cell ' +
      (draftSlots.includes(s) ? 'is-available' : '') +
      '" data-av="' +
      s +
      '" ' +
      (busy.has(s) ? 'disabled title="Clase del tutor"' : '') +
      ' aria-label="' +
      escapeHtml(engine.slotLabel(s)) +
      '">' +
      (busy.has(s) ? 'Clase' : '') +
      '</button>',
    true
  );
  queryAll('[data-av]').forEach(
    (b) =>
      (b.onclick = () => {
        const s = b.dataset['av'];
        draftSlots = draftSlots.includes(s)
          ? draftSlots.filter((x) => x !== s)
          : [...draftSlots, s];
        renderAvailability();
      })
  );
}
function openTutor(i = null) {
  if (!model) {
    notify('Carga el JSON antes de registrar tutores.', true);
    queryAll('.tab')[0].click();
    return;
  }
  editing = i;
  const t = i === null ? null : tutors[i];
  if (t && (t.campus !== model.campus || t.period !== model.period)) {
    alert('Selecciona primero el campus y período del tutor en Planificación.');
    return;
  }
  byId('tutor-dialog-title').textContent = t
    ? 'Editar tutor'
    : 'Registrar tutor';
  byId('tutor-name').value = t?.name || '';
  byId('tutor-career').value = t?.career || '';
  byId('tutor-consult').checked = t ? t.roles.includes('consult') : true;
  byId('tutor-reinforce').checked = !!t?.roles.includes('reinforce');
  byId('tutor-areas').innerHTML = engine.AREAS.map(
    (a) =>
      '<label class="checkline"><input type="checkbox" value="' +
      escapeHtml(a) +
      '" ' +
      (t?.areas.includes(a) ? 'checked' : '') +
      '>' +
      escapeHtml(a) +
      '</label>'
  ).join('');
  byId('tutor-subjects').innerHTML = options(
    model.courses.map((c) => [c.sig, c.sig + ' · ' + c.name]),
    t?.subjects || []
  );
  byId('tutor-classes').innerHTML = options(
    model.all.flatMap((c) =>
      c.parallels.map((p) => [
        p.id,
        c.sig + ' · ' + p.parallel + ' · ' + c.name,
      ])
    ),
    t?.classes || []
  );
  for (const [id, v] of Object.entries({
    'tutor-max': t?.max,
    'tutor-max-day': t?.daily,
    'tutor-max-consult': t?.limits?.consult,
    'tutor-max-reinforce': t?.limits?.reinforce,
    'tutor-consecutive': t?.consecutive,
  })) {
    byId(id).value = v ?? '';
  }
  draftSlots = t?.slots.slice() || [];
  renderAvailability();
  byId('tutor-dialog').showModal();
}
byId('tutor-classes').onchange = renderAvailability;
byId('add-tutor').onclick = () => openTutor();
byId('close-tutor').onclick = byId('cancel-tutor').onclick = () =>
  byId('tutor-dialog').close();
byId('tutor-form').onsubmit = (e) => {
  e.preventDefault();
  const roles = [
    ...(byId('tutor-consult').checked ? ['consult'] : []),
    ...(byId('tutor-reinforce').checked ? ['reinforce'] : []),
  ];
  const areas = queryAll('#tutor-areas input:checked').map((x) => x.value);
  const subjects = selected('tutor-subjects');
  if (
    !roles.length ||
    (roles.includes('consult') && !areas.length) ||
    (roles.includes('reinforce') && !subjects.length)
  ) {
    alert('Completa funciones y competencias.');
    return;
  }
  const t = {
    id: editing === null ? createId() : tutors[editing].id,
    name: byId('tutor-name').value.trim(),
    career: byId('tutor-career').value.trim(),
    campus: model.campus,
    period: model.period,
    roles,
    areas,
    subjects,
    classes: selected('tutor-classes'),
    slots: draftSlots.slice(),
    max: readNumber('tutor-max'),
    daily: readNumber('tutor-max-day'),
    consecutive: readNumber('tutor-consecutive'),
    limits: {
      consult: readNumber('tutor-max-consult'),
      reinforce: readNumber('tutor-max-reinforce'),
    },
  };
  if (
    !t.name ||
    !t.career ||
    !draftSlots.length ||
    [t.max, t.daily, t.consecutive, ...Object.values(t.limits)].some(
      (n) => n !== null && (!Number.isInteger(n) || n < 0)
    )
  ) {
    alert('Completa nombre, carrera, disponibilidad y límites enteros.');
    return;
  }
  if (editing === null) {
    tutors.push(t);
  } else {
    tutors[editing] = t;
  }
  byId('tutor-dialog').close();
  renderTutors();
  invalidate();
};
function showView(name) {
  queryAll('.tab').forEach((x) =>
    x.classList.toggle('active', x.dataset['view'] === name)
  );
  queryAll('.view').forEach((x) =>
    x.classList.toggle('active', x.id === 'view-' + name)
  );
}
queryAll('.tab').forEach(
  (b) => (b.onclick = () => showView(b.dataset['view']))
);
queryAll('[data-go]').forEach(
  (b) => (b.onclick = () => showView(b.dataset['go']))
);
for (const id of ['consult', 'reinforce']) {
  byId(id).onchange = invalidate;
}
byId('clear-profiles').onclick = () => {
  profiles = [];
  renderProfiles();
  invalidate();
};
byId('clear-subjects').onclick = () => {
  subjectChoices[subjectKey()] = [];
  renderSubjects();
  invalidate();
};
byId('add-profile').onclick = () => {
  profiles.push({ id: createId(), areas: [], qty: 1 });
  renderProfiles();
  invalidate();
};
renderOpeningHours();
renderBlockers();
renderProfiles();
renderTutors();
renderResult();
loadDefaultData();

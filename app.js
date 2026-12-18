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
let days = [0, 1, 2, 3, 4];
let limits = {};
let openingHours = {};
let weights = [35, 40, 25];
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
  days = saved.days || days;
  limits = saved.limits || {};
  openingHours = saved.openingHours || {};
  weights = saved.weights || weights;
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
        days,
        limits,
        openingHours,
        weights,
        fields: Object.fromEntries(
          ['campus', 'consult', 'reinforce', 'start-block', 'end-block'].map(
            (id) => [
              id,
              byId(id).type === 'checkbox' ? byId(id).checked : byId(id).value,
            ]
          )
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
function renderDays() {
  byId('day-picks').innerHTML = engine.DAYS.map(
    (d, i) =>
      '<button type="button" data-day="' +
      i +
      '" class="' +
      (days.includes(i) ? 'selected' : '') +
      '">' +
      d.slice(0, 3) +
      '</button>'
  ).join('');
  queryAll('[data-day]').forEach(
    (b) =>
      (b.onclick = () => {
        const d = +b.dataset['day'];
        days = days.includes(d) ? days.filter((x) => x !== d) : [...days, d];
        renderDays();
        invalidate();
      })
  );
}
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
      invalidate();
    };
  });
  queryAll('[data-close-day]').forEach((el) => {
    el.onchange = () => {
      openingSchedule()[+el.dataset['closeDay']].end = +el.value;
      invalidate();
    };
  });
}
function renderLimits() {
  byId('restrictions').innerHTML = TYPES.filter((t) => t !== 'opening')
    .map(
      (t) =>
        '<fieldset><legend>' +
        RESOURCE_NAMES[t] +
        '</legend>' +
        engine.DAYS.map(
          (d, i) =>
            '<div class="limit-row"><span>' +
            d.slice(0, 3) +
            '</span>' +
            ['start', 'end']
              .map(
                (k) =>
                  '<select aria-label="' +
                  escapeHtml(RESOURCE_NAMES[t] + ' ' + d + ' ' + k) +
                  '" data-limit="' +
                  t +
                  ':' +
                  i +
                  ':' +
                  k +
                  '"><option value="">General</option>' +
                  options(
                    engine.BLOCKS.map((b) => [b, engine.blockLabel(b)]),
                    [String(limits[t + ':' + i + ':' + k] ?? '')]
                  ) +
                  '</select>'
              )
              .join('') +
            '</div>'
        ).join('') +
        '</fieldset>'
    )
    .join('');
  queryAll('[data-limit]').forEach((el) => {
    el.value = limits[el.dataset['limit']] ?? '';
    el.onchange = () => {
      limits[el.dataset['limit']] = el.value;
      invalidate();
    };
  });
}
function renderProfiles() {
  byId('profiles').innerHTML = profiles.length
    ? profiles
        .map(
          (p, i) =>
            '<div class="profile"><div class="profile-head">Perfil ' +
            (i + 1) +
            ' <button type="button" data-remove-profile="' +
            i +
            '" aria-label="Eliminar perfil">×</button></div><div class="tags">' +
            engine.AREAS.map(
              (a) =>
                '<button type="button" class="tag ' +
                (p.areas.includes(a) ? 'active' : '') +
                '" data-profile="' +
                i +
                '" data-area="' +
                escapeHtml(a) +
                '">' +
                escapeHtml(a) +
                '</button>'
            ).join('') +
            '</div><input type="number" min="1" max="45" data-profile-qty="' +
            i +
            '" value="' +
            escapeHtml(p.qty) +
            '" aria-label="Bloques de este perfil"></div>'
        )
        .join('')
    : '<p class="micro">Distribución automática entre disciplinas y combinaciones de hasta dos áreas.</p>';
  queryAll('[data-remove-profile]').forEach(
    (b) =>
      (b.onclick = () => {
        profiles.splice(+b.dataset['removeProfile'], 1);
        renderProfiles();
        invalidate();
      })
  );
  queryAll('[data-profile]').forEach(
    (b) =>
      (b.onclick = () => {
        const p = profiles[+b.dataset['profile']];
        const a = b.dataset['area'];
        p.areas = p.areas.includes(a)
          ? p.areas.filter((x) => x !== a)
          : [...p.areas, a];
        renderProfiles();
        invalidate();
      })
  );
  queryAll('[data-profile-qty]').forEach(
    (b) =>
      (b.onchange = () => {
        profiles[+b.dataset['profileQty']].qty = +b.value;
        invalidate();
      })
  );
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
  if (!days.length) {
    throw Error('Selecciona al menos un día para las actividades.');
  }
  const allowed = { opening: openingSlots };
  for (const t of ['consult', 'reinforce']) {
    allowed[t] = [];
    for (const d of days) {
      const start = limits[t + ':' + d + ':start'] || byId('start-block').value;
      const end = limits[t + ':' + d + ':end'] || byId('end-block').value;
      const a = engine.BLOCKS.indexOf(+start);
      const b = engine.BLOCKS.indexOf(+end);
      if (a > b) {
        throw Error(
          'Límite invertido: ' + RESOURCE_NAMES[t] + ' ' + engine.DAYS[d]
        );
      }
      allowed[t].push(
        ...engine.BLOCKS.slice(a, b + 1)
          .map((x) => d + ':' + x)
          .filter((s) => openingSlots.includes(s))
      );
    }
  }
  if (
    profiles.length &&
    (profiles.some(
      (p) => !p.areas.length || !Number.isInteger(p.qty) || p.qty < 1
    ) ||
      profiles.reduce((n, p) => n + p.qty, 0) !== counts.consult)
  ) {
    throw Error(
      'Los perfiles deben tener disciplinas y sumar exactamente los bloques de consultoría.'
    );
  }
  return {
    counts,
    allowed,
    inside: true,
    openingSlots,
    profiles: profiles.map((p) => ({ ...p })),
    subjects: selected('reinforce-subjects'),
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
    byId('reinforce-subjects').innerHTML = options(
      model.courses.map((c) => [c.sig, c.sig + ' · ' + c.name])
    );
    byId('career-options').innerHTML = options(
      model.careers.map((c) => [c, c])
    );
    renderAnalysis();
    renderOpeningHours();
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
  } catch (e) {
    notify(e.message, true);
  }
}
byId('generate').onclick = compute;
byId('scenario').onchange = () => {
  locked = [];
  solution = plans[byId('scenario').value] || null;
  renderResult();
};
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
  const items =
    solution?.items ||
    openSlots.map((slot) => ({ type: 'opening', slot, areas: [] }));
  byId('metric-opening').textContent = String(openSlots.length);
  for (const t of ['consult', 'reinforce']) {
    byId('metric-' + t).textContent =
      items.filter((x) => x.type === t).length + ' / ' + (readNumber(t) || 0);
    byId('coverage-' + t).textContent =
      solution && readNumber(t)
        ? 'Alcance estimado: ' + solution.coverage[t].toFixed(1) + '%'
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
  byId('calendar-caption').textContent = solution
    ? solution.ideal
      ? 'Ideal · sin tutores'
      : 'Factible · con tutores'
    : 'Horario definido · sin recomendaciones';
  if (!solution) {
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
  byId('recommendations').innerHTML =
    '<div class="table-wrap"><table class="recommend-table"><thead><tr><th>Horario</th><th>Recurso</th><th>Tutor</th><th>Paralelos del día</th><th>Cupos asociados</th><th>Disponibilidad estimada</th></tr></thead><tbody>' +
    items
      .filter((x) => x.type !== 'opening')
      .sort(
        (a, b) => engine.slots.indexOf(a.slot) - engine.slots.indexOf(b.slot)
      )
      .map((x) => {
        const d = engine.detail(model, x);
        return (
          '<tr><td>' +
          escapeHtml(engine.slotLabel(x.slot)) +
          '</td><td>' +
          escapeHtml(RESOURCE_NAMES[x.type] + ' · ' + titleFor(x)) +
          '</td><td>' +
          escapeHtml(tutors.find((t) => t.id === x['tutor'])?.name || '—') +
          '</td><td>' +
          d.parallels +
          '</td><td>' +
          d.seats +
          '</td><td>' +
          (d.availability * 100).toFixed(1) +
          '%</td></tr>'
        );
      })
      .join('') +
    '</tbody></table></div><p class="result-note">Disponibilidad: proporción de cupos del día sin clases del paralelo base, ajustada por cruces posibles de componentes. No incluye las inscripciones reales ni garantiza asistencia. La búsqueda es heurística, no certifica un óptimo global.</p>';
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
    '> Fijar para el próximo cálculo</label><p id="edit-error" class="micro"></p><div class="dialog-foot"><button class="button outline" value="cancel">Cancelar</button><button class="button primary" id="edit-save" type="button">Guardar cambio</button></div></form>';
  document.body.append(dialog);
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
  byId('edit-save').onclick = () => {
    const y = {
      ...x,
      slot: byId('edit-slot').value,
      tutor: byId('edit-tutor')?.value || x['tutor'],
    };
    const newItems = solution.items.map((a, j) => (j === i ? y : a));
    const errs = engine.validate(model, cfg, newItems, tutors, solution.ideal);
    if (errs.length) {
      byId('edit-error').textContent = errs.join(' · ');
      return;
    }
    locked = locked.filter((l) => !(l.type === x.type && l.slot === x.slot));
    if (byId('edit-lock').checked) {
      locked.push(y);
    }
    solution.items = newItems;
    solution.coverage = Object.fromEntries(
      TYPES.map((t) => [t, engine.coverage(model, newItems, t).pct])
    );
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
      ['Equilibrado', [35, 40, 25]],
      ['Actividad', [100, 0, 0]],
      ['Disponibilidad', [0, 100, 0]],
      ['Cobertura adicional', [0, 0, 100]],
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
      '<div class="edit-form"><h2>Comparativa de propuestas</h2><p class="micro">Las tres coberturas usan como denominador los cupos de todos los paralelos base del foco CIAC.</p><div class="table-wrap"><table class="recommend-table"><thead><tr><th>Criterio</th><th>Modalidad</th><th>Consulta</th><th>Refuerzo</th><th>Pendientes</th><th></th></tr></thead><tbody>' +
      comparisons
        .map(
          ({ label, result: r }, i) =>
            '<tr><td>' +
            label +
            '</td><td>' +
            (r.ideal ? 'Ideal' : 'Factible') +
            '</td>' +
            ['consult', 'reinforce']
              .map((t) => '<td>' + r.coverage[t].toFixed(1) + '%</td>')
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
queryAll('.tab').forEach(
  (b) =>
    (b.onclick = () => {
      queryAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
      queryAll('.view').forEach((x) =>
        x.classList.toggle('active', x.id === 'view-' + b.dataset['view'])
      );
    })
);
for (const id of ['start-block', 'end-block']) {
  byId(id).innerHTML = options(
    engine.BLOCKS.map((b) => [b, engine.blockLabel(b)]),
    [savedFields[id] || (id === 'start-block' ? '1' : '15')]
  );
}
for (const id of [
  'consult',
  'reinforce',
  'start-block',
  'end-block',
  'reinforce-subjects',
]) {
  byId(id).onchange = invalidate;
}
byId('add-profile').onclick = () => {
  profiles.push({ id: createId(), areas: [], qty: 1 });
  renderProfiles();
  invalidate();
};
renderDays();
renderOpeningHours();
renderLimits();
renderProfiles();
renderTutors();
renderResult();
loadDefaultData();

/** Academic records and the CIAC time grid; no individual enrollment data. */
export const AREAS = ['Matemática', 'Física', 'Química', 'Programación'];
export const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
export const BLOCKS = [1, 3, 5, 7, 0, 9, 11, 13, 15];
export const TYPES = ['consult', 'reinforce'];
export const AREA_SHORT = {
  Matemática: 'MAT', Física: 'FIS', Química: 'QUI', Programación: 'PROG',
};
export const TYPE_LABEL = {
  consult: 'Consultoría', reinforce: 'Reforzamiento',
};
export const TIMES = {
  3: ['09:40', '10:50'], 5: ['11:05', '12:15'],
  7: ['12:30', '13:40'], 0: ['13:40', '14:40'],
  9: ['14:40', '15:50'], 11: ['16:05', '17:15'],
};
export const SLOTS = DAYS.flatMap((_, day) =>
  BLOCKS.map((block) => `${day}:${block}`));
export const slotParts = (slot) => slot.split(':').map(Number);
export const blockLabel = (block) => Number(block) === 0 ?
  'Almuerzo' : `${block}-${Number(block) + 1}`;
export function slotLabel(slot) {
  const [day, block] = slotParts(slot);
  return `${DAYS[day]} · ${blockLabel(block)}`;
}
export function canonicalAreas(areas) {
  return AREAS.filter((area) => areas?.includes(area));
}
export const pairKey = (areas) => canonicalAreas(areas).join('|');
export function areaFor(sigla, name = '') {
  if (/^MAT/i.test(sigla)) return AREAS[0];
  if (/^FIS/i.test(sigla)) return AREAS[1];
  if (/^QUI/i.test(sigla)) return AREAS[2];
  if (/^(INF|IWI)/i.test(sigla) && /programaci[oó]n/i.test(name)) {
    return AREAS[3];
  }
  return null;
}
export function campuses(data) {
  return Object.keys(data?.['horario_asignaturas'] || {}).filter((campus) =>
    Object.keys(data['horario_asignaturas'][campus]?.Diurna || {}).length);
}
export const periods = (data, campus) =>
  Object.keys(data?.['horario_asignaturas']?.[campus]?.Diurna || {});
const academicSlot = (row) =>
  `${row['dia']}:${row['bloque'] % 2 ? row['bloque'] : row['bloque'] - 1}`;

function parseParallel(sigla, id, row) {
  const input = Array.isArray(row['horario']) ? row['horario'] : [];
  const hours = input.filter((h) => h && Number.isInteger(h['dia']) &&
    h['dia'] >= 0 && h['dia'] < 5 && Number.isInteger(h['bloque']) &&
    h['bloque'] >= 1 && h['bloque'] <= 16);
  const cupo = Number(row['cupo']);
  return {
    id: `${sigla}/${id}`, parallel: id, sigla,
    cupo: Number.isFinite(cupo) && cupo > 0 ? cupo : 0,
    hours, invalidHours: input.length - hours.length,
    days: [...new Set(hours.map((h) => h['dia']))],
    busy: [...new Set(hours.map(academicSlot))],
  };
}

/** Identify direct conflicts separately from unlinked supplementary sections. */
export function parseAcademic(data, campus, period) {
  const raw = data?.['horario_asignaturas']?.[campus]?.Diurna?.[period];
  if (!raw || typeof raw !== 'object') {
    throw new Error('No hay horarios diurnos para el campus y período.');
  }
  const all = [];
  for (const [sigla, parallels] of Object.entries(/** @type {!Object} */ (raw))) {
    if (!parallels || typeof parallels !== 'object') continue;
    const rows = Object.entries(/** @type {!Object} */ (parallels)).filter(([, row]) =>
      row && typeof row === 'object');
    if (!rows.length) continue;
    const parent = /[LYT]$/.test(sigla) && raw[sigla.slice(0, -1)] ?
      sigla.slice(0, -1) : null;
    const sample = rows[0][1];
    const baseName = parent ? Object.values(raw[parent])[0]?.['nombre'] :
      sample['nombre'];
    all.push({
      sigla, name: sample['nombre'] || sigla, parent,
      area: areaFor(parent || sigla, baseName),
      parallels: rows.map(([id, row]) => parseParallel(sigla, id, row)),
    });
  }
  const courses = all.filter((course) => course.area && !course.parent);
  const groups = courses.flatMap((course) => course.parallels
    .filter((parallel) => parallel.hours.length && parallel.cupo > 0)
    .map((parallel) => ({...parallel, area: course.area})));
  const components = new Map(courses.map((course) =>
    [course.sigla, all.filter((entry) => entry.parent === course.sigla)]));
  const opportunities = {};
  const access = {};
  for (const slot of SLOTS) {
    const [day, block] = slotParts(slot);
    const index = BLOCKS.indexOf(block);
    opportunities[slot] = groups.map((group) => {
      if (!group.days.includes(day)) return 'inactive';
      if (group.busy.includes(slot)) return 'conflict';
      const indices = group.busy.filter((s) => slotParts(s)[0] === day)
        .map((s) => BLOCKS.indexOf(slotParts(s)[1]));
      const near = indices.some((i) => Math.abs(i - index) === 1) ||
        (indices.some((i) => i < index) && indices.some((i) => i > index));
      const possibleConflict = components.get(group.sigla).some((course) =>
        course.parallels.some((parallel) =>
          !parallel.hours.length || parallel.busy.includes(slot)));
      if (possibleConflict) return 'uncertain';
      return near ? 'near' : 'possible';
    });
    access[slot] = groups.map((group, i) => {
      const status = opportunities[slot][i];
      if (!isOpportunity(status)) return {factor: 0, distance: null};
      const indices = group.busy.filter((s) => slotParts(s)[0] === day)
        .map((s) => BLOCKS.indexOf(slotParts(s)[1]));
      const distance = Math.min(...indices.map((j) => Math.abs(j - index)));
      let factor = 1;
      for (const component of components.get(group.sigla)) {
        const scheduled = component.parallels.filter((p) =>
          p.hours.length && p.cupo > 0);
        const total = scheduled.reduce((sum, p) => sum + p.cupo, 0);
        const overlap = scheduled.filter((p) => p.busy.includes(slot))
          .reduce((sum, p) => sum + p.cupo, 0);
        if (total) factor *= 1 - overlap / total;
      }
      return {factor, distance};
    });
  }
  const careers = [...new Set((data.planes_carreras || [])
    .filter((plan) => plan['sede'] === campus)
    .map((plan) => plan['nombre']).filter(Boolean))].sort();
  return {
    campus, period, date: data.metadata?.generatedAt?.iso || null,
    all, courses, groups, opportunities, access, careers,
    excluded: courses.flatMap((c) => c.parallels.filter((p) =>
      !p.hours.length || !p.cupo).map((p) => ({
      sigla: c.sigla, parallel: p.parallel,
      reason: !p.hours.length ? 'Sin horario' : 'Sin cupo positivo',
    }))),
    invalidHours: all.flatMap((c) => c.parallels)
      .reduce((n, p) => n + p.invalidHours, 0),
  };
}
export function activeAreas(model) {
  return AREAS.filter((area) => model.groups.some((g) => g.area === area));
}
export function activeCourses(model) {
  return model.courses.filter((c) =>
    model.groups.some((g) => g.sigla === c.sigla));
}
export function inScope(group, item) {
  return item.type === 'consult' ? item.areas.includes(group.area) :
    group.sigla === item.subject;
}
export function evidence(model, item) {
  const statuses = model.opportunities[item.slot] || [];
  return model.groups.flatMap((group, i) =>
    inScope(group, item) && statuses[i] !== 'inactive' ?
      [{...group, index: i, status: statuses[i]}] : []);
}
export function isOpportunity(status) {
  return ['near', 'possible', 'uncertain'].includes(status);
}
export function itemsTitle(item) {
  return item.type === 'consult' ?
    item.areas.map((area) => AREA_SHORT[area]).join(' + ') : item.subject;
}

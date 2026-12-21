/** Resource rules shared by the search, manual editing and confirmation. */
import {
  AREAS, BLOCKS, DAYS, SLOTS, TYPES, activeAreas, activeCourses,
  canonicalAreas, pairKey, slotParts, slotLabel, evidence, isOpportunity,
} from './data-model.js';

import {DEFAULT_DISTRIBUTION,distributionErrors} from './distribution.js';

export const emptyConfig = () => ({
  opening: {}, counts: {consult: 0, reinforce: 0},
  blockers: [], profiles: [], reinforceProfiles: [], subjects: [],
  distribution: {...DEFAULT_DISTRIBUTION},
});
export function openSlots(config) {
  return DAYS.flatMap((_, day) => {
    const row = config.opening?.[day];
    if (!row) return [];
    const start = BLOCKS.indexOf(Number(row.start));
    const end = BLOCKS.indexOf(Number(row.end));
    return start >= 0 && end >= start ?
      BLOCKS.slice(start, end + 1).map((block) => `${day}:${block}`) : [];
  });
}
export function isBlocked(config, type, slot) {
  const [day, block] = slotParts(slot);
  return config.blockers.some((b) => Number(b.day) === day &&
    (b.type === type || b.type === 'both') &&
    (b.block === '*' || Number(b.block) === block));
}
export function allowedSlots(config, type) {
  return openSlots(config).filter((slot) => !isBlocked(config, type, slot));
}
export function itemKey(item) {
  return [item.type, item.slot, item.subject || pairKey(item.areas),
    item.profile || ''].join('~');
}
export const CONSULT_PROFILES = Object.freeze([
  Object.freeze(['Matemática', 'Física']),
  Object.freeze(['Programación']),
  Object.freeze(['Química']),
]);
export function isConsultProfile(areas) {
  return Array.isArray(areas) && CONSULT_PROFILES.some(p =>
    p.length === areas.length && p.every(a => areas.includes(a)));
}
export function consultProfiles(model) {
  const active = activeAreas(model);
  return CONSULT_PROFILES.filter(p => p.every(a => active.includes(a)));
}
export function tutorConsultProfiles(tutor) {
  return CONSULT_PROFILES.filter(p => p.every(a => tutor.areas.includes(a)));
}
export function configErrors(model, config) {
  const errors = distributionErrors(config);
  const profiles = consultProfiles(model);
  const subjects = activeCourses(model).map((c) => c.sigla);
  for (const type of TYPES) {
    const n = config.counts[type];
    if (!Number.isInteger(n) || n < 0 || n > SLOTS.length) {
      errors.push('Las cantidades deben ser enteros entre 0 y 45.');
    }
  }
  if (!openSlots(config).length) errors.push('Define el horario del CIAC.');
  if (!config.counts.consult && !config.counts.reinforce) {
    errors.push('Indica la cantidad de bloques disponibles.');
  }
  const reserved = config.profiles.reduce((sum, p) => sum + p.qty, 0);
  if (reserved > config.counts.consult) {
    errors.push('Las reservas superan los bloques de consultoría.');
  }
  if (new Set(config.profiles.map((p) => p.id)).size !==
      config.profiles.length) errors.push('Hay reservas duplicadas.');
  if (config.profiles.some((p) => !Number.isInteger(p.qty) || p.qty < 1 ||
    !isConsultProfile(p.areas) ||
    !profiles.some(a => pairKey(a) === pairKey(p.areas)))) {
    errors.push('Revisa las reservas: solo MAT + FIS, PROG y QUI con datos académicos del campus.');
  }
  if (config.subjects.some((sigla) => !subjects.includes(sigla))) {
    errors.push('Hay asignaturas seleccionadas sin horario utilizable.');
  }
  const reinforcementReservations = config.reinforceProfiles || [];
  if (reinforcementReservations.reduce((sum, p) => sum + p.qty, 0) >
      config.counts.reinforce || reinforcementReservations.some((p) =>
    !Number.isInteger(p.qty) || p.qty < 1 || !subjects.includes(p.subject) ||
    (config.subjects.length && !config.subjects.includes(p.subject)))) {
    errors.push('Revisa las reservas de reforzamiento.');
  }
  if (new Set(reinforcementReservations.map((p) => p.id)).size !==
      reinforcementReservations.length) {
    errors.push('Hay reservas de reforzamiento duplicadas.');
  }
  return [...new Set(errors)];
}
export function tutorEligible(tutor, item) {
  return Boolean(tutor && tutor.slots.includes(item.slot) &&
    tutor.roles.includes(item.type) && (item.type === 'consult' ?
      isConsultProfile(item.areas) && item.areas.every((area) => tutor.areas.includes(area)) :
      tutor.subjects.includes(item.subject)));
}
export function tutorCanTake(tutor, item, assigned) {
  if (!tutorEligible(tutor, item)) return false;
  const own = assigned.filter((x) => x.tutor === tutor.id);
  if (own.length >= tutor.max ||
      own.some((x) => x.slot === item.slot)) return false;
  if (tutor.limits?.[item.type] != null &&
      own.filter((x) => x.type === item.type).length >=
        tutor.limits[item.type]) return false;
  const day = slotParts(item.slot)[0];
  const together = [...own, item].filter((x) => slotParts(x.slot)[0] === day);
  if (tutor.daily != null && together.length > tutor.daily) return false;
  if (tutor.consecutive != null) {
    const used = new Set(together.map((x) => slotParts(x.slot)[1]));
    let run = 0;
    for (const block of BLOCKS) {
      run = used.has(block) ? run + 1 : 0;
      if (run > tutor.consecutive) return false;
    }
  }
  return true;
}
export function bucketId(item) {
  return item.profile ? `${item.type}:${item.profile}` : item.type;
}
export function requests(config) {
  return [
    ...config.profiles.map((p) => ({
      id: `consult:${p.id}`, type: 'consult', profile: p.id, qty: p.qty,
    })),
    {id: 'consult', type: 'consult', profile: null,
      qty: config.counts.consult -
        config.profiles.reduce((sum, p) => sum + p.qty, 0)},
    ...(config.reinforceProfiles || []).map((p) => ({
      id: `reinforce:${p.id}`, type: 'reinforce', profile: p.id, qty: p.qty,
    })),
    {id: 'reinforce', type: 'reinforce', profile: null,
      qty: config.counts.reinforce -
        (config.reinforceProfiles || []).reduce((sum, p) => sum + p.qty, 0)},
  ].filter((b) => b.qty > 0);
}
export function activityAllowed(model, config, item) {
  if (!TYPES.includes(item.type) || !SLOTS.includes(item.slot) ||
      !allowedSlots(config, item.type).includes(item.slot)) return false;
  if (item.type === 'consult') {
    const areas = canonicalAreas(item.areas);
    if (!isConsultProfile(item.areas) ||
        areas.some((a) => !activeAreas(model).includes(a))) return false;
    if (item.profile) {
      const profile = config.profiles.find((p) => p.id === item.profile);
      if (!profile || !isConsultProfile(profile.areas) || pairKey(profile.areas) !== pairKey(areas)) return false;
    }
  } else if (!activeCourses(model).some((c) => c.sigla === item.subject) ||
      (config.subjects.length && !config.subjects.includes(item.subject))) {
    return false;
  } else if (item.profile && !(config.reinforceProfiles || []).some((p) =>
    p.id === item.profile && p.subject === item.subject)) {
    return false;
  }
  return true;
}
export function validatePlan(model, config, items, tutors, mode, excluded = []) {
  const errors = [];
  const buckets = new Map(requests(config).map((b) => [b.id, b.qty]));
  const prior = [];
  for (const item of items) {
    const label = SLOTS.includes(item.slot) ? slotLabel(item.slot) : 'Bloque';
    if (!activityAllowed(model, config, item)) {
      errors.push(`${label}: actividad no habilitada.`);
      continue;
    }
    if (excluded.includes(itemKey(item))) {
      errors.push(`${label}: recomendación descartada.`);
    }
    const count = prior.filter((x) => bucketId(x) === bucketId(item)).length;
    if (count >= (buckets.get(bucketId(item)) || 0)) {
      errors.push(`${label}: supera los bloques disponibles o reservados.`);
    }
    if (prior.some((x) => x.type === item.type && x.slot === item.slot)) {
      errors.push(`${label}: ya hay una actividad del mismo tipo.`);
    }
    if (mode === 'staffed') {
      const tutor = tutors.find((t) => t.id === item.tutor);
      if (!tutorCanTake(tutor, item, prior)) {
        errors.push(`${label}: tutor no habilitado, sin disponibilidad o con carga excedida.`);
      }
    }
    prior.push(item);
  }
  return [...new Set(errors)];
}
/** Automatic candidates require evidence for each of their disciplines. */
export function hasAcademicEvidence(model, item) {
  const possible = evidence(model, item).filter((p) => isOpportunity(p.status));
  return item.type === 'reinforce' ? possible.length > 0 :
    item.areas.every((a) => possible.some((p) => p.area === a));
}
export function tutorErrors(tutor) {
  const issues = [];
  if (!tutor.name.trim() || !tutor.career.trim()) {
    issues.push('Completa nombre y carrera.');
  }
  if (!tutor.roles.length ||
    (tutor.roles.includes('consult') && !tutorConsultProfiles(tutor).length) ||
    (tutor.roles.includes('reinforce') && !tutor.subjects.length)) {
    issues.push('Selecciona funciones y competencias.');
  }
  if (tutor.roles.includes('consult') &&
      tutor.areas.includes('Matemática') !== tutor.areas.includes('Física')) {
    issues.push('MAT + FIS exige competencias en ambas disciplinas.');
  }
  if (!tutor.slots.length) issues.push('Selecciona disponibilidad.');
  if (![tutor.max, tutor.daily, tutor.consecutive,
    ...Object.values(tutor.limits)].every((n) =>
      n == null || (Number.isInteger(n) && n >= 0)) ||
      !Number.isInteger(tutor.max)) issues.push('Revisa los límites de carga.');
  return issues;
}

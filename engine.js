/**
 * Weekly structural opportunity index. This is a heuristic on parallel
 * capacities, not an attendance probability or an estimate of unique people.
 */
import {
  TYPES, activeAreas, activeCourses, canonicalAreas, slotParts,
  inScope, isOpportunity, evidence,
} from './data-model.js';
import {
  allowedSlots, allowedPairs, bucketId, itemKey, requests, configErrors,
  tutorEligible, tutorCanTake, validatePlan, hasAcademicEvidence,
} from './constraints.js';

export const CRITERIA = {
  balanced: {label: 'Equilibrada', lambda: 0.5},
  weekly: {label: 'Alcance semanal', lambda: 1},
  daily: {label: 'Oportunidad diaria', lambda: 0},
};
const EPSILON = 1e-8;
const areaChoices = (model, config) => [
  ...activeAreas(model).map((area) => [area]),
  ...allowedPairs(model, config).map((pair) => pair.split('|')),
];

/** The 1/sqrt(2) factor is a modeling choice, not measured tutor capacity. */
export function accessValue(model, item, index) {
  const group = model.groups[index];
  if (!inScope(group, item)) return 0;
  const input = model.access[item.slot]?.[index];
  if (!input?.distance) return 0;
  const share = item.type === 'consult' ? 1 / Math.sqrt(item.areas.length) : 1;
  return input.factor / input.distance * share;
}
function prepare(model, config, tutors, excluded = []) {
  const buckets = requests(config);
  const excludedSet = new Set(excluded);
  const byKey = new Map();
  const n = model.groups.length;
  function wrap(item) {
    const key = itemKey(item);
    if (byKey.has(key)) return byKey.get(key);
    const day = slotParts(item.slot)[0];
    const offset = item.type === 'consult' ? 0 : n;
    const entries = model.groups.flatMap((g, i) => {
      const a = accessValue(model, item, i);
      return a > EPSILON ? [{
        i: offset + i, d: (offset + i) * 5 + day, a,
        cupo: g.cupo, dailyWeight: g.cupo / g.days.length,
      }] : [];
    });
    const candidate = {
      item, key, entries,
      tutors: tutors.filter((t) => tutorEligible(t, item)),
    };
    byKey.set(key, candidate);
    return candidate;
  }
  const groups = new Map();
  for (const bucket of buckets) {
    let activities;
    if (bucket.type === 'consult') {
      const reserved = config.profiles.find((p) => p.id === bucket.profile);
      activities = (reserved ? [reserved.areas] : areaChoices(model, config))
        .map((areas) => ({areas: canonicalAreas(areas)}));
    } else {
      const reserved = (config.reinforceProfiles || [])
        .find((p) => p.id === bucket.profile);
      activities = activeCourses(model)
        .filter((c) => reserved ? c.sigla === reserved.subject :
          (!config.subjects.length || config.subjects.includes(c.sigla)))
        .map((c) => ({subject: c.sigla, areas: [c.area]}));
    }
    const candidates = allowedSlots(config, bucket.type).flatMap((slot) =>
      activities.map((activity) => ({
        ...activity, type: bucket.type, slot, profile: bucket.profile,
        tutor: null, pinned: false,
      }))).filter((item) => !excludedSet.has(itemKey(item)) &&
        hasAcademicEvidence(model, item)).map(wrap)
      .filter((candidate) => candidate.entries.length &&
        (candidate.item.type !== 'consult' ||
          candidate.item.areas.every((area) => evidence(model, candidate.item)
            .some((p) => p.area === area && accessValue(model,
              candidate.item, p.index) > EPSILON))));
    groups.set(bucket.id, candidates);
  }
  const flexibility = new Map(tutors.map((t) => [t.id,
    [...groups.values()].flat().filter((c) =>
      c.tutors.some((x) => x.id === t.id)).length]));
  return {
    model, config, tutors, buckets, groups, wrap, n, flexibility,
    quota: new Map(buckets.map((bucket) => [bucket.id, bucket.qty])),
  };
}
function emptySearch(ctx) {
  return {
    items: [], remainingWeek: new Float64Array(ctx.n * 2).fill(1),
    remainingDay: new Float64Array(ctx.n * 10).fill(1),
    occupied: new Set(), counts: new Map(), score: 0,
  };
}
function marginal(state, candidate, lambda) {
  let gain = 0;
  for (const entry of candidate.entries) {
    gain += entry.a * (
      lambda * state.remainingWeek[entry.i] * entry.cupo +
      (1 - lambda) * state.remainingDay[entry.d] * entry.dailyWeight);
  }
  return gain;
}
function place(ctx, state, item, lambda) {
  const candidate = ctx.wrap(item);
  state.score += marginal(state, candidate, lambda);
  for (const e of candidate.entries) {
    state.remainingWeek[e.i] *= 1 - e.a;
    state.remainingDay[e.d] *= 1 - e.a;
  }
  state.items.push({...item});
  state.occupied.add(`${item.type}:${item.slot}`);
  const bucket = bucketId(item);
  state.counts.set(bucket, (state.counts.get(bucket) || 0) + 1);
  return state;
}
function build(ctx, items, lambda) {
  const state = emptySearch(ctx);
  for (const item of items) place(ctx, state, item, lambda);
  return state;
}
function canPlace(ctx, state, candidate) {
  const item = candidate.item;
  const id = bucketId(item);
  return !state.occupied.has(`${item.type}:${item.slot}`) &&
    (state.counts.get(id) || 0) < (ctx.quota.get(id) || 0);
}
function chooseTutor(ctx, state, candidate, mode, preferred = null) {
  if (mode === 'academic') return null;
  const eligible = candidate.tutors.filter((t) =>
    tutorCanTake(t, candidate.item, state.items));
  if (!eligible.length) return undefined;
  eligible.sort((a, b) => {
    if (a.id === preferred) return -1;
    if (b.id === preferred) return 1;
    const load = (t) => state.items.filter((item) => item.tutor === t.id).length;
    return (ctx.flexibility.get(a.id) - ctx.flexibility.get(b.id)) ||
      (load(a) - load(b)) || a.id.localeCompare(b.id);
  });
  return eligible[0].id;
}
function betterOption(a, b) {
  if (!b) return true;
  if (Math.abs(a.gain - b.gain) > EPSILON) return a.gain > b.gain;
  // On equal marginal value, avoid gratuitous combinations.
  const size = (x) => x.item.areas?.length || 1;
  return size(a) < size(b) ||
    (size(a) === size(b) && itemKey(a.item) < itemKey(b.item));
}
function bestAddition(ctx, state, mode, lambda, bucketIds = null,
    preferredTutor = null, skip = null) {
  let best = null;
  for (const bucket of ctx.buckets) {
    if (bucketIds && !bucketIds.includes(bucket.id)) continue;
    if ((state.counts.get(bucket.id) || 0) >= bucket.qty) continue;
    for (const candidate of ctx.groups.get(bucket.id)) {
      if (candidate.key === skip || !canPlace(ctx, state, candidate)) continue;
      const gain = marginal(state, candidate, lambda);
      if (best && gain < best.gain - EPSILON) continue;
      const tutor = chooseTutor(ctx, state, candidate, mode, preferredTutor);
      if (tutor === undefined) continue;
      const option = {item: {...candidate.item, tutor}, gain};
      if (betterOption(option, best)) best = option;
    }
  }
  return best;
}
function construct(ctx, mode, lambda, locked, order) {
  const state = build(ctx, locked, lambda);
  while (true) {
    let addition;
    if (order === 'interleaved') {
      addition = bestAddition(ctx, state, mode, lambda);
    } else {
      for (const type of order) {
        const pending = ctx.buckets.filter((b) => b.type === type);
        const reserved = pending.filter((b) => b.profile).map((b) => b.id);
        addition = bestAddition(ctx, state, mode, lambda, reserved) ||
          bestAddition(ctx, state, mode, lambda, [type]);
        if (addition) break;
      }
    }
    if (!addition) return state;
    place(ctx, state, addition.item, lambda);
  }
}
function betterState(a, b) {
  return a.items.length > b.items.length ||
    (a.items.length === b.items.length && a.score > b.score + EPSILON);
}
/** Search the relocate/substitute neighborhood on the complete week. */
function improveSingle(ctx, state, mode, lambda) {
  let best = state;
  state.items.forEach((item, index) => {
    if (item['pinned']) return;
    const reduced = build(ctx, state.items.filter((_, j) => j !== index), lambda);
    const option = bestAddition(ctx, reduced, mode, lambda, [bucketId(item)],
      item.tutor);
    if (!option) return;
    const score = reduced.score + option.gain;
    if (score <= best.score + EPSILON) return;
    best = place(ctx, reduced, option.item, lambda);
  });
  return best;
}
function improveSwap(ctx, state, mode, lambda) {
  let best = state;
  for (let i = 0; i < state.items.length; i++) {
    const a = state.items[i];
    if (a['pinned']) continue;
    for (let j = i + 1; j < state.items.length; j++) {
      const b = state.items[j];
      if (b['pinned'] || a.slot === b.slot) continue;
      const aKey = itemKey({...a, slot: b.slot});
      const bKey = itemKey({...b, slot: a.slot});
      const ca = ctx.groups.get(bucketId(a))?.find((c) => c.key === aKey);
      const cb = ctx.groups.get(bucketId(b))?.find((c) => c.key === bKey);
      if (!ca || !cb) continue;
      const remaining = state.items.filter((_, k) => k !== i && k !== j);
      for (const order of [[ca, cb], [cb, ca]]) {
        const next = build(ctx, remaining, lambda);
        let ok = true;
        for (const candidate of order) {
          if (!canPlace(ctx, next, candidate)) {
            ok = false;
            break;
          }
          const tutor = chooseTutor(ctx, next, candidate, mode);
          if (tutor === undefined) {
            ok = false;
            break;
          }
          place(ctx, next, {...candidate.item, tutor}, lambda);
        }
        if (ok && betterState(next, best)) best = next;
      }
    }
  }
  return best;
}
function augment(ctx, state, mode, lambda) {
  const direct = bestAddition(ctx, state, mode, lambda);
  if (direct) return place(ctx, build(ctx, state.items, lambda),
    direct.item, lambda);
  let best = state;
  for (let i = 0; i < state.items.length; i++) {
    const item = state.items[i];
    if (item['pinned']) continue;
    const remaining = state.items.filter((_, j) => j !== i);
    const reduced = build(ctx, remaining, lambda);
    const candidate = ctx.wrap(item);
    if (mode === 'staffed') {
      for (const tutor of candidate.tutors) {
        if (tutor.id === item.tutor ||
            !tutorCanTake(tutor, item, remaining)) continue;
        const changed = place(ctx, build(ctx, remaining, lambda),
          {...item, tutor: tutor.id}, lambda);
        const addition = bestAddition(ctx, changed, mode, lambda);
        if (addition) {
          const next = place(ctx, changed, addition.item, lambda);
          if (betterState(next, best)) best = next;
        }
      }
    }
    // Moving one existing activity can release a slot or a constrained tutor.
    const replacement = bestAddition(ctx, reduced, mode, lambda,
      [bucketId(item)], null, itemKey(item));
    if (replacement) {
      const changed = place(ctx, reduced, replacement.item, lambda);
      const addition = bestAddition(ctx, changed, mode, lambda);
      if (addition) {
        const next = place(ctx, changed, addition.item, lambda);
        if (betterState(next, best)) best = next;
      }
    }
  }
  if (mode === 'staffed') {
    for (let i = 0; i < state.items.length; i++) {
      const a = state.items[i];
      if (a['pinned']) continue;
      for (let j = i + 1; j < state.items.length; j++) {
        const b = state.items[j];
        if (b['pinned'] || a.tutor === b.tutor) continue;
        const rest = state.items.filter((_, k) => k !== i && k !== j);
        const ta = ctx.tutors.find((t) => t.id === b.tutor);
        const tb = ctx.tutors.find((t) => t.id === a.tutor);
        const first = {...a, tutor: b.tutor};
        const second = {...b, tutor: a.tutor};
        if (!tutorCanTake(ta, first, rest) ||
            !tutorCanTake(tb, second, [...rest, first])) continue;
        const changed = build(ctx, [...rest, first, second], lambda);
        const addition = bestAddition(ctx, changed, mode, lambda);
        if (addition) {
          const next = place(ctx, changed, addition.item, lambda);
          if (betterState(next, best)) best = next;
        }
      }
    }
  }
  return best;
}
function improve(ctx, initial, mode, lambda) {
  let state = initial;
  // Deterministic finite budget. A feasible result is not proof of global
  // optimality or proof that every pending block is mathematically impossible.
  for (let iteration = 0; iteration < 16; iteration++) {
    const pending = ctx.buckets.some((b) =>
      (state.counts.get(b.id) || 0) < b.qty);
    const repaired = pending ? augment(ctx, state, mode, lambda) : state;
    if (betterState(repaired, state)) {
      state = repaired;
      continue;
    }
    const changed = improveSingle(ctx, state, mode, lambda);
    if (betterState(changed, state)) {
      state = changed;
      continue;
    }
    const swapped = improveSwap(ctx, state, mode, lambda);
    if (!betterState(swapped, state)) break;
    state = swapped;
  }
  return state;
}
function scopeFor(model, config, type) {
  if (type === 'reinforce' && config.subjects.length) {
    return model.groups.filter((g) => config.subjects.includes(g.sigla));
  }
  if (type === 'reinforce' && (config.reinforceProfiles || []).length &&
      config.reinforceProfiles.reduce((n,p)=>n+p.qty,0) === config.counts.reinforce) {
    return model.groups.filter((g) =>
      config.reinforceProfiles.some((p) => p.subject === g.sigla));
  }
  if (type === 'consult' && config.profiles.length &&
      config.profiles.reduce((n, p) => n + p.qty, 0) === config.counts.consult) {
    return model.groups.filter((g) =>
      config.profiles.some((p) => p.areas.includes(g.area)));
  }
  return model.groups;
}
export function summarize(model, config, items, criterion = 'balanced') {
  const ctx = prepare(model, config, []);
  const lambda = CRITERIA[criterion].lambda;
  const state = build(ctx, items, lambda);
  const metrics = {};
  for (const type of TYPES) {
    const offset = type === 'consult' ? 0 : ctx.n;
    const scope = new Set(scopeFor(model, config, type));
    const total = [...scope].reduce((sum, g) => sum + g.cupo, 0);
    let weekly = 0, daily = 0, reached = 0, reachedDays = 0, totalDays = 0;
    model.groups.forEach((g, i) => {
      if (!scope.has(g)) return;
      const week = 1 - state.remainingWeek[offset + i];
      weekly += g.cupo * week;
      if (week > EPSILON) reached++;
      for (const day of g.days) {
        const value = 1 - state.remainingDay[(offset + i) * 5 + day];
        daily += g.cupo * value / g.days.length;
        if (value > EPSILON) reachedDays++;
        totalDays++;
      }
    });
    const assigned = items.filter((x) => x.type === type).length;
    metrics[type] = {
      assigned, requested: config.counts[type],
      pending: Math.max(0, config.counts[type] - assigned),
      weeklyIndex: total ? 100 * weekly / total : 0,
      dailyIndex: total ? 100 * daily / total : 0,
      reached, totalGroups: scope.size, reachedDays, totalDays,
      associatedCupos: total,
    };
  }
  return {score: state.score, metrics};
}
export function solve(model, config, tutors, mode = 'academic',
    criterion = 'balanced', locked = [], excluded = []) {
  const errors = [...configErrors(model, config),
    ...validatePlan(model, config, locked, tutors, mode, excluded)];
  if (errors.length) return {mode, criterion, items: locked, errors};
  const ctx = prepare(model, config, tutors, excluded);
  const lambda = CRITERIA[criterion].lambda;
  const fixed = locked.map((item) => ({...item, pinned: true}));
  let best = null;
  for (const order of ['interleaved', ['consult', 'reinforce'],
    ['reinforce', 'consult']]) {
    const initial = construct(ctx, mode, lambda, fixed, order);
    const result = improve(ctx, initial, mode, lambda);
    if (!best || betterState(result, best)) best = result;
  }
  const items = best.items.sort((a, b) => a.slot.localeCompare(b.slot) ||
    a.type.localeCompare(b.type));
  return {
    mode, criterion, items,
    errors: validatePlan(model, config, items, tutors, mode, excluded),
    ...summarize(model, config, items, criterion),
  };
}
export function solveAlternatives(model, config, tutors, mode, locked = [],
    excluded = []) {
  return Object.fromEntries(Object.keys(CRITERIA).map((criterion) =>
    [criterion, solve(model, config, tutors, mode, criterion, locked, excluded)]));
}
/** Removal-based contribution; independent of the order of construction. */
export function explain(model, config, items, item, tutors, mode, criterion,
    excluded = []) {
  const ctx = prepare(model, config, tutors, excluded);
  const lambda = CRITERIA[criterion].lambda;
  const reduced = build(ctx, items.filter((x) => itemKey(x) !== itemKey(item)),
    lambda);
  const gain = marginal(reduced, ctx.wrap(item), lambda);
  const candidates = ctx.groups.get(bucketId(item)) || [];
  const alternatives = [];
  for (const candidate of candidates) {
    if (candidate.key === itemKey(item) || !canPlace(ctx, reduced, candidate)) {
      continue;
    }
    const tutor = chooseTutor(ctx, reduced, candidate, mode, item.tutor);
    if (tutor === undefined) continue;
    alternatives.push({
      item: {...candidate.item, tutor, pinned: item['pinned']},
      gain: marginal(reduced, candidate, lambda),
    });
  }
  alternatives.sort((a, b) => b.gain - a.gain ||
    itemKey(a.item).localeCompare(itemKey(b.item)));
  const rows = evidence(model, item).map((p) => ({
    ...p, access: accessValue(model, item, p.index),
    distance: model.access[item.slot][p.index].distance,
    factor: model.access[item.slot][p.index].factor,
  }));
  return {gain, alternatives: alternatives.slice(0, 5), rows};
}

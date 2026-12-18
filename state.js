/** Versioned local state. Campus-period workspaces never share constraints. */
import {emptyConfig} from './constraints.js';
import {canonicalAreas, pairKey} from './data-model.js';

export const STORAGE_KEY = 'ciac-workspaces-v2';
const LEGACY = 'ciac-settings-v1';
export const workspaceKey = (campus, period) => JSON.stringify([campus, period]);
export const freshWorkspace = () => ({
  config: emptyConfig(), mode: 'academic', criterion: 'balanced',
  proposals: {}, excluded: {academic: [], staffed: []},
  pins: {academic: [], staffed: []}, confirmed: null,
  staleModes: [], dirty: false,
});
export const emptyState = () => ({
  version: 2, campus: 'Santiago Vitacura', period: '2027-1',
  workspaces: {}, tutors: [],
});
export function workspaceFor(state, campus, period) {
  const key = workspaceKey(campus, period);
  return state.workspaces[key] ||= freshWorkspace();
}
function migrateLegacy(old) {
  const state = emptyState();
  state.campus = old.fields?.campus || state.campus;
  state.period = old.fields?.period || state.period;
  state.tutors = Array.isArray(old.tutors) ? old.tutors : [];
  const campusKeys = new Set([...Object.keys(old.openingHours || {}),
    ...Object.keys(old.blockersByCampus || {}), state.campus]);
  for (const campus of campusKeys) {
    const workspace = workspaceFor(state, campus, state.period);
    workspace.config.opening = old.openingHours?.[campus] || {};
    workspace.config.blockers = old.blockersByCampus?.[campus] ||
      (campus === state.campus ? old.legacyBlockers || [] : []);
    const subjectKey = Object.keys(old['subjectChoices'] || {}).find((key) =>
      key.includes(campus) && key.includes(state.period));
    workspace.config.subjects = subjectKey ?
      old['subjectChoices'][subjectKey] : [];
  }
  const target = workspaceFor(state, state.campus, state.period);
  target.config.counts.consult = Math.max(0, Number(old.fields?.consult) || 0);
  target.config.counts.reinforce = Math.max(0, Number(old.fields?.reinforce) || 0);
  target.config.profiles = (old.profiles || []).filter((p) =>
    p?.id && Number.isInteger(p.qty) && p.qty > 0 && p.areas?.length)
    .map((p) => ({id: p.id, qty: p.qty, areas: canonicalAreas(p.areas)}));
  // Only explicit old reservations are preserved; pairs were not explicitly
  // enabled in the old automatic selection.
  return state;
}
export function readState(storage) {
  try {
    const previous = JSON.parse(storage.getItem(STORAGE_KEY) || 'null');
    if (previous?.version === 2 && previous.workspaces &&
        Array.isArray(previous.tutors)) return previous;
    const old = JSON.parse(storage.getItem(LEGACY) || 'null');
    if (old) return migrateLegacy(old);
  } catch {
    // A corrupt record must not prevent access to the planner.
  }
  return emptyState();
}
export function writeState(storage, state) {
  storage.setItem(STORAGE_KEY, JSON.stringify(state));
}
export function invalidateWorkspace(workspace) {
  workspace.dirty = true;
  workspace.staleModes = ['academic', 'staffed'];
  // Retain the old plan for review, marked as stale; do not silently delete it.
}
export function teamFor(state, campus, period) {
  return state.tutors.filter((t) => t.campus === campus && t.period === period);
}
export function newId() {
  return globalThis.crypto?.randomUUID?.() ||
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}
export const clone = (value) => JSON.parse(JSON.stringify(value));

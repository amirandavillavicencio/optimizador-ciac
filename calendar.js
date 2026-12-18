import {
  AREAS, AREA_SHORT, DAYS, BLOCKS, TIMES, TYPE_LABEL, blockLabel, slotLabel,
  slotParts, itemsTitle,
} from './data-model.js';
import {openSlots, isBlocked, itemKey} from './constraints.js';

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g,
  (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
    "'": '&#39;'})[c]);
export const sel = (yes) => yes ? ' selected' : '';
export const chk = (yes) => yes ? ' checked' : '';
export const dis = (yes) => yes ? ' disabled' : '';
export const areaClass = (area) => ['mat', 'fis', 'qui', 'prog'][AREAS.indexOf(area)] || 'neutral';

export function options(rows, selected) {
  const values = Array.isArray(selected) ? selected.map(String) : [String(selected)];
  return rows.map(([value, label]) =>
    `<option value="${esc(value)}"${sel(values.includes(String(value)))}>${esc(label)}</option>`).join('');
}
export function areaLabel(areas) {
  return areas.map((a) => AREA_SHORT[a] || a).join(' + ');
}
export function blockOption(block, end = false) {
  return [block, `${blockLabel(block)}${TIMES[block] ?
    ' · ' + TIMES[block][end ? 1 : 0] : ''}`];
}
export function calendarHtml(config, items, tutors, filter = 'all', editable = true) {
  const opened = new Set(openSlots(config));
  const visibleItems = items.filter((item) => filter === 'all' || item.type === filter);
  const indexes = [...opened, ...items.map((x) => x.slot)]
    .map((s) => BLOCKS.indexOf(slotParts(s)[1])).filter((i) => i >= 0);
  const rows = indexes.length ?
    BLOCKS.slice(Math.min(...indexes), Math.max(...indexes) + 1) : BLOCKS;
  const tutorName = (id) => tutors.find((t) => t.id === id)?.name || '';
  const header = `<div class="cal-corner">Bloque</div>${DAYS.map((day, i) => {
    const count = visibleItems.filter((x) => slotParts(x.slot)[0] === i).length;
    return `<div class="day-heading"><strong>${day}</strong>
      ${items.length ? `<small>${count} ${count === 1 ? 'bloque' : 'bloques'}</small>` : ''}</div>`;
  }).join('')}`;
  return `<div class="calendar-scroll"><div class="calendar" role="group" aria-label="Horario semanal">
    ${header}${rows.map((block) => {
    const time = TIMES[block]?.join(' – ');
    return `<div class="time-heading ${block === 0 ? 'lunch' : ''}">
      <strong>${blockLabel(block)}</strong>${time ? `<small>${time}</small>` : ''}</div>
      ${DAYS.map((day, d) => {
      const slot = `${d}:${block}`;
      const open = opened.has(slot);
      const current = visibleItems.filter((x) => x.slot === slot);
      const consultBlocked = isBlocked(config, 'consult', slot);
      const reinforceBlocked = isBlocked(config, 'reinforce', slot);
      const blocked = filter === 'consult' ? consultBlocked :
        filter === 'reinforce' ? reinforceBlocked : consultBlocked && reinforceBlocked;
      const partial = filter === 'all' && !blocked && (consultBlocked || reinforceBlocked);
      return `<div class="cal-cell ${open ? 'open' : 'closed'} ${blocked ? 'blocked' : ''}" 
        aria-label="${esc(slotLabel(slot))}${open ? '' : ', cerrado'}">
        ${open && blocked ? '<span class="unavailable">Bloqueado</span>' : ''}
        ${open && partial ? `<span class="partial-block" title="${consultBlocked ? 'Consultoría' : 'Reforzamiento'} bloqueado">· ${consultBlocked ? 'C' : 'R'} bloqueado</span>` : ''}
        ${current.map((item) => {
          const title = item.type === 'consult' ? areaLabel(item.areas) : item.subject;
          const tutor = tutorName(item.tutor);
          return `<button class="event ${areaClass(item.areas[0])} ${item.type === 'reinforce' ? 'reinforce-event' : ''}" 
            data-action="event" data-key="${esc(itemKey(item))}"${dis(!editable)}
            aria-label="${esc(TYPE_LABEL[item.type] + ' ' + title + ', ' + slotLabel(slot))}">
            <span class="event-title"><strong>${esc(title)}</strong>${item['pinned'] ? '<span class="pin" title="Fijado">⌑</span>' : ''}</span>
            <span class="event-meta">${esc(TYPE_LABEL[item.type])}${tutor ? ` · ${esc(tutor)}` : ''}</span>
            </button>`;
        }).join('')}
        </div>`;
    }).join('')}`;
  }).join('')}</div></div>`;
}
export function availabilityHtml(selected, busy) {
  return `<div class="calendar-scroll"><div class="availability-grid">
    <div class="cal-corner">Bloque</div>${DAYS.map((d) => `<div class="day-heading"><strong>${d.slice(0, 3)}</strong></div>`).join('')}
    ${BLOCKS.map((block) =>
    `<div class="time-heading"><strong>${blockLabel(block)}</strong></div>${DAYS.map((_, day) => {
      const slot = `${day}:${block}`;
      const active = selected.includes(slot);
      return `<button type="button" class="availability ${active ? 'selected' : ''}" 
       data-action="availability" data-slot="${slot}" aria-pressed="${active}" 
       aria-label="${esc(slotLabel(slot))}"${dis(busy.has(slot))}>${busy.has(slot) ? 'Clase' : active ? '✓' : ''}</button>`;
    }).join('')}`).join('')}</div></div>`;
}

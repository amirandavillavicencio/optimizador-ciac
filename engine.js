(function (root) {
  'use strict';
  const AREAS = ['Matemática', 'Física', 'Química', 'Programación'];
  const DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
  const BLOCKS = [1, 3, 5, 7, 0, 9, 11, 13, 15]; // 0 = almuerzo, no clase numerada.
  const slots = DAYS.flatMap((_, d) => BLOCKS.map((b) => d + ':' + b));
  const areaFor = (sig, name = '') =>
    /^MAT/i.test(sig)
      ? AREAS[0]
      : /^FIS/i.test(sig)
        ? AREAS[1]
        : /^QUI/i.test(sig)
          ? AREAS[2]
          : /^(INF|IWI)/i.test(sig) && /programaci[oó]n/i.test(name)
            ? AREAS[3]
            : null;
  const blockLabel = (b) =>
    Number(b) === 0 ? 'Almuerzo' : b + '-' + (Number(b) + 1);
  const slotLabel = (s) => {
    const [d, b] = s.split(':').map(Number);
    return DAYS[d] + ' · ' + blockLabel(b);
  };
  function parse(data, campus, period) {
    const raw = data?.horario_asignaturas?.[campus]?.Diurna?.[period];
    if (!raw || typeof raw !== 'object') {
      throw Error('No hay horarios diurnos para ese campus y período.');
    }
    const courses = [];
    const all = [];
    for (const [sig, par] of Object.entries(/** @type {!Object} */ (raw))) {
      if (!par || typeof par !== 'object') {
        continue;
      }
      const sample = Object.values(/** @type {!Object} */ (par))[0];
      if (!sample) {
        continue;
      }
      const parent =
        /[LYT]$/.test(sig) && raw[sig.slice(0, -1)] ? sig.slice(0, -1) : null;
      const course = {
        sig,
        name: sample.nombre || sig,
        area: areaFor(
          parent || sig,
          parent ? Object.values(raw[parent])[0]?.nombre : sample.nombre
        ),
        parent,
        parallels: [],
      };
      for (const [id, p] of Object.entries(/** @type {!Object} */ (par))) {
        const h = (Array.isArray(p.horario) ? p.horario : []).filter(
          (x) =>
            Number.isInteger(x['dia']) &&
            x['dia'] >= 0 &&
            x['dia'] < 5 &&
            Number.isInteger(x['bloque']) &&
            x['bloque'] >= 1 &&
            x['bloque'] <= 16
        );
        course.parallels.push({
          id: sig + '/' + id,
          parallel: id,
          cupo: Math.max(0, Number(p.cupo) || 0),
          h,
          days: new Set(h.map((x) => x['dia'])),
          busy: new Set(
            h.map(
              (x) =>
                x['dia'] +
                ':' +
                (x['bloque'] % 2 ? x['bloque'] : x['bloque'] - 1)
            )
          ),
        });
      }
      all.push(course);
      if (course.area && !parent) {
        courses.push(course);
      }
    }
    const groups = courses.flatMap((c) =>
      c.parallels
        .filter((p) => p.h.length && p.cupo > 0)
        .map((p) => ({ ...p, course: c.sig, area: c.area }))
    );
    const components = new Map(
      courses.map((c) => [c.sig, all.filter((x) => x.parent === c.sig)])
    );
    const opportunities = {};
    for (const s of slots) {
      const day = Number(s.split(':')[0]);
      opportunities[s] = groups.map((g) => {
        if (!g.days.has(day) || g.busy.has(s)) {
          return 0;
        }
        // Complementary sections are not linked in the source: penalize by seat-weighted collision share.
        let factor = 1;
        for (const c of components.get(g['course']) || []) {
          const valid = c.parallels.filter((p) => p.h.length && p.cupo > 0);
          const total = valid.reduce((n, p) => n + p.cupo, 0);
          if (total) {
            factor *=
              1 -
              valid
                .filter((p) => p.busy.has(s))
                .reduce((n, p) => n + p.cupo, 0) /
                total;
          }
        }
        return factor;
      });
    }
    const careers = [
      ...new Set(
        (data.planes_carreras || [])
          .filter((x) => x['sede'] === campus)
          .map((x) => x['nombre'])
          .filter(Boolean)
      ),
    ].sort();
    return {
      campus,
      period,
      courses,
      all,
      groups,
      opportunities,
      careers,
      date: data.metadata?.generatedAt?.iso || null,
    };
  }
  function scope(model, type, areas, subject) {
    return model.groups
      .map((g, i) => ({ g, i }))
      .filter(
        ({ g }) =>
          type === 'opening' ||
          (type === 'consult'
            ? areas.includes(g.area)
            : g['course'] === subject)
      );
  }
  function detail(model, item, covered = []) {
    const pool = scope(model, item.type, item.areas || [], item.subject);
    const day = Number(item.slot.split(':')[0]);
    const f = model.opportunities[item.slot] || [];
    const total = pool.reduce((n, { g }) => n + g.cupo, 0);
    const dayGroups = pool.filter(({ g }) => g.days.has(day));
    const daySeats = dayGroups.reduce((n, { g }) => n + g.cupo, 0);
    const free = pool.reduce((n, { g, i }) => n + g.cupo * (f[i] || 0), 0);
    const gain = pool.reduce(
      (n, { g, i }) =>
        n + g.cupo * Math.max(0, (f[i] || 0) - (covered[i] || 0)),
      0
    );
    return {
      parallels: dayGroups.length,
      seats: daySeats,
      total,
      activity: pool.length ? dayGroups.length / pool.length : 0,
      availability: daySeats ? free / daySeats : 0,
      reach: total ? gain / total : 0,
      free,
    };
  }
  function coverage(model, items, type) {
    const vals = model.groups.map(() => 0);
    for (const item of items.filter((x) => x.type === type)) {
      const f = model.opportunities[item.slot];
      if (!f) {
        continue;
      }
      for (const { i } of scope(model, type, item.areas || [], item.subject)) {
        vals[i] = Math.max(vals[i], f[i] || 0);
      }
    }
    const denom = model.groups.reduce((n, g) => n + g.cupo, 0);
    return {
      values: vals,
      pct: denom
        ? (100 * model.groups.reduce((n, g, i) => n + g.cupo * vals[i], 0)) /
          denom
        : 0,
    };
  }
  // The same parallel on different days represents distinct opportunities,
  // not distinct people. Repeated windows on one day only add their incremental availability.
  function assessment(model, item, previous = []) {
    const day = item.slot.split(':')[0];
    const weekly = coverage(model, previous, item.type).values;
    const daily = coverage(
      model,
      previous.filter((x) => x.slot.split(':')[0] === day),
      item.type
    ).values;
    const d = detail(model, item, weekly);
    const dayDetail = detail(model, item, daily);
    return {
      ...d,
      weeklyGain: d.reach * d.total,
      dailyGain: dayDetail.reach * dayDetail.total,
    };
  }
  function relevantGroups(model, config, type) {
    if (!config) return model.groups;
    if (type === 'reinforce' && config.subjects.length)
      return model.groups.filter((g) => config.subjects.includes(g['course']));
    if (
      type === 'consult' &&
      config.profiles.length &&
      config.profiles.reduce((n, p) => n + p.qty, 0) === config.counts.consult
    ) {
      return model.groups.filter((g) =>
        config.profiles.some((p) => p.areas.includes(g.area))
      );
    }
    return model.groups;
  }
  function dailyCoverage(model, items, type, config = null) {
    const relevant = new Set(relevantGroups(model, config, type));
    let total = 0;
    let reached = 0;
    for (let day = 0; day < DAYS.length; day++) {
      const values = coverage(
        model,
        items.filter((x) => Number(x.slot.split(':')[0]) === day),
        type
      ).values;
      model.groups.forEach((g, i) => {
        if (g.days.has(day) && relevant.has(g)) {
          total += g.cupo;
          reached += g.cupo * values[i];
        }
      });
    }
    return total ? (100 * reached) / total : 0;
  }
  function candidateKey(item) {
    return [
      item.type,
      item.slot,
      item.subject || (item.areas || []).join('/'),
      item.profile || '',
    ].join('|');
  }
  function candidatesFor(model, config, type) {
    const active = AREAS.filter((a) => model.groups.some((g) => g.area === a));
    const auto = active.flatMap((a, i) => [
      [a],
      ...active.slice(i + 1).map((b) => [a, b]),
    ]);
    if (type === 'consult') {
      const profiles = [
        ...config.profiles,
        ...auto.map((areas) => ({
          id: null,
          areas,
          qty: config.counts.consult,
        })),
      ];
      return profiles.flatMap((p) =>
        config.allowed.consult.map((slot) => ({
          type,
          slot,
          areas: p.areas,
          profile: p.id,
        }))
      );
    }
    return model.courses
      .filter((c) => !config.subjects.length || config.subjects.includes(c.sig))
      .flatMap((c) =>
        config.allowed.reinforce.map((slot) => ({
          type,
          slot,
          subject: c.sig,
          areas: [c.area],
        }))
      );
  }
  function validate(model, config, items, tutors, ideal = false) {
    const errors = [];
    const counts = { opening: 0, consult: 0, reinforce: 0 };
    const used = new Set();
    const open = new Set(
      items.filter((x) => x.type === 'opening').map((x) => x.slot)
    );
    if (
      config.openingSlots.some((s) => !open.has(s)) ||
      open.size !== config.openingSlots.length
    ) {
      errors.push(
        'El horario fijo del CIAC no se puede modificar en la propuesta.'
      );
    }
    for (const x of items) {
      if (!Object.hasOwn(counts, x.type)) {
        errors.push('Tipo desconocido');
        continue;
      }
      counts[x.type]++;
      if ((config.excluded || []).includes(candidateKey(x))) {
        errors.push('Recomendación descartada');
      }
      if (!config.allowed[x.type]?.includes(x.slot)) {
        errors.push('Bloque fuera del límite: ' + slotLabel(x.slot));
      }
      const key = x.type + ':' + x.slot;
      if (used.has(key)) {
        errors.push('Recurso duplicado: ' + slotLabel(x.slot));
      }
      used.add(key);
      if (x.type !== 'opening' && config.inside && !open.has(x.slot)) {
        errors.push('Fuera de apertura: ' + slotLabel(x.slot));
      }
      if (
        x.type === 'consult' &&
        (!x.areas?.length ||
          x.areas.length > 2 ||
          x.areas.some((a) => !model.courses.some((c) => c.area === a)))
      ) {
        errors.push('Disciplina sin oferta');
      }
      if (
        x.type === 'reinforce' &&
        (!model.courses.some((c) => c.sig === x.subject) ||
          (config.subjects.length && !config.subjects.includes(x.subject)))
      ) {
        errors.push('Asignatura no habilitada');
      }
      if (x.type !== 'opening' && !ideal) {
        const t = tutors.find((t) => t.id === x['tutor']);
        if (!t || !eligible(t, x)) {
          errors.push(
            'Tutor no disponible o no habilitado: ' + slotLabel(x.slot)
          );
        }
      }
    }
    for (const k of Object.keys(counts)) {
      if (counts[k] > config.counts[k]) {
        errors.push('Exceso de bloques ' + k);
      }
    }
    if (config.profiles.length) {
      const reserved = config.profiles.reduce((n, p) => n + p.qty, 0);
      const automated = items.filter(
        (x) => x.type === 'consult' && x.profile == null
      ).length;
      if (automated > config.counts.consult - reserved) {
        errors.push('Exceso de bloques automáticos; hay bloques reservados.');
      }
      for (const p of config.profiles) {
        if (
          items.filter((x) => x.type === 'consult' && x.profile === p.id)
            .length > p.qty
        ) {
          errors.push('Exceso de bloques reservados');
        }
      }
      for (const x of items.filter(
        (x) => x.type === 'consult' && x.profile != null
      )) {
        const p = config.profiles.find((p) => p.id === x.profile);
        if (
          !p ||
          p.areas.slice().sort().join() !== x.areas.slice().sort().join()
        ) {
          errors.push('Disciplina distinta de la reserva');
        }
      }
    }
    if (!ideal) {
      for (const t of tutors) {
        const a = items.filter((x) => x['tutor'] === t.id);
        if (a.length > t.max) {
          errors.push('Carga semanal excedida: ' + t.name);
        }
        for (const type of ['consult', 'reinforce']) {
          if (
            t.limits?.[type] != null &&
            a.filter((x) => x.type === type).length > t.limits[type]
          ) {
            errors.push('Carga por función excedida: ' + t.name);
          }
        }
        if (new Set(a.map((x) => x.slot)).size !== a.length) {
          errors.push('Tope de tutor: ' + t.name);
        }
        for (let d = 0; d < 5; d++) {
          const day = a.filter((x) => +x.slot.split(':')[0] === d);
          if (t.daily != null && day.length > t.daily) {
            errors.push('Carga diaria excedida: ' + t.name);
          }
          let run = 0;
          for (const b of BLOCKS) {
            if (day.some((x) => x.slot === d + ':' + b)) {
              run++;
              if (t.consecutive != null && run > t.consecutive) {
                errors.push('Carga consecutiva excedida: ' + t.name);
              }
            } else {
              run = 0;
            }
          }
        }
      }
    }
    return [...new Set(errors)];
  }
  function eligible(t, x) {
    return (
      t.slots.includes(x.slot) &&
      t.roles.includes(x.type) &&
      (x.type === 'consult'
        ? x.areas.every((a) => t.areas.includes(a))
        : t.subjects.includes(x.subject))
    );
  }
  function optimize(model, config, tutors, ideal = false, locked = []) {
    const weights = config.weights || [10, 20, 70];
    const denom = weights.reduce((a, b) => a + b, 0) || 1;
    const total = model.groups.reduce((n, g) => n + g.cupo, 0) || 1;
    const allCandidates = {
      consult: candidatesFor(model, config, 'consult'),
      reinforce: candidatesFor(model, config, 'reinforce'),
    };
    function run(order) {
      const result = [
        ...config.openingSlots.map((slot) => ({
          type: 'opening',
          slot,
          areas: [],
        })),
        ...locked.filter((x) => x.type !== 'opening').map((x) => ({ ...x })),
      ];
      const initial = validate(model, config, result, tutors, ideal);
      if (initial.length) {
        return { items: result, errors: initial };
      }
      function fill(type, profile, quantity) {
        const candidates = allCandidates[type].filter(
          (c) => type !== 'consult' || c.profile === profile
        );
        const matchesProfile = (x) =>
          x.type === type && (type !== 'consult' || x.profile === profile);
        while (result.filter(matchesProfile).length < quantity) {
          const weekly = coverage(model, result, type).values;
          const daily = DAYS.map(
            (_, day) =>
              coverage(
                model,
                result.filter((x) => Number(x.slot.split(':')[0]) === day),
                type
              ).values
          );
          let best = null;
          let value = -1;
          let bestGain = -1;
          let bestFresh = -1;
          for (const c of candidates) {
            if (result.some((x) => x.type === type && x.slot === c.slot))
              continue;
            if (
              !config.openingSlots.includes(c.slot) ||
              (config.excluded || []).includes(candidateKey(c))
            )
              continue;
            const d = detail(model, c, weekly);
            if (d.free <= 0) continue;
            const dayGain =
              detail(model, c, daily[Number(c.slot.split(':')[0])]).reach *
              d.total;
            const weekGain = d.reach * d.total;
            // Absolute seat counts use a common denominator. A second session with
            // the same opportunity on the same day cannot outrank fresh access solely
            // because its small discipline has a high relative availability.
            const gain = 0.65 * dayGain + 0.35 * weekGain;
            const score =
              (weights[0] * d.seats + weights[1] * d.free + weights[2] * gain) /
              (denom * total);
            const matches = ideal
              ? [null]
              : tutors.filter((t) => eligible(t, c));
            for (const tutor of matches) {
              const x = { ...c, tutor: tutor?.id || null };
              if (validate(model, config, [...result, x], tutors, ideal).length)
                continue;
              const fresh = weights[2] > 0 && gain > 1e-8 ? 1 : 0;
              if (
                fresh > bestFresh ||
                (fresh === bestFresh &&
                  (score > value + 1e-12 ||
                    (Math.abs(score - value) < 1e-12 && gain > bestGain)))
              ) {
                bestFresh = fresh;
                value = score;
                bestGain = gain;
                best = x;
              }
            }
          }
          if (!best) break;
          result.push(best);
        }
      }
      for (const type of order) {
        if (type === 'consult') {
          for (const p of config.profiles) fill(type, p.id, p.qty);
          fill(
            type,
            null,
            config.counts.consult -
              config.profiles.reduce((n, p) => n + p.qty, 0)
          );
        } else {
          fill(type, null, config.counts[type]);
        }
      }
      return { items: result, errors: [] };
    }
    const variants = [
      run(['reinforce', 'consult']),
      run(['consult', 'reinforce']),
    ];
    function rank(r) {
      return r.errors.length
        ? -1
        : r.items.length * 1000 +
            ['consult', 'reinforce'].reduce(
              (n, t) =>
                n +
                coverage(model, r.items, t).pct +
                dailyCoverage(model, r.items, t, config),
              0
            );
    }
    const best = variants.sort((a, b) => rank(b) - rank(a))[0];
    return {
      ...best,
      ideal,
      coverage: Object.fromEntries(
        ['opening', 'consult', 'reinforce'].map((t) => [
          t,
          coverage(model, best.items, t).pct,
        ])
      ),
      dailyCoverage: Object.fromEntries(
        ['consult', 'reinforce'].map((t) => [
          t,
          dailyCoverage(model, best.items, t, config),
        ])
      ),
      missing: Object.fromEntries(
        Object.keys(config.counts).map((t) => [
          t,
          Math.max(
            0,
            config.counts[t] - best.items.filter((x) => x.type === t).length
          ),
        ])
      ),
    };
  }
  const api = {
    AREAS,
    DAYS,
    BLOCKS,
    slots,
    blockLabel,
    slotLabel,
    parse,
    detail,
    coverage,
    assessment,
    dailyCoverage,
    relevantGroups,
    candidatesFor,
    candidateKey,
    validate,
    optimize,
    areaFor,
  };
  if (typeof module !== 'undefined') {
    module.exports = api;
  } else {
    root.CIAC = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);

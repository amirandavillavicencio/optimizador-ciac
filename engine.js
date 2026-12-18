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
  function validate(model, config, items, tutors, ideal = false) {
    const errors = [];
    const counts = { opening: 0, consult: 0, reinforce: 0 };
    const used = new Set();
    const open = new Set(
      items.filter((x) => x.type === 'opening').map((x) => x.slot)
    );
    for (const x of items) {
      if (!Object.hasOwn(counts, x.type)) {
        errors.push('Tipo desconocido');
        continue;
      }
      counts[x.type]++;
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
      for (const p of config.profiles) {
        if (
          items.filter((x) => x.type === 'consult' && x.profile === p.id)
            .length > p.qty
        ) {
          errors.push('Exceso del perfil de consultoría');
        }
      }
      for (const x of items.filter((x) => x.type === 'consult')) {
        const p = config.profiles.find((p) => p.id === x.profile);
        if (
          !p ||
          p.areas.slice().sort().join() !== x.areas.slice().sort().join()
        ) {
          errors.push('Perfil no válido');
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
    const active = AREAS.filter((a) => model.courses.some((c) => c.area === a));
    const profiles = config.profiles.length
      ? config.profiles
      : active.flatMap((a, i) => [
          { id: null, areas: [a], qty: config.counts.consult },
          ...active
            .slice(i + 1)
            .map((b) => ({
              id: null,
              areas: [a, b],
              qty: config.counts.consult,
            })),
        ]);
    const subjects = model.courses.filter(
      (c) => !config.subjects.length || config.subjects.includes(c.sig)
    );
    const weights = config.weights;
    const denom = weights.reduce((a, b) => a + b, 0) || 1;
    const allCandidates = [];
    for (const p of profiles) {
      for (const slot of config.allowed.consult) {
        allCandidates.push({
          type: 'consult',
          slot,
          areas: p.areas,
          profile: p.id,
        });
      }
    }
    for (const c of subjects) {
      for (const slot of config.allowed.reinforce) {
        allCandidates.push({
          type: 'reinforce',
          slot,
          subject: c.sig,
          areas: [c.area],
        });
      }
    }
    function run(order) {
      const result = locked.map((x) => ({ ...x }));
      const initial = validate(model, config, result, tutors, ideal);
      if (initial.length) {
        return { items: result, errors: initial };
      }
      const opening = (slot) => ({ type: 'opening', slot, areas: [] });
      const opened = () =>
        new Set(result.filter((x) => x.type === 'opening').map((x) => x.slot));
      const getScore = (x, covered) => {
        const d = detail(model, x, covered);
        const relative = model.groups.reduce((n, g) => n + g.cupo, 0);
        const reach = relative ? (d.reach * d.total) / relative : 0;
        return (
          (weights[0] * d.activity +
            weights[1] * d.availability +
            weights[2] * reach) /
          denom
        );
      };
      for (const type of order) {
        while (
          result.filter((x) => x.type === type).length < config.counts[type]
        ) {
          const covered = coverage(model, result, type).values;
          const op = opened();
          let best = null;
          let value = -1;
          const candidates =
            type === 'opening'
              ? config.allowed.opening.map(opening)
              : allCandidates.filter((c) => c.type === type);
          for (const c of candidates) {
            if (result.some((x) => x.type === type && x.slot === c.slot)) {
              continue;
            }
            const extra =
              type !== 'opening' && config.inside && !op.has(c.slot)
                ? [opening(c.slot)]
                : [];
            if (
              extra.length &&
              (!config.allowed.opening.includes(c.slot) ||
                op.size >= config.counts.opening)
            ) {
              continue;
            }
            // Do not propose activities with no same-day available capacity in the proxy.
            if (detail(model, c).free <= 0) {
              continue;
            }
            const matches =
              type === 'opening' || ideal
                ? [null]
                : tutors.filter((t) => eligible(t, c));
            for (const tutor of matches) {
              const x = { ...c, tutor: tutor?.id || null };
              if (
                validate(model, config, [...result, ...extra, x], tutors, ideal)
                  .length
              ) {
                continue;
              }
              const score = getScore(x, covered) + (extra.length ? 0 : 0.0001);
              if (score > value) {
                value = score;
                best = [...extra, x];
              }
            }
          }
          if (!best) {
            break;
          }
          result.push(...best);
        }
      }
      return { items: result, errors: [] };
    }
    const variants = [
      run(['reinforce', 'consult', 'opening']),
      run(['consult', 'reinforce', 'opening']),
      run(['opening', 'consult', 'reinforce']),
    ];
    function rank(r) {
      return r.errors.length
        ? -1
        : r.items.length * 1000 +
            ['opening', 'consult', 'reinforce'].reduce(
              (n, t) => n + coverage(model, r.items, t).pct,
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

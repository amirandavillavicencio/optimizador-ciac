const assert = require('node:assert/strict');
const fs = require('node:fs');
const E = require('./engine.js');
const file = process.argv[2];
if (!file) {
  throw Error('Ruta local al JSON académico requerida.');
}
const data = JSON.parse(fs.readFileSync(file));
for (const campus of Object.keys(data.horario_asignaturas)) {
  const m = E.parse(data, campus, '2027-1');
  assert(m.groups.length > 0);
  assert(m.courses.some((c) => c.sig === 'MAT070'));
  assert(!m.courses.some((c) => c.sig === 'MAT070T'));
  const openingSlots = [
    '0:3',
    '0:5',
    '0:7',
    '0:0',
    '1:3',
    '1:5',
    '1:7',
    '2:3',
    '2:5',
    '2:7',
  ];
  const cfg = {
    openingSlots,
    counts: { opening: 10, consult: 4, reinforce: 3 },
    allowed: Object.fromEntries(
      ['opening', 'consult', 'reinforce'].map((t) => [t, E.slots])
    ),
    inside: true,
    profiles: [],
    subjects: [],
    weights: [35, 40, 25],
  };
  cfg.allowed.opening = openingSlots;
  const a = E.optimize(m, cfg, [], true);
  assert.deepEqual(E.validate(m, cfg, a.items, [], true), []);
  assert.equal(a.items.length, 17);
  const tutor = {
    id: 'local',
    name: '',
    roles: ['consult', 'reinforce'],
    areas: E.AREAS,
    subjects: m.courses.map((c) => c.sig),
    slots: E.slots,
    max: 3,
    daily: 1,
    consecutive: 1,
    limits: { consult: 2, reinforce: 1 },
  };
  const b = E.optimize(m, cfg, [tutor], false);
  assert.deepEqual(E.validate(m, cfg, b.items, [tutor], false), []);
  assert.equal(b.items.filter((x) => x.tutor === 'local').length, 3);
  assert.equal(b.missing.consult + b.missing.reinforce, 4);
  const c = E.optimize(m, cfg, [], false);
  assert.equal(c.items.filter((x) => x.type !== 'opening').length, 0);
  const locked = a.items.filter((x) => x.type === 'consult').slice(0, 1);
  const d = E.optimize(m, cfg, [], true, locked);
  assert(
    d.items.some((x) => x.type === locked[0].type && x.slot === locked[0].slot)
  );
  for (const r of [a, b, c, d]) {
    assert.deepEqual(
      r.items.filter((x) => x.type === 'opening').map((x) => x.slot),
      openingSlots
    );
    assert(r.items.every((x) => openingSlots.includes(x.slot)));
    assert.equal(r.coverage.opening, a.coverage.opening);
    for (const x of Object.values(r.coverage)) {
      assert(x >= 0 && x <= 100.00000001);
    }
  }
  assert(
    E.validate(
      m,
      cfg,
      a.items.filter((x) => x.slot !== openingSlots[0]),
      [],
      true
    ).length > 0
  );
  // A partial reservation leaves remaining blocks to automatic recommendation.
  const reservationCfg = {
    ...cfg,
    profiles: [{ id: 'reserved', areas: ['Matemática'], qty: 1 }],
  };
  const reserved = E.optimize(m, reservationCfg, [], true);
  assert.equal(
    reserved.items.filter(
      (x) => x.type === 'consult' && x.profile === 'reserved'
    ).length,
    1
  );
  assert.equal(
    reserved.items.filter((x) => x.type === 'consult' && x.profile === null)
      .length,
    3
  );
  assert.deepEqual(E.validate(m, reservationCfg, reserved.items, [], true), []);
  const rejected = reserved.items.find(
    (x) => x.type === 'consult' && x.profile === null
  );
  const alternative = E.optimize(
    m,
    { ...reservationCfg, excluded: [E.candidateKey(rejected)] },
    [],
    true
  );
  assert(
    !alternative.items.some(
      (x) => E.candidateKey(x) === E.candidateKey(rejected)
    )
  );
  const oneDay = {
    ...cfg,
    counts: { opening: 10, consult: 1, reinforce: 0 },
    weights: [10, 20, 70],
  };
  const one = E.optimize(m, oneDay, [], true);
  assert.equal(one.items.filter((x) => x.type === 'consult').length, 1);
  // With a single block the engine must not try to open or supply all weekdays.
  assert.equal(
    new Set(
      one.items
        .filter((x) => x.type === 'consult')
        .map((x) => x.slot.split(':')[0])
    ).size,
    1
  );
  for (const x of Object.values(reserved.dailyCoverage))
    assert(x >= 0 && x <= 100.00000001);
  if (campus === 'Santiago Vitacura') {
    const week = E.slots.filter((s) => {
      const [day, b] = s.split(':').map(Number);
      return E.BLOCKS.slice(1, day < 3 ? 7 : 6).includes(b);
    });
    const fullCfg = {
      ...cfg,
      openingSlots: week,
      counts: { opening: week.length, consult: 10, reinforce: 0 },
      allowed: { opening: week, consult: week, reinforce: week },
      weights: [10, 20, 70],
    };
    const plan = E.optimize(m, fullCfg, [], true);
    const previous = [];
    assert.equal(plan.items.filter((x) => x.type === 'consult').length, 10);
    for (const item of plan.items.filter((x) => x.type === 'consult')) {
      assert(E.assessment(m, item, previous).dailyGain > 0);
      previous.push(item);
    }
  }
  console.log(
    campus,
    m.courses.length,
    'asignaturas de foco,',
    m.groups.length,
    'paralelos con horario y capacidad:',
    a.items.length,
    'bloques ideales;',
    b.items.length,
    'bloques factibles con límite de tutor.'
  );
}

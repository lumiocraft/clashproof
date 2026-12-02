const test = require('node:test');
const assert = require('node:assert');
const S = require('../src/sched.js');

const SAMPLE = `
# two courses
CS101 | Lecture | A : Mon 09:00-10:30, Wed 09:00-10:30
CS101 | Lecture | B : Tue 11:00-12:30, Thu 11:00-12:30
CS101 | Lab | L1 : Mon 10:30-12:00
CS101 | Lab | L2 : Fri 09:00-10:30
MA201 | Lecture | X : Mon 09:00-10:00
MA201 | Lecture | Y : Wed 13:00-14:00
`;

test('parseTime handles 24h, am/pm and rejects junk', () => {
  assert.strictEqual(S.parseTime('9:05'), 545);
  assert.strictEqual(S.parseTime('09:00'), 540);
  assert.strictEqual(S.parseTime('1:30pm'), 810);
  assert.strictEqual(S.parseTime('12am'), 0);
  assert.strictEqual(S.parseTime('12pm'), 720);
  assert.strictEqual(S.parseTime('25:00'), null);
  assert.strictEqual(S.parseTime('9:75'), null);
  assert.strictEqual(S.parseTime('abc'), null);
});

test('parse groups sections by course and component and reports bad lines', () => {
  const r = S.parse(SAMPLE + '\nbad line\nCS9 | Lecture | Z : Mon 10:00-09:00\nCS9 | Lecture | Q : Funday 09:00-10:00\n');
  assert.strictEqual(r.slots.length, 3);
  assert.strictEqual(r.slots.find(s => s.key === 'CS101 Lecture').options.length, 2);
  assert.strictEqual(r.errors.length, 3);
  assert.ok(r.errors.every(e => e.line > 0));
});

test('parse rejects a duplicate section name', () => {
  const r = S.parse('A | L | 1 : Mon 09:00-10:00\nA | L | 1 : Tue 09:00-10:00');
  assert.strictEqual(r.errors.length, 1);
  assert.strictEqual(r.slots[0].options.length, 1);
});

test('solve finds only conflict-free combinations', () => {
  const { slots } = S.parse(SAMPLE);
  const r = S.solve(slots, { top: 100 });
  // 2 lectures x 2 labs x 2 maths = 8; Lecture A clashes with Maths X on Monday, removing 2 combinations
  for (const s of r.schedules) {
    const has = (key, sec) => s.picks.some(p => p.key === key && p.section === sec);
    assert.ok(!(has('CS101 Lecture', 'A') && has('MA201 Lecture', 'X')));
  }
  assert.strictEqual(r.total, 6);
});

test('back-to-back is allowed with gap 0 and rejected with gap 15', () => {
  const { slots } = S.parse('A | L | 1 : Mon 09:00-10:00\nB | L | 1 : Mon 10:00-11:00');
  assert.strictEqual(S.solve(slots, { gap: 0 }).total, 1);
  assert.strictEqual(S.solve(slots, { gap: 15 }).total, 0);
});

test('blocked days, earliest and latest remove options; empty slots are named', () => {
  const { slots } = S.parse(SAMPLE);
  const r = S.solve(slots, { blockedDays: [1] }); // no Monday: leaves lecture B, lab L2, maths Y
  assert.strictEqual(r.total, 1);
  assert.deepStrictEqual(r.schedules[0].picks.map(p => p.section).sort(), ['B', 'L2', 'Y']);
  const r2 = S.solve(slots, { earliest: '09:30' }); // drops every 09:00 section: leaves B, L1, Y
  assert.strictEqual(r2.total, 1);
  assert.deepStrictEqual(r2.schedules[0].picks.map(p => p.section).sort(), ['B', 'L1', 'Y']);
  const r3 = S.solve(slots, { blockedDays: [1, 5] });
  assert.deepStrictEqual(r3.empty, ['CS101 Lab']);
  assert.strictEqual(r3.schedules.length, 0);
});

test('ranking prefers fewer days when days weight is high', () => {
  const { slots } = S.parse(`C | L | A : Mon 09:00-10:00
C | L | B : Tue 09:00-10:00
D | L | A : Mon 11:00-12:00
D | L | B : Wed 11:00-12:00`);
  const r = S.solve(slots, { weights: { days: 3, gaps: 0, late: 0, early: 0 } });
  assert.strictEqual(r.schedules[0].metrics.days, 1);
  assert.strictEqual(r.total, 4);
});

test('ranking prefers fewer gap minutes when gaps weight is high', () => {
  const { slots } = S.parse(`C | L | A : Mon 09:00-10:00
D | L | A : Mon 10:00-11:00
D | L | B : Mon 14:00-15:00`);
  const r = S.solve(slots, { weights: { days: 0, gaps: 3, late: 0, early: 0 } });
  assert.strictEqual(r.schedules[0].metrics.gapMinutes, 0);
  assert.strictEqual(r.schedules[0].picks.find(p => p.key === 'D L').section, 'A');
});

test('metrics: days, gaps, earliest start, latest end', () => {
  const m = S.metrics([{ meetings: [{ day: 1, start: 540, end: 600 }, { day: 1, start: 660, end: 720 }, { day: 3, start: 480, end: 540 }] }]);
  assert.deepStrictEqual([m.days, m.gapMinutes, m.earliestStart, m.latestEnd], [2, 60, 480, 720]);
});

test('a section that overlaps itself is dropped', () => {
  const { slots } = S.parse('A | L | 1 : Mon 09:00-10:00, Mon 09:30-10:30\nA | L | 2 : Tue 09:00-10:00');
  const r = S.solve(slots, {});
  assert.strictEqual(r.total, 1);
  assert.strictEqual(r.schedules[0].picks[0].section, '2');
});

test('enumeration is capped and flagged', () => {
  let text = '';
  for (let c = 0; c < 8; c++) for (let s = 0; s < 8; s++) text += `C${c} | L | S${s} : ${S.DAY_NAMES[(c + s) % 7].slice(0, 3)} ${String(8 + c).padStart(2, '0')}:00-${String(8 + c).padStart(2, '0')}:30\n`;
  const { slots } = S.parse(text);
  const t0 = Date.now();
  const r = S.solve(slots, {});
  assert.ok(Date.now() - t0 < 5000);
  assert.ok(r.total <= S.MAX_FOUND);
});

test('ICS: weekly rule, first date lands on the right weekday, escaped text', () => {
  const { slots } = S.parse('CS 1, intro | Lecture | A;B : Wed 09:00-10:30');
  const r = S.solve(slots, {});
  const ics = S.toICS(r.schedules[0], '2026-09-07', '2026-12-20', '20260901T000000Z'); // 7 Sep 2026 is a Monday
  assert.ok(ics.includes('DTSTART:20260909T090000'));
  assert.ok(ics.includes('RRULE:FREQ=WEEKLY;UNTIL=20261220T235959'));
  assert.ok(ics.includes('CS 1\\, intro Lecture (A\\;B)'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.throws(() => S.toICS(r.schedules[0], '2026-12-20', '2026-09-07'));
  assert.throws(() => S.toICS(r.schedules[0], '2026-01-01', '2029-01-01'));
});

test('search stops at the node budget and says so', () => {
  const { slots } = S.parse(['A', 'B', 'C'].map(c => [1, 2, 3].map(n => `${c} | L | ${n} : Mon ${8 + n}:00-${8 + n}:30`).join('\n')).join('\n'));
  const r = S.solve(slots, { maxNodes: 5 });
  assert.strictEqual(r.truncated, true);
});

test('one bad line means no results at all, only the line errors', () => {
  const r = S.solveText(SAMPLE + '\nnot a section line\n');
  assert.strictEqual(r.refused, true);
  assert.strictEqual(r.schedules.length, 0);
  assert.strictEqual(r.total, 0);
  assert.strictEqual(r.errors.length, 1);
  assert.ok(r.errors[0].line > 0);
});

test('clean input still solves through solveText', () => {
  const r = S.solveText(SAMPLE);
  assert.strictEqual(r.refused, false);
  assert.ok(r.schedules.length > 0);
});

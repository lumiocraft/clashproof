/* Lumio Clashproof core. Pure functions, no DOM, no network. Browser and Node. */
(function (root) {
  'use strict';

  var DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var MAX_SLOTS = 20, MAX_OPTIONS = 60, MAX_FOUND = 50000, MAX_NODES = 3000000;

  function parseTime(s) {
    var m = /^(\d{1,2})(?::(\d{2}))?\s*([ap]m)?$/i.exec(String(s).trim());
    if (!m) return null;
    var h = +m[1], mi = m[2] ? +m[2] : 0, ap = m[3] && m[3].toLowerCase();
    if (mi > 59) return null;
    if (ap) { if (h < 1 || h > 12) return null; if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; }
    else if (h > 23) return null;
    return h * 60 + mi;
  }
  function fmtTime(m) { var h = Math.floor(m / 60), mi = m % 60; return (h < 10 ? '0' : '') + h + ':' + (mi < 10 ? '0' : '') + mi; }
  function parseDay(s) { var i = DAYS.indexOf(String(s).trim().slice(0, 3).toLowerCase()); return i; }

  /*
   Line format (one section per line, # starts a comment):
     COURSE | Component | Section : Day HH:MM-HH:MM, Day HH:MM-HH:MM
   Example:  CS101 | Lecture | A : Mon 09:00-10:30, Wed 09:00-10:30
  */
  function parse(text) {
    var errors = [], map = {}, order = [];
    String(text || '').split(/\r?\n/).forEach(function (raw, idx) {
      var line = raw.replace(/#.*$/, '').trim();
      if (!line) return;
      var n = idx + 1;
      var parts = line.split('|');
      if (parts.length !== 3) { errors.push({ line: n, msg: 'Expected: COURSE | Component | Section : Day HH:MM-HH:MM' }); return; }
      var course = parts[0].trim(), comp = parts[1].trim();
      var rest = parts[2], ci = rest.indexOf(':');
      // the section name ends at the first colon that is followed by a day name
      var m = /^\s*([^:]+?)\s*:\s*(.+)$/.exec(rest);
      if (!m || !course || !comp) { errors.push({ line: n, msg: 'Missing course, component, section name or meetings.' }); return; }
      var meetings = [], bad = false;
      m[2].split(',').forEach(function (mt) {
        mt = mt.trim(); if (!mt) return;
        var x = /^([A-Za-z]+)\s+(.+?)\s*-\s*(.+)$/.exec(mt);
        var d = x ? parseDay(x[1]) : -1, a = x ? parseTime(x[2]) : null, b = x ? parseTime(x[3]) : null;
        if (!x || d < 0 || a === null || b === null) { errors.push({ line: n, msg: 'Cannot read meeting "' + mt + '". Use Mon 09:00-10:30.' }); bad = true; return; }
        if (b <= a) { errors.push({ line: n, msg: 'Meeting "' + mt + '" ends before it starts.' }); bad = true; return; }
        meetings.push({ day: d, start: a, end: b });
      });
      if (bad) return;
      if (!meetings.length) { errors.push({ line: n, msg: 'No meetings on this line.' }); return; }
      var key = course + ' ' + comp;
      if (!map[key]) { map[key] = { key: key, course: course, component: comp, options: [] }; order.push(key); }
      var sec = m[1].trim();
      if (map[key].options.some(function (o) { return o.section === sec; })) { errors.push({ line: n, msg: 'Section "' + sec + '" is listed twice for ' + key + '.' }); return; }
      map[key].options.push({ section: sec, meetings: meetings });
    });
    var slots = order.map(function (k) { return map[k]; });
    if (slots.length > MAX_SLOTS) errors.push({ line: 0, msg: 'Too many course components (' + slots.length + '). The limit is ' + MAX_SLOTS + '.' });
    slots.forEach(function (s) { if (s.options.length > MAX_OPTIONS) errors.push({ line: 0, msg: s.key + ' has ' + s.options.length + ' sections. The limit is ' + MAX_OPTIONS + '.' }); });
    return { slots: slots, errors: errors };
  }

  function clash(a, b, gap) {
    for (var i = 0; i < a.meetings.length; i++) for (var j = 0; j < b.meetings.length; j++) {
      var x = a.meetings[i], y = b.meetings[j];
      if (x.day === y.day && x.start < y.end + gap && y.start < x.end + gap) return true;
    }
    return false;
  }
  function selfClash(o) { // meetings inside one section must not overlap
    for (var i = 0; i < o.meetings.length; i++) for (var j = i + 1; j < o.meetings.length; j++) {
      var x = o.meetings[i], y = o.meetings[j];
      if (x.day === y.day && x.start < y.end && y.start < x.end) return true;
    }
    return false;
  }

  /*
   opts: { gap: minutes required between classes (0 = back to back allowed), blockedDays:[0-6],
           earliest:'HH:MM'|null, latest:'HH:MM'|null,
           weights:{days, gaps, late, early} each 0..3 }
   Returns { schedules:[{picks:[{key,section,meetings}], metrics, score}], total, truncated, empty:[slot keys with no usable section], filtered }
  */
  function solve(slots, opts) {
    opts = opts || {};
    var gap = opts.gap || 0;
    var blocked = {}; (opts.blockedDays || []).forEach(function (d) { blocked[d] = true; });
    var earliest = opts.earliest ? parseTime(opts.earliest) : null;
    var latest = opts.latest ? parseTime(opts.latest) : null;
    var w = Object.assign({ days: 2, gaps: 1, late: 0, early: 0 }, opts.weights || {});

    var empty = [], usable = [], filtered = 0;
    slots.forEach(function (s) {
      var ok = s.options.filter(function (o) {
        if (selfClash(o)) { filtered++; return false; }
        var good = o.meetings.every(function (m) {
          return !blocked[m.day] && (earliest === null || m.start >= earliest) && (latest === null || m.end <= latest);
        });
        if (!good) filtered++;
        return good;
      });
      if (!ok.length) empty.push(s.key); else usable.push({ key: s.key, options: ok });
    });
    if (empty.length) return { schedules: [], total: 0, truncated: false, empty: empty, filtered: filtered };

    usable.sort(function (a, b) { return a.options.length - b.options.length; });
    var found = [], chosen = [], truncated = false, nodes = 0, maxNodes = opts.maxNodes || MAX_NODES;
    (function rec(i) {
      if (truncated) return;
      if (++nodes > maxNodes) { truncated = true; return; }
      if (i === usable.length) {
        found.push(chosen.map(function (c, k) { return { key: usable[k].key, section: c.section, meetings: c.meetings }; }));
        if (found.length >= MAX_FOUND) truncated = true;
        return;
      }
      for (var k = 0; k < usable[i].options.length; k++) {
        var o = usable[i].options[k], okc = true;
        for (var j = 0; j < chosen.length; j++) if (clash(o, chosen[j], gap)) { okc = false; break; }
        if (!okc) continue;
        chosen.push(o); rec(i + 1); chosen.pop();
        if (truncated) return;
      }
    })(0);

    var scored = found.map(function (picks) {
      var m = metrics(picks);
      var score = w.days * m.days * 60 + w.gaps * m.gapMinutes + w.late * m.earlyStartPenalty + w.early * m.lateEndPenalty;
      return { picks: picks.slice().sort(function (a, b) { return a.key < b.key ? -1 : 1; }), metrics: m, score: score };
    });
    scored.sort(function (a, b) { return a.score - b.score || a.metrics.days - b.metrics.days || a.metrics.gapMinutes - b.metrics.gapMinutes; });
    return { schedules: scored.slice(0, opts.top || 5), total: found.length, truncated: truncated, empty: [], filtered: filtered, nodes: nodes };
  }

  function metrics(picks) {
    var byDay = {};
    picks.forEach(function (p) { p.meetings.forEach(function (m) { (byDay[m.day] = byDay[m.day] || []).push(m); }); });
    var days = 0, gapMinutes = 0, earlyStartPenalty = 0, lateEndPenalty = 0, first = null, last = null;
    Object.keys(byDay).forEach(function (d) {
      var ms = byDay[d].slice().sort(function (a, b) { return a.start - b.start; });
      days++;
      for (var i = 1; i < ms.length; i++) gapMinutes += Math.max(0, ms[i].start - ms[i - 1].end);
      var s = ms[0].start, e = Math.max.apply(null, ms.map(function (x) { return x.end; }));
      earlyStartPenalty += Math.max(0, 600 - s);   // minutes before 10:00
      lateEndPenalty += Math.max(0, e - 960);      // minutes after 16:00
      first = first === null ? s : Math.min(first, s); last = last === null ? e : Math.max(last, e);
    });
    return { days: days, gapMinutes: gapMinutes, earlyStartPenalty: earlyStartPenalty, lateEndPenalty: lateEndPenalty, earliestStart: first, latestEnd: last };
  }

  function icsEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,'); }
  function parseISO(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim()); if (!m) return null;
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]), d = new Date(t);
    return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? t : null;
  }
  function ymd(t) { var d = new Date(t), p = function (n) { return (n < 10 ? '0' : '') + n; }; return '' + d.getUTCFullYear() + p(d.getUTCMonth() + 1) + p(d.getUTCDate()); }
  function hhmmss(m) { var h = Math.floor(m / 60), mi = m % 60; return (h < 10 ? '0' : '') + h + (mi < 10 ? '0' : '') + mi + '00'; }

  /* Weekly recurring events from termStart to termEnd (both 'YYYY-MM-DD', inclusive), floating local time. */
  function toICS(schedule, termStart, termEnd, stamp) {
    var s = parseISO(termStart), e = parseISO(termEnd);
    if (s === null || e === null || e < s) throw new Error('Term dates must be valid, with the end on or after the start.');
    if ((e - s) / 86400000 > 400) throw new Error('Term is longer than 400 days. Check the dates.');
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lumio//Clashproof//EN', 'CALSCALE:GREGORIAN'], n = 0;
    schedule.picks.forEach(function (p) {
      p.meetings.forEach(function (m) {
        var first = s, wd = new Date(first).getUTCDay();
        first += ((m.day - wd + 7) % 7) * 86400000;
        if (first > e) return;
        n++;
        lines.push('BEGIN:VEVENT', 'UID:clashproof-' + n + '-' + ymd(first) + '@lumio', 'DTSTAMP:' + (stamp || '20260101T000000Z'),
          'DTSTART:' + ymd(first) + 'T' + hhmmss(m.start), 'DTEND:' + ymd(first) + 'T' + hhmmss(m.end),
          'RRULE:FREQ=WEEKLY;UNTIL=' + ymd(e) + 'T235959', 'SUMMARY:' + icsEscape(p.key + ' (' + p.section + ')'), 'END:VEVENT');
      });
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }

  // Refuses to solve when any input line fails to parse, so a result is never built from partial input.
  function solveText(text, opts) {
    var p = parse(text);
    if (p.errors.length) return { errors: p.errors, slots: p.slots, refused: true, schedules: [], total: 0, truncated: false, empty: [] };
    var r = solve(p.slots, opts);
    r.errors = []; r.slots = p.slots; r.refused = false;
    return r;
  }

  var api = { solveText: solveText, DAYS: DAYS, DAY_NAMES: DAY_NAMES, MAX_FOUND: MAX_FOUND, parseTime: parseTime, fmtTime: fmtTime, parse: parse, solve: solve, metrics: metrics, toICS: toICS };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Clashproof = api;
})(typeof self !== 'undefined' ? self : this);

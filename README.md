# Clashproof

Paste your course sections, get conflict-free weekly timetables ranked by what you care about, and download them as calendar files. One HTML page, no install, no server, nothing uploaded.

**1. Input.** Paste your sections, or press Load example.

![Empty page: paste sections or load the example](docs/1-input.png)

**2. Operation.** Tick Friday as a free day and set no class before 09:00. The list drops from 28 timetables to 8.

![Example loaded, Friday free and no class before 09:00](docs/2-run.png)

**3. Result.** Ranked timetables with a Download .ics button on each.

![Ranked conflict-free timetables](docs/3-result.png)

## Why this exists

Most timetable builders on GitHub are made for one university's data. Clashproof has no built-in catalogue. You type or paste the sections from your own university's timetable in a simple line format, so it works for any school. That is the only difference, and it is a modest one: you do the typing.

## Use it

1. Open `index.html` in a browser (double click, no server needed).
2. Press **Load example** to see the format, then replace it with your sections.
3. Set your rules: free days, earliest and latest class, minimum gap, and how much you care about each ranking factor.
4. Pick a term start and end date, then **Download .ics** under an option to import it into a calendar app.

### Line format

```
COURSE | Component | Section : Day HH:MM-HH:MM, Day HH:MM-HH:MM
CS101 | Lecture | A : Mon 09:00-10:30, Wed 09:00-10:30
CS101 | Lab | L1 : Mon 10:30-12:00
```

You need exactly one section from each course and component pair (for example one CS101 Lecture and one CS101 Lab). Lines starting with `#` are comments. 

## What it does

- Finds every combination with no overlapping meetings, then applies your hard rules (free days, earliest, latest, minimum gap).
- Ranks the rest by a weighted score of: fewer days, fewer gaps, starting after 10:00, finishing by 16:00. Weights 0 to 3.
- Draws the top 5 as weekly grids. Print works (browser print).
- Exports one option as `.ics` with a weekly repeat until the term end date.


## Run the tests

```
node --test
```

Needs Node 20 or newer. 15 tests cover parsing, conflicts, every rule, ranking, the search limits and the `.ics` output.

## Honest limits

- If any line fails to parse, the page shows the line errors and **no timetables at all** until every line is valid. It never solves from part of your input.
- The ranking is a simple weighted heuristic. "Best" means best by these four factors only. It does not know your professors, commute or preferences beyond them.
- It does not know prerequisites, seat availability, credit limits or any university rule. It only checks time overlaps.
- Search is capped (50,000 timetables found, or 3 million search steps). If a cap is hit the page says the best shown are the best of those checked, not necessarily the best overall. Tested: a worst-case input finishes in about one second on the author's machine.
- At most 20 course components in total and 60 sections per component (see `src/sched.js`). Larger input is rejected with a message.
- The `.ics` file uses floating local time (no timezone) and a weekly repeat. It has not been tested in real calendar apps. Holidays and exam weeks are not excluded. The term length is limited to 400 days.
- Times are 24 hour `HH:MM`. Meetings that cross midnight are not supported.
- Tested in desktop Chrome (headless) and with Node. Not tested on phones or with screen readers.
- Your last input is saved in this browser (localStorage) after a successful run. Nothing leaves your device.

## License

MIT, see `LICENSE`.

---

Made by Lumiocraft - https://github.com/lumiocraft

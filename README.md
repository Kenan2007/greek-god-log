# Greek God Log

A phone-first training log for the 2027 plan. It logs sets in the garage, keeps the daily check-in,
the weekly waist and the monthly measurements, and writes a Markdown report to paste into the coach chat.

- Static site: plain HTML, CSS and JavaScript modules. No build step, no backend, no account.
- Works offline (service worker) and installs to the home screen (web manifest).
- Data lives in IndexedDB on the device. Export a backup now and then: phone browsers can clear storage.
- Metric units. Weeks run Monday to Sunday. Week 1 is 4–10 January 2027. Local time zone.

## Run it on your computer

Needs Node 20 or newer, only for the test server and the unit tests.

```
npm start        # http://localhost:4173
npm test         # unit tests for the rules
```

Add `?nosw` to the address (`http://localhost:4173/?nosw`) to switch the service worker off while changing code.

## Deploy to GitHub Pages

1. Create an empty repository on github.com, for example `greek-god-log`. It can be private only on a paid plan; Pages on a free plan needs a public repository. Your log stays on your phone and is never uploaded. The published files do contain the plan, the 30 December baseline measurements and the goals from `js/seed.js`.
2. In this folder:
   ```
   git init -b main
   git add .
   git commit -m "Greek God Log"
   git remote add origin https://github.com/YOUR-NAME/greek-god-log.git
   git push -u origin main
   ```
3. On GitHub open the repository, then **Settings → Pages**. Under **Build and deployment** choose **Deploy from a branch**, branch **main**, folder **/ (root)**, and save.
4. After a minute the app is at `https://YOUR-NAME.github.io/greek-god-log/`.

All paths in the app are relative, so it works under that sub-folder without changes. The empty `.nojekyll` file tells Pages to serve the files as they are.

To publish a change: commit and push. The phone serves the cached copy first and fetches the new one in the background. If the app was only just opened it reloads itself with the new version; otherwise the update shows the next time you open it.

## Add it to the iPhone home screen

1. Open the address in **Safari** (it has to be Safari for the first install).
2. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
3. Open the app once from the new icon while online. From then on it starts and logs without a connection.
4. Open **Settings** in the app and tap **Export backup** every week or two. Save the file to Files or iCloud Drive.

The home-screen app and Safari keep separate storage on iOS. Log in the home-screen app only. To move data between them, or to a new phone, export a backup in one and import it in the other.

## The screens

| Screen | What it does |
|---|---|
| Today | The day's session as a short list. Only the exercise you are on is open: pre-filled from last time, a hint, a tick per set, a rest timer that starts on its own, a note. When every set is ticked and the last set is rated it closes and the next one opens; tap any row to open it yourself. The arrows and the week strip open other days; "Do a different session" moves a session to another day. |
| Check-in | Morning weight, sleep, calories and macros, creatine, tennis (minutes and feel), pain 0–3 for elbow, shoulder, knee, hamstring. Saves as you type. |
| Body | Weekly waist (three readings, the average is stored) and monthly measurements, each value against the 30 December baseline and the good / target / exceptional goals. |
| Dashboard | Every number in one place: eight key figures, the training calendar for the year, active flags, attendance, weight and waist charts, the goals for 31 December 2027, weekly sets per muscle, food, sleep and pain, and the status and history of each exercise. On a computer it spreads over two columns. |
| Report | This week, last week, this month, last month or a custom range, with a **Copy report** button. |
| Settings (gear icon) | Edit the plan and the nutrition targets, mark a deload week, export and import a backup, export all sets as CSV, erase everything. |

## The training calendar

One column per week, Monday at the top. A square is a lifting day: the brighter the green, the more of the session's sets were done (under half, half or more, every set). A green dot is tennis logged in the check-in. A red outline is a planned lifting day that passed without a session; a session moved to another day of the same week does not count as missed. Tap a day to see what was done and to open it.

"Full weeks in a row" counts finished weeks in which every planned lifting session was done. The running week never adds to the run, and breaks it only once a session in it has been missed.

## Starting fresh

Settings → Start fresh → **Erase everything** empties the log on that device and puts the built-in plan and targets back. Export a backup first if you might want the data again.

Version 1.1 (30 December 2026) also started every device with an empty log once, to clear what was entered while trying the app out. It does this by moving to a new database; it never happens again.

## Updates and stored data

The plan is stored on the device, so a rule change that touches the plan comes with a one-time upgrade. The stored data carries a version number (in the settings, so it travels with a backup). Version 1.5 (1 January 2027) raised it to 2: starting loads of 10 kg for the dumbbell exercises and for four vest exercises. A starting load is only changed where it is missing or still has the old built-in value; anything edited is kept. Sessions, check-ins, waist readings and measurements are never touched by an upgrade. An older backup is upgraded the same way when it is imported.

## The rules, as built

All of this lives in `js/logic.js` and is covered by `tests/`.

**Hints**
- Vest exercises: the vest loads in 1 kg steps. When every set last time reached the top of the rep range at or under the target RIR, the hint adds 2 kg (1 kg on the weighted pull-up) and starts at the bottom of the range. It never goes past 30 kg on the vest or past the bar limit. Otherwise "same load, beat last reps". On per-side sets the weaker side decides. A missing RIR entry does not block the increase.
- Baseline weeks, up to and including 17 January 2027: vest exercises other than the pull-up show the load-finding rule instead: "Top of the range with 4 or more reps left: add 5 kg for the next set. With 3 left: add 2 kg. Inside the range at the stated RIR: keep the weight. Under the range or form breaking down: reduce."
- Dumbbell exercises: only the 10 kg dumbbells are used. Under the top of the range the hint is "10 kg: add clean reps, beat last time." With every set at the top it is the capped hint: add reps past the range or slow the lowering. The load field stays editable.
- Only clean reps count. A set ends at the last clean rep; the session screen says so.
- RIR (reps left in reserve) can be entered after every set, not only the last one. The hints use the last RIR entered.
- "Fill in" on a hint writes the suggested load and reps into the open sets.

**Pull-up bar limit**: 7-day average morning weight + 1 kg clothes + vest load ≤ 90 kg. The maximum vest load is shown next to the weighted pull-up, rounded down to a whole kg (76.2 kg body weight gives 12 kg). When the limit blocks an increase the hint becomes: reps up to 12–15, then 3-second lowering, then 2-second pause at the top. With no weigh-in in the last 7 days it uses the last weigh-in, then the baseline.

**Stall**: no increase in load and no increase in total reps across 3 consecutive sessions of an exercise.

**Equipment flags**
- Capped: a dumbbell exercise at 10 kg at the top of its range on all sets for 2 sessions.
- Under-range: a dumbbell exercise with at least one set below the bottom of its rep range in each of its last 2 sessions. The flag reads "Below the rep range with 10 kg for 2 sessions: … Review after the baseline weeks."
- "Consider adjustable dumbbells": 2 or more capped exercises, or any exercise with the under-range flag.
- "Vest maxed": a vest exercise at 30 kg at the top of its range for 2 sessions.

**Deload**: suggested when 3 or more exercises dropped in each of their last two sessions, one week apart (the plan's "several lifts have dropped for two sessions running"). Marking a deload week in Settings halves the sets of sessions started that week, and keeps those sessions out of hints, stalls and flags.

**Weight**: 7-day rolling average and Monday-to-Sunday weekly averages. Weekly gain = (latest full week average − average two weeks earlier) ÷ 2. A week counts as full on its Sunday.

**Calorie rule**, checked in this order:
1. Before 31 January 2027: no suggestion.
2. Adherence gate: calories within 5% of that day's target on fewer than 80% of the days in the three-week gain window → "eat the plan consistently first", no change. Days without a calorie entry count as missed.
3. Waist ≥ 85.5 cm in two consecutive weeks → "cut 200 kcal".
4. Waist weekly average ≥ 85 cm → "hold calories".
5. Weekly gain under 0.10 kg → "add 100 kcal"; 0.10–0.20 → "keep"; over 0.20 → "cut 100–150 kcal".

Changing the nutrition targets in Settings takes effect from the date you pick; earlier days keep the target they had.

**Pain**: any score of 2 or more is flagged with "cut back the movements that cause it".

**Attendance**: lifting sessions with at least one completed set against the planned lifting days since 2 January 2027. Today counts as planned only once it has been trained. Tennis is reported separately.

**Report line per exercise**: load, then each set as reps @ RIR, for example "+10 kg × 15 @4, 12 @2, 11 @2", and for per-side sets "20 kg × 10/10 @2, 9/9 @1". @4 means 4 or more. A set with no RIR logged prints without "@".

**Report status per exercise**: progressed / held / regressed against the first session in the period, or against the session before the period when the period holds only one (the normal case for a weekly report). "Stalled" and "capped" override. "Regressed" and "lighter load, more reps" were added so a drop is not reported as held.

## Files

```
index.html              page shell, tab bar, rest timer, dialog
css/app.css             styles
js/app.js               routing and service worker registration
js/logic.js             all rules (pure functions)
js/report.js            Markdown report (pure)
js/seed.js              baseline, goals, targets, key dates, the plan
js/dates.js             week and date helpers
js/db.js, js/state.js   IndexedDB and in-memory state, backup
js/views/*.js           the six screens (dashboard.js is the Dashboard tab)
sw.js                   offline cache
manifest.webmanifest    install metadata
tests/                  unit tests (node --test); fixture.js builds six weeks of test data for them
tools/serve.mjs         local test server
```

When you add or rename a file, add it to the `ASSETS` list in `sw.js` and raise the `CACHE` version there.

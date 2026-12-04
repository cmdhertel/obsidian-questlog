# Questlog

Focus on one task at a time, measure where your time actually goes, keep a done list, and reflect every week — with all data stored as plain Markdown in your vault.

![Questlog Home with today's tasks, the done list and a timeline of the day](images/home.png)

Questlog is built around six principles:

1. **Only one task visible.** The Focus tab shows exactly one task: the one you are working on, or the next one in today's plan.
2. **Measure time.** A timer records how long you spend on each task. Every session lands in your calendar automatically.
3. **A done list, not a to-do list.** Home and Review show what you finished, not only what is left.
4. **Ritualised reflection.** A weekly review with charts and a few questions, saved as a note.
5. **Input over output.** A weekly hour target for quest work overall and per quest. Plan, Quests and Review compare the hours you invested against it.
6. **Vertical coherence.** Your personal vision sits on top of Home, and every quest has a *why*.

Questlog is standalone: it only writes into its own folder and never touches your daily notes or other plugins' files.

## Installation

In Obsidian, open **Settings → Community plugins → Browse**, search for **Questlog**, then install and enable it. Requires Obsidian 1.7.2 or later; works on desktop and mobile.

Manual installation: download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/cmdhertel/obsidian-questlog/releases/latest) into `<vault>/.obsidian/plugins/questlog/` and enable the plugin.

## Getting started

1. Run **Questlog: Open** from the command palette, or click the target icon in the ribbon.
2. Create a quest on **Home** or in the **Quests** tab. A name is enough.
3. Add a few tasks to today on **Home**.
4. Open **Focus** and press **Start**.

That is the whole core loop. Everything else is optional and can be switched off under **Settings → Modules** (see below).

## Modules

Questlog is a full goal system, but you only see the parts you use. **Settings → Modules** has a preset and one switch per module:

| Preset | What you see |
| --- | --- |
| **Light** | Home, Focus and Calendar. No rituals, no hour targets. |
| **Standard** | Light plus Plan, the weekly review, hour targets, habits and the four rituals. The default for new installs. |
| **Full** | Everything: also the longer reviews (month, quarter, year), stages and the story of a quest, and the vision and *why*. |

| Module | Switches |
| --- | --- |
| **Plan** | The Plan tab. |
| **Calendar** | The Calendar tab. |
| **Review** | The Review tab and its badge. |
| **Longer reviews** | Month, quarter and year in the Review tab. Needs Review. |
| **Hour targets** | Weekly hours per quest, progress bars, the week dots and the quest check-in's *shrink*. |
| **Stages and story** | Stages, the compass, the stage path and the story of a quest. With stages off, a quest lists all its open tasks. |
| **Habits** | Habits inside quests, on Home, in Plan, Focus and Calendar, and the habit consistency in Review. |
| **Vision and why** | The vision on Home and in the quarter review, and each quest's *why*. |
| **Ritual: …** | One switch per ritual (start the day, close the day, plan the week, quest check-in). The commands keep working. |

Home, Focus, the timer, the done list, quests and *Other* are always there. Switching a module off only hides it: your notes, stages, hours, habits and reviews stay as they are and come back when you switch it on again. After updating from an earlier version, everything stays on.

Some things also stay hidden until you use them, whatever the switches say: the vision line while the vision is empty, the week dots and the check-in for a quest without an hour target, the stage path for a quest without stages, and the habit section of a quest without habits.

## Privacy

Questlog works offline. It makes no network requests, collects no data, and only writes to its own folder and its plugin settings.

## Tabs

| Tab | What it does |
| --- | --- |
| **Home** | Today, quests first: one card per active quest with its stage, this week's hours, the week dots and the next step (tap the card for the rest of today's tasks), one add field, *Other* folded below, the done list, the backlog, and a timeline of today on wider panes. |
| **Plan** | **Day** or **Week** (remembered; narrow panes start with Day). Week: a board with the backlog plus one column per day. Day: the backlog right beside one day, with a strip of the week's days above it; drop a task on a day in the strip to plan it there. Drag tasks between columns, use the task menu (**Move to**, which also works on touch), or the ☀ button on a backlog task to plan it for today in one click. Unfinished tasks of past days carry over to today by themselves. The backlog has a search field and one chip per quest; both only hide rows. On a wide pane narrower than the full week, the backlog folds into a rail on the left that opens as an overlay. |
| **Calendar** | A **Week** view filled from your timer sessions, or a **Day** view: one day with a strip of the week's seven days and the day's sessions as a list next to (or under) the grid. The switch is remembered; until you pick one, narrow panes show the day and wider panes the week. Click an empty slot to add time, click a block or a list row to edit it. |
| **Focus** | One task, a large clock with an optional time box (25 / 50 / 90 min), a session note, and the next tasks of the day. |
| **Quests** | Quest cards with weekly progress, the active stages and a row of week dots; open one for its stage path or its story. Create quests; open one and use **⋯** to pause, finish, reorder or open its note. |
| **Review** | The week in numbers: quest work vs. *Other*, hours per quest against target, a per-day chart, an 8-week trend, the done list, and the weekly questions. Switch to **Month**, **Quarter** or **Year** for the same frame over a longer range, each with its own questions (see below). |

![The Plan tab with a backlog and one column per day](images/plan.png)

![The Focus tab with one task and a running clock](images/focus.png)

The layout adapts to the pane: a wide main tab, a narrow sidebar, or a phone. All controls are visible without hovering and work from the keyboard. Completing a task or discarding a running timer shows **Undo** for a few seconds. With *reduce motion* set in your system, nothing in Questlog animates.

### On a phone

- A bar at the bottom of the view holds **Start**, **Continue** and **Add**, in thumb reach. It hides while a timer runs (the Focus tab has the controls then), on the Focus tab, and while the keyboard is open.
- **Add** and **Start** open the Start box. A quest button under the field picks the quest, so you need not type `#quest`. A new task lands on today.
- Every control is at least 44 px and text fields use 16 px text, so iOS does not zoom in.
- For one tap from anywhere, add **Questlog: Start box**, **Questlog: Continue last work** or **Questlog: Add a task** to the mobile toolbar (on the phone: **Settings → Toolbar**).

## Rituals

Four short routines live on Home (each can be switched off under **Settings → Modules**). At most one of them is offered at a time, as a single line under the vision with a button and **Not now**. Nothing opens by itself, every step is optional (**Next** moves on without an answer), and a missed day or week is never counted against you.

| Ritual | Offered | What it does |
| --- | --- | --- |
| **Start the day** | Mornings, until the day is started, while some task is open | Pick the one thing that matters today from today's tasks (or one suggestion per quest with nothing planned), optionally add more, then start the timer on it or just finish. |
| **Close the day** | From 16:00 on a day with logged time; the next morning when yesterday has untracked gaps | Fill or wave off the gaps between sessions, look at what you finished, write one sentence about the day, and decide where open tasks go (tomorrow, another day, the backlog, or leave them). |
| **Plan the week** | Once this week's review is answered, or on Monday | Top-down: up to three week goals (open ones from last week can be carried over), the tasks that lead to each goal, then hours per quest for this or next week (prefilled from last time), a look at each quest's active stages, and a day for each task, goal tasks first. |
| **Quest check-in** | When an active quest with an hour target has had no time for a few full weeks (setting, default 3) | Keep, pause, shrink the weekly hours, or finish the quest, with an optional note. |

Each ritual is also a command, so you can open it at any time. **Not now** hides the line for the rest of the day (for the week planning: the week).

**Week goals.** The goals of a week show on Home above the quest cards, each with its progress (tasks done of tasks); tap one to see its open tasks or add another. Goal tasks carry a 🎯 everywhere, and the task menu can put any open task under a goal. Close the day names the goals that moved forward. The week review starts with the goals: mark each one reached, partly or missed (a suggestion comes from its tasks), and see how much of the week's time went into goal tasks. Without goals, none of this appears.

## Habits

A habit is something you do again and again for a quest: journal every day, read three days a week, run on Monday and Thursday. Habits sit next to the tasks of a quest, not among them, so they never fill up your plan or your done list.

- **Create** one from the quest's **⋯** menu (**New habit**) or the **+** of its *Habits* section. A name is enough.
- **How often**: every day, on chosen weekdays, or flexibly *N days a week* (weeks start on Monday).
- **Tracking**: *done or not*, or *time* with a daily target in minutes. A time habit is met when the day's tracked minutes reach the target, or when you mark it done.
- **Today**: tick it off, undo it, or skip a day you planned to rest. In **⋯**: log time, edit a past day, pause, resume, archive or restore. Days in the future cannot be marked.
- **Focus**: the ▶ next to a habit starts the timer on it. Its time lands in the quest like any session and counts once, in the calendar and in the hours. Stopping the timer never marks the habit done; only you do.
- **Where it shows**: the quest page has a *Habits* section; the quest cards on Home show today's habits; Plan shows each day's habits and the weekly goals of flexible habits above the board; Calendar marks habit sessions with ↻; Review has **Habit consistency** in the week, month, quarter and year.

**Consistency** is the days you did out of the days a habit asked for, never more than 100 %. A flexible habit counts per week (3 days a week asks for 3 days, a fourth day adds nothing). A skipped day was asked for and not done; that is all it means. Days while the habit or its quest was paused, before it started, or after it was archived ask for nothing. The current week counts only the days that are over, and today once you have marked it. Changing how often or the target applies from that day on; earlier days keep the rule they had.

Nothing is counted against you: there are no streaks to lose and no reminders. Opening a quest or a tab never writes to a note.

## Work and life

For a regular job next to your own quests. **Settings → Work → Separate work and life** switches it on; off, Questlog works as before and ignores every field below.

- **Work quests**: in the quest dialog, set **Area** to *Work*. Use one work quest per project of your job; everything else is *Life* (Other counts as life too). **Move to quest…** in a task's menu moves a task, with its id, into another quest.
- **The workday**: workdays (Mon–Fri), hours per workday (8) and the usual working hours (08:00–16:30). Days off and other hours are set per day in the Calendar (day view: the calendar icon; week view: right-click a day): vacation, sick, public holiday, time off in lieu, or a number of hours.
- **Home** has a switch **Work · Life · All** (remembered, never automatic). *Work* shows the work quests (this week's focus first), today's work against the day's target and when you will be done at this pace. *Life* shows your own quests (those planned for today first), Other and their hours. The hidden area is one line that switches over.
- **Gaps and the reminder** only look inside the usual working hours of a workday. Evenings and days off have no unlogged gaps.
- **Shutdown** (*Feierabend* in German) replaces *Close the day* on workdays: it is offered once the day's hours are in or the usual end has passed, covers only work, asks for an optional blocker, marks tasks planned three times or more, and switches Home to *Life*.
- **⚡ Unplanned**: one tap on Home, Focus, the phone bar or the command starts the timer on a few words (*Prod alert*). The session text starts with ⚡; Review shows the unplanned share and the list.
- **Copy standup**: Yesterday / Today / Blockers as Markdown, from the last day with work, today's plan and the blocker line. **Copy weekly status** groups the week's work by project.
- **Review**: work against the workweek, life against the life quests' hours, unplanned share, a Work · Life · Other split, hours grouped by area, the unplanned list and tasks that keep being planned again. Two more default questions, one per side.
- **Plan the week** asks for the hours of the life quests and which evenings or weekend days each life quest gets. The quests of the week goals are the week's work focus: Home puts them first.

## Commands

- **Open** and **Open <tab>**, one for each tab
- **Start box**: type to find a task or add one (`#quest` picks the quest), then start it or just add it
- **Start timer on a task…**: the same box
- **Continue last work**: starts the timer again on what you worked on last
- **Start or stop the focus timer**
- **Complete the running task**
- **Add a task**
- **Toggle zen mode**: only the task and the clock, inside the pane
- **Toggle fullscreen mode**: the same, fullscreen (desktop)
- **Start the day**, **Close the day**, **Plan the week**, **Quest check-in**
- Work mode: **Log unplanned work**, **Copy standup**, **Copy weekly status**, **Show work on Home**, **Show life on Home**

No command has a default hotkey; assign your own under **Settings → Hotkeys**.

The status bar shows the running timer; click it to open Focus.

## Data format

Everything lives in one folder (default `Questlog/`, configurable):

```
Questlog/
  Vision.md
  Quests/Write the book.md
  Other.md
  Days/2026-11-20.md
  Reviews/2026-W47.md
  Reviews/2026-11.md
  Reviews/2026-Q4.md
  Reviews/2026.md
```

**Vision** — `Vision.md` holds your vision as plain text; Home shows it on top. When you change it from Questlog, the old text moves under `## Earlier` with the day it was valid until.

```markdown
Write and teach about what I care about, and stay healthy doing it.

## Earlier
### until 2026-11-01
Finish the book this year.
```

**Quest** — frontmatter plus a task list. The task syntax is compatible with the Tasks plugin.

```markdown
---
type: quest
status: active        # active | paused | done
why: Share what I learned in ten years of teaching
weekly_hours: 5
color: "#7c6cf0"
icon: book-open
---

## Tasks
- [ ] Outline chapters 🆔 k3j9x2
- [x] Research ✅ 2026-11-19 🆔 p0a8mf
```

**Stages** — a quest can be split into stages: `###` headings under `## Stages`, each with its tasks. 🛫 is the day a stage started, 📅 an optional target date, ✅ the day it was reached. Every stage with 🛫 and without ✅ is active, so several stages can run in parallel; when none has 🛫, the first stage without ✅ is the active one. New tasks go to the first active stage, or to the stage whose field you type in. **⋯ → Start now** starts an upcoming stage next to the others, **Set aside** takes a started one back while another stays active. Reaching the last active stage starts the next one. Tasks under `## Tasks` are loose tasks. Notes without a Stages section work as before.

```markdown
## Stages
### Research 🛫 2026-10-01 ✅ 2026-10-28
- [x] Read three guides ✅ 2026-10-12 🆔 r1b2c3
### Drafting 🛫 2026-10-29 📅 2026-12-20
- [ ] Write chapter one 🆔 d4e5f6

## Tasks
- [ ] Choose a title 🆔 t7g8h9
```

On the quest page, the **Path** shows the stages as a line of nodes, the active stages open with their tasks, and the others folded. With a target date, a quiet line says how many days are left and, after a week with at least two done tasks, whether the recent pace fits. The **Story** reads the quest back week by week: stages started and reached, tasks done, session notes and the review answers that mention the quest. It is built from the notes and stores nothing.

**Other** — `Other.md` is the inbox for everything that is not quest work. Same task format, no frontmatter needed. Time spent on it counts as *Other*, not as quest work.

**Day** — the tasks planned for the day (by id) and the timer sessions, each with an optional note.

```markdown
---
type: questlog-day
date: 2026-11-20
plan: [k3j9x2]
---

## Sessions
- 09:15–10:05 Outline chapters · [[Write the book]] 🆔 k3j9x2 — first draft of part one
```

The rituals add a few optional fields: `day_started` and `day_closed` (clock times), `one_thing` (the id of the task picked in the morning), and a `## Closing line` section with the sentence from closing the day. The quest's story shows that sentence on days you worked on the quest.

```markdown
---
type: questlog-day
date: 2026-11-20
plan: [k3j9x2]
day_started: "08:40"
one_thing: k3j9x2
day_closed: "17:55"
---

## Closing line
Part one has a shape now.
```

A task belongs to the latest day it was planned for. If that day is in the past and the task is still open, it shows up today; otherwise it sits in the backlog.

**Review** — the weekly answers, plus summary fields (`hours_total`, `hours_quests`, `hours_other`, `tasks_done`, `hours_<quest>`) in the frontmatter, so you can query them with Dataview. Planning the week adds `plan_hours`, the hours you set per quest for that week; the quest cards on Home and the week dots measure that week against it and fall back to `weekly_hours` without it.

```yaml
plan_hours:
  Write the book: 6
  Spanish B2: 3
```

**Longer reviews** — month, quarter and year use the same frame as the week (hours, quest share, hours per quest against what you planned, a trend, the done tasks) and save their answers to `Reviews/2026-11.md`, `Reviews/2026-Q4.md` or `Reviews/2026.md`, with `period: month | quarter | year` and the same summary fields. Nothing opens by itself; you pick the period in the Review tab.

- **Month** lists the stages reached that month and shows last month's hours next to each quest. Its questions can be changed under **Settings → Monthly questions**, like the weekly ones.
- **Quarter** adds a vision check and a decision per quest: keep, pause or resume, finish, and the weekly hours. **Apply changes** writes them to the quest notes; the reflection is saved separately.
- **Year** shows each quest's year in one line with a link to its story, the biggest shifts between quarters, and your weekly answers to one question, grouped by month.

**Habits** — the habits of a quest live in its note, under `## Habits`, one `###` block per habit with `- Key: value` lines. They are not checkboxes, so no other plugin reads them as tasks. Lines Questlog does not know (your own notes) stay where they are.

```markdown
## Habits

### Journaling
- ID: h-k3j9x2
- Frequency: daily
- Tracking: duration
- Target minutes: 10
- Status: active
- Start date: 2026-11-01
- Created: 2026-11-01
- Description: Ten minutes before bed
- Paused: 2026-11-10 – 2026-11-14
- Until 2026-11-15: daily · binary

### Reading
- ID: h-p4m8q1
- Frequency: weekly
- Target days: 3
- Tracking: binary
- Status: active
- Start date: 2026-11-01

### Long run
- ID: h-r2d7w5
- Frequency: weekdays
- Weekdays: Mon, Thu
- Tracking: binary
- Status: paused
- Paused: 2026-11-20 –
```

`Frequency` is `daily`, `weekdays` or `weekly`; `Tracking` is `binary` or `duration`; `Status` is `active`, `paused` or `archived` (with `- Archived: <day>`). `Paused:` lines keep each pause (an open end means it still runs). `Until <day>:` lines keep earlier rules, so changing a habit does not rewrite the past. The headings and keys are read in English and German alike. A block you write by hand needs only the `###` name; without an `ID` it gets one from the name, written into the note the first time Questlog changes that habit. A quest paused or finished while it has habits keeps the span in its frontmatter as `inactive`, so its habits ask for nothing in that time even after the quest is active again.

What you did lands in the day note, one line per habit under `## Habit Log`: the habit id, `completed` or `skipped`, and the name for reading. Undoing removes the line. Time comes from the sessions: a habit session carries the habit id instead of a task id.

```markdown
## Habit Log
- h-p4m8q1 | completed | Reading
- h-r2d7w5 | skipped | Long run

## Sessions
- 07:10–07:24 Journaling · [[Write the book]] 🆔 h-k3j9x2
```

**Work and life** — all optional, and ignored with work mode off:

```yaml
# Quest
area: work              # anything else, or no field, is life

# Day note
day_off: vacation       # vacation | sick | holiday | comp
work_hours: 4           # this day's own target
blocker: Waiting for DNS access

# Week note (Reviews/2026-W49.md)
life_days:
  Spanish: [tue, thu]
hours_work: 38.2        # with the review's summary
hours_life: 4.5
hours_unplanned: 9.1
```

**Week goals** — up to three, in the week note. `tasks` are the 🆔 ids of the task lines; `status` is set in the review. Older notes may still have `work_focus: [Client portal]`; it is read as before.

```yaml
# Week note (Reviews/2026-W49.md)
week_goals:
  - text: Release workflow is live in prod
    quest: Platform Ops
    tasks: [a1b2c3, d4e5f6]
    status: reached       # reached | partly | missed
  - text: Finish chapter 4      # a goal can be just a line of text
goals: 2                 # with the review's summary
goals_reached: 1
hours_goals: 11.5
```

Unplanned sessions carry ⚡ at the start of their text, so the session line keeps its format: `- 10:46–11:20 ⚡ Prod alert · [[Platform Ops]] — PVC full`.

**Check-ins** — a quest check-in appends one line to a `## Check-ins` section of the quest note and sets `checked_in` in its frontmatter. Pause and finish change `status`, shrink changes `weekly_hours`.

```markdown
## Check-ins
- 2026-11-20 keep: still matters, the summer was full
```

You can edit any of these files by hand. Questlog picks up the changes immediately.

## Upgrading from 1.0

2.0 reads every 1.0 note as it is; nothing is converted. On the first start, the vision from the plugin settings moves into `Vision.md`. Notes only change when you act (add a task, log time, answer a review, and so on). Quest notes saved with Windows line endings (CRLF) are now read correctly, so tasks that 1.0 did not show can appear.

Going back to 1.0 works: tasks, sessions and reviews stay visible and nothing is rewritten on open. 1.0 does not know `Vision.md`, the stages, the day and week fields from the rituals, or the month, quarter and year reviews; it ignores them and leaves them in place.

## Language

The interface is in English and German and follows Obsidian's language setting. Headings written in either language are recognised.

## Development

```bash
npm install
npm run dev            # watch build
npm run check          # type check, Obsidian lint rules, unit tests
npm run build          # type check + production bundle
VAULT=/path/to/vault npm run install:vault
npm run smoke          # macOS: runs the built plugin in a separate Obsidian (see below)
```

### Smoke test

`npm run smoke` builds the plugin, generates a demo vault (three quests, six weeks of sessions, no real content) and starts its **own** Obsidian with a separate profile and debugging port, in a new folder in the system's temp directory. It drives the app over the Chrome DevTools Protocol, runs the steps in `scripts/smoke/steps.mjs` (six tabs, timer, Start box, continue, play buttons, start earlier, modals, Plan board fit, backlog search and day view, calendar day view, capture bar, phone fit at 420 and 320 px) at three sizes in English and German, and writes `report.txt` and screenshots to `.smoke/out/<run>/` (git-ignored). The exit code is non-zero if a step fails. It does not touch your vault or your Obsidian profile, and it stops only the process it started. Your own Obsidian may keep running.

Options: `-- --keep` keeps the demo vault and profile, `-- --only <text>` runs matching steps, `-- --lang en|de`, `-- --no-build`, `-- --fail-test` adds a step that fails on purpose. Environment: `OBSIDIAN_BIN` (default `/Applications/Obsidian.app/Contents/MacOS/Obsidian`), `SMOKE_PORT`, `SMOKE_DIR` (parent of the work folder, must be inside the temp directory), `SMOKE_SCALE` (screenshot pixel ratio, default 1). The demo vault alone: `node scripts/smoke/demo-vault.mjs <empty-folder>`. To add a step, append an object to `steps` in `scripts/smoke/steps.mjs`; the comment at the top of that file explains the helpers. Phone size uses Obsidian's internal mobile emulation and is only a precheck. CI does not run the smoke test.

To release, run `npm version patch|minor|major`, then `git push --follow-tags`. GitHub Actions creates a draft release with `main.js`, `manifest.json` and `styles.css`; add notes and publish it.

## Credits

Inspired by Niklas Steenfatt's Quest app. Questlog is an independent project and not affiliated with it.

## License

MIT

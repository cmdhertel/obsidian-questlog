# Questlog UI/UX audit (2.3.0 → uiux-pass)

The goal of this pass: the same app, more polished. Obsidian theme variables only. The quest colour is the only accent. Numbers are mono. Never nag. Nothing hover-only. Short, plain copy in en and de. The Markdown data format is untouched.

The screenshots come from the smoke gallery (`npm run smoke`). They are gitignored and can be rebuilt with the same command.

- **Before:** `.smoke/out/2026-11-28T07-57-53/` (2.3.0, default theme)
- **After:** `.smoke/out/2026-11-29T10-55-16/` (this branch, default theme)
- **Umbria:** `.smoke/out/2026-11-29T11-09-16/` (gallery and `uiux-decisions` at every size, en)
- **Decision checks:** `.smoke/out/2026-11-29T11-13-16/uiux-quest-head-<size>-<lang>.png`
- **README images:** `npm run smoke -- --only readme-shots --size desktop --lang en` on a fresh vault, copied to `images/`

Names follow `<step>-<size>-<lang>.png`. The sizes are desktop (1280), narrow (700) and phone (420). The `gallery-320-*` shots cover 320 px.

## Themes plan (ordered by impact for the effort)

| # | Theme | What changes | Severity |
|---|-------|--------------|----------|
| T1 | **Keyboard and screen reader** | Focus survives re-renders. Calendar blocks, quest headers and the focus picker work by keyboard. Segmented controls are toggle buttons, not fake tabs. | P1 |
| T2 | **Undo instead of fear** | Completing a task and discarding a timer show a notice with Undo. Both used to be one-way. | P1 |
| T3 | **Phone and narrow fit** | The page head stacks on narrow panes. Task rows wrap at 320 px instead of breaking letter by letter. Stat values never truncate. Boards re-seed to today on a width change. | P1 |
| T4 | **One accent** | Green "target met" is gone. Reached targets read in semibold text, so the quest colour stays the only colour. | P2 |
| T5 | **Calm defaults** | Removed: shouted uppercase labels, the near-invisible zen controls, full-height dashed empty days, a wall of moon icons on past days, and "Well done!". | P2 |
| T6 | **Fewer, clearer actions** | Quests: one head stat instead of three cards, and Edit plus a ⋯ menu instead of six icons. Rituals: Skip is gone (Next already skips), and Not now sits apart on the left. | P2 |
| T7 | **No ritual without content** | Start-day stays away while no task is open: there is nothing to pick. | P2 |
| T8 | **Motion and copy hygiene** | `prefers-reduced-motion` stops all ql animation. Bars animate in 200 ms. Copy tests check for no "!", matching placeholders in en and de, and no padded strings. | P3 |

The decisions taken with the owner before building:

- **Quests head:** one stat line.
- **Quest actions:** Edit plus a ⋯ menu.
- **Rituals:** drop Skip.
- **Empty vault:** hide start-day until a task exists.

There are no IA, module or preset changes. There is no data-model change: `RitualInput.hasOpenTasks` is a runtime input, not stored.

## Shared primitives (src/ui/components.ts)

| Where | Problem | Why it matters | Fix | Sev |
|---|---|---|---|---|
| `components.ts:145` `empty()` | Every empty state was a big icon block. Past days rendered a stack of identical moon blocks. | Empty states shouted louder than content. | `icon: null` gives a quiet one-line state (`.ql-empty.is-quiet`, styles.css:215). An optional single action is allowed. | P2 |
| `components.ts:168` `headStat()` | Home had its own copy. Quests used three stat cards. | There were two patterns for the same thing. | One shared mono head stat. | P3 |
| `components.ts:193` `keyToggle()` | `role="button"` divs ignored Enter and Space outside Home. | Keyboard users could not open sessions or quests. | Shared helper used in Home, Quests, Focus and the timeline. | P1 |
| `components.ts:204` `radioKeys()` | The Focus time-box chips were `role=radio` without arrow keys. | It broke the ARIA radio contract. | Arrow keys move and select, as native radios do. | P2 |
| `components.ts:219` `segmented()` | `role=tablist`/`tab` without tab panels. | Screen readers announced tabs that don't exist. | `role=group` with `aria-pressed` toggle buttons. | P2 |
| `components.ts:241` `liveClock()` | The clock rendered empty until the first tick (up to 1 s blank after each render). | A visible flicker on every re-render while a timer runs. | Filled at creation via `clockText` (moved to `dates.ts:121` and unit-tested). | P2 |
| `undo.ts:6` (new) | No undo anywhere. | Accidental completes and discards were silent and final. Discarding a timer loses the time. | `undoNotice()`: the message plus an Undo button, 44 px on touch, 8 s. | P1 |

## Shell (src/ui/view.ts)

| Where | Problem | Why | Fix | Sev |
|---|---|---|---|---|
| `view.ts:279` | A full re-render dropped keyboard focus to the body after every action. | Each click from the keyboard sent you back to the top. | Focus signature (tag + stable classes + label + index) restored after render. | P1 |
| `view.ts:95` | After a pane-width change, the boards kept a scroll offset from the old width. `plan-board-fit` failed (`plan-board-fit-FAILED-desktop-en.png`). | Today scrolled off-screen. | `reseedBoards`: a width change re-centres on today. The step now passes. | P1 |

## Home

| Where | Problem | Why | Fix | Sev |
|---|---|---|---|---|
| `main.ts:177` | Completing a task showed a plain notice. | No way back (T2). | `undoNotice` with `setDone(task,false)`. | P1 |
| styles.css:234 | At narrow and phone widths the head squeezed the title beside the stats (`home-cards-phone-de.png` before). | German titles wrapped mid-word. | The narrow page head stacks. | P2 |
| styles.css:334 | At 320 px, task text broke letter by letter beside the chip and buttons (`gallery-320-home-phone-*.png` before). | Unreadable on a small phone. | `.ql-list` container query: the chip and actions drop below the text. | P1 |

## Plan

| Where | Problem | Why | Fix | Sev |
|---|---|---|---|---|
| `plan.ts:158` | Every past day without tasks: a moon icon plus "Nothing done." | A week view read as a wall of empties. | Quiet line, no icon, no full stop. | P2 |
| `plan.ts:277` | An empty backlog said "backlog empty" even with no tasks at all. | Misleading on a fresh vault. | "No open tasks yet." when no open task exists. | P3 |
| `i18n plan.search` | The placeholder "Search the backlog" / "Backlog durchsuchen" was cut off at phone width. | The truncated placeholder looked broken. | "Search" / "Suchen". The full text stays as the aria-label (`plan.searchLabel`). | P3 |

## Calendar / timeline

| Where | Problem | Why | Fix | Sev |
|---|---|---|---|---|
| `timeline.ts:133` | Session blocks were click-only divs. | Not reachable by keyboard. | `role=button`, `tabindex=0`, `keyToggle`, and a focus ring (styles.css). | P1 |
| `timeline.ts:60` | The day total was shown as "2h 30m" while Plan and Review used "2.5h". | Two formats for one number. | `fmtHours` everywhere. | P3 |
| styles.css:592 | Uppercase weekday labels. | Shouted, and clashes with themes that set their own caps. | Sentence case. | P3 |
| styles.css:661 | An empty day was a full-height dashed box. | Visual noise across the week. | Transparent border and a faint line at the top. The whole stretch stays the click target, and hover/focus shows the border. | P2 |

## Focus

| Where | Problem | Why | Fix | Sev |
|---|---|---|---|---|
| `focus.ts:63` | The idle state was labelled "Paused" although nothing ran. | It suggested an interrupted session. | "Ready" / "Bereit". | P2 |
| `focus.ts:34` | "Pick a task" CTA. | Loose wording. | "Choose a task" / "Aufgabe wählen". | P3 |
| `focus.ts:67` | Time-box chips: see `radioKeys`. | | | P2 |
| `timer.ts:187` | Discard dropped the running timer for good. | Irreversible time loss. | Discard notice with Undo (restores the timer when none is running). | P1 |
| styles.css:475 | Uppercase state label. | Shouted. | Sentence case. | P3 |
| styles.css:815 | Zen controls at 35 % opacity, full only on hover. | Effectively hover-only. On dark themes (Umbria) they were nearly invisible. | 70 % always, with no hover dependency. | P1 |
| `i18n focus.allDone` | "Today's plan is done. Well done!" | Cheering is against the voice. | "Today's plan is done." | P3 |

## Quests

| Where | Problem | Why | Fix | Sev |
|---|---|---|---|---|
| `quests.ts:49` | Three stat cards: Active, Done and This week. "Active" counted active quests only, while the Active/Done switch below counted active+paused. | Two different numbers for "active". Cards pushed the list below the fold on phone. | Cards removed. The counts live in the switch, and the head carries this week's quest hours as on Home. | P2 |
| `quests.ts:155` | Detail head: Start, Edit plus up to six icon buttons (note, up, down, pause/resume/complete…). It wrapped to 2–3 rows on phone (`quest-story-phone-*.png` before). | Icon-only actions are guesswork, and complete sat one tap from Edit. | Start, Edit, and a labelled ⋯ menu (`aria-haspopup=menu`). The menu holds Open note, Move up/down, then a separator and the status changes. One row down to 320 px. | P2 |
| quest headers | Collapsible headers were mouse-only. | Not reachable by keyboard. | `keyToggle`. | P1 |

## Review

| Where | Problem | Why | Fix | Sev |
|---|---|---|---|---|
| `review.ts:130`, styles.css:78 | Weeks that met the target turned green, and so did full bars. | A second accent colour that reads as a score. | Bars stay in the quest colour. "Met" shows as semibold text. | P2 |
| styles.css:275 | Stat values with a sub ("12.5h / 20h") were cut off with an ellipsis on narrow cards. | The number that matters was hidden. | The value stays whole, and the sub wraps below. | P2 |

## Rituals

| Where | Problem | Why | Fix | Sev |
|---|---|---|---|---|
| `close-day.ts`, `plan-week.ts` | Skip and Next did the same thing, since every step is optional. | Two buttons for one choice, and a crowded footer on phone. | Skip removed (`ritual.skip` key deleted in en and de). | P2 |
| `frame.ts:36` | Not now sat between the step buttons. | Easy to hit by mistake, with no clear "leave" position. | `notNow()`: first in the DOM, pushed left (`margin-right:auto`). Back and Next/Finish stay together on the right. | P2 |
| `rituals.ts:67` | Start-day appeared in an empty vault, with nothing to pick. | A ritual without content is a nag. | Shown only when some task is open (`hasOpenTasks`, tested). | P2 |

## Motion and copy

- styles.css:1464: `prefers-reduced-motion` turns off all ql animations and transitions. Bar fills now take 200 ms (they took 300).
- `tests/copy.test.ts`: no "!" in en/de, identical `{placeholders}` in both languages, no empty or padded strings, and `clockText` behaviour.

## Dead CSS

Every `ql-*` class in styles.css is either used in `src/` or built from a template (`is-${status}`, `ql-page-${tab}`), or it is an Obsidian class (`is-phone`, `is-mobile`). Removed:

- `.ql-bar.is-full` green
- `.ql-trend-bar.is-met`
- two now-redundant `is-full` overrides
- the hover-none zen override

## Umbria

The run used the Umbria theme with `umbria-bg-ember umbria-hc-earth umbria-orn-hourglass`, through `--theme` / `--theme-classes`. The harness now calls `app.customCss.globallyEnable()`; restricted mode had silently disabled themes, so earlier "theme" shots were the default theme.

What works:

- Every colour comes from theme variables, so the warm Umbria accent replaces Obsidian purple everywhere: CTA, today markers and focus rings.
- Cards sit on the theme's secondary background, and mono numbers stay mono.
- Page titles (h2) render in Cinzel small caps. That is the theme's choice, and Questlog doesn't fight it.

What the pass fixed for Umbria:

- The zen controls were nearly invisible on the dark ember background at 35 %. They are readable now.
- The uppercase weekday and state labels doubled up with Umbria's own display caps. They are sentence case now.

Still to note:

- Nothing Umbria-specific is broken.
- The Review tab dot (the plan-week ritual) uses the accent and reads clearly.

## Open questions (not changed in this pass)

1. **Calendar block tap size on phone (P2).** A 15-minute session is a ~10 px block. It is now a button, so phone-fit exempts it with a rationale. Should a phone tap open the nearest session, or should short sessions get a minimum height?
2. **TextModal has no Cancel (P3).** It only closes with Esc or ×. Add a plain Cancel next to Save?
3. **SessionModal footer is overloaded (P3).** Delete, Split, Cancel and Save sit in one row, and wrap on phone. Move Delete/Split into a ⋯ as on the quest head?
4. **ConfirmModal has no title (P3).** Screen readers announce only the body.
5. **Colour swatches are labelled with hex (P3).** "#e0a458" is read aloud. Name them (Amber, Teal…), in en and de?
6. **Terminology (P3).** "Log work" vs "Add time" for the same action, and "Completed" vs "done" across Quests and Review. Pick one of each?
7. **Review save has no "Saved" state (P3).** The button looks the same after saving.
8. **The "Quest work vs. other" card is oversized (P3)** for two numbers on desktop. Fold it into the stat row?
9. **Home add-field arrow icons (P3).** The ↑/↓ "add to top/bottom" icons are unlabelled visually; they do have aria-labels.
10. **Focus actions on phone stack in a column (P3).** Keep them, or use a two-column grid?

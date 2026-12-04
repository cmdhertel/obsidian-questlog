// Quests: the larger goals. Stat cards, a card grid (active / completed) and a detail page per quest.
import { Menu, setIcon } from "obsidian";
import { fmtHours, weekDays } from "../../data/dates";
import { minutesByQuest, totalMinutes } from "../../data/stats";
import type { Quest, QuestStatus, Session } from "../../data/model";
import { currentStage } from "../../data/stages";
import { t } from "../../i18n";
import type { Ctx } from "../ctx";
import { QuestModal } from "../modals";
import type { ContinueTarget } from "../../data/lastwork";
import { act, addTaskField, bar, button, dayHint, empty, headStat, iconButton, keyToggle, pageHead, pill, playButton, questIcon, sectionHead, segmented, statCard, taskRow } from "../components";
import { addStageDialog, cardCompass, renderStagePath, stageSummary } from "../stagepath";
import { weekDotsView } from "../dots";
import { isOn } from "../../settings";
import { renderStory } from "../story";
import { HabitModal, habitsOn, renderHabitSection } from "../habits";

/** Sessions grouped by quest name, read once per render. */
function sessionsByQuest(all: Session[]): Map<string, Session[]> {
  const m = new Map<string, Session[]>();
  for (const s of all) {
    const list = m.get(s.quest);
    if (list) list.push(s);
    else m.set(s.quest, [s]);
  }
  return m;
}

/** Open a quest page: done quests open on their story, the others on the path. */
function openQuest(ctx: Ctx, q: Quest): void {
  ctx.state.questOpen = q.path;
  ctx.state.questView = q.status === "done" ? "story" : "path";
  ctx.rerender();
}

export function renderQuests(el: HTMLElement, ctx: Ctx): void {
  const { store, state } = ctx;
  const open = state.questOpen ? store.quests.find((q) => q.path === state.questOpen) : undefined;
  if (open) return renderDetail(el, ctx, open);
  state.questOpen = null;

  const { plugin, today } = ctx;
  const week = minutesByQuest(store.sessions(weekDays(today)));
  const sessions = sessionsByQuest(store.allSessions());
  const allTime = minutesByQuest(store.allSessions());

  // The counts live in the Active/Done switch below; the head only carries this week's quest hours (as on Home).
  const actions = pageHead(el, t("tab.quests"), t("quests.sub"));
  const weekQuest = totalMinutes(store.sessions(weekDays(today)).filter((s) => store.isQuestWork(s.quest)));
  headStat(actions.createDiv({ cls: "ql-headstats" }), fmtHours(weekQuest), t("home.week"));
  button(actions, t("quest.new"), () => new QuestModal(plugin).open(), { icon: "plus", cta: true });

  const live = store.quests.filter((q) => q.status !== "done");
  const done = store.quests.filter((q) => q.status === "done");

  segmented(
    el,
    [
      { id: "active", label: t("quests.active"), count: live.length },
      { id: "done", label: t("quests.done"), count: done.length },
    ],
    state.questsMode,
    (v) => {
      state.questsMode = v;
      ctx.rerender();
    },
  );

  const list = state.questsMode === "active" ? live : done;
  // Work mode: work quests first under their own heading, then life.
  const groups: { label?: string; icon?: string; quests: Quest[] }[] = store.workOn()
    ? [
        { label: t("area.work"), icon: "briefcase", quests: list.filter((q) => q.area === "work") },
        { label: t("area.life"), icon: "leaf", quests: list.filter((q) => q.area !== "work") },
      ].filter((g) => g.quests.length)
    : [{ quests: list }];
  let grid = el.createDiv({ cls: "ql-qgrid" });
  groups.forEach((g, i) => {
    if (g.label) {
      if (i > 0) grid = el.createDiv({ cls: "ql-qgrid" });
      const h = grid.createDiv({ cls: "ql-qgrid-head" });
      if (g.icon) setIcon(h.createSpan({ cls: "ql-qgrid-head-icon", attr: { "aria-hidden": "true" } }), g.icon);
      h.createSpan({ text: g.label });
    }
    for (const q of g.quests) card(grid, ctx, q, week.get(q.name) ?? 0, allTime.get(q.name) ?? 0, sessions.get(q.name) ?? []);
  });
  if (state.questsMode === "active") {
    const n = grid.createEl("button", { cls: "ql-qcard ql-qcard-new" });
    setIcon(n.createSpan({ cls: "ql-qcard-new-icon" }), "plus");
    n.createSpan({ text: t("quest.new") });
    n.onclick = () => new QuestModal(plugin).open();
  } else if (!list.length) {
    empty(grid, t("quests.noneDone"), "trophy");
  }
}

/** Play on a quest starts it without a task; only active quests offer it. */
function questTarget(ctx: Ctx, q: Quest): ContinueTarget {
  return ctx.store.isWorkable(q) ? { kind: "quest", quest: q } : { kind: "none" };
}

function card(parent: HTMLElement, ctx: Ctx, q: Quest, weekMin: number, allMin: number, sessions: Session[]): void {
  const c = parent.createDiv({ cls: "ql-qcard" + (q.status === "paused" ? " is-paused" : ""), attr: { role: "button", tabindex: "0" } });
  c.style.setProperty("--ql-color", q.color);
  const head = c.createDiv({ cls: "ql-qcard-head" });
  questIcon(head, q);
  const title = head.createDiv({ cls: "ql-qcard-title" });
  title.createDiv({ cls: "ql-qcard-name", text: q.name });
  if (q.status === "paused") pill(title, t("quests.paused"), { cls: "is-muted" });
  playButton(head, ctx, questTarget(ctx, q), { running: ctx.plugin.timer.isRunningForQuest(q.name), cls: "ql-qcard-play" });
  const on = ctx.plugin.settings;
  if (q.why && isOn(on, "vision")) c.createDiv({ cls: "ql-qcard-why", text: q.why });
  if (q.stages.length && isOn(on, "stages")) {
    c.createDiv({ cls: "ql-qcard-stage", text: stageSummary(q) });
    cardCompass(c, ctx, q);
  }

  const openTasks = q.tasks.filter((x) => !x.done).length;
  const foot = c.createDiv({ cls: "ql-qcard-foot" });
  if (q.status !== "done" && q.weeklyHours && isOn(on, "hours")) {
    const w = foot.createDiv({ cls: "ql-qcard-week" });
    const l = w.createDiv({ cls: "ql-qcard-week-label" });
    l.createSpan({ text: t("quests.thisWeek") });
    l.createSpan({ cls: "ql-mono", text: `${fmtHours(weekMin)} / ${q.weeklyHours}h` });
    bar(w, weekMin, q.weeklyHours * 60, q.color);
  }
  weekDotsView(foot, ctx, q, sessions);
  const meta = foot.createDiv({ cls: "ql-qcard-meta" });
  meta.createSpan({ text: t("quest.openCount", { n: openTasks }) });
  meta.createSpan({ cls: "ql-mono", text: t("quest.total", { time: fmtHours(allMin) }) });

  const openIt = () => openQuest(ctx, q);
  c.onclick = openIt;
  c.onkeydown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openIt();
    }
  };
}

function renderDetail(el: HTMLElement, ctx: Ctx, q: Quest): void {
  const { store, plugin, state, today } = ctx;
  const back = el.createDiv({ cls: "ql-back" });
  button(back, t("tab.quests"), () => {
    state.questOpen = null;
    ctx.rerender();
  }, { icon: "arrow-left", cls: "ql-btn-plain" });

  const page = el.createDiv({ cls: "ql-qdetail" });
  page.style.setProperty("--ql-color", q.color);
  const head = page.createDiv({ cls: "ql-qdetail-head" });
  questIcon(head, q, "is-large");
  const titles = head.createDiv({ cls: "ql-page-titles" });
  titles.createEl("h2", { cls: "ql-page-title", text: q.name });
  if (q.why && isOn(plugin.settings, "vision")) titles.createDiv({ cls: "ql-qcard-why", text: q.why });

  const actions = head.createDiv({ cls: "ql-page-actions" });
  playButton(actions, ctx, questTarget(ctx, q), { text: true, running: plugin.timer.isRunningForQuest(q.name), cls: "mod-cta" });
  iconButton(actions, "pencil", t("quest.edit"), () => new QuestModal(plugin, q).open());
  // The rarer actions sit in one labelled menu, so the head stays one row down to a phone.
  const next: Record<QuestStatus, [QuestStatus, string, string][]> = {
    active: [["paused", "pause", t("quest.pause")], ["done", "trophy", t("quest.complete")]],
    paused: [["active", "play", t("quest.resume")], ["done", "trophy", t("quest.complete")]],
    done: [["active", "rotate-ccw", t("quest.reopen")]],
  };
  const more = iconButton(actions, "more-horizontal", t("quest.more"), () => {
    const m = new Menu();
    m.addItem((i) => i.setTitle(t("task.openNote")).setIcon("file-text").onClick(() => void plugin.app.workspace.openLinkText(q.path, "", false)));
    // The way to a first habit; once there are habits, the section has its own add button.
    if (q.kind === "quest" && q.status !== "done" && habitsOn(ctx)) {
      m.addItem((i) => i.setTitle(t("habit.new")).setIcon("repeat").onClick(() => new HabitModal(plugin, q).open()));
    }
    if (q.status === "active") {
      m.addItem((i) => i.setTitle(t("quest.moveUp")).setIcon("arrow-up").onClick(act(() => store.moveQuest(q, -1))));
      m.addItem((i) => i.setTitle(t("quest.moveDown")).setIcon("arrow-down").onClick(act(() => store.moveQuest(q, 1))));
    }
    m.addSeparator();
    for (const [to, icon, label] of next[q.status]) m.addItem((i) => i.setTitle(label).setIcon(icon).onClick(act(() => store.updateQuest(q, { status: to }))));
    const r = more.getBoundingClientRect();
    m.showAtPosition({ x: r.left, y: r.bottom + 4 }, more.doc);
  });
  more.setAttr("aria-haspopup", "menu");

  const mine = store.allSessions().filter((s) => s.quest === q.name);
  const weekMin = totalMinutes(store.sessions(weekDays(today)).filter((s) => s.quest === q.name));
  const allMin = totalMinutes(mine);
  const doneN = q.tasks.filter((x) => x.done).length;
  const stats = page.createDiv({ cls: "ql-stats" });
  const target = isOn(plugin.settings, "hours") ? q.weeklyHours : 0;
  statCard(stats, t("quests.thisWeek"), fmtHours(weekMin), {
    icon: "timer",
    sub: target ? `/ ${target}h` : undefined,
    progress: target ? [weekMin, target * 60] : undefined,
    color: q.color,
  });
  statCard(stats, t("quest.totalTime"), fmtHours(allMin), { icon: "hourglass" });
  statCard(stats, t("quest.progress"), `${doneN}/${q.tasks.length}`, { icon: "check-circle-2", progress: [doneN, Math.max(1, q.tasks.length)], color: q.color });

  renderHabitSection(page, ctx, q);

  const stagesOn = isOn(plugin.settings, "stages");
  if (q.kind === "quest" && stagesOn) {
    segmented(
      page,
      [
        { id: "path", label: t("story.path") },
        { id: "story", label: t("story.tab") },
      ],
      state.questView,
      (v) => {
        state.questView = v;
        ctx.rerender();
      },
    ).setAttr("aria-label", t("story.view"));
    if (state.questView === "story") return renderStory(page, ctx, q, mine);
  }

  // With stages off, the stage path is hidden and every open task is listed.
  const hasStages = stagesOn && q.stages.length > 0;
  if (hasStages) renderStagePath(page, ctx, q, mine);

  // Open tasks: all of them without stages, only the loose ones with stages.
  const noCurrent = hasStages && !currentStage(q.stages);
  const openTasks = q.tasks.filter((x) => !x.done && (!hasStages || x.stageIndex === null));
  if (!hasStages || openTasks.length || (noCurrent && q.status !== "done")) {
    const tc = page.createDiv({ cls: "ql-card ql-section" });
    sectionHead(tc, hasStages ? t("stage.loose") : t("quest.tasks"), "list-checks", String(openTasks.length));
    const list = tc.createDiv({ cls: "ql-list" });
    for (const x of openTasks) {
      const day = store.scheduledDay(x, today);
      taskRow(list, ctx, x, { hint: day ? dayHint(day, today) : undefined });
    }
    if (!openTasks.length) empty(list, t("home.questEmpty"), "list-checks");
    // With a current stage, new tasks go there; the loose list has no field of its own then.
    if (q.status !== "done" && (!hasStages || noCurrent)) addTaskField(tc, ctx, { quest: q, day: null, stateKey: `quest-${q.path}` });
    if (!hasStages && stagesOn && q.kind === "quest") {
      const b = button(tc, t("stage.addFirst"), () => addStageDialog(ctx, q), { icon: "milestone", cls: "ql-btn-plain ql-stage-first" });
      b.dataset.stageFocus = `${q.path}:add`;
    }
  }

  // Done tasks (collapsible)
  const done = q.tasks.filter((x) => x.done).sort((a, b) => (b.doneDate ?? "").localeCompare(a.doneDate ?? ""));
  if (done.length) {
    const key = `done:${q.path}`;
    const isOpen = state.expanded.has(key);
    const dc = page.createDiv({ cls: "ql-card ql-section ql-collapsible" + (isOpen ? " is-open" : "") });
    const h = dc.createDiv({ cls: "ql-collapse-head", attr: { role: "button", tabindex: "0", "aria-expanded": String(isOpen) } });
    sectionHead(h, t("quest.doneTasks"), isOpen ? "chevron-down" : "chevron-right", String(done.length));
    h.onclick = () => {
      if (isOpen) state.expanded.delete(key);
      else state.expanded.add(key);
      ctx.rerender();
    };
    keyToggle(h, () => h.click());
    if (isOpen) {
      const dl = dc.createDiv({ cls: "ql-list" });
      for (const x of done) taskRow(dl, ctx, x, { compact: true });
    }
  }
}

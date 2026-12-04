// Home: today, quests first. Header, vision, the ritual slot, one card per active quest (next step and
// play), the quest add field, Other (folded), Done today, the backlog, and on wider panes a timeline.
import { fmtHours, isoWeek, parseDay, weekDays } from "../../data/dates";
import { setIcon } from "obsidian";
import { totalMinutes } from "../../data/stats";
import type { Quest, Session, Task } from "../../data/model";
import { nextTaskFor } from "../../data/home";
import { questFocusTasks } from "../../data/rituals";
import { isOn, weeklyTargetHours } from "../../settings";
import { fmtDate, t } from "../../i18n";
import type { Ctx } from "../ctx";
import { QuestModal } from "../modals";
import { DaySummaryModal } from "../daysummary";
import { act, addTaskField, bar, button, dropTarget, empty, headStat, iconButton, keyToggle, pageHead, playButton, questIcon, questName, sectionHead, taskRow } from "../components";
import { renderTimeline } from "../timeline";
import { cardCompass, stageSummary } from "../stagepath";
import { weekDotsView } from "../dots";
import { renderRitualSlot } from "../ritual";
import { renderHomeGoals } from "../weekgoals";
import { renderHabitsCompact } from "../habits";
import type { HabitFacts } from "../../data/habits";
import { SLIP_AFTER, endsAround, inArea, type Area } from "../../data/work";
import { fmtClock, fmtDuration, minutesOfDay } from "../../data/dates";
import { UnplannedModal, areaSwitch, copyStandup, dayOffLabel, homeArea, lifeQuestsOrdered, lifeWeekTarget, workQuestsOrdered, workWeekTarget } from "../work";

function toggler(ctx: Ctx, key: string): () => void {
  return () => {
    if (ctx.state.expanded.has(key)) ctx.state.expanded.delete(key);
    else ctx.state.expanded.add(key);
    ctx.rerender();
  };
}

export function renderHome(el: HTMLElement, ctx: Ctx): void {
  const { store, plugin, today, state } = ctx;
  const todayMin = totalMinutes(store.sessions([today]));
  const weekSessions = store.sessions(weekDays(today));
  const weekQuestMin = totalMinutes(weekSessions.filter((s) => store.isQuestWork(s.quest)));
  const target = weeklyTargetHours(plugin.settings, store.quests);

  // 1. Header
  const work = store.workOn();
  const mode = homeArea(plugin);
  const head = pageHead(el, fmtDate(parseDay(today), { weekday: "long", day: "numeric", month: "long" }), work ? dayOffLabel(store, today) || undefined : undefined);
  if (work) {
    areaSwitch(head, ctx);
    if (mode !== "life") {
      iconButton(head, "zap", t("unplanned.title"), () => new UnplannedModal(plugin).open(), "ql-unplanned-btn");
      iconButton(head, "clipboard-copy", t("standup.copy"), act(() => copyStandup(plugin)));
    }
  }
  const stats = head.createDiv({ cls: "ql-headstats" });
  if (!work) {
    headStat(stats, fmtHours(todayMin), t("home.today"));
    headStat(stats, target ? `${fmtHours(weekQuestMin)} / ${target}h` : fmtHours(weekQuestMin), t("home.week"));
  } else {
    workStats(stats, ctx, mode, weekSessions);
  }

  // 2. Vision
  const vision = isOn(plugin.settings, "vision") ? store.visionText() : "";
  if (vision) el.createDiv({ cls: "ql-vision", text: vision });

  // 3. Ritual line or card (#18); collapses when empty.
  renderRitualSlot(el, ctx);

  const grid = el.createDiv({ cls: "ql-home" });
  const main = grid.createDiv({ cls: "ql-home-main" });

  const planned = store.dayTasks(today, today);
  const own = new Set(store.days.get(today)?.plan ?? []);
  const hint = (x: Task) => {
    if (!x.id || own.has(x.id)) return undefined;
    const n = store.plannedCount(x.id);
    return n >= SLIP_AFTER ? t("plan.carriedTimes", { n }) : t("plan.carried");
  };
  const active = mode === "work" ? workQuestsOrdered(store, today) : mode === "life" ? lifeQuestsOrdered(store, today) : store.activeQuests();
  const slots = new Set(work ? store.lifeSlotsOn(today) : []);
  const focus = new Set(work ? store.weekFocus(isoWeek(today)) : []);
  // The area that is folded away gets one line that switches to it.
  if (mode === "work" || mode === "life") foldedArea(main, ctx, mode === "work" ? "life" : "work");
  // The week's goals above the quests: what the week is for.
  renderHomeGoals(main, ctx, mode);

  // 4. Quest cards, 5. the add field below them
  if (mode === "work" && !store.isWorkday(today)) {
    main.createDiv({ cls: "ql-area-note", text: t("home.noWorkday") });
  }
  if (!active.length) {
    const box = main.createDiv({ cls: "ql-card ql-section" });
    const area: Area | undefined = mode === "all" ? undefined : mode;
    const e = empty(box, area ? t(area === "work" ? "home.noWorkQuests" : "home.noLifeQuests") : t("home.noQuests"), "flag");
    button(e, t("quest.new"), () => new QuestModal(plugin, undefined, area).open(), { icon: "plus" });
  } else {
    const allSessions = store.allSessions();
    const cards = main.createDiv({ cls: "ql-hcards" });
    const facts = active.some((q) => q.habits.length) ? store.habitFacts() : null;
    for (const q of active) {
      const mine = allSessions.filter((s) => s.quest === q.name);
      const weekMin = totalMinutes(weekSessions.filter((s) => s.quest === q.name));
      const badge = slots.has(q.name) ? t("home.slotToday") : focus.has(q.name) ? t("home.focusWeek") : undefined;
      questCard(cards, ctx, q, planned.filter((x) => x.questPath === q.path), weekMin, mine, hint, facts, badge);
    }
    const add = main.createDiv({ cls: "ql-home-add" });
    addTaskField(add, ctx, { quests: active, day: today, positions: true, stateKey: "home-quest", placeholder: t("home.addQuestTask") });
  }

  // 6. Other, folded by default (life: not shown while Home shows only work)
  if (mode !== "work") otherSection(main, ctx, planned, hint);

  // 7. Done today
  const done = store.doneOn(today).filter((x) => {
    const q = store.questOf(x);
    return !q || inArea(q.area, mode);
  });
  const dn = main.createDiv({ cls: "ql-card ql-section ql-section-done" });
  const dnActs = sectionHead(dn, t("home.doneToday"), "check-circle-2", done.length ? String(done.length) : undefined);
  // The day's results screen; hidden until there is something to show.
  const summaryArea = mode === "all" ? undefined : mode;
  if (done.length || todayMin) iconButton(dnActs, "trophy", t("day.open"), () => new DaySummaryModal(plugin, today, summaryArea).open(), "ql-day-summary-btn");
  const dList = dn.createDiv({ cls: "ql-list" });
  if (done.length) for (const x of done) taskRow(dList, ctx, x, { showQuest: true, compact: true });
  else empty(dList, t("home.doneEmpty"), "check-circle-2");

  // 8. Backlog by quest (collapsible)
  const shown = store.workable().filter((q) => inArea(q.area, mode));
  const backlog = store.backlog().filter((x) => shown.some((q) => q.path === x.questPath));
  if (backlog.length) {
    const open = state.expanded.has("home-backlog");
    const bl = main.createDiv({ cls: "ql-card ql-section ql-collapsible" + (open ? " is-open" : "") });
    const h = bl.createDiv({ cls: "ql-collapse-head", attr: { role: "button", tabindex: "0", "aria-expanded": String(open) } });
    sectionHead(h, t("home.backlog"), open ? "chevron-down" : "chevron-right", String(backlog.length));
    h.onclick = toggler(ctx, "home-backlog");
    keyToggle(h, toggler(ctx, "home-backlog"));
    if (open) {
      const list = bl.createDiv({ cls: "ql-list" });
      dropTarget(list, ctx, null);
      for (const q of shown) {
        const tasks = backlog.filter((x) => x.questPath === q.path);
        if (!tasks.length) continue;
        const g = list.createDiv({ cls: "ql-group-head" });
        questIcon(g, q, "is-small");
        g.createSpan({ text: questName(q) });
        for (const x of tasks) taskRow(list, ctx, x, { day: null, compact: true });
      }
    }
  }

  // 9. Timeline of today: beside the lists on wide panes, below them on medium ones.
  if (ctx.width !== "narrow") {
    const aside = grid.createDiv({ cls: "ql-home-aside" });
    const card = aside.createDiv({ cls: "ql-card ql-section" });
    sectionHead(card, t("home.timeline"), "clock", fmtHours(todayMin));
    renderTimeline(card, ctx, [today], { hourPx: 40 });
  }
}

function otherSection(main: HTMLElement, ctx: Ctx, planned: Task[], hint: (x: Task) => string | undefined): void {
  const { store, state, today } = ctx;
  const otherTasks = planned.filter((x) => store.questOf(x)?.kind === "other");
  const otherOpen = state.expanded.has("home-other");
  const ot = main.createDiv({ cls: "ql-card ql-section ql-section-other ql-collapsible" + (otherOpen ? " is-open" : "") });
  const oh = ot.createDiv({
    cls: "ql-collapse-head",
    attr: { role: "button", tabindex: "0", "aria-expanded": String(otherOpen), "aria-label": t("home.otherCount", { n: otherTasks.length }) },
  });
  sectionHead(oh, t("other.name"), otherOpen ? "chevron-down" : "chevron-right", String(otherTasks.length));
  oh.onclick = toggler(ctx, "home-other");
  keyToggle(oh, toggler(ctx, "home-other"));
  dropTarget(ot, ctx, today);
  if (otherOpen) {
    const oList = ot.createDiv({ cls: "ql-list" });
    for (const x of otherTasks) taskRow(oList, ctx, x, { day: today, hint: hint(x) });
    if (!otherTasks.length) empty(oList, t("home.otherEmpty"), "inbox");
    addTaskField(ot, ctx, { quest: store.other, day: today, positions: true, placeholder: t("home.otherPlaceholder"), stateKey: "home-other" });
  }

}

/**
 * One active quest: name, play, stage, week hours, compass and dots, then the next step. Tapping the
 * summary unfolds the rest of today's tasks of the quest (`home-card:<path>`).
 */
function questCard(
  parent: HTMLElement,
  ctx: Ctx,
  q: Quest,
  todayTasks: Task[],
  weekMin: number,
  sessions: Session[],
  hint: (x: Task) => string | undefined,
  facts: HabitFacts | null,
  badge?: string,
): void {
  const { store, state, today, plugin } = ctx;
  const key = `home-card:${q.path}`;
  const open = state.expanded.has(key);
  const next = nextTaskFor(questFocusTasks(q), todayTasks);
  const rest = todayTasks.filter((x) => x !== next && !x.done);

  const c = parent.createDiv({ cls: "ql-hcard" + (open ? " is-open" : "") });
  c.style.setProperty("--ql-color", q.color);
  const toggle = toggler(ctx, key);

  const summary = c.createDiv({ cls: "ql-hcard-summary" });
  summary.onclick = toggle;
  const top = summary.createDiv({ cls: "ql-hcard-top" });
  const head = top.createDiv({
    cls: "ql-hcard-head",
    attr: { role: "button", tabindex: "0", "aria-expanded": String(open), "aria-label": t("home.cardUnfold", { quest: q.name }) },
  });
  keyToggle(head, toggle);
  questIcon(head, q);
  const title = head.createDiv({ cls: "ql-hcard-title" });
  const nameEl = title.createDiv({ cls: "ql-hcard-name", text: q.name });
  if (badge) nameEl.createSpan({ cls: "ql-hcard-badge", text: badge });
  const stages = isOn(plugin.settings, "stages") && q.stages.length > 0;
  if (stages) title.createDiv({ cls: "ql-hcard-stage", text: stageSummary(q) });
  playButton(top, ctx, { kind: "quest", quest: q }, { running: plugin.timer.isRunningForQuest(q.name), cls: "ql-hcard-play" });

  const meta = summary.createDiv({ cls: "ql-hcard-meta" });
  const weekTarget = store.weekTarget(q, isoWeek(today));
  const w = meta.createDiv({ cls: "ql-hcard-week" });
  w.createSpan({ cls: "ql-mono", text: weekTarget ? `${fmtHours(weekMin)} / ${weekTarget}h` : fmtHours(weekMin) });
  if (weekTarget) bar(w, weekMin, weekTarget * 60, q.color);
  if (stages) cardCompass(meta, ctx, q);
  weekDotsView(meta, ctx, q, sessions);
  if (!open && rest.length) meta.createDiv({ cls: "ql-hcard-more", text: t("home.moreToday", { n: rest.length }) });

  const body = c.createDiv({ cls: "ql-list ql-hcard-next" });
  if (next) {
    const day = todayTasks.includes(next) ? today : store.scheduledDay(next, today);
    taskRow(body, ctx, next, { showQuest: false, day, hint: todayTasks.includes(next) ? hint(next) : undefined });
  } else {
    const none = body.createDiv({ cls: "ql-hcard-none" });
    none.createSpan({ text: t("home.nothingPlanned") });
    playButton(none, ctx, { kind: "quest", quest: q }, { text: true, running: plugin.timer.isRunningForQuest(q.name) });
  }
  if (open) for (const x of rest) taskRow(body, ctx, x, { showQuest: false, day: today, hint: hint(x) });
  if (facts) renderHabitsCompact(c, ctx, q, facts);
  dropTarget(c, ctx, today);
}

/** Header numbers in work mode: today's work against its target and the expected end, or life time; both weeks. */
function workStats(stats: HTMLElement, ctx: Ctx, mode: "all" | Area, weekSessions: Session[]): void {
  const { store, today } = ctx;
  const week = weekDays(today);
  const minOf = (list: Session[], area: Area) => totalMinutes(list.filter((s) => store.areaOf(s.quest) === area));
  const todaySessions = store.sessions([today]);
  const workToday = minOf(todaySessions, "work");
  const target = store.dayTarget(today);
  const workWeek = minOf(weekSessions, "work");
  const workTarget = workWeekTarget(store, week);
  // Life counts Other too: everything that is not the job.
  const lifeWeek = totalMinutes(weekSessions) - workWeek;
  const lifeTarget = lifeWeekTarget(store, isoWeek(today));
  const of = (min: number, targetMin: number) => (targetMin ? `${fmtHours(min)} / ${fmtHours(targetMin)}` : fmtHours(min));
  if (mode !== "life") {
    if (target) {
      headStat(stats, `${fmtDuration(workToday)} / ${fmtDuration(target)}`, t("home.workToday"));
      const closed = store.days.get(today)?.dayClosed != null;
      const end = closed ? null : endsAround(minutesOfDay(new Date()), target, workToday + runningWork(ctx));
      if (workToday >= target) headStat(stats, "✓", t("home.workReached"));
      else if (end !== null && workToday > 0) headStat(stats, `~${fmtClock(end)}`, t("home.endsAround"));
    }
    headStat(stats, of(workWeek, workTarget), t("home.workWeek"));
  }
  if (mode !== "work") {
    if (mode === "life") headStat(stats, fmtHours(totalMinutes(todaySessions) - workToday), t("home.lifeToday"));
    headStat(stats, of(lifeWeek, lifeTarget * 60), t("home.lifeWeek"));
  }
}

/** Minutes of a work timer that runs right now, for the expected end of the day. */
function runningWork(ctx: Ctx): number {
  const c = ctx.plugin.settings.timer;
  if (!c || ctx.store.areaOf(c.quest) !== "work") return 0;
  return Math.max(0, Math.floor((Date.now() - Math.max(c.start, parseDay(ctx.today).getTime())) / 60_000));
}

/** One line for the area Home does not show; tapping it switches over. */
function foldedArea(main: HTMLElement, ctx: Ctx, area: Area): void {
  const { store, plugin, today } = ctx;
  const quests = store.activeIn(area);
  let text: string;
  if (area === "work") {
    const min = totalMinutes(store.workSessions([today]));
    const target = store.dayTarget(today);
    const off = dayOffLabel(store, today);
    if (off) text = t("home.foldWorkOff", { off });
    else if (store.days.get(today)?.dayClosed != null && min) text = t("home.foldWorkDone", { time: fmtDuration(min) });
    else if (target) text = t("home.foldWork", { time: fmtDuration(min), target: fmtDuration(target) });
    else text = t("home.foldWorkFree", { n: quests.length });
  } else {
    const slots = store.lifeSlotsOn(today);
    text = slots.length ? t("home.foldLifeSlots", { quests: slots.join(", ") }) : t("home.foldLife", { n: quests.length });
  }
  const line = main.createEl("button", { cls: "ql-area-fold", attr: { "aria-label": `${text}. ${t("area.show", { area: t(`area.${area}`) })}` } });
  setIcon(line.createSpan({ cls: "ql-area-fold-icon", attr: { "aria-hidden": "true" } }), area === "work" ? "briefcase" : "leaf");
  line.createSpan({ cls: "ql-area-fold-text", text });
  setIcon(line.createSpan({ cls: "ql-area-fold-go", attr: { "aria-hidden": "true" } }), "chevron-right");
  line.onclick = () => {
    plugin.settings.homeArea = area;
    void plugin.saveSettings();
    plugin.refreshViews();
  };
}

// Review: the weekly ritual. Where did the time go (quest work vs. other, per quest vs. target, per day, 8-week trend),
// what got done, and the weekly questions — saved into a review note with a numeric summary in the frontmatter.
// Month, quarter and year (#23) share the frame and live in review-periods.ts.
import { addDays, fmtDuration, fmtHours, isoWeek, parseDay, weekDays } from "../../data/dates";
import { minutesByQuest, totalMinutes } from "../../data/stats";
import type { Quest, Session } from "../../data/model";
import { OTHER_COLOR } from "../../data/store";
import { isOn, weeklyQuestions, weeklyTargetHours } from "../../settings";
import { fmtDate, t, weekdayShort } from "../../i18n";
import type { Ctx } from "../ctx";
import { renderHabitReview } from "../habits";
import { bar, button, dot, empty, iconButton, pageHead, questName, sectionHead, statCard } from "../components";
import { doneList, legendItem, questions, round1, splitCard, summaryOf } from "./review-shared";
import { setIcon } from "obsidian";
import { SLIP_AFTER, isUnplanned, splitMinutes, stripUnplanned } from "../../data/work";
import { lifeWeekTarget, unplannedSessions, workWeekTarget, copyWeeklyStatus } from "../work";
import { act, taskRow } from "../components";
import { periodSwitch, renderPeriod } from "./review-periods";
import { goalSummary, renderGoalReview } from "../weekgoals";

export function renderReview(el: HTMLElement, ctx: Ctx): void {
  const p = ctx.state.reviewPeriod;
  if (p === "week") renderWeek(el, ctx);
  else renderPeriod(el, ctx, p);
}

export function renderWeek(el: HTMLElement, ctx: Ctx): void {
  const { store, plugin, state, today } = ctx;
  const days = weekDays(state.reviewDay);
  const week = isoWeek(days[0]!);
  const sessions = store.sessions(days);
  const total = totalMinutes(sessions);
  const questMin = totalMinutes(sessions.filter((s) => store.isQuestWork(s.quest)));
  const otherMin = total - questMin;
  const done = days.flatMap((d) => store.doneOn(d));
  const target = weeklyTargetHours(plugin.settings, store.quests);
  const activeDays = days.filter((d) => d <= today && sessions.some((s) => s.day === d)).length;

  const range = `${fmtDate(parseDay(days[0]!), { day: "numeric", month: "short" })} – ${fmtDate(parseDay(days[6]!), { day: "numeric", month: "short" })}`;
  const actions = pageHead(el, t("review.title"), `${t("common.week")} ${week.replace(/^\d{4}-W0?/, "")} · ${range}`);
  periodSwitch(actions, ctx);
  const nav = actions.createDiv({ cls: "ql-navgroup" });
  iconButton(nav, "chevron-left", t("nav.prevWeek"), () => {
    state.reviewDay = addDays(state.reviewDay, -7);
    ctx.rerender();
  });
  button(nav, t("review.thisWeek"), () => {
    state.reviewDay = today;
    ctx.rerender();
  }, { cls: days.includes(today) ? "is-current" : "" });
  iconButton(nav, "chevron-right", t("nav.nextWeek"), () => {
    state.reviewDay = addDays(state.reviewDay, 7);
    ctx.rerender();
  });

  // Stat cards
  const stats = el.createDiv({ cls: "ql-stats" });
  const work = store.workOn();
  const split = splitMinutes(sessions, (q) => store.areaOf(q));
  const unplannedMin = totalMinutes(unplannedSessions(store, days));
  if (work) {
    const workTarget = workWeekTarget(store, days);
    const lifeTarget = lifeWeekTarget(store, week) * 60;
    statCard(stats, t("review.workHours"), fmtHours(split.work), {
      icon: "briefcase",
      sub: workTarget ? `/ ${fmtHours(workTarget)}` : undefined,
      progress: workTarget ? [split.work, workTarget] : undefined,
    });
    statCard(stats, t("review.lifeHours"), fmtHours(split.life + split.other), {
      icon: "leaf",
      sub: lifeTarget ? `/ ${fmtHours(lifeTarget)}` : undefined,
      progress: lifeTarget ? [split.life + split.other, lifeTarget] : undefined,
    });
    statCard(stats, t("review.unplanned"), split.work ? `${Math.round((unplannedMin / split.work) * 100)}%` : "–", {
      icon: "zap",
      sub: unplannedMin ? fmtHours(unplannedMin) : undefined,
    });
  } else {
  statCard(stats, t("review.questHours"), fmtHours(questMin), {
    icon: "target",
    sub: target ? `/ ${target}h` : undefined,
    progress: target ? [questMin, target * 60] : undefined,
  });
  statCard(stats, t("review.dailyAvg"), fmtHours(activeDays ? Math.round(total / activeDays) : 0), {
    icon: "calendar-days",
    sub: t("review.activeDays", { n: activeDays }),
  });
  statCard(stats, t("review.questShare"), total ? `${Math.round((questMin / total) * 100)}%` : "–", {
    icon: "pie-chart",
    sub: total ? t("review.otherShare", { h: fmtHours(otherMin) }) : undefined,
  });
  }
  statCard(stats, t("review.tasksDone"), String(done.length), { icon: "check-circle-2" });

  // Week goals first: did the week bring what it was planned for?
  renderGoalReview(el, ctx, week, sessions);

  const grid = el.createDiv({ cls: "ql-review" });

  // Quest work vs. other (work mode: work, life and other)
  if (work) areaSplitCard(grid, split);
  else splitCard(grid, total, questMin, otherMin);

  // Hours by quest vs. targets
  const byQuest = minutesByQuest(sessions);
  const ic = grid.createDiv({ cls: "ql-card ql-section" });
  sectionHead(ic, t("review.input"), "gauge");
  const quests: Quest[] = store.quests.filter((q) => q.status === "active" || byQuest.has(q.name));
  const orphan = [...byQuest.keys()].filter((name) => !store.quest(name));
  if (!quests.length && !orphan.length && !otherMin) empty(ic, t("review.noTime"), "timer");
  const rows = ic.createDiv({ cls: "ql-input-grid" });
  const maxMin = Math.max(60, ...byQuest.values());
  const row = (name: string, color: string, min: number, targetMin: number) => {
    const r = rows.createDiv({ cls: "ql-input-row" });
    const n = r.createDiv({ cls: "ql-input-name" });
    dot(n, color);
    n.createSpan({ text: name });
    bar(r, min, targetMin || maxMin, color);
    r.createSpan({ cls: "ql-mono ql-small", text: targetMin ? `${fmtHours(min)} / ${targetMin / 60}h` : fmtHours(min) });
    const pct = targetMin ? Math.round((min / targetMin) * 100) : null;
    r.createSpan({ cls: "ql-small " + (pct === null ? "ql-muted" : pct >= 100 ? "ql-good" : "ql-muted"), text: pct === null ? "" : `${pct}%` });
  };
  const hours = isOn(ctx.plugin.settings, "hours");
  const groupHead = (label: string, icon: string) => {
    const h = rows.createDiv({ cls: "ql-input-group" });
    setIcon(h.createSpan({ cls: "ql-input-group-icon", attr: { "aria-hidden": "true" } }), icon);
    h.createSpan({ text: label });
  };
  const ordered = work ? [...quests.filter((q) => q.area === "work"), ...quests.filter((q) => q.area !== "work")] : quests;
  let lastArea = "";
  for (const q of ordered) {
    if (work && q.area !== lastArea) {
      groupHead(t(q.area === "work" ? "area.work" : "area.life"), q.area === "work" ? "briefcase" : "leaf");
      lastArea = q.area;
    }
    // Work quests need no hour target of their own in work mode: the workday is the target.
    row(q.name, q.color, byQuest.get(q.name) ?? 0, hours && !(work && q.area === "work") ? (work ? store.weekTarget(q, week) : q.weeklyHours) * 60 : 0);
  }
  for (const name of orphan) row(name, OTHER_COLOR, byQuest.get(name) ?? 0, 0);
  if (otherMin) row(t("other.name"), OTHER_COLOR, otherMin, 0);

  // Per day, stacked by quest
  const pd = grid.createDiv({ cls: "ql-card ql-section" });
  sectionHead(pd, t("review.perDay"), "bar-chart-3");
  const perDay = days.map((d) => sessions.filter((s) => s.day === d));
  const max = Math.max(60, ...perDay.map(totalMinutes));
  const chart = pd.createDiv({ cls: "ql-days" });
  days.forEach((day, i) => {
    const list = perDay[i] ?? [];
    const sum = totalMinutes(list);
    const col = chart.createDiv({ cls: "ql-day-col" + (day === today ? " is-today" : "") });
    const stack = col.createDiv({ cls: "ql-day-stack", attr: { "aria-label": `${weekdayShort(parseDay(day))}: ${fmtDuration(sum)}` } });
    for (const [name, min] of sortedByQuest(ctx, list)) {
      const seg = stack.createDiv({ cls: "ql-day-seg" });
      seg.style.setProperty("--ql-color", store.quest(name)?.color ?? OTHER_COLOR);
      seg.style.height = `${(min / max) * 100}%`;
      seg.setAttr("aria-label", `${questName(store.quest(name), name)}: ${fmtDuration(min)}`);
    }
    col.createDiv({ cls: "ql-day-val ql-mono", text: sum ? fmtHours(sum) : "–" });
    col.createDiv({ cls: "ql-day-label", text: weekdayShort(parseDay(day)) });
  });

  // 8-week trend of quest hours, with the target as a line
  const tr = grid.createDiv({ cls: "ql-card ql-section" });
  sectionHead(tr, t("review.trend"), "trending-up");
  const weeks = Array.from({ length: 8 }, (_, i) => weekDays(addDays(days[0]!, -7 * (7 - i))));
  // Work mode: work hours against the workweek; otherwise quest hours against the weekly target.
  const values = weeks.map((w) => totalMinutes(work ? store.workSessions(w) : store.sessions(w).filter((s) => store.isQuestWork(s.quest))));
  const trendTarget = work ? workWeekTarget(store, days) / 60 : target;
  const tmax = Math.max(60, trendTarget * 60, ...values) * 1.1;
  const trend = tr.createDiv({ cls: "ql-trend" });
  const plot = trend.createDiv({ cls: "ql-trend-plot" });
  const labels = trend.createDiv({ cls: "ql-trend-labels" });
  weeks.forEach((w, i) => {
    const v = values[i] ?? 0;
    const current = w.includes(days[0]!);
    const col = plot.createDiv({ cls: "ql-trend-col" + (current ? " is-current" : "") });
    const b = col.createDiv({ cls: "ql-trend-bar" });
    b.style.height = `${(v / tmax) * 100}%`;
    b.setAttr("aria-label", `${t("common.week")} ${isoWeek(w[0]!).replace(/^\d{4}-W0?/, "")}: ${fmtHours(v)}`);
    const l = labels.createDiv({ cls: "ql-trend-label" + (current ? " is-current" : "") });
    l.createDiv({ cls: "ql-day-val ql-mono", text: v ? fmtHours(v) : "–" });
    l.createDiv({ cls: "ql-day-label", text: isoWeek(w[0]!).replace(/^\d{4}-W/, "W") });
  });
  if (trendTarget) {
    const label = `${Math.round(trendTarget * 10) / 10}h`;
    const line = plot.createDiv({ cls: "ql-trend-target", attr: { "aria-label": `${t("review.target")}: ${label}` } });
    line.style.bottom = `${((trendTarget * 60) / tmax) * 100}%`;
    line.createSpan({ cls: "ql-trend-target-label ql-mono", text: label });
  }

  if (work) workCard(grid, ctx, days);

  renderHabitReview(el, ctx, { from: days[0]!, to: days[6]! }, { from: addDays(days[0]!, -7), to: addDays(days[0]!, -1) });

  // Done list
  doneList(el, ctx, days, done, t("review.doneEmpty"));

  // Weekly questions
  const existing = store.reviews.get(week);
  const qs = [...weeklyQuestions(plugin.settings)];
  // Work mode with the default questions: one more for each side.
  if (work && !plugin.settings.weeklyQuestions?.length) qs.push(t("q.weekly.work"), t("q.weekly.life"));
  questions(el, ctx, `week:${week}`, qs, existing?.answers ?? {}, async (answers) => {
    const summary = summaryOf(store, sessions, { total, questMin, otherMin }, done.length);
    Object.assign(summary, goalSummary(store.weekGoals(week), sessions));
    if (work) Object.assign(summary, { hours_work: round1(split.work / 60), hours_life: round1((split.life + split.other) / 60), hours_unplanned: round1(unplannedMin / 60) });
    return store.saveReview(week, answers, summary);
  }, existing?.path);
}

/** Minutes per quest of a day, in quest order with Other last (stable stacking). */
function sortedByQuest(ctx: Ctx, list: Session[]): [string, number][] {
  const order = (name: string) => {
    const q = ctx.store.quest(name);
    return q?.kind === "quest" ? ctx.store.quests.indexOf(q) : 1e6;
  };
  return [...minutesByQuest(list)].sort((a, b) => order(a[0]) - order(b[0]));
}

/** Work, life and Other as one split bar. */
function areaSplitCard(parent: HTMLElement, split: { work: number; life: number; other: number }): void {
  const total = split.work + split.life + split.other;
  const card = parent.createDiv({ cls: "ql-card ql-section" });
  sectionHead(card, t("review.areaSplit"), "split", fmtHours(total));
  if (!total) {
    empty(card, t("review.noTime"), "timer");
    return;
  }
  const sb = card.createDiv({ cls: "ql-split" });
  const part = (cls: string, min: number) => {
    const p = sb.createDiv({ cls: `ql-split-part ${cls}` });
    p.style.flexGrow = String(min);
  };
  part("is-work", split.work);
  part("is-life", split.life);
  part("is-other", split.other);
  const legend = card.createDiv({ cls: "ql-legend" });
  legendItem(legend, "var(--interactive-accent)", t("area.work"), fmtHours(split.work));
  legendItem(legend, "var(--color-green)", t("area.life"), fmtHours(split.life));
  legendItem(legend, OTHER_COLOR, t("other.name"), fmtHours(split.other));
}

/** Unplanned work of the week and the open work tasks that keep being planned again. */
function workCard(parent: HTMLElement, ctx: Ctx, days: string[]): void {
  const { store, plugin } = ctx;
  const card = parent.createDiv({ cls: "ql-card ql-section" });
  const acts = sectionHead(card, t("review.workCard"), "zap");
  iconButton(acts, "clipboard-copy", t("cmd.weeklyStatus"), act(() => copyWeeklyStatus(plugin, days[0])));
  const fires = new Map<string, number>();
  for (const s of store.sessions(days)) {
    if (!isUnplanned(s.taskText)) continue;
    const k = stripUnplanned(s.taskText) || "⚡";
    fires.set(k, (fires.get(k) ?? 0) + (s.end - s.start));
  }
  card.createDiv({ cls: "ql-review-sub", text: t("review.unplannedList") });
  if (!fires.size) empty(card, t("review.unplannedNone"), null);
  else {
    const ul = card.createEl("ul", { cls: "ql-review-fires" });
    for (const [text, min] of [...fires].sort((a, b) => b[1] - a[1])) {
      const li = ul.createEl("li");
      li.createSpan({ text: `⚡ ${text}` });
      li.createSpan({ cls: "ql-mono ql-muted", text: fmtDuration(min) });
    }
  }
  const slipping = store.allTasks().filter((x) => {
    const q = store.questOf(x);
    return !x.done && !!q && store.isWorkQuest(q) && q.status === "active" && store.plannedCount(x.id) >= SLIP_AFTER;
  });
  if (slipping.length) {
    card.createDiv({ cls: "ql-review-sub", text: t("review.slipping") });
    const list = card.createDiv({ cls: "ql-list" });
    for (const x of slipping) taskRow(list, ctx, x, { showQuest: true, compact: true, hint: t("plan.carriedTimes", { n: store.plannedCount(x.id) }) });
  }
}

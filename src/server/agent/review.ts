/**
 * 单日方案的提交与验收。
 * 每次提交都用真实路线排程，再预演 1000 次；走不通就退回，并附上算法找到的改法，由模型决定取舍。
 * 改到上限仍不达标的，交付前由算法兜底，保证手册里不出现“到了已经关门”的安排。
 */
import { fortifyDay, overtime, shortName, type FortifyPlan } from "@/lib/fortify";
import { percent } from "@/lib/format";
import { dayLimits, isBlocking, needsSight, requiredMeals } from "@/lib/schedule";
import type { Day, DayCheck, StopKind } from "@/lib/schema";
import { describeWeakest, PASS_RATE, simulateDay, type TripFrame } from "@/lib/simulate";
import { buildDay, dayToDraft } from "./enrich";
import { fail, ok, type ToolOutcome } from "./outcome";
import type { AgentSession, DayDraft } from "./session";

/** 同一天最多提交几次，之后交给算法兜底，避免死循环 */
const MAX_DAY_ATTEMPTS = 3;
const MAX_SIGHTS: Record<string, number> = { relaxed: 3, balanced: 4, packed: 6 };

const frameOf = (session: AgentSession): TripFrame => ({
  days: { length: session.request.days },
  intercity: session.intercity,
  hotel: session.hotel,
});

/** 把排好的一天推给前端 */
export const announce = (session: AgentSession, day: Day) =>
  session.emit({
    type: "day",
    day,
    frame: { intercity: session.intercity, hotel: session.hotel },
  });

export function reviewDay(
  session: AgentSession,
  day: Day,
  attempt: number,
): { check: DayCheck; plan: FortifyPlan | null } {
  const trip = frameOf(session);
  const forecast = simulateDay(day, day, trip, session.request, "auto", {
    traced: false,
  });
  const issues = [
    ...day.warnings.filter(isBlocking),
    ...day.stops.flatMap((stop) =>
      stop.warnings.filter(isBlocking).map((text) => `${shortName(stop)}${text}`),
    ),
  ];
  issues.push(...overtime(day.stops, forecast).issues);
  const passed = !issues.length && forecast.success >= PASS_RATE;
  const weakest = describeWeakest(forecast);
  if (!passed && !issues.length && weakest) {
    issues.push(weakest);
  }
  const plan = passed
    ? null
    : fortifyDay(day, trip, session.request, "auto", { comfort: true });
  return {
    plan,
    check: {
      day: day.day,
      attempt,
      success: forecast.success,
      passed,
      issues,
      advice: plan?.actions ?? [],
      stops: day.stops.map((stop, i) => ({
        name: shortName(stop),
        start: stop.start,
        ok: !stop.warnings.some(isBlocking) && forecast.stops[i].open >= 0.5,
      })),
    },
  };
}

/** 不符合硬性规则之处：detail 说给模型听，brief 显示在页面上 */
interface Violation {
  detail: string;
  brief: string;
}

/** 硬性校验：地点来源、锁定、数量、正餐与跨天重复 */
export function validateDay(
  session: AgentSession,
  day: number,
  stops: { placeId: string; kind: StopKind; mealType: string | null }[],
): Violation[] {
  const { days, pace } = session.request;
  const nameOf = (id: string) => session.places.get(id)?.name ?? id;
  const errors: Violation[] = [];
  const add = (detail: string, brief: string) => errors.push({ detail, brief });
  const submitted = new Set(stops.map((stop) => stop.placeId));
  for (const locked of session.lockedPlaceIds(day)) {
    if (!submitted.has(locked)) {
      add(
        `${nameOf(locked)} 已被用户锁定，必须保留在这一天`,
        `漏掉了锁定的${nameOf(locked)}`,
      );
    }
  }
  for (const stop of stops) {
    if (!session.places.has(stop.placeId)) {
      add(`地点 ID ${stop.placeId} 不是检索结果中的真实地点`, "有地点不在检索结果里");
    }
  }
  const arrival = session.effectiveArrival();
  const departure = session.effectiveDeparture();
  const sights = stops.filter((stop) => stop.kind === "sight");
  if (!sights.length && needsSight(day, days, arrival, departure)) {
    add("每天至少安排一个景点或活动", "没有安排景点");
  }
  if (sights.length > MAX_SIGHTS[pace]) {
    add(
      `当前节奏每天最多 ${MAX_SIGHTS[pace]} 个景点，请删减`,
      `景点超过 ${MAX_SIGHTS[pace]} 个`,
    );
  }
  const meals = new Set(stops.map((stop) => stop.mealType));
  const missing = requiredMeals(day, days, arrival, departure).filter(
    (meal) => !meals.has(meal),
  );
  if (missing.length) {
    add(
      `这一天需要包含 ${missing.map((meal) => (meal === "lunch" ? "午餐（lunch）" : "晚餐（dinner）")).join("和")} 的 meal 站点`,
      `缺少${missing.map((meal) => (meal === "lunch" ? "午餐" : "晚餐")).join("和")}`,
    );
  }
  // 返程前赶不上晚市的那天，硬排晚餐只会误车
  if (
    day === days &&
    departure &&
    meals.has("dinner") &&
    !requiredMeals(day, days, arrival, departure).includes("dinner")
  ) {
    add(
      `这一天 ${departure} 返程，来不及吃晚餐，请去掉 dinner（${dayLimits(day, days, arrival, departure)}）`,
      "返程前来不及吃晚餐",
    );
  }
  const elsewhere = new Set(
    [...session.claims].flatMap(([other, ids]) => (other === day ? [] : ids)),
  );
  for (const sight of sights) {
    if (elsewhere.has(sight.placeId)) {
      add(
        `${nameOf(sight.placeId)} 已安排在其他天`,
        `${nameOf(sight.placeId)}和其他天重复`,
      );
    }
  }
  return errors;
}

export async function submitDay(
  session: AgentSession,
  draft: DayDraft,
): Promise<ToolOutcome> {
  const errors = validateDay(session, draft.day, draft.stops);
  if (errors.length) {
    // 没有替换成功，原来的安排继续占用景点
    const current = session.days.get(draft.day);
    if (current) {
      session.setDay(current);
    }
    return {
      ...fail(
        `第 ${draft.day} 天未通过校验：${errors.map((item) => item.detail).join("；")}`,
      ),
      summary: `退回：${errors.map((item) => item.brief).join("、")}`,
    };
  }
  const attempt = (session.saveAttempts.get(draft.day) ?? 0) + 1;
  if (attempt > MAX_DAY_ATTEMPTS + 1) {
    return fail(
      `第 ${draft.day} 天已提交过多次，请保留现有安排，继续其他天或调用 finalize_trip`,
    );
  }
  session.saveAttempts.set(draft.day, attempt);
  // 同一轮会并行提交多天：先占住景点，后面的天才能发现重复
  session.claim(draft);
  const previous = session.days.get(draft.day);
  const day = await buildDay(session, draft);
  session.setDay(day);
  session.release(previous, day);
  announce(session, day);
  const last = attempt >= MAX_DAY_ATTEMPTS;
  const conflicts = [
    ...day.warnings,
    ...day.stops.flatMap((stop) =>
      stop.warnings.map((text) => `${stop.place.name}：${text}`),
    ),
  ];
  if (!session.rehearse) {
    return ok(
      {
        schedule: day.stops.map((stop) => `${stop.start}-${stop.end} ${stop.place.name}`),
        conflicts,
        note:
          conflicts.length && !last ? "冲突能解决时请修改后重提，否则继续。" : "请继续。",
        remainingDays: session.remainingDays(),
      },
      `已排程 ${day.stops.length} 站`,
    );
  }
  const { check, plan } = reviewDay(session, day, attempt);
  // 已经走得通的一天，不被走不通的新方案替换
  if (previous && !check.passed && session.passed.has(draft.day)) {
    session.setDay(previous);
    announce(session, previous);
    return ok(
      {
        status: "kept",
        reason: check.issues,
        note: "新方案走不通，已保留之前通过的安排。这一天不要再改，请继续下一步。",
      },
      "新方案走不通，保留已通过的安排",
    );
  }
  if (check.passed) {
    session.passed.add(draft.day);
  }
  return {
    ok: check.passed,
    content: JSON.stringify({
      status: check.passed ? "passed" : last ? "accepted" : "needs_fix",
      schedule: day.stops.map((stop) => `${stop.start}-${stop.end} ${stop.place.name}`),
      legs: day.legs.map((leg) => `${leg.mode} ${leg.minutes ?? "?"}分钟`),
      rehearsal: `模拟 1000 次，成功率 ${percent(check.success)}`,
      mustFix: check.issues,
      conflicts,
      ...(plan && !last
        ? {
            suggestion: {
              changes: plan.actions,
              successRate: percent(plan.after),
              stops: plan.stops.map((stop) => ({
                placeId: stop.place.id,
                name: stop.place.name,
                durationMin: stop.durationMin,
              })),
            },
          }
        : {}),
      note: check.passed
        ? "已通过，不需要再改这一天。"
        : last
          ? "已达到调整次数上限，剩余冲突会在交付前自动处理，请继续下一步。"
          : plan
            ? "请调用 adjust_day 修改，通常直接采用 suggestion；若它去掉了重要地点，可以改为去掉别的，或把冲突的地点换到其他天。"
            : "只靠调整顺序解决不了，请用 save_day_plan 替换冲突的地点或换到其他天。",
      remainingDays: session.remainingDays(),
    }),
    summary: check.passed
      ? `通过：${day.stops.length} 站，预演成功率 ${percent(check.success)}`
      : check.success >= PASS_RATE
        ? `退回：${check.issues[0]}`
        : `退回：预演成功率 ${percent(check.success)}，${check.issues.length} 处走不通`,
    check,
  };
}

/** 交付前兜底：仍走不通的天由算法调整，去掉的地点放入备选并在当天注明 */
export async function repairDays(session: AgentSession): Promise<string[]> {
  if (!session.rehearse) {
    return [];
  }
  const notes = new Map<number, { before: number; after: number }>();
  for (const { day: number } of [...session.days.values()]) {
    // 改动后的真实路线可能与估算有出入，最多修两遍
    for (let round = 0; round < 2; round += 1) {
      const current = session.days.get(number) as Day;
      const { check, plan } = reviewDay(session, current, 0);
      if (check.passed || !plan || plan.after < check.success + 0.05) {
        break;
      }
      const drafts = new Map(
        dayToDraft(current).stops.map((stop) => [stop.placeId, stop]),
      );
      const rebuilt = await buildDay(session, {
        ...dayToDraft(current),
        summary: `依次前往${plan.stops.map(shortName).join("、")}。`,
        stops: plan.stops.flatMap((stop) => {
          const draft = drafts.get(stop.place.id);
          return draft ? [{ ...draft, durationMin: stop.durationMin }] : [];
        }),
      });
      if (plan.dropped.length) {
        rebuilt.warnings.push(
          `为了不误车、不白跑，已把${plan.dropped.map((stop) => `「${stop.place.name}」`).join("")}移到备选`,
        );
      }
      session.setDay(rebuilt);
      session.release(current, rebuilt);
      announce(session, rebuilt);
      notes.set(number, {
        before: notes.get(number)?.before ?? check.success,
        after: plan.after,
      });
    }
  }
  return [...notes].map(
    ([day, { before, after }]) => `第 ${day} 天 ${percent(before)} → ${percent(after)}`,
  );
}

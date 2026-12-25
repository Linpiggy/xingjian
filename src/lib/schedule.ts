/**
 * 确定性排程器：模型只决定“去哪、待多久、为什么”，具体时刻由这里依据真实交通耗时、
 * 营业时间与用餐窗口计算，保证时间轴自洽，冲突以警告形式显式呈现而不是静默删除。
 */
import type { Leg, Pace, Place, StopKind } from "./schema";
import { openWindows, stopWindows, windowAt } from "./opening";
import { toClock, toMinutes } from "./time";

export interface ScheduleInput {
  kind: StopKind;
  mealType: "breakfast" | "lunch" | "dinner" | "snack" | null;
  place: Pick<Place, "name" | "openTime"> & Partial<Pick<Place, "category">>;
  durationMin: number;
}

export interface ScheduledSlot {
  start: string;
  end: string;
  warnings: string[];
}

export const DAY_START: Record<Pace, string> = {
  relaxed: "09:30",
  balanced: "09:00",
  packed: "08:00",
};

export const MEAL_WINDOWS = {
  breakfast: { from: "07:00", to: "10:00" },
  lunch: { from: "11:30", to: "13:30" },
  dinner: { from: "17:30", to: "20:00" },
} as const;

/** 赶车那天晚饭可以早点吃：从发车往前留出用餐、去车站与机动的时间，但不早于 16:45 */
const EARLIEST_DINNER = "16:45";
const DINNER_TO_DEPARTURE_MIN = 185;

/** 正餐最早几点开始（分钟）；departure 是当天的发车时刻，不赶车时为 null */
export function mealOpens(
  meal: keyof typeof MEAL_WINDOWS,
  departure: number | null,
): number {
  const usual = toMinutes(MEAL_WINDOWS[meal].from) ?? 0;
  if (meal !== "dinner" || departure === null) {
    return usual;
  }
  const earliest = toMinutes(EARLIEST_DINNER) ?? usual;
  return Math.min(usual, Math.max(earliest, departure - DINNER_TO_DEPARTURE_MIN));
}

/** 每次换乘额外预留的缓冲（找入口、排队等），与高德公交方案自带的等车时间分开 */
export const TRANSFER_BUFFER_MIN = 10;
/** 交通耗时未知时的保守估算 */
export const UNKNOWN_LEG_MIN = 30;

/** 关门前能停留的时间不到计划的这个比例，才提醒可能玩不完 */
const SHORTENED = 0.75;

/** 抵达后出站、去酒店放行李的预留时间 */
export const ARRIVAL_SETTLE_MIN = 60;
/** 离开前回酒店取行李并赶往车站/机场的预留时间 */
export const DEPARTURE_RESERVE_MIN = 90;

export interface DayConstraints {
  /** 当天日期，用于判断季节与星期对应的营业时间 */
  date: string;
  /** 从酒店到第一站的交通 */
  startLeg?: Pick<Leg, "minutes"> | null;
  /** 当天最早可开始时间（第一天抵达时间） */
  arrival?: string | null;
  /** 抵达后到可以出发的缓冲；默认按“先去酒店放行李”计 60 分钟，直接从车站出发时更短 */
  arrivalSettle?: number;
  /** 当天必须离开的时间（最后一天返程时间） */
  departure?: string | null;
  /** 最后一站前往车站的交通；已知时按“接驳耗时 + 进站缓冲”精确判断能否赶上 */
  departureLeg?: Pick<Leg, "minutes"> | null;
}

/** 到站后进站、安检、候车的缓冲 */
export const STATION_BUFFER_MIN = 30;

export function scheduleDay(
  pace: Pace,
  stops: ScheduleInput[],
  legs: Pick<Leg, "minutes">[],
  constraints: DayConstraints,
): { slots: ScheduledSlot[]; warnings: string[] } {
  const dayWarnings: string[] = [];
  let cursor = toMinutes(DAY_START[pace]) ?? 540;
  const arrival = constraints.arrival ? toMinutes(constraints.arrival) : null;
  if (arrival !== null) {
    cursor = Math.max(
      cursor,
      arrival + (constraints.arrivalSettle ?? ARRIVAL_SETTLE_MIN),
    );
  }
  if (constraints.startLeg) {
    cursor += (constraints.startLeg.minutes ?? UNKNOWN_LEG_MIN) + TRANSFER_BUFFER_MIN;
  }
  const slots: ScheduledSlot[] = [];
  const departure = constraints.departure ? toMinutes(constraints.departure) : null;

  stops.forEach((stop, index) => {
    const warnings: string[] = [];
    if (index > 0) {
      const leg = legs[index - 1];
      const travel = leg?.minutes ?? UNKNOWN_LEG_MIN;
      cursor += travel + TRANSFER_BUFFER_MIN;
    }
    let start = cursor;
    let stay = stop.durationMin;

    if (stop.kind === "meal" && stop.mealType && stop.mealType !== "snack") {
      const from = mealOpens(stop.mealType, departure);
      const to = toMinutes(MEAL_WINDOWS[stop.mealType].to) ?? start;
      if (start < from) {
        // 到早了就等开餐，等待超过 45 分钟提醒用户可以顺路逛逛
        if (from - start > 45) {
          warnings.push(`到达较早，约有 ${from - start} 分钟空闲，可在附近散步`);
        }
        start = from;
      } else if (start > to) {
        warnings.push(`用餐时间偏晚（${toClock(start)}），建议提前垫补或调整前序行程`);
      }
    }

    const windows = stopWindows(stop, constraints.date);
    if (windows) {
      const window = windowAt(windows, start);
      if (!windows.length) {
        warnings.push(
          openWindows(stop.place, constraints.date)?.length
            ? "这个饭点不营业，请换一家"
            : "当天不开放，请换一天或替换",
        );
      } else if (!window) {
        warnings.push(`到达时（${toClock(start)}）已停止入场，请调整顺序或替换`);
      } else {
        if (start < window.open) {
          if (window.open - start > 30) {
            warnings.push(`${toClock(window.open)} 才开门，已顺延等待`);
          }
          start = window.open;
        }
        // 关门就得离开，停留时间按关门时刻截断
        stay = Math.min(stay, window.close - start);
        if (stay < stop.durationMin * SHORTENED) {
          warnings.push(`${toClock(window.close)} 关门，仅剩 ${stay} 分钟，可能玩不完`);
        }
      }
    }

    const end = start + stay;
    slots.push({ start: toClock(start), end: toClock(end), warnings });
    cursor = end;
  });

  if (departure !== null) {
    const reserve =
      constraints.departureLeg?.minutes != null
        ? constraints.departureLeg.minutes + STATION_BUFFER_MIN
        : DEPARTURE_RESERVE_MIN;
    if (cursor > departure - reserve) {
      dayWarnings.push(
        `最后一站 ${toClock(cursor)} 结束，前往车站并进站约需 ${reserve} 分钟，可能赶不上 ${constraints.departure} 的返程车`,
      );
    }
  }
  if (cursor > 22 * 60) {
    dayWarnings.push(`当天行程预计 ${toClock(cursor)} 才结束，节奏偏紧，建议删减一项`);
  }
  const unknownLegs = legs.filter((leg) => leg.minutes === null).length;
  if (unknownLegs) {
    dayWarnings.push(
      `${unknownLegs} 段交通未取得路线数据，已按 ${UNKNOWN_LEG_MIN} 分钟估算`,
    );
  }
  return { slots, warnings: dayWarnings };
}

/**
 * 每天必须安排的正餐：第一天到得晚就不要求午餐，最后一天走得早就不要求晚餐。
 * 校验器与提示词共用这条规则，避免模型陷入“必须吃晚饭却要赶车”的矛盾。
 */
export function requiredMeals(
  day: number,
  totalDays: number,
  arrival: string | null,
  departure: string | null,
): ("lunch" | "dinner")[] {
  const meals: ("lunch" | "dinner")[] = ["lunch", "dinner"];
  const arrive = day === 1 && arrival ? toMinutes(arrival) : null;
  const leave = day === totalDays && departure ? toMinutes(departure) : null;
  return meals.filter((meal) => {
    const window = MEAL_WINDOWS[meal];
    const from = toMinutes(window.from) ?? 0;
    const to = toMinutes(window.to) ?? 0;
    if (arrive !== null && arrive + ARRIVAL_SETTLE_MIN > to) {
      return false;
    }
    if (leave !== null && leave - DEPARTURE_RESERVE_MIN < from + 45) {
      return false;
    }
    return true;
  });
}

/** 每天的硬性约束，用一句话说明；规划开始时与选定车次后各告诉模型一次 */
export function dayLimits(
  day: number,
  totalDays: number,
  arrival: string | null,
  departure: string | null,
): string {
  const meals = requiredMeals(day, totalDays, arrival, departure);
  const leave = day === totalDays && departure ? toMinutes(departure) : null;
  const parts = [
    meals.length
      ? `必须安排${meals.map((meal) => (meal === "lunch" ? "午餐" : "晚餐")).join("和")}`
      : "不要求正餐",
  ];
  if (leave !== null) {
    parts.push(
      `${departure} 返程，最后一站在 ${toClock(leave - DEPARTURE_RESERVE_MIN)} 前结束`,
    );
    if (!meals.includes("dinner")) {
      parts.push("来不及吃晚餐，不要安排 dinner，可在贴士里建议到车站或车上解决");
    } else if (mealOpens("dinner", leave) < mealOpens("dinner", null)) {
      parts.push(`晚餐可以提前到 ${toClock(mealOpens("dinner", leave))} 开始`);
    }
  }
  return parts.join("；");
}

/** 会让行程走不通的冲突：进不去或赶不上车；其余提醒不影响按计划走完 */
export const isBlocking = (warning: string) =>
  /不开放|不营业|停止入场|赶不上/.test(warning);

/** 到得太晚或走得太早的那天，不要求安排景点 */
export function needsSight(
  day: number,
  totalDays: number,
  arrival: string | null,
  departure: string | null,
): boolean {
  const arrive = day === 1 && arrival ? (toMinutes(arrival) ?? 0) : 0;
  const leave = day === totalDays && departure ? (toMinutes(departure) ?? 1440) : 1440;
  return arrive + ARRIVAL_SETTLE_MIN < 19 * 60 && leave - DEPARTURE_RESERVE_MIN > 11 * 60;
}

/**
 * 行程预演：对已排好的行程做蒙特卡洛模拟，估计每一站准点、赶上返程车的概率，并自动加固薄弱环节。
 *
 * 交通基准耗时来自高德真实路线；堵车、排队、晚出门等波动没有公开统计可用，
 * 使用下方 ASSUMPTIONS 中的经验参数，界面必须向用户说明这是模型假设而非实测。
 * 随机数由固定种子产生：同一行程多次预演结果一致，加固前后使用同一批随机数，差异只来自行程本身。
 */
import { distanceMeters } from "./geo";
import type { Day, Leg, Stop, Trip, TripRequest } from "./schema";
import { DAY_START, TRANSFER_BUFFER_MIN, UNKNOWN_LEG_MIN } from "./schedule";
import { parseOpenWindow, toClock, toMinutes } from "./time";

export type Condition = "auto" | "holiday" | "storm";

export const ASSUMPTIONS = {
  /** 各交通方式耗时的对数标准差 */
  legSigma: { walking: 0.08, transit: 0.15, taxi: 0.28 },
  /** 早晚高峰打车的耗时放大 */
  rushTaxi: 1.2,
  /** 雨雪天、暴雨天全部交通的耗时放大 */
  rainFactor: 1.12,
  stormFactor: 1.35,
  /** 平均排队时间（分钟，指数分布） */
  queueSight: { normal: 6, weekend: 12, holiday: 28 },
  queueMeal: { normal: 6, weekend: 12, holiday: 25 },
  /** 落后计划超过容忍范围时，旅行者会主动缩短停留 */
  catchUp: 0.8,
  /** 停留时长的相对标准差 */
  staySigma: 0.12,
  /** 早上比计划晚出门的平均分钟数 */
  lateStart: { solo: 6, couple: 10, friends: 14, family: 16, elderly: 10 },
  /** 去程列车平均晚点 */
  trainDelay: 3,
  /** 发车前多少分钟必须到站（安检、检票） */
  stationCutoff: 15,
  /** 不知道前往车站的路线时的保守耗时 */
  unknownStationLeg: 60,
  /** 比计划晚多少分钟以内仍算准点 */
  onTimeTolerance: 20,
} as const;

export const RUNS = 1000;
/** 返回给界面绘制的轨迹条数 */
const TRACE_RUNS = 220;

export interface Band {
  p10: number;
  p50: number;
  p90: number;
}

export interface StopForecast {
  name: string;
  planned: number;
  start: Band;
  /** 在允许误差内到达的概率 */
  onTime: number;
  /** 到达时仍在营业、来得及游览的概率 */
  open: number;
}

export interface DayForecast {
  day: number;
  success: number;
  stops: StopForecast[];
  finish: Band;
  train: { depart: number; arrive: Band; catch: number } | null;
  /** 平均延误来源（分钟） */
  causes: { traffic: number; queue: number; stay: number; late: number };
  /** 超出闭馆或发车时限的平均分钟数，用于加固时比较方案 */
  overrun: number;
  traces: { times: number[]; ok: boolean }[];
}

export interface TripForecast {
  success: number;
  days: DayForecast[];
}

interface DayInput {
  day: Day;
  stops: Stop[];
  legs: Pick<Leg, "minutes" | "mode">[];
}

/** mulberry32：体积小、分布足够均匀的可复现随机数 */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function normal(random: () => number): number {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
}

const exponential = (random: () => number, mean: number) =>
  -mean * Math.log(1 - random());

function band(values: number[]): Band {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.floor(q * (sorted.length - 1))];
  return { p10: at(0.1), p50: at(0.5), p90: at(0.9) };
}

function isWeekend(date: string): boolean {
  const [year, month, day] = date.split("-").map(Number);
  return [0, 6].includes(new Date(Date.UTC(year, month - 1, day)).getUTCDay());
}

const isRush = (minute: number) =>
  (minute >= 450 && minute <= 570) || (minute >= 1020 && minute <= 1140);

const MEAL_FROM: Partial<Record<NonNullable<Stop["mealType"]>, number>> = {
  breakfast: 420,
  lunch: 690,
  dinner: 1050,
};

export function simulateDay(
  input: DayInput,
  trip: Trip,
  request: TripRequest,
  condition: Condition = "auto",
  runs = RUNS,
): DayForecast {
  const { day, stops, legs } = input;
  const isLast = day.day === trip.days.length;
  const crowd =
    condition === "holiday" ? "holiday" : isWeekend(day.date) ? "weekend" : "normal";
  const wet =
    condition === "storm"
      ? ASSUMPTIONS.stormFactor
      : /雨|雪/.test(day.weather?.dayWeather ?? "")
        ? ASSUMPTIONS.rainFactor
        : 1;

  const outbound = day.day === 1 ? trip.intercity?.outbound : null;
  const arrivalText = day.day === 1 ? (outbound?.arrive ?? request.arrivalTime) : null;
  const arrival = arrivalText ? toMinutes(arrivalText) : null;
  const settle = outbound && trip.intercity?.arrivalStation ? 20 : 60;
  const dayStart = toMinutes(DAY_START[request.pace]) ?? 540;
  const base = arrival === null ? dayStart : Math.max(dayStart, arrival + settle);

  const departText = isLast
    ? (trip.intercity?.inbound?.depart ?? request.departureTime)
    : null;
  const depart = departText ? toMinutes(departText) : null;
  const stationLeg = {
    mode: day.endLeg?.mode ?? ("taxi" as const),
    minutes: day.endLeg?.minutes ?? ASSUMPTIONS.unknownStationLeg,
  };

  const windows = stops.map((stop) =>
    stop.kind === "rest" ? null : parseOpenWindow(stop.place.openTime),
  );
  const starts: number[][] = stops.map(() => []);
  const openCount = stops.map(() => 0);
  const finishes: number[] = [];
  const stationArrivals: number[] = [];
  const causes = { traffic: 0, queue: 0, stay: 0, late: 0 };
  const traces: DayForecast["traces"] = [];
  let successes = 0;
  let caught = 0;
  let overrun = 0;

  for (let run = 0; run < runs; run += 1) {
    const random = createRandom(day.day * 1_000_003 + run * 7919);
    // 同一天的路况相互关联：先抽当天整体拥堵程度，再抽每段的独立波动
    const traffic = Math.exp(0.1 * normal(random));
    const travel = (leg: Pick<Leg, "minutes" | "mode">, at: number) => {
      const minutes = leg.minutes ?? UNKNOWN_LEG_MIN;
      const noise = Math.exp(ASSUMPTIONS.legSigma[leg.mode] * normal(random));
      const rush = leg.mode === "taxi" && isRush(at) ? ASSUMPTIONS.rushTaxi : 1;
      const shared = leg.mode === "walking" ? 1 : traffic;
      const actual = minutes * noise * rush * shared * wet;
      causes.traffic += actual - minutes;
      return actual;
    };

    const late =
      arrival !== null && base > dayStart
        ? exponential(random, ASSUMPTIONS.trainDelay)
        : exponential(random, ASSUMPTIONS.lateStart[request.travelerType]);
    causes.late += late;
    let cursor = base + late;
    if (day.startLeg) {
      cursor += travel(day.startLeg, cursor) + TRANSFER_BUFFER_MIN;
    }
    let ok = true;
    const times: number[] = [];
    stops.forEach((stop, index) => {
      if (index > 0) {
        cursor +=
          travel(legs[index - 1] ?? { minutes: null, mode: "transit" }, cursor) +
          TRANSFER_BUFFER_MIN;
      }
      const window = windows[index];
      const mealFrom =
        stop.kind === "meal" && stop.mealType ? (MEAL_FROM[stop.mealType] ?? 0) : 0;
      const start = Math.max(cursor, mealFrom, window?.open ?? 0);
      const queue =
        stop.kind === "rest"
          ? 0
          : exponential(
              random,
              (stop.kind === "meal" ? ASSUMPTIONS.queueMeal : ASSUMPTIONS.queueSight)[
                crowd
              ],
            );
      const spread = normal(random);
      const planned = toMinutes(stop.start);
      const hurry =
        planned !== null && start > planned + ASSUMPTIONS.onTimeTolerance
          ? ASSUMPTIONS.catchUp
          : 1;
      const stay =
        stop.durationMin *
        hurry *
        Math.min(1.5, Math.max(0.6, 1 + ASSUMPTIONS.staySigma * spread));
      causes.queue += queue;
      causes.stay += stay - stop.durationMin;
      starts[index].push(start);
      times.push(start);
      let end = start + queue + stay;
      if (window) {
        // 至少留出一半停留时间（不超过 30 分钟）才算真正玩到
        const latest = window.close - Math.min(30, stop.durationMin / 2);
        if (start + queue <= latest) {
          openCount[index] += 1;
        } else {
          ok = false;
          overrun += start + queue - latest;
        }
        end = Math.max(start, Math.min(end, window.close));
      } else {
        openCount[index] += 1;
      }
      cursor = end;
    });
    finishes.push(cursor);
    if (depart !== null) {
      const reached = cursor + travel(stationLeg, cursor);
      stationArrivals.push(reached);
      times.push(reached);
      const limit = depart - ASSUMPTIONS.stationCutoff;
      if (reached <= limit) {
        caught += 1;
      } else {
        ok = false;
        overrun += reached - limit;
      }
    }
    if (ok) {
      successes += 1;
    }
    if (run < TRACE_RUNS) {
      traces.push({ times, ok });
    }
  }

  return {
    day: day.day,
    success: successes / runs,
    stops: stops.map((stop, index) => {
      const planned = toMinutes(stop.start) ?? band(starts[index]).p50;
      return {
        name: stop.place.name,
        planned,
        start: band(starts[index]),
        onTime:
          starts[index].filter((value) => value <= planned + ASSUMPTIONS.onTimeTolerance)
            .length / runs,
        open: openCount[index] / runs,
      };
    }),
    finish: band(finishes),
    train:
      depart === null
        ? null
        : { depart, arrive: band(stationArrivals), catch: caught / runs },
    causes: {
      traffic: causes.traffic / runs,
      queue: causes.queue / runs,
      stay: causes.stay / runs,
      late: causes.late / runs,
    },
    overrun: overrun / runs,
    traces,
  };
}

export function simulateTrip(
  trip: Trip,
  request: TripRequest,
  condition: Condition = "auto",
): TripForecast {
  const days = trip.days.map((day) =>
    simulateDay({ day, stops: day.stops, legs: day.legs }, trip, request, condition),
  );
  return { days, success: days.reduce((product, day) => product * day.success, 1) };
}

/** 删站后相邻两站没有现成路线，按直线距离粗估；真实耗时由服务端重排时查询 */
export function estimateLeg(from: Stop, to: Stop): Pick<Leg, "minutes" | "mode"> {
  const meters = distanceMeters(from.place.location, to.place.location) * 1.3;
  return meters <= 1300
    ? { mode: "walking", minutes: Math.max(2, Math.round(meters / 75)) }
    : { mode: "transit", minutes: Math.round(12 + meters / 330) };
}

export interface FortifyPlan {
  day: number;
  stops: Stop[];
  actions: string[];
  before: number;
  after: number;
}

export const TARGET_SUCCESS = 0.9;
const MAX_STEPS = 10;

/**
 * 贪心加固：每一步尝试“某站少待 15 分钟”或“去掉某个可选站”，
 * 选择单位代价下成功率提升最多的一个，直到达到目标或没有改进。锁定站、必去地点与正餐不会被删除。
 */
export function fortifyDay(
  day: Day,
  trip: Trip,
  request: TripRequest,
  condition: Condition = "auto",
): FortifyPlan | null {
  type Variant = { stops: Stop[]; legs: Pick<Leg, "minutes" | "mode">[] };
  const evaluate = (variant: Variant) => {
    const result = simulateDay({ day, ...variant }, trip, request, condition, 400);
    // 成功率接近 0 时差别不大，用平均超时分钟数引导搜索方向
    return { result, value: result.success - result.overrun * 0.004 };
  };
  const original = new Map(day.stops.map((stop) => [stop.place.id, stop.durationMin]));
  const initial = simulateDay(
    { day, stops: day.stops, legs: day.legs },
    trip,
    request,
    condition,
  );
  if (initial.success >= TARGET_SUCCESS) {
    return null;
  }
  const isMustSee = (stop: Stop) =>
    request.mustSee
      .split(/[，,、\s]+/)
      .some((name) => name.length > 1 && stop.place.name.includes(name));

  let current: Variant = { stops: day.stops, legs: day.legs };
  let score = evaluate(current);
  const dropped: string[] = [];
  for (
    let step = 0;
    step < MAX_STEPS && score.result.success < TARGET_SUCCESS;
    step += 1
  ) {
    let best: {
      variant: Variant;
      score: typeof score;
      net: number;
      drop?: string;
    } | null = null;
    current.stops.forEach((stop, index) => {
      if (stop.locked) {
        return;
      }
      const floor = Math.max(
        stop.kind === "meal" ? 45 : 30,
        (original.get(stop.place.id) ?? stop.durationMin) * 0.6,
      );
      if (stop.durationMin - 15 >= floor) {
        const stops = current.stops.map((item, i) =>
          i === index ? { ...item, durationMin: item.durationMin - 15 } : item,
        );
        const variant = { stops, legs: current.legs };
        const next = evaluate(variant);
        const net = next.value - score.value - 0.01;
        if (net > (best?.net ?? 0)) {
          best = { variant, score: next, net };
        }
      }
      if (stop.kind !== "meal" && !isMustSee(stop) && current.stops.length > 3) {
        const stops = current.stops.filter((_, i) => i !== index);
        const legs = [...current.legs];
        if (index === 0) {
          legs.shift();
        } else if (index === current.stops.length - 1) {
          legs.pop();
        } else {
          legs.splice(
            index - 1,
            2,
            estimateLeg(current.stops[index - 1], current.stops[index + 1]),
          );
        }
        const variant = { stops, legs };
        const next = evaluate(variant);
        const net = next.value - score.value - 0.18;
        if (net > (best?.net ?? 0)) {
          best = { variant, score: next, net, drop: stop.place.name };
        }
      }
    });
    if (!best) {
      break;
    }
    const chosen = best as { variant: Variant; score: typeof score; drop?: string };
    current = chosen.variant;
    score = chosen.score;
    if (chosen.drop) {
      dropped.push(chosen.drop);
    }
  }

  const actions = [
    ...dropped.map((name) => `去掉「${name}」，移到备选`),
    ...current.stops.flatMap((stop) => {
      const before = original.get(stop.place.id) ?? stop.durationMin;
      return before === stop.durationMin
        ? []
        : [`「${stop.place.name}」停留 ${before} → ${stop.durationMin} 分钟`];
    }),
  ];
  if (!actions.length) {
    return null;
  }
  return {
    day: day.day,
    stops: current.stops,
    actions,
    before: initial.success,
    after: score.result.success,
  };
}

/** 当天最薄弱的环节，用于一句话结论 */
export function weakestLink(
  forecast: DayForecast,
): { name: string; probability: number; reason: "train" | "closed" } | null {
  const stops = forecast.stops.map((stop) => ({
    name: stop.name,
    probability: stop.open,
    reason: "closed" as const,
  }));
  const all = forecast.train
    ? [
        ...stops,
        {
          name: `${toClock(forecast.train.depart)} 返程车`,
          probability: forecast.train.catch,
          reason: "train" as const,
        },
      ]
    : stops;
  const worst = all.sort((a, b) => a.probability - b.probability)[0];
  return worst && worst.probability < TARGET_SUCCESS ? worst : null;
}

/**
 * 行程预演：对已排好的行程做蒙特卡洛模拟，估计每一站准点、赶上返程车的概率，并自动加固薄弱环节。
 *
 * 交通基准耗时来自高德真实路线；堵车、排队、晚出门等波动没有公开统计可用，
 * 使用下方 ASSUMPTIONS 中的经验参数，界面必须向用户说明这是模型假设而非实测。
 * 随机数由固定种子产生：同一行程多次预演结果一致，加固前后使用同一批随机数，差异只来自行程本身。
 */
import { percent, shortPlace } from "./format";
import { distanceMeters } from "./geo";
import { stopWindows, windowAt } from "./opening";
import type {
  Coordinate,
  Day,
  Hotel,
  Intercity,
  Leg,
  Stop,
  StopKind,
  Trip,
  TripRequest,
} from "./schema";
import { DAY_START, mealOpens, TRANSFER_BUFFER_MIN, UNKNOWN_LEG_MIN } from "./schedule";
import { toClock, toMinutes } from "./time";

export type Condition = "auto" | "holiday" | "storm" | "parents";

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
  /** 带爸妈同行：步行更慢、每站多歇一会儿、出门更晚 */
  parents: { walking: 1.35, stay: 1.2, lateStart: 18 },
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

export interface Band {
  p10: number;
  p50: number;
  p90: number;
}

export interface StopForecast {
  name: string;
  kind: StopKind;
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
  traces: Trace[];
}

/** 一次模拟的完整经过，供轨迹图与地图动画使用 */
export interface Trace {
  ok: boolean;
  /** 从住处或车站出发的时刻 */
  begin: number;
  /** 到达每一站的时刻；有返程车时最后一项为到达车站 */
  arrive: number[];
  /** 每一站开始游览的时刻（含等开门），末项同上 */
  times: number[];
  leave: number[];
  /** 第几站开始走不通，null 表示全程顺利 */
  failedAt: number | null;
}

/** 模拟一天需要的行程背景；规划途中还没有完整行程时也能提供 */
export interface TripFrame {
  days: { length: number };
  intercity: Intercity | null;
  hotel: Hotel | null;
}

export interface TripForecast {
  success: number;
  days: DayForecast[];
}

export type SimLeg = Pick<Leg, "minutes" | "mode">;

export interface DayRoute {
  stops: Stop[];
  legs: SimLeg[];
  /** 换过首站或末站时，对应的接驳也随之变化；缺省沿用当天原有的 */
  startLeg?: SimLeg | null;
  endLeg?: SimLeg | null;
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

export function simulateDay(
  day: Day,
  route: DayRoute,
  trip: TripFrame,
  request: TripRequest,
  condition: Condition = "auto",
  /** startAt：计划比默认更早出门时，从几点（分钟）开始 */
  { runs = RUNS, traced = true, startAt = Infinity } = {},
): DayForecast {
  const { stops, legs, startLeg = day.startLeg, endLeg = day.endLeg } = route;
  const parents = condition === "parents" ? ASSUMPTIONS.parents : null;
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
  const dayStart = Math.min(toMinutes(DAY_START[request.pace]) ?? 540, startAt);
  const base = arrival === null ? dayStart : Math.max(dayStart, arrival + settle);

  const departText = isLast
    ? (trip.intercity?.inbound?.depart ?? request.departureTime)
    : null;
  const depart = departText ? toMinutes(departText) : null;
  const stationLeg = {
    mode: endLeg?.mode ?? ("taxi" as const),
    minutes: endLeg?.minutes ?? ASSUMPTIONS.unknownStationLeg,
  };

  const windows = stops.map((stop) => stopWindows(stop, day.date));
  const mealFrom = stops.map((stop) =>
    stop.kind === "meal" && stop.mealType && stop.mealType !== "snack"
      ? mealOpens(stop.mealType, depart)
      : 0,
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
    const travel = (leg: SimLeg, at: number) => {
      const minutes = leg.minutes ?? UNKNOWN_LEG_MIN;
      const noise = Math.exp(ASSUMPTIONS.legSigma[leg.mode] * normal(random));
      const rush = leg.mode === "taxi" && isRush(at) ? ASSUMPTIONS.rushTaxi : 1;
      const shared = leg.mode === "walking" ? 1 : traffic;
      const slow = leg.mode === "walking" ? (parents?.walking ?? 1) : 1;
      const actual = minutes * noise * rush * shared * wet * slow;
      causes.traffic += actual - minutes;
      return actual;
    };

    const late =
      arrival !== null && base > dayStart
        ? exponential(random, ASSUMPTIONS.trainDelay)
        : exponential(
            random,
            parents?.lateStart ?? ASSUMPTIONS.lateStart[request.travelerType],
          );
    causes.late += late;
    let cursor = base + late;
    const trace: Trace = {
      ok: true,
      begin: cursor,
      arrive: [],
      times: [],
      leave: [],
      failedAt: null,
    };
    const fail = (index: number, minutes: number) => {
      trace.ok = false;
      trace.failedAt ??= index;
      overrun += minutes;
    };
    if (startLeg) {
      cursor += travel(startLeg, cursor) + TRANSFER_BUFFER_MIN;
    }
    stops.forEach((stop, index) => {
      if (index > 0) {
        cursor +=
          travel(legs[index - 1] ?? { minutes: null, mode: "transit" }, cursor) +
          TRANSFER_BUFFER_MIN;
      }
      const ready = Math.max(cursor, mealFrom[index]);
      const options = windows[index];
      const window = options ? windowAt(options, ready) : null;
      const start = Math.max(ready, window?.open ?? 0);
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
        (parents?.stay ?? 1) *
        Math.min(1.5, Math.max(0.6, 1 + ASSUMPTIONS.staySigma * spread));
      causes.queue += queue;
      causes.stay += stay - stop.durationMin;
      starts[index].push(start);
      trace.arrive.push(cursor);
      trace.times.push(start);
      let end = start + queue + stay;
      if (options && !window) {
        // 当天不开放，或到得太晚已经进不去：只能掉头去下一站
        fail(index, Math.max(30, start - (options[options.length - 1]?.close ?? start)));
        end = start;
      } else if (window) {
        // 至少留出一半停留时间（不超过 30 分钟）才算真正玩到
        const latest = window.close - Math.min(30, stop.durationMin / 2);
        if (start + queue <= latest) {
          openCount[index] += 1;
        } else {
          fail(index, start + queue - latest);
        }
        end = Math.max(start, Math.min(end, window.close));
      } else {
        openCount[index] += 1;
      }
      cursor = end;
      trace.leave.push(end);
    });
    finishes.push(cursor);
    if (depart !== null) {
      const reached = cursor + travel(stationLeg, cursor);
      stationArrivals.push(reached);
      trace.arrive.push(reached);
      trace.times.push(reached);
      const limit = depart - ASSUMPTIONS.stationCutoff;
      if (reached <= limit) {
        caught += 1;
      } else {
        fail(stops.length, reached - limit);
      }
    }
    if (trace.ok) {
      successes += 1;
    }
    if (traced) {
      traces.push(trace);
    }
  }

  return {
    day: day.day,
    success: successes / runs,
    stops: stops.map((stop, index) => {
      const planned = toMinutes(stop.start) ?? band(starts[index]).p50;
      return {
        name: stop.place.name,
        kind: stop.kind,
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
  const days = trip.days.map((day) => simulateDay(day, day, trip, request, condition));
  return { days, success: days.reduce((product, day) => product * day.success, 1) };
}

/** 两点之间没有现成路线时按直线距离粗估；真实耗时由服务端重排时查询 */
export function estimateBetween(
  from: Coordinate,
  to: Coordinate,
): Pick<Leg, "minutes" | "mode"> {
  const meters = distanceMeters(from, to) * 1.3;
  return meters <= 1300
    ? { mode: "walking", minutes: Math.max(2, Math.round(meters / 75)) }
    : { mode: "transit", minutes: Math.round(12 + meters / 330) };
}

export const estimateLeg = (from: Stop, to: Stop) =>
  estimateBetween(from.place.location, to.place.location);

/** 界面上“走得通”的标准：90%。按显示的整数百分比判断，避免写着 90% 却标成不达标 */
export const isSteady = (rate: number) => Math.round(rate * 100) >= 90;
/** Agent 提交的单日方案达到这个水平才算通过 */
export const PASS_RATE = 0.85;

/** 用一句话说明当天最薄弱的环节；没有明显短板时返回 null */
export function describeWeakest({ stops, train }: DayForecast): string | null {
  const links = stops.map(({ name, kind, open }) => ({
    text: `${shortPlace(name)}关门前${kind === "meal" ? "吃上" : "玩到"}的概率只有`,
    probability: open,
  }));
  if (train) {
    links.push({
      text: `赶上 ${toClock(train.depart)} 返程车的概率只有`,
      probability: train.catch,
    });
  }
  const worst = links.sort((a, b) => a.probability - b.probability)[0];
  return worst && !isSteady(worst.probability)
    ? `${worst.text} ${percent(worst.probability)}`
    : null;
}

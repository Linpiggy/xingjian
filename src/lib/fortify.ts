/**
 * 行程加固：先换顺序，再缩短停留，最后才去掉可选站点。
 * 换顺序是带时间窗的路径搜索，方案好坏由蒙特卡洛预演评判；锁定站、必去地点与正餐不会被删除。
 */
import { stopWindows, windowAt } from "./opening";
import {
  ARRIVAL_SETTLE_MIN,
  DAY_START,
  MEAL_WINDOWS,
  needsSight,
  requiredMeals,
  TRANSFER_BUFFER_MIN,
} from "./schedule";
import type { Coordinate, Day, Stop, TripRequest } from "./schema";
import {
  ASSUMPTIONS,
  estimateBetween,
  simulateDay,
  TARGET_SUCCESS,
  type Condition,
  type DayForecast,
  type DayRoute,
  type SimLeg,
  type TripFrame,
} from "./simulate";
import { toClock, toMinutes } from "./time";

export interface FortifyPlan {
  day: number;
  stops: Stop[];
  /** 新走法的路段，未查询过真实路线的为估算 */
  route: DayRoute;
  dropped: Stop[];
  actions: string[];
  before: number;
  after: number;
}

const MAX_STEPS = 10;
/** 搜索展开的节点上限，站点很多时退化为“尽力而为” */
const MAX_NODES = 60_000;
/** 名称或标题里点明时段的站点，换顺序时不能挪到不合适的时候 */
const EVENING = /夜|灯光|灯会|日落|夕阳|晚霞|酒吧/;
const MORNING = /清晨|日出|早场|晨/;

/** 一天最晚收尾时刻，以及正餐允许比饭点晚的分钟数 */
const LATEST_FINISH = 22 * 60 + 45;
const LATE_MEAL = 45;

const minutesOf = (clock: string) => toMinutes(clock) ?? 0;

/** 当天的出发点、终点与任意两站之间的耗时：有真实路线用真实的，其余按距离估算 */
function createRouter(day: Day, trip: TripFrame) {
  const isLast = day.day === trip.days.length;
  const origin: Coordinate | null =
    (day.day === 1 && trip.intercity?.outbound
      ? trip.intercity.arrivalStation?.location
      : null) ??
    trip.hotel?.place.location ??
    null;
  const station =
    isLast && trip.intercity?.inbound ? trip.intercity.departureStation?.location : null;
  const known = new Map<string, SimLeg>();
  const ratios: number[] = [];
  const at = (stop: Stop) => stop.place.location;
  const remember = (
    key: string,
    leg: SimLeg | null,
    from: Coordinate,
    to: Coordinate,
  ) => {
    if (leg?.minutes) {
      known.set(key, leg);
      ratios.push(leg.minutes / (estimateBetween(from, to).minutes ?? leg.minutes));
    }
  };
  const first = day.stops[0];
  const last = day.stops[day.stops.length - 1];
  if (origin) {
    remember(`>${first.place.id}`, day.startLeg, origin, at(first));
  }
  if (station) {
    remember(`${last.place.id}>`, day.endLeg, at(last), station);
  }
  day.legs.forEach((leg, i) => {
    const [from, to] = [day.stops[i], day.stops[i + 1]];
    remember(`${from.place.id}>${to.place.id}`, leg, at(from), at(to));
  });
  // 用当天已知路线校准估算，避免山城、堵城系统性偏快
  ratios.sort((a, b) => a - b);
  const scale = Math.min(1.6, Math.max(0.8, ratios[Math.floor(ratios.length / 2)] ?? 1));
  const between = (
    key: string,
    back: string,
    from: Coordinate,
    to: Coordinate,
  ): SimLeg => {
    const leg = known.get(key) ?? known.get(back);
    if (leg) {
      return leg;
    }
    const estimate = estimateBetween(from, to);
    return { ...estimate, minutes: Math.round((estimate.minutes ?? 0) * scale) };
  };
  const start = (stop: Stop) =>
    origin ? between(`>${stop.place.id}`, "", origin, at(stop)) : day.startLeg;
  const end = (stop: Stop) =>
    station ? between(`${stop.place.id}>`, "", at(stop), station) : day.endLeg;
  const leg = (from: Stop, to: Stop) =>
    between(
      `${from.place.id}>${to.place.id}`,
      `${to.place.id}>${from.place.id}`,
      at(from),
      at(to),
    );
  return {
    start,
    end,
    leg,
    route: (stops: Stop[]): DayRoute => ({
      stops,
      legs: stops.slice(1).map((stop, i) => leg(stops[i], stop)),
      startLeg: start(stops[0]),
      endLeg: end(stops[stops.length - 1]),
    }),
  };
}

/** 带时间窗的顺序搜索：在关门、饭点、赶车的约束下找代价最小的走法（深度优先 + 剪枝） */
function bestOrder(
  stops: Stop[],
  day: Day,
  trip: TripFrame,
  request: TripRequest,
  router: ReturnType<typeof createRouter>,
): Stop[] {
  const isLast = day.day === trip.days.length;
  const outbound = day.day === 1 ? trip.intercity?.outbound : null;
  const arrival =
    day.day === 1 ? toMinutes(outbound?.arrive ?? request.arrivalTime ?? "") : null;
  const settle = outbound && trip.intercity?.arrivalStation ? 20 : ARRIVAL_SETTLE_MIN;
  const begin = Math.max(
    minutesOf(DAY_START[request.pace]),
    arrival === null ? 0 : arrival + settle,
  );
  const depart = isLast
    ? toMinutes(trip.intercity?.inbound?.depart ?? request.departureTime ?? "")
    : null;
  const windows = new Map(stops.map((stop) => [stop, stopWindows(stop, day.date)]));
  // 按平均排队估时，让留有余量的走法更占优
  const queue = (stop: Stop) =>
    stop.kind === "rest"
      ? 0
      : (stop.kind === "meal" ? ASSUMPTIONS.queueMeal : ASSUMPTIONS.queueSight).weekend;

  const visit = (stop: Stop, arrive: number): { cost: number; leave: number } => {
    let cost = 0;
    let start = arrive;
    if (stop.kind === "meal" && stop.mealType && stop.mealType !== "snack") {
      const window = MEAL_WINDOWS[stop.mealType];
      start = Math.max(start, minutesOf(window.from));
      cost += Math.max(0, start - minutesOf(window.to)) * 2;
    }
    const options = windows.get(stop);
    if (options) {
      const window = windowAt(options, start);
      if (!window) {
        return { cost: cost + 900, leave: start };
      }
      start = Math.max(start, window.open);
      const short = start + queue(stop) + stop.durationMin - window.close;
      cost += Math.max(0, short) * 8;
    }
    const label = `${stop.place.name}${stop.title}`;
    if (EVENING.test(label)) {
      cost += Math.max(0, 17 * 60 - start) * 3;
    } else if (MORNING.test(label)) {
      cost += Math.max(0, start - 11 * 60) * 2;
    }
    cost += (start - arrive) * 0.5;
    return { cost, leave: start + queue(stop) + stop.durationMin };
  };
  const finish = (stop: Stop, leave: number) => {
    const late =
      depart === null ? 0 : leave + (router.end(stop)?.minutes ?? 60) + 30 - depart;
    return Math.max(0, late) * 20 + Math.max(0, leave - 21.5 * 60);
  };
  const total = (order: Stop[]) => {
    let cost = 0;
    let cursor = begin;
    order.forEach((stop, i) => {
      const minutes =
        (i ? router.leg(order[i - 1], stop) : router.start(stop))?.minutes ?? 0;
      const step = visit(stop, cursor + minutes + TRANSFER_BUFFER_MIN);
      cost += minutes + step.cost;
      cursor = step.leave;
    });
    return cost + finish(order[order.length - 1], cursor);
  };

  let best = stops;
  // 新顺序至少要省下 15 分钟的代价才值得改
  let bound = total(stops) - 15;
  let nodes = 0;
  // 锁定的站点与开头的“放行李”保持原位
  const pinned = stops.map((stop, i) => stop.locked || (i === 0 && stop.kind === "rest"));
  const search = (order: Stop[], cost: number, cursor: number) => {
    if (nodes > MAX_NODES || cost >= bound) {
      return;
    }
    if (order.length === stops.length) {
      const sum = cost + finish(order[order.length - 1], cursor);
      if (sum < bound) {
        bound = sum;
        best = [...order];
      }
      return;
    }
    const index = order.length;
    const options = pinned[index]
      ? [stops[index]]
      : stops.filter((stop, i) => !pinned[i] && !order.includes(stop));
    for (const stop of options) {
      if (
        stop.mealType === "dinner" &&
        stops.some((item) => item.mealType === "lunch" && !order.includes(item))
      ) {
        continue;
      }
      nodes += 1;
      const minutes =
        (index ? router.leg(order[index - 1], stop) : router.start(stop))?.minutes ?? 0;
      const step = visit(stop, cursor + minutes + TRANSFER_BUFFER_MIN);
      order.push(stop);
      search(order, cost + minutes + step.cost, step.leave);
      order.pop();
    }
  };
  search([], 0, begin);
  return best;
}

/** 当天收尾或正餐比合理时间晚了多少分钟；傍晚以后才到达的那天不算 */
export function overtime(
  stops: Stop[],
  forecast: DayForecast,
): { minutes: number; issues: string[] } {
  if ((forecast.stops[0]?.start.p50 ?? 0) > 18 * 60) {
    return { minutes: 0, issues: [] };
  }
  const issues: string[] = [];
  let minutes = 0;
  const add = (late: number, text: string) => {
    if (late > 0) {
      minutes += late;
      issues.push(text);
    }
  };
  add(forecast.finish.p50 - LATEST_FINISH, `要到 ${toClock(forecast.finish.p50)} 才结束`);
  stops.forEach((stop, i) => {
    if (stop.mealType === "lunch" || stop.mealType === "dinner") {
      const start = forecast.stops[i].start.p50;
      add(
        start - minutesOf(MEAL_WINDOWS[stop.mealType].to) - LATE_MEAL,
        `${stop.mealType === "lunch" ? "午饭" : "晚饭"}要到 ${toClock(start)} 才吃上`,
      );
    }
  });
  return { minutes, issues };
}

export const isMustSee = (stop: Stop, request: TripRequest) =>
  request.mustSee
    .split(/[，,、\s]+/)
    .some((name) => name.length > 1 && stop.place.name.includes(name));

/** 成功率达不到目标时给出改法；已经够稳或找不到改进时返回 null */
export function fortifyDay(
  day: Day,
  trip: TripFrame,
  request: TripRequest,
  condition: Condition = "auto",
  { comfort = false } = {},
): FortifyPlan | null {
  const initial = simulateDay(day, day, trip, request, condition, { traced: false });
  const strain = (stops: Stop[], result: DayForecast) =>
    comfort ? overtime(stops, result).minutes : 0;
  if (
    !day.stops.length ||
    (initial.success >= TARGET_SUCCESS && !strain(day.stops, initial))
  ) {
    return null;
  }
  const router = createRouter(day, trip);
  interface Variant {
    stops: Stop[];
    result: DayForecast;
    /** 成功率接近 0 时差别不大，用平均超时分钟数引导搜索方向 */
    value: number;
  }
  const evaluate = (stops: Stop[]): Variant => {
    const result = simulateDay(day, router.route(stops), trip, request, condition, {
      runs: 400,
      traced: false,
    });
    return {
      stops,
      result,
      value: result.success - result.overrun * 0.004 - strain(stops, result) * 0.004,
    };
  };
  const arrange = (stops: Stop[]) => bestOrder(stops, day, trip, request, router);
  const original = new Map(day.stops.map((stop) => [stop.place.id, stop.durationMin]));

  let current = evaluate(day.stops);
  const reordered = evaluate(arrange(day.stops));
  if (reordered.value > current.value + 0.02) {
    current = reordered;
  }
  const arrival = trip.intercity?.outbound?.arrive ?? request.arrivalTime;
  const departure = trip.intercity?.inbound?.depart ?? request.departureTime;
  // 到得很晚或走得很早的那天可以一个景点都不排，也不必凑齐两顿正餐
  const sightsNeeded = needsSight(day.day, trip.days.length, arrival, departure) ? 1 : 0;
  const mealsNeeded: (string | null)[] = requiredMeals(
    day.day,
    trip.days.length,
    arrival,
    departure,
  );
  const dropped: Stop[] = [];
  for (let step = 0; step < MAX_STEPS; step += 1) {
    if (
      current.result.success >= TARGET_SUCCESS &&
      !strain(current.stops, current.result)
    ) {
      break;
    }
    const options: { variant: Variant; net: number; drop?: Stop }[] = [];
    current.stops.forEach((stop, index) => {
      if (stop.locked) {
        return;
      }
      const floor = Math.max(
        stop.kind === "meal" ? 45 : 30,
        (original.get(stop.place.id) ?? stop.durationMin) * 0.6,
      );
      if (stop.durationMin - 15 >= floor) {
        const variant = evaluate(
          current.stops.map((item, i) =>
            i === index ? { ...item, durationMin: item.durationMin - 15 } : item,
          ),
        );
        options.push({ variant, net: variant.value - current.value - 0.01 });
      }
      const sights = current.stops.filter((item) => item.kind === "sight").length;
      const optional =
        stop.kind === "sight"
          ? sights > sightsNeeded
          : stop.kind === "meal"
            ? !mealsNeeded.includes(stop.mealType)
            : index > 0;
      if (optional && !isMustSee(stop, request) && current.stops.length > 1) {
        const variant = evaluate(arrange(current.stops.filter((_, i) => i !== index)));
        // 计划停留越久说明越重要，去掉它的代价也越大
        const cost =
          stop.kind === "meal"
            ? 0.12
            : 0.1 + (original.get(stop.place.id) ?? stop.durationMin) / 500;
        options.push({ variant, net: variant.value - current.value - cost, drop: stop });
      }
    });
    const best = options.sort((a, b) => b.net - a.net)[0];
    if (!best || best.net <= 0) {
      break;
    }
    current = best.variant;
    if (best.drop) {
      dropped.push(best.drop);
    }
  }

  const kept = day.stops.filter((stop) => !dropped.includes(stop));
  const moved = current.stops.some((stop, i) => stop.place.id !== kept[i]?.place.id);
  const actions = [
    ...(moved
      ? [`顺序改为 ${current.stops.map((stop) => shortName(stop)).join(" → ")}`]
      : []),
    ...dropped.map((stop) => `去掉「${stop.place.name}」，移到备选`),
    ...current.stops.flatMap((stop) => {
      const before = original.get(stop.place.id) ?? stop.durationMin;
      return before === stop.durationMin
        ? []
        : [`「${stop.place.name}」停留 ${before} → ${stop.durationMin} 分钟`];
    }),
  ];
  return actions.length
    ? {
        day: day.day,
        stops: current.stops,
        route: router.route(current.stops),
        dropped,
        actions,
        before: initial.success,
        after: current.result.success,
      }
    : null;
}

/** 界面与提示里使用的短名：去掉分店括号 */
export const shortName = (stop: Pick<Stop, "place">) =>
  stop.place.name.replace(/[（(].*?[）)]/g, "").slice(0, 12) || stop.place.name;

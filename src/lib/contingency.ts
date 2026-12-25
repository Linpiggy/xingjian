/**
 * 旅途突发应对：根据事件类型，对“还没去的站点”生成几套可执行方案并预估后果。
 * 只使用行程内与 Agent 检索过的真实候选；最终时刻由服务端用真实路线重排。
 */
import { shortPlace } from "./format";
import { distanceMeters } from "./geo";
import { describeOpening } from "./opening";
import { replacementStop } from "./replacement";
import { isBlocking, scheduleDay } from "./schedule";
import type { Day, Leg, Place, Stop, Trip, TripRequest } from "./schema";
import { estimateLeg } from "./simulate";
import { toClock, toMinutes } from "./time";

export type Incident = "late" | "rain" | "closed" | "tired";

export const INCIDENT_TEXT: Record<Incident, string> = {
  late: "耽误了时间",
  rain: "下雨了",
  closed: "下一站没开",
  tired: "走不动了",
};

/** 户外站点最少停留；室内场馆待得太短等于没去 */
const SHORT_STAY_MIN = 30;
const INDOOR_STAY_MIN = 60;

/** 去掉一站的理由，按同行人说 */
const LIGHTER: Partial<Record<TripRequest["travelerType"], string>> = {
  elderly: "少走一站，爸妈能多歇会儿。",
  family: "少走一站，孩子能多歇会儿。",
};

export interface Remedy {
  id: string;
  title: string;
  detail: string;
  /** 当天完整站点（含已走完的） */
  stops: Stop[];
  finish: string;
  conflicts: string[];
}

const INDOOR =
  /博物|美术|展览|展馆|科技馆|图书馆|文化宫|商场|购物|剧场|剧院|水族|海洋馆|纪念馆|艺术|书店|书城/;
const NOT_VISITABLE =
  /道路名|地名|门牌|出入口|停车场|码头|公交|地铁|厕所|售票|文创|商店|纪念品/;

export function isIndoor(place: Pick<Place, "name" | "type">): boolean {
  return INDOOR.test(`${place.name}${place.type ?? ""}`);
}

const venue = (name: string) =>
  name
    .replace(/[（(].*$/u, "")
    .split(/[-—]/u)[0]
    .trim();

/** 同一座场馆的不同展厅：当天已经去了主馆，就不再当作另一个去处 */
function sameVenue(a: Place, b: Place): boolean {
  const [first, second] = [venue(a.name), venue(b.name)];
  return (
    isIndoor(a) && isIndoor(b) && (first.startsWith(second) || second.startsWith(first))
  );
}

/** 距离近且评分高的候选，最合适的在前；已经用过的地点不重复 */
function nearby(
  stop: Stop,
  candidates: Place[],
  used: Map<string, Place>,
  accept: (place: Place) => boolean,
): Place[] {
  const cost = (place: Place) =>
    distanceMeters(stop.place.location, place.location) - (place.rating ?? 3.5) * 800;
  return candidates
    .filter(
      (place) =>
        !used.has(place.id) &&
        ![...used.values()].some((other) => sameVenue(place, other)) &&
        !NOT_VISITABLE.test(`${place.name}${place.type ?? ""}`) &&
        accept(place) &&
        distanceMeters(stop.place.location, place.location) < 15_000,
    )
    .sort((a, b) => cost(a) - cost(b));
}

/** 用已有路线（缺的按距离估算）快速推演剩余行程 */
export function estimateRest(
  trip: Trip,
  request: TripRequest,
  day: Day,
  stops: Stop[],
  doneCount: number,
  now: string,
): { finish: string; conflicts: string[] } {
  const known = new Map<string, Leg>();
  day.legs.forEach((leg, i) => {
    known.set(`${day.stops[i].place.id}>${day.stops[i + 1].place.id}`, leg);
  });
  const legBetween = (from: Stop, to: Stop) =>
    known.get(`${from.place.id}>${to.place.id}`) ?? estimateLeg(from, to);
  const rest = stops.slice(doneCount);
  const isLast = day.day === trip.days.length;
  const { slots, warnings } = scheduleDay(
    request.pace,
    rest,
    rest.slice(1).map((stop, i) => legBetween(rest[i], stop)),
    {
      date: day.date,
      arrival: now,
      arrivalSettle: 0,
      startLeg: doneCount > 0 ? legBetween(stops[doneCount - 1], rest[0]) : day.startLeg,
      departure: isLast
        ? (trip.intercity?.inbound?.depart ?? request.departureTime)
        : null,
      departureLeg: isLast ? day.endLeg : null,
    },
  );
  return {
    finish: slots[slots.length - 1]?.end ?? now,
    conflicts: [
      ...warnings,
      ...slots.flatMap((slot, i) =>
        slot.warnings
          .filter((text) => isBlocking(text) || /仅剩|偏晚/.test(text))
          .map((text) => `${rest[i].place.name}：${text}`),
      ),
    ],
  };
}

export function planRemedies(input: {
  incident: Incident;
  trip: Trip;
  request: TripRequest;
  day: Day;
  doneCount: number;
  now: string;
}): Remedy[] {
  const { incident, trip, request, day, doneCount, now } = input;
  const done = day.stops.slice(0, doneCount);
  const rest = day.stops.slice(doneCount);
  if (!rest.length) {
    return [];
  }
  const used = new Map(
    trip.days.flatMap((item) =>
      item.stops.map((stop) => [stop.place.id, stop.place] as const),
    ),
  );
  const options: Omit<Remedy, "finish" | "conflicts">[] = [];
  const add = (id: string, title: string, detail: string, next: Stop[]) => {
    if (next.length) {
      options.push({ id, title, detail, stops: [...done, ...next] });
    }
  };
  const compress = (ratio: number) =>
    rest.map((stop) => {
      const floor = stop.kind === "meal" ? 45 : 30;
      const minutes = Math.round((stop.durationMin * ratio) / 5) * 5;
      return stop.locked || stop.durationMin <= floor
        ? stop
        : { ...stop, durationMin: Math.max(floor, minutes) };
    });
  // 可以放弃的站：未锁定的景点，优先放弃最后一个
  const optional = rest
    .map((stop, index) => ({ stop, index }))
    .filter(({ stop }) => stop.kind === "sight" && !stop.locked);

  if (incident === "late") {
    add("keep", "全部保留，整体顺延", "停留时长不变，后面每一站都往后推。", rest);
    add(
      "compress",
      "全部保留，每站少待一会儿",
      "剩余站点停留压缩到约七成，锁定的站点不动。",
      compress(0.7),
    );
    const last = optional[optional.length - 1];
    if (last) {
      add(
        "drop",
        `放弃「${shortPlace(last.stop.place.name)}」`,
        "其余站点按原节奏走，腾出这一站的时间。",
        rest.filter((_, i) => i !== last.index),
      );
    }
  }

  if (incident === "rain") {
    const outdoor = optional.filter(({ stop }) => !isIndoor(stop.place));
    // 逐站换成那个时刻还开着的室内场馆；找不到就去掉这一站，不冒雨也不白跑
    const problems = (stops: Stop[]) =>
      estimateRest(trip, request, day, [...done, ...stops], doneCount, now).conflicts
        .length;
    let indoor = rest;
    const swaps: string[] = [];
    const dropped: string[] = [];
    for (const { stop } of outdoor) {
      const at = indoor.indexOf(stop);
      const without = indoor.toSpliced(at, 1);
      const limit = without.length ? problems(without) : 0;
      const swap = nearby(stop, trip.candidates, used, isIndoor)
        .slice(0, 6)
        .map((place) => ({
          ...replacementStop(stop, place, "因下雨改去的室内"),
          durationMin: Math.max(INDOOR_STAY_MIN, stop.durationMin),
        }))
        .find((item) => problems(indoor.with(at, item)) <= limit);
      if (swap) {
        used.set(swap.place.id, swap.place);
        swaps.push(`${shortPlace(stop.place.name)} → ${shortPlace(swap.place.name)}`);
        indoor = indoor.with(at, swap);
      } else if (without.length) {
        dropped.push(shortPlace(stop.place.name));
        indoor = without;
      }
    }
    if (swaps.length) {
      add(
        "indoor",
        "户外换成附近室内",
        [...swaps, dropped.length ? `去掉${dropped.join("、")}` : ""]
          .filter(Boolean)
          .join("；"),
        indoor,
      );
    }
    const long = outdoor.filter(({ stop }) => stop.durationMin > SHORT_STAY_MIN);
    if (long.length) {
      add(
        "shorten",
        "户外站点缩短一半",
        long.map(({ stop }) => shortPlace(stop.place.name)).join("、"),
        rest.map((stop, index) =>
          long.some((item) => item.index === index)
            ? {
                ...stop,
                durationMin: Math.max(
                  SHORT_STAY_MIN,
                  Math.round(stop.durationMin / 10) * 5,
                ),
              }
            : stop,
        ),
      );
    }
    if (outdoor.length) {
      const kept = rest.filter(
        (_, index) => !outdoor.some((item) => item.index === index),
      );
      add("skip", "放弃剩余户外站点", "只保留室内与用餐安排。", kept);
    }
    if (!outdoor.length) {
      add("keep", "照原计划走", "剩余站点以室内和用餐为主，不受影响。", rest);
    }
  }

  if (incident === "closed") {
    const [next, ...others] = rest;
    const [same] = nearby(
      next,
      trip.candidates,
      used,
      (place) => place.category === (next.kind === "meal" ? "food" : "sight"),
    );
    if (same) {
      add(
        "replace",
        `改去「${shortPlace(same.name)}」`,
        [
          "附近同类",
          same.rating && `评分 ${same.rating}`,
          describeOpening(same, [day.date]) ?? "营业时间未知",
        ]
          .filter(Boolean)
          .join("，"),
        [replacementStop(next, same, "因原地点未开放改去的"), ...others],
      );
    }
    add("skip", `跳过「${shortPlace(next.place.name)}」`, "直接前往再下一站。", others);
  }

  if (incident === "tired") {
    const first = optional[0];
    if (first) {
      add(
        "drop",
        `去掉「${shortPlace(first.stop.place.name)}」`,
        LIGHTER[request.travelerType] ?? "少走一站，后面更从容。",
        rest.filter((_, i) => i !== first.index),
      );
    }
    const dinner = rest.filter((stop) => stop.kind === "meal").slice(-1);
    if (dinner.length && rest.length > 1) {
      add("meal", "只留晚些的一餐", "先回去休息，到饭点再出门。", dinner);
    }
    add("compress", "全部保留，每站少待一会儿", "停留压缩到约七成。", compress(0.7));
  }

  return options
    .map((option) => ({
      ...option,
      ...estimateRest(trip, request, day, option.stops, doneCount, now),
    }))
    .sort((a, b) => a.conflicts.length - b.conflicts.length);
}

/** 延误后的可用时刻；超过当天则停在 23:59 */
export function shiftClock(clock: string, minutes: number): string {
  return toClock(Math.min(23 * 60 + 59, (toMinutes(clock) ?? 0) + minutes));
}

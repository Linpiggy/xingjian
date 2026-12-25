/**
 * 把一天的 1000 次预演变成可以播放的画面：给定时刻，算出每一次里旅行者走到了哪里。
 * 只做时间与位置的换算，不涉及绘制。
 */
import type { Coordinate, Day } from "./schema";
import { ASSUMPTIONS, type DayForecast } from "./simulate";

export interface CrowdTrack {
  day: number;
  forecast: DayForecast;
  /** 节点依次为出发地、各站、车站或住处 */
  nodes: Coordinate[];
  /** 第 i 段从节点 i 到节点 i+1，取自真实路线 */
  edges: Coordinate[][];
  /** 每次预演走不通的时刻，顺利走完的为 Infinity */
  failAt: number[];
  /** 播放的起止时刻（分钟） */
  begin: number;
  end: number;
  depart: number | null;
  /** 没有返程车时，末站回住处的耗时 */
  homeward: number;
}

/** 某一刻的位置：在路上（edge）或停在某个节点（node） */
export type Whereabouts =
  | { kind: "edge"; index: number; progress: number }
  | { kind: "node"; index: number; since: number; until: number };

const EDGE_LIMIT = 90;

/** 按点数均匀抽稀，保留首尾 */
function thin(path: Coordinate[]): Coordinate[] {
  if (path.length <= EDGE_LIMIT) {
    return path;
  }
  const step = (path.length - 1) / (EDGE_LIMIT - 1);
  return Array.from({ length: EDGE_LIMIT }, (_, i) => path[Math.round(i * step)]);
}

export function buildTrack(day: Day, forecast: DayForecast): CrowdTrack | null {
  if (!day.stops.length || !forecast.traces.length) {
    return null;
  }
  const places = day.stops.map((stop) => stop.place.location);
  const link = (path: Coordinate[] | undefined, from: Coordinate, to: Coordinate) =>
    path && path.length >= 2 ? thin(path) : [from, to];
  const start = day.startLeg?.path[0] ?? places[0];
  const last = places[places.length - 1];
  const finish = day.endLeg?.path.at(-1) ?? null;
  const nodes = [start, ...places, ...(finish ? [finish] : [])];
  const edges = [
    link(day.startLeg?.path, start, places[0]),
    ...places.slice(1).map((to, i) => link(day.legs[i]?.path, places[i], to)),
    ...(finish ? [link(day.endLeg?.path, last, finish)] : []),
  ];
  const depart = forecast.train?.depart ?? null;
  const homeward = day.endLeg?.minutes ?? 20;
  const failAt = forecast.traces.map((trace) => {
    if (trace.failedAt === null) {
      return Infinity;
    }
    const arrive = trace.arrive[trace.failedAt];
    // 检票一停，还在路上的人就已经赶不上了
    return depart !== null && trace.failedAt === day.stops.length
      ? Math.min(arrive, depart - ASSUMPTIONS.stationCutoff)
      : arrive;
  });
  const begin = Math.min(...forecast.traces.map((trace) => trace.begin));
  const latest = Math.max(...forecast.traces.map((trace) => trace.leave.at(-1) ?? 0));
  return {
    day: day.day,
    forecast,
    nodes,
    edges,
    failAt,
    begin: Math.floor(begin / 10) * 10,
    end: Math.ceil((depart !== null ? depart + 40 : latest + homeward) / 5) * 5,
    depart,
    homeward,
  };
}

export function locate(track: CrowdTrack, run: number, minute: number): Whereabouts {
  const trace = track.forecast.traces[run];
  const stops = trace.leave.length;
  let left = trace.begin;
  if (minute < left) {
    return { kind: "node", index: 0, since: -Infinity, until: left };
  }
  // 只填了返程时间时车站位置未知，去车站的人留在最后一站
  const known = Math.min(trace.arrive.length, track.nodes.length - 1);
  for (let i = 0; i < known; i += 1) {
    const arrive = trace.arrive[i];
    if (minute < arrive) {
      return {
        kind: "edge",
        index: i,
        progress: Math.max(0, (minute - left) / (arrive - left)),
      };
    }
    const leave = i < stops ? trace.leave[i] : Infinity;
    if (minute < leave) {
      return { kind: "node", index: i + 1, since: arrive, until: leave };
    }
    left = leave;
  }
  if (track.nodes.length <= stops + 1) {
    return {
      kind: "node",
      index: stops,
      since: trace.arrive[stops - 1],
      until: Infinity,
    };
  }
  const progress = (minute - left) / track.homeward;
  return progress < 1
    ? { kind: "edge", index: stops, progress }
    : {
        kind: "node",
        index: stops + 1,
        since: left + track.homeward,
        until: Infinity,
      };
}

/** 到某一刻为止，已经走不通的次数 */
export const failedBy = (track: CrowdTrack, minute: number) =>
  track.failAt.reduce((count, at) => count + (at <= minute ? 1 : 0), 0);

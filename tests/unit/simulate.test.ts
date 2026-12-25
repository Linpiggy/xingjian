import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { planRemedies } from "@/lib/contingency";
import { buildTrack, locate } from "@/lib/crowd";
import { runStats } from "@/lib/run-stats";
import { tripRequestSchema, tripSchema, type AgentSpan } from "@/lib/schema";
import { fortifyDay } from "@/lib/fortify";
import { simulateDay, simulateTrip } from "@/lib/simulate";
import { buildDay, dayToDraft } from "@/server/agent/enrich";
import { AgentSession } from "@/server/agent/session";
import type { AmapClient } from "@/server/providers/amap";
import { explain, retrieve } from "@/server/rag/retriever";

const data = JSON.parse(readFileSync("tests/fixtures/risky-trip.json", "utf8"));
const trip = tripSchema.parse(data.trip);
const request = tripRequestSchema.parse(data.request);
const lastDay = trip.days[1];

describe("行程预演", () => {
  it("同一行程多次预演结果一致", () => {
    expect(simulateTrip(trip, request)).toEqual(simulateTrip(trip, request));
  });

  it("概率有界，分位数有序", () => {
    for (const day of simulateTrip(trip, request).days) {
      expect(day.success).toBeGreaterThanOrEqual(0);
      expect(day.success).toBeLessThanOrEqual(1);
      for (const stop of day.stops) {
        expect(stop.start.p10).toBeLessThanOrEqual(stop.start.p50);
        expect(stop.start.p50).toBeLessThanOrEqual(stop.start.p90);
      }
    }
  });

  it("节假日与暴雨都会降低成功率", () => {
    const normal = simulateTrip(trip, request).success;
    expect(simulateTrip(trip, request, "holiday").success).toBeLessThan(normal);
    expect(simulateTrip(trip, request, "storm").success).toBeLessThan(normal);
  });

  it("返程车越晚越容易赶上", () => {
    const later = structuredClone(trip);
    later.intercity!.inbound!.depart = "22:30";
    const before = simulateDay(lastDay, lastDay, trip, request).train!.catch;
    const after = simulateDay(lastDay, lastDay, later, request).train!.catch;
    expect(after).toBeGreaterThan(before);
  });

  it("加固能提高成功率，且不动锁定站、必去地点和正餐数量", () => {
    const locked = structuredClone(trip);
    const day = locked.days[1];
    const sight = day.stops.find((stop) => stop.place.name.includes("苏堤"))!;
    sight.locked = true;
    const plan = fortifyDay(day, locked, request)!;
    expect(plan.after).toBeGreaterThan(plan.before);
    const kept = plan.stops.find((stop) => stop.place.id === sight.place.id);
    expect(kept?.durationMin).toBe(sight.durationMin);
    const meals = (stops: typeof day.stops) =>
      stops.filter((stop) => stop.kind === "meal").length;
    expect(meals(plan.stops)).toBe(meals(day.stops));
    const first = fortifyDay(trip.days[0], trip, request, "holiday")!;
    expect(first.stops.some((stop) => stop.place.name === "灵隐寺")).toBe(true);
  });

  it("排在关门之后的站点，换个顺序就能走通，不必删减", () => {
    const day = structuredClone(trip.days[0]);
    const [hotel, temple, lunch, wetland] = day.stops;
    // 午饭后先去全天开放的地方，再去 17:30 关门的地方
    wetland.place.openTime = null;
    temple.place.openTime = "08:00-17:30";
    lunch.place.openTime = "11:00-21:00";
    day.stops = [hotel, lunch, wetland, { ...temple, durationMin: 120 }];
    day.legs = day.legs.slice(0, 3).map((leg) => ({ ...leg, minutes: 40 }));
    const plan = fortifyDay(day, trip, request)!;
    expect(plan.before).toBeLessThan(0.5);
    expect(plan.after).toBeGreaterThan(0.9);
    expect(plan.dropped).toEqual([]);
    expect(plan.actions.join()).toContain("顺序改为");
  });

  it("带爸妈同行会降低成功率", () => {
    const usual = simulateTrip(trip, request).days[1].finish.p50;
    expect(simulateTrip(trip, request, "parents").days[1].finish.p50).toBeGreaterThan(
      usual,
    );
  });
});

describe("预演动画", () => {
  /** 一天结束时，每次出行所在的位置都要能画出来 */
  const visible = (day: typeof lastDay) => {
    const track = buildTrack(day, simulateDay(day, day, trip, request))!;
    return track.forecast.traces.every((_, run) => {
      const where = locate(track, run, track.end);
      return (where.kind === "edge" ? track.edges : track.nodes)[where.index];
    });
  };

  it("知道车站时走到车站，不知道时留在最后一站", () => {
    expect(visible(lastDay)).toBe(true);
    expect(visible({ ...lastDay, endLeg: null })).toBe(true);
  });
});

describe("旅途突发应对", () => {
  const base = { trip, request, day: lastDay, doneCount: 2, now: "12:30" };

  it("所有方案都保留已走完的站点，只使用真实候选", () => {
    const known = new Set([
      ...trip.candidates.map((place) => place.id),
      ...trip.days.flatMap((day) => day.stops.map((stop) => stop.place.id)),
    ]);
    for (const incident of ["late", "rain", "closed", "tired"] as const) {
      const remedies = planRemedies({ ...base, incident });
      expect(remedies.length).toBeGreaterThan(0);
      for (const remedy of remedies) {
        expect(remedy.stops.slice(0, 2)).toEqual(lastDay.stops.slice(0, 2));
        expect(remedy.stops.every((stop) => known.has(stop.place.id))).toBe(true);
      }
    }
  });

  it("下雨时只换成到时还开着的室内场馆", () => {
    const swapped = (hours: string) => {
      const changed = structuredClone(trip);
      changed.candidates.push({
        ...lastDay.stops[0].place,
        id: "museum",
        name: "城市博物馆",
        openTime: hours,
      });
      return planRemedies({ ...base, trip: changed, incident: "rain" }).some(
        (item) => item.id === "indoor",
      );
    };
    expect(swapped("09:00-21:00")).toBe(true);
    expect(swapped("09:00-11:00")).toBe(false);
  });

  it("锁定的站点不会被放弃或压缩", () => {
    const day = structuredClone(lastDay);
    day.stops.forEach((stop) => (stop.locked = true));
    const remedies = planRemedies({ ...base, day, incident: "late" });
    expect(remedies.map((item) => item.id)).not.toContain("drop");
    const compressed = remedies.find((item) => item.id === "compress");
    expect(compressed?.stops).toEqual(day.stops);
  });

  it("服务端重排保留已走完站点的时刻，剩余站点从当前时刻之后开始", async () => {
    const route = {
      minutes: 15,
      meters: 1000,
      costCny: 0,
      path: [],
      summary: "测试路线",
    };
    const amap = {
      walking: async () => route,
      transit: async () => route,
      driving: async () => route,
    } as unknown as AmapClient;
    const session = new AgentSession(request, amap, () => undefined, trip);
    const rebuilt = await buildDay(session, dayToDraft(lastDay), {
      doneCount: 2,
      now: "14:00",
      original: lastDay,
    });
    expect(rebuilt.stops.slice(0, 2).map((stop) => stop.start)).toEqual(
      lastDay.stops.slice(0, 2).map((stop) => stop.start),
    );
    expect(rebuilt.legs[0]).toEqual(lastDay.legs[0]);
    expect(rebuilt.stops[2].start >= "14:15").toBe(true);
  });
});

describe("观测指标", () => {
  const span = (patch: Partial<AgentSpan>): AgentSpan => ({
    id: "x",
    kind: "tool",
    name: "search_places",
    label: "",
    round: 0,
    startMs: 0,
    durationMs: 0,
    ok: true,
    summary: "",
    input: "",
    output: "",
    usage: null,
    check: null,
    ...patch,
  });

  it("并行工具的墙钟时间只计一次，未提供的用量不当作 0", () => {
    const stats = runStats([
      span({ kind: "llm", durationMs: 1000 }),
      span({ startMs: 1000, durationMs: 2000 }),
      span({ startMs: 1500, durationMs: 1000, ok: false }),
      span({ startMs: 4000, durationMs: 500 }),
    ]);
    expect(stats.toolWallMs).toBe(2500);
    expect(stats.toolSumMs).toBe(3500);
    expect(stats.totalMs).toBe(4500);
    expect(stats.rejected).toBe(1);
    expect(stats.prompt).toBeNull();
  });

  it("检索解释与正式检索的排序一致", () => {
    const hits = explain("灵隐寺 门票", "杭州");
    expect(hits.map((hit) => hit.id)).toEqual(
      retrieve("灵隐寺 门票", "杭州").map((hit) => hit.id),
    );
    expect(hits[0].terms.length).toBeGreaterThan(0);
  });
});

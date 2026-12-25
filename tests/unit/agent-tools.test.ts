import { describe, expect, it } from "vitest";
import type { AgentEvent, Place, Trip, TripRequest } from "@/lib/schema";
import { computeBudget } from "@/server/agent/enrich";
import { AgentSession } from "@/server/agent/session";
import { relabelMeals } from "@/server/agent/enrich";
import { tools, toolSpecs } from "@/server/agent/tools";
import { executeTool } from "@/server/agent/run-agent";
import { AmapClient, type RouteResult } from "@/server/providers/amap";

const request: TripRequest = {
  city: "杭州",
  startDate: "2026-11-08",
  days: 2,
  travelers: 2,
  travelerType: "couple",
  budgetPerPerson: null,
  pace: "relaxed",
  interests: [],
  mustSee: "",
  foodPreference: "",
  notes: "",
  accessibility: false,
  arrivalTime: null,
  departureTime: null,
  hotelName: "",
  origin: "",
};

function place(id: string, lng: number, extra: Partial<Place> = {}): Place {
  return {
    id,
    name: `地点${id}`,
    address: null,
    location: [lng, 30.25],
    type: null,
    rating: null,
    avgCost: null,
    openTime: null,
    photos: [],
    citycode: "0571",
    adcode: "330106",
    category: "sight",
    signatureDishes: [],
    tel: null,
    ...extra,
  };
}

/** 测试替身：不发网络请求，返回固定路线 */
const fakeAmap = {
  walking: async (): Promise<RouteResult> => ({
    minutes: 12,
    meters: 900,
    costCny: 0,
    path: [],
    summary: "步行",
  }),
  driving: async (): Promise<RouteResult> => ({
    minutes: 20,
    meters: 6000,
    costCny: 30,
    path: [],
    summary: "打车",
  }),
  transit: async (): Promise<RouteResult> => ({
    minutes: 35,
    meters: 6000,
    costCny: 3,
    path: [],
    summary: "地铁1号线",
  }),
} as unknown as AmapClient;

function session(withHotel = true, previous: Trip | null = null) {
  const events: AgentEvent[] = [];
  const s = new AgentSession(request, fakeAmap, (event) => events.push(event), previous);
  s.register([
    place("h1", 120.16, { category: "hotel", name: "测试酒店" }),
    place("s1", 120.15),
    place("s2", 120.155),
    place("r1", 120.152, { avgCost: 80 }),
    place("r2", 120.2, { avgCost: 120 }),
    place("s3", 120.3),
    place("s4", 120.31),
  ]);
  if (withHotel) {
    s.hotel = {
      place: s.places.get("h1")!,
      reason: "",
      pricePerNightCny: 300,
      userProvided: false,
    };
  }
  return { s, events };
}

const validDay = (day = 1, sights: [string, string] = ["s1", "s2"]) =>
  tools.save_day_plan.schema.parse({
    day,
    theme: "湖边",
    summary: "",
    stops: [
      stop(sights[0], "sight"),
      stop("r1", "meal", "lunch"),
      stop(sights[1], "sight"),
      stop("r2", "meal", "dinner"),
    ],
  });

const stop = (
  placeId: string,
  kind: "sight" | "meal",
  mealType: "lunch" | "dinner" | null = null,
) => ({
  placeId,
  kind,
  mealType,
  durationMin: kind === "meal" ? 60 : 90,
  title: placeId,
  description: "说明 https://bad.example",
  highlights: [],
  tips: [],
  ticketCny: kind === "sight" ? 50 : null,
  mealCny: null,
  dishes: [],
  citations: ["unknown-id"],
});

describe("agent tools", () => {
  it("exposes JSON schemas for function calling", () => {
    const specs = toolSpecs();
    expect(specs.map((spec) => spec.name)).toContain("save_day_plan");
    expect(specs.every((spec) => spec.parameters.type === "object")).toBe(true);
  });

  it("rejects places that did not come from a search", async () => {
    const { s } = session();
    const outcome = await tools.save_day_plan.run(
      tools.save_day_plan.schema.parse({
        day: 1,
        theme: "测试",
        summary: "",
        stops: [
          stop("fake", "sight"),
          stop("r1", "meal", "lunch"),
          stop("r2", "meal", "dinner"),
        ],
      }),
      s,
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.content).toContain("不是检索结果中的真实地点");
  });

  it("requires lunch and dinner", async () => {
    const { s } = session();
    const outcome = await tools.save_day_plan.run(
      tools.save_day_plan.schema.parse({
        day: 1,
        theme: "测试",
        summary: "",
        stops: [stop("s1", "sight"), stop("s2", "sight")],
      }),
      s,
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.content).toContain("午餐");
  });

  it("schedules a valid day with real legs, sanitizes text and drops unknown citations", async () => {
    const { s, events } = session();
    const outcome = await tools.save_day_plan.run(
      tools.save_day_plan.schema.parse({
        day: 1,
        theme: "湖边",
        summary: "",
        stops: [
          stop("s1", "sight"),
          stop("r1", "meal", "lunch"),
          stop("s2", "sight"),
          stop("r2", "meal", "dinner"),
        ],
      }),
      s,
    );
    expect(outcome.ok).toBe(true);
    const day = s.days.get(1)!;
    expect(day.legs).toHaveLength(3);
    expect(day.legs[0].mode).toBe("walking");
    expect(day.stops[0].description).not.toContain("http");
    expect(day.stops[0].citations).toEqual([]);
    expect(day.stops[1].mealCny).toBe(80);
    expect(events.some((event) => event.type === "day")).toBe(true);
  });

  it("requires a hotel before planning multi-day trips", async () => {
    const { s } = session(false);
    const outcome = await tools.save_day_plan.run(validDay(), s);
    expect(outcome.content).toContain("set_hotel");
  });

  it("adds hotel legs except after the last day", async () => {
    const { s } = session();
    await tools.save_day_plan.run(validDay(1), s);
    await tools.save_day_plan.run(validDay(2, ["s3", "s4"]), s);
    expect(s.days.get(1)!.startLeg).not.toBeNull();
    expect(s.days.get(1)!.endLeg).not.toBeNull();
    expect(s.days.get(2)!.endLeg).toBeNull();
  });

  it("keeps stops the user locked when revising", async () => {
    const { s } = session();
    await tools.save_day_plan.run(validDay(1), s);
    await tools.save_day_plan.run(validDay(2, ["s3", "s4"]), s);
    const locked = s.days.get(1)!;
    const previous = {
      days: [
        {
          ...locked,
          stops: locked.stops.map((item, i) => ({ ...item, locked: i === 0 })),
        },
      ],
      citations: [],
      candidates: [],
      hotel: s.hotel,
    } as unknown as Trip;
    const revise = session(true, previous).s;
    const outcome = await tools.save_day_plan.run(
      tools.save_day_plan.schema.parse({
        day: 1,
        theme: "改",
        summary: "",
        stops: [
          stop("s2", "sight"),
          stop("r1", "meal", "lunch"),
          stop("r2", "meal", "dinner"),
        ],
      }),
      revise,
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.content).toContain("锁定");
  });

  it("relabels a lunch that starts after 15:00 as an afternoon snack", async () => {
    const { s } = session();
    const longSight = { ...stop("s1", "sight"), durationMin: 360 };
    const outcome = await tools.save_day_plan.run(
      tools.save_day_plan.schema.parse({
        day: 1,
        theme: "长线",
        summary: "",
        stops: [longSight, stop("r1", "meal", "lunch"), stop("r2", "meal", "dinner")],
      }),
      s,
    );
    // 规划途中仍按午餐处理：太晚会被退回，交付时才改标
    expect(outcome.check?.issues.join()).toContain("才吃上");
    const lunch = relabelMeals(s.days.get(1)!).stops[1];
    expect(lunch.mealType).toBe("snack");
    expect(lunch.warnings.join()).toContain("下午点心");
  });

  it("refuses to finalize before every day is planned", async () => {
    const { s } = session();
    const outcome = await tools.finalize_trip.run(
      tools.finalize_trip.schema.parse({ title: "t", subtitle: "", overview: "" }),
      s,
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.content).toContain("第 1、2 天");
  });

  it("总览提到没排进行程的餐厅时退回一次，改好即可交付", async () => {
    const { s } = session();
    s.register([place("r9", 120.16, { category: "food", name: "山外山菜馆(玉泉店)" })]);
    await tools.save_day_plan.run(validDay(1), s);
    await tools.save_day_plan.run(validDay(2, ["s3", "s4"]), s);
    const finalize = (overview: string) =>
      tools.finalize_trip.run(
        tools.finalize_trip.schema.parse({ title: "t", subtitle: "", overview }),
        s,
      );
    const first = await finalize("第二天中午在山外山菜馆吃饭。");
    expect(first.ok).toBe(false);
    expect(first.summary).toContain("山外山菜馆");
    expect((await finalize("两天都住在湖边。")).ok).toBe(true);
  });
});

describe("budget", () => {
  it("keeps unknown costs out of the total instead of treating them as zero", () => {
    const budget = computeBudget([], 3, null, "");
    expect(budget.hotel).toBe(0);
    expect(budget.total).toBe(0);
  });

  it("splits hotel rooms per person", () => {
    const day = {
      day: 1,
      date: "2026-11-08",
      theme: "",
      summary: "",
      stops: [],
      legs: [],
      weather: null,
      warnings: [],
      startLeg: null,
      endLeg: null,
    };
    const budget = computeBudget(
      [day, { ...day, day: 2 }, { ...day, day: 3 }],
      3,
      400,
      "",
    );
    // 2 晚 × 2 间 × 400 / 3 人
    expect(budget.hotel).toBe(533);
  });
});

describe("目的地没有地图数据", () => {
  const uncovered = new AmapClient("key", (async () =>
    Response.json({ status: "0", infocode: "10045" })) as unknown as typeof fetch);
  const call = {
    id: "c1",
    name: "search_places",
    arguments: JSON.stringify({ keyword: "景点" }),
  };

  it("一个地点都查不到时直接结束，并说明原因", async () => {
    const s = new AgentSession(request, uncovered, () => undefined, null);
    await expect(executeTool(call, s)).rejects.toThrow("没有可用的地图数据");
  });

  it("已经查到地点后，单次失败只反馈给模型", async () => {
    const s = new AgentSession(request, uncovered, () => undefined, null);
    s.register([place("s1", 120.15)]);
    expect(await executeTool(call, s)).toMatchObject({ ok: false });
  });
});

describe("提交后预演，走不通就退回修改", () => {
  /** s2 在 12:00 关门，却排在午饭之后 */
  const closing = () => {
    const { s, events } = session();
    s.register([place("s2", 120.155, { openTime: "09:00-12:00", name: "早关门的馆" })]);
    return { s, events };
  };
  const adjust = (args: Record<string, unknown>) =>
    tools.adjust_day.schema.parse({
      day: 1,
      reason: "换顺序",
      summary: "新的概述",
      ...args,
    });

  it("退回时说明原因，并给出可以直接采用的改法", async () => {
    const { s } = closing();
    const outcome = await tools.save_day_plan.run(validDay(), s);
    expect(outcome.ok).toBe(false);
    expect(outcome.check).toMatchObject({ day: 1, attempt: 1, passed: false });
    expect(outcome.check?.issues.join()).toContain("早关门的馆");
    const reply = JSON.parse(outcome.content);
    expect(reply.status).toBe("needs_fix");
    const order = reply.suggestion.stops.map((item: { placeId: string }) => item.placeId);
    expect(order.indexOf("s2")).toBeLessThan(order.indexOf("r1"));

    const fixed = await tools.adjust_day.run(
      adjust({ stops: reply.suggestion.stops }),
      s,
    );
    expect(fixed.ok).toBe(true);
    expect(fixed.check).toMatchObject({ attempt: 2, passed: true });
    expect(s.days.get(1)?.summary).toBe("新的概述");
    // 只换顺序，不丢失原来写好的内容
    expect(s.days.get(1)?.stops[0].description).toContain("说明");
  });

  it("adjust_day 不能塞进新地点，也不能漏掉正餐", async () => {
    const { s } = closing();
    await tools.save_day_plan.run(validDay(), s);
    const added = await tools.adjust_day.run(
      adjust({ stops: [{ placeId: "s4", durationMin: 60 }] }),
      s,
    );
    expect(added.content).toContain("save_day_plan");
    const missing = await tools.adjust_day.run(
      adjust({ stops: [{ placeId: "s1", durationMin: 60 }] }),
      s,
    );
    expect(missing.content).toContain("午餐");
    // 失败的提交不影响已经保存的安排
    expect(s.days.get(1)?.stops).toHaveLength(4);
  });

  it("模型没有改好时，交付前由算法兜底并注明", async () => {
    const { s } = closing();
    await tools.save_day_plan.run(validDay(1), s);
    await tools.save_day_plan.run(validDay(2, ["s3", "s4"]), s);
    const finalize = (extra: object) =>
      tools.finalize_trip.run(
        tools.finalize_trip.schema.parse({
          title: "测试",
          subtitle: "",
          overview: "",
          ...extra,
        }),
        s,
      );
    // 安排变了，先让模型按新顺序改写文字
    const returned = await finalize({});
    expect(returned.ok).toBe(false);
    expect(returned.content).toContain("schedule");
    const done = await finalize({ daySummaries: [{ day: 1, summary: "改写后的概述" }] });
    expect(done.summary).toContain("自动加固第 1 天");
    expect(s.finalTrip!.days[0].summary).toBe("改写后的概述");
    const stops = s.finalTrip!.days[0].stops;
    expect(stops.flatMap((item) => item.warnings).join()).not.toContain("停止入场");
  });

  it("两天互换景点时，先让出再提交就不算重复", async () => {
    const { s } = session();
    await tools.save_day_plan.run(validDay(1), s);
    await tools.save_day_plan.run(validDay(2, ["s3", "s4"]), s);
    s.claims.delete(1);
    s.claims.delete(2);
    const [first, second] = await Promise.all([
      tools.save_day_plan.run(validDay(1, ["s1", "s3"]), s),
      tools.save_day_plan.run(validDay(2, ["s2", "s4"]), s),
    ]);
    expect(first.content + second.content).not.toContain("已安排在其他天");
    // 同一轮里真的撞车时，后提交的会被发现
    s.claims.clear();
    const clash = await Promise.all([
      tools.save_day_plan.run(validDay(1, ["s1", "s3"]), s),
      tools.save_day_plan.run(validDay(2, ["s1", "s4"]), s),
    ]);
    expect(clash[1].content).toContain("已安排在其他天");
  });
});

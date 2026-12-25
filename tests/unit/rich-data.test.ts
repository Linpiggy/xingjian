import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentEvent, Place, Train, TripRequest } from "@/lib/schema";
import { buildDay, computeBudget } from "@/server/agent/enrich";
import { trainFare } from "@/lib/train";
import { AgentSession } from "@/server/agent/session";
import { tools } from "@/server/agent/tools";
import {
  AmapClient,
  correctTrip,
  groupSeats,
  parseSignatureDishes,
} from "@/server/providers/amap";
import {
  isOfficialSource,
  publishedAt,
  searchTicketPolicy,
  venueName,
  webSearch,
} from "@/server/providers/websearch";

const request: TripRequest = {
  city: "杭州",
  startDate: "2026-11-21",
  days: 2,
  travelers: 2,
  travelerType: "couple",
  budgetPerPerson: null,
  pace: "balanced",
  interests: [],
  mustSee: "",
  foodPreference: "",
  notes: "",
  accessibility: false,
  arrivalTime: null,
  departureTime: null,
  hotelName: "",
  origin: "上海",
};

const train = (trip: string, depart: string, arrive: string): Omit<Train, "date"> => ({
  trip,
  type: "G字头的高铁火车",
  from: "上海虹桥",
  to: "杭州东",
  depart,
  arrive,
  arriveNextDay: false,
  arriveDayOffset: 0,
  minutes: 45,
  seats: [
    { name: "二等座", price: 74, maxPrice: 83 },
    { name: "一等座", price: 119, maxPrice: 126 },
  ],
  legs: [],
  doorToDoorMinutes: 80,
});

function station(name: string, citycode: string): Place {
  return {
    id: name,
    name,
    address: null,
    location: [120.2, 30.29],
    type: "火车站",
    rating: null,
    avgCost: null,
    openTime: null,
    photos: [],
    citycode,
    adcode: null,
    category: "other",
    signatureDishes: [],
    tel: null,
  };
}

const fakeAmap = {
  searchText: async (city: string) => [
    station(`${city}站`, city === "上海" ? "021" : "0571"),
  ],
  railOptions: async () => [
    train("G225", "09:00", "09:45"),
    train("G7639", "21:12", "22:12"),
  ],
} as unknown as AmapClient;

describe("高德数据解析", () => {
  it("提取招牌菜并过滤泛化标签", () => {
    expect(
      parseSignatureDishes("东坡肉,精品西湖醋鱼,特色菜,鸡肉,单人餐,东坡肉,龙井虾仁"),
    ).toEqual(["东坡肉", "西湖醋鱼", "龙井虾仁"]);
    expect(parseSignatureDishes(null)).toEqual([]);
  });

  it("按席别改回标错的动车组字头", () => {
    const seats = (...names: string[]) => names.map((name) => ({ name }));
    expect(correctTrip("T1899", seats("二等座", "一等座", "商务座"))).toBe("G1899");
    expect(correctTrip("K876", seats("二等座", "动卧下铺"))).toBe("D876");
    expect(correctTrip("T109", seats("硬座", "软卧下铺"))).toBe("T109");
    expect(correctTrip("G260", seats("二等座", "商务座"))).toBe("G260");
  });

  it("同一席别合并为价格区间，无座排在最后", () => {
    expect(
      groupSeats([
        { name: "无座", price: 74 },
        { name: "二等座", price: 78 },
        { name: "二等座", price: 74 },
        { name: "一等座", price: 126 },
      ]),
    ).toEqual([
      { name: "二等座", price: 74, maxPrice: 78 },
      { name: "一等座", price: 126, maxPrice: 126 },
      { name: "无座", price: 74, maxPrice: 74 },
    ]);
  });
});

describe("往返车次", () => {
  it("预算按二等座最高档计入往返车票", () => {
    const outbound = { ...train("G225", "09:00", "09:45"), date: "2026-11-21" };
    expect(trainFare(outbound)).toBe(83);
    const budget = computeBudget([], 2, null, "", {
      origin: "上海",
      outbound,
      inbound: { ...outbound, trip: "G7360" },
      note: "",
      arrivalStation: null,
      departureStation: null,
    });
    expect(budget.intercity).toBe(166);
    expect(budget.total).toBe(166);
  });

  it("填了出发城市时，必须先选定车次才能提交每天安排", async () => {
    const session = new AgentSession(request, fakeAmap, () => undefined);
    session.register([
      { ...station("西湖", "0571"), category: "sight" },
      { ...station("楼外楼", "0571"), category: "food" },
      { ...station("知味观", "0571"), category: "food" },
    ]);
    const stop = (
      placeId: string,
      kind: "sight" | "meal",
      mealType: "lunch" | "dinner" | null,
    ) => ({
      placeId,
      kind,
      mealType,
      durationMin: 60,
      title: placeId,
      description: "",
    });
    const outcome = await tools.save_day_plan.run(
      tools.save_day_plan.schema.parse({
        day: 1,
        theme: "湖边",
        summary: "",
        stops: [
          stop("西湖", "sight", null),
          stop("楼外楼", "meal", "lunch"),
          stop("知味观", "meal", "dinner"),
        ],
      }),
      session,
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.content).toContain("search_trains");
  });

  it("查询车次后只能从候选中选择，选定后约束第一天到达与最后一天离开", async () => {
    const events: AgentEvent[] = [];
    const session = new AgentSession(request, fakeAmap, (event) => events.push(event));
    const search = await tools.search_trains.run(
      { direction: "outbound", earliest: "07:00" },
      session,
    );
    expect(search.ok).toBe(true);
    expect(search.content).toContain("out-G225");

    const bad = await tools.set_trains.run(
      { outboundId: "out-G9999", returnId: null, note: "" },
      session,
    );
    expect(bad.ok).toBe(false);

    await tools.search_trains.run({ direction: "return", earliest: "13:00" }, session);
    const good = await tools.set_trains.run(
      { outboundId: "out-G225", returnId: "ret-G7639", note: "上午到、晚上走" },
      session,
    );
    expect(good.ok).toBe(true);
    expect(session.effectiveArrival()).toBe("09:45");
    expect(session.effectiveDeparture()).toBe("21:12");
  });

  it("没有出发城市时不查询车次", async () => {
    const session = new AgentSession(
      { ...request, origin: "" },
      fakeAmap,
      () => undefined,
    );
    const outcome = await tools.search_trains.run(
      { direction: "outbound", earliest: "07:00" },
      session,
    );
    expect(outcome.ok).toBe(false);
  });
});

describe("门票联网核对", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("只按域名判断官方来源", () => {
    expect(isOfficialSource("https://www.hangzhou.gov.cn/art/1.html")).toBe(true);
    expect(isOfficialSource("https://www.dpm.org.cn/visit.html")).toBe(true);
    expect(isOfficialSource("https://www.bmy.com.cn/visit")).toBe(true);
    expect(isOfficialSource("https://you.ctrip.com/sight/1.html")).toBe(false);
    expect(isOfficialSource("https://m.xa.bendibao.com/tour/1.shtm")).toBe(false);
    // .org 和 .org.cn 可以自由注册，第三方内容站不能冒充官方
    expect(isOfficialSource("https://www.tang.org.cn/1.html")).toBe(false);
    expect(isOfficialSource("https://www.lingyinsi.org/ticket")).toBe(false);
    expect(isOfficialSource("https://fakebmy.com.cn/visit")).toBe(false);
  });

  it("从政府网站的网址读出发布时间", () => {
    expect(
      publishedAt("https://wgly.hangzhou.gov.cn/art/2025/11/20/art_1692916.html"),
    ).toBe("2025-11-20");
    expect(publishedAt("http://www.xzbl.gov.cn/cgly/202610/t20261019_5712370.html")).toBe(
      "2026-10",
    );
    expect(publishedAt("https://westlake.hangzhou.gov.cn/art/2026/art_02cd.html")).toBe(
      "2026",
    );
    expect(publishedAt("https://www.dali.gov.cn/dlrmzf/c101650/abc.html")).toBeNull();
  });

  it("用页面里常见的叫法去搜，不带“景区”后缀", () => {
    expect(venueName("雷峰塔景区")).toBe("雷峰塔");
    expect(venueName("秦始皇帝陵博物院(兵马俑)")).toBe("秦始皇帝陵博物院");
    expect(venueName("杭州西湖风景名胜区-断桥残雪")).toBe("断桥残雪");
    expect(venueName("宽窄巷子")).toBe("宽窄巷子");
  });

  it("新公告排在旧攻略前面，与票务无关的官方新闻不采用", async () => {
    vi.stubEnv("TAVILY_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        const { include_domains: government } = JSON.parse(String(init.body)) as {
          include_domains?: string[];
        };
        return Response.json({
          results: government
            ? [
                {
                  title: "灵隐寺春节开放时间",
                  url: "https://www.hzzx.gov.cn/content/2024-02/07/content_1.htm",
                  content: "香花券 30 元，门票另购",
                },
                {
                  title: "灵隐飞来峰景区实行免票的通告",
                  url: "https://wgly.hangzhou.gov.cn/art/2025/11/20/art_1.html",
                  content: "含灵隐寺，自 2025 年 12 月 1 日起免票",
                },
                {
                  title: "灵隐寺腊八施粥",
                  url: "https://www.hzzx.gov.cn/content/2026-01/26/content_2.htm",
                  content: "市民冒雪领粥",
                },
              ]
            : [
                {
                  title: "灵隐寺门票攻略",
                  url: "https://hz.bendibao.com/x",
                  content: "飞来峰 45 元，灵隐寺 30 元",
                },
              ],
        });
      }),
    );
    const results = await searchTicketPolicy("杭州", "灵隐寺");
    expect(results.map((item) => item.title)).toEqual([
      "灵隐飞来峰景区实行免票的通告",
      "灵隐寺春节开放时间",
      "灵隐寺门票攻略",
    ]);
  });

  it("未配置密钥时工具明确失败，门票回退为估算", async () => {
    vi.stubEnv("TAVILY_API_KEY", "");
    const session = new AgentSession(request, fakeAmap, () => undefined);
    session.register([{ ...station("无名塔", "0571"), category: "sight" }]);
    const outcome = await tools.verify_ticket.run({ placeId: "无名塔" }, session);
    expect(outcome.ok).toBe(false);
    expect(outcome.content).toContain("估算");
  });

  it("知识库里有官方出处的条目直接作为依据，并能写进门票来源", async () => {
    vi.stubEnv("TAVILY_API_KEY", "");
    const session = new AgentSession(request, fakeAmap, () => undefined);
    const tower = "雷峰塔景区";
    session.register([{ ...station(tower, "0571"), category: "sight" }]);
    const outcome = await tools.verify_ticket.run({ placeId: tower }, session);
    expect(outcome.ok).toBe(true);
    expect(outcome.content).toContain("雷峰塔 40 元");
    expect(session.knowledge.has("hz-tickets")).toBe(true);
    const day = await buildDay(session, {
      day: 1,
      theme: "",
      summary: "",
      stops: [
        {
          placeId: tower,
          kind: "sight",
          durationMin: 60,
          mealType: null,
          title: "",
          description: "",
          highlights: [],
          tips: [],
          ticketCny: 40,
          mealCny: null,
          dishes: [],
          citations: [],
          ticketSourceId: "hz-tickets",
        },
      ],
    });
    expect(day.stops[0].ticketSource).toMatchObject({
      title: "杭州市园林文物局",
      official: true,
    });
  });

  it("联网失败时仍返回知识库条目；两边都没有时才算失败", async () => {
    vi.stubEnv("TAVILY_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 432 })),
    );
    const session = new AgentSession(request, fakeAmap, () => undefined);
    session.register(
      ["雷峰塔景区", "无名塔"].map((name) => ({
        ...station(name, "0571"),
        category: "sight" as const,
      })),
    );
    const outcome = await tools.verify_ticket.run({ placeId: "雷峰塔景区" }, session);
    expect(outcome.ok).toBe(true);
    expect(outcome.summary).toContain("采用知识库");
    expect(outcome.content).toContain("雷峰塔 40 元");
    await expect(tools.verify_ticket.run({ placeId: "无名塔" }, session)).rejects.toThrow(
      "联网搜索暂不可用",
    );
  });

  it("搜索结果官方来源排前，并只登记可引用的来源", async () => {
    vi.stubEnv("TAVILY_API_KEY", "test-key");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          results: [
            {
              title: "灵隐寺门票攻略",
              url: "https://you.ctrip.com/x",
              content: "门票 75 元",
            },
            {
              title: "飞来峰景区票价",
              url: "https://www.hzwestlake.gov.cn/y",
              content: "飞来峰 45 元",
            },
          ],
        }),
      ),
    );
    const results = await webSearch("灵隐寺 门票");
    expect(results[0].official).toBe(true);
    const session = new AgentSession(request, fakeAmap, () => undefined);
    session.register([{ ...station("灵隐寺", "0571"), category: "sight" }]);
    const outcome = await tools.verify_ticket.run({ placeId: "灵隐寺" }, session);
    expect(outcome.ok).toBe(true);
    expect(session.verifiedSources.get("S1")?.official).toBe(true);
  });
});

describe("中转车次", () => {
  const railway = (
    trip: string,
    from: string,
    dep: string,
    to: string,
    arr: string,
    seconds: number,
    price: number,
  ) => ({
    railway: {
      trip,
      type: "Z字头的直达特快",
      time: String(seconds),
      departure_stop: { name: from, time: dep },
      arrival_stop: { name: to, time: arr },
      spaces: [{ code: "火车硬卧中铺", cost: String(price) }],
    },
  });
  const transport = (segments: unknown[]) =>
    (async () =>
      Response.json({
        status: "1",
        infocode: "10000",
        route: { transits: [{ cost: { duration: "200000" }, segments }] },
      })) as unknown as typeof fetch;

  it("保留每一段车次并按运行时长计算跨天", async () => {
    const amap = new AmapClient(
      "key",
      transport([
        { walking: {} },
        railway("Z297", "张家界西", "2135", "郑州", "0942", 43620, 260),
        { walking: {} },
        railway("Z274", "郑州", "1711", "青岛北", "0507", 42960, 230),
      ]),
    );
    const [train] = await amap.railOptions(
      [110.4, 29.1],
      [120.3, 36.1],
      "0744",
      "0532",
      "2026-11-20",
      "08:00",
    );
    expect(train.legs.map((leg) => leg.trip)).toEqual(["Z297", "Z274"]);
    expect(train.trip).toBe("Z297 → Z274");
    expect(train.from).toBe("张家界西");
    expect(train.to).toBe("青岛北");
    expect(train.arrive).toBe("05:07");
    expect(train.legs[0]).toMatchObject({ departDayOffset: 0, arriveDayOffset: 1 });
    expect(train.legs[1]).toMatchObject({ departDayOffset: 1, arriveDayOffset: 2 });
    expect(train.arriveDayOffset).toBe(2);
    expect(train.minutes).toBe(2 * 1440 + 5 * 60 + 7 - (21 * 60 + 35));
    expect(train.seats).toEqual([]);
    expect(trainFare({ ...train, date: "2026-11-20" })).toBe(490);
  });

  it("市内公交有多条可选线路时，只画采用的那一条", async () => {
    const line = (name: string, polyline: string) => ({
      name,
      polyline: { polyline },
    });
    const amap = new AmapClient(
      "key",
      transport([
        {
          walking: { steps: [{ polyline: { polyline: "118.0,24.0;118.1,24.0" } }] },
          bus: {
            buslines: [
              line("1路(甲--乙)", "118.1,24.0;118.2,24.0"),
              line("2路(甲--乙)", "118.1,24.0;118.15,24.1;118.2,24.0"),
            ],
          },
        },
      ]),
    );
    const route = await amap.transit([118, 24], [118.2, 24], "0592");
    expect(route?.summary).toBe("1路");
    expect(route?.path).toEqual([
      [118, 24],
      [118.1, 24],
      [118.1, 24],
      [118.2, 24],
    ]);
  });

  it("运行超过 24 小时的车次也能算出正确到达日", async () => {
    const amap = new AmapClient(
      "key",
      transport([
        railway("Z288", "昆明", "1003", "杭州", "1400", (27 * 60 + 57) * 60, 421),
      ]),
    );
    const [train] = await amap.railOptions(
      [102.7, 25],
      [120.2, 30.3],
      "0871",
      "0571",
      "2026-11-20",
      "08:00",
    );
    expect(train.arriveDayOffset).toBe(1);
    expect(train.legs).toHaveLength(1);
    expect(train.seats[0].price).toBe(421);
  });

  it("去程跨天到达时拒绝选择", async () => {
    const overnight: Train = {
      ...train("Z297 → Z274", "21:35", "05:07"),
      date: "2026-11-21",
      arriveNextDay: true,
      arriveDayOffset: 2,
    };
    const session = new AgentSession(request, fakeAmap, () => undefined);
    session.trainOptions.set("out-Z297+Z274", overnight);
    const outcome = await tools.set_trains.run(
      { outboundId: "out-Z297+Z274", returnId: null, note: "" },
      session,
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.content).toContain("当天到达");
  });
});

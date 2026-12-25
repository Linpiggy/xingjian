/**
 * 对照评测：同一需求分别交给三组，用同一套检查打分。
 * - 直接问大模型：同一模型一次性输出行程，不给任何工具
 * - Agent，关闭预演闭环：有工具和冲突提示，没有预演、改法建议与交付前兜底（消融）
 * - 行间 Agent：完整流程
 *
 * 每组的行程都按“地点名称 + 顺序 + 起止时刻”重新核对：地点在高德检索，路线重新查询，
 * 再放进同一个预演模拟器。不使用 Agent 自己报告的结果，也不考虑住处接驳，三组口径一致。
 *
 * 运行：npm run evaluate（读取 .env.local，会真实调用模型与高德接口，约 30 分钟）
 * 每份行程和高德的返回都会存下来，中断后可继续，重新打分不再消耗额度；加 --fresh 重新开始。
 * 改了核对规则后用 --rescore，只给已有的行程重新打分。
 * 高德的搜索额度较少，--searches=350 表示最多发起 350 次搜索，到了就停。
 * 输出：docs/evaluation.md 与 src/data/evaluation.json
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { distanceMeters } from "@/lib/geo";
import { openWindows, windowAt } from "@/lib/opening";
import { tripRequestSchema, type Place, type Trip, type TripRequest } from "@/lib/schema";
import { requiredMeals } from "@/lib/schedule";
import { PASS_RATE, simulateDay } from "@/lib/simulate";
import { addDays, formatDateLabel, toMinutes } from "@/lib/time";
import { buildDay, computeLeg } from "@/server/agent/enrich";
import { runAgent } from "@/server/agent/run-agent";
import { AppError } from "@/server/errors";
import { AgentSession } from "@/server/agent/session";
import { llmConfigFromEnv, streamCompletion } from "@/server/llm/client";
import { amapFromEnv, type AmapClient } from "@/server/providers/amap";

interface PlanStop {
  name: string;
  kind: "sight" | "meal";
  start: string;
  end: string;
}

/** 计数类指标为 [命中, 总数] */
type Ratio = [number, number];

interface Metrics {
  /** 整趟行程的预演成功率，没有交付时为 0 */
  success: number;
  delivered: boolean;
  verified: Ratio;
  infeasible: Ratio;
  closed: Ratio;
  meals: Ratio;
  seconds: number;
}

/** 一组交出的行程；days 为 null 表示没有交付 */
interface Plan {
  days: PlanStop[][] | null;
  seconds: number;
}

const GROUPS = [
  { key: "baseline", name: "直接问大模型" },
  { key: "ablation", name: "Agent，关闭预演闭环" },
  { key: "agent", name: "行间 Agent" },
] as const;
type GroupKey = (typeof GROUPS)[number]["key"];

/** 不依赖模拟器的核对项；名称随结果一起写进 JSON，页面直接取用 */
const CHECKS = [
  { key: "verified", label: "地点可核实" },
  { key: "infeasible", label: "路上时间不够" },
  { key: "closed", label: "关门或闭馆" },
  { key: "meals", label: "正餐有着落" },
] as const;

const CACHE = "node_modules/.cache/xingjian-evaluation";
/** 午餐、晚餐开始的合理时段（分钟） */
const MEAL_HOURS = { lunch: [630, 870], dinner: [990, 1290] } as const;
const isMeal = (meal: keyof typeof MEAL_HOURS, start: number) =>
  start >= MEAL_HOURS[meal][0] && start <= MEAL_HOURS[meal][1];
/** 按开始时刻判断是哪一餐；早餐和下午茶不必等正餐开餐 */
const mealAt = (start: number) =>
  isMeal("lunch", start) ? "lunch" : isMeal("dinner", start) ? "dinner" : "snack";

const CASES: { label: string; request: Partial<TripRequest> }[] = [
  {
    label: "杭州 2 天，情侣，必去灵隐寺，19:00 返程",
    request: {
      city: "杭州",
      days: 2,
      mustSee: "灵隐寺",
      interests: ["历史文化", "地道美食"],
      arrivalTime: "10:30",
      departureTime: "19:00",
    },
  },
  {
    label: "北京 3 天，亲子，轻松",
    request: {
      city: "北京",
      days: 3,
      travelerType: "family",
      pace: "relaxed",
      interests: ["历史文化", "亲子游乐"],
    },
  },
  {
    label: "重庆 2 天，朋友，紧凑，看夜景",
    request: {
      city: "重庆",
      days: 2,
      travelerType: "friends",
      pace: "packed",
      interests: ["夜生活", "地道美食", "摄影出片"],
    },
  },
  {
    label: "青岛 2 天，带长辈，轻松",
    request: {
      city: "青岛",
      days: 2,
      travelerType: "elderly",
      pace: "relaxed",
      interests: ["自然风光", "地道美食"],
    },
  },
  {
    label: "西安 2 天，14:00 到，必去兵马俑，19:30 返程",
    request: {
      city: "西安",
      days: 2,
      mustSee: "秦始皇帝陵博物院",
      interests: ["历史文化", "地道美食"],
      arrivalTime: "14:00",
      departureTime: "19:30",
    },
  },
  {
    label: "南京 3 天，亲子",
    request: {
      city: "南京",
      days: 3,
      travelerType: "family",
      interests: ["博物馆", "历史文化"],
    },
  },
  {
    label: "成都 3 天，朋友，必去大熊猫基地",
    request: {
      city: "成都",
      days: 3,
      travelerType: "friends",
      mustSee: "成都大熊猫繁育研究基地",
      interests: ["地道美食", "城市漫步"],
    },
  },
  {
    label: "苏州 1 天，独自，18:00 返程",
    request: {
      city: "苏州",
      days: 1,
      travelers: 1,
      travelerType: "solo",
      interests: ["博物馆", "城市漫步"],
      departureTime: "18:00",
    },
  },
  {
    label: "大理 3 天，情侣",
    request: { city: "大理", days: 3, interests: ["自然风光", "摄影出片"] },
  },
  {
    label: "长沙 2 天，朋友，紧凑，20:00 返程",
    request: {
      city: "长沙",
      days: 2,
      travelerType: "friends",
      pace: "packed",
      interests: ["历史文化", "地道美食", "夜生活"],
      departureTime: "20:00",
    },
  },
];

function loadEnv() {
  if (!existsSync(".env.local")) {
    return;
  }
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const index = line.indexOf("=");
    if (index > 0 && !line.trim().startsWith("#")) {
      process.env[line.slice(0, index).trim()] ??= line.slice(index + 1).trim();
    }
  }
}

function buildRequest(partial: Partial<TripRequest>): TripRequest {
  return tripRequestSchema.parse({
    startDate: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10),
    travelers: 2,
    travelerType: "couple",
    budgetPerPerson: null,
    pace: "balanced",
    interests: [],
    mustSee: "",
    foodPreference: "",
    notes: "",
    accessibility: false,
    ...partial,
  });
}

/** 基线拿到与 Agent 相同的需求，包括日期星期与抵离时间 */
async function askModel(request: TripRequest): Promise<PlanStop[][]> {
  const dates = Array.from({ length: request.days }, (_, i) =>
    formatDateLabel(addDays(request.startDate, i)),
  );
  const result = await streamCompletion(llmConfigFromEnv(), {
    tools: [],
    jsonOutput: true,
    signal: new AbortController().signal,
    onText: () => undefined,
    messages: [
      {
        role: "system",
        content:
          '你是旅行规划助手，安排的行程要能真正执行：注意闭馆日、开放时间、路上耗时和返程时间。只输出 JSON：{"days":[{"stops":[{"name":"真实地点或餐厅全称","kind":"sight 或 meal","start":"HH:mm","end":"HH:mm"}]}]}。每天按时间顺序排列，包含景点与午餐、晚餐。',
      },
      {
        role: "user",
        content: [
          `城市：${request.city}`,
          `日期：${dates.join("、")}，共 ${request.days} 天`,
          `同行：${request.travelerType}，${request.travelers} 人`,
          `节奏：${request.pace}`,
          `兴趣：${request.interests.join("、") || "综合"}`,
          `必去：${request.mustSee || "无"}`,
          `第一天抵达：${request.arrivalTime ? `${request.arrivalTime} 到站` : "不限"}`,
          `最后一天返程：${request.departureTime ? `${request.departureTime} 发车` : "不限"}`,
        ].join("；"),
      },
    ],
  });
  const data = JSON.parse(result.content) as { days?: { stops?: PlanStop[] }[] };
  return (data.days ?? []).map((day) => day.stops ?? []);
}

async function askAgent(request: TripRequest, rehearse: boolean): Promise<PlanStop[][]> {
  const trips: Trip[] = [];
  await runAgent(
    { mode: "plan", request },
    (event) => {
      if (event.type === "trip") {
        trips.push(event.trip);
      }
    },
    new AbortController().signal,
    { rehearse },
  );
  if (!trips.length) {
    throw new Error("没有交付行程");
  }
  return trips[0].days.map((day) =>
    day.stops
      .filter((stop) => stop.kind !== "rest")
      .map((stop) => ({
        name: stop.place.name,
        kind: stop.kind === "meal" ? "meal" : "sight",
        start: stop.start,
        end: stop.end,
      })),
  );
}

/** 有的方案会把车站也写成一站 */
const isStation = (place: Place) => /火车站|机场|汽车站/.test(place.type ?? "");

const normalize = (name: string) => name.replace(/[（(].*?[）)]/g, "").replace(/\s/g, "");

async function findPlace(
  amap: AmapClient,
  city: string,
  name: string,
): Promise<Place | null> {
  const results = await amap.searchText(city, name).catch(() => []);
  const exact = results.find((place) => place.name === name);
  const target = normalize(name);
  return (
    exact ??
    results.find((place) => {
      const found = normalize(place.name);
      return found.includes(target) || target.includes(found);
    }) ??
    null
  );
}

async function measure(
  amap: AmapClient,
  request: TripRequest,
  days: PlanStop[][],
  seconds: number,
): Promise<Metrics> {
  const metrics: Metrics = {
    success: 1,
    delivered: true,
    verified: [0, 0],
    infeasible: [0, 0],
    closed: [0, 0],
    meals: [0, 0],
    seconds,
  };
  const session = new AgentSession(request, amap, () => undefined);
  for (const [index, stops] of days.entries()) {
    const date = addDays(request.startDate, index);
    const startOf = (stop: PlanStop) => toMinutes(stop.start) ?? 0;
    const endOf = (stop: PlanStop) => toMinutes(stop.end) ?? startOf(stop) + 60;
    const eaten = stops.filter((stop) => stop.kind === "meal").map(startOf);
    for (const meal of requiredMeals(
      index + 1,
      request.days,
      request.arrivalTime,
      request.departureTime,
    )) {
      metrics.meals[1] += 1;
      if (eaten.some((time) => isMeal(meal, time))) {
        metrics.meals[0] += 1;
      }
    }
    const places: (Place | null)[] = [];
    for (const stop of stops) {
      const place = await findPlace(amap, request.city, stop.name);
      places.push(place);
      metrics.verified[1] += 1;
      if (!place) {
        continue;
      }
      metrics.verified[0] += 1;
      const windows = openWindows(place, date);
      if (windows) {
        metrics.closed[1] += 1;
        const window = windowAt(windows, startOf(stop));
        if (!window || startOf(stop) < window.open || endOf(stop) > window.close + 10) {
          metrics.closed[0] += 1;
        }
      }
    }
    for (let i = 1; i < stops.length; i += 1) {
      const [from, to] = [places[i - 1], places[i]];
      if (!from || !to) {
        continue;
      }
      const near = distanceMeters(from.location, to.location) <= 1300;
      const route = await (
        near
          ? amap.walking(from.location, to.location)
          : amap.driving(from.location, to.location)
      ).catch(() => null);
      if (route?.minutes != null) {
        metrics.infeasible[1] += 1;
        if (startOf(stops[i]) - endOf(stops[i - 1]) < route.minutes) {
          metrics.infeasible[0] += 1;
        }
      }
    }

    // 找不到的地点不参与预演，已在“地点可核实”中体现
    const found = stops.flatMap((stop, i) => {
      const place = places[i];
      return place ? [{ stop, place }] : [];
    });
    // 开头的到达站不算游览；结尾的出发站是终点，按去车站的真实路程计算
    if (index === 0 && found[0] && isStation(found[0].place)) {
      found.shift();
    }
    const last = found.at(-1);
    const station =
      index === days.length - 1 && last && isStation(last.place) ? found.pop()! : null;
    if (!found.length) {
      metrics.success = 0;
      continue;
    }
    session.register(found.map(({ place }) => place));
    const day = await buildDay(session, {
      day: index + 1,
      theme: "",
      summary: "",
      stops: found.map(({ stop, place }) => ({
        placeId: place.id,
        kind: stop.kind === "meal" ? "meal" : "sight",
        mealType: stop.kind === "meal" ? mealAt(startOf(stop)) : null,
        durationMin: Math.max(15, endOf(stop) - startOf(stop)),
        title: "",
        description: "",
        highlights: [],
        tips: [],
        ticketCny: null,
        mealCny: null,
        dishes: [],
        citations: [],
      })),
    });
    metrics.success *= simulateDay(
      {
        ...day,
        stops: day.stops.map((stop, i) => ({ ...stop, start: found[i].stop.start })),
      },
      station
        ? {
            ...day,
            endLeg: await computeLeg(session, found.at(-1)!.place, station.place),
          }
        : day,
      { days: { length: request.days }, intercity: null, hotel: null },
      request,
      "auto",
      { startAt: startOf(found[0].stop) },
    ).success;
  }
  return metrics;
}

const FAILED = (seconds: number): Metrics => ({
  success: 0,
  delivered: false,
  verified: [0, 0],
  infeasible: [0, 0],
  closed: [0, 0],
  meals: [0, 0],
  seconds,
});

const PLANNERS: Record<GroupKey, (request: TripRequest) => Promise<PlanStop[][]>> = {
  baseline: (request) => askModel(request).catch(() => askModel(request)),
  ablation: (request) => askAgent(request, false),
  agent: (request) => askAgent(request, true),
};

async function makePlan(group: GroupKey, request: TripRequest): Promise<Plan> {
  const startedAt = Date.now();
  const seconds = () => (Date.now() - startedAt) / 1000;
  calls.timed = true;
  try {
    return { days: await PLANNERS[group](request), seconds: seconds() };
  } catch (error) {
    // 欠费、限流、断网不是方案的失败：中止评测，不计分也不覆盖已有报告，恢复后可续跑
    if (error instanceof AppError && error.code !== "ai_invalid") {
      throw error;
    }
    console.error("  未交付：", error instanceof Error ? error.message : error);
    return { days: null, seconds: seconds() };
  } finally {
    calls.timed = false;
  }
}

/**
 * 相同的高德查询只发一次：三组会搜到许多相同的地点，重新打分也不必再问。
 * 规划时命中也按原来的耗时返回，不影响各组用时的比较。
 */
const calls = { searches: 0, others: 0, timed: false };
function saveAmapCalls(budget: number) {
  const send = globalThis.fetch;
  mkdirSync(`${CACHE}/amap`, { recursive: true });
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.hostname !== "restapi.amap.com") {
      return send(input, init);
    }
    const search = url.pathname.startsWith("/v5/place");
    const known = new URL(url);
    known.searchParams.delete("key");
    const file = `${CACHE}/amap/${createHash("sha1").update(known.href).digest("hex")}.json`;
    if (existsSync(file)) {
      const saved = JSON.parse(readFileSync(file, "utf8")) as {
        ms: number;
        body: string;
      };
      if (calls.timed) {
        await new Promise((resolve) => setTimeout(resolve, saved.ms));
      }
      return new Response(saved.body);
    }
    if (search && calls.searches >= budget) {
      console.error(`已用满 ${budget} 次搜索，先停在这里；再次运行会接着做`);
      process.exit(1);
    }
    calls[search ? "searches" : "others"] += 1;
    const startedAt = Date.now();
    const response = await send(input, init);
    const body = await response.text();
    if (response.ok && (JSON.parse(body) as { status?: string }).status === "1") {
      writeFileSync(file, JSON.stringify({ ms: Date.now() - startedAt, body }));
    }
    return new Response(body, { status: response.status });
  };
}

const percent = ([part, total]: Ratio) =>
  total ? `${Math.round((part / total) * 100)}%（${part}/${total}）` : "—";
const rate = (value: number) => `${Math.round(value * 100)}%`;
const mean = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);

function summarize(list: Metrics[]) {
  const total = (key: (typeof CHECKS)[number]["key"]): Ratio => [
    list.reduce((sum, item) => sum + item[key][0], 0),
    list.reduce((sum, item) => sum + item[key][1], 0),
  ];
  return {
    success: Math.round(mean(list.map((item) => item.success)) * 1000) / 1000,
    steady: [
      list.filter((item) => item.success >= PASS_RATE).length,
      list.length,
    ] as Ratio,
    seconds: Math.round(mean(list.map((item) => item.seconds))),
    checks: CHECKS.map(({ key, label }) => ({ label, ratio: total(key) })),
  };
}

async function main() {
  loadEnv();
  if (process.argv.includes("--fresh")) {
    rmSync(CACHE, { recursive: true, force: true });
  }
  const budget = process.argv.find((item) => item.startsWith("--searches="));
  saveAmapCalls(budget ? Number(budget.split("=")[1]) : Infinity);
  const amap = amapFromEnv();
  const results: { label: string; metrics: Record<GroupKey, Metrics> }[] = [];
  for (const [index, item] of CASES.entries()) {
    const file = `${CACHE}/${index}.json`;
    const saved = (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {}) as {
      request?: TripRequest;
      plans?: Partial<Record<GroupKey, Plan>>;
      metrics?: Partial<Record<GroupKey, Metrics>>;
    };
    const request = (saved.request ??= buildRequest(item.request));
    const plans = (saved.plans ??= {});
    const metrics = (saved.metrics ??= {}) as Record<GroupKey, Metrics>;
    if (process.argv.includes("--rescore")) {
      for (const { key } of GROUPS) {
        if (plans[key]) {
          delete saved.metrics[key];
        }
      }
    }
    for (const { key, name } of GROUPS) {
      if (metrics[key]) {
        continue;
      }
      console.error(`== ${item.label}：${name}`);
      const plan = (plans[key] ??= await makePlan(key, request));
      writeFileSync(file, JSON.stringify(saved));
      metrics[key] = plan.days
        ? await measure(amap, request, plan.days, plan.seconds)
        : FAILED(plan.seconds);
      writeFileSync(file, JSON.stringify(saved));
      console.error(`   累计 ${calls.searches} 次搜索，${calls.others} 次其他查询`);
    }
    results.push({ label: item.label, metrics });
    console.error(
      `${item.label}：${GROUPS.map(({ key, name }) => `${name} ${rate(metrics[key].success)} ${Math.round(metrics[key].seconds)}s`).join(" | ")}`,
    );
  }

  const model = process.env.OPENAI_MODEL || "deepseek-flash";
  const date = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });
  const groups = GROUPS.map(({ key, name }) => ({
    key,
    name,
    ...summarize(results.map((result) => result.metrics[key])),
  }));
  writeFileSync(
    "src/data/evaluation.json",
    `${JSON.stringify(
      {
        date,
        model,
        cases: results.map(({ label, metrics }) => ({
          label,
          success: GROUPS.map(({ key }) => Math.round(metrics[key].success * 100) / 100),
        })),
        groups,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );

  const table = (rows: string[][]) =>
    rows
      .flatMap((row, i) => [
        `| ${row.join(" | ")} |`,
        ...(i ? [] : [`| ${row.map(() => "---").join(" | ")} |`]),
      ])
      .join("\n");
  const doc = [
    "# 对照评测",
    "",
    `评测日期：${date}；模型：${model}，三组相同；用例 ${results.length} 个。由 \`npm run evaluate\` 自动生成。`,
    "",
    "## 三组方案",
    "",
    "- **直接问大模型**：同一模型一次性输出行程，提示词要求注意闭馆日、开放时间、路上耗时和返程时间。",
    "- **Agent，关闭预演闭环**：可以使用全部工具，也能看到冲突提示，但没有 1000 次预演、改法建议和交付前兜底。",
    "- **行间 Agent**：完整流程。",
    "",
    "## 汇总",
    "",
    table([
      [
        "方案",
        "预演成功率",
        "走得通的行程",
        ...CHECKS.map((check) => check.label),
        "平均耗时",
      ],
      ...groups.map((group) => [
        group.name,
        rate(group.success),
        `${group.steady[0]}/${group.steady[1]}`,
        ...group.checks.map((check) => percent(check.ratio)),
        `${group.seconds} 秒`,
      ]),
    ]),
    "",
    "## 各用例的预演成功率",
    "",
    table([
      ["用例", ...GROUPS.map((group) => group.name)],
      ...results.map(({ label, metrics }) => [
        label,
        ...GROUPS.map(({ key }) =>
          metrics[key].delivered ? rate(metrics[key].success) : "未交付",
        ),
      ]),
    ]),
    "",
    "## 口径",
    "",
    "- **预演成功率**：把行程的地点、顺序和停留时长放进同一个模拟器跑 1000 次，全程不误车、不吃闭门羹的比例，取各用例平均。堵车、排队等波动是经验假设，不是实测数据，数值用于比较方案，不代表真实概率。行间 Agent 在规划时用的也是这个模拟器，所以同时给出下面几项不依赖模拟器的核对。",
    `- **走得通的行程**：预演成功率不低于 ${rate(PASS_RATE)} 的用例数。`,
    "- **地点可核实**：名称能否在该城市的高德检索结果中找到。找不到的地点不参与其余各项。",
    "- **路上时间不够**：相邻两站预留的时间少于真实路线耗时（1.3 公里内按步行，其余按驾车）。",
    "- **关门或闭馆**：按行程日期判断，当天不开放、早于开门到达或超过关门 10 分钟以上仍未离开。只统计高德写明了营业时间的地点。",
    "- **正餐有着落**：按抵达和返程时间，当天应该吃的午餐（10:30–14:30 开始）和晚餐（16:30–21:30 开始）是否安排了。其他时段的早餐、下午茶不算正餐，模拟时也不要求等到饭点。",
    "- 计划比默认时间更早出门的，从计划的时刻开始模拟；把车站写成最后一站的，按去车站的真实路程计算，其余按 60 分钟估计。三组都不计住处接驳。用例数量有限，模型输出有随机性，结果说明方法差异，不代表统计显著性。",
    "",
  ].join("\n");
  writeFileSync("docs/evaluation.md", doc, "utf8");
  console.error("written docs/evaluation.md, src/data/evaluation.json");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

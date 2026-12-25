/**
 * 录制演示数据：真实运行一次 Agent，保存行程、调用链，以及“第一版走不通、改过之后走得通”的那一天。
 *
 * 用法：npm run demo:record -- hangzhou [序号]
 * 先写入 .shots/record/<key>-<序号>.json 供挑选；加 --publish 才更新 src/data 下的演示数据。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type {
  AgentEvent,
  AgentSpan,
  Day,
  DayCheck,
  Trip,
  TripRequest,
} from "@/lib/schema";
import { tripRequestSchema } from "@/lib/schema";
import { simulateTrip } from "@/lib/simulate";
import { addDays, todayInShanghai } from "@/lib/time";
import { runAgent } from "@/server/agent/run-agent";

type Frame = Pick<Trip, "intercity" | "hotel">;

export interface Recording {
  request: TripRequest;
  trip: Trip;
  startedAt: string;
  spans: AgentSpan[];
  /** 每次提交的单日方案与验收结果 */
  versions: { day: Day; frame: Frame; check: DayCheck | null }[];
  /** 页面收到的全部事件与时刻（毫秒），可以按原节奏重放 */
  events: { at: number; event: AgentEvent }[];
}

const REQUESTS: Record<string, Partial<TripRequest>> = {
  hangzhou: {
    city: "杭州",
    origin: "上海",
    days: 2,
    travelerType: "couple",
    budgetPerPerson: 1500,
    interests: ["历史文化", "自然风光", "地道美食"],
    mustSee: "灵隐寺",
    foodPreference: "清淡",
  },
  chengdu: {
    city: "成都",
    days: 3,
    travelers: 3,
    travelerType: "family",
    pace: "relaxed",
    interests: ["亲子游乐", "地道美食", "历史文化"],
    mustSee: "成都大熊猫繁育研究基地",
    foodPreference: "孩子不吃辣",
    arrivalTime: "11:00",
    departureTime: "18:30",
  },
  xian: {
    city: "西安",
    origin: "郑州",
    days: 2,
    travelerType: "friends",
    travelers: 2,
    interests: ["历史文化", "地道美食"],
    mustSee: "秦始皇帝陵博物院",
  },
};

function loadEnv() {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const index = line.indexOf("=");
    if (index > 0 && !line.trim().startsWith("#")) {
      process.env[line.slice(0, index).trim()] ??= line.slice(index + 1).trim();
    }
  }
}

async function record(partial: Partial<TripRequest>): Promise<Recording> {
  const request = tripRequestSchema.parse({
    startDate: addDays(todayInShanghai(), 1),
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
  const spans: AgentSpan[] = [];
  const versions: Recording["versions"] = [];
  const trips: Trip[] = [];
  const events: Recording["events"] = [];
  let failure = "";
  const started = Date.now();
  await runAgent(
    { mode: "plan", request },
    (event) => {
      events.push({ at: Date.now() - started, event });
      if (event.type === "span") {
        spans.push(event.span);
      } else if (event.type === "day") {
        versions.push({ day: event.day, frame: event.frame, check: null });
      } else if (event.type === "tool_result" && event.check) {
        const { check } = event;
        const version = versions.findLast(
          (item) => item.day.day === check.day && !item.check,
        );
        if (version) {
          version.check = check;
        }
      } else if (event.type === "trip") {
        trips.push(event.trip);
      } else if (event.type === "error") {
        failure = event.message;
      }
    },
    new AbortController().signal,
  );
  if (!trips.length) {
    throw new Error(failure || "没有交付行程");
  }
  return {
    request,
    trip: trips[0],
    startedAt: new Date(started).toISOString(),
    spans,
    versions,
    events,
  };
}

/** 首页只需要画图用的字段，去掉长文字 */
function slim(day: Day): Day {
  return {
    ...day,
    summary: "",
    stops: day.stops.map((stop) => ({
      ...stop,
      description: "",
      highlights: [],
      tips: [],
      dishes: [],
      citations: [],
      ticketSource: null,
      place: { ...stop.place, photos: stop.place.photos.slice(0, 1), tel: null },
    })),
  };
}

function publish(key: string, data: Recording) {
  const write = (file: string, value: unknown) =>
    writeFileSync(file, `${JSON.stringify(value)}\n`, "utf8");
  write(`src/data/samples/${key}.json`, { request: data.request, trip: data.trip });
  write(`src/data/runs/${key}.json`, {
    request: data.request,
    startedAt: data.startedAt,
    spans: data.spans,
  });
  if (key !== "hangzhou") {
    return;
  }
  // 首页展示：修改次数最多的一天，次数相同时取成功率提升最多的
  const rates = simulateTrip(data.trip, data.request).days.map((day) => day.success);
  const best = data.trip.days
    .map((day) => {
      const tries = data.versions.filter(
        (item) => item.day.day === day.day && item.check,
      );
      return {
        day,
        first: tries.at(0),
        score: tries.length + rates[day.day - 1] - (tries.at(0)?.check?.success ?? 1),
      };
    })
    .sort((a, b) => b.score - a.score)[0];
  if (!best.first) {
    return;
  }
  write("src/data/showcase.json", {
    request: data.request,
    frame: { intercity: data.trip.intercity, hotel: data.trip.hotel },
    issue: (best.first.check?.issues[0] ?? "")
      .replace(/^(.+)到达时（(.+)）已停止入场.*$/u, "$1排在 $2，到的时候已经停止入场。")
      .replace(
        /^最后一站 (.+) 结束.*约需 (\d+) 分钟，可能赶不上 (.+) 的返程车$/u,
        "最后一站 $1 才结束，去车站约需 $2 分钟，赶不上 $3 的返程车。",
      ),
    fix: `${
      data.spans
        .findLast((span) => span.check?.day === best.day.day && span.check.passed)
        ?.label.split("：")[1] ?? "调整了顺序与停留时间"
    }。`,
    before: slim(best.first.day),
    after: slim(best.day),
  });
}

async function main() {
  const [key = "hangzhou", take = "1"] = process.argv
    .slice(2)
    .filter((item) => !item.startsWith("--"));
  const file = `.shots/record/${key}-${take}.json`;
  mkdirSync(".shots/record", { recursive: true });
  if (!existsSync(file)) {
    loadEnv();
    writeFileSync(file, JSON.stringify(await record(REQUESTS[key])), "utf8");
  }
  const data = JSON.parse(readFileSync(file, "utf8")) as Recording;
  for (const { check } of data.versions) {
    if (check) {
      console.error(
        `第 ${check.day} 天 第 ${check.attempt} 次 ${Math.round(check.success * 100)}% ${check.issues.join("；")}`,
      );
    }
  }
  for (const condition of ["auto", "parents", "holiday", "storm"] as const) {
    const { days } = simulateTrip(data.trip, data.request, condition);
    console.error(condition, days.map((day) => day.success.toFixed(2)).join(" "));
  }
  for (const day of data.trip.days) {
    console.error(
      `D${day.day} ${day.date} ${day.weather?.dayWeather ?? "无天气"} ${day.theme}：` +
        day.stops.map((stop) => `${stop.start} ${stop.place.name}`).join(" → "),
    );
  }
  if (process.argv.includes("--publish")) {
    publish(key, data);
    console.error("已更新 src/data");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

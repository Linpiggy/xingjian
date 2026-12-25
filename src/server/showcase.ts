/**
 * 首页功能展示所用的数据：全部由示例行程经同一套算法算出，或取自真实录制的运行，
 * 只向浏览器传绘图需要的字段。结果固定，进程内只算一次。
 */
import memoir from "@/data/memoirs/hangzhou.json";
import recorded from "@/data/runs/hangzhou.json";
import sample from "@/data/samples/hangzhou.json";
import { INCIDENT_TEXT, planRemedies, type Incident } from "@/lib/contingency";
import { percent, shortPlace } from "@/lib/format";
import { runStats } from "@/lib/run-stats";
import { tripRequestSchema, tripSchema, type AgentSpan, type Stop } from "@/lib/schema";

/** 调用链缩略图上的说明文字；同一轮的工具合并成一条 */
const PHASES: Record<string, string> = {
  search_knowledge: "翻城市笔记",
  search_trains: "查往返车次",
  get_weather: "看天气",
  search_places: "搜地点",
  verify_ticket: "核对门票",
  set_hotel: "定住处",
  arrange_places: "按位置分天",
  search_nearby: "找附近餐厅",
  save_day_plan: "排好一天，预演 1000 遍",
  adjust_day: "按预演结果修改，再预演",
  finalize_trip: "汇总成册",
};

/** 每轮工具调用一条说明：第几行到第几行、最晚结束时刻、做了什么 */
function phaseNotes(spans: AgentSpan[]) {
  const rows = spans.map((span, row) => ({ span, row }));
  const rounds = new Map<number, typeof rows>();
  for (const item of rows) {
    if (item.span.kind === "tool") {
      rounds.set(item.span.round, [...(rounds.get(item.span.round) ?? []), item]);
    }
  }
  return [...rounds.values()].flatMap((items) => {
    const failed = items.find(({ span }) => span.check && !span.check.passed)?.span.check;
    const done = items.filter(({ span }) => span.ok);
    if (!failed && !done.length) {
      return [];
    }
    const phases = [...new Set(done.map(({ span }) => PHASES[span.name]))].filter(
      Boolean,
    );
    return [
      {
        row: (items[0].row + items[items.length - 1].row) / 2,
        endMs: Math.max(...items.map(({ span }) => span.startMs + span.durationMs)),
        startMs: Math.min(...items.map(({ span }) => span.startMs)),
        text: failed
          ? `第 ${failed.day} 天只有 ${percent(failed.success)} 走得通，退回`
          : phases.slice(0, 2).join("，"),
        failed: Boolean(failed),
        single: items.length === 1,
      },
    ];
  });
}

function build() {
  const request = tripRequestSchema.parse(sample.request);
  const trip = tripSchema.parse(sample.trip);

  // 突发场景：第 2 天走完两站之后
  const liveDay = trip.days[1];
  const doneCount = 2;
  const now = liveDay.stops[doneCount - 1].end;
  const incidents = (Object.keys(INCIDENT_TEXT) as Incident[]).flatMap((incident) => {
    const remedy = planRemedies({
      incident,
      trip,
      request,
      day: liveDay,
      doneCount,
      now: incident === "late" ? addHour(now) : now,
    })[0];
    if (!remedy) {
      return [];
    }
    const kept = new Set(remedy.stops.map((stop) => stop.place.id));
    const planned = new Map(
      liveDay.stops.map((stop) => [stop.place.id, stop.durationMin]),
    );
    return [
      {
        key: incident,
        label: INCIDENT_TEXT[incident],
        title: remedy.title,
        detail: remedy.detail,
        finish: remedy.finish,
        stops: [
          ...remedy.stops.map((stop, index) => ({
            ...look(stop),
            state:
              index < doneCount
                ? ("done" as const)
                : !planned.has(stop.place.id)
                  ? ("new" as const)
                  : stop.durationMin < (planned.get(stop.place.id) ?? 0)
                    ? ("short" as const)
                    : ("keep" as const),
          })),
          ...liveDay.stops
            .filter((stop) => !kept.has(stop.place.id))
            .map((stop) => ({ ...look(stop), state: "drop" as const })),
        ],
      },
    ];
  });

  const spans = (recorded.spans as AgentSpan[]).toSorted((a, b) => a.startMs - b.startMs);
  const stats = runStats(spans);
  const photos = memoir.photos.map((photo) => {
    const [day, index] = photo.stop.split("-").map(Number);
    return {
      src: photo.src,
      place: shortPlace(trip.days[day - 1].stops[index].place.name),
    };
  });
  const cover = photos[photos.length - 1];
  return {
    incidents,
    memoir: {
      title: memoir.text.title,
      /** 写到封面那一站的句子 */
      excerpt: `${
        memoir.text.chapters
          .flatMap((chapter) => chapter.text.split("。"))
          .find((sentence) => sentence.includes(cover.place)) ?? memoir.text.opening
      }。`,
      photos,
    },
    run: {
      notes: phaseNotes(spans),
      reviews: [
        ...Map.groupBy(
          spans.flatMap((span) => (span.check ? [span.check] : [])),
          (check) => check.day,
        ),
      ]
        .sort(([a], [b]) => a - b)
        .map(([day, checks]) => ({
          day,
          rates: checks.map(({ success, passed }) => ({ success, passed })),
        })),
      totalMs: stats.totalMs,
      rounds: stats.rounds,
      toolCalls: stats.toolCalls,
      label: `${recorded.request.origin}到${recorded.request.city} ${recorded.request.days} 天`,
      spans: spans.map(({ id, kind, label, startMs, durationMs, ok }) => ({
        id,
        kind,
        label,
        startMs,
        durationMs,
        ok,
      })),
    },
  };
}

const look = (stop: Stop) => ({
  id: stop.place.id,
  name: shortPlace(stop.place.name),
  photo: stop.place.photos[0] ?? null,
});

function addHour(clock: string): string {
  const [hour, minute] = clock.split(":").map(Number);
  return `${String(Math.min(23, hour + 1)).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export type ShowcaseData = ReturnType<typeof build>;
let cache: ShowcaseData | null = null;
export const showcaseData = (): ShowcaseData => (cache ??= build());

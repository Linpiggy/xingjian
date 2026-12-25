/**
 * 首页功能展示所用的数据：全部由示例行程经同一套算法算出，或取自真实录制的运行，
 * 只向浏览器传绘图需要的字段。结果固定，进程内只算一次。
 */
import recorded from "@/data/runs/recorded.json";
import sample from "@/data/samples/hangzhou.json";
import { INCIDENT_TEXT, planRemedies, type Incident } from "@/lib/contingency";
import { fortifyDay } from "@/lib/fortify";
import { runStats } from "@/lib/run-stats";
import { tripRequestSchema, tripSchema, type AgentSpan } from "@/lib/schema";
import { ASSUMPTIONS, simulateDay, simulateTrip, type DayForecast } from "@/lib/simulate";
import { discoverCities } from "@/server/rag/retriever";

export interface FanData {
  rows: { label: string; probability: number }[];
  traces: { times: number[]; ok: boolean }[];
  success: number;
  deadline: number | null;
}

function toFan(forecast: DayForecast): FanData {
  return {
    rows: [
      ...forecast.stops.map((stop) => ({
        label: stop.name,
        probability: stop.open,
      })),
      ...(forecast.train
        ? [{ label: "返程车站", probability: forecast.train.catch }]
        : []),
    ],
    traces: forecast.traces.map((trace) => ({
      ok: trace.ok,
      times: trace.times.map(Math.round),
    })),
    success: forecast.success,
    deadline: forecast.train ? forecast.train.depart - ASSUMPTIONS.stationCutoff : null,
  };
}

function build() {
  const request = tripRequestSchema.parse(sample.request);
  const trip = tripSchema.parse(sample.trip);

  const forecast = simulateTrip(trip, request);
  const riskiest = [...forecast.days].sort((a, b) => a.success - b.success)[0];
  const riskyDay = trip.days.find((day) => day.day === riskiest.day)!;
  const plan = fortifyDay(riskyDay, trip, request);
  const preview = {
    day: riskyDay.day,
    before: toFan(riskiest),
    after: plan ? toFan(simulateDay(riskyDay, plan.route, trip, request)) : null,
    actions: plan?.actions ?? [],
  };

  // 突发场景：第 1 天走完两站之后
  const liveDay = trip.days[0];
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
    const planned = new Set(liveDay.stops.map((stop) => stop.place.id));
    return [
      {
        key: incident,
        label: INCIDENT_TEXT[incident],
        title: remedy.title,
        detail: remedy.detail,
        finish: remedy.finish,
        stops: [
          ...remedy.stops.map((stop, index) => ({
            name: stop.place.name,
            state:
              index < doneCount
                ? ("done" as const)
                : planned.has(stop.place.id)
                  ? ("keep" as const)
                  : ("new" as const),
          })),
          ...liveDay.stops
            .filter((stop) => !kept.has(stop.place.id))
            .map((stop) => ({ name: stop.place.name, state: "drop" as const })),
        ],
      },
    ];
  });

  const spans = recorded.spans as AgentSpan[];
  const stats = runStats(spans);
  return {
    preview,
    incidents,
    explore: ["看园林", "海边散步", "带孩子看熊猫", "吃早茶"].map((query) => ({
      query,
      cities: discoverCities(query)
        .slice(0, 2)
        .map((match) => ({ city: match.city, reason: match.reasons[0]?.title ?? "" })),
    })),
    run: {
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

function addHour(clock: string): string {
  const [hour, minute] = clock.split(":").map(Number);
  return `${String(Math.min(23, hour + 1)).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export type ShowcaseData = ReturnType<typeof build>;
let cache: ShowcaseData | null = null;
export const showcaseData = (): ShowcaseData => (cache ??= build());

/**
 * 行程本地存储：Zustand + localStorage 持久化。
 * 每份行程保存需求、当前版本、历史版本（用于撤销 AI 调整）以及 Agent 的规划轨迹（可解释性）。
 */
"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  tripRequestSchema,
  tripSchema,
  type AgentEvent,
  type AgentSpan,
  type Day,
  type DayCheck,
  type Place,
  type Trip,
  type TripRequest,
} from "@/lib/schema";
import type { Expense, Memoir } from "@/lib/companion";
import { isDemo } from "@/lib/trip-path";
import { createTripStorage } from "./storage";

export type TraceItem =
  | { kind: "status"; text: string }
  | { kind: "thought"; text: string }
  | {
      kind: "tool";
      id: string;
      name: string;
      label: string;
      state: "running" | "ok" | "fail";
      summary: string;
    };

/** 行前问答的一轮对话 */
export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
  sources?: { id: string; title: string; url?: string; official?: boolean }[];
  live?: boolean;
  /** 回答过程中调用的工具（展示用） */
  steps?: string[];
  error?: boolean;
}

/** 一次 Agent 运行的调用链，供观测台回放 */
export interface AgentRun {
  id: string;
  mode: "plan" | "revise";
  startedAt: string;
  spans: AgentSpan[];
}

/** 旅途进度：当前第几天、已走完几站、正在前往还是已到达 */
export interface Journey {
  day: number;
  doneCount: number;
  phase: "heading" | "at";
  log: { at: string; text: string }[];
}

export type RunState = "idle" | "planning" | "revising" | "error";

export interface TripRecord {
  id: string;
  createdAt: string;
  request: TripRequest;
  trip: Trip | null;
  /** 运行中逐日到达的草稿天 */
  liveDays: Day[];
  /** 运行中工具发现的地点，用于地图实时落点 */
  livePlaces: Place[];
  /** 本次运行中每次提交的验收结果 */
  liveChecks?: DayCheck[];
  /** 本次运行已选定的住处与车次 */
  liveFrame?: Pick<Trip, "intercity" | "hotel">;
  trace: TraceItem[];
  run: RunState;
  error: string | null;
  versions: { trip: Trip; label: string; at: string }[];
  /** 行前问答记录 */
  chat?: ChatTurn[];
  /** 最近几次运行的调用链 */
  runs?: AgentRun[];
  journey?: Journey;
  expenses?: Expense[];
  /** 回忆录文字与照片说明；照片本身存放在 IndexedDB */
  memoir?: Memoir;
}

interface TripStore {
  records: Record<string, TripRecord>;
  order: string[];
  create: (request: TripRequest) => string;
  remove: (id: string) => void;
  beginRun: (id: string, mode: "plan" | "revise", instruction?: string) => void;
  applyEvent: (id: string, event: AgentEvent) => void;
  failRun: (id: string, message: string) => void;
  cancelRun: (id: string) => void;
  undo: (id: string) => void;
  /** 手动编辑后的新版本（旧版本进入历史，可撤销） */
  commitEdit: (id: string, trip: Trip) => void;
  toggleLock: (id: string, day: number, index: number) => void;
  setChat: (id: string, chat: ChatTurn[]) => void;
  setJourney: (id: string, journey: Journey) => void;
  setExpenses: (id: string, expenses: Expense[]) => void;
  setMemoir: (id: string, memoir: Memoir) => void;
  /** 导入别人分享的行程 */
  importTrip: (request: TripRequest, trip: Trip) => string;
  /** 载入演示行程：只放在内存里，不占用名额，也不出现在“我的行程” */
  loadDemo: (
    id: string,
    request: TripRequest,
    trip: Trip,
    extra: Pick<TripRecord, "expenses" | "runs" | "memoir">,
  ) => void;
}

const MAX_RECORDS = 12;
const MAX_VERSIONS = 6;
const MAX_RUNS = 2;

function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

function blank(id: string, request: TripRequest): TripRecord {
  return {
    id,
    createdAt: new Date().toISOString(),
    request,
    trip: null,
    liveDays: [],
    livePlaces: [],
    trace: [],
    run: "idle",
    error: null,
    versions: [],
  };
}

function pushVersion(record: TripRecord): TripRecord["versions"] {
  return record.trip
    ? [
        {
          trip: record.trip,
          label: record.trip.changeSummary ?? "初始版本",
          at: new Date().toISOString(),
        },
        ...record.versions,
      ].slice(0, MAX_VERSIONS)
    : record.versions;
}

function insert(state: TripStore, record: TripRecord): Partial<TripStore> {
  const order = [record.id, ...state.order].slice(0, MAX_RECORDS);
  const records: Record<string, TripRecord> = {};
  for (const [key, item] of Object.entries(state.records)) {
    if (isDemo(key) || order.includes(key)) {
      records[key] = item;
    }
  }
  records[record.id] = record;
  return { order, records };
}

function update(
  state: TripStore,
  id: string,
  patch: (record: TripRecord) => Partial<TripRecord>,
): Partial<TripStore> {
  const record = state.records[id];
  if (!record) {
    return {};
  }
  return { records: { ...state.records, [id]: { ...record, ...patch(record) } } };
}

/** 每天最近一次验收的结果 */
export function latestChecks(checks: DayCheck[]): DayCheck[] {
  return [...new Map(checks.map((check) => [check.day, check])).values()];
}

const MAX_LIVE_PLACES = 160;

function mergePlaces(current: Place[], incoming: Place[]): Place[] {
  const known = new Set(current.map((place) => place.id));
  return [...current, ...incoming.filter((place) => !known.has(place.id))].slice(
    0,
    MAX_LIVE_PLACES,
  );
}

/** 连续的思考片段合并成一段，避免轨迹列表碎片化 */
function appendThought(trace: TraceItem[], delta: string): TraceItem[] {
  const last = trace[trace.length - 1];
  if (last?.kind === "thought") {
    return [...trace.slice(0, -1), { kind: "thought", text: last.text + delta }];
  }
  if (!delta.trim()) {
    return trace;
  }
  return [...trace, { kind: "thought", text: delta }];
}

type SavedTrips = Pick<TripStore, "order" | "records">;

const trimRecords =
  (trim: (record: TripRecord, index: number) => Partial<TripRecord>) =>
  (state: SavedTrips): SavedTrips => ({
    ...state,
    records: Object.fromEntries(
      Object.entries(state.records).map(([key, record]) => [
        key,
        { ...record, ...trim(record, state.order.indexOf(key)) },
      ]),
    ),
  });

/** 空间不足时先舍弃旧行程的历史版本与调用链，再舍弃全部历史；行程本身始终保留 */
const browserStorage =
  typeof window === "undefined"
    ? null
    : createTripStorage<SavedTrips>(localStorage, [
        trimRecords((record, index) =>
          index > 1 ? { versions: record.versions.slice(0, 1), runs: [] } : {},
        ),
        trimRecords((record, index) =>
          index > 0
            ? { versions: [], runs: [], trace: [] }
            : { versions: record.versions.slice(0, 2) },
        ),
      ]);
if (browserStorage) {
  window.addEventListener("pagehide", browserStorage.flush);
  document.addEventListener("visibilitychange", browserStorage.flush);
}

export const useTrips = create<TripStore>()(
  persist(
    (set) => ({
      records: {},
      order: [],
      create: (request) => {
        const id = newId();
        set((state) => insert(state, blank(id, request)));
        return id;
      },
      importTrip: (request, trip) => {
        const id = newId();
        set((state) => insert(state, { ...blank(id, request), trip }));
        return id;
      },
      loadDemo: (id, request, trip, extra) =>
        set((state) => ({
          records: { ...state.records, [id]: { ...blank(id, request), trip, ...extra } },
        })),
      commitEdit: (id, trip) =>
        set((state) =>
          update(state, id, (record) => ({ trip, versions: pushVersion(record) })),
        ),
      setChat: (id, chat) =>
        set((state) => update(state, id, () => ({ chat: chat.slice(-20) }))),
      setJourney: (id, journey) =>
        set((state) =>
          update(state, id, () => ({
            journey: { ...journey, log: journey.log.slice(-30) },
          })),
        ),
      setExpenses: (id, expenses) =>
        set((state) => update(state, id, () => ({ expenses: expenses.slice(0, 200) }))),
      setMemoir: (id, memoir) => set((state) => update(state, id, () => ({ memoir }))),
      toggleLock: (id, day, index) =>
        set((state) =>
          update(state, id, (record) =>
            record.trip
              ? {
                  trip: {
                    ...record.trip,
                    days: record.trip.days.map((item) =>
                      item.day === day
                        ? {
                            ...item,
                            stops: item.stops.map((stop, i) =>
                              i === index ? { ...stop, locked: !stop.locked } : stop,
                            ),
                          }
                        : item,
                    ),
                  },
                }
              : {},
          ),
        ),
      remove: (id) =>
        set((state) => {
          const records = { ...state.records };
          delete records[id];
          return { records, order: state.order.filter((key) => key !== id) };
        }),
      beginRun: (id, mode, instruction) =>
        set((state) =>
          update(state, id, (record) => ({
            run: mode === "plan" ? "planning" : "revising",
            error: null,
            liveDays: mode === "plan" ? [] : (record.trip?.days ?? []),
            livePlaces: [],
            liveChecks: [],
            liveFrame: undefined,
            runs: [
              { id: newId(), mode, startedAt: new Date().toISOString(), spans: [] },
              ...(record.runs ?? []),
            ].slice(0, MAX_RUNS),
            trace:
              mode === "plan"
                ? []
                : [
                    ...record.trace,
                    { kind: "status", text: `调整要求：${instruction ?? ""}` },
                  ],
          })),
        ),
      applyEvent: (id, event) =>
        set((state) =>
          update(state, id, (record) => {
            switch (event.type) {
              case "span": {
                const [current, ...rest] = record.runs ?? [];
                return current
                  ? {
                      runs: [
                        { ...current, spans: [...current.spans, event.span] },
                        ...rest,
                      ],
                    }
                  : {};
              }
              case "status":
                return {
                  trace: [...record.trace, { kind: "status", text: event.message }],
                };
              case "thought":
                return { trace: appendThought(record.trace, event.delta) };
              case "tool_call":
                return {
                  trace: [
                    ...record.trace,
                    {
                      kind: "tool",
                      id: event.id,
                      name: event.name,
                      label: event.label,
                      state: "running",
                      summary: "",
                    },
                  ],
                };
              case "tool_result":
                return {
                  trace: record.trace.map((item) =>
                    item.kind === "tool" && item.id === event.id
                      ? {
                          ...item,
                          state: event.ok ? "ok" : "fail",
                          summary: event.summary,
                        }
                      : item,
                  ),
                  livePlaces: event.places
                    ? mergePlaces(record.livePlaces, event.places)
                    : record.livePlaces,
                  ...(event.check
                    ? { liveChecks: [...(record.liveChecks ?? []), event.check] }
                    : {}),
                };
              case "day": {
                const others = record.liveDays.filter((day) => day.day !== event.day.day);
                return {
                  liveDays: [...others, event.day].sort((a, b) => a.day - b.day),
                  liveFrame: event.frame,
                };
              }
              case "trip": {
                const versions = pushVersion(record);
                return {
                  trip: event.trip,
                  versions,
                  liveDays: [],
                  livePlaces: [],
                  run: "idle",
                };
              }
              case "error":
                return {
                  run: "error",
                  error: event.message,
                  liveDays: [],
                  livePlaces: [],
                };
              default:
                return {};
            }
          }),
        ),
      failRun: (id, message) =>
        set((state) =>
          update(state, id, () => ({ run: "error", error: message, liveDays: [] })),
        ),
      cancelRun: (id) =>
        set((state) =>
          update(state, id, (record) => ({
            run: record.trip ? "idle" : "error",
            error: record.trip ? null : "已取消规划",
            liveDays: [],
            livePlaces: [],
          })),
        ),
      undo: (id) =>
        set((state) =>
          update(state, id, (record) => {
            const [previous, ...rest] = record.versions;
            if (!previous) {
              return {};
            }
            return { trip: previous.trip, versions: rest };
          }),
        ),
    }),
    {
      name: "xingjian-trips",
      // 每次给 tripSchema / tripRequestSchema 增加字段都要提升版本号，
      // 旧数据才会经过 migrate 用 Schema 默认值补齐（v2：住宿、锁定等；v3：招牌菜、车次、门票来源等；v4：中转车次分段；v5：演示行程不再保存）
      version: 5,
      migrate: (persisted, from) => {
        const state = persisted as {
          order: string[];
          records: Record<string, TripRecord>;
        };
        const records: Record<string, TripRecord> = {};
        for (const [key, record] of Object.entries(state.records ?? {})) {
          const request = tripRequestSchema.safeParse(record.request);
          // 早期版本把示例也存进了行程列表：没改动过的移除，改动过的保留为普通行程
          const { sample, ...rest } = record as TripRecord & { sample?: boolean };
          const untouched =
            sample &&
            !record.versions?.length &&
            !record.expenses?.length &&
            !record.chat?.length &&
            !record.journey &&
            !record.memoir;
          if (!request.success || (from < 5 && untouched)) {
            continue;
          }
          const trip = record.trip ? tripSchema.safeParse(record.trip) : null;
          records[key] = {
            ...rest,
            request: request.data,
            trip: trip?.success ? trip.data : null,
            versions: (record.versions ?? []).flatMap((version) => {
              const parsed = tripSchema.safeParse(version.trip);
              return parsed.success ? [{ ...version, trip: parsed.data }] : [];
            }),
          };
        }
        return { order: (state.order ?? []).filter((key) => key in records), records };
      },
      storage: browserStorage?.adapter,
      // 运行中的临时状态不持久化：刷新后视为中断
      partialize: (state) => ({
        order: state.order,
        records: Object.fromEntries(
          Object.entries(state.records)
            .filter(([key]) => !isDemo(key))
            .map(([key, record]) => [
              key,
              {
                ...record,
                liveDays: [],
                livePlaces: [],
                liveChecks: undefined,
                liveFrame: undefined,
                run:
                  record.run === "planning" || record.run === "revising"
                    ? "error"
                    : record.run,
                error:
                  record.run === "planning" || record.run === "revising"
                    ? "上次规划被中断，可重新生成"
                    : record.error,
              },
            ]),
        ),
      }),
    },
  ),
);

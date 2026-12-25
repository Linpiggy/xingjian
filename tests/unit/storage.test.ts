import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTripStorage } from "@/store/storage";

type State = { items: string[]; history: string[] };

function fakeStorage(limit: number) {
  const data = new Map<string, string>();
  let writes = 0;
  return {
    data,
    writes: () => writes,
    getItem: (name: string) => data.get(name) ?? null,
    removeItem: (name: string) => void data.delete(name),
    setItem: (name: string, value: string) => {
      writes += 1;
      if (value.length > limit) {
        throw new DOMException("full", "QuotaExceededError");
      }
      data.set(name, value);
    },
  };
}

const drop = (state: State): State => ({ ...state, history: [] });

describe("行程本地存储", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("合并短时间内的多次写入，落盘前也能读到最新值", () => {
    const storage = fakeStorage(10_000);
    const { adapter } = createTripStorage<State>(storage, [], () => undefined);
    for (let i = 0; i < 50; i += 1) {
      adapter.setItem("k", { state: { items: [String(i)], history: [] }, version: 1 });
    }
    expect(storage.writes()).toBe(0);
    expect(adapter.getItem("k")).toMatchObject({ state: { items: ["49"] } });
    vi.advanceTimersByTime(1000);
    expect(storage.writes()).toBe(1);
    expect(storage.data.get("k")).toContain("49");
  });

  it("离开页面时立即落盘", () => {
    const storage = fakeStorage(10_000);
    const { adapter, flush } = createTripStorage<State>(storage, [], () => undefined);
    adapter.setItem("k", { state: { items: ["a"], history: [] }, version: 1 });
    flush();
    expect(storage.data.get("k")).toContain('"a"');
    vi.advanceTimersByTime(1000);
    expect(storage.writes()).toBe(1);
  });

  it("空间不足时先舍弃历史，仍放不下才报告已满，且不抛出异常", () => {
    const storage = fakeStorage(120);
    const full: boolean[] = [];
    const { adapter, flush } = createTripStorage<State>(storage, [drop], (value) =>
      full.push(value),
    );
    adapter.setItem("k", {
      state: { items: ["a"], history: ["x".repeat(200)] },
      version: 1,
    });
    flush();
    expect(full).toEqual([false]);
    expect(storage.data.get("k")).toContain('"history":[]');

    adapter.setItem("k", {
      state: { items: ["y".repeat(300)], history: [] },
      version: 1,
    });
    expect(flush).not.toThrow();
    expect(full).toEqual([false, true]);
    // 旧内容仍在，没有被写坏
    expect(storage.data.get("k")).toContain('"a"');
  });
});

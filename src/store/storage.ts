/**
 * 行程的本地持久化：合并短时间内的多次写入，离开页面前立即落盘；
 * 空间不足时逐级精简历史记录，仍放不下才提示用户清理。
 */
"use client";

import { create } from "zustand";
import type { PersistStorage, StorageValue } from "zustand/middleware";

/** 本地空间已满，最近的改动没有保存下来 */
export const useStorageFull = create(() => false);

const DELAY = 400;

export function createTripStorage<S>(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
  /** 由轻到重的精简步骤 */
  slim: ((state: S) => S)[],
  onFull: (full: boolean) => void = (full) => useStorageFull.setState(full, true),
) {
  let pending: { name: string; value: StorageValue<S> } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    if (!pending) {
      return;
    }
    const { name, value } = pending;
    pending = null;
    let state = value.state;
    for (const step of [null, ...slim]) {
      state = step ? step(state) : state;
      try {
        storage.setItem(name, JSON.stringify({ ...value, state }));
        onFull(false);
        return;
      } catch {
        // 超出配额，继续精简后重试
      }
    }
    onFull(true);
  };

  const adapter: PersistStorage<S> = {
    getItem: (name) => {
      if (pending?.name === name) {
        return pending.value;
      }
      const text = storage.getItem(name);
      return text ? (JSON.parse(text) as StorageValue<S>) : null;
    },
    setItem: (name, value) => {
      pending = { name, value };
      timer ??= setTimeout(flush, DELAY);
    },
    removeItem: (name) => {
      pending = null;
      storage.removeItem(name);
    },
  };
  return { adapter, flush };
}

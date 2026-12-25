/**
 * 预演播放：地图上的 1000 个点、轨迹图与计数共用同一个时钟。不持久化。
 * 每帧只改 minute；需要逐帧刷新的部分用 useRehearsal.subscribe 直接改 DOM，不触发重渲染。
 */
"use client";

import { create } from "zustand";
import { failedBy, type CrowdTrack } from "@/lib/crowd";

interface RehearsalStore {
  tracks: CrowdTrack[];
  begin: number;
  end: number;
  minute: number;
  playing: boolean;
  /** 从头播放一组预演；seconds 为总时长 */
  load: (tracks: CrowdTrack[], seconds?: number) => void;
  toggle: () => void;
  seek: (minute: number) => void;
  clear: () => void;
}

const DEFAULT_SECONDS = 11;

let frame = 0;
let last = 0;
let speed = 60;

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export const useRehearsal = create<RehearsalStore>()((set, get) => {
  const tick = (now: number) => {
    const { minute, end } = get();
    // 切到后台再回来时不跳过整段
    const next = minute + (Math.min(100, now - last) / 1000) * speed;
    last = now;
    if (next >= end) {
      set({ minute: end, playing: false });
      return;
    }
    set({ minute: next });
    frame = requestAnimationFrame(tick);
  };
  const start = () => {
    cancelAnimationFrame(frame);
    last = performance.now();
    set({ playing: true });
    frame = requestAnimationFrame(tick);
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    set({ playing: false });
  };
  return {
    tracks: [],
    begin: 0,
    end: 0,
    minute: 0,
    playing: false,
    load: (tracks, seconds = DEFAULT_SECONDS) => {
      cancelAnimationFrame(frame);
      if (!tracks.length) {
        get().clear();
        return;
      }
      const begin = Math.min(...tracks.map((track) => track.begin));
      const end = Math.max(...tracks.map((track) => track.end));
      speed = (end - begin) / seconds;
      const still = reducedMotion();
      set({ tracks, begin, end, minute: still ? end : begin, playing: false });
      if (!still) {
        start();
      }
    },
    toggle: () => {
      const { playing, minute, end, begin, tracks } = get();
      if (playing) {
        stop();
      } else if (tracks.length) {
        if (minute >= end) {
          set({ minute: begin });
        }
        start();
      }
    },
    seek: (minute) => {
      stop();
      set({ minute });
    },
    clear: () => {
      cancelAnimationFrame(frame);
      set({ tracks: [], begin: 0, end: 0, minute: 0, playing: false });
    },
  };
});

/** 当前时刻仍走得通的比例 */
export const survivingRate = (track: CrowdTrack, minute: number) =>
  1 - failedBy(track, minute) / track.failAt.length;

/** 行程页的地图舞台：各页面通过它告诉常驻地图当前看哪一天、哪一站。不持久化。 */
"use client";

import { useEffect } from "react";
import { create } from "zustand";

interface StageHandlers {
  onDay?: (day: number) => void;
  onSelect?: (id: string) => void;
}

interface StageStore extends StageHandlers {
  /** 0 表示全程 */
  day: number;
  /** 站点标识，如 “2-3”：第 2 天第 4 站 */
  activeId: string | null;
  show: (day: number, activeId?: string | null) => void;
  bind: (handlers: StageHandlers) => void;
}

export const useStage = create<StageStore>()((set) => ({
  day: 0,
  activeId: null,
  show: (day, activeId = null) => set({ day, activeId }),
  bind: ({ onDay, onSelect }) => set({ onDay, onSelect }),
}));

/** 页面接管地图上的点击；离开页面时自动解除 */
export function useStageHandlers({ onDay, onSelect }: StageHandlers) {
  useEffect(() => {
    useStage.getState().bind({ onDay, onSelect });
    return () => useStage.getState().bind({});
  }, [onDay, onSelect]);
}

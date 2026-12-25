/** 各页面通过它告诉共用地图当前看哪一天、哪一站。不持久化。 */
"use client";

import { useEffect } from "react";
import { create } from "zustand";

type OnSelect = (id: string) => void;

interface StageStore {
  /** 0 表示全程 */
  day: number;
  /** 站点标识，如 “2-3”：第 2 天第 4 站 */
  activeId: string | null;
  show: (day: number, activeId?: string | null) => void;
  /** 当前页面接管地图上的点选 */
  onSelect?: OnSelect;
}

export const useStage = create<StageStore>()((set) => ({
  day: 0,
  activeId: null,
  show: (day, activeId = null) => set({ day, activeId }),
}));

/** 页面接管地图上的点击；离开页面时自动解除 */
export function useStageSelect(onSelect: OnSelect) {
  useEffect(() => {
    useStage.setState({ onSelect });
    return () => useStage.setState({ onSelect: undefined });
  }, [onSelect]);
}

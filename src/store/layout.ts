/** 版面偏好：各处分栏的宽度、随读卡片里的地图是否收起，保存在浏览器中 */
"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface LayoutStore {
  widths: Record<string, number>;
  mapHidden: boolean;
  /** null 表示恢复默认宽度 */
  resize: (name: string, width: number | null) => void;
  toggleMap: () => void;
}

export const useLayout = create<LayoutStore>()(
  persist(
    (set) => ({
      widths: {},
      mapHidden: false,
      resize: (name, width) =>
        set((state) => {
          const widths = { ...state.widths };
          delete widths[name];
          return { widths: width === null ? widths : { ...widths, [name]: width } };
        }),
      toggleMap: () => set((state) => ({ mapHidden: !state.mapHidden })),
    }),
    { name: "xingjian-layout", storage: createJSONStorage(() => localStorage) },
  ),
);

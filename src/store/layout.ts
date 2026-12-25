/** 各处分栏的宽度偏好，按名称保存在浏览器中 */
"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface LayoutStore {
  widths: Record<string, number>;
  /** null 表示恢复默认宽度 */
  resize: (name: string, width: number | null) => void;
}

export const useLayout = create<LayoutStore>()(
  persist(
    (set) => ({
      widths: {},
      resize: (name, width) =>
        set((state) => {
          const widths = { ...state.widths };
          delete widths[name];
          return { widths: width === null ? widths : { ...widths, [name]: width } };
        }),
    }),
    { name: "xingjian-layout", storage: createJSONStorage(() => localStorage) },
  ),
);

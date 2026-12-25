"use client";

import { useSyncExternalStore } from "react";

const query = () => matchMedia("(min-width: 1024px)");

/** 是否为桌面宽度（与样式里的 lg 一致），用于决定要不要挂载地图这类重组件 */
export function useDesktop(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const media = query();
      media.addEventListener("change", notify);
      return () => media.removeEventListener("change", notify);
    },
    () => query().matches,
    () => false,
  );
}

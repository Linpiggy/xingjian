/**
 * 行程各页共用同一张地图：页面用 MapSlot 声明它放在哪里，切换页面或展开成全屏时整张地图搬过去，不重新加载。
 * 当前页面不需要地图时，它停在看不见但有尺寸的容器里，避免 SDK 拿到 0×0 的画布。
 */
"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { create } from "zustand";

/** 地图四周留给浮层的空间：上、下、左、右 */
export type Inset = [number, number, number, number];

interface Slot {
  node: HTMLElement;
  inset?: Inset;
}

interface MapPlace {
  /** 后声明的优先：全屏层打开时盖过页面里的位置，关闭后自动回去 */
  slots: Slot[];
  /** 当前页面是否有可以共用的地图 */
  hosted: boolean;
  /** 第一次有页面需要地图时才加载 */
  used: boolean;
}

export const useMapPlace = create<MapPlace>()(() => ({
  slots: [],
  hosted: false,
  used: false,
}));

export function MapHost({ children }: { children: ReactNode }) {
  const used = useMapPlace((state) => state.used);
  const parking = useRef<HTMLDivElement>(null);
  const [host] = useState(() => {
    const node = document.createElement("div");
    node.className = "absolute inset-0";
    node.dataset.testid = "stage";
    return node;
  });

  useEffect(() => {
    useMapPlace.setState({ hosted: true });
    return () => useMapPlace.setState({ hosted: false });
  }, []);

  // 直接移动 DOM：离开页面时要赶在旧位置被移除之前搬走
  useLayoutEffect(() => {
    const settle = () => {
      const home = useMapPlace.getState().slots.at(-1)?.node ?? parking.current;
      if (home && host.parentElement !== home) {
        home.append(host);
      }
    };
    settle();
    const stop = useMapPlace.subscribe(settle);
    return () => {
      stop();
      host.remove();
    };
  }, [host]);

  return (
    <>
      <div
        ref={parking}
        aria-hidden
        className="pointer-events-none invisible fixed left-0 top-0 -z-10 h-[400px] w-[600px]"
      />
      {used ? createPortal(children, host) : null}
    </>
  );
}

/** inset 请传入模块级常量，引用变化会让地图重新就位 */
export function MapSlot({
  className = "",
  inset,
}: {
  className?: string;
  inset?: Inset;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const slot: Slot = { node: ref.current!, inset };
    useMapPlace.setState(({ slots }) => ({ slots: [...slots, slot], used: true }));
    return () =>
      useMapPlace.setState(({ slots }) => ({
        slots: slots.filter((item) => item !== slot),
      }));
  }, [inset]);
  return <div ref={ref} className={`relative isolate overflow-hidden ${className}`} />;
}

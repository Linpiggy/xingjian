/** 预演光点的画布：随播放时钟重画，底图与示意图各自提供坐标换算 */
"use client";

import { useEffect, useRef } from "react";
import type { Coordinate } from "@/lib/schema";
import { useRehearsal } from "@/store/rehearsal";
import { quietly } from "./amap";
import { drawCrowd } from "./crowd-layer";

export interface CrowdView {
  /** 每次重画前取一次当前的“经纬度 → 画布像素”换算 */
  projection(canvas: HTMLCanvasElement): (location: Coordinate) => [number, number];
  /** 视角或尺寸变化时通知重画，返回取消函数 */
  watch(redraw: () => void): () => void;
}

export function Crowd({ view }: { view: CrowdView }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const draw = () => {
      const node = canvas.current;
      if (node) {
        const { tracks, minute } = useRehearsal.getState();
        quietly(() => drawCrowd(node, tracks, minute, view.projection(node)));
      }
    };
    draw();
    const unwatch = view.watch(draw);
    const stop = useRehearsal.subscribe(draw);
    return () => {
      stop();
      unwatch();
    };
  }, [view]);
  return (
    <canvas
      ref={canvas}
      aria-hidden
      className="pointer-events-none absolute inset-0 size-full"
    />
  );
}

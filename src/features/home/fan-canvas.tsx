/** 首页的模拟轨迹扇面：真实模拟结果，时间向右、站点向下；加固前后切换时线条逐条过渡 */
"use client";

import { useInView } from "motion/react";
import { useEffect, useRef } from "react";
import type { FanData } from "@/server/showcase";
import { useMotionReduced } from "./reveal";

const DURATION = 1500;

export function FanCanvas({ data, className }: { data: FanData; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const reduced = useMotionReduced();
  const visible = useInView(canvas, { once: true, amount: 0.35 });

  useEffect(() => {
    const node = canvas.current;
    const context = node?.getContext("2d");
    if (!node || !context || !visible) {
      return;
    }
    const styles = getComputedStyle(node);
    const good = styles.getPropertyValue("--color-pine");
    const bad = styles.getPropertyValue("--color-clay");
    const line = styles.getPropertyValue("--color-line");
    const all = data.traces.flatMap((trace) => trace.times);
    const min = Math.min(...all) - 20;
    const max = Math.max(...all, data.deadline ?? 0) + 20;
    let frame = 0;

    /** progress 从 0 到 1：轨迹自上而下生长 */
    const paint = (progress: number) => {
      const { width, height } = node.getBoundingClientRect();
      const ratio = devicePixelRatio || 1;
      if (node.width !== Math.round(width * ratio)) {
        node.width = Math.round(width * ratio);
        node.height = Math.round(height * ratio);
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      const row = height / data.rows.length;
      const x = (time: number) => ((time - min) / (max - min)) * width;
      const y = (index: number) => row * (index + 0.5);

      context.globalAlpha = 1;
      context.strokeStyle = line;
      context.lineWidth = 1;
      data.rows.forEach((_, index) => {
        context.beginPath();
        context.moveTo(0, Math.round(y(index)) + 0.5);
        context.lineTo(width, Math.round(y(index)) + 0.5);
        context.stroke();
      });

      data.traces.forEach((trace, order) => {
        // 每条线错开一点出发，形成铺开的效果
        const delay = (order / data.traces.length) * 0.45;
        const local = Math.min(1, Math.max(0, (progress - delay) / 0.55));
        const reach = local * (trace.times.length - 1);
        if (reach <= 0) {
          return;
        }
        context.beginPath();
        context.moveTo(x(trace.times[0]), y(0));
        for (let index = 1; index <= Math.ceil(reach); index += 1) {
          const part = Math.min(1, reach - index + 1);
          const from = trace.times[index - 1];
          const time = from + (trace.times[index] - from) * part;
          context.lineTo(x(time), y(index - 1 + part));
        }
        context.strokeStyle = trace.ok ? good : bad;
        context.globalAlpha = trace.ok ? 0.26 : 0.36;
        context.stroke();
      });

      if (data.deadline !== null) {
        context.globalAlpha = 1;
        context.strokeStyle = styles.getPropertyValue("--color-ink");
        context.lineWidth = 2;
        const last = data.rows.length - 1;
        context.beginPath();
        context.moveTo(x(data.deadline), y(last) - row * 0.42);
        context.lineTo(x(data.deadline), y(last) + row * 0.42);
        context.stroke();
      }
    };

    if (reduced) {
      paint(1);
    } else {
      const startedAt = performance.now();
      const tick = (now: number) => {
        const progress = Math.min(1, (now - startedAt) / DURATION);
        paint(progress);
        if (progress < 1) {
          frame = requestAnimationFrame(tick);
        }
      };
      frame = requestAnimationFrame(tick);
    }
    let first = true;
    const observer = new ResizeObserver(() => {
      if (first) {
        first = false;
        return;
      }
      cancelAnimationFrame(frame);
      paint(1);
    });
    observer.observe(node);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [data, reduced, visible]);

  return <canvas ref={canvas} className={className} aria-hidden />;
}

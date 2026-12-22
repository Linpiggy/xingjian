/**
 * 轨迹图：每条细线是一次模拟，横轴是时刻、纵轴是站点；失败的模拟用陶土色。
 * 线条用 Canvas 逐批绘制（几百条折线放进 DOM 会拖慢页面），文字与区间用 HTML 保证可读可选。
 */
"use client";

import { useEffect, useRef } from "react";
import type { DayForecast } from "@/lib/simulate";
import { ASSUMPTIONS } from "@/lib/simulate";
import { toClock } from "@/lib/time";

const ROW = 68;
const percent = (value: number) => `${Math.round(value * 100)}%`;

export function TrajectoryChart({ forecast }: { forecast: DayForecast }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const rows = [
    ...forecast.stops.map((stop) => ({
      label: stop.name,
      band: stop.start,
      planned: stop.planned as number | null,
      limit: null as number | null,
      probability: stop.open,
      note: `准点 ${percent(stop.onTime)}`,
    })),
    ...(forecast.train
      ? [
          {
            label: "到达返程车站",
            band: forecast.train.arrive,
            planned: null,
            limit: forecast.train.depart - ASSUMPTIONS.stationCutoff,
            probability: forecast.train.catch,
            note: `${toClock(forecast.train.depart)} 发车`,
          },
        ]
      : []),
  ];
  const min = Math.floor((Math.min(...rows.map((row) => row.band.p10)) - 30) / 60) * 60;
  const max =
    Math.ceil((Math.max(...rows.map((row) => row.limit ?? row.band.p90)) + 45) / 60) * 60;
  const x = (minute: number) => ((minute - min) / (max - min)) * 100;
  const step = max - min > 720 ? 180 : 120;
  const ticks: number[] = [];
  for (let tick = Math.ceil(min / step) * step; tick <= max; tick += step) {
    ticks.push(tick);
  }

  useEffect(() => {
    const node = canvas.current;
    const context = node?.getContext("2d");
    if (!node || !context) {
      return;
    }
    const styles = getComputedStyle(document.documentElement);
    const good = styles.getPropertyValue("--color-pine");
    const bad = styles.getPropertyValue("--color-clay");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const draw = (animate: boolean) => {
      cancelAnimationFrame(frame);
      const { width, height } = node.getBoundingClientRect();
      const ratio = devicePixelRatio || 1;
      node.width = width * ratio;
      node.height = height * ratio;
      context.scale(ratio, ratio);
      context.lineWidth = 1;
      let index = 0;
      const batch = () => {
        const end = animate ? index + 5 : forecast.traces.length;
        for (; index < Math.min(end, forecast.traces.length); index += 1) {
          const trace = forecast.traces[index];
          context.beginPath();
          trace.times.forEach((time, row) => {
            const px = ((time - min) / (max - min)) * width;
            const py = row * ROW + ROW / 2;
            if (row === 0) {
              context.moveTo(px, py);
            } else {
              context.lineTo(px, py);
            }
          });
          context.strokeStyle = trace.ok ? good : bad;
          context.globalAlpha = trace.ok ? 0.13 : 0.3;
          context.stroke();
        }
        if (index < forecast.traces.length) {
          frame = requestAnimationFrame(batch);
        }
      };
      batch();
    };
    draw(!reduced);
    let first = true;
    const observer = new ResizeObserver(() => {
      if (first) {
        first = false;
        return;
      }
      draw(false);
    });
    observer.observe(node);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [forecast, min, max]);

  return (
    <figure>
      <div className="grid grid-cols-[minmax(92px,28%)_minmax(0,1fr)_56px] sm:grid-cols-[200px_minmax(0,1fr)_72px]">
        <ol>
          {rows.map((row, index) => (
            <li
              key={index}
              style={{ height: ROW }}
              className="flex flex-col justify-center pr-3"
            >
              <span className="line-clamp-2 text-[13px] font-medium leading-snug text-ink sm:text-sm">
                {row.label}
              </span>
              <span className="tabular text-xs text-ink-soft">{row.note}</span>
            </li>
          ))}
        </ol>
        <div className="relative" style={{ height: rows.length * ROW }}>
          {ticks.map((tick) => (
            <span
              key={tick}
              aria-hidden
              className="absolute inset-y-0 w-px bg-line-soft"
              style={{ left: `${x(tick)}%` }}
            />
          ))}
          <canvas ref={canvas} className="absolute inset-0 size-full" aria-hidden />
          {rows.map((row, index) => (
            <div
              key={index}
              className="absolute inset-x-0"
              style={{ top: index * ROW, height: ROW }}
            >
              <span
                className={`absolute top-1/2 h-2 -translate-y-1/2 rounded-full opacity-70 ${row.probability < 0.9 ? "bg-clay" : "bg-pine"}`}
                style={{
                  left: `${x(row.band.p10)}%`,
                  width: `${Math.max(0.8, x(row.band.p90) - x(row.band.p10))}%`,
                }}
              />
              {row.planned !== null ? (
                <span
                  className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-ink bg-card"
                  style={{ left: `${x(row.planned)}%` }}
                />
              ) : null}
              {row.limit !== null ? (
                <span
                  className="absolute inset-y-2 w-0.5 bg-danger"
                  style={{ left: `${x(row.limit)}%` }}
                />
              ) : null}
            </div>
          ))}
        </div>
        <ol className="text-right">
          {rows.map((row, index) => (
            <li
              key={index}
              style={{ height: ROW }}
              className={`tabular flex items-center justify-end font-display text-lg ${row.probability < 0.9 ? "text-clay" : "text-pine"}`}
            >
              {percent(row.probability)}
            </li>
          ))}
        </ol>
        <span />
        <div className="relative h-6 border-t border-line text-xs text-ink-soft">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="tabular absolute top-1 -translate-x-1/2"
              style={{ left: `${x(tick)}%` }}
            >
              {toClock(tick)}
            </span>
          ))}
        </div>
      </div>
      <figcaption className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-soft">
        <span>细线：单次模拟</span>
        <span>粗条：八成情况下的到达区间</span>
        <span>菱形：计划时刻</span>
        {forecast.train ? <span>红线：最晚进站时刻</span> : null}
        <span>右侧：能玩到或赶上车的概率</span>
      </figcaption>
    </figure>
  );
}

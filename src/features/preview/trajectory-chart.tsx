/**
 * 轨迹图：每条细线是一次模拟，横轴是时刻、纵轴是站点；走不通的用陶土色。
 * 与地图共用播放时钟：线条随时刻从左向右展开，竖线标出当前时刻。
 */
"use client";

import { useEffect, useRef } from "react";
import { percent } from "@/lib/format";
import { ASSUMPTIONS, isSteady, type DayForecast } from "@/lib/simulate";
import { toClock } from "@/lib/time";
import { useRehearsal } from "@/store/rehearsal";

const ROW = 62;

export function TrajectoryChart({ forecast }: { forecast: DayForecast }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const cursor = useRef<HTMLSpanElement>(null);
  const rows = [
    ...forecast.stops.map((stop) => ({
      label: stop.name,
      band: stop.start,
      planned: stop.planned as number | null,
      limit: null as number | null,
      probability: stop.open,
      note: `计划 ${toClock(stop.planned)}`,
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
    const styles = getComputedStyle(node);
    const good = styles.getPropertyValue("--color-pine");
    const bad = styles.getPropertyValue("--color-clay");
    const draw = () => {
      const { width, height } = node.getBoundingClientRect();
      const ratio = devicePixelRatio || 1;
      node.width = width * ratio;
      node.height = height * ratio;
      context.scale(ratio, ratio);
      context.lineWidth = 1;
      const trail = (times: number[], from: number, color: string, alpha: number) => {
        context.beginPath();
        times.forEach((time, i) => {
          const px = ((time - min) / (max - min)) * width;
          const py = (from + i) * ROW + ROW / 2;
          if (i === 0) {
            context.moveTo(px, py);
          } else {
            context.lineTo(px, py);
          }
        });
        context.strokeStyle = color;
        context.globalAlpha = alpha;
        context.stroke();
      };
      // 从走不通的那一站起换成警示色，画在上层
      for (const { times, failedAt } of forecast.traces) {
        trail(failedAt === null ? times : times.slice(0, failedAt + 1), 0, good, 0.09);
      }
      for (const { times, failedAt } of forecast.traces) {
        if (failedAt !== null) {
          const from = Math.max(0, failedAt - 1);
          trail(times.slice(from), from, bad, 0.13);
        }
      }
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(node);
    return () => observer.disconnect();
  }, [forecast, min, max]);

  useEffect(() => {
    const paint = () => {
      const { minute, end, tracks } = useRehearsal.getState();
      if (!canvas.current || !cursor.current) {
        return;
      }
      const done = !tracks.length || minute >= end;
      const at = Math.max(0, Math.min(100, ((minute - min) / (max - min)) * 100));
      canvas.current.style.clipPath = done ? "" : `inset(0 ${100 - at}% 0 0)`;
      cursor.current.style.left = `${at}%`;
      cursor.current.style.opacity = done || at <= 0 ? "0" : "1";
    };
    paint();
    return useRehearsal.subscribe(paint);
  }, [min, max]);

  return (
    <figure>
      <div className="grid grid-cols-[minmax(92px,28%)_minmax(0,1fr)_56px] sm:grid-cols-[140px_minmax(0,1fr)_56px]">
        <ol>
          {rows.map((row, index) => (
            <li
              key={index}
              style={{ height: ROW }}
              className="flex flex-col justify-center pr-3"
            >
              <span className="line-clamp-2 text-xs font-medium leading-snug text-ink sm:text-sm">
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
                className={`absolute top-1/2 h-2 -translate-y-1/2 rounded-full opacity-70 ${!isSteady(row.probability) ? "bg-clay" : "bg-pine"}`}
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
          <span
            ref={cursor}
            aria-hidden
            className="absolute inset-y-0 w-px bg-ink opacity-0"
          />
        </div>
        <ol className="text-right">
          {rows.map((row, index) => (
            <li
              key={index}
              style={{ height: ROW }}
              className={`tabular flex items-center justify-end font-display text-lg ${!isSteady(row.probability) ? "text-clay" : "text-pine"}`}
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

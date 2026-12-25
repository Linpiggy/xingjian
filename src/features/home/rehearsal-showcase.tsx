/**
 * 首页的核心演示：在真实地图上重放同一天的两个版本。
 * 数据取自一次真实规划：Agent 第一次提交的安排，以及它按预演结果改过之后的安排。
 */
"use client";

import { ArrowUpRight, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Segmented } from "@/components/ui";
import { stationsForDay } from "@/features/map/map-data";
import { TripMap } from "@/features/map/trip-map";
import { LiveRate } from "@/features/preview/live-rate";
import { RehearsalBar } from "@/features/preview/rehearsal-bar";
import { buildTrack } from "@/lib/crowd";
import { shortPlace } from "@/lib/format";
import { daySchema, tripRequestSchema, tripSchema } from "@/lib/schema";
import { simulateDay } from "@/lib/simulate";
import { demoId, tripPath } from "@/lib/trip-path";
import { useRehearsal } from "@/store/rehearsal";
import source from "@/data/showcase.json";

type Version = "before" | "after";

const frameSchema = tripSchema.pick({ intercity: true, hotel: true });
/** 第一版播完后停留片刻，再自动换成改过的版本 */
const PAUSE = 2200;
/** 大屏时左侧是说明面板，路线显示在它右边 */
const INSET: [number, number, number, number] = [70, 130, 420, 70];

export default function RehearsalShowcase() {
  const [version, setVersion] = useState<Version>("before");
  const [auto, setAuto] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  const data = useMemo(() => {
    const request = tripRequestSchema.parse(source.request);
    const frame = {
      ...frameSchema.parse(source.frame),
      days: { length: request.days },
    };
    const build = (raw: unknown) => {
      const day = daySchema.parse(raw);
      const forecast = simulateDay(day, day, frame, request);
      return { day, days: [day], forecast, track: buildTrack(day, forecast) };
    };
    const before = build(source.before);
    return {
      city: request.city,
      hotel: frame.hotel,
      stations: stationsForDay(before.day.day, request.days, frame.intercity),
      before,
      after: build(source.after),
    };
  }, []);
  const current = data[version];

  useEffect(() => {
    const node = root.current;
    if (!node) {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { threshold: 0.45 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (visible) {
      useRehearsal.getState().load(current.track ? [current.track] : [], 9);
    }
  }, [visible, current]);
  useEffect(() => () => useRehearsal.getState().clear(), []);

  const ended = useRehearsal(
    (state) => state.tracks.length > 0 && state.minute >= state.end,
  );
  useEffect(() => {
    if (!auto || !ended || version === "after") {
      return;
    }
    const timer = setTimeout(() => setVersion("after"), PAUSE);
    return () => clearTimeout(timer);
  }, [auto, ended, version]);

  const pick = (value: Version) => {
    setAuto(false);
    setVersion(value);
  };

  return (
    <div
      ref={root}
      className="relative overflow-hidden rounded-lg border border-line bg-card"
    >
      <TripMap
        days={current.days}
        hotel={data.hotel}
        stations={data.stations}
        framed={false}
        cinematic
        inset={INSET}
        className="h-[360px] lg:h-[min(720px,82vh)]"
      />
      <div className="border-t border-line bg-card p-5 sm:p-7 lg:absolute lg:inset-y-5 lg:left-5 lg:flex lg:w-[360px] lg:flex-col lg:rounded-lg lg:border lg:bg-card/95 lg:shadow-float lg:backdrop-blur">
        <Segmented
          label="查看哪一版"
          value={version}
          options={[
            { value: "before", label: "AI 的第一版" },
            { value: "after", label: "改过之后" },
          ]}
          onChange={pick}
        />
        <div className="mt-6">
          <LiveRate success={current.forecast.success} />
          <p className="mt-3 min-h-12 text-sm leading-relaxed text-ink">
            {version === "before" ? source.issue : `AI 自己改的：${source.fix}`}
          </p>
        </div>
        <ol className="mt-4 grid gap-2 border-t border-line-soft pt-4 text-sm">
          {current.day.stops.map((stop, index) => {
            const { open } = current.forecast.stops[index];
            return (
              <li key={stop.place.id} className="flex items-baseline gap-3">
                <span className="tabular w-11 shrink-0 text-ink-soft">{stop.start}</span>
                <span className={`truncate ${open < 0.5 ? "text-clay" : "text-ink"}`}>
                  {shortPlace(stop.place.name)}
                </span>
              </li>
            );
          })}
        </ol>
        <div className="mt-auto flex items-center justify-between gap-4 pt-6 text-sm font-medium">
          <Link
            href={tripPath(demoId("hangzhou"), "/preview")}
            className="inline-flex h-9 items-center gap-1.5 text-pine underline-offset-4 hover:underline"
          >
            打开完整预演
            <ArrowUpRight size={16} aria-hidden />
          </Link>
          <button
            type="button"
            onClick={() => {
              setAuto(true);
              setVersion("before");
              useRehearsal
                .getState()
                .load(data.before.track ? [data.before.track] : [], 9);
            }}
            className="inline-flex h-9 items-center gap-1.5 text-ink-soft hover:text-ink"
          >
            <RotateCcw size={15} aria-hidden />
            从头看
          </button>
        </div>
      </div>
      <RehearsalBar className="m-4 border border-line shadow-none lg:absolute lg:bottom-6 lg:right-6 lg:m-0 lg:w-[440px] lg:border-0 lg:shadow-float" />
    </div>
  );
}

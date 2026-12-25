/** 预演的播放条：当前时刻、仍走得通与走不通的次数，可暂停、拖动和重播 */
"use client";

import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef } from "react";
import { failedBy } from "@/lib/crowd";
import { toClock } from "@/lib/time";
import { useRehearsal } from "@/store/rehearsal";

export function RehearsalBar({ className = "" }: { className?: string }) {
  const track = useRehearsal((state) => state.tracks[0]);
  const playing = useRehearsal((state) => state.playing);
  const ended = useRehearsal((state) => state.minute >= state.end);
  const begin = useRehearsal((state) => state.begin);
  const end = useRehearsal((state) => state.end);
  const clock = useRef<HTMLSpanElement>(null);
  const good = useRef<HTMLSpanElement>(null);
  const bad = useRef<HTMLSpanElement>(null);
  const slider = useRef<HTMLInputElement>(null);

  // 逐帧刷新的内容直接改 DOM
  useEffect(() => {
    const paint = () => {
      const { tracks, minute, begin: from, end: to } = useRehearsal.getState();
      const current = tracks[0];
      if (
        !current ||
        !clock.current ||
        !good.current ||
        !bad.current ||
        !slider.current
      ) {
        return;
      }
      const failed = failedBy(current, minute);
      clock.current.textContent = toClock(minute);
      good.current.textContent = String(current.failAt.length - failed);
      bad.current.textContent = String(failed);
      slider.current.value = String(Math.round(minute));
      slider.current.style.setProperty(
        "--fill",
        `${((minute - from) / Math.max(1, to - from)) * 100}%`,
      );
    };
    paint();
    return useRehearsal.subscribe(paint);
  }, [track]);

  if (!track) {
    return null;
  }
  const { toggle, seek } = useRehearsal.getState();
  const label = playing ? "暂停" : ended ? "重播" : "播放";
  const Icon = playing ? Pause : ended ? RotateCcw : Play;
  return (
    <div
      role="group"
      aria-label="预演播放"
      className={`@container rounded-lg bg-card/95 px-4 py-3 shadow-float backdrop-blur ${className}`}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 @xl:flex-nowrap">
        <button
          type="button"
          onClick={toggle}
          aria-label={label}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-pine text-on-pine transition-colors hover:bg-pine-deep"
        >
          <Icon size={18} aria-hidden />
        </button>
        <span
          ref={clock}
          className="tabular font-display text-4xl leading-none text-ink"
        />
        <dl className="ml-auto flex gap-5 text-right @xl:order-last @xl:ml-1">
          <div>
            <dt className="text-xs text-ink-soft">走得通</dt>
            <dd className="tabular font-display text-xl leading-tight text-pine">
              <span ref={good} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-soft">走不通</dt>
            <dd className="tabular font-display text-xl leading-tight text-clay">
              <span ref={bad} />
            </dd>
          </div>
        </dl>
        <input
          ref={slider}
          type="range"
          min={begin}
          max={end}
          defaultValue={begin}
          aria-label="拖动查看任意时刻"
          onChange={(event) => seek(Number(event.target.value))}
          className="slider w-full @xl:min-w-0 @xl:flex-1"
        />
      </div>
    </div>
  );
}

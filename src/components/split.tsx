/** 可拖动的分栏：拖动或用方向键调整，双击恢复默认，宽度会被记住 */
"use client";

import { useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { useHydrated } from "@/store/use-hydrated";
import { useLayout } from "@/store/layout";

const clamp = (value: number, min: number, max: number) =>
  Math.round(Math.max(min, Math.min(Math.max(min, max), value)));

export function Divider({
  label,
  value,
  min,
  max,
  onResize,
  onReset,
  reverse = false,
  className = "",
  style,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onResize: (width: number) => void;
  onReset: () => void;
  /** 固定宽度的一栏在右侧时，拖动方向相反 */
  reverse?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const drag = useRef<{ x: number; width: number } | null>(null);
  const sign = reverse ? -1 : 1;
  const stop = () => {
    drag.current = null;
    document.documentElement.classList.remove("resizing");
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const next = {
      ArrowLeft: value - 24 * sign,
      ArrowRight: value + 24 * sign,
      Home: min,
      End: max,
    }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      onResize(clamp(next, min, max));
    }
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title="拖动调整宽度，双击恢复"
      style={style}
      onKeyDown={onKeyDown}
      onDoubleClick={onReset}
      onPointerDown={(event) => {
        if (event.button !== 0) {
          return;
        }
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, width: value };
        document.documentElement.classList.add("resizing");
      }}
      onPointerMove={(event) => {
        if (drag.current) {
          const width = drag.current.width + (event.clientX - drag.current.x) * sign;
          onResize(clamp(width, min, max));
        }
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      className={`no-print group touch-none cursor-col-resize select-none items-center justify-center outline-none ${className}`}
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-line transition-colors group-hover:bg-pine group-focus-visible:bg-pine group-active:bg-pine"
      />
      <span
        aria-hidden
        className="relative h-9 w-1.5 rounded-full border border-line bg-card transition-colors group-hover:border-pine group-hover:bg-pine group-focus-visible:border-pine group-focus-visible:bg-pine group-active:border-pine group-active:bg-pine"
      />
    </div>
  );
}

/** 两栏布局；容器不足 576px 时上下堆叠 */
export function Split({
  name,
  label,
  initial,
  min,
  max,
  fixed = "left",
  left,
  right,
}: {
  name: string;
  label: string;
  /** 固定一栏的默认、最小与最大宽度 */
  initial: number;
  min: number;
  max: number;
  fixed?: "left" | "right";
  left: ReactNode;
  right: ReactNode;
}) {
  const hydrated = useHydrated();
  const saved = useLayout((state) => state.widths[name]);
  const resize = useLayout((state) => state.resize);
  const width = clamp((hydrated ? saved : undefined) ?? initial, min, max);
  const track = `min(${width}px, 100% - 300px)`;
  const columns =
    fixed === "left" ? `${track} 32px minmax(0, 1fr)` : `minmax(0, 1fr) 32px ${track}`;
  return (
    <div className="@container">
      <div
        style={{ "--columns": columns } as CSSProperties}
        className="grid grid-cols-1 gap-y-10 @xl:grid-cols-[var(--columns)]"
      >
        <div className="min-w-0">{left}</div>
        <Divider
          label={label}
          value={width}
          min={min}
          max={max}
          reverse={fixed === "right"}
          onResize={(value) => resize(name, value)}
          onReset={() => resize(name, null)}
          className="relative hidden @xl:flex"
        />
        <div className="min-w-0">{right}</div>
      </div>
    </div>
  );
}

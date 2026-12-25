/** 没有底图时的示意图：等比投影站点与真实返回的路线点，不补直线、不伪装成底图 */
"use client";

import { useMemo, useRef, type CSSProperties } from "react";
import type { Coordinate } from "@/lib/schema";
import { Crowd, type CrowdView } from "./crowd";
import type { MapLine, MapPoint } from "./map-data";

export function SchematicMap({
  data,
  activeId,
  onSelect,
  className,
  framed,
  inset,
}: {
  data: { points: MapPoint[]; lines: MapLine[] };
  activeId?: string | null;
  onSelect?: (id: string) => void;
  className: string;
  framed: boolean;
  /** 常驻大地图四周留给浮层的空间（上、下、左、右）；为 null 时不叠加预演动画 */
  inset: [number, number, number, number] | null;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const project = useMemo(() => projectionOf(data), [data]);
  const crowd = useMemo<CrowdView>(
    () => ({
      projection: (canvas) => {
        const matrix = svg.current!.getScreenCTM()!;
        const box = canvas.getBoundingClientRect();
        return (location) => {
          const [x, y] = project(location);
          return [matrix.a * x + matrix.e - box.left, matrix.d * y + matrix.f - box.top];
        };
      },
      watch: (redraw) => {
        const observer = new ResizeObserver(redraw);
        observer.observe(svg.current!);
        return () => observer.disconnect();
      },
    }),
    [project],
  );
  if (!data.points.length && !data.lines.length) {
    return (
      <div
        className={`grid place-items-center ${framed ? "rounded-lg border border-dashed border-line" : ""} bg-paper-deep/50 text-sm text-ink-faint ${className}`}
      >
        地点确定后会显示在这里
      </div>
    );
  }
  const [top, bottom, left, right] = inset ?? [0, 0, 0, 0];
  return (
    <div
      className={`relative overflow-hidden ${framed ? "rounded-lg border border-line" : ""} bg-paper-deep/60 paper-grain ${className}`}
      style={{ "--inset": `${top}px ${right}px ${bottom}px ${left}px` } as CSSProperties}
    >
      <div className="size-full lg:p-(--inset)">
        <svg
          ref={svg}
          viewBox="0 0 400 300"
          className="size-full"
          role="img"
          aria-label="行程路线示意图"
        >
          {data.lines.map((line) => (
            <polyline
              key={line.id}
              points={line.path.map((p) => project(p).join(",")).join(" ")}
              fill="none"
              stroke={line.color}
              strokeWidth={2}
              strokeDasharray={line.dashed ? "4 3" : undefined}
              strokeLinejoin="round"
              opacity={0.85}
            />
          ))}
          {data.points.map((point) => {
            const [x, y] = project(point.location);
            if (point.tone === "candidate") {
              return (
                <circle
                  key={point.id}
                  cx={x}
                  cy={y}
                  r={3}
                  fill={point.color}
                  opacity={0.6}
                />
              );
            }
            const active = point.id === activeId;
            return (
              <g
                key={point.id}
                onClick={() => onSelect?.(point.id)}
                className="cursor-pointer"
                role="button"
                aria-label={point.name}
              >
                <circle
                  cx={x}
                  cy={y}
                  r={active ? 12 : 10}
                  fill={point.color}
                  stroke="#fff"
                  strokeWidth={2}
                />
                <text
                  x={x}
                  y={y + 3.5}
                  textAnchor="middle"
                  fontSize={point.label.length > 2 ? 7 : 9}
                  fontWeight={600}
                  fill="#fff"
                >
                  {point.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      {inset ? <Crowd view={crowd} /> : null}
      <span className="absolute bottom-3 right-3 rounded-sm bg-card/90 px-2 py-0.5 text-xs text-ink-faint">
        路线示意 · 未加载底图
      </span>
    </div>
  );
}

/** 把经纬度等比放进 400×300 的画框 */
function projectionOf({ points, lines }: { points: MapPoint[]; lines: MapLine[] }) {
  const all = [
    ...points.map((point) => point.location),
    ...lines.flatMap((line) => line.path),
  ];
  const lngs = all.map((p) => p[0]);
  const lats = all.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [
    Math.min(...lngs),
    Math.max(...lngs),
    Math.min(...lats),
    Math.max(...lats),
  ];
  const span = Math.max(maxX - minX, (maxY - minY) * 1.15, 0.005);
  return ([lng, lat]: Coordinate): [number, number] => [
    20 + ((lng - minX) / span) * 360 + (360 - ((maxX - minX) / span) * 360) / 2,
    20 +
      ((maxY - lat) / span) * 1.15 * 260 +
      (260 - (((maxY - minY) * 1.15) / span) * 260) / 2,
  ];
}

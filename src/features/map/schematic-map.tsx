/** 没有底图时的示意图：等比投影站点与真实返回的路线点，不补直线、不伪装成底图 */
import type { Coordinate } from "@/lib/schema";
import type { MapLine, MapPoint } from "./map-data";

export function SchematicMap({
  data,
  activeId,
  onSelect,
  className,
  framed,
}: {
  data: { points: MapPoint[]; lines: MapLine[] };
  activeId?: string | null;
  onSelect?: (id: string) => void;
  className: string;
  framed: boolean;
}) {
  const all = [
    ...data.points.map((point) => point.location),
    ...data.lines.flatMap((line) => line.path),
  ];
  if (!all.length) {
    return (
      <div
        className={`grid place-items-center ${framed ? "rounded-lg border border-dashed border-line" : ""} bg-paper-deep/50 text-sm text-ink-faint ${className}`}
      >
        地点确定后会显示在这里
      </div>
    );
  }
  const lngs = all.map((p) => p[0]);
  const lats = all.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [
    Math.min(...lngs),
    Math.max(...lngs),
    Math.min(...lats),
    Math.max(...lats),
  ];
  const span = Math.max(maxX - minX, (maxY - minY) * 1.15, 0.005);
  const project = ([lng, lat]: Coordinate) => [
    20 + ((lng - minX) / span) * 360 + (360 - ((maxX - minX) / span) * 360) / 2,
    20 +
      ((maxY - lat) / span) * 1.15 * 260 +
      (260 - (((maxY - minY) * 1.15) / span) * 260) / 2,
  ];
  return (
    <div
      className={`relative overflow-hidden ${framed ? "rounded-lg border border-line" : ""} bg-paper-deep/60 paper-grain ${className}`}
    >
      <svg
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
      <span className="absolute bottom-3 right-3 rounded-sm bg-card/90 px-2 py-0.5 text-xs text-ink-faint">
        路线示意 · 未加载底图
      </span>
    </div>
  );
}

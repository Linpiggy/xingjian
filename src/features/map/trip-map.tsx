/**
 * 行程地图：高德 JS API 2.0 上的照片标记与真实路线，并可叠加 1000 次预演的动画。
 * 标记与路线按 id 增量更新：规划过程中数据频繁到达时，已有的内容不会重新闪现。
 * 未配置 JS Key 或加载失败时退回示意图。
 */
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Coordinate, Day, Hotel, Place, Station } from "@/lib/schema";
import { useRehearsal } from "@/store/rehearsal";
import {
  loadSdk,
  MAP_STYLE,
  quietly,
  type AMapMap,
  type AMapMarker,
  type AMapSdk,
} from "./amap";
import { drawCrowd } from "./crowd-layer";
import { buildMapData, type MapPoint } from "./map-data";
import { createPin, type PinSize } from "./pin";
import { SchematicMap } from "./schematic-map";

interface Pin {
  marker: AMapMarker;
  element: HTMLElement;
  key: string;
  size: PinSize;
  point: MapPoint;
}

interface Stage {
  instance: AMapMap;
  sdk: AMapSdk;
  pins: Map<string, Pin>;
  lines: Map<string, unknown[]>;
}

/** 地图上的一个目标位置，规划开始时飞向这里 */
export interface MapTarget {
  city: string;
  location: Coordinate | null;
}

const COUNTRY = { zoom: 4.3, center: [104.5, 35.5] as Coordinate };
const CITY_ZOOM = 11.6;
const CINEMATIC_INSET: [number, number, number, number] = [110, 140, 100, 100];
/** 一屏里最多几张候选照片，其余画成小圆点 */
const CANDIDATE_PHOTOS = 16;

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function TripMap({
  days,
  candidates,
  hotel = null,
  stations,
  risky,
  target = null,
  activeId,
  onSelect,
  className = "",
  framed = true,
  cinematic = false,
  inset = CINEMATIC_INSET,
}: {
  days: Day[];
  candidates?: Place[];
  hotel?: Hotel | null;
  stations?: Station[];
  /** 没有通过预演的天 */
  risky?: number[];
  /** 还没有任何站点时地图对准的城市 */
  target?: MapTarget | null;
  activeId?: string | null;
  onSelect?: (id: string) => void;
  className?: string;
  /** 是否带圆角边框（全屏时关闭） */
  framed?: boolean;
  /** 常驻大地图：照片标记、倾斜视角与预演动画 */
  cinematic?: boolean;
  /** 大地图四周留给浮层的空间：上、下、左、右 */
  inset?: [number, number, number, number];
}) {
  const frame = framed ? "rounded-lg border border-line" : "";
  const key = process.env.NEXT_PUBLIC_AMAP_JS_KEY;
  const container = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [failed, setFailed] = useState(!key);
  const data = useMemo(
    () => buildMapData(days, { candidates, hotel, stations, risky }),
    [days, candidates, hotel, stations, risky],
  );
  const select = useRef(onSelect);
  useEffect(() => {
    select.current = onSelect;
  }, [onSelect]);
  const initial = useRef(target);

  useEffect(() => {
    if (!key || !container.current) {
      return;
    }
    let disposed = false;
    let instance: AMapMap | null = null;
    const timer = setTimeout(() => setFailed(true), 15_000);
    loadSdk(key)
      .then((sdk) => {
        if (disposed || !container.current) {
          return;
        }
        instance = new sdk.Map(container.current, {
          ...(initial.current ? COUNTRY : { zoom: 12 }),
          viewMode: cinematic ? "3D" : "2D",
          mapStyle: MAP_STYLE,
          features: ["bg", "road", "building"],
          skyColor: "#eef1ee",
        });
        instance.on("complete", () => {
          clearTimeout(timer);
          if (!disposed && instance) {
            setStage({ instance, sdk, pins: new Map(), lines: new Map() });
          }
        });
      })
      .catch(() => {
        clearTimeout(timer);
        if (!disposed) {
          setFailed(true);
        }
      });
    return () => {
      disposed = true;
      clearTimeout(timer);
      setStage(null);
      quietly(() => instance?.destroy());
    };
  }, [key, cinematic]);

  // 路线：只有新出现的路段逐段画出
  useEffect(() => {
    if (!stage) {
      return;
    }
    const { instance, sdk, lines } = stage;
    const keep = new Set<string>();
    const fresh: {
      path: Coordinate[];
      shapes: { setPath(path: Coordinate[]): void }[];
    }[] = [];
    for (const line of data.lines) {
      const [first, last] = [line.path[0], line.path[line.path.length - 1]];
      const id = `${line.id}|${line.color}|${line.path.length}|${first}|${last}`;
      keep.add(id);
      if (lines.has(id)) {
        continue;
      }
      const common = {
        path: line.path,
        lineJoin: "round",
        lineCap: "round",
        strokeOpacity: 1,
      };
      const shapes = [
        new sdk.Polyline({
          ...common,
          strokeColor: "#ffffff",
          strokeWeight: cinematic ? 9 : 7,
          zIndex: 10,
        }),
        new sdk.Polyline({
          ...common,
          strokeColor: line.color,
          strokeWeight: cinematic ? 4.5 : 3.5,
          strokeStyle: line.dashed ? "dashed" : "solid",
          strokeDasharray: [7, 7],
          zIndex: 11,
        }),
      ];
      lines.set(id, shapes);
      fresh.push({ path: line.path, shapes });
    }
    for (const [id, shapes] of lines) {
      if (!keep.has(id)) {
        quietly(() => instance.remove(shapes));
        lines.delete(id);
      }
    }
    instance.add(fresh.flatMap((line) => line.shapes));

    let request = 0;
    const total = fresh.reduce((sum, line) => sum + line.path.length, 0);
    if (cinematic && total && !still()) {
      const startedAt = performance.now();
      const draw = (now: number) => {
        const progress = Math.min(1, Math.max(0, (now - startedAt) / 1300));
        let left = Math.ceil(total * progress);
        for (const { path, shapes } of fresh) {
          const count = Math.min(path.length, Math.max(0, left));
          left -= path.length;
          // 至少两个点才能成线，尚未画到的先收在起点
          const part = count >= 2 ? path.slice(0, count) : [path[0], path[0]];
          quietly(() => shapes.forEach((shape) => shape.setPath(part)));
        }
        if (progress < 1) {
          request = requestAnimationFrame(draw);
        }
      };
      request = requestAnimationFrame(draw);
    }
    return () => {
      cancelAnimationFrame(request);
      // 画到一半就有新数据时，直接补全
      quietly(() =>
        fresh.forEach(({ path, shapes }) =>
          shapes.forEach((shape) => shape.setPath(path)),
        ),
      );
    };
  }, [stage, data, cinematic]);

  // 标记
  useEffect(() => {
    if (!stage) {
      return;
    }
    const { instance, sdk, pins } = stage;
    let photos = 0;
    const seen = new Set<string>();
    const added: AMapMarker[] = [];
    data.points.forEach((point) => {
      seen.add(point.id);
      const active = point.id === activeId;
      const candidate = point.tone === "candidate";
      let size: PinSize = candidate ? "mini" : "dot";
      if (cinematic && active && point.photo) {
        size = "card";
      } else if (cinematic && point.photo && days.length < 2) {
        photos += candidate ? 1 : 0;
        size = candidate && photos > CANDIDATE_PHOTOS ? "mini" : "photo";
      }
      const signature = [size, point.name, point.label, point.color, point.time].join(
        "|",
      );
      const known = pins.get(point.id);
      // 编号相同但换了地方：旧标记按移除处理
      const same = known && String(known.point.location) === String(point.location);
      const current = same ? known : undefined;
      if (known && !same) {
        quietly(() => instance.remove([known.marker]));
      }
      if (current?.key === signature) {
        return;
      }
      const element = createPin(point, size, added.length);
      const zIndex = active
        ? 60
        : candidate
          ? size === "photo"
            ? 25
            : 20
          : point.tone === "sight"
            ? 40
            : 35;
      if (current) {
        current.marker.setContent(element);
        current.marker.setzIndex(zIndex);
        pins.set(point.id, { ...current, element, key: signature, size, point });
        return;
      }
      const marker = new sdk.Marker({
        position: point.location,
        content: element,
        title: point.name,
        zIndex,
      });
      if (point.tone === "sight" || point.tone === "meal") {
        marker.on("click", () => select.current?.(point.id));
      }
      pins.set(point.id, { marker, element, key: signature, size, point });
      added.push(marker);
    });
    const removed = [...pins].filter(([id]) => !seen.has(id));
    for (const [id] of removed) {
      pins.delete(id);
    }
    quietly(() => instance.remove(removed.map(([, pin]) => pin.marker)));
    instance.add(added);

    // 挨得太近时，后面的照片缩成圆点，名称放不下就收起
    const declutter = () =>
      quietly(() => container.current && arrange(stage, container.current));
    declutter();
    const later = setTimeout(declutter, 900);
    instance.on("zoomend", declutter);
    instance.on("moveend", declutter);
    return () => {
      clearTimeout(later);
      quietly(() => {
        instance.off("zoomend", declutter);
        instance.off("moveend", declutter);
      });
    };
  }, [stage, data, activeId, cinematic, days.length]);

  // 视野：选中某站时推近，否则收进全部站点
  const moved = useRef(false);
  const focus = data.points.find((point) => point.id === activeId) ?? null;
  useEffect(() => {
    if (!stage) {
      return;
    }
    const { instance, sdk } = stage;
    const arrived = data.points.length > 0;
    const now = still() || (!moved.current && !initial.current);
    if (!arrived) {
      if (target?.location) {
        instance.setZoomAndCenter(CITY_ZOOM, target.location, still(), 2600);
      } else if (target) {
        instance.setCity(target.city);
      }
      moved.current = Boolean(target);
      return;
    }
    moved.current = true;
    // 窄屏时浮层在地图之外，不必留出空间
    const roomy = (container.current?.clientWidth ?? 0) > 640;
    const padding = cinematic && roomy ? inset : [48, 48, 48, 48];
    const pitch = !cinematic || days.length > 1 ? 0 : focus ? 48 : 36;
    const overlays = focus
      ? [new sdk.Marker({ position: focus.location })]
      : mainPoints(data.points).map(
          (item) => new sdk.Marker({ position: item.location }),
        );
    const [zoom, center] = instance.getFitZoomAndCenterByOverlays(
      overlays,
      padding,
      focus ? 15.2 : 15.6,
    );
    const place: Coordinate = [center.getLng(), center.getLat()];
    if (cinematic) {
      instance.setPitch(pitch, now, 900);
    }
    instance.setZoomAndCenter(focus ? 15.2 : zoom, focus?.location ?? place, now, 900);
  }, [stage, data, focus, target, cinematic, inset, days.length]);

  if (failed) {
    return (
      <SchematicMap
        data={data}
        activeId={activeId}
        onSelect={onSelect}
        className={className}
        framed={framed}
      />
    );
  }
  return (
    <div className={`relative overflow-hidden ${frame} bg-paper-deep ${className}`}>
      {/* 高德 SDK 会把容器改为 position:relative，因此用文档流内的全尺寸而不是 absolute 铺满 */}
      <div
        ref={container}
        className="h-full w-full"
        role="application"
        aria-label="行程地图"
      />
      {cinematic && stage ? <Crowd stage={stage} /> : null}
      {!stage ? (
        <div className="absolute inset-0 grid place-items-center text-sm text-ink-faint">
          地图加载中…
        </div>
      ) : null}
    </div>
  );
}

/** 已排进行程的站点优先；只有候选时去掉离得很远的，避免画面缩得过小 */
function mainPoints(points: MapPoint[]): MapPoint[] {
  const chosen = points.filter((point) => point.tone !== "candidate");
  if (chosen.length) {
    return chosen;
  }
  const middle = (values: number[]) =>
    [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const lng = middle(points.map((point) => point.location[0]));
  const lat = middle(points.map((point) => point.location[1]));
  const near = points.filter(
    (point) => Math.hypot(point.location[0] - lng, point.location[1] - lat) < 0.22,
  );
  return near.length ? near : points;
}

const PHOTO_HALF = 25;
const PRIORITY: Record<MapPoint["tone"], number> = {
  sight: 1,
  station: 2,
  meal: 3,
  hotel: 4,
  candidate: 5,
};

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const SIDES = ["below", "right", "left", "above"] as const;
const overlaps = (a: Box, b: Box) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

/** 挨得太近的照片缩成编号圆点；名称依次尝试下、右、左、上，都放不下就收起 */
function arrange({ instance, pins }: Stage, { clientWidth, clientHeight }: HTMLElement) {
  const ordered = [...pins.values()]
    .map((pin) => {
      const pixel = instance.lngLatToContainer(pin.point.location);
      return { pin, x: pixel.getX(), y: pixel.getY(), half: 13 };
    })
    .sort(
      (a, b) =>
        Number(b.pin.size === "card") - Number(a.pin.size === "card") ||
        PRIORITY[a.pin.point.tone] - PRIORITY[b.pin.point.tone],
    );
  const placed: typeof ordered = [];
  for (const item of ordered) {
    if (item.pin.size === "photo") {
      const crowded = placed.some(
        (other) =>
          Math.hypot(other.x - item.x, other.y - item.y) < other.half + PHOTO_HALF - 4,
      );
      item.pin.element.dataset.compact = String(crowded);
      item.half = crowded ? 13 : PHOTO_HALF;
    } else if (item.pin.size === "mini") {
      item.half = 5;
    }
    placed.push(item);
  }
  const taken: Box[] = placed.map(({ x, y, half }) => ({
    left: x - half,
    right: x + half,
    top: y - half,
    bottom: y + half,
  }));
  for (const { pin, x, y, half } of placed) {
    const label = pin.element.querySelector(".pin-label");
    if (!(label instanceof HTMLElement)) {
      continue;
    }
    const [w, h] = [label.offsetWidth, label.offsetHeight];
    const gap = half + 4;
    const boxes: Record<(typeof SIDES)[number], Box> = {
      below: { left: x - w / 2, right: x + w / 2, top: y + gap, bottom: y + gap + h },
      right: { left: x + gap, right: x + gap + w, top: y - h / 2, bottom: y + h / 2 },
      left: { left: x - gap - w, right: x - gap, top: y - h / 2, bottom: y + h / 2 },
      above: { left: x - w / 2, right: x + w / 2, top: y - gap - h, bottom: y - gap },
    };
    const side =
      pin.size === "card"
        ? "below"
        : SIDES.find((option) => {
            const box = boxes[option];
            const inside =
              box.left > 4 &&
              box.right < clientWidth - 4 &&
              box.top > 4 &&
              box.bottom < clientHeight - 4;
            return inside && !taken.some((other) => overlaps(box, other));
          });
    pin.element.dataset.side = side ?? "none";
    if (side) {
      taken.push(boxes[side]);
    }
  }
}

/** 预演动画画布，随播放时钟与地图视角刷新 */
function Crowd({ stage }: { stage: Stage }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const { instance } = stage;
    const project = (location: Coordinate): [number, number] => {
      const pixel = instance.lngLatToContainer(location);
      return [pixel.getX(), pixel.getY()];
    };
    const draw = () => {
      const { tracks, minute } = useRehearsal.getState();
      if (canvas.current) {
        quietly(() => drawCrowd(canvas.current!, tracks, minute, project));
      }
    };
    draw();
    const events = ["mapmove", "zoomchange", "viewchange", "resize", "moveend"];
    events.forEach((name) => instance.on(name, draw));
    const stop = useRehearsal.subscribe(draw);
    return () => {
      stop();
      quietly(() => events.forEach((name) => instance.off(name, draw)));
    };
  }, [stage]);
  return (
    <canvas
      ref={canvas}
      aria-hidden
      className="pointer-events-none absolute inset-0 size-full"
    />
  );
}

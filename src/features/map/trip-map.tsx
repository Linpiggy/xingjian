/**
 * 行程地图：高德 JS API 2.0 上的照片标记与真实路线，并可叠加 1000 次预演的动画。
 * 标记与路线按 id 增量更新：规划过程中数据频繁到达时，已有的内容不会重新闪现。
 * 未配置 JS Key 或加载失败时退回示意图。
 */
"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Coordinate, Day, Hotel, Place, Station } from "@/lib/schema";
import {
  checkSize,
  loadSdk,
  mapStyle,
  quietly,
  type AMapMap,
  type AMapMarker,
  type AMapSdk,
} from "./amap";
import { Crowd, type CrowdView } from "./crowd";
import { buildMapData, type MapPoint } from "./map-data";
import type { Inset } from "./map-slot";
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
const PLAIN_INSET: Inset = [48, 48, 48, 48];
/** 宽度够大才用照片标记与倾斜视角；小卡片里只画编号，站名看旁边的列表 */
const RICH_WIDTH = 520;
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
  inset = PLAIN_INSET,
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
  /** 带预演动画的地图；放得够大时用照片标记与倾斜视角 */
  cinematic?: boolean;
  /** 大地图四周留给浮层的空间 */
  inset?: Inset;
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

  // 地图会在页面之间搬动，尺寸变化后换成合适的画法并重新取景
  const [size, setSize] = useState<[number, number]>([0, 0]);
  useEffect(() => {
    const node = container.current;
    if (!node) {
      return;
    }
    const check = () => checkSize(node);
    // 搬动后 SDK 用来监听尺寸的 iframe 会重新载入，等它接好监听再核对
    const reloaded = (event: Event) => {
      if (event.target instanceof HTMLIFrameElement) {
        requestAnimationFrame(check);
      }
    };
    const observer = new ResizeObserver(check);
    observer.observe(node);
    node.addEventListener("load", reloaded, true);
    return () => {
      observer.disconnect();
      node.removeEventListener("load", reloaded, true);
    };
  }, [failed]);
  const rich = cinematic && size[0] >= RICH_WIDTH;
  const compact = cinematic && !rich;

  // 用 layout effect：离开页面时要赶在容器移除之前销毁，否则 SDK 的动画帧会拿到 0×0 的容器而报错
  useLayoutEffect(() => {
    if (!key || !container.current) {
      return;
    }
    let disposed = false;
    let instance: AMapMap | null = null;
    const timer = setTimeout(() => setFailed(true), 15_000);
    loadSdk(key)
      .then((sdk) => {
        const node = container.current;
        if (disposed || !node) {
          return;
        }
        const measure = () => setSize([node.clientWidth, node.clientHeight]);
        instance = new sdk.Map(node, {
          ...(initial.current ? COUNTRY : { zoom: 12 }),
          viewMode: cinematic ? "3D" : "2D",
          ...mapStyle(),
          features: ["bg", "road", "building"],
          skyColor: "#eef1ee",
        });
        // resize 在 SDK 采用新尺寸的前一刻发出，等它采用之后再取景
        instance.on("resize", () => queueMicrotask(measure));
        instance.on("complete", () => {
          clearTimeout(timer);
          if (!disposed && instance) {
            measure();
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
      let look: PinSize = candidate || (compact && days.length > 1) ? "mini" : "dot";
      if (rich && active && point.photo) {
        look = "card";
      } else if (rich && point.photo && days.length < 2) {
        photos += candidate ? 1 : 0;
        look = candidate && photos > CANDIDATE_PHOTOS ? "mini" : "photo";
      }
      const signature = [look, point.name, point.label, point.color, point.time].join(
        "|",
      );
      const known = pins.get(point.id);
      // 编号相同但换了地方：旧标记按移除处理
      const same = known && String(known.point.location) === String(point.location);
      const current = same ? known : undefined;
      if (known && !same) {
        quietly(() => instance.remove([known.marker]));
      }
      const zIndex = active
        ? 60
        : candidate
          ? look === "photo"
            ? 25
            : 20
          : point.tone === "sight"
            ? 40
            : 35;
      if (current?.key === signature) {
        current.element.dataset.active = String(active);
        current.marker.setzIndex(zIndex);
        return;
      }
      const element = createPin(point, look, added.length);
      element.dataset.active = String(active);
      if (current) {
        current.marker.setContent(element);
        current.marker.setzIndex(zIndex);
        pins.set(point.id, { ...current, element, key: signature, size: look, point });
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
      pins.set(point.id, { marker, element, key: signature, size: look, point });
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
      quietly(() => container.current && arrange(stage, container.current, compact));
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
  }, [stage, data, activeId, rich, compact, days.length]);

  // 视野：选中某站时推近，否则收进全部站点；小卡片里始终显示整天，选中项只加重标记
  const moved = useRef(false);
  const fitted = useRef<[number, number] | null>(null);
  const focus = compact
    ? null
    : (data.points.find((point) => point.id === activeId) ?? null);
  useEffect(() => {
    if (!stage) {
      return;
    }
    const { instance, sdk } = stage;
    const arrived = data.points.length > 0;
    const resized = fitted.current !== null && fitted.current !== size;
    fitted.current = size;
    // 时长为 0 表示立即就位，同时取消还没走完的镜头移动
    const pace = still() || resized || (!moved.current && !initial.current) ? 0 : 900;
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
    const roomy = size[0] - inset[2] - inset[3] > 240;
    const padding = cinematic && roomy ? inset : PLAIN_INSET;
    const pitch = !rich || days.length > 1 ? 0 : focus ? 48 : 36;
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
      instance.setPitch(pitch, false, pace);
    }
    instance.setZoomAndCenter(focus ? 15.2 : zoom, focus?.location ?? place, false, pace);
  }, [stage, data, focus, target, cinematic, rich, inset, size, days.length]);

  const crowd = useMemo<CrowdView | null>(() => {
    if (!stage) {
      return null;
    }
    const { instance } = stage;
    const events = ["mapmove", "zoomchange", "viewchange", "resize", "moveend"];
    return {
      projection: () => (location) => {
        const pixel = instance.lngLatToContainer(location);
        return [pixel.getX(), pixel.getY()];
      },
      watch: (redraw) => {
        events.forEach((name) => instance.on(name, redraw));
        return () => quietly(() => events.forEach((name) => instance.off(name, redraw)));
      },
    };
  }, [stage]);

  if (failed) {
    return (
      <SchematicMap
        inset={cinematic ? inset : null}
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
        className="h-full min-h-px w-full min-w-px"
        role="application"
        aria-label="行程地图"
      />
      {cinematic && crowd ? <Crowd view={crowd} /> : null}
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
  const away = ({ location }: MapPoint) =>
    Math.hypot(location[0] - lng, location[1] - lat);
  return points
    .toSorted((a, b) => away(a) - away(b))
    .slice(0, Math.ceil(points.length * 0.85));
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

/** 挨得太近的照片缩成编号圆点；名称依次尝试下、右、左、上，都放不下就收起，悬停时再显示 */
function arrange(
  { instance, pins }: Stage,
  { clientWidth, clientHeight }: HTMLElement,
  compact: boolean,
) {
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
    const named =
      !compact ||
      pin.point.tone === "station" ||
      (pin.size === "dot" && pin.element.dataset.active === "true");
    const side = !named
      ? undefined
      : pin.size === "card"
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

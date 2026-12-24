/**
 * 首屏地图：可拖动缩放；点任意位置落下图钉并识别所在城市，图钉可再拖动；
 * 也可以扔飞镖，由它随机决定去哪。地图不可用时以照片作底，飞镖仍可使用。
 */
"use client";

import { Minus, Plus, Scan } from "lucide-react";
import { animate } from "motion/react";
import Image from "next/image";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { loadSdk, type AMapMap, type AMapSdk } from "@/features/map/trip-map";
import { DESTINATIONS, destinationFor, QUICK_CITIES } from "@/lib/destinations";
import type { Coordinate } from "@/lib/schema";
import { DART_SVG, DART_TIP } from "./dart";
import { useMotionReduced } from "./reveal";

export interface Picked {
  city: string;
  location: Coordinate;
  via: "city" | "pin" | "dart";
}

export interface HeroMapHandle {
  /** 播放投掷动画，命中后返回 */
  throwAt: (location: Coordinate) => Promise<void>;
}

/** 密集区域的照片气泡相对城市点错开（像素），避免互相遮挡 */
const OFFSETS: Record<string, [number, number]> = {
  北京: [0, -46],
  西安: [-6, -46],
  成都: [-44, -14],
  重庆: [-34, 38],
  长沙: [22, 40],
  南京: [-26, -50],
  苏州: [42, -52],
  上海: [62, -6],
  杭州: [54, 38],
  厦门: [50, 18],
  广州: [36, 38],
};
const LABEL = "font:500 12px/1.4 'Noto Sans SC Variable',sans-serif;white-space:nowrap";
/** 右侧有其他标记，地名放在左边 */
const LABEL_LEFT = new Set([
  "景德镇",
  "桂林",
  "三亚",
  "大理",
  "丽江",
  "南京",
  "苏州",
  "成都",
]);
/** 窄屏全国视角只标这些地名，其余只留圆点 */
const NARROW_LABELS = new Set([
  "北京",
  "西安",
  "成都",
  "上海",
  "广州",
  "拉萨",
  "敦煌",
  "喀什",
  "哈尔滨",
  "三亚",
  "大理",
]);
/** 全国视角不显示底图地名，放大后再显示 */
const DETAIL_ZOOM = 6.5;

function bubble(city: string): string {
  const [dx, dy] = OFFSETS[city];
  const photo = destinationFor(city)?.photo ?? "";
  return `<div style="position:relative;width:0;height:0"><svg width="1" height="1" style="position:absolute;overflow:visible"><line x2="${dx}" y2="${dy}" stroke="#1c7557" stroke-width="1.2"/><circle r="3.5" fill="#1c7557" stroke="#fff" stroke-width="1.5"/></svg><div style="position:absolute;left:${dx}px;top:${dy}px;transform:translate(-50%,-50%);cursor:pointer"><img src="/_next/image?url=${encodeURIComponent(photo)}&w=128&q=75" alt="" style="display:block;width:48px;height:48px;border-radius:50%;object-fit:cover;border:2.5px solid #fff;box-shadow:0 3px 10px rgb(29 37 33 / .22)"><div style="position:absolute;left:50%;bottom:-8px;transform:translateX(-50%);background:#fff;color:#1d2521;border-radius:6px;padding:0 6px;box-shadow:0 1px 4px rgb(29 37 33 / .15);${LABEL}">${city}</div></div></div>`;
}

function dot(city: string, labelled: boolean): string {
  const side = LABEL_LEFT.has(city) ? "right:9px" : "left:9px";
  return `<div style="position:relative;width:0;height:0"><div style="position:absolute;transform:translate(-50%,-50%);padding:8px;cursor:pointer"><div style="width:9px;height:9px;border-radius:50%;background:#1c7557;border:2px solid #fff;box-sizing:border-box;box-shadow:0 1px 4px rgb(29 37 33 / .35)"></div></div><div style="position:absolute;${side};top:-9px;color:#535e58;cursor:pointer;text-shadow:0 0 3px #fff,0 0 3px #fff;${LABEL}">${labelled ? city : ""}</div></div>`;
}

const PIN = `<div style="position:relative;width:0;height:0;cursor:grab"><svg width="36" height="46" viewBox="0 0 36 46" style="position:absolute;left:-18px;top:-45px;filter:drop-shadow(0 4px 5px rgb(29 37 33 / .3))"><path d="M18 45C18 45 34 28 34 17A16 16 0 1 0 2 17C2 28 18 45 18 45Z" fill="#b4471f" stroke="#fff" stroke-width="2"/><circle cx="18" cy="17" r="6" fill="#fff"/></svg></div>`;
const STUCK_DART = `<div style="position:relative;width:0;height:0"><div style="position:absolute;left:${-DART_TIP[0]}px;top:${-DART_TIP[1]}px;pointer-events:none">${DART_SVG}</div></div>`;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function HeroMap({
  ref,
  picked,
  onCity,
  onPin,
}: {
  ref?: Ref<HeroMapHandle>;
  picked: Picked | null;
  onCity: (city: string) => void;
  onPin: (location: Coordinate) => void;
}) {
  const key = process.env.NEXT_PUBLIC_AMAP_JS_KEY;
  const reduced = useMotionReduced();
  const frame = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const dart = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<{ instance: AMapMap; sdk: AMapSdk } | null>(null);
  const zoomed = useRef(false);
  const handlers = useRef({ onCity, onPin });
  useEffect(() => {
    handlers.current = { onCity, onPin };
  }, [onCity, onPin]);

  useEffect(() => {
    if (!key || !container.current) {
      return;
    }
    let disposed = false;
    let instance: AMapMap | null = null;
    loadSdk(key)
      .then((sdk) => {
        if (disposed || !container.current) {
          return;
        }
        instance = new sdk.Map(container.current, {
          zoom: 4.4,
          center: [104, 34],
          zooms: [3, 12],
          viewMode: "2D",
          mapStyle: "amap://styles/whitesmoke",
          features: ["bg", "road"],
          // 滚轮留给页面滚动；触屏单指也留给页面，双指可缩放
          scrollWheel: false,
          dragEnable: matchMedia("(pointer: fine)").matches,
        });
        instance.on("click", (event) =>
          handlers.current.onPin([event.lnglat.getLng(), event.lnglat.getLat()]),
        );
        let detailed = false;
        instance.on("zoomend", () => {
          const next = (instance?.getZoom() ?? 0) >= DETAIL_ZOOM;
          if (next !== detailed) {
            detailed = next;
            instance?.setFeatures(next ? ["bg", "road", "point"] : ["bg", "road"]);
          }
        });
        instance.on("complete", () => {
          if (!disposed && instance) {
            setMap({ instance, sdk });
          }
        });
      })
      .catch(() => undefined);
    return () => {
      disposed = true;
      try {
        instance?.destroy();
      } catch {
        // ignore
      }
    };
  }, [key]);

  // 城市标记
  useEffect(() => {
    if (!map) {
      return;
    }
    // 窄屏放不下照片气泡，只标地名
    const roomy = (container.current?.clientWidth ?? 0) >= 560;
    const markers = DESTINATIONS.map((item) => {
      const main = roomy && item.city in OFFSETS;
      const marker = new map.sdk.Marker({
        position: item.location,
        content: main
          ? bubble(item.city)
          : dot(item.city, roomy || NARROW_LABELS.has(item.city)),
        zIndex: main ? 30 : 20,
        title: item.city,
      });
      marker.on("click", () => handlers.current.onCity(item.city));
      return marker;
    });
    map.instance.add(markers);
    showAll(map, true);
    return () => {
      try {
        map.instance.remove(markers);
      } catch {
        // ignore
      }
    };
  }, [map]);

  // 图钉或命中的飞镖
  useEffect(() => {
    if (!map || !picked || picked.via === "city") {
      return;
    }
    const pin = picked.via === "pin";
    const marker = new map.sdk.Marker({
      position: picked.location,
      content: pin ? PIN : STUCK_DART,
      zIndex: 60,
      draggable: pin,
    });
    if (pin) {
      marker.on("dragend", (event) =>
        handlers.current.onPin([event.lnglat.getLng(), event.lnglat.getLat()]),
      );
    }
    map.instance.add([marker]);
    return () => {
      try {
        map.instance.remove([marker]);
      } catch {
        // ignore
      }
    };
  }, [map, picked]);

  // 视野：选城市或命中后推近，关闭后回到全国；手动落点时不移动，避免打断继续挑选
  useEffect(() => {
    if (!map) {
      return;
    }
    if (picked && picked.via !== "pin") {
      zoomed.current = true;
      map.instance.setZoomAndCenter(7.5, picked.location, false, reduced ? 0 : 1100);
    } else if (!picked && zoomed.current) {
      zoomed.current = false;
      showAll(map, false);
    }
  }, [map, picked, reduced]);

  useImperativeHandle(ref, () => ({
    async throwAt(location) {
      const box = frame.current;
      const node = dart.current;
      const mark = ring.current;
      if (reduced || !box || !node || !mark) {
        return;
      }
      if (map) {
        showAll(map, true);
        await wait(260);
      }
      const { width, height } = box.getBoundingClientRect();
      const toPixel = (point: Coordinate) => {
        const at = map?.instance.lngLatToContainer(point);
        return at ? { x: at.x, y: at.y } : { x: width / 2, y: height * 0.42 };
      };

      // 先在各地之间游移瞄准，逐渐变慢
      mark.style.opacity = "1";
      const stops = map
        ? [...DESTINATIONS].sort(() => Math.random() - 0.5).slice(0, 7)
        : [];
      for (const [index, item] of stops.entries()) {
        const at = toPixel(item.location);
        void animate(mark, { x: at.x, y: at.y }, { duration: 0.09 });
        await wait(80 + index * 18);
      }
      const target = toPixel(location);
      await animate(mark, { x: target.x, y: target.y }, { duration: 0.22 });

      // 从右下方掷出：横向匀速、纵向带弧线，由近及远变小
      const start = { x: width * 0.92, y: height + 40 };
      const lift = Math.min(start.y, target.y) - 40;
      node.style.opacity = "1";
      await Promise.all([
        animate(node, { x: [start.x, target.x] }, { duration: 0.6, ease: "linear" }),
        animate(
          node,
          { y: [start.y, (start.y + lift) / 2 - 60, target.y] },
          { duration: 0.6, times: [0, 0.5, 1], ease: ["easeOut", "easeIn"] },
        ),
        animate(
          node,
          { scale: [3, 1], rotate: [28, -4] },
          { duration: 0.6, ease: "easeIn" },
        ),
      ]);

      // 命中：镖身颤动、地图轻震、涟漪扩散
      void animate(node, { rotate: [-4, 9, -6, 3, 0] }, { duration: 0.45 });
      void animate(box, { x: [0, -5, 4, -2, 0] }, { duration: 0.28 });
      void animate(mark, { scale: [1, 3.4], opacity: [1, 0] }, { duration: 0.6 });
      await wait(700);
      node.style.opacity = "0";
      void animate(mark, { scale: 1 }, { duration: 0 });
    },
  }));

  const photo = destinationFor(picked?.city ?? "")?.photo ?? DESTINATIONS[0].photo;
  const tool =
    "grid size-10 place-items-center text-ink-soft transition-colors hover:bg-paper-deep hover:text-ink";
  return (
    <div ref={frame} className="absolute inset-0 bg-paper-deep">
      {map ? null : (
        <>
          <Image
            src={photo}
            alt=""
            fill
            priority
            sizes="(min-width: 1024px) 65vw, 100vw"
            className="object-cover"
          />
          {key ? null : (
            <ul className="absolute inset-x-4 top-4 flex flex-wrap gap-1.5">
              {QUICK_CITIES.map((city) => (
                <li key={city}>
                  <button
                    type="button"
                    onClick={() => onCity(city)}
                    className="h-9 rounded-lg bg-card/95 px-3 text-sm text-ink hover:bg-card"
                  >
                    {city}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <div
        className={`absolute inset-0 transition-opacity duration-500 ${map ? "" : "pointer-events-none opacity-0"}`}
      >
        <div
          ref={container}
          className="h-full w-full"
          role="application"
          aria-label="目的地地图"
        />
      </div>
      {map ? (
        <div
          role="group"
          aria-label="地图缩放"
          className="absolute left-4 top-4 divide-y divide-line-soft overflow-hidden rounded-xl bg-card shadow-lift"
        >
          <button
            type="button"
            className={tool}
            aria-label="放大地图"
            onClick={() => map.instance.zoomIn()}
          >
            <Plus size={17} aria-hidden />
          </button>
          <button
            type="button"
            className={tool}
            aria-label="缩小地图"
            onClick={() => map.instance.zoomOut()}
          >
            <Minus size={17} aria-hidden />
          </button>
          <button
            type="button"
            className={tool}
            aria-label="看全国"
            onClick={() => showAll(map, false)}
          >
            <Scan size={16} aria-hidden />
          </button>
        </div>
      ) : null}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        <div ref={ring} className="absolute left-0 top-0 size-0 opacity-0">
          <span className="absolute -left-5 -top-5 size-10 rounded-full border-2 border-clay" />
          <span className="absolute -left-1 -top-1 size-2 rounded-full bg-clay" />
        </div>
        <div
          ref={dart}
          className="absolute left-0 top-0 size-0 opacity-0"
          style={{ transformOrigin: "0 0" }}
        >
          <span
            className="absolute"
            style={{ left: -DART_TIP[0], top: -DART_TIP[1] }}
            dangerouslySetInnerHTML={{ __html: DART_SVG }}
          />
        </div>
      </div>
    </div>
  );
}

/** 把全部目的地收进画面，边距含气泡尺寸与底部的飞镖栏 */
function showAll({ instance, sdk }: { instance: AMapMap; sdk: AMapSdk }, now: boolean) {
  instance.setFitView(
    DESTINATIONS.map((item) => new sdk.Marker({ position: item.location })),
    now,
    [40, 96, 40, 60],
    6,
  );
}

/**
 * 选点地图：可拖动缩放；点任意位置落下图钉并识别所在城市，图钉可再拖动。
 * 地图不可用时以照片作底，列出可选城市。
 */
"use client";

import { Minus, Plus, Scan } from "lucide-react";
import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { loadSdk, MAP_STYLE, type AMapMap, type AMapSdk } from "@/features/map/amap";
import { DESTINATIONS, destinationFor, QUICK_CITIES } from "@/lib/destinations";
import type { Coordinate } from "@/lib/schema";
import { useMotionReduced } from "@/features/home/reveal";

export interface Picked {
  city: string;
  location: Coordinate;
  via: "city" | "pin";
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

export function HeroMap({
  picked,
  onCity,
  onPin,
}: {
  picked: Picked | null;
  onCity: (city: string) => void;
  onPin: (location: Coordinate) => void;
}) {
  const key = process.env.NEXT_PUBLIC_AMAP_JS_KEY;
  const reduced = useMotionReduced();
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<{ instance: AMapMap; sdk: AMapSdk } | null>(null);
  const [failed, setFailed] = useState(!key);
  const zoomed = useRef(false);
  const handlers = useRef({ onCity, onPin });
  useEffect(() => {
    handlers.current = { onCity, onPin };
  }, [onCity, onPin]);

  // 用 layout effect：离开页面时要赶在容器移除之前销毁，否则 SDK 的动画帧会拿到 0×0 的容器而报错
  useLayoutEffect(() => {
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
          mapStyle: MAP_STYLE,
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
      .catch(() => setFailed(true));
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

  // 图钉
  useEffect(() => {
    if (!map || picked?.via !== "pin") {
      return;
    }
    const marker = new map.sdk.Marker({
      position: picked.location,
      content: PIN,
      zIndex: 60,
      draggable: true,
    });
    marker.on("dragend", (event) =>
      handlers.current.onPin([event.lnglat.getLng(), event.lnglat.getLat()]),
    );
    map.instance.add([marker]);
    return () => {
      try {
        map.instance.remove([marker]);
      } catch {
        // ignore
      }
    };
  }, [map, picked]);

  // 视野：选城市后推近，关闭后回到全国；手动落点时不移动，避免打断继续挑选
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

  const photo = destinationFor(picked?.city ?? "")?.photo ?? DESTINATIONS[0].photo;
  const tool =
    "grid size-10 place-items-center text-ink-soft transition-colors hover:bg-paper-deep hover:text-ink";
  return (
    <div className="absolute inset-0 bg-paper-deep">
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
          {!failed ? null : (
            <ul className="absolute inset-x-4 top-4 flex flex-wrap gap-1.5">
              {QUICK_CITIES.map((city) => (
                <li key={city}>
                  <button
                    type="button"
                    onClick={() => onCity(city)}
                    className="h-9 rounded-md bg-card px-3.5 text-sm text-ink shadow-lift hover:bg-paper-deep"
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
          className="absolute left-4 top-4 divide-y divide-line-soft overflow-hidden rounded-lg bg-card shadow-lift"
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
    </div>
  );
}

/** 把全部目的地收进画面，边距含气泡尺寸 */
function showAll({ instance, sdk }: { instance: AMapMap; sdk: AMapSdk }, now: boolean) {
  instance.setFitView(
    DESTINATIONS.map((item) => new sdk.Marker({ position: item.location })),
    now,
    [50, 40, 60, 70],
    6,
  );
}

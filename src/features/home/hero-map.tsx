/**
 * 首屏的中国地图：城市以照片气泡标出，选中后飞入该城市。
 * 只在桌面端且配置了 JS Key 时加载；加载完成前与失败时由下层照片兜底。
 */
"use client";

import { useEffect, useRef, useState } from "react";
import { loadSdk, type AMapMap, type AMapSdk } from "@/features/map/trip-map";
import { destinationFor } from "@/lib/destinations";
import type { Coordinate } from "@/lib/schema";

/** 气泡相对城市点的偏移（像素），避开长三角等密集区域的重叠 */
export const MAP_CITIES: {
  city: string;
  location: Coordinate;
  offset: [number, number];
}[] = [
  { city: "北京", location: [116.4, 39.9], offset: [44, -22] },
  { city: "西安", location: [108.947, 34.261], offset: [0, -58] },
  { city: "成都", location: [104.07, 30.67], offset: [-6, -60] },
  { city: "重庆", location: [106.55, 29.56], offset: [-58, 8] },
  { city: "长沙", location: [112.94, 28.23], offset: [0, -56] },
  { city: "南京", location: [118.8, 32.06], offset: [-30, -76] },
  { city: "苏州", location: [120.6, 31.3], offset: [54, -92] },
  { city: "上海", location: [121.47, 31.23], offset: [104, -26] },
  { city: "杭州", location: [120.16, 30.25], offset: [84, 52] },
  { city: "厦门", location: [118.09, 24.48], offset: [66, 6] },
  { city: "广州", location: [113.26, 23.13], offset: [-52, -34] },
];

const OVERVIEW: Coordinate = [98.3, 28.6];
const OVERVIEW_ZOOM = 4.9;

function bubble(city: string, [dx, dy]: [number, number], active: boolean): string {
  const photo = destinationFor(city)?.photo;
  const size = active ? 76 : 58;
  const face = photo
    ? `<img src="/_next/image?url=${encodeURIComponent(photo)}&w=256&q=75" alt="" style="width:100%;height:100%;object-fit:cover">`
    : `<span style="display:grid;place-items:center;width:100%;height:100%;background:#07694c;color:#fff;font:700 17px 'Noto Sans SC Variable',sans-serif">${city[0]}</span>`;
  return `<div style="position:relative;width:0;height:0"><svg width="1" height="1" style="position:absolute;overflow:visible"><line x1="0" y1="0" x2="${dx}" y2="${dy}" stroke="rgba(255,255,255,.75)" stroke-width="1.5"/><circle r="4" fill="#fff"/></svg><div style="position:absolute;left:${dx}px;top:${dy}px;transform:translate(-50%,-50%);cursor:pointer;text-align:center"><div style="width:${size}px;height:${size}px;border-radius:50%;overflow:hidden;border:3px solid #fff;box-shadow:0 8px 24px rgba(0,0,0,.45)">${face}</div><div style="position:absolute;left:50%;bottom:-9px;transform:translateX(-50%);background:#fff;color:#10201b;border-radius:7px;padding:2px 8px;font:600 13px/1.35 'Noto Sans SC Variable',sans-serif;white-space:nowrap">${city}</div></div></div>`;
}

export function HeroMap({
  city,
  onPick,
}: {
  /** 选中的城市；null 显示全国 */
  city: string | null;
  onPick: (city: string) => void;
}) {
  const key = process.env.NEXT_PUBLIC_AMAP_JS_KEY;
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<{ instance: AMapMap; sdk: AMapSdk } | null>(null);
  const pick = useRef(onPick);
  useEffect(() => {
    pick.current = onPick;
  }, [onPick]);

  useEffect(() => {
    if (!key || !container.current || !matchMedia("(min-width: 1024px)").matches) {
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
          zoom: OVERVIEW_ZOOM,
          center: OVERVIEW,
          viewMode: "2D",
          layers: [new sdk.TileLayer.Satellite()],
          // 滚轮留给页面滚动
          scrollWheel: false,
          showLabel: false,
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

  useEffect(() => {
    if (!map) {
      return;
    }
    const markers = MAP_CITIES.map((item) => {
      const active = item.city === city;
      const marker = new map.sdk.Marker({
        position: item.location,
        content: bubble(item.city, active ? [0, -64] : item.offset, active),
        zIndex: active ? 50 : 20,
        title: item.city,
      });
      marker.on("click", () => pick.current(item.city));
      return marker;
    });
    map.instance.add(markers);
    return () => {
      try {
        map.instance.remove(markers);
      } catch {
        // ignore
      }
    };
  }, [map, city]);

  useEffect(() => {
    if (!map) {
      return;
    }
    const target = MAP_CITIES.find((item) => item.city === city);
    if (target) {
      // 城市点落在画面右侧，左侧留给标题与表单
      const focus = new map.sdk.Marker({ position: target.location });
      const { clientWidth: width, clientHeight: height } = container.current!;
      map.instance.setFitView(
        [focus],
        false,
        [height * 0.2, height * 0.55, width * 0.56, width * 0.3],
        12,
      );
    } else {
      // 把全部城市收进标题右侧、表单上方的空白区，边距含气泡自身的尺寸
      map.instance.setFitView(
        MAP_CITIES.map((item) => new map.sdk.Marker({ position: item.location })),
        false,
        [120, 330, container.current!.clientWidth * 0.52, 150],
        OVERVIEW_ZOOM,
      );
    }
  }, [map, city]);

  return (
    <div
      className={`absolute inset-0 transition-opacity duration-1000 ${map ? "opacity-100" : "pointer-events-none opacity-0"}`}
    >
      <div
        ref={container}
        className="h-full w-full"
        role="application"
        aria-label="目的地地图"
      />
    </div>
  );
}

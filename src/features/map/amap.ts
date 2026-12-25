/** 高德 JS API 2.0 的加载与最小类型声明，只声明用到的部分 */
"use client";

import { canvasReadable } from "@/lib/canvas";
import type { Coordinate } from "@/lib/schema";

export interface AMapEvent {
  lnglat: { getLng(): number; getLat(): number };
}

export interface AMapMap {
  add(overlays: unknown[]): void;
  remove(overlays: unknown[]): void;
  setFitView(
    overlays?: unknown[] | null,
    immediately?: boolean,
    padding?: number[],
    maxZoom?: number,
  ): void;
  /** 计算能容纳这些覆盖物的缩放级别与中心，不移动地图 */
  getFitZoomAndCenterByOverlays(
    overlays: unknown[],
    padding?: number[],
    maxZoom?: number,
  ): [number, { getLng(): number; getLat(): number }];
  setZoomAndCenter(
    zoom: number,
    center: Coordinate,
    immediately?: boolean,
    duration?: number,
  ): void;
  setCity(city: string, done?: () => void): void;
  lngLatToContainer(location: Coordinate): { getX(): number; getY(): number };
  on(event: string, handler: (event: AMapEvent) => void): void;
  off(event: string, handler: (event: AMapEvent) => void): void;
  setFeatures(features: string[]): void;
  setPitch(pitch: number, immediately?: boolean, duration?: number): void;
  getZoom(): number;
  zoomIn(): void;
  zoomOut(): void;
  destroy(): void;
}

export interface AMapMarker {
  on(event: string, handler: (event: AMapEvent) => void): void;
  setContent(content: HTMLElement | string): void;
  setzIndex(value: number): void;
}

export interface AMapSdk {
  Map: new (container: HTMLElement, options: Record<string, unknown>) => AMapMap;
  Marker: new (options: Record<string, unknown>) => AMapMarker;
  Polyline: new (options: Record<string, unknown>) => {
    setPath(path: Coordinate[]): void;
  };
}

/** 低饱和底图：让路线与照片成为画面主角 */
export const mapStyle = () => ({
  mapStyle: "amap://styles/whitesmoke",
  // 底图文字要读回画布才能画出来，读数被打乱时会变成一块块杂点，宁可不显示
  showLabel: canvasReadable(),
});

/**
 * 开启防指纹的浏览器把画布上限报成 2048、像素比固定报成 2，高德据此判断显卡带不动，会退回彩色的旧底图。
 * 遇到这种情况，让它在加载时按 1 倍像素比检测；返回还原函数。
 */
function easeDetection(): () => void {
  const gl = document.createElement("canvas").getContext("webgl");
  const limit = Number(gl?.getParameter(gl.MAX_RENDERBUFFER_SIZE) ?? 0);
  const side = Math.max(screen.width, screen.height);
  const original = Object.getOwnPropertyDescriptor(window, "devicePixelRatio");
  if (!original || limit < side || limit >= side * Math.min(2, devicePixelRatio)) {
    return () => {};
  }
  Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 1 });
  return () => Object.defineProperty(window, "devicePixelRatio", original);
}

let sdkPromise: Promise<AMapSdk> | null = null;

export function loadSdk(key: string): Promise<AMapSdk> {
  if (!sdkPromise) {
    (window as unknown as { _AMapSecurityConfig: unknown })._AMapSecurityConfig = {
      serviceHost: `${window.location.origin}/_AMapService`,
    };
    const restore = easeDetection();
    sdkPromise = import("@amap/amap-jsapi-loader")
      .then(({ default: loader }) => loader.load({ key, version: "2.0" }))
      .then((sdk) => sdk as AMapSdk)
      .catch((error) => {
        sdkPromise = null;
        throw error;
      })
      .finally(restore);
  }
  return sdkPromise;
}

/** 高德只在内嵌 iframe 的尺寸变化时才更新画布，这里主动触发一次 */
export function checkSize(container: HTMLElement) {
  container.querySelector("iframe")?.contentWindow?.dispatchEvent(new Event("resize"));
}

/** 地图实例可能已先被销毁，此时的清理调用可以忽略 */
export function quietly(action: () => void) {
  try {
    action();
  } catch {
    // ignore
  }
}

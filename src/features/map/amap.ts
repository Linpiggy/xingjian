/** 高德 JS API 2.0 的加载与最小类型声明，只声明用到的部分 */
"use client";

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
export const MAP_STYLE = "amap://styles/whitesmoke";

let sdkPromise: Promise<AMapSdk> | null = null;

export function loadSdk(key: string): Promise<AMapSdk> {
  if (!sdkPromise) {
    (window as unknown as { _AMapSecurityConfig: unknown })._AMapSecurityConfig = {
      serviceHost: `${window.location.origin}/_AMapService`,
    };
    sdkPromise = import("@amap/amap-jsapi-loader")
      .then(({ default: loader }) => loader.load({ key, version: "2.0" }))
      .then((sdk) => sdk as AMapSdk)
      .catch((error) => {
        sdkPromise = null;
        throw error;
      });
  }
  return sdkPromise;
}

/** 地图实例可能已先被销毁，此时的清理调用可以忽略 */
export function quietly(action: () => void) {
  try {
    action();
  } catch {
    // ignore
  }
}

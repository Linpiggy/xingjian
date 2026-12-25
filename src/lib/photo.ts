/** 高德 POI 图片：地址校验、同源代理与站点配图 */
import type { Stop } from "./schema";

export function isAllowedPhoto(value: string): URL | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      !/(^|\.)(autonavi|amap)\.com$/.test(url.hostname) ||
      url.username ||
      url.password
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

export function proxiedPhoto(url: string): string {
  return `/api/photo?url=${encodeURIComponent(url)}`;
}

/** 站点配图：放行李、休整这类停留不配图，把画面留给要去玩的地方 */
export const stopPhoto = (stop: Pick<Stop, "kind" | "place">): string | undefined =>
  stop.kind === "rest" ? undefined : stop.place.photos[0];

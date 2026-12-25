/** 地图标记的 DOM：样式见 globals.css 的 .pin */
import { shortPlace } from "@/lib/format";
import { proxiedPhoto } from "@/lib/photo";
import type { MapPoint } from "./map-data";

/** card 选中的站点；photo 带照片的圆形标记；dot 编号；mini 小圆点 */
export type PinSize = "card" | "photo" | "dot" | "mini";

export function createPin(point: MapPoint, size: PinSize, order: number): HTMLElement {
  const pin = document.createElement("div");
  pin.className = "pin";
  pin.dataset.size = size;
  pin.style.setProperty("--pin", point.color);
  pin.style.setProperty("--order", String(Math.min(order, 12)));

  const body = document.createElement("div");
  body.className = "pin-body";
  pin.append(body);

  if (point.photo && (size === "photo" || size === "card")) {
    const image = document.createElement("img");
    image.src = point.photo;
    image.alt = "";
    image.referrerPolicy = "no-referrer";
    // 直连失败时改走同源代理，仍打不开就退回编号圆点
    image.onerror = () => {
      const fallback = proxiedPhoto(point.photo ?? "");
      if (image.getAttribute("src") !== fallback) {
        image.src = fallback;
        return;
      }
      image.remove();
      pin.dataset.size = point.label ? "dot" : "mini";
    };
    body.append(image);
  }
  if (point.label && size !== "mini") {
    const badge = document.createElement("span");
    badge.className = "pin-badge";
    badge.textContent = point.label;
    body.append(badge);
  }
  if (point.tone !== "candidate") {
    const label = document.createElement("span");
    label.className = "pin-label";
    const name = document.createElement("b");
    name.textContent = shortPlace(point.name, 9);
    label.append(name);
    if (point.time) {
      const time = document.createElement("i");
      time.textContent = point.time;
      label.append(time);
    }
    pin.append(label);
  }
  return pin;
}

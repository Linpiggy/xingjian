/** 用另一个真实地点替换站点：清空原地点的描述、票价与引用，避免张冠李戴 */
import { distance as formatDistance } from "./format";
import { distanceMeters } from "./geo";
import type { Place, Stop } from "./schema";

export function replacementStop(stop: Stop, place: Place, reason = "你手动选择的"): Stop {
  const meters = Math.round(distanceMeters(stop.place.location, place.location));
  return {
    ...stop,
    place,
    title: place.name,
    description: `${reason}${stop.kind === "meal" ? "餐厅" : "地点"}${place.type ? `（${place.type}）` : ""}，距原安排约 ${formatDistance(meters)}。${place.address ? `地址：${place.address}。` : ""}`,
    highlights: [],
    tips: [],
    dishes: [],
    citations: [],
    ticketCny: null,
    ticketSource: null,
    mealCny: stop.kind === "meal" ? place.avgCost : null,
    warnings: [],
    userEdited: true,
  };
}

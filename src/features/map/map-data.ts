/** 把行程数据整理成地图上的站点与路线 */
import type { Coordinate, Day, Hotel, Intercity, Place, Station } from "@/lib/schema";

export type PinTone = "sight" | "meal" | "candidate" | "hotel" | "station";

export interface MapPoint {
  id: string;
  name: string;
  location: Coordinate;
  label: string;
  tone: PinTone;
  color: string;
  photo?: string;
  /** 到达时刻，只在单日视图中显示 */
  time?: string;
}

export interface MapLine {
  id: string;
  path: Coordinate[];
  color: string;
  dashed: boolean;
}

export const TONE_COLORS: Record<PinTone, string> = {
  hotel: "#2a68a6",
  station: "#1d2521",
  sight: "#1c7557",
  meal: "#b4471f",
  candidate: "#666f6a",
};

/** 多天同时显示时，每天一种颜色；陶土色留给没通过预演的路线 */
export const DAY_COLORS = [
  "#1c7557",
  "#2a68a6",
  "#a16a0b",
  "#75457a",
  "#0f7d8c",
  "#a23a62",
  "#4a5568",
];
export const dayColor = (day: number) => DAY_COLORS[(day - 1) % DAY_COLORS.length];

export function buildMapData(
  days: Day[],
  {
    candidates = [],
    hotel = null,
    stations = [],
    risky = [],
  }: {
    candidates?: Place[];
    hotel?: Hotel | null;
    stations?: Station[];
    /** 没有通过预演的天，路线用警示色 */
    risky?: number[];
  } = {},
): { points: MapPoint[]; lines: MapLine[] } {
  const points: MapPoint[] = [];
  const lines: MapLine[] = [];
  const many = days.length > 1;
  for (const day of days) {
    const base = many ? dayColor(day.day) : TONE_COLORS.sight;
    day.stops.forEach((stop, index) => {
      const tone = stop.kind === "meal" ? "meal" : "sight";
      points.push({
        id: `${day.day}-${index}`,
        name: stop.place.name,
        location: stop.place.location,
        label: many ? `${day.day}·${index + 1}` : String(index + 1),
        tone,
        color: many ? base : TONE_COLORS[tone],
        photo: stop.place.photos[0],
        ...(many ? {} : { time: stop.start }),
      });
    });
    const legs = [day.startLeg, ...day.legs, day.endLeg];
    legs.forEach((leg, index) => {
      if (leg && leg.path.length >= 2) {
        lines.push({
          id: `${day.day}-${index}`,
          path: leg.path,
          color: risky.includes(day.day) ? TONE_COLORS.meal : base,
          dashed: leg.mode === "walking",
        });
      }
    });
  }
  const used = new Set(days.flatMap((day) => day.stops.map((stop) => stop.place.id)));
  for (const place of candidates) {
    if (!used.has(place.id)) {
      used.add(place.id);
      points.push({
        id: `c-${place.id}`,
        name: place.name,
        location: place.location,
        label: "",
        tone: "candidate",
        color: TONE_COLORS.candidate,
        photo: place.category === "sight" ? place.photos[0] : undefined,
      });
    }
  }
  // 先去酒店放行李时，酒店已经是当天的一站
  if (
    hotel &&
    !used.has(hotel.place.id) &&
    days.some((day) => day.startLeg || day.endLeg)
  ) {
    points.push({
      id: "hotel",
      name: hotel.place.name,
      location: hotel.place.location,
      label: "宿",
      tone: "hotel",
      color: TONE_COLORS.hotel,
    });
  }
  for (const station of stations) {
    points.push({
      id: `station-${station.name}`,
      name: station.name,
      location: station.location,
      label: "站",
      tone: "station",
      color: TONE_COLORS.station,
    });
  }
  return { points, lines };
}

/** 某一天地图上需要显示的车站：第一天的到达站、最后一天的出发站 */
export function stationsForDay(
  day: number,
  totalDays: number,
  intercity: Intercity | null,
): Station[] {
  const result: Station[] = [];
  if (day === 1 && intercity?.outbound && intercity.arrivalStation) {
    result.push(intercity.arrivalStation);
  }
  if (day === totalDays && intercity?.inbound && intercity.departureStation) {
    if (!result.some((item) => item.name === intercity.departureStation?.name)) {
      result.push(intercity.departureStation);
    }
  }
  return result;
}

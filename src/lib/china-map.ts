/**
 * 纸质地图用的底图：省级边界、投影与随机落点。
 * 采用等面积圆锥投影，因此在纸面上均匀取点，就是在国土上按面积均匀取点。
 * 边界由高德行政区数据简化而来，仅作示意。
 */
import raw from "@/data/china-map.json";
import type { Coordinate } from "./schema";

export type Point = [number, number];

export interface Province {
  name: string;
  tint: number;
  rings: Coordinate[][];
}

/** 数据以 0.01 度为单位存成一维整数数组 */
const decode = (flat: number[]): Coordinate[] =>
  Array.from({ length: flat.length / 2 }, (_, i) => [
    flat[i * 2] / 100,
    flat[i * 2 + 1] / 100,
  ]);

export const PROVINCES: Province[] = raw.provinces.map((item) => ({
  name: item.name,
  tint: item.tint,
  rings: item.rings.map(decode),
}));
export const SOUTH_SEA = {
  islands: raw.islands.flatMap(decode),
  dashes: raw.dashes.map(decode),
};

const RAD = Math.PI / 180;
const [P1, P2, P0, L0] = [25 * RAD, 47 * RAD, 36 * RAD, 105 * RAD];
const N = (Math.sin(P1) + Math.sin(P2)) / 2;
const C = Math.cos(P1) ** 2 + 2 * N * Math.sin(P1);
const rho = (lat: number) => Math.sqrt(C - 2 * N * Math.sin(lat)) / N;

/** 纸面尺寸（场景单位），原点在纸面中心，y 向上 */
export const PAPER = { width: 5.7, height: 4.4 };
const SCALE = 6.35;
const SHIFT: Point = [0.14, 0.03];

/** 经纬度 → 纸面坐标 */
export function toPaper([lng, lat]: Coordinate): Point {
  const r = rho(lat * RAD);
  const angle = N * (lng * RAD - L0);
  return [
    r * Math.sin(angle) * SCALE + SHIFT[0],
    (rho(P0) - r * Math.cos(angle)) * SCALE + SHIFT[1],
  ];
}

/** 纸面坐标 → 经纬度 */
export function fromPaper([x, y]: Point): Coordinate {
  const east = (x - SHIFT[0]) / SCALE;
  const down = rho(P0) - (y - SHIFT[1]) / SCALE;
  const r = Math.hypot(east, down);
  const lat = Math.asin((C - (r * N) ** 2) / (2 * N)) / RAD;
  return [(L0 + Math.atan2(east, down) / N) / RAD, lat];
}

function inside([x, y]: Coordinate, ring: Coordinate[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) {
      hit = !hit;
    }
  }
  return hit;
}

export function provinceAt(point: Coordinate): string | null {
  return (
    PROVINCES.find((item) => item.rings.some((ring) => inside(point, ring)))?.name ?? null
  );
}

export interface Landing {
  location: Coordinate;
  province: string;
}

/** 在国土范围内按面积均匀地取一个随机点 */
export function randomLanding(random: () => number = Math.random): Landing {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    const location = fromPaper([
      (random() - 0.5) * PAPER.width,
      (random() - 0.5) * PAPER.height,
    ]);
    const province = provinceAt(location);
    if (province) {
      return { location, province };
    }
  }
  return { location: [103.8, 36.1], province: "甘肃省" };
}

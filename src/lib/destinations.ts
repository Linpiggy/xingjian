/**
 * 目的地清单：封面照片、一句话介绍、大致位置与玩法倾向。
 * 图片来自 Wikimedia Commons，按各自许可署名使用（见 src/data/photos.json 与 /credits）；
 * 未收录的城市不配“相似”照片，改用行程中第一处景点的高德实景图或纯排版封面。
 */
import photos from "@/data/photos.json";
import type { Coordinate } from "./schema";

export const MOODS = ["看海", "进山", "古城", "美食"] as const;
export type Mood = (typeof MOODS)[number];

export interface PhotoCredit {
  author: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
}

export interface Destination {
  city: string;
  slug: string;
  tagline: string;
  /** 代表性位置（市中心或主要景点）的大致坐标，用于地图标注与飞镖落点 */
  location: Coordinate;
  moods: Mood[];
  photo: string;
  credit: PhotoCredit;
}

export interface GalleryPhoto {
  src: string;
  caption: string;
  credit: PhotoCredit;
}

const covers = photos.covers as Record<string, PhotoCredit>;
const galleries = photos.galleries as Record<
  string,
  (PhotoCredit & { file: string; caption: string })[]
>;

function place(
  city: string,
  slug: string,
  tagline: string,
  location: Coordinate,
  moods: Mood[],
): Destination {
  return {
    city,
    slug,
    tagline,
    location,
    moods,
    photo: `/images/destinations/${slug}.jpg`,
    credit: covers[slug],
  };
}

export const DESTINATIONS: Destination[] = [
  place("杭州", "hangzhou", "湖山之间，一城茶香", [120.149, 30.247], ["古城", "美食"]),
  place("苏州", "suzhou", "园林里的移步换景", [120.62, 31.31], ["古城", "美食"]),
  place("西安", "xian", "大雁塔下，长安旧梦", [108.947, 34.261], ["古城", "美食"]),
  place("成都", "chengdu", "慢下来的烟火气", [104.066, 30.66], ["美食"]),
  place("上海", "shanghai", "梧桐与天际线", [121.49, 31.235], ["美食"]),
  place("南京", "nanjing", "六朝烟水，梧桐满城", [118.79, 32.05], ["古城", "美食"]),
  place("北京", "beijing", "红墙金瓦，胡同人家", [116.397, 39.909], ["古城"]),
  place("重庆", "chongqing", "在山城里上上下下", [106.577, 29.557], ["进山", "美食"]),
  place("广州", "guangzhou", "一盅两件，慢慢叹茶", [113.265, 23.13], ["美食"]),
  place("厦门", "xiamen", "环岛路上吹海风", [118.067, 24.447], ["看海", "美食"]),
  place("长沙", "changsha", "岳麓山下，湘江水边", [112.975, 28.195], ["美食"]),
  place("大理", "dali", "苍山下，洱海边", [100.164, 25.694], ["进山", "古城"]),
  place("丽江", "lijiang", "抬头就是雪山", [100.235, 26.875], ["进山", "古城"]),
  place("桂林", "guilin", "坐船进山水画里", [110.29, 25.274], ["进山"]),
  place("青岛", "qingdao", "红瓦绿树，碧海蓝天", [120.318, 36.063], ["看海", "美食"]),
  place("黄山", "huangshan", "等一场云海", [118.168, 30.132], ["进山"]),
  place("张家界", "zhangjiajie", "石峰从雾里长出来", [110.482, 29.347], ["进山"]),
  place("敦煌", "dunhuang", "沙漠里藏着一弯月牙", [94.673, 40.088], ["古城"]),
  place("拉萨", "lhasa", "离天空近一点", [91.117, 29.657], ["进山", "古城"]),
  place("哈尔滨", "harbin", "冬夜里一座发光的冰城", [126.63, 45.77], ["美食"]),
  place("三亚", "sanya", "冬天也能下海", [109.51, 18.25], ["看海"]),
  place("泉州", "quanzhou", "半城烟火半城仙", [118.59, 24.907], ["古城", "看海", "美食"]),
  place("洛阳", "luoyang", "伊河两岸，千佛俯看", [112.45, 34.62], ["古城"]),
  place("武汉", "wuhan", "过早之后，去东湖骑车", [114.305, 30.59], ["美食"]),
  place("西宁", "xining", "去青海湖边等日出", [101.78, 36.62], ["进山"]),
  place("喀什", "kashgar", "老城里过慢日子", [75.99, 39.47], ["古城", "美食"]),
  place("景德镇", "jingdezhen", "老窑厂里做一只杯子", [117.18, 29.27], ["古城"]),
  place("大同", "datong", "佛像守了一千五百年", [113.3, 40.08], ["古城"]),
  place("威海", "weihai", "开车沿着海一直走", [122.12, 37.51], ["看海"]),
];

/** 知识库已覆盖、可作为快捷选项的城市 */
export const QUICK_CITIES = [
  "杭州",
  "北京",
  "上海",
  "西安",
  "成都",
  "苏州",
  "南京",
  "重庆",
  "广州",
  "厦门",
  "长沙",
];

export function destinationFor(city: string): Destination | null {
  const name = city.trim().replace(/(市|地区)$/u, "");
  return DESTINATIONS.find((item) => name.includes(item.city)) ?? null;
}

/** 城市图集，封面之外的补充照片 */
export function galleryOf(city: string): GalleryPhoto[] {
  const slug = destinationFor(city)?.slug;
  return (galleries[slug ?? ""] ?? []).map(({ file, caption, ...credit }) => ({
    src: `/images/gallery/${file}`,
    caption,
    credit,
  }));
}

/**
 * 飞镖的落点：按玩法筛选后随机选一座，避开最近落过的城市。
 * 全部落过时重新开始，保证总有结果。
 */
export function drawDestination(
  mood: Mood | null,
  recent: string[],
  random: () => number = Math.random,
): Destination {
  const pool = DESTINATIONS.filter((item) => !mood || item.moods.includes(mood));
  const fresh = pool.filter((item) => !recent.includes(item.city));
  const options = fresh.length
    ? fresh
    : pool.filter((item) => item.city !== recent[recent.length - 1]);
  return options[Math.floor(random() * options.length)] ?? pool[0];
}

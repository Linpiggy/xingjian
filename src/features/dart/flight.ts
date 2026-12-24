/** 投掷镜头的时间线：给定时刻，返回镜头、飞镖与特效的状态（纯函数，便于测试） */
import type { Coordinate } from "@/lib/schema";
import { normalize, toView, type DartPose, type Vec3 } from "./dart-model";

/** 各阶段的起止时刻（毫秒） */
export const TIMELINE = { release: 2100, impact: 5300, settled: 6200 };
const SPACE = { zoom: 4.1, center: [104, 34] as Coordinate };
const GROUND = { zoom: 15.6, pitch: 58, rotation: -32 };
/** 落地镜头的起始级别：云层遮住画面时从太空镜头切换过来 */
const APPROACH = 13.2;
/** 落地镜头需要预先载入的画面，由近及远 */
export const PRELOAD = [GROUND.zoom, 14.4, APPROACH];
const START: Vec3 = [0.52, -0.56, 5.4];
/** 命中后镖身在地面坐标系中的朝向：斜插，镖尾朝向镜头一侧的上方 */
const STUCK: Vec3 = normalize([0.86, -0.06, 0.92]);

export interface Shot {
  /** 当前使用的镜头：太空俯瞰或落地 */
  camera: "space" | "ground";
  zoom: number;
  center: Coordinate;
  pitch: number;
  rotation: number;
  dart: DartPose;
  /** 云层浓度 0—1 与穿越进度 0—1 */
  cloud: number;
  through: number;
  /** 速度线强度 0—1 */
  rush: number;
  /** 命中后经过的毫秒数；未命中为 null */
  since: number | null;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => {
  const x = clamp(value);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];

export function shotAt(ms: number, target: Coordinate): Shot {
  const { release, impact } = TIMELINE;
  const flight = clamp((ms - release) / (impact - release));
  const since = ms >= impact ? ms - impact : null;
  const dive = smooth(flight);
  const through = clamp((flight - 0.2) / 0.5);
  const ground = through >= 0.5;
  const zoom = ground
    ? mix(APPROACH, GROUND.zoom, 1 - (1 - clamp((flight - 0.45) / 0.55)) ** 2)
    : mix(SPACE.zoom, GROUND.zoom, dive);
  const pitch = GROUND.pitch * smooth((flight - 0.4) / 0.6);
  // 命中后镜头绕落点缓慢环行
  const rotation = GROUND.rotation * smooth((flight - 0.3) / 0.7) - (since ?? 0) * 0.0022;
  // 太空镜头中，落点先移到画面中心；残余偏移随放大等比缩小，屏幕上才是匀速靠拢
  const left = ground ? 0 : (1 - smooth(flight / 0.42)) * 2 ** (SPACE.zoom - zoom);
  const center: Coordinate = [
    target[0] + (SPACE.center[0] - target[0]) * left,
    target[1] + (SPACE.center[1] - target[1]) * left,
  ];

  // 出手前向镜头方向蓄力；飞行中段由镜头追随，最后一段脱离镜头扎向地面
  const windup = smooth(ms / 900);
  const pull = smooth((ms - release + 650) / 600) * 0.6 * (1 - smooth(flight / 0.12));
  const hover = Math.sin(ms / 420) * 0.05;
  const chase = 0.42 * smooth(flight / 0.4) + 0.58 * clamp((flight - 0.72) / 0.28) ** 2.2;
  const hand: Vec3 = [START[0], START[1] - (1 - windup) * 2.4 + hover, START[2] + pull];
  const tip = mix3(hand, [0, 0, 0], chase);
  tip[1] += Math.sin(chase * Math.PI) * 0.5;

  const toHand = normalize([hand[0] * 0.85, hand[1] * 0.85 - 0.15, hand[2]]);
  const stuck = toView(STUCK, pitch, rotation);
  let tail = normalize(mix3(toHand, stuck, smooth((flight - 0.55) / 0.45)));
  if (since !== null) {
    // 命中后的余颤，指数衰减
    const quiver = Math.exp(-since / 260) * Math.sin(since / 24) * 0.17;
    tail = normalize([tail[0] + quiver, tail[1], tail[2]]);
  } else if (flight > 0) {
    const sway = Math.sin(flight * 26) * 0.05 * (1 - flight);
    tail = normalize([tail[0] + sway, tail[1] + sway * 0.6, tail[2]]);
  }

  return {
    camera: ground ? "ground" : "space",
    zoom,
    center,
    pitch,
    rotation,
    dart: { tip, tail, spin: 0.4 + ms / 2600 + dive * 15 },
    cloud: Math.sin(through * Math.PI) ** 0.8,
    through,
    rush: Math.sin(clamp((flight - 0.08) / 0.9) * Math.PI),
    since,
  };
}

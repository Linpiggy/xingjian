/**
 * 投掷镜头的时间线：给定时刻，返回镜头与飞镖的状态（纯函数，便于测试）。
 * 场景坐标以纸面中心为原点：x 向右、y 向上、z 指向观众，纸面为 z = 0。
 */
import type { Point } from "@/lib/china-map";

export type Vec3 = [number, number, number];

/** 各阶段的时刻（毫秒）；settled 之后画面完全静止 */
export const TIMELINE = { release: 1300, impact: 3100, settled: 5200 };
/** 镜头垂直视角的一半的正切 */
export const LENS = Math.tan((17 * Math.PI) / 180);

export interface Camera {
  eye: Vec3;
  look: Vec3;
}
export interface DartPose {
  tip: Vec3;
  /** 从镖尖指向镖尾的单位向量 */
  tail: Vec3;
  spin: number;
}
export interface Shot {
  camera: Camera;
  dart: DartPose;
  /** 命中后的纸面震纹，1 → 0 */
  ripple: number;
  /** 落点圆圈的绘制进度 0—1 */
  ring: number;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => {
  const x = clamp(value);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
const mix = (a: number, b: number, t: number) => a * (1 - t) + b * t;
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [
  mix(a[0], b[0], t),
  mix(a[1], b[1], t),
  mix(a[2], b[2], t),
];
const blend = (a: Camera, b: Camera, t: number): Camera => ({
  eye: mix3(a.eye, b.eye, t),
  look: mix3(a.look, b.look, t),
});
export const normalize = ([x, y, z]: Vec3): Vec3 => {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
};

/** 飞行进度：临近纸面时放慢，留出换镜头的时间，最后一下恢复原速扎进去 */
function progress(u: number): number {
  const slow = (value: number) => {
    const w = Math.min(0.5, Math.max(0, value - 0.4));
    return 0.62 * (w / 2 - Math.sin(4 * Math.PI * w) / (8 * Math.PI));
  };
  return (u - slow(u)) / (1 - slow(1));
}

const ARC = 0.42;

/** 停下来时的机位：整张地图都在画面里，为结果卡片留出位置 */
export function restCamera([x, y]: Point, aspect: number): Camera {
  if (aspect < 1.1) {
    const distance = 2.95 / (LENS * aspect);
    const look: Vec3 = [x * 0.12, -distance * LENS * 0.44, 0];
    return { eye: [look[0], look[1] + 0.4, distance], look };
  }
  const distance = Math.max(8.5, 4.25 / (LENS * aspect) + 1.2);
  const look: Vec3 = [x * 0.1 - 1.25, y * 0.14, 0];
  return { eye: [look[0] - 1.1, look[1] + 0.35, distance], look };
}

export function shotAt(
  ms: number,
  target: Point,
  aspect: number,
  from: Camera | null = null,
): Shot {
  const { release, impact, settled } = TIMELINE;
  const end: Vec3 = [target[0], target[1], 0];
  const far = aspect < 1.1 ? 2.6 / (LENS * aspect) : 8.6;
  const aim: Camera = { eye: [0.1, 0.25, far], look: [0, 0, 0] };
  const hand: Vec3 = [aspect < 1.1 ? 0.3 : 0.62, -0.3, far - 2.5];

  const u = clamp((ms - release) / (impact - release));
  const p = progress(u);
  // 切线方向：出手时略微上扬，扎入时镖尖朝下、镖尾朝上
  const slope = ARC * Math.PI * Math.cos(Math.PI * p);
  const tail = normalize([hand[0] - end[0], hand[1] - end[1] - slope, hand[2] - end[2]]);
  const tip = mix3(hand, end, p);
  tip[1] += ARC * Math.sin(Math.PI * p);
  if (ms < release) {
    // 从画面下方举起，后拉蓄力，再加速送出
    const lift = 1 - smooth(ms / 700);
    const forward = clamp((ms - release + 260) / 260) ** 2;
    const pull = smooth((ms - 350) / 650) * 0.4 * (1 - forward);
    tip.forEach((_, i) => {
      tip[i] += tail[i] * pull;
    });
    tip[1] -= lift * 1.1;
  }

  // 镜头始终对着镖身，命中前逐渐转为对着落点，避免随命中骤停
  const settle = smooth((u - 0.7) / 0.3);
  const body = mix3(
    [tip[0] + tail[0] * 0.4, tip[1] + tail[1] * 0.4, tip[2] + tail[2] * 0.4],
    [end[0] + 0.1, end[1] + 0.08, 0.32],
    settle,
  );
  const chase: Camera = {
    eye: [body[0] + 0.5, body[1] + 0.5, body[2] + 2.1],
    look: mix3(body, end, 0.35),
  };
  // 从受光的左侧斜着看命中，背景里仍是大半张地图
  const side: Camera = {
    eye: [body[0] - 1.75, body[1] - 0.05, body[2] + 1.15],
    look: body,
  };
  let camera = from ? blend(from, aim, smooth(ms / 900)) : aim;
  camera = blend(camera, chase, smooth((ms - release + 100) / 800));
  camera = blend(camera, side, smooth((u - 0.2) / 0.62));
  camera = blend(
    camera,
    restCamera(target, aspect),
    smooth((ms - impact - 420) / (settled - impact - 420)),
  );

  const since = ms - impact;
  if (since > 0 && since < 800) {
    // 镖身余颤：在 0.8 秒内衰减到恰好为零
    const quiver = Math.sin(since / 11) * 0.13 * (1 - since / 800) ** 3;
    tail[1] += quiver;
    tail[0] += quiver * 0.35;
  }
  return {
    camera,
    dart: { tip, tail: normalize(tail), spin: 0.5 + p * 8 },
    ripple: since >= 0 ? (1 - clamp(since / 600)) ** 2 : 0,
    ring: smooth((since - 1100) / 900),
  };
}

/** 场景坐标投影到画面，返回 0—1 的位置 */
export function project(point: Vec3, { eye, look }: Camera, aspect: number): Point {
  const { right, up, back } = axes({ eye, look });
  const d: Vec3 = [point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]];
  const dot = (a: Vec3) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
  const depth = -dot(back) * LENS;
  return [0.5 + dot(right) / (depth * aspect * 2), 0.5 - dot(up) / (depth * 2)];
}

/** 镜头的右、上、后三个方向 */
export function axes({ eye, look }: Camera): { right: Vec3; up: Vec3; back: Vec3 } {
  const back = normalize([eye[0] - look[0], eye[1] - look[1], eye[2] - look[2]]);
  const right = normalize([back[2], 0, -back[0]]);
  const up: Vec3 = [
    back[1] * right[2] - back[2] * right[1],
    back[2] * right[0] - back[0] * right[2],
    back[0] * right[1] - back[1] * right[0],
  ];
  return { right, up, back };
}

/**
 * 投掷镜头的时间线：给定时刻，返回镜头与飞镖的状态（纯函数，便于测试）。
 * 场景坐标以纸面中心为原点：x 向右、y 向上、z 指向观众，纸面为 z = 0。
 */
import type { Point } from "@/lib/china-map";

export type Vec3 = [number, number, number];

/**
 * 各阶段的时刻（毫秒）：看清地图后甩头飞向飞镖（release），从此镜头一直跟着它；
 * slow 起是空中的慢动作特写，burst 恢复高速追击，impact 命中，settled 之后完全静止。
 */
export const TIMELINE = {
  release: 550,
  slow: 1150,
  burst: 2500,
  impact: 3180,
  settled: 4950,
};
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
  /** 视角：高速时更广 */
  lens: number;
  /** 速度感 0—1，控制背景拖影与速度线 */
  rush: number;
  /** 慢动作特写的程度 0—1，控制背景虚化与浮尘 */
  focus: number;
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

/** 单调三次插值：经过给定的 [时刻, 数值]，中途速度连续，不会回头 */
function curve(keys: [number, number][], at: number): number {
  const slopes = keys.slice(1).map(([t, v], i) => (v - keys[i][1]) / (t - keys[i][0]));
  const tangent = (i: number) =>
    i === 0
      ? slopes[0]
      : i === keys.length - 1
        ? slopes[i - 1] * 1.3
        : (2 * slopes[i - 1] * slopes[i]) / (slopes[i - 1] + slopes[i]);
  if (at <= keys[0][0]) {
    return keys[0][1];
  }
  const i = keys.findIndex(([t]) => at < t) - 1;
  if (i < 0) {
    return keys[keys.length - 1][1];
  }
  const span = keys[i + 1][0] - keys[i][0];
  const x = (at - keys[i][0]) / span;
  const y = 1 - x;
  return (
    keys[i][1] * y * y * (1 + 2 * x) +
    tangent(i) * span * x * y * y +
    keys[i + 1][1] * x * x * (3 - 2 * x) -
    tangent(i + 1) * span * x * x * y
  );
}

/** 飞镖出发处比观众位置再远这么多 */
const RUNWAY = 13;
const ARC = 1.1;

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

/** 观众站立的位置：正对木板，能看到整张地图 */
const viewerDistance = (aspect: number) => (aspect < 1.1 ? 2.9 / (LENS * aspect) : 8.8);

/** 飞镖离纸面的距离：高速出手，空中骤然放慢，再猛地冲向地图 */
function flightAt(ms: number, start: number): number {
  const { release, slow, burst, impact } = TIMELINE;
  return curve(
    [
      [release, start],
      [slow - 60, start - 7.6],
      [slow + 120, start - 8.3],
      [burst, start - 9.5],
      [impact, 0],
    ],
    ms,
  );
}

function dartAt(ms: number, [x, y]: Point, viewer: number): DartPose {
  const { impact } = TIMELINE;
  const start = viewer + RUNWAY;
  const z = flightAt(ms, start);
  const p = 1 - z / start;
  const rise = ARC * Math.sin(Math.PI * p);
  const slope = (ARC * Math.PI * Math.cos(Math.PI * p)) / start;
  // 扎入前镖尾略微抬起并偏向一侧，停下后能看清整支镖
  const tilt = smooth((p - 0.72) / 0.28);
  const tail = normalize([
    (0.3 - x) / start + 0.26 * tilt,
    (-0.3 - y) / start - slope + 0.12 * tilt,
    1,
  ]);
  const tip: Vec3 = [mix(0.3, x, p), mix(-0.3, y, p) + rise, z];
  const since = ms - impact;
  if (since > 0 && since < 700) {
    // 镖身余颤：在 0.7 秒内衰减到恰好为零
    const quiver = Math.sin(since / 10) * 0.16 * (1 - since / 700) ** 3;
    tail[1] += quiver;
    tail[0] += quiver * 0.3;
  }
  return { tip, tail: normalize(tail), spin: 0.5 + p * 26 };
}

export function shotAt(
  ms: number,
  target: Point,
  aspect: number,
  from: Camera | null = null,
): Shot {
  const { release, slow, burst, impact, settled } = TIMELINE;
  const viewer = viewerDistance(aspect);
  const dart = dartAt(ms, target, viewer);
  const { tip, tail } = dart;
  const since = ms - impact;
  const focus = smooth((ms - slow + 200) / 380) * (1 - smooth((ms - burst + 40) / 240));

  // 视线沿镖身从镖尖滑向镖尾
  const along = mix(0.24, 0.46, smooth((ms - slow) / (burst - slow)));
  const body: Vec3 = [
    tip[0] + tail[0] * along,
    tip[1] + tail[1] * along,
    tip[2] + tail[2] * along,
  ];
  // 环绕角：0 在镖前倒退，π 在镖后追随；大半圈都在慢动作里转过
  const orbit =
    0.5 * smooth((ms - slow + 250) / 400) +
    1.75 * smooth((ms - slow + 80) / (burst - slow + 160)) +
    (Math.PI - 2.25) * smooth((ms - burst + 60) / 480);
  const behind = (1 - Math.cos(orbit)) / 2;
  const side = Math.sin(orbit);
  // 特写时贴近镖身，追击时逐渐被甩开，让整片地图迎面扑来
  const portrait = Math.max(1, 1.05 / aspect);
  const close = mix(1.5, 0.98, smooth((ms - slow + 200) / 400)) * portrait;
  const reach = mix(close, 3.2, smooth((ms - burst) / (impact - burst)));
  const beside: Vec3 = [
    body[0] - side * reach * 1.02 - behind * reach * 0.2 - (1 - behind) * 0.16,
    body[1] + mix(0.1, 0.23, behind) * reach - side * reach * 0.12,
    body[2] - Math.cos(orbit) * reach,
  ];
  const eye = mix3([0, 0, viewer], beside, smooth((ms - release + 200) / 560));

  // 甩头：视线从地图转过半圈，迎向飞镖
  const turn = Math.PI * smooth((ms - release + 260) / 420);
  const swing: Vec3 = [-Math.sin(turn), 0, -Math.cos(turn)];
  const toDart = normalize([body[0] - eye[0], body[1] - eye[1], body[2] - eye[2]]);
  let gaze = normalize(mix3(swing, toDart, smooth((ms - release - 60) / 260)));
  if (since > 0 && since < 360) {
    // 命中的一下顿挫：镜头随惯性前冲再收回，只此一次
    const push = Math.sin((since / 360) * Math.PI) * (1 - since / 360) * 0.75;
    eye[2] -= push;
    gaze = normalize([gaze[0], gaze[1] - push * 0.05, gaze[2]]);
  }
  let camera: Camera = {
    eye,
    look: [
      eye[0] + gaze[0] * viewer,
      eye[1] + gaze[1] * viewer,
      eye[2] + gaze[2] * viewer,
    ],
  };
  if (from) {
    camera = blend(from, camera, smooth(ms / (release - 260)));
  }
  camera = blend(
    camera,
    restCamera(target, aspect),
    smooth((since - 380) / (settled - impact - 380)),
  );

  const start = viewer + RUNWAY;
  const at = Math.min(ms, impact - 8);
  const speed = (flightAt(at - 8, start) - flightAt(at + 8, start)) / 16;
  const rush =
    clamp(speed / 0.017) * smooth((ms - release + 60) / 260) * (1 - smooth(since / 260));
  return {
    camera,
    dart,
    ripple: since >= 0 ? (1 - clamp(since / 700)) ** 2 : 0,
    ring: smooth((since - 950) / 750),
    lens: LENS * (1 + 0.6 * rush - 0.18 * focus),
    rush,
    focus,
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

/** 飞镖与图钉的程序化模型。顶点为 位置 3 + 法线 3 + 颜色 3 + 金属度 1 */
import type { Vec3 } from "./flight";

export const STRIDE = 10;
type Ring = [z: number, radius: number, color: Vec3, metal: number];

const STEEL: Vec3 = [0.74, 0.76, 0.77];
const BRASS: Vec3 = [0.83, 0.62, 0.28];
const BLACK: Vec3 = [0.1, 0.1, 0.11];
const GREEN: Vec3 = [0.09, 0.4, 0.3];
const RED: Vec3 = [0.78, 0.2, 0.1];
const CREAM: Vec3 = [0.97, 0.93, 0.85];

/** 沿轴线旋转成形 */
function lathe(profile: Ring[], sides: number, scale: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < profile.length - 1; i += 1) {
    const [z0, r0, color, metal] = profile[i];
    const [z1, r1] = profile[i + 1];
    const slope = (r0 - r1) / Math.max(1e-4, z1 - z0);
    const length = Math.hypot(1, slope);
    for (let side = 0; side < sides; side += 1) {
      const corner = (index: number, z: number, r: number) => {
        const angle = (index / sides) * Math.PI * 2;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        return [
          ...[c * r * scale, s * r * scale, z * scale],
          ...[c / length, s / length, slope / length],
          ...color,
          metal,
        ];
      };
      const quad = [
        corner(side, z0, r0),
        corner(side + 1, z0, r0),
        corner(side + 1, z1, r1),
        corner(side, z1, r1),
      ];
      [0, 1, 2, 0, 2, 3].forEach((index) => out.push(...quad[index]));
    }
  }
  return out;
}

const DART_SCALE = 0.36;
const DART_PROFILE: Ring[] = [
  [-0.12, 0.004, STEEL, 1],
  [0.4, 0.02, STEEL, 1],
  [0.5, 0.024, STEEL, 1],
  [0.52, 0.055, BRASS, 1],
  [0.6, 0.08, BRASS, 1],
  ...Array.from({ length: 7 }, (_, i): Ring[] => [
    [0.66 + i * 0.09, 0.092, BRASS, 1],
    [0.69 + i * 0.09, 0.092, BLACK, 0.3],
    [0.7 + i * 0.09, 0.077, BLACK, 0.3],
    [0.73 + i * 0.09, 0.077, BRASS, 1],
  ]).flat(),
  [1.32, 0.086, BRASS, 1],
  [1.42, 0.048, GREEN, 0.2],
  [1.46, 0.036, GREEN, 0.2],
  [2.32, 0.03, GREEN, 0.2],
  [2.36, 0.001, GREEN, 0.2],
];

export function dartMesh(): Float32Array {
  const out = lathe(DART_PROFILE, 32, DART_SCALE);
  // 四片尾翼：红底，外缘一道米白；轮廓取圆滑的水滴形
  const outline = Array.from({ length: 15 }, (_, i): [number, number] => {
    const t = i / 14;
    return [1.62 + t * 0.86, 0.03 + 0.4 * Math.sin(Math.PI * t ** 1.5) ** 0.75];
  });
  const inner = outline.map(([z, r]): [number, number] => [
    2.08 + (z - 2.08) * 0.84,
    0.03 + (r - 0.03) * 0.84,
  ]);
  for (let fin = 0; fin < 4; fin += 1) {
    const angle = (fin / 4) * Math.PI * 2;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    for (const [shape, color, lift] of [
      [outline, CREAM, 0],
      [inner, RED, 0.006],
      [inner, RED, -0.006],
    ] as const) {
      for (let i = 1; i < shape.length - 1; i += 1) {
        for (const [z, r] of [shape[0], shape[i], shape[i + 1]]) {
          out.push(
            ...[c * r - s * lift, s * r + c * lift, z].map((v) => v * DART_SCALE),
            ...[-s, c, 0],
            ...color,
            0,
          );
        }
      }
    }
  }
  return new Float32Array(out);
}

/** 黄铜图钉：圆顶钉帽 */
export function pinMesh(): Float32Array {
  const dome = Array.from({ length: 9 }, (_, i): Ring => {
    const angle = (i / 8) * (Math.PI / 2);
    return [0.012 + Math.sin(angle) * 0.03, Math.cos(angle) * 0.062, BRASS, 1];
  });
  return new Float32Array(lathe([[0, 0.058, BRASS, 1], ...dome], 28, 1));
}

/** 长方体木板，仅需位置与法线，其余由着色器生成 */
export function boxMesh([w, h, d]: Vec3, front: number): Float32Array {
  const out: number[] = [];
  const face = (normal: Vec3, corners: Vec3[]) =>
    [0, 1, 2, 0, 2, 3].forEach((i) =>
      out.push(...corners[i], ...normal, ...[0, 0, 0, 0]),
    );
  const [x, y, z0, z1] = [w / 2, h / 2, front - d, front];
  face(
    [0, 0, 1],
    [
      [-x, -y, z1],
      [x, -y, z1],
      [x, y, z1],
      [-x, y, z1],
    ],
  );
  for (const s of [-1, 1]) {
    face(
      [s, 0, 0],
      [
        [s * x, -y, z0],
        [s * x, y, z0],
        [s * x, y, z1],
        [s * x, -y, z1],
      ],
    );
    face(
      [0, s, 0],
      [
        [-x, s * y, z0],
        [x, s * y, z0],
        [x, s * y, z1],
        [-x, s * y, z1],
      ],
    );
  }
  return new Float32Array(out);
}

export function planeMesh(width: number, height: number, z: number): Float32Array {
  const [x, y] = [width / 2, height / 2];
  return new Float32Array(
    [
      [-x, -y],
      [x, -y],
      [x, y],
      [-x, -y],
      [x, y],
      [-x, y],
    ].flatMap(([a, b]) => [a, b, z, 0, 0, 1, 0, 0, 0, 0]),
  );
}

/**
 * 飞镖的实时 3D 渲染：程序化生成模型，用原生 WebGL 绘制，不依赖三维库。
 * 坐标系与地图一致：x 向东、y 向北、z 向上，镜头正对原点，原点即落点。
 */

export type Vec3 = [number, number, number];
type Mat3 = [Vec3, Vec3, Vec3];

/** 镜头到落点的距离与视角，决定飞镖在画面中的大小 */
export const CAMERA_DISTANCE = 10;
const FOV = (38 * Math.PI) / 180;

const STEEL: Vec3 = [0.78, 0.81, 0.82];
const BLACK: Vec3 = [0.09, 0.11, 0.1];
const GREEN: Vec3 = [0.11, 0.46, 0.34];
const RED: Vec3 = [0.84, 0.25, 0.1];
const CREAM: Vec3 = [0.98, 0.95, 0.88];

/** 沿轴线的截面：[距镖尖的距离, 半径, 颜色] */
const PROFILE: [number, number, Vec3][] = [
  [0, 0.002, STEEL],
  [0.5, 0.022, STEEL],
  [0.52, 0.05, STEEL],
  [0.6, 0.075, BLACK],
  ...Array.from({ length: 7 }, (_, i): [number, number, Vec3][] => [
    [0.66 + i * 0.09, 0.088, BLACK],
    [0.69 + i * 0.09, 0.088, BLACK],
    [0.7 + i * 0.09, 0.072, STEEL],
    [0.73 + i * 0.09, 0.072, STEEL],
  ]).flat(),
  [1.32, 0.08, BLACK],
  [1.42, 0.045, GREEN],
  [1.46, 0.034, GREEN],
  [2.32, 0.028, GREEN],
  [2.36, 0.001, GREEN],
];

function buildMesh(): Float32Array {
  const out: number[] = [];
  const push = (position: Vec3, normal: Vec3, color: Vec3) =>
    out.push(...position, ...normal, ...color);
  const sides = 28;
  for (let i = 0; i < PROFILE.length - 1; i += 1) {
    const [z0, r0, color] = PROFILE[i];
    const [z1, r1] = PROFILE[i + 1];
    const slope = (r0 - r1) / Math.max(1e-4, z1 - z0);
    const length = Math.hypot(1, slope);
    for (let side = 0; side < sides; side += 1) {
      const corner = (index: number, z: number, r: number): [Vec3, Vec3] => {
        const angle = (index / sides) * Math.PI * 2;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        return [
          [c * r, s * r, z],
          [c / length, s / length, slope / length],
        ];
      };
      const quad = [
        corner(side, z0, r0),
        corner(side + 1, z0, r0),
        corner(side + 1, z1, r1),
        corner(side, z1, r1),
      ];
      for (const index of [0, 1, 2, 0, 2, 3]) {
        push(quad[index][0], quad[index][1], color);
      }
    }
  }
  // 四片尾翼：红底，外缘一道米白
  const outline: [number, number][] = [
    [1.66, 0.03],
    [1.86, 0.34],
    [2.3, 0.4],
    [2.42, 0.32],
    [2.34, 0.03],
  ];
  const inner = outline.map(([z, r]): [number, number] => [
    2.06 + (z - 2.06) * 0.78,
    0.03 + (r - 0.03) * 0.8,
  ]);
  for (let fin = 0; fin < 4; fin += 1) {
    const angle = (fin / 4) * Math.PI * 2;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    for (const [shape, color, lift] of [
      [outline, CREAM, 0],
      [inner, RED, 0.004],
      [inner, RED, -0.004],
    ] as const) {
      for (let i = 1; i < shape.length - 1; i += 1) {
        for (const [z, r] of [shape[0], shape[i], shape[i + 1]]) {
          push([c * r - s * lift, s * r + c * lift, z], [-s, c, 0], color);
        }
      }
    }
  }
  return new Float32Array(out);
}

const VERTEX = `
attribute vec3 position; attribute vec3 normal; attribute vec3 color;
uniform mat3 turn; uniform vec3 offset; uniform vec2 lens;
varying vec3 n; varying vec3 v; varying vec3 c;
void main() {
  v = turn * position + offset; n = turn * normal; c = color;
  gl_Position = vec4(v.x * lens.x, v.y * lens.y, -v.z * 1.002 - 0.02, -v.z);
}`;
const FRAGMENT = `
precision mediump float;
varying vec3 n; varying vec3 v; varying vec3 c;
void main() {
  vec3 eye = normalize(-v);
  vec3 face = normalize(n); if (dot(face, eye) < 0.0) face = -face;
  vec3 sun = normalize(vec3(-0.45, 0.8, 0.55));
  float light = 0.35 + 0.65 * max(dot(face, sun), 0.0);
  float shine = pow(max(dot(face, normalize(sun + eye)), 0.0), 48.0);
  float rim = pow(1.0 - max(dot(face, eye), 0.0), 3.0);
  gl_FragColor = vec4(c * (0.38 + 0.8 * light) + shine * 0.75 + rim * vec3(0.22, 0.28, 0.32), 1.0);
}`;

export const normalize = ([x, y, z]: Vec3): Vec3 => {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
};
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** 地面坐标转到镜头坐标：先随地图旋转，再按俯仰角倾斜（角度制，与高德一致） */
export function toView([x, y, z]: Vec3, pitch: number, rotation: number): Vec3 {
  const r = (rotation * Math.PI) / 180;
  const p = (pitch * Math.PI) / 180;
  const east = x * Math.cos(r) - y * Math.sin(r);
  const north = x * Math.sin(r) + y * Math.cos(r);
  return [
    east,
    north * Math.cos(p) + z * Math.sin(p),
    z * Math.cos(p) - north * Math.sin(p),
  ];
}

/** 镜头坐标投影到画面，返回像素 */
export function project(point: Vec3, width: number, height: number): [number, number] {
  const scale =
    ((fitOf(width, height) / Math.tan(FOV / 2)) * height) /
    2 /
    (CAMERA_DISTANCE - point[2]);
  return [width / 2 + point[0] * scale, height / 2 - point[1] * scale];
}

/** 竖屏按宽度取景，避免飞镖占满画面 */
const fitOf = (width: number, height: number) => Math.min(1, width / height / 0.8);

export interface DartPose {
  /** 镖尖位置，镜头坐标系，原点为画面中心的落点 */
  tip: Vec3;
  /** 从镖尖指向镖尾的方向 */
  tail: Vec3;
  /** 绕自身轴线的转角（弧度） */
  spin: number;
}

/** 返回绘制函数；浏览器不支持 WebGL 时返回 null */
export function createDartRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true });
  if (!gl) {
    return null;
  }
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    return null;
  }
  gl.useProgram(program);
  const mesh = buildMesh();
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
  ["position", "normal", "color"].forEach((name, index) => {
    const location = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 36, index * 12);
  });
  gl.enable(gl.DEPTH_TEST);
  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const [turn, offset, lens] = [uniform("turn"), uniform("offset"), uniform("lens")];

  return {
    draw(pose: DartPose | null) {
      const ratio = Math.min(2, devicePixelRatio || 1);
      const width = Math.round(canvas.clientWidth * ratio);
      const height = Math.round(canvas.clientHeight * ratio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!pose) {
        return;
      }
      const axis = normalize(pose.tail);
      const side = normalize(
        cross(Math.abs(axis[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], axis),
      );
      const up = cross(axis, side);
      const [c, s] = [Math.cos(pose.spin), Math.sin(pose.spin)];
      const basis: Mat3 = [
        [side[0] * c + up[0] * s, side[1] * c + up[1] * s, side[2] * c + up[2] * s],
        [up[0] * c - side[0] * s, up[1] * c - side[1] * s, up[2] * c - side[2] * s],
        axis,
      ];
      const focal = 1 / Math.tan(FOV / 2);
      const fit = fitOf(width, height);
      gl.uniformMatrix3fv(turn, false, basis.flat());
      gl.uniform3f(offset, pose.tip[0], pose.tip[1], pose.tip[2] - CAMERA_DISTANCE);
      gl.uniform2f(lens, (focal * fit * height) / width, focal * fit);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.length / 9);
    },
    dispose() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

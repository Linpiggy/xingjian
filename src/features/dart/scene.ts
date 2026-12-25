/**
 * 飞镖场景的渲染：墙面、木板、钉在上面的纸质地图、图钉与飞镖，全部用原生 WebGL2 绘制。
 * 材质由着色器生成，地图贴图来自 paper-map.ts，影子是真实投影并带有由近及远的虚化。
 */
import { PAPER } from "@/lib/china-map";
import { axes, LENS, normalize, type DartPose, type Shot, type Vec3 } from "./flight";
import { boxMesh, dartMesh, pinMesh, planeMesh, STRIDE } from "./models";

const BOARD: Vec3 = [6.7, 5.3, 0.24];
const WALL_Z = -0.27;
/** 指向光源的方向：左上方的窗户 */
const LIGHT = normalize([-0.5, 0.72, 0.95]);
const PINS: Vec3[] = [-1, 1].flatMap((x) =>
  [-1, 1].map((y): Vec3 => [
    x * (PAPER.width / 2 - 0.13),
    y * (PAPER.height / 2 - 0.13),
    0,
  ]),
);

const VERTEX = `#version 300 es
layout(location=0) in vec3 position; layout(location=1) in vec3 normal;
layout(location=2) in vec3 color; layout(location=3) in float metal;
uniform mat4 view; uniform mat3 turn; uniform vec3 offset; uniform vec3 ray;
out vec3 P; out vec3 N; out vec3 C; out float M;
void main() {
  P = turn * position + offset; N = turn * normal; C = color; M = metal;
  // 影子：沿光线方向压到纸面上；ray.z 为 0 时不投影
  if (ray.z > 0.0) { P = vec3(P.xy - ray.xy / ray.z * max(P.z, 0.0), 0.004); }
  gl_Position = view * vec4(P, 1.0);
}`;

const COMMON = `#version 300 es
precision highp float;
in vec3 P; in vec3 N; in vec3 C; in float M; out vec4 color;
uniform vec3 eye; uniform vec3 light;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.0) * 0.28 + noise(p * 4.3 + 3.0) * 0.17; }
float box(vec2 p, vec2 size, float blur) {
  vec2 e = smoothstep(vec2(-blur), vec2(blur), size - abs(p)); return e.x * e.y;
}
// 窗光：两扇窗格斜落在墙上
float sun(vec3 p) {
  vec2 q = p.xy - light.xy / light.z * p.z;
  q = vec2(q.x + q.y * 0.42 + 0.9, q.y * 0.9 - 0.2);
  float panes = box(q - vec2(-1.75, 0.0), vec2(1.55, 3.2), 0.28) + box(q - vec2(1.75, 0.0), vec2(1.55, 3.2), 0.28);
  float bar = 1.0 - 0.55 * box(q - vec2(0.0, 0.4), vec2(9.0, 0.06), 0.16);
  return 0.83 + 0.2 * panes * bar;
}`;

const WALL = `${COMMON}
void main() {
  float shade = box(P.xy - vec2(0.24, -0.34), vec2(${(BOARD[0] / 2).toFixed(2)}, ${(BOARD[1] / 2).toFixed(2)}), 0.42);
  float grain = fbm(P.xy * 26.0) - 0.5;
  vec3 base = vec3(0.925, 0.905, 0.868) * (1.0 + grain * 0.035);
  float far = 1.0 - 0.16 * smoothstep(3.0, 11.0, length(P.xy - vec2(-2.0, 1.5)));
  color = vec4(base * sun(P) * far * (1.0 - 0.5 * shade), 1.0);
}`;

const BOARD_FRAGMENT = `${COMMON}
void main() {
  float across = N.y != 0.0 ? P.y + P.z : P.y;
  float along = P.x + (N.x != 0.0 ? P.z : 0.0);
  float plank = across / 0.883 + 3.0; float id = floor(plank); float t = fract(plank);
  float seed = hash(vec2(id, 4.7));
  vec2 q = vec2(along * 0.55 + seed * 40.0, across * 5.2 + seed * 9.0);
  float warp = fbm(q * vec2(0.9, 0.55)) * 3.4;
  float rings = 0.5 + 0.5 * sin((q.y + warp) * 7.0);
  float fiber = noise(vec2(along * 5.0 + seed * 30.0, across * 130.0));
  float pore = smoothstep(0.72, 0.95, noise(vec2(along * 9.0, across * 210.0 + seed * 50.0)));
  vec3 wood = mix(vec3(0.60, 0.395, 0.225), vec3(0.79, 0.58, 0.37), 0.25 + 0.55 * rings * rings + 0.25 * fiber);
  wood *= 0.86 + 0.26 * seed; wood *= 1.0 - 0.09 * pore;
  float gap = smoothstep(0.0, 0.016, t) * smoothstep(0.0, 0.016, 1.0 - t);
  float bevel = smoothstep(0.0, 0.05, t) * 0.5 + 0.5;
  wood *= mix(0.28, 1.0, gap) * mix(0.93, 1.0, bevel);
  // 纸张压在木板上的影子，右下角翘起处更明显
  float lift = 0.05 + 0.05 * smoothstep(-1.0, 1.0, (P.x - P.y) / 5.0);
  float paper = box(P.xy - vec2(lift, -lift * 1.3), vec2(${(PAPER.width / 2).toFixed(2)}, ${(PAPER.height / 2).toFixed(2)}), lift);
  float face = max(dot(normalize(N), light), 0.0);
  vec3 h = normalize(light + normalize(eye - P));
  float gloss = pow(max(dot(normalize(N + vec3(0.0, (fiber - 0.5) * 0.12, 0.0)), h), 0.0), 26.0) * 0.12;
  color = vec4((wood * (0.42 + 0.78 * face) + gloss) * sun(P) * (N.z > 0.5 ? 1.0 - 0.52 * paper : 0.8), 1.0);
}`;

const PAPER_FRAGMENT = `${COMMON}
uniform sampler2D map; uniform vec2 target; uniform float ripple; uniform float ring;
float crease(float v) { return clamp(v / 0.05, -1.0, 1.0) * exp(-abs(v) * 9.0); }
void main() {
  vec2 size = vec2(${PAPER.width.toFixed(2)}, ${PAPER.height.toFixed(2)});
  vec2 uv = P.xy / size + 0.5;
  vec3 ink = texture(map, vec2(uv.x, 1.0 - uv.y)).rgb;
  // 折痕、纸面起伏与命中时的一圈震纹
  vec3 n = vec3(0.0, 0.0, 1.0);
  n.x += crease(P.x - size.x / 6.0) * 0.16 - crease(P.x + size.x / 6.0) * 0.16;
  n.y += crease(P.y) * 0.14;
  n.xy += (vec2(fbm(P.xy * 1.3), fbm(P.xy * 1.3 + 20.0)) - 0.5) * 0.22;
  n.xy += (vec2(noise(P.xy * 150.0), noise(P.xy * 150.0 + 9.0)) - 0.5) * 0.09;
  vec2 d = P.xy - target; float r = length(d);
  float front = (1.0 - sqrt(ripple)) * 1.6;
  n.xy += d / max(r, 0.01) * sin((r - front) * 16.0) * exp(-abs(r - front) * 5.0) * ripple * 0.7;
  float face = dot(normalize(n), light) / light.z;
  float edge = box(P.xy, size / 2.0, 0.12);
  vec3 c = ink * (0.3 + 0.7 * face) * sun(P) * mix(0.93, 1.0, edge) * 0.94;
  // 落点：针孔的暗边，以及随后画上的一圈红笔
  c *= 1.0 - 0.5 * smoothstep(0.03, 0.0, r) * step(0.001, ring + ripple);
  float turn = fract(atan(d.x, d.y) / 6.28318 + 1.0);
  float wobble = 0.2 + 0.008 * sin(turn * 19.0) + 0.012 * turn;
  float stroke = smoothstep(0.013, 0.007, abs(r - wobble)) * step(turn, ring) * step(0.001, ring);
  c = mix(c, vec3(0.74, 0.17, 0.08), stroke * (0.78 + 0.2 * noise(P.xy * 90.0)));
  color = vec4(c, 1.0);
}`;

const OBJECT = `${COMMON}
void main() {
  vec3 v = normalize(eye - P); vec3 n = normalize(N); if (dot(n, v) < 0.0) n = -n;
  float face = max(dot(n, light), 0.0);
  vec3 r = reflect(-v, n);
  // 简化的室内环境反射：亮窗、浅墙、深色地面
  vec3 room = mix(vec3(0.2, 0.17, 0.14), vec3(0.86, 0.85, 0.82), smoothstep(-0.45, 0.5, r.y));
  room += vec3(1.5, 1.42, 1.25) * pow(max(dot(r, light), 0.0), 24.0);
  vec3 matte = C * (0.62 + 0.55 * face) + pow(max(dot(r, light), 0.0), 40.0) * 0.35;
  vec3 shiny = C * room * 1.25 + C * face * 0.3;
  color = vec4(mix(matte, shiny, M), 1.0);
}`;

const SHADOW = `${COMMON}
uniform float alpha;
void main() { color = vec4(0.16, 0.1, 0.05, alpha); }`;

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const SHADOW_STEPS = 12;

type Program = { use: () => void; at: (name: string) => WebGLUniformLocation | null };

/** 返回绘制函数；浏览器不支持 WebGL2 时返回 null */
export function createScene(canvas: HTMLCanvasElement, map: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { antialias: true, stencil: true });
  if (!gl) {
    return null;
  }
  const compile = (fragment: string): Program | null => {
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, fragment],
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
    return {
      use: () => gl.useProgram(program),
      at: (name) => gl.getUniformLocation(program, name),
    };
  };
  const programs = [WALL, BOARD_FRAGMENT, PAPER_FRAGMENT, OBJECT, SHADOW].map(compile);
  if (programs.some((program) => !program)) {
    return null;
  }
  const [wall, board, paper, object, shadow] = programs as Program[];

  const upload = (data: Float32Array) => {
    const vertices = gl.createVertexArray();
    gl.bindVertexArray(vertices);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    [3, 3, 3, 1].forEach((size, index) => {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, size, gl.FLOAT, false, STRIDE * 4, index * 12);
    });
    return () => {
      gl.bindVertexArray(vertices);
      gl.drawArrays(gl.TRIANGLES, 0, data.length / STRIDE);
    };
  };
  const meshes = {
    wall: upload(planeMesh(60, 40, WALL_Z)),
    board: upload(boxMesh(BOARD, -0.02)),
    paper: upload(planeMesh(PAPER.width, PAPER.height, 0)),
    dart: upload(dartMesh()),
    pin: upload(pinMesh()),
  };

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, map);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
  if (sharp) {
    gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  }
  gl.enable(gl.DEPTH_TEST);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  return (shot: Shot, target: [number, number], darts: DartPose[]) => {
    const ratio = Math.min(1.75, devicePixelRatio || 1);
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    const view = viewMatrix(shot, width / height);

    const begin = (program: Program) => {
      program.use();
      gl.uniformMatrix4fv(program.at("view"), false, view);
      gl.uniformMatrix3fv(program.at("turn"), false, IDENTITY);
      gl.uniform3f(program.at("offset"), 0, 0, 0);
      gl.uniform3f(program.at("ray"), 0, 0, 0);
      gl.uniform3fv(program.at("eye"), shot.camera.eye);
      gl.uniform3fv(program.at("light"), LIGHT);
    };
    begin(wall);
    meshes.wall();
    begin(board);
    meshes.board();
    begin(paper);
    gl.uniform2fv(paper.at("target"), target);
    gl.uniform1f(paper.at("ripple"), shot.ripple);
    gl.uniform1f(paper.at("ring"), shot.ring);
    meshes.paper();

    const objects = (program: Program) => {
      PINS.forEach((pin) => {
        gl.uniformMatrix3fv(program.at("turn"), false, IDENTITY);
        gl.uniform3fv(program.at("offset"), pin);
        meshes.pin();
      });
      darts.forEach((dart) => {
        gl.uniformMatrix3fv(program.at("turn"), false, dartTurn(dart));
        gl.uniform3fv(program.at("offset"), dart.tip);
        meshes.dart();
      });
    };

    // 面光源的软影：把光线方向在一个小圆盘内取样，离纸面越远越虚
    begin(shadow);
    gl.enable(gl.BLEND);
    gl.enable(gl.STENCIL_TEST);
    gl.depthMask(false);
    gl.uniform1f(shadow.at("alpha"), 0.062);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    for (let i = 0; i < SHADOW_STEPS; i += 1) {
      const radius = 0.12 * Math.sqrt((i + 0.5) / SHADOW_STEPS);
      const angle = i * 2.39996;
      gl.stencilFunc(gl.NOTEQUAL, i + 1, 0xff);
      gl.uniform3f(
        shadow.at("ray"),
        LIGHT[0] + Math.cos(angle) * radius,
        LIGHT[1] + Math.sin(angle) * radius,
        LIGHT[2],
      );
      objects(shadow);
    }
    gl.depthMask(true);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.BLEND);

    begin(object);
    objects(object);
  };
}

function viewMatrix({ camera }: Shot, aspect: number): Float32Array {
  const { right, up, back } = axes(camera);
  const { eye } = camera;
  const dot = (a: Vec3) => a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2];
  const [near, far] = [0.15, 60];
  const [sx, sy] = [1 / (LENS * aspect), 1 / LENS];
  const [a, b] = [(far + near) / (near - far), (2 * far * near) / (near - far)];
  const [x, y, z] = [-dot(right), -dot(up), -dot(back)];
  return new Float32Array([
    ...[right[0] * sx, up[0] * sy, back[0] * a, -back[0]],
    ...[right[1] * sx, up[1] * sy, back[1] * a, -back[1]],
    ...[right[2] * sx, up[2] * sy, back[2] * a, -back[2]],
    ...[x * sx, y * sy, z * a + b, -z],
  ]);
}

/** 让模型的 z 轴对准镖尾方向，并绕轴自转 */
function dartTurn({ tail, spin }: DartPose): number[] {
  const side = normalize([tail[2], 0, -tail[0]]);
  const up: Vec3 = [
    tail[1] * side[2] - tail[2] * side[1],
    tail[2] * side[0] - tail[0] * side[2],
    tail[0] * side[1] - tail[1] * side[0],
  ];
  const [c, s] = [Math.cos(spin), Math.sin(spin)];
  return [
    ...side.map((value, i) => value * c + up[i] * s),
    ...up.map((value, i) => value * c - side[i] * s),
    ...tail,
  ];
}

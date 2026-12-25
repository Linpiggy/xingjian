/**
 * 在地图上方的画布上画出 1000 次预演：每个点是一次，沿真实路线移动，到站时散成一圈。
 * 走不通的点变成陶土色；检票停止后，赶上车的点驶离，误车的留在原地。
 * 位置每帧由时刻直接算出，不保留上一帧状态，因此可以暂停、拖动和倒放。
 */
import type { Coordinate } from "@/lib/schema";
import { locate, type CrowdTrack } from "@/lib/crowd";

type Point = [x: number, y: number];
type Project = (location: Coordinate) => Point;

interface Lane {
  points: Point[];
  /** 起点到每个顶点的累计像素长度 */
  length: number[];
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** 尾迹对应的行程分钟数 */
const TRAIL = 3.5;
const RING = { inner: 29, width: 36 };
const TAU = Math.PI * 2;

const smooth = (value: number) => {
  const x = Math.min(1, Math.max(0, value));
  return x * x * (3 - 2 * x);
};

function toLane(path: Coordinate[], project: Project): Lane {
  const points = path.map(project);
  const length = [0];
  for (let i = 1; i < points.length; i += 1) {
    length.push(
      length[i - 1] +
        Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]),
    );
  }
  return { points, length };
}

function along({ points, length }: Lane, progress: number): Point {
  const target = length[length.length - 1] * progress;
  let low = 0;
  let high = length.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (length[middle] <= target) {
      low = middle;
    } else {
      high = middle;
    }
  }
  const span = length[high] - length[low];
  const t = span > 0 ? (target - length[low]) / span : 0;
  return [
    points[low][0] + (points[high][0] - points[low][0]) * t,
    points[low][1] + (points[high][1] - points[low][1]) * t,
  ];
}

export function drawCrowd(
  canvas: HTMLCanvasElement,
  tracks: CrowdTrack[],
  minute: number,
  project: Project,
): void {
  const context = canvas.getContext("2d");
  if (!context) {
    return;
  }
  const ratio = Math.min(2, devicePixelRatio || 1);
  const { clientWidth: width, clientHeight: height } = canvas;
  if (canvas.width !== width * ratio || canvas.height !== height * ratio) {
    canvas.width = width * ratio;
    canvas.height = height * ratio;
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  if (!tracks.length) {
    return;
  }
  const styles = getComputedStyle(canvas);
  const colors = [
    styles.getPropertyValue("--color-pine"),
    styles.getPropertyValue("--color-clay"),
  ];

  for (const track of tracks) {
    const lanes = track.edges.map((edge) => toLane(edge, project));
    const nodes = track.nodes.map(project);
    const runs = track.failAt.length;
    const center = nodes.reduce<Point>(
      (sum, node) => [sum[0] + node[0] / nodes.length, sum[1] + node[1] / nodes.length],
      [0, 0],
    );
    const gate = nodes[nodes.length - 1];
    const away = Math.atan2(gate[1] - center[1], gate[0] - center[0]);

    const place = (run: number, at: number): Point => {
      const where = locate(track, run, at);
      // 每个点有固定的横向偏移，路上成一条带，而不是一条线
      const angle = run * GOLDEN;
      if (where.kind === "edge") {
        const [x, y] = along(lanes[where.index], where.progress);
        const drift = ((run % 11) - 5) * 0.75;
        return [x + Math.cos(angle) * drift, y + Math.sin(angle) * drift];
      }
      const [x, y] = nodes[where.index];
      const open = smooth((at - where.since) / 9) * smooth((where.until - at) / 6);
      const radius = (RING.inner + RING.width * ((run + 0.5) / runs) ** 0.8) * open;
      const turn = angle + at * 0.006;
      return [x + Math.cos(turn) * radius, y + Math.sin(turn) * radius];
    };

    for (const failed of [0, 1]) {
      const dots: Point[] = [];
      const trails: [Point, Point][] = [];
      const leaving: Point[] = [];
      for (let run = 0; run < runs; run += 1) {
        if (Number(track.failAt[run] <= minute) !== failed) {
          continue;
        }
        const now = place(run, minute);
        const gone = !failed && track.depart !== null ? (minute - track.depart) / 40 : 0;
        if (gone > 0) {
          const push = gone * gone * (320 + (run % 7) * 60);
          leaving.push([now[0] + Math.cos(away) * push, now[1] + Math.sin(away) * push]);
          continue;
        }
        dots.push(now);
        const before = place(run, minute - TRAIL);
        if (Math.hypot(now[0] - before[0], now[1] - before[1]) > 2) {
          trails.push([before, now]);
        }
      }
      context.strokeStyle = colors[failed];
      context.fillStyle = colors[failed];
      context.lineWidth = 1.6;
      context.globalAlpha = 0.16;
      context.beginPath();
      for (const [from, to] of trails) {
        context.moveTo(from[0], from[1]);
        context.lineTo(to[0], to[1]);
      }
      context.stroke();
      context.globalAlpha = failed ? 0.92 : 0.8;
      fill(context, dots, failed ? 1.6 : 1.4);
      if (leaving.length && track.depart !== null) {
        context.globalAlpha = 0.72 * Math.max(0, 1 - (minute - track.depart) / 36);
        fill(context, leaving, 1.6);
      }
    }
  }
  context.globalAlpha = 1;
}

function fill(context: CanvasRenderingContext2D, dots: Point[], radius: number) {
  context.beginPath();
  for (const [x, y] of dots) {
    context.moveTo(x + radius, y);
    context.arc(x, y, radius, 0, TAU);
  }
  context.fill();
}

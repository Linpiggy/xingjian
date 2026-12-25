/** 把中国地图画到画布上，作为纸面的贴图；三维不可用时也直接用它展示 */
import { PAPER, PROVINCES, SOUTH_SEA, toPaper, type Point } from "@/lib/china-map";
import { DESTINATIONS } from "@/lib/destinations";
import type { Coordinate } from "@/lib/schema";

const TINTS = ["#e8cf9b", "#c6d3ae", "#e6b795", "#a9c8c0", "#d9c3bd"];
const INK = "#4b3f33";
const RED = "#a63c22";
const SERIF = '"Noto Serif SC Variable", "Songti SC", serif';

/** 面积重心落在界外或过于拥挤的省份，手动指定标注位置 */
const LABELS: Record<string, Coordinate> = {
  内蒙古: [110.6, 41.9],
  甘肃: [98.2, 40.1],
  河北: [115.2, 38.2],
  北京: [116.4, 40.35],
  重庆: [107.6, 30.2],
  天津: [118.7, 38.75],
  上海: [123.1, 31.2],
  香港: [115.2, 21.7],
  澳门: [112.6, 21.45],
  海南: [109.75, 19.2],
  陕西: [109.2, 36],
  江西: [115.5, 27.2],
  河南: [113.8, 33.4],
  江苏: [119.9, 33.5],
  湖北: [112, 31.3],
  湖南: [111.7, 27.3],
  广东: [115.1, 23.9],
  四川: [102.3, 30.9],
  云南: [101.6, 24.3],
  广西: [108.3, 23.6],
  山西: [112.2, 37.6],
  福建: [117.8, 26.3],
  安徽: [117, 32.3],
  黑龙江: [128.2, 47.4],
  宁夏: [106, 37.3],
};
const SMALL = new Set([
  "北京",
  "天津",
  "上海",
  "香港",
  "澳门",
  "宁夏",
  "海南",
  "台湾",
  "重庆",
]);

export const shortName = (name: string) =>
  name.replace(/(维吾尔|壮族|回族)?自治区$|特别行政区$|省$|市$/u, "");

function centroid(ring: Point[]): Point {
  let [area, x, y] = [0, 0, 0];
  ring.forEach(([ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length];
    const cross = ax * by - bx * ay;
    area += cross;
    x += (ax + bx) * cross;
    y += (ay + by) * cross;
  });
  return [x / (3 * area), y / (3 * area)];
}

/** 字体按字切片加载，绘制前先确保用到的字已经就绪 */
export async function loadMapFonts(): Promise<void> {
  const text = [
    "中国地图南海诸岛公里示意图",
    ...PROVINCES.map((item) => item.name),
    ...DESTINATIONS.map((item) => item.city),
  ].join("");
  await Promise.race([
    Promise.all([
      document.fonts.load(`600 40px ${SERIF}`, text),
      document.fonts.load(`400 40px ${SERIF}`, text),
    ]).catch(() => null),
    new Promise((resolve) => setTimeout(resolve, 2500)),
  ]);
}

export function drawPaperMap(width: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const unit = width / PAPER.width;
  canvas.width = width;
  canvas.height = Math.round(PAPER.height * unit);
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  const height = canvas.height;
  const px = width / 3200;
  const place = ([x, y]: Point): Point => [
    (x + PAPER.width / 2) * unit,
    (PAPER.height / 2 - y) * unit,
  ];
  const at = (point: Coordinate) => place(toPaper(point));
  const trace = (points: Point[], close = true) => {
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    if (close) {
      g.closePath();
    }
  };

  g.fillStyle = "#f3e9d3";
  g.fillRect(0, 0, width, height);
  // 纸张的不均匀泛黄
  for (let i = 0; i < 26; i += 1) {
    const [x, y] = [(Math.sin(i * 12.9) * 0.5 + 0.5) * width, ((i * 0.377) % 1) * height];
    const radius = (260 + ((i * 97) % 420)) * px;
    const glow = g.createRadialGradient(x, y, 0, x, y, radius);
    glow.addColorStop(0, i % 2 ? "rgb(196 160 104 / 0.10)" : "rgb(255 252 240 / 0.22)");
    glow.addColorStop(1, "rgb(255 250 235 / 0)");
    g.fillStyle = glow;
    g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  // 图框
  const margin = 62 * px;
  const frame = [margin, margin, width - margin * 2, height - margin * 2] as const;
  g.save();
  g.beginPath();
  g.rect(...frame);
  g.clip();
  g.strokeStyle = "rgb(110 128 124 / 0.32)";
  g.lineWidth = 1.6 * px;
  for (let lng = 60; lng <= 150; lng += 10) {
    g.beginPath();
    trace(
      Array.from({ length: 31 }, (_, i) => at([lng, 5 + i * 2])),
      false,
    );
    g.stroke();
  }
  for (let lat = 10; lat <= 60; lat += 10) {
    g.beginPath();
    trace(
      Array.from({ length: 61 }, (_, i) => at([50 + i * 2, lat])),
      false,
    );
    g.stroke();
  }

  const shapes = PROVINCES.map((item) => ({
    ...item,
    short: shortName(item.name),
    outline: item.rings.map((ring) => ring.map(at)),
  }));
  const land = () => {
    g.beginPath();
    shapes.forEach((item) => item.outline.forEach((ring) => trace(ring)));
  };
  g.lineJoin = "round";
  // 海岸与国界外的晕线，由宽到窄叠出水彩般的过渡
  [70, 46, 26, 12].forEach((size) => {
    land();
    g.strokeStyle = "rgb(92 142 140 / 0.13)";
    g.lineWidth = size * px;
    g.stroke();
  });
  shapes.forEach((item) => {
    g.beginPath();
    item.outline.forEach((ring) => trace(ring));
    g.fillStyle = TINTS[item.tint];
    g.fill();
    g.strokeStyle = TINTS[item.tint];
    g.lineWidth = 3 * px;
    g.stroke();
  });
  shapes.forEach((item) => {
    g.beginPath();
    item.outline.forEach((ring) => trace(ring));
    g.save();
    g.clip();
    g.strokeStyle = "rgb(120 72 36 / 0.16)";
    g.lineWidth = 22 * px;
    g.stroke();
    g.restore();
    g.strokeStyle = "rgb(112 82 58 / 0.75)";
    g.lineWidth = 2.6 * px;
    g.stroke();
  });
  g.restore();

  const south = (
    project: (point: Coordinate) => Point,
    islands: Coordinate[],
    size: number,
  ) => {
    g.fillStyle = RED;
    islands.forEach((point) => {
      const [x, y] = project(point);
      g.beginPath();
      g.arc(x, y, size, 0, Math.PI * 2);
      g.fill();
    });
    g.strokeStyle = RED;
    g.lineWidth = size * 2.2;
    g.lineCap = "round";
    SOUTH_SEA.dashes.forEach((dash) => {
      // 每段是一条细长的闭合轮廓，取其中相距最远的两端
      const far = [...dash].sort(
        (a, b) =>
          Math.hypot(b[0] - dash[0][0], b[1] - dash[0][1]) -
          Math.hypot(a[0] - dash[0][0], a[1] - dash[0][1]),
      )[0];
      g.beginPath();
      trace([project(dash[0]), project(far)], false);
      g.stroke();
    });
  };

  // 主图右下角的南海诸岛附图
  const box = { x: width - margin - 470 * px, w: 440 * px, h: 640 * px };
  const top = height - margin - box.h - 30 * px;
  g.save();
  g.beginPath();
  g.rect(margin * 2, margin * 2, width - margin * 4, height - margin * 4);
  g.clip();
  south(at, [], 2.4 * px);
  g.restore();
  g.save();
  g.beginPath();
  g.rect(box.x, top, box.w, box.h);
  g.clip();
  g.fillStyle = "#efe6d0";
  g.fillRect(box.x, top, box.w, box.h);
  const small = ([lng, lat]: Coordinate): Point => [
    box.x + ((lng - 105.5) / 18.5) * box.w,
    top + ((25.4 - lat) / 23.4) * box.h,
  ];
  shapes.forEach((item) => {
    g.beginPath();
    item.rings.forEach((ring) => trace(ring.map(small)));
    g.fillStyle = TINTS[item.tint];
    g.fill();
    g.strokeStyle = "rgb(112 82 58 / 0.6)";
    g.lineWidth = 1.6 * px;
    g.stroke();
  });
  south(small, SOUTH_SEA.islands, 2.2 * px);
  g.fillStyle = INK;
  g.textAlign = "center";
  g.font = `600 ${27 * px}px ${SERIF}`;
  g.fillText("南海诸岛", box.x + box.w / 2, top + box.h - 26 * px);
  g.restore();
  g.strokeStyle = INK;
  g.lineWidth = 3 * px;
  g.strokeRect(box.x, top, box.w, box.h);

  // 省名与城市
  g.textAlign = "center";
  g.textBaseline = "middle";
  shapes.forEach((item) => {
    const main = item.rings[0].map(toPaper);
    const [x, y] = LABELS[item.short] ? at(LABELS[item.short]) : place(centroid(main));
    const size = SMALL.has(item.short) ? 27 : 42;
    g.font = `600 ${size * px}px ${SERIF}`;
    g.letterSpacing = `${(SMALL.has(item.short) ? 2 : 9) * px}px`;
    g.fillStyle = "rgb(75 58 42 / 0.82)";
    g.fillText(item.short, x, y);
  });
  g.letterSpacing = "0px";
  const provinceNames = new Set(shapes.map((item) => item.short));
  DESTINATIONS.forEach((item) => {
    const [x, y] = at(item.location);
    g.beginPath();
    g.arc(x, y, 6 * px, 0, Math.PI * 2);
    g.fillStyle = RED;
    g.fill();
    if (!provinceNames.has(item.city)) {
      g.font = `400 ${25 * px}px ${SERIF}`;
      g.fillStyle = "rgb(75 58 42 / 0.95)";
      g.fillText(item.city, x, y + 24 * px);
    }
  });

  // 图名与比例尺：等面积投影在各处比例接近，按 1000 公里换算
  const left = margin + 70 * px;
  const base = height - margin - 190 * px;
  g.textAlign = "left";
  g.fillStyle = INK;
  g.font = `600 ${104 * px}px ${SERIF}`;
  g.letterSpacing = `${22 * px}px`;
  g.fillText("中国地图", left, base);
  g.letterSpacing = "0px";
  const kilometers = (1000 / 6371) * 6.35 * unit;
  g.lineWidth = 4 * px;
  g.strokeStyle = INK;
  g.strokeRect(left, base + 86 * px, kilometers, 12 * px);
  g.fillRect(left, base + 86 * px, kilometers / 2, 12 * px);
  g.font = `400 ${26 * px}px ${SERIF}`;
  g.fillText("0", left, base + 128 * px);
  g.fillText("1000 公里", left + kilometers - 40 * px, base + 128 * px);
  g.fillText("示意图", left + kilometers + 120 * px, base + 92 * px);

  g.strokeStyle = INK;
  g.lineWidth = 7 * px;
  g.strokeRect(...frame);
  g.lineWidth = 2 * px;
  const inset = 14 * px;
  g.strokeRect(
    frame[0] + inset,
    frame[1] + inset,
    frame[2] - inset * 2,
    frame[3] - inset * 2,
  );
  return canvas;
}

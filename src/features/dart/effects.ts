/** 二维特效层：速度线、迎面掠过的云团、命中瞬间的冲击波与扬尘 */
import { project, toView } from "./dart-model";
import type { Shot } from "./flight";

interface Puff {
  angle: number;
  reach: number;
  depth: number;
  size: number;
}

const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

export function createEffects(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  const random = seeded(20261225);
  const puffs: Puff[] = Array.from({ length: 46 }, () => ({
    angle: random() * Math.PI * 2,
    reach: 0.15 + random() * 0.95,
    depth: random(),
    size: 0.35 + random() * 0.5,
  }));
  const streaks = Array.from({ length: 70 }, () => ({
    angle: random() * Math.PI * 2,
    phase: random(),
    length: 0.08 + random() * 0.2,
  }));
  const dust = Array.from({ length: 60 }, () => ({
    angle: random() * Math.PI * 2,
    speed: 0.3 + random() * 0.9,
    rise: 0.25 + random() * 0.9,
    size: 1.5 + random() * 4,
  }));

  // 云团贴图只画一次，之后缩放复用。大团定轮廓，小团叠出蓬松的边缘
  const sprites = Array.from({ length: 4 }, () => {
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 512;
    const brush = sprite.getContext("2d");
    for (let i = 0; brush && i < 150; i += 1) {
      const spread = Math.sqrt(random());
      const angle = random() * Math.PI * 2;
      const x = 256 + Math.cos(angle) * spread * 165;
      const y = 256 + Math.sin(angle) * spread * 88;
      const r = 24 + (1 - spread) * 60 * random() + 14 * random();
      const shade = Math.round(222 + 33 * random() - (y > 280 ? 14 : 0));
      const glow = brush.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, `rgba(${shade},${shade},${Math.min(255, shade + 5)},0.32)`);
      glow.addColorStop(1, `rgba(${shade},${shade},${shade},0)`);
      brush.fillStyle = glow;
      brush.fillRect(x - r, y - r, r * 2, r * 2);
    }
    return sprite;
  });

  return (shot: Shot, ms: number) => {
    if (!context) {
      return;
    }
    const { clientWidth: width, clientHeight: height } = canvas;
    const ratio = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    const [cx, cy, span] = [width / 2, height / 2, Math.hypot(width, height) / 2];

    if (shot.cloud > 0.01) {
      context.fillStyle = `rgba(240,245,248,${0.82 * shot.cloud ** 2})`;
      context.fillRect(0, 0, width, height);
      for (const [index, puff] of puffs.entries()) {
        // 由远及近：越靠近镜头越大、越快地掠出画面
        const near = (puff.depth + shot.through * 1.7) % 1;
        const scale = 0.12 / (1.04 - near);
        const distance = puff.reach * span * scale * 1.6;
        const size = puff.size * span * scale * 3.4;
        context.globalAlpha =
          shot.cloud * Math.min(1, near * 2) * (near > 0.9 ? (1 - near) * 10 : 1);
        context.drawImage(
          sprites[index % sprites.length],
          cx + Math.cos(puff.angle) * distance - size / 2,
          cy + Math.sin(puff.angle) * distance - size / 2,
          size,
          size,
        );
      }
      context.globalAlpha = 1;
    }

    if (shot.rush > 0.02) {
      context.lineCap = "round";
      for (const streak of streaks) {
        const travel = (streak.phase + ms / 620) % 1;
        const from = span * (0.22 + travel * travel * 1.1);
        const to = from + span * streak.length * (0.3 + travel);
        context.strokeStyle = `rgba(255,255,255,${0.5 * shot.rush * travel})`;
        context.lineWidth = 0.6 + travel * 2;
        context.beginPath();
        context.moveTo(
          cx + Math.cos(streak.angle) * from,
          cy + Math.sin(streak.angle) * from,
        );
        context.lineTo(
          cx + Math.cos(streak.angle) * to,
          cy + Math.sin(streak.angle) * to,
        );
        context.stroke();
      }
    }

    if (shot.camera === "ground") {
      // 镖身在地面的投影：越接近地面越清晰
      const height3d = Math.max(0, shot.dart.tip[2] * 0.5 + shot.dart.tip[1]);
      const near = Math.max(0, 1 - height3d / 1.6);
      const [from, to] = [0.05, 2.3].map((along) =>
        project(
          toView([-0.62 * along, 0.34 * along, 0], shot.pitch, shot.rotation),
          width,
          height,
        ),
      );
      context.save();
      context.filter = `blur(${3 + (1 - near) * 14}px)`;
      context.strokeStyle = `rgba(12,20,16,${0.6 * near ** 2})`;
      context.lineCap = "round";
      context.lineWidth = height * 0.016;
      context.beginPath();
      context.moveTo(...from);
      context.lineTo(...to);
      context.stroke();
      const tail = [
        to[0] + (from[0] - to[0]) * 0.16,
        to[1] + (from[1] - to[1]) * 0.16,
      ] as const;
      context.fillStyle = context.strokeStyle;
      context.beginPath();
      context.ellipse(
        ...tail,
        height * 0.05,
        height * 0.024,
        Math.atan2(to[1] - from[1], to[0] - from[0]),
        0,
        Math.PI * 2,
      );
      context.fill();
      context.restore();
    }

    if (shot.since !== null && shot.since < 1500) {
      const time = shot.since / 1000;
      const flat = Math.cos((shot.pitch * Math.PI) / 180);
      if (time < 0.22) {
        context.fillStyle = `rgba(255,255,255,${0.85 * (1 - time / 0.22)})`;
        context.fillRect(0, 0, width, height);
      }
      for (const delay of [0, 0.13, 0.28]) {
        const life = (time - delay) / 1.05;
        if (life <= 0 || life >= 1) {
          continue;
        }
        const radius = span * 0.95 * (1 - (1 - life) ** 3);
        context.strokeStyle = `rgba(255,255,255,${0.9 * (1 - life) ** 1.5})`;
        context.lineWidth = 2 + 16 * (1 - life) ** 2;
        context.beginPath();
        context.ellipse(cx, cy, radius, radius * flat, 0, 0, Math.PI * 2);
        context.stroke();
      }
      const life = time / 1.3;
      if (life < 1) {
        for (const grain of dust) {
          const out = grain.speed * span * 0.42 * (1 - (1 - life) ** 2.4);
          const up = span * 0.3 * grain.rise * (life * 2.2 - life * life * 2.4);
          context.fillStyle = `rgba(236,226,206,${0.85 * (1 - life)})`;
          context.beginPath();
          context.arc(
            cx + Math.cos(grain.angle) * out,
            cy + Math.sin(grain.angle) * out * flat - Math.max(0, up),
            grain.size * (1 - life * 0.4),
            0,
            Math.PI * 2,
          );
          context.fill();
        }
      }
    }
  };
}

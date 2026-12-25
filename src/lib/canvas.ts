const SAMPLE = [26, 107, 79, 255];
const SIDE = 8;

/**
 * 浏览器开启防指纹保护（privacy.resistFingerprinting）时，从画布读回的像素是随机的，
 * 导出的图片和需要读回画布的功能都会损坏。用户可以在地址栏允许，因此每次使用前重新检测。
 */
export function canvasReadable(): boolean {
  const canvas = document.createElement("canvas");
  canvas.width = SIDE;
  canvas.height = SIDE;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    return false;
  }
  context.fillStyle = `rgb(${SAMPLE.slice(0, 3).join(" ")})`;
  context.fillRect(0, 0, SIDE, SIDE);
  // 个别浏览器只做极小的扰动，不影响画面
  return context
    .getImageData(0, 0, SIDE, SIDE)
    .data.every((value, index) => Math.abs(value - SAMPLE[index % 4]) <= 3);
}

export const CANVAS_BLOCKED =
  "浏览器的防指纹保护打乱了画布，图片无法处理。请在地址栏左侧允许本站使用画布数据，再试一次";

export function assertCanvasReadable(): void {
  if (!canvasReadable()) {
    throw new Error(CANVAS_BLOCKED);
  }
}

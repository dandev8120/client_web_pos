// Alternate a central crop with the whole preview. ZXing also scans perpendicular lines.
const PASSES = [
  { crop: 0.72, angle: 0 }, { crop: 1, angle: 0 },
  { crop: 0.65, angle: 45 }, { crop: 1, angle: -45 },
  { crop: 0.55, angle: 0 }, { crop: 1, angle: 22.5 }, { crop: 1, angle: -22.5 },
  { crop: 1, angle: 90 },
];

export function drawBarcodeFrame(
  context: CanvasRenderingContext2D, video: HTMLVideoElement, passIndex: number,
) {
  const { videoWidth, videoHeight, clientWidth, clientHeight } = video;
  if (!videoWidth || !videoHeight || !clientWidth || !clientHeight) return null;

  // Match the portion displayed by object-fit: cover, including after device rotation.
  const cover = Math.max(clientWidth / videoWidth, clientHeight / videoHeight);
  const visibleWidth = clientWidth / cover;
  const visibleHeight = clientHeight / cover;
  const index = passIndex % PASSES.length;
  const { crop, angle } = PASSES[index];
  const width = visibleWidth * crop;
  const height = visibleHeight * crop;
  const radians = angle * Math.PI / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  const rotatedWidth = width * cos + height * sin;
  const rotatedHeight = width * sin + height * cos;
  const thorough = index >= 2;
  const scale = Math.min(thorough ? 2.5 : 1, (thorough ? 1920 : 1120) / Math.max(rotatedWidth, rotatedHeight));
  const frameWidth = Math.ceil(rotatedWidth * scale);
  const frameHeight = Math.ceil(rotatedHeight * scale);
  const canvas = context.canvas;
  if (canvas.width !== frameWidth) canvas.width = frameWidth;
  if (canvas.height !== frameHeight) canvas.height = frameHeight;
  context.resetTransform();
  if (angle) {
    context.fillStyle = 'white';
    context.fillRect(0, 0, frameWidth, frameHeight);
  }
  context.translate(frameWidth / 2, frameHeight / 2);
  context.scale(scale, scale);
  context.rotate(radians);
  context.drawImage(video, (videoWidth - width) / 2, (videoHeight - height) / 2, width, height,
    -width / 2, -height / 2, width, height);

  const inverse = context.getTransform().inverse();
  return {
    thorough,
    toPreview(point: { x: number; y: number }) {
      const x = inverse.a * point.x + inverse.c * point.y + inverse.e;
      const y = inverse.b * point.x + inverse.d * point.y + inverse.f;
      return { x: 50 + 100 * x / visibleWidth, y: 50 + 100 * y / visibleHeight };
    },
  };
}

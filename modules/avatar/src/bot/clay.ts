/**
 * 伪 3D 表面质感渲染层（Canvas 2D 与 SVG 通用）：
 * - 黏土 clay：左上角高光 + 右下角内阴影；
 * - 毛绒 plush：噪声绒毛边缘 + 柔和内高光。
 * 1. 左上角高光（Highlight）：在 (-0.25R, -0.25R) 处叠加柔和径向渐变；
 * 2. 右下角内阴影（Inner Shadow）：使用离屏偏移纯阴影（不回绘黑色遮罩像素），
 *    避免抗锯齿边缘发黑，并随当前视角投影宽高自适应模糊与偏移量。
 */

function hexToRgba(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

export interface ClayScratch {
  body: HTMLCanvasElement;
  bodyCtx: CanvasRenderingContext2D;
  mask: HTMLCanvasElement;
  maskCtx: CanvasRenderingContext2D;
  front: HTMLCanvasElement;
  frontCtx: CanvasRenderingContext2D;
}

export function createClayScratch(): ClayScratch | null {
  if (typeof document === 'undefined') return null;
  const body = document.createElement('canvas');
  const mask = document.createElement('canvas');
  const front = document.createElement('canvas');
  const bodyCtx = body.getContext('2d');
  const maskCtx = mask.getContext('2d');
  const frontCtx = front.getContext('2d');
  if (!bodyCtx || !maskCtx || !frontCtx) return null;
  return { body, bodyCtx, mask, maskCtx, front, frontCtx };
}

const SHADOW_SHIFT = 10000;

/** 中性绒面纹理只生成一次；以 repeat pattern 覆盖任意尺寸，避免逐帧逐像素造噪声。 */
let plushTile: HTMLCanvasElement | null = null;

function getPlushTile(): HTMLCanvasElement | null {
  if (plushTile) return plushTile;
  if (typeof document === 'undefined') return null;
  const tile = document.createElement('canvas');
  tile.width = tile.height = 192;
  const ctx = tile.getContext('2d');
  if (!ctx) return null;
  const image = ctx.createImageData(tile.width, tile.height);
  let seed = 0x6d2b79f5;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  // 高频频粒 + 很弱的成簇变化：明暗噪点共同构成纤维截面，而不是可见线条。
  for (let y = 0; y < tile.height; y++) {
    for (let x = 0; x < tile.width; x++) {
      const i = (y * tile.width + x) * 4;
      const cluster = 0.5 + 0.5 * Math.sin(x * 0.31 + Math.sin(y * 0.17) * 2.1) * Math.sin(y * 0.27);
      const light = rnd() > 0.49;
      const v = light ? 255 : 20;
      image.data[i] = v;
      image.data[i + 1] = v;
      image.data[i + 2] = v;
      image.data[i + 3] = Math.round(5 + rnd() * 16 + cluster * 7);
    }
  }
  ctx.putImageData(image, 0, 0);
  // 极短的纤维亮点只负责打断均匀颗粒，不能读成刮痕。
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.55;
  for (let i = 0; i < 460; i++) {
    const x = rnd() * tile.width;
    const y = rnd() * tile.height;
    const a = -0.45 + rnd() * 0.9;
    const l = 0.5 + rnd() * 1.5;
    ctx.strokeStyle = rnd() > 0.44 ? 'rgba(255,255,255,0.13)' : 'rgba(20,12,8,0.09)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.sin(a) * l, y - Math.cos(a) * l);
    ctx.stroke();
  }
  plushTile = tile;
  return tile;
}

/** 透明像素外的绒光与真实轮廓纤维都放在 front；body 保留给前后切片遮挡取样。 */
function buildPlushSilhouette(
  scratch: ClayScratch,
  width: number,
  height: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  highlightHex: string,
  shadowHex: string,
): void {
  const { body, bodyCtx, front, frontCtx } = scratch;
  if (front.width !== width || front.height !== height) {
    front.width = width;
    front.height = height;
  }
  frontCtx.setTransform(1, 0, 0, 1, 0, 0);
  frontCtx.globalCompositeOperation = 'source-over';
  frontCtx.globalAlpha = 1;
  frontCtx.clearRect(0, 0, width, height);

  const radius = Math.max(2, Math.min(rx, ry));
  const halo = Math.max(0.7, radius * 0.018);
  frontCtx.save();
  frontCtx.filter = `blur(${halo}px)`;
  frontCtx.globalAlpha = 0.38;
  frontCtx.drawImage(body, 0, 0);
  // 多层小偏移让轮廓形成有密度变化的绒边，而不是统一外发光。
  let seed = 0x85ebca6b;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  frontCtx.filter = `blur(${Math.max(0.45, halo * 0.55)}px)`;
  frontCtx.globalAlpha = 0.13;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rnd() * 0.3;
    const d = halo * (0.8 + rnd() * 1.2);
    frontCtx.drawImage(body, Math.cos(a) * d, Math.sin(a) * d);
  }
  frontCtx.restore();

  // 从真实 alpha 梯度求外法线：任意 gallery 轮廓都能沿自身边缘起绒，不使用椭圆近似。
  const image = bodyCtx.getImageData(0, 0, width, height);
  const data = image.data;
  const alpha = (x: number, y: number) => data[(y * width + x) * 4 + 3];
  const step = Math.max(1, Math.round(radius / 105));
  const reach = Math.max(1, Math.round(radius / 150));
  const minX = Math.max(reach, Math.floor(cx - rx - halo * 2));
  const maxX = Math.min(width - reach - 1, Math.ceil(cx + rx + halo * 2));
  const minY = Math.max(reach, Math.floor(cy - ry - halo * 2));
  const maxY = Math.min(height - reach - 1, Math.ceil(cy + ry + halo * 2));
  frontCtx.save();
  frontCtx.lineCap = 'round';
  frontCtx.lineWidth = Math.max(0.45, Math.min(1, radius * 0.004));
  for (let y = minY; y <= maxY; y += step) {
    for (let x = minX; x <= maxX; x += step) {
      if (alpha(x, y) < 170 || rnd() < 0.18) continue;
      const gx = alpha(x + reach, y) - alpha(x - reach, y);
      const gy = alpha(x, y + reach) - alpha(x, y - reach);
      const magnitude = Math.hypot(gx, gy);
      // 外法线与 alpha 梯度反向；太平坦处不是轮廓。
      if (magnitude < 45 || (gx === 0 && gy === 0)) continue;
      const nx = -gx / magnitude;
      const ny = -gy / magnitude;
      const len = Math.max(1.4, radius * 0.024) * (0.55 + rnd() * 0.9);
      const curl = (rnd() - 0.5) * len * 0.65;
      const lit = nx < 0.15 && ny < 0.2;
      frontCtx.strokeStyle = lit ? hexToRgba(highlightHex, 0.58) : hexToRgba(shadowHex, 0.42);
      frontCtx.beginPath();
      frontCtx.moveTo(x - nx * 0.35, y - ny * 0.35);
      frontCtx.quadraticCurveTo(
        x + nx * len * 0.55 - ny * curl,
        y + ny * len * 0.55 + nx * curl,
        x + nx * len - ny * curl * 0.35,
        y + ny * len + nx * curl * 0.35,
      );
      frontCtx.stroke();
    }
  }
  frontCtx.restore();
  frontCtx.globalCompositeOperation = 'source-over';
  frontCtx.globalAlpha = 1;
  frontCtx.filter = 'none';
  frontCtx.drawImage(body, 0, 0);
}

/**
 * 对已经画在 `scratch.body` 上的完整单色身体切片施加黏土高光与内阴影。
 * `(cx, cy)` 与 `(rx, ry)` 为当前视角下实际投影在画布上的身体中心与半宽高（设备像素）。
 */
export function applyClayToCanvas(
  scratch: ClayScratch,
  width: number,
  height: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  highlightHex: string,
  shadowHex: string,
): void {
  const { body, bodyCtx, mask, maskCtx } = scratch;
  const rLight = Math.max(rx, ry);
  const rRim = Math.max(2, Math.min(rx, ry));
  if (width <= 0 || height <= 0 || rLight <= 1) return;

  // 1. 左上角高光（Highlight）：偏移 (-0.25R, -0.25R)
  bodyCtx.save();
  bodyCtx.setTransform(1, 0, 0, 1, 0, 0);
  bodyCtx.globalCompositeOperation = 'source-atop';
  const hx = cx - rx * 0.25;
  const hy = cy - ry * 0.25;
  const hiGrad = bodyCtx.createRadialGradient(hx, hy, rRim * 0.04, cx - rx * 0.08, cy - ry * 0.08, rLight * 1.15);
  hiGrad.addColorStop(0, hexToRgba(highlightHex, 0.46));
  hiGrad.addColorStop(0.45, hexToRgba(highlightHex, 0.16));
  hiGrad.addColorStop(1, hexToRgba(highlightHex, 0));
  bodyCtx.fillStyle = hiGrad;
  bodyCtx.fillRect(0, 0, width, height);

  // 2. 右下角内阴影（Inner Shadow）：外扩安全边并用远距偏移只投射纯粹阴影，不污染抗锯齿边
  const blur = Math.max(2, rRim * 0.22);
  const off = rRim * 0.14;
  const pad = Math.ceil(blur + off + 4);
  const mw = width + pad * 2;
  const mh = height + pad * 2;
  const shift = Math.max(SHADOW_SHIFT, mw + mh + 1000);
  if (mask.width !== mw || mask.height !== mh) {
    mask.width = mw;
    mask.height = mh;
  }

  maskCtx.setTransform(1, 0, 0, 1, 0, 0);
  maskCtx.globalCompositeOperation = 'source-over';
  maskCtx.clearRect(0, 0, mw, mh);
  maskCtx.fillStyle = '#000';
  maskCtx.fillRect(0, 0, mw, mh);
  maskCtx.globalCompositeOperation = 'destination-out';
  maskCtx.drawImage(body, pad, pad);

  bodyCtx.shadowColor = hexToRgba(shadowHex, 0.52);
  bodyCtx.shadowBlur = blur;
  bodyCtx.shadowOffsetX = shift - off;
  bodyCtx.shadowOffsetY = shift - off;
  bodyCtx.drawImage(mask, -shift - pad, -shift - pad);

  // 柔和左上角高光边缘，让轮廓更 Q 弹
  const hiOff = rRim * 0.06;
  bodyCtx.shadowColor = hexToRgba(highlightHex, 0.28);
  bodyCtx.shadowBlur = Math.max(1.5, rRim * 0.12);
  bodyCtx.shadowOffsetX = shift + hiOff;
  bodyCtx.shadowOffsetY = shift + hiOff;
  bodyCtx.drawImage(mask, -shift - pad, -shift - pad);

  bodyCtx.restore();
}

/**
 * 对已经画在 `scratch.body` 上的完整单色身体切片施加毛绒质感。
 * 颗粒只负责绒面；真实的外扩绒光与轮廓纤维负责让剪影也变柔软。
 */
export function applyPlushToCanvas(
  scratch: ClayScratch,
  width: number,
  height: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  highlightHex: string,
  shadowHex: string,
): void {
  const { body, bodyCtx, mask, maskCtx } = scratch;
  const rLight = Math.max(rx, ry);
  const rRim = Math.max(2, Math.min(rx, ry));
  if (width <= 0 || height <= 0 || rLight <= 1) return;

  bodyCtx.save();
  bodyCtx.setTransform(1, 0, 0, 1, 0, 0);
  bodyCtx.globalCompositeOperation = 'source-atop';

  // 宽而弱的漫射光：绒布没有黏土那种集中的镜面高光。
  const hx = cx - rx * 0.32;
  const hy = cy - ry * 0.34;
  const hiGrad = bodyCtx.createRadialGradient(hx, hy, rRim * 0.04, cx - rx * 0.08, cy - ry * 0.08, rLight * 1.16);
  hiGrad.addColorStop(0, hexToRgba(highlightHex, 0.34));
  hiGrad.addColorStop(0.48, hexToRgba(highlightHex, 0.12));
  hiGrad.addColorStop(1, hexToRgba(highlightHex, 0));
  bodyCtx.fillStyle = hiGrad;
  bodyCtx.fillRect(0, 0, width, height);

  // 大面积、低对比内阴影提供布偶体积，而不是刮痕式假纹理。
  const blur = Math.max(3, rRim * 0.32);
  const off = rRim * 0.15;
  const pad = Math.ceil(blur + off + 4);
  const mw = width + pad * 2;
  const mh = height + pad * 2;
  const shift = Math.max(SHADOW_SHIFT, mw + mh + 1000);
  if (mask.width !== mw || mask.height !== mh) {
    mask.width = mw;
    mask.height = mh;
  }
  maskCtx.setTransform(1, 0, 0, 1, 0, 0);
  maskCtx.globalCompositeOperation = 'source-over';
  maskCtx.clearRect(0, 0, mw, mh);
  maskCtx.fillStyle = '#000';
  maskCtx.fillRect(0, 0, mw, mh);
  maskCtx.globalCompositeOperation = 'destination-out';
  maskCtx.drawImage(body, pad, pad);
  bodyCtx.shadowColor = hexToRgba(shadowHex, 0.46);
  bodyCtx.shadowBlur = blur;
  bodyCtx.shadowOffsetX = shift - off;
  bodyCtx.shadowOffsetY = shift - off;
  bodyCtx.drawImage(mask, -shift - pad, -shift - pad);
  bodyCtx.shadowColor = 'transparent';
  bodyCtx.shadowBlur = 0;
  bodyCtx.shadowOffsetX = 0;
  bodyCtx.shadowOffsetY = 0;

  const tile = getPlushTile();
  const pattern = tile ? bodyCtx.createPattern(tile, 'repeat') : null;
  if (pattern) {
    bodyCtx.fillStyle = pattern;
    bodyCtx.fillRect(0, 0, width, height);
  }
  bodyCtx.restore();

  buildPlushSilhouette(scratch, width, height, cx, cy, rx, ry, highlightHex, shadowHex);
}

/**
 * 为 SVG 渲染器生成黏土质感滤镜（高光 + 右下角内阴影）。
 * 完全纯矢量滤镜，支持无损缩放与 PNG 离屏导出。
 */
export function svgClayFilter(id: string, highlightHex: string, shadowHex: string): string {
  return (
    `<filter id="${id}" x="-20%" y="-20%" width="140%" height="140%">` +
    `<feGaussianBlur in="SourceAlpha" stdDeviation="3.2" result="shBlur"/>` +
    `<feOffset in="shBlur" dx="-3.2" dy="-3.2" result="shOff"/>` +
    `<feComposite in="SourceAlpha" in2="shOff" operator="out" result="shMask"/>` +
    `<feFlood flood-color="${shadowHex}" flood-opacity="0.48" result="shColor"/>` +
    `<feComposite in="shColor" in2="shMask" operator="in" result="innerShadow"/>` +
    `<feGaussianBlur in="SourceAlpha" stdDeviation="2.6" result="hiBlur"/>` +
    `<feOffset in="hiBlur" dx="3.4" dy="3.4" result="hiOff"/>` +
    `<feComposite in="SourceAlpha" in2="hiOff" operator="out" result="hiMask"/>` +
    `<feFlood flood-color="${highlightHex}" flood-opacity="0.42" result="hiColor"/>` +
    `<feComposite in="hiColor" in2="hiMask" operator="in" result="innerHighlight"/>` +
    `<feMerge>` +
    `<feMergeNode in="SourceGraphic"/>` +
    `<feMergeNode in="innerShadow"/>` +
    `<feMergeNode in="innerHighlight"/>` +
    `</feMerge>` +
    `</filter>`
  );
}

/**
 * 为 SVG 渲染器生成毛绒质感滤镜。
 * 低频噪声揉皱剪影形成外绒；各向异性细噪声经漫射光照形成纤维绒面。
 * 不再靠位移滤镜单独制造“毛边”，因此缩放与 PNG 导出也保留完整材质。
 */
export function svgPlushFilter(id: string, highlightHex: string, shadowHex: string): string {
  return (
    `<filter id="${id}" x="-18%" y="-18%" width="136%" height="136%" color-interpolation-filters="sRGB">` +
    `<feTurbulence type="fractalNoise" baseFrequency="0.16" numOctaves="2" seed="11" result="edgeNoise"/>` +
    `<feDisplacementMap in="SourceGraphic" in2="edgeNoise" scale="1.8" xChannelSelector="R" yChannelSelector="G" result="ruffled"/>` +
    `<feMorphology in="SourceAlpha" operator="dilate" radius="0.9" result="expanded"/>` +
    `<feDisplacementMap in="expanded" in2="edgeNoise" scale="3.2" xChannelSelector="R" yChannelSelector="G" result="fuzzAlpha"/>` +
    `<feGaussianBlur in="fuzzAlpha" stdDeviation="0.55" result="fuzzBlur"/>` +
    `<feFlood flood-color="${highlightHex}" flood-opacity="0.26" result="fuzzColor"/>` +
    `<feComposite in="fuzzColor" in2="fuzzBlur" operator="in" result="plushHalo"/>` +
    `<feTurbulence type="fractalNoise" baseFrequency="0.65 0.42" numOctaves="2" seed="19" result="fiberNoise"/>` +
    `<feDiffuseLighting in="fiberNoise" surfaceScale="0.85" diffuseConstant="1" lighting-color="#ffffff" result="fiberLight">` +
    `<feDistantLight azimuth="225" elevation="58"/>` +
    `</feDiffuseLighting>` +
    `<feComposite in="ruffled" in2="fiberLight" operator="arithmetic" k1="0.28" k2="0.82" k3="0" k4="0" result="texturedRaw"/>` +
    `<feComposite in="texturedRaw" in2="ruffled" operator="in" result="textured"/>` +
    `<feGaussianBlur in="ruffled" stdDeviation="4.2" result="shBlur"/>` +
    `<feOffset in="shBlur" dx="-3.4" dy="-4" result="shOff"/>` +
    `<feComposite in="ruffled" in2="shOff" operator="out" result="shMask"/>` +
    `<feFlood flood-color="${shadowHex}" flood-opacity="0.34" result="shColor"/>` +
    `<feComposite in="shColor" in2="shMask" operator="in" result="innerShadow"/>` +
    `<feGaussianBlur in="ruffled" stdDeviation="3.2" result="hiBlur"/>` +
    `<feOffset in="hiBlur" dx="3.8" dy="4" result="hiOff"/>` +
    `<feComposite in="ruffled" in2="hiOff" operator="out" result="hiMask"/>` +
    `<feFlood flood-color="${highlightHex}" flood-opacity="0.24" result="hiColor"/>` +
    `<feComposite in="hiColor" in2="hiMask" operator="in" result="innerHighlight"/>` +
    `<feMerge>` +
    `<feMergeNode in="plushHalo"/>` +
    `<feMergeNode in="textured"/>` +
    `<feMergeNode in="innerShadow"/>` +
    `<feMergeNode in="innerHighlight"/>` +
    `</feMerge>` +
    `</filter>`
  );
}

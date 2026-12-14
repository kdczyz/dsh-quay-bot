/**
 * 2 种标准化基础躯干（Sphere、Star）。
 *
 * 每个躯干同时提供：
 * 1. 归一化到 [-1, 1] 的采样顶点，方便 Android / Flutter / Canvas 2D 按任意半径直接缩放；
 * 2. 符合 AvatarDefinition（0..100 viewBox）契约的 SVG 路径与眼睛锚点，无缝接入体积切片引擎。
 */
import type { AvatarDefinition } from '../core/types.ts';
import type { Pt } from './ring.ts';

export type ShapeId = 'sphere' | 'star';

export interface CanonicalShape {
  id: ShapeId;
  name: string;
  /** 归一化 [-1, 1] 闭合采样点（用于跨端几何复用或直接按半径绘制）。 */
  unitPoints: Pt[];
  /** 标准 100×100 AvatarDefinition。 */
  definition: AvatarDefinition;
}

const TAU = Math.PI * 2;
const r2 = (n: number) => Math.round(n * 100) / 100;

function polygonToRoundedPath(pts: Pt[], cornerRadius: number): string {
  const n = pts.length;
  const parts: string[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const l1 = Math.hypot(v1x, v1y) || 1;
    const l2 = Math.hypot(v2x, v2y) || 1;
    const d1 = Math.min(cornerRadius, l1 * 0.42);
    const d2 = Math.min(cornerRadius, l2 * 0.42);
    const ax = curr.x + (v1x / l1) * d1;
    const ay = curr.y + (v1y / l1) * d1;
    const bx = curr.x + (v2x / l2) * d2;
    const by = curr.y + (v2y / l2) * d2;
    if (i === 0) parts.push(`M${r2(ax)} ${r2(ay)}`);
    else parts.push(`L${r2(ax)} ${r2(ay)}`);
    parts.push(`Q${r2(curr.x)} ${r2(curr.y)} ${r2(bx)} ${r2(by)}`);
  }
  parts.push('Z');
  return parts.join('');
}

function sampleCircleUnit(steps = 64): Pt[] {
  return Array.from({ length: steps }, (_, i) => {
    const a = (i / steps) * TAU;
    return { x: Math.cos(a), y: Math.sin(a) };
  });
}

function normalizePoints(pts: Pt[]): Pt[] {
  let cx = 0;
  let cy = 0;
  for (const p of pts) {
    cx += p.x;
    cy += p.y;
  }
  cx /= pts.length;
  cy /= pts.length;
  let maxR = 1e-6;
  for (const p of pts) maxR = Math.max(maxR, Math.abs(p.x - cx), Math.abs(p.y - cy));
  return pts.map((p) => ({ x: r2((p.x - cx) / maxR), y: r2((p.y - cy) / maxR) }));
}

const circlePts = sampleCircleUnit(48);

const starVerts: Pt[] = Array.from({ length: 10 }, (_, i) => {
  const a = -Math.PI / 2 + (i * TAU) / 10;
  const r = i % 2 === 0 ? 41 : 27;
  return { x: 50 + Math.cos(a) * r, y: 51 + Math.sin(a) * r };
});

export const SHAPES: readonly CanonicalShape[] = [
  {
    id: 'sphere',
    name: '球形 Sphere',
    unitPoints: circlePts,
    definition: {
      version: 1,
      id: 'shape-sphere',
      name: 'Sphere',
      body: { path: 'M11 50A39 39 0 1 1 89 50A39 39 0 1 1 11 50Z' },
      eyes: { x: 50, y: 48, spacing: 18, scale: 1.12 },
    },
  },
  {
    id: 'star',
    name: '软星 Star',
    unitPoints: normalizePoints(starVerts),
    definition: {
      version: 1,
      id: 'shape-star',
      name: 'Star',
      body: { path: polygonToRoundedPath(starVerts, 9) },
      eyes: { x: 50, y: 51, spacing: 15, scale: 0.96 },
    },
  },
] as const;

export function findShape(id: string | undefined): CanonicalShape | undefined {
  if (!id) return undefined;
  const key = id.trim().toLowerCase().replace(/^shape-/, '');
  return SHAPES.find((s) => s.id === key);
}

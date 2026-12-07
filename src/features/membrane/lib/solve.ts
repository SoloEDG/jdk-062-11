import type { Frame, Surface } from '../../../shared/types';
import { SLICES, boundaries } from '../../frames';
import { length, sub, add } from '../../../shared/vector';
import { meshArea } from './area';
import { createBridgeRest, createMotionField, type MotionParams } from '../../modes/lib/field';
import { RINGS } from '../../modes/model/catalog';

export { RINGS } from '../../modes/model/catalog';

export type CreateSurfaceOptions = { computeArea?:boolean };

/**
 * 生成膜面网格。
 * 旧调用（只传 amplitude/tick）保持原有轻触扰动行为；
 * 传入 motion 时，顶点位移统一由振型位移场给出（分段驱动 / 实测版本回放 / 轻触叠加）。
 */
export function createSurface(
  frames:Frame[],
  allowJoined:boolean,
  amplitude = 0,
  tick = 0,
  motion?:MotionParams,
  options:CreateSurfaceOptions = { computeArea:true },
):Surface {
  const loops = boundaries(frames);
  const separation = length(sub(frames[0].center, frames[1].center));
  const r = Math.min(...frames.map(f => f.radius));
  const limit = r * 1.325 * (frames.every(f => f.kind === 'circle') ? 1 : 0.83);
  const joined = allowJoined && separation < limit;
  const vertices:Surface['vertices'] = [];
  const triangles:Surface['triangles'] = [];
  const bridge = joined ? createBridgeRest(frames) : null;
  const neck = bridge?.neck ?? 0;
  if (joined && bridge) {
    const field = createMotionField(frames, motion ?? { time:tick * 0.075, tick, tap:amplitude });
    for (let j = 0; j <= RINGS; j++) {
      for (let i = 0; i < SLICES; i++) {
        const p0 = bridge.restAt(j, i);
        const d = field.displacementAt(j, i);
        vertices.push(add(p0, d));
        if (j < RINGS) {
          const a = j * SLICES + i, b = j * SLICES + (i + 1) % SLICES, c = a + SLICES, d2 = b + SLICES;
          triangles.push([a, c, b], [b, c, d2]);
        }
      }
    }
  } else {
    for (const [index, loop] of loops.entries()) {
      const offset = vertices.length;
      vertices.push(frames[index].center, ...loop);
      for (let i = 0; i < SLICES; i++) triangles.push([offset, offset + i + 1, offset + (i + 1) % SLICES + 1]);
    }
  }
  const area = options.computeArea === false ? 0 : meshArea(vertices, triangles);
  return { vertices, triangles, neck, area, state:joined ? 'joined' : 'separate', tick };
}

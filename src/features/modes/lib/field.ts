import type { DriveProgram, Frame, ModeShapeVersion, Vec3 } from '../../../shared/types';
import { SLICES, boundaries, boundaryPoint } from '../../frames';
import { clamp, lerp, length, sub } from '../../../shared/vector';
import {
  DAMPING_RATIO, MODAL_COUPLING, RINGS, SHAPE_X_RATIO, SHAPE_Y_RATIO,
  DRIVE_STATIONS, tensionFundamental,
} from '../model/catalog';
import { neckRadius } from '../../membrane/lib/neck';

/** 驱动支点段在 t 时刻沿自身切线方向的标量位移 */
export function driveOffsetScalar(program:DriveProgram, stationId:keyof DriveProgram['phases'], time:number):number {
  const phase = (program.phases[stationId] ?? 0) * Math.PI / 180;
  return program.amplitude * Math.sin(Math.PI * 2 * program.frequency * time + phase);
}

/** 支点段所在环向位置的切线单位向量（对圆/折线框都用相邻边界点数值求导） */
export function stationDirection(frame:Frame, index:number):Vec3 {
  const a = boundaryPoint(frame, (index - 1 + SLICES) % SLICES);
  const b = boundaryPoint(frame, (index + 1) % SLICES);
  const d = { x:b.x - a.x, y:b.y - a.y, z:b.z - a.z };
  const l = Math.hypot(d.x, d.z) || 1;
  return { x:d.x / l, y:0, z:d.z / l };
}

/** 每个线框一圈上、由各驱动段高斯窗加权得到的边界位移数组（世界坐标） */
export function driveEdgeOffsets(frames:Frame[], program:DriveProgram, time:number):Map<number, Vec3[]> {
  const edges = new Map<number, Vec3[]>();
  for (const f of frames) edges.set(f.id, Array.from({ length:SLICES }, () => ({ x:0, y:0, z:0 })));
  const sigma = 2.2; // 环向网格宽度（约对应一小段线框）
  for (const st of DRIVE_STATIONS) {
    const frame = frames.find(f => f.id === st.frameId);
    const arr = frame ? edges.get(frame.id) : undefined;
    if (!frame || !arr) continue;
    const dir = stationDirection(frame, st.index);
    const q = driveOffsetScalar(program, st.id, time);
    for (let i = 0; i < SLICES; i++) {
      let d = Math.abs(i - st.index);
      d = Math.min(d, SLICES - d); // 环向最短距离
      const w = Math.exp(-(d * d) / (2 * sigma * sigma));
      arr[i].x += dir.x * q * w;
      arr[i].y += dir.y * q * w;
      arr[i].z += dir.z * q * w;
    }
  }
  return edges;
}

/** 阻尼简谐振子的稳态增益与相位滞后 */
export function oscillator(frequency:number, natural:number, zeta:number = DAMPING_RATIO):{ gain:number; lag:number } {
  const r = frequency / natural;
  const den = Math.hypot(1 - r * r, 2 * zeta * r);
  return { gain:1 / Math.max(den, 1e-6), lag:Math.atan2(2 * zeta * r, 1 - r * r) };
}

export type HarmonicModal =
  | { source:'specimen'; frequency:number; tension:number; sign:1 | -1; driveAmplitude:number }
  | { source:'version'; version:ModeShapeVersion };

export type MotionParams = {
  /** 模拟时间（秒），驱动与振型相位都基于它 */
  time:number;
  /** 旧版轻触动画的帧计数（保留原色相/相位行为） */
  tick:number;
  /** 轻触冲量包络（旧扰动路径） */
  tap:number;
  drive?:DriveProgram | null;
  modal?:HarmonicModal | null;
};

export type BridgeRest = {
  neck:number;
  separation:number;
  restAt:(j:number, i:number) => Vec3;
};

/** 连接膜的未形变基准几何（与 solve 中颈缩/catenoid 收窄公式一致） */
export function createBridgeRest(frames:Frame[]):BridgeRest {
  const loops = boundaries(frames);
  const separation = length(sub(frames[0].center, frames[1].center));
  const r = Math.min(...frames.map(f => f.radius));
  const neck = neckRadius(Math.min(separation, r * 1.32), r);
  const restAt = (j:number, i:number):Vec3 => {
    const t = j / RINGS;
    const center = lerp(frames[0].center, frames[1].center, t);
    const p = lerp(loops[0][i], loops[1][i], t);
    const narrowing = clamp(neck * Math.cosh((t - 0.5) * separation / neck) / r, 0.15, 1);
    return {
      x:center.x + (p.x - center.x) * narrowing,
      y:p.y,
      z:center.z + (p.z - center.z) * narrowing,
    };
  };
  return { neck, separation, restAt };
}

export type MotionField = { displacementAt:(j:number, i:number) => Vec3 };

/**
 * 组装膜面每个网格顶点的真实位移，三个来源可叠加：
 *  1) 手指轻触的旧衰减波（保持原有公式与观感）；
 *  2) 线框分段支点按给定相位驱动的边界跟随位移；
 *  3) 连接膜的孪生振型响应（实测前用标本物理模型，实测后引用版本回放）。
 */
export function createMotionField(frames:Frame[], m:MotionParams):MotionField {
  const loops = boundaries(frames);
  const edge = m.drive ? driveEdgeOffsets(frames, m.drive, m.time) : null;
  return {
    displacementAt(j:number, i:number):Vec3 {
      const t = j / RINGS;
      const envelope = Math.sin(Math.PI * t);
      let dx = 0, dy = 0, dz = 0;

      // 1) 轻触衰减波：等价于旧 solve 中 wave 对径向乘子的加性展开
      const wave = m.tap * envelope * Math.cos((i / SLICES) * Math.PI * 4) * Math.cos(m.tick * 0.45);
      if (wave !== 0) {
        const center = lerp(frames[0].center, frames[1].center, t);
        const p = lerp(loops[0][i], loops[1][i], t);
        dx += (p.x - center.x) * wave;
        dy += wave * 0.15;
        dz += (p.z - center.z) * (-0.3 * wave);
      }

      // 2) 分段支点驱动：边界环位移沿膜轴线性插值传入膜面
      if (edge) {
        const d0 = edge.get(frames[0].id)?.[i] ?? { x:0, y:0, z:0 };
        const d1 = edge.get(frames[1].id)?.[i] ?? { x:0, y:0, z:0 };
        dx += d0.x + (d1.x - d0.x) * t;
        dy += d0.y + (d1.y - d0.y) * t;
        dz += d0.z + (d1.z - d0.z) * t;
      }

      // 3) 孪生振型：共享 X/Y 分量，Z 主分量的相位取向由候选/版本决定
      if (m.modal) {
        let scale = 0;
        let temporal = 0;
        let sign:1 | -1 = 1;
        if (m.modal.source === 'specimen') {
          const spec = m.modal;
          const f0 = tensionFundamental(spec.tension);
          const osc = oscillator(spec.frequency, f0);
          scale = spec.driveAmplitude * osc.gain * MODAL_COUPLING;
          temporal = Math.sin(Math.PI * 2 * spec.frequency * m.time - osc.lag);
          sign = spec.sign;
        } else {
          const v = m.modal.version;
          scale = v.amplitude;
          temporal = Math.sin(Math.PI * 2 * v.fundamental * m.time + (v.phaseDeg * Math.PI) / 180);
          sign = v.zSign;
        }
        const k = scale * temporal * envelope;
        dx += k * SHAPE_X_RATIO;
        dy += k * SHAPE_Y_RATIO;
        dz += k * sign;
      }

      return { x:dx, y:dy, z:dz };
    },
  };
}

/** 标记点对应的基准（未形变）膜面坐标 */
export function markerRestPoint(frames:Frame[], j:number, i:number):Vec3 {
  return createBridgeRest(frames).restAt(j, i);
}

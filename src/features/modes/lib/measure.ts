import type {
  CalibratedCamera, CalibratedCameraId, CandidateId, DriveProgram, Frame,
  IdentificationResult, MarkerDef, TraceSeries, Vec3, View,
} from '../../../shared/types';
import { createSurface } from '../../membrane/lib/solve';
import { project } from '../../observer/lib/project';
import { SLICES } from '../../frames';
import { add, mul, clamp } from '../../../shared/vector';
import {
  CALIBRATED_CAMERAS, CAMERA_BY_ID, CAMERA_NOISE_SIGMA_PX, CANDIDATES, DRIVE_STATIONS,
  HELD_OUT_CAMERAS, MARKERS, MARKER_BY_ID, RINGS, SPECIMEN_MODE_SIGN, STATION_COLORS,
  SHAPE_X_RATIO, SHAPE_Y_RATIO, markerVertexIndex, tensionFundamental,
} from '../model/catalog';
import { createBridgeRest, oscillator, stationDirection, type MotionParams } from './field';
import { gaussian, mulberry32 } from './rng';

export const MEASURE_WIDTH = 1000;
export const MEASURE_HEIGHT = 650;
const SAMPLE_HZ = 100;
const WINDOW_SEC = 2.0;
const SAMPLE_N = Math.round(SAMPLE_HZ * WINDOW_SEC);

type XY = { x:number; y:number };

function proj(p:Vec3, cam:CalibratedCamera):XY {
  const q = project(p, cam.view, MEASURE_WIDTH, MEASURE_HEIGHT);
  return { x:q.x, y:q.y };
}
function subXY(a:XY, b:XY):XY { return { x:a.x - b.x, y:a.y - b.y }; }

/** 沿标定轴 a 的单相机高度反演：Δq ≈ J·h，最小二乘求 h（世界单位，线性算子） */
export function axisHeight(P0:Vec3, deltaScreen:XY, cam:CalibratedCamera, axis:'x'|'y'|'z'):number {
  const a:Vec3 = axis === 'x' ? { x:1, y:0, z:0 } : axis === 'y' ? { x:0, y:1, z:0 } : { x:0, y:0, z:1 };
  const eps = 0.01;
  const j0 = proj(P0, cam);
  const j1 = proj(add(P0, mul(a, eps)), cam);
  const jx = (j1.x - j0.x) / eps;
  const jy = (j1.y - j0.y) / eps;
  const denom = jx * jx + jy * jy || 1;
  return (deltaScreen.x * jx + deltaScreen.y * jy) / denom;
}

/** 对等间隔采样的谐波 x_n = c·cosωt + s·sinωt 做最小二乘拟合 */
function fitHarmonic(values:number[], frequency:number, dt:number):{ c:number; s:number; amp:number; phaseDeg:number } {
  const omega = Math.PI * 2 * frequency;
  let cc = 0, cs = 0, ss = 0, yc = 0, ys = 0;
  for (let n = 0; n < values.length; n++) {
    const t = n * dt;
    const c = Math.cos(omega * t), s = Math.sin(omega * t);
    cc += c * c; cs += c * s; ss += s * s;
    yc += values[n] * c; ys += values[n] * s;
  }
  const det = cc * ss - cs * cs || 1e-9;
  const c = (yc * ss - cs * ys) / det;
  const s = (cc * ys - cs * yc) / det;
  return { c, s, amp:Math.hypot(c, s), phaseDeg:(Math.atan2(c, s) * 180) / Math.PI };
}

function parabolicPeak(points:{ f:number; a:number }[]):number {
  let k = 1;
  for (let i = 1; i < points.length - 1; i++) if (points[i].a > points[k].a) k = i;
  if (k === 0 || k === points.length - 1) return points[k].f;
  const y0 = points[k - 1].a, y1 = points[k].a, y2 = points[k + 1].a;
  const denom = y0 - 2 * y1 + y2;
  const delta = Math.abs(denom) < 1e-9 ? 0 : 0.5 * (y0 - y2) / denom;
  const h = points[k + 1].f - points[k].f;
  return clamp(points[k].f + clamp(delta, -1, 1) * h, points[0].f, points[points.length - 1].f);
}

/** 扫频：每个频率采样一个周期，取侧视 M2 屏上位移峰峰值的一半作为响应幅度 */
function sweepFundamental(frames:Frame[], tension:number, drive:DriveProgram):{ points:{ f:number; a:number }[]; peak:number } {
  const cam = CAMERA_BY_ID['cam-side'];
  const m2 = MARKER_BY_ID['M2'];
  const idx = markerVertexIndex(m2);
  const points:{ f:number; a:number }[] = [];
  for (let k = 0; k <= 26; k++) {
    const f = 0.5 + k * 0.07;
    let min = Infinity, max = -Infinity;
    for (let p = 0; p < 24; p++) {
      const time = p / 24 / f;
      const motion:MotionParams = {
        time, tick:p, tap:0, drive,
        modal:{ source:'specimen', frequency:f, tension, sign:SPECIMEN_MODE_SIGN, driveAmplitude:drive.amplitude },
      };
      const surface = createSurface(frames, true, 0, p, motion, { computeArea:false });
      const q = proj(surface.vertices[idx], cam);
      min = Math.min(min, q.x); max = Math.max(max, q.x);
    }
    points.push({ f, a:(max - min) / 2 });
  }
  return { points, peak:parabolicPeak(points) };
}

type CameraSample = {
  obsX:number[][]; obsY:number[][];
  drvX:number[][]; drvY:number[][];
};

/** 某相机某标记在候选模板下、单位峰值尺度的标定轴高度轨迹（相位已锚定驱动） */
function candidateHeightTemplate(
  cam:CalibratedCamera, m:MarkerDef, sign:1|-1, P0:Vec3,
  frequency:number, dt:number, lag:number,
):number[] {
  const E = Math.sin(Math.PI * m.t);
  const out:number[] = [];
  for (let n = 0; n < SAMPLE_N; n++) {
    const t = n * dt;
    // 与位移场中振型时间因子完全一致：sin(ωt − 相位滞后)
    const w = Math.sin(Math.PI * 2 * frequency * t - lag);
    const v:Vec3 = { x:SHAPE_X_RATIO * E, y:SHAPE_Y_RATIO * E, z:sign * E };
    const delta = subXY(proj(add(P0, mul(v, w)), cam), proj(P0, cam));
    out.push(axisHeight(P0, delta, cam, cam.axis));
  }
  return out;
}

type MatchedFit = { score:number; amplitude:number };

/**
 * 锚定驱动相位的匹配滤波：候选模板含固定相位关系与空间取向，
 * 只允许非负幅值（振动幅度），因此侧视下反相候选无法靠翻符号吸收。
 * 观测高度先减去已知的支点驱动馈通（边界响应），只剩连接膜振型残差。
 */
function scoreCandidate(
  cam:CalibratedCamera, samples:CameraSample, sign:1|-1,
  restAt:(j:number, i:number)=>Vec3, frequency:number, dt:number, lag:number,
):MatchedFit {
  const y:number[] = [];
  const tpl:number[] = [];
  MARKERS.forEach((m, mi) => {
    const P0 = restAt(m.j, m.i);
    const q0 = proj(P0, cam);
    const template = candidateHeightTemplate(cam, m, sign, P0, frequency, dt, lag);
    for (let n = 0; n < SAMPLE_N; n++) {
      const obsDelta:XY = { x:samples.obsX[mi][n] - q0.x, y:samples.obsY[mi][n] - q0.y };
      const drvDelta:XY = { x:samples.drvX[mi][n] - q0.x, y:samples.drvY[mi][n] - q0.y };
      const hObs = axisHeight(P0, obsDelta, cam, cam.axis);
      const hDrv = axisHeight(P0, drvDelta, cam, cam.axis);
      y.push(hObs - hDrv);
      tpl.push(template[n]);
    }
  });
  let dot = 0, tt = 0, yy = 0;
  for (let k = 0; k < y.length; k++) { dot += y[k] * tpl[k]; tt += tpl[k] * tpl[k]; yy += y[k] * y[k]; }
  const amplitude = tt > 1e-12 ? Math.max(0, dot / tt) : 0;
  let sse = 0;
  for (let k = 0; k < y.length; k++) { const r = y[k] - amplitude * tpl[k]; sse += r * r; }
  return { score:clamp(1 - sse / (yy || 1), 0, 1), amplitude };
}

/**
 * 完整实测流程：扫频找基频 → 以实测频率按给定支点相位程序采样 →
 * 正视机位做拟合对照（两候选近似相同）、三组标定侧视做留出核对（相位相反可分）。
 */
export function identify(frames:Frame[], tension:number, drive:DriveProgram):IdentificationResult {
  const rng = mulberry32(0x0620_6211);
  const dt = 1 / SAMPLE_HZ;

  // —— 阶段一：不同频率扫频，定位当前张力下的基频 ——
  const sweep = sweepFundamental(frames, tension, drive);
  const fundamental = sweep.peak;
  const theoryFundamental = tensionFundamental(tension);
  const lag = oscillator(fundamental, theoryFundamental).lag;

  const bridge = createBridgeRest(frames);
  const restAt = bridge.restAt;

  // —— 阶段二：按给定支点相位程序在实测频率上采集时间序列 ——
  const cameraSamples = new Map<CalibratedCameraId, CameraSample>();
  for (const cam of CALIBRATED_CAMERAS) {
    cameraSamples.set(cam.id, {
      obsX:MARKERS.map(() => []), obsY:MARKERS.map(() => []),
      drvX:MARKERS.map(() => []), drvY:MARKERS.map(() => []),
    });
  }
  const boundaryTraces:TraceSeries[] = DRIVE_STATIONS.map((st, si) => ({
    id:st.id, label:st.short, color:STATION_COLORS[si % STATION_COLORS.length], values:[],
  }));
  const markerTraceM2:number[] = [];
  const markerTraceM3:number[] = [];

  for (let n = 0; n < SAMPLE_N; n++) {
    const time = n * dt;
    const modal:MotionParams['modal'] = {
      source:'specimen', frequency:fundamental, tension,
      sign:SPECIMEN_MODE_SIGN, driveAmplitude:drive.amplitude,
    };
    const full = createSurface(frames, true, 0, n, { time, tick:n, tap:0, drive, modal }, { computeArea:false });
    const drivenOnly = createSurface(frames, true, 0, n, { time, tick:n, tap:0, drive, modal:null }, { computeArea:false });

    for (const cam of CALIBRATED_CAMERAS) {
      const cs = cameraSamples.get(cam.id)!;
      MARKERS.forEach((m, mi) => {
        const idx = markerVertexIndex(m);
        const q = proj(full.vertices[idx], cam);
        const qd = proj(drivenOnly.vertices[idx], cam);
        // 模拟标定相机的亚像素测量残差（确定性种子，结果可复现）
        cs.obsX[mi].push(q.x + gaussian(rng) * CAMERA_NOISE_SIGMA_PX);
        cs.obsY[mi].push(q.y + gaussian(rng) * CAMERA_NOISE_SIGMA_PX);
        cs.drvX[mi].push(qd.x);
        cs.drvY[mi].push(qd.y);
        if (cam.id === 'cam-side' && m.id === 'M2') markerTraceM2.push(q.x);
        if (cam.id === 'cam-side' && m.id === 'M3') markerTraceM3.push(q.x);
      });
    }

    // 边界响应：四个驱动段中心顶点沿支点切线的实际位移
    DRIVE_STATIONS.forEach((st, si) => {
      const framePos = frames.findIndex(f => f.id === st.frameId);
      const j = framePos === 0 ? 0 : RINGS;
      const idx = j * SLICES + st.index;
      const P = full.vertices[idx];
      const P0 = restAt(j, st.index);
      const frame = frames.find(f => f.id === st.frameId)!;
      const dir = stationDirection(frame, st.index);
      boundaryTraces[si].values.push(
        (P.x - P0.x) * dir.x + (P.y - P0.y) * dir.y + (P.z - P0.z) * dir.z,
      );
    });
  }

  const markerTraces:TraceSeries[] = [
    { id:'M2-side', label:'M2 侧视屏向位移', color:'#305985', values:markerTraceM2 },
    { id:'M3-side', label:'M3 侧视屏向位移', color:'#2f9e6e', values:markerTraceM3 },
  ];

  // —— 阶段三：逐相机对两个候选做锚定相位的匹配打分 ——
  const cameraReports:IdentificationResult['cameraReports'] = [];
  const frontScores = {} as Record<CandidateId, number>;
  const heldOutSum = {} as Record<CandidateId, number>;
  CANDIDATES.forEach(c => { heldOutSum[c.id] = 0; });

  for (const cam of CALIBRATED_CAMERAS) {
    const cs = cameraSamples.get(cam.id)!;
    const scores = {} as Record<CandidateId, number>;
    for (const cand of CANDIDATES) {
      const fit = scoreCandidate(cam, cs, cand.zSign, restAt, fundamental, dt, lag);
      scores[cand.id] = fit.score;
      if (cam.role === 'heldout') heldOutSum[cand.id] += fit.score;
      if (cam.id === 'cam-front') frontScores[cand.id] = fit.score;
    }
    const heights = MARKERS.map((m, mi) => {
      const P0 = restAt(m.j, m.i);
      const q0 = proj(P0, cam);
      const series:number[] = [];
      for (let n = 0; n < SAMPLE_N; n++) {
        const d:XY = { x:cs.obsX[mi][n] - q0.x, y:cs.obsY[mi][n] - q0.y };
        series.push(axisHeight(P0, d, cam, cam.axis));
      }
      const harmonic = fitHarmonic(series, fundamental, dt);
      return { markerId:m.id, label:m.label, height:harmonic.amp, phaseDeg:harmonic.phaseDeg };
    });
    cameraReports.push({ cameraId:cam.id, label:cam.label, role:cam.role, scores, heights });
  }

  const heldOutScores = {} as Record<CandidateId, number>;
  for (const cand of CANDIDATES) heldOutScores[cand.id] = heldOutSum[cand.id] / HELD_OUT_CAMERAS.length;
  const chosen:CandidateId = CANDIDATES.reduce(
    (best, c) => (heldOutScores[c.id] > heldOutScores[best.id] ? c : best), CANDIDATES[0],
  ).id;

  // 用 S90° 对胜出候选的非负匹配幅值作为版本回放尺度；回放相位复刻实测相位滞后
  const chosenSign = CANDIDATES.find(c => c.id === chosen)!.zSign;
  const sideFit = scoreCandidate(
    CAMERA_BY_ID['cam-side'], cameraSamples.get('cam-side')!, chosenSign, restAt, fundamental, dt, lag,
  );
  const fitAmplitude = clamp(sideFit.amplitude, 0.001, 0.2);
  const fitPhaseDeg = (-lag * 180) / Math.PI;

  return {
    fundamental,
    theoryFundamental,
    windowSec:WINDOW_SEC,
    sampleHz:SAMPLE_HZ,
    noiseSigmaPx:CAMERA_NOISE_SIGMA_PX,
    sweep:sweep.points,
    boundaryTraces,
    markerTraces,
    cameraReports,
    frontScores,
    heldOutScores,
    chosen,
    fitAmplitude,
    fitPhaseDeg,
  };
}

/* ===================== 实时相机量测表（当前画面） ===================== */

export type LiveMarkerRow = {
  def:MarkerDef;
  height:number;
  camDx:number; camDy:number;
  vibDx:number; vibDy:number;
};

export function liveMarkerRows(args:{
  frames:Frame[];
  surfaceVertices:Vec3[];
  camera:CalibratedCamera | 'cam-live';
  liveView?:View;
  refView?:View;
}):LiveMarkerRow[] {
  const { frames, surfaceVertices, camera } = args;
  const isLive = camera === 'cam-live';
  const cam:CalibratedCamera = isLive
    ? { id:'cam-front', label:'当前拖拽视角', role:'fit', view:args.liveView!, axis:'y', note:'' }
    : camera;
  const refCam:CalibratedCamera = { ...cam, view:isLive ? args.refView ?? cam.view : cam.view };
  const rest = createBridgeRest(frames);
  return MARKERS.map(m => {
    const idx = markerVertexIndex(m);
    const P = surfaceVertices[idx] ?? rest.restAt(m.j, m.i);
    const P0 = rest.restAt(m.j, m.i);
    const q = proj(P, cam);
    const q0 = proj(P0, cam);
    const qr = proj(P0, refCam);
    const camDelta = subXY(q0, qr); // 仅相机运动（机位相对基准变化）对静止标记的屏移
    const vibDelta = subXY(q, q0); // 固定当前机位下真实振动造成的屏移
    const height = axisHeight(P0, vibDelta, cam, cam.axis);
    return {
      def:m, height,
      camDx:camDelta.x, camDy:camDelta.y,
      vibDx:vibDelta.x, vibDy:vibDelta.y,
    };
  });
}

import type { CalibratedCamera, DriveStation, DriveStationId, MarkerDef, ModeCandidate } from '../../../shared/types';
import { SLICES } from '../../frames';

/** 膜桥沿轴分环数（与 membrane/lib/solve 的网格一致） */
export const RINGS = 20;
export const JOINED_VERTEX_COUNT = (RINGS + 1) * SLICES;

/** 张力 = 1 时当前连接膜的实测参考基频（Hz）；弦/膜类系统 f1 ∝ sqrt(T) */
export const REF_FUNDAMENTAL_AT_TENSION_1 = 1.12;
export const TENSION_TOLERANCE = 0.02;

export function tensionFundamental(tension:number):number {
  return REF_FUNDAMENTAL_AT_TENSION_1 * Math.sqrt(Math.max(0.05, tension));
}

/**
 * 虚拟实验标本的“真实”连接振型取向。
 * 这是被测量对象（如同真实试样的未知振型），识别过程对两个候选做盲拟合，
 * 界面在实测完成前不暴露该值。
 */
export const SPECIMEN_MODE_SIGN:1|-1 = -1;

/** 四个被驱动的线框分段/支点：两个框各取 0° 与 180° 两个弧段中心 */
export const DRIVE_STATIONS:DriveStation[] = [
  { id:'w1-a', frameId:1, index:0, label:'线框1 · 支点 P1（0°段）', short:'P1' },
  { id:'w1-b', frameId:1, index:SLICES/2, label:'线框1 · 对段 P2（180°段）', short:'P2' },
  { id:'w2-a', frameId:2, index:0, label:'线框2 · 支点 P3（0°段）', short:'P3' },
  { id:'w2-b', frameId:2, index:SLICES/2, label:'线框2 · 对段 P4（180°段）', short:'P4' },
];
export const STATION_COLORS = ['#e07a3f', '#d65f5f', '#2f9e6e', '#8a63d2'];

export const DEFAULT_PHASES:Record<DriveStationId, number> = {
  'w1-a':0,
  'w1-b':180,
  'w2-a':0,
  'w2-b':180,
};

export const PHASE_PRESETS:Record<string,{ label:string; phases:Record<DriveStationId,number> }> = {
  'coherent-side': {
    label:'同向侧推（推荐）',
    phases:{ 'w1-a':0, 'w1-b':180, 'w2-a':0, 'w2-b':180 },
  },
  'all-zero': {
    label:'四段同相 0°',
    phases:{ 'w1-a':0, 'w1-b':0, 'w2-a':0, 'w2-b':0 },
  },
  'axial-opposite': {
    label:'上下框反相 180°',
    phases:{ 'w1-a':0, 'w1-b':180, 'w2-a':180, 'w2-b':0 },
  },
};

export const DEFAULT_DRIVE = {
  enabled:false,
  frequency:REF_FUNDAMENTAL_AT_TENSION_1,
  amplitude:0.02,
  phases:{ ...DEFAULT_PHASES },
  preset:'coherent-side' as const,
};

/** 相机量测标记点：位于膜桥不同轴向高度与环向位置的网格顶点 */
export const MARKERS:MarkerDef[] = [
  { id:'M1', label:'M1', j:7,  i:0,  t:7/RINGS,  u:0 },
  { id:'M2', label:'M2', j:10, i:0,  t:10/RINGS, u:0 },
  { id:'M3', label:'M3', j:13, i:0,  t:13/RINGS, u:0 },
  { id:'M4', label:'M4', j:10, i:SLICES/2, t:0.5, u:0.5 },
  { id:'M5', label:'M5', j:10, i:SLICES/4, t:0.5, u:0.25 },
  { id:'M6', label:'M6', j:10, i:SLICES*3/4, t:0.5, u:0.75 },
];
export const markerVertexIndex = (m:MarkerDef) => m.j*SLICES + m.i;
export const MARKER_BY_ID = Object.fromEntries(MARKERS.map(m=>[m.id,m])) as Record<string,MarkerDef>;

/**
 * 两个候选振型：共享完全相同的 X/Y 分量（正视投影近似相同），
 * 仅深度轴 Z（正视相机的视线方向、侧视相机的水平轴）相位取向相反。
 */
export const CANDIDATES:ModeCandidate[] = [
  {
    id:'twin-alpha', code:'A', zSign:1,
    name:'Z 向同相弯振（侧视正向）',
    description:'正视投影只可见微弱 X/Y 分量，与候选 B 近似重合；标定侧视中标记沿 +Z 方向取正相位。',
  },
  {
    id:'twin-beta', code:'B', zSign:-1,
    name:'Z 向反相弯振（侧视反向）',
    description:'正视投影与候选 A 近似相同；从一组标定侧视角看，Z 分量与 A 严格反相 180°。',
  },
];
export const CANDIDATE_BY_ID = Object.fromEntries(CANDIDATES.map(c=>[c.id,c])) as Record<string,ModeCandidate>;

/** 已标定相机组：1 个正视拟合机位 + 3 个侧视留出核对机位（标定内参/外参即本应用投影模型） */
export const CALIBRATED_CAMERAS:CalibratedCamera[] = [
  { id:'cam-front', label:'标定正视 F0', role:'fit', axis:'y',
    view:{ yaw:0, pitch:0, zoom:1, wire:false },
    note:'正视：屏幕纵轴 = 世界 Y，候选 A/B 投影近似相同，仅作拟合对照。' },
  { id:'cam-side-l', label:'标定侧视 S−22°', role:'heldout', axis:'z',
    view:{ yaw:Math.PI/2-0.38, pitch:0, zoom:1, wire:false },
    note:'侧视留出组之一：屏幕横轴主要为世界 Z，可区分反相。' },
  { id:'cam-side', label:'标定侧视 S90°', role:'heldout', axis:'z',
    view:{ yaw:Math.PI/2, pitch:0, zoom:1, wire:false },
    note:'正侧视留出机位：屏幕横轴 = 世界 Z，相位相反一目了然。' },
  { id:'cam-side-r', label:'标定侧视 S+22°', role:'heldout', axis:'z',
    view:{ yaw:Math.PI/2+0.38, pitch:0, zoom:1, wire:false },
    note:'侧视留出组之一：与 S−22° 共同构成多角度留出核对。' },
];
export const CAMERA_BY_ID = Object.fromEntries(CALIBRATED_CAMERAS.map(c=>[c.id,c])) as Record<CalibratedCamera['id'],CalibratedCamera>;
export const HELD_OUT_CAMERAS = CALIBRATED_CAMERAS.filter(c=>c.role==='heldout');
export const FRONT_CAMERA = CALIBRATED_CAMERAS[0];

/** 候选形状的共享分量比例（相对 Z 主分量） */
export const SHAPE_X_RATIO = 0.42;
export const SHAPE_Y_RATIO = 0.22;
/** 共振耦合系数：把支点驱动幅度换算为膜面 Z 向峰值尺度 */
export const MODAL_COUPLING = 0.4;
export const DAMPING_RATIO = 0.09;
/** 相机量测模拟残差（像素，标准差） */
export const CAMERA_NOISE_SIGMA_PX = 0.35;

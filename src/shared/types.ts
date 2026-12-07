export type Vec3 = { x:number; y:number; z:number };
export type Frame = { id:number; kind:'circle'|'square'|'triangle'; center:Vec3; radius:number; turn:number };
export type Surface = { vertices:Vec3[]; triangles:[number,number,number][]; neck:number; area:number; state:'joined'|'separate'; tick:number };
export type View = { yaw:number; pitch:number; zoom:number; wire:boolean };

/* ===================== 振型实测 / 线框分段激励 ===================== */

export type DriveStationId = 'w1-a' | 'w1-b' | 'w2-a' | 'w2-b';
export type DriveStation = { id:DriveStationId; frameId:number; index:number; label:string; short:string };
export type PhasePreset = 'coherent-side' | 'all-zero' | 'axial-opposite' | 'custom';

/** 线框分段激励程序：四个支点段按给定相位做微小简谐移动 */
export type DriveProgram = {
  enabled:boolean;
  /** 激励频率 Hz */
  frequency:number;
  /** 支点段峰值位移（相对长度单位，微小振动） */
  amplitude:number;
  /** 各支点段相位（度） */
  phases:Record<DriveStationId, number>;
  preset:PhasePreset;
};

export type MarkerDef = { id:string; label:string; j:number; i:number; t:number; u:number };

export type CalibratedCameraId = 'cam-front' | 'cam-side-l' | 'cam-side' | 'cam-side-r' | 'cam-live';
export type CalibratedCamera = {
  id:Exclude<CalibratedCameraId,'cam-live'>;
  label:string;
  role:'fit'|'heldout';
  view:View;
  /** 该标定机位用于反演膜面高度的世界轴 */
  axis:'x'|'y'|'z';
  note:string;
};

export type CandidateId = 'twin-alpha' | 'twin-beta';
export type ModeCandidate = {
  id:CandidateId;
  code:'A'|'B';
  name:string;
  zSign:1|-1;
  description:string;
};

/** 一次实测沉淀出的、带版本号的振型引用；曲面观察 / 扰动播放 / 作品记录都引用它 */
export type ModeShapeVersion = {
  versionId:string;
  seq:number;
  candidateId:CandidateId;
  candidateCode:'A'|'B';
  candidateName:string;
  /** 侧视相位取向（+1 候选 A，-1 候选 B） */
  zSign:1|-1;
  createdAt:string;
  /** 实测时的相对张力与边界几何指纹；任一变化都会使版本过期 */
  tension:number;
  geometryKey:string;
  /** 实测基频 Hz（随张力按 sqrt(tension) 漂移） */
  fundamental:number;
  driveFrequency:number;
  /** 回放用的实测峰值尺度与全局相位（度） */
  amplitude:number;
  phaseDeg:number;
  /** 正视拟合分（两个孪生候选近似相同） */
  fitScore:number;
  /** 一组标定侧视角的留出核对分（胜出候选） */
  heldOutScore:number;
  frontScores:Record<CandidateId, number>;
  heldOutScores:Record<CandidateId, number>;
  heldOutCameraIds:string[];
  status:'valid'|'stale';
  staleReason?:string;
};

export type TraceSeries = { id:string; label:string; color:string; values:number[] };
export type CameraMarkerHeight = { markerId:string; label:string; height:number; phaseDeg:number };
export type CameraReport = {
  cameraId:CalibratedCamera['id'];
  label:string;
  role:'fit'|'heldout';
  scores:Record<CandidateId, number>;
  heights:CameraMarkerHeight[];
};
export type IdentificationResult = {
  fundamental:number;
  theoryFundamental:number;
  windowSec:number;
  sampleHz:number;
  noiseSigmaPx:number;
  sweep:{ f:number; a:number }[];
  boundaryTraces:TraceSeries[];
  markerTraces:TraceSeries[];
  cameraReports:CameraReport[];
  frontScores:Record<CandidateId, number>;
  heldOutScores:Record<CandidateId, number>;
  chosen:CandidateId;
  fitAmplitude:number;
  fitPhaseDeg:number;
};

export type ModeLabState = {
  drive:DriveProgram;
  version:ModeShapeVersion | null;
  result:IdentificationResult | null;
  playbackOn:boolean;
  measureCamera:CalibratedCameraId;
  runCount:number;
};

export type Sculpture = { frames:Frame[]; surface:Surface; view:View; tension:number; amplitude:number; notice:string; modeVersion:ModeShapeVersion|null };
export type Work = {
  id:number; date:string; title:string;
  frames:Frame[]; surface:Surface; view:View;
  tension?:number;
  modeVersion?:ModeShapeVersion | null;
};

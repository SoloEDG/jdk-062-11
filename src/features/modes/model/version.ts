import type { Frame, ModeShapeVersion, CandidateId, IdentificationResult } from '../../../shared/types';
import { CANDIDATE_BY_ID, TENSION_TOLERANCE } from '../model/catalog';

/** 边界几何指纹：张力之外，线框位置/形状/半径/转角变化都会使实测版本失效 */
export function geometryKey(frames:Frame[]):string {
  return frames
    .map(f => [
      f.id, f.kind,
      f.center.x.toFixed(3), f.center.y.toFixed(3), f.center.z.toFixed(3),
      f.radius.toFixed(3), f.turn.toFixed(1),
    ].join(':'))
    .join('|');
}

export function versionId(seq:number):string {
  return 'MV-' + String(seq).padStart(2, '0');
}

export function nowLabel():string {
  return new Date().toLocaleTimeString('zh-CN', { hour:'2-digit', minute:'2-digit', second:'2-digit' });
}

/** 由一次识别结果沉淀为带版本号的实测振型版本 */
export function buildVersion(args:{
  seq:number;
  result:IdentificationResult;
  frames:Frame[];
  tension:number;
  driveFrequency:number;
  createdAt?:string;
}):ModeShapeVersion {
  const { result, frames, tension, driveFrequency } = args;
  const candidate = CANDIDATE_BY_ID[result.chosen as CandidateId];
  const winnerHeld = result.heldOutScores[result.chosen];
  const frontWinner = result.frontScores[result.chosen];
  return {
    versionId:versionId(args.seq),
    seq:args.seq,
    candidateId:candidate.id,
    candidateCode:candidate.code,
    candidateName:candidate.name,
    zSign:candidate.zSign,
    createdAt:args.createdAt ?? nowLabel(),
    tension,
    geometryKey:geometryKey(frames),
    fundamental:result.fundamental,
    driveFrequency,
    amplitude:result.fitAmplitude,
    phaseDeg:result.fitPhaseDeg,
    fitScore:frontWinner,
    heldOutScore:winnerHeld,
    frontScores:{ ...result.frontScores },
    heldOutScores:{ ...result.heldOutScores },
    heldOutCameraIds:['cam-side-l','cam-side','cam-side-r'],
    status:'valid',
  };
}

/** 恢复作品 / 张力或几何变化后重新校验版本是否仍然有效 */
export function revalidateVersion(v:ModeShapeVersion, frames:Frame[], tension:number):ModeShapeVersion {
  const reasons:string[] = [];
  if (Math.abs(tension - v.tension) > TENSION_TOLERANCE) {
    const predicted = v.fundamental * Math.sqrt(tension / Math.max(0.05, v.tension));
    reasons.push(`张力 ${v.tension.toFixed(2)}→${tension.toFixed(2)}，基频应约 ${predicted.toFixed(2)}Hz`);
  }
  if (geometryKey(frames) !== v.geometryKey) reasons.push('边界几何已改变');
  if (!reasons.length) return { ...v, status:'valid', staleReason:undefined };
  return { ...v, status:'stale', staleReason:reasons.join('；') + '，旧振型版本不能按编号继续回放' };
}

export function markStale(v:ModeShapeVersion, reason:string):ModeShapeVersion {
  return { ...v, status:'stale', staleReason:reason };
}

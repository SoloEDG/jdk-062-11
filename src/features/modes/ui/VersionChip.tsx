import type { ModeShapeVersion } from '../../../shared/types';

/** 实测振型版本引用徽章：曲面观察栏、扰动播放面板、作品记录共用同一展示口径 */
export function VersionChip({ version, compact = false }: { version:ModeShapeVersion | null; compact?:boolean }) {
  if (!version) {
    return <span className="version-chip none" title="尚未完成振型实测；当前播放为未标定的轻触自由扰动">未引用实测振型版本</span>;
  }
  if (version.status === 'stale') {
    return (
      <span className="version-chip stale" title={version.staleReason}>
        <b>{version.versionId}</b>
        <span>候选{version.candidateCode} · 已过期</span>
        {!compact && <em>{version.staleReason}</em>}
      </span>
    );
  }
  return (
    <span className="version-chip valid" title={`${version.candidateName}｜正视拟合 ${(version.fitScore*100).toFixed(0)}%｜侧视留出 ${(version.heldOutScore*100).toFixed(0)}%`}>
      <b>{version.versionId}</b>
      <span>实测振型 · 候选{version.candidateCode}</span>
      <span className="chip-freq">f₁ {version.fundamental.toFixed(2)}Hz</span>
      {!compact && <span className="chip-meta">张力 {version.tension.toFixed(2)} · 侧视留出 {(version.heldOutScore*100).toFixed(0)}%</span>}
    </span>
  );
}

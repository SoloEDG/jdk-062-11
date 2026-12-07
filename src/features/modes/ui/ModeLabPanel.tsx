import { useMemo } from 'react';
import type {
  CalibratedCameraId, DriveProgram, DriveStationId, Frame, ModeLabState, PhasePreset, Surface, View,
} from '../../../shared/types';
import { clamp } from '../../../shared/vector';
import {
  CALIBRATED_CAMERAS, CAMERA_BY_ID, CANDIDATES, DRIVE_STATIONS, PHASE_PRESETS,
  STATION_COLORS, tensionFundamental,
} from '../model/catalog';
import { liveMarkerRows } from '../lib/measure';
import { LineChart, SweepChart } from './Charts';
import { VersionChip } from './VersionChip';

function ScoreBar({ label, value, highlight = false }:{ label:string; value:number; highlight?:boolean }) {
  const v = clamp(value, 0, 1);
  return (
    <div className="score-bar">
      <span>{label}</span>
      <div className="bar-track"><div className={`bar-fill${highlight ? ' hl' : ''}`} style={{ width:`${(v*100).toFixed(1)}%` }} /></div>
      <b>{(v*100).toFixed(0)}%</b>
    </div>
  );
}

export type ModeLabPanelProps = {
  frames:Frame[];
  surface:Surface;
  view:View;
  camRef:View;
  tension:number;
  lab:ModeLabState;
  measuring:boolean;
  onDrivePatch:(patch:Partial<DriveProgram>)=>void;
  onPhase:(id:DriveStationId, deg:number)=>void;
  onPhasePreset:(preset:PhasePreset)=>void;
  onRun:()=>void;
  onMeasureCamera:(id:CalibratedCameraId)=>void;
  onCalibrateRef:()=>void;
};

export function ModeLabPanel(props:ModeLabPanelProps) {
  const { frames, surface, view, camRef, tension, lab, measuring } = props;
  const drive = lab.drive;
  const result = lab.result;
  const version = lab.version;
  const joined = surface.state === 'joined' && surface.vertices.length === 21 * 56;

  const cameraChoice = lab.measureCamera === 'cam-live' ? 'cam-live' : CAMERA_BY_ID[lab.measureCamera];
  const rows = useMemo(
    () => liveMarkerRows({
      frames,
      surfaceVertices:surface.vertices,
      camera:cameraChoice,
      liveView:view,
      refView:camRef,
    }),
    [frames, surface, cameraChoice, view, camRef],
  );
  const activeCameraNote = lab.measureCamera === 'cam-live'
    ? '当前交互式机位：拖动空白处旋转/缩放后，“相机运动”列会记录机位相对基准的屏移，“真实振动”列只保留膜面位移贡献。'
    : CAMERA_BY_ID[lab.measureCamera as keyof typeof CAMERA_BY_ID]?.note ?? '';
  const winner = result ? CANDIDATES.find(c => c.id === result.chosen)! : null;
  const sideReport = result?.cameraReports.find(r => r.cameraId === 'cam-side');

  return (
    <section className="panel mode-lab" aria-label="振型实测">
      <header className="lab-head">
        <h2>振型实测</h2>
        <VersionChip version={version} compact />
      </header>
      <p className="lab-intro">
        借几段线框支点按给定相位做不同频率的微小振动：记录边界响应，再从标定相机量取标记点膜面高度。
        两个候选振型在正视投影近似相同、在侧视相位相反；用一组已标定侧视角做留出核对，并分离相机运动与真实振动的贡献。
      </p>

      {/* ① 线框分段激励 */}
      <div className="lab-block">
        <div className="lab-block-title">① 线框分段激励 · 支点相位程序</div>
        <label>激励频率 <output>{drive.frequency.toFixed(2)} Hz</output>
          <input aria-label="激励频率" type="range" min=".4" max="2.4" step=".02" value={drive.frequency}
            onChange={e => props.onDrivePatch({ frequency:+e.target.value })} />
        </label>
        <div className="freq-presets">
          <button type="button" onClick={() => props.onDrivePatch({ frequency:Number(tensionFundamental(tension).toFixed(2)) })}>
            对准当前张力基频 f₀(T)={tensionFundamental(tension).toFixed(2)}
          </button>
          {[0.8, 1.12, 1.6].map(f => (
            <button key={f} type="button" aria-pressed={Math.abs(drive.frequency - f) < 0.011}
              onClick={() => props.onDrivePatch({ frequency:f })}>{f.toFixed(2)}Hz</button>
          ))}
        </div>
        <label>支点微振幅度 <output>{drive.amplitude.toFixed(3)}</output>
          <input aria-label="支点微振幅度" type="range" min=".005" max=".06" step=".005" value={drive.amplitude}
            onChange={e => props.onDrivePatch({ amplitude:+e.target.value })} />
        </label>
        <div className="phase-grid">
          {DRIVE_STATIONS.map((st, i) => (
            <label key={st.id} className="phase-row">
              <span className="phase-name"><i className="station-dot" style={{ background:STATION_COLORS[i] }} />{st.label}</span>
              <output>{drive.phases[st.id]}°</output>
              <input aria-label={st.label + '相位'} type="range" min="0" max="360" step="1"
                value={drive.phases[st.id]} onChange={e => props.onPhase(st.id, +e.target.value)} />
            </label>
          ))}
        </div>
        <div className="pair phase-presets">
          {(Object.keys(PHASE_PRESETS) as PhasePreset[]).filter(k => k !== 'custom').map(key => (
            <button key={key} type="button" aria-pressed={drive.preset === key}
              onClick={() => props.onPhasePreset(key)}>{PHASE_PRESETS[key].label}</button>
          ))}
        </div>
        <div className="pair lab-actions">
          <button type="button" aria-pressed={drive.enabled} className={drive.enabled ? 'primary' : ''}
            onClick={() => props.onDrivePatch({ enabled:!drive.enabled })}>
            {drive.enabled ? '■ 停止线框激励' : '▶ 启动线框分段激励'}
          </button>
          <button type="button" className="primary" disabled={!joined || measuring} onClick={props.onRun}>
            {measuring ? '实测采样与核对中…' : '开始实测：扫频定位基频 + 侧视留出核对'}
          </button>
        </div>
        {!joined && <small className="warn-text">当前是双盘膜或网格不完整，连接膜振型不存在；请缩小框间距并重新蘸膜恢复连接后再实测。</small>}
      </div>

      {/* ③ 实测判定结果（先渲染结果，量测表紧随其后） */}
      {result && version && winner && (
        <div className="lab-block result-block">
          <div className="lab-block-title">② 实测判定 · 引用版本 {version.versionId}</div>
          {version.status === 'stale' && (
            <div className="stale-banner" role="alert">⚠ {version.staleReason}。请在当前张力下重新实测，生成新版本后再回放。</div>
          )}
          <div className={`verdict verdict-${result.chosen}`}>
            <div className="verdict-candidate">
              <span className={`cand-code code-${winner.code}`}>{winner.code}</span>
              <div>
                <strong>当前连接属于：候选 {winner.code} · {winner.name}</strong>
                <small>{winner.description}</small>
                <small className="verdict-meta">
                  实测基频 {result.fundamental.toFixed(2)}Hz（张力 {version.tension.toFixed(2)} 理论值 {result.theoryFundamental.toFixed(2)}Hz）·
                  拟合振幅 {result.fitAmplitude.toFixed(4)} · 相机残差 σ={result.noiseSigmaPx}px
                </small>
              </div>
            </div>
            <div className="verdict-scores">
              <ScoreBar label={`正视拟合 · 候选${winner.code}`} value={result.frontScores[result.chosen]} />
              <ScoreBar label={`标定侧视留出核对 · 候选${winner.code}`} value={result.heldOutScores[result.chosen]} highlight />
            </div>
          </div>
          <div className="score-matrix">
            {CANDIDATES.map(c => (
              <div key={c.id} className={`score-card${c.id === result.chosen ? ' winner' : ''}`}>
                <div className="score-cand"><span className={`cand-code mini code-${c.code}`}>{c.code}</span>候选 {c.code} · {c.name.split('（')[0]}</div>
                <ScoreBar label="正视投影" value={result.frontScores[c.id]} />
                <ScoreBar label="侧视留出组" value={result.heldOutScores[c.id]} highlight={c.id === result.chosen} />
                {c.id === result.chosen && <div className="winner-tag">留出核对胜出 → 已写入 {version.versionId}</div>}
              </div>
            ))}
          </div>
          <div className="chart-grid">
            <figure className="chart-card">
              <figcaption>不同频率扫频响应（峰值即当前张力基频）</figcaption>
              <SweepChart points={result.sweep} peak={result.fundamental} theory={result.theoryFundamental} />
            </figure>
            <figure className="chart-card">
              <figcaption>边界响应记录 · 四个驱动支点段</figcaption>
              <LineChart series={result.boundaryTraces} />
              <div className="chart-legend">{result.boundaryTraces.map(t => (
                <span key={t.id}><i style={{ background:t.color }} />{t.label}</span>
              ))}</div>
            </figure>
            <figure className="chart-card">
              <figcaption>标记点侧视屏向响应（M2 膜中 / M3 上半）</figcaption>
              <LineChart series={result.markerTraces} />
              <div className="chart-legend">{result.markerTraces.map(t => (
                <span key={t.id}><i style={{ background:t.color }} />{t.label}</span>
              ))}</div>
            </figure>
          </div>
          <table className="heldout-table">
            <thead><tr><th>已标定侧视留出相机</th><th>候选 A 得分</th><th>候选 B 得分</th><th>核对结论</th></tr></thead>
            <tbody>
              {result.cameraReports.filter(r => r.role === 'heldout').map(r => {
                const best = CANDIDATES.reduce((b, c) => (r.scores[c.id] > r.scores[b.id] ? c : b), CANDIDATES[0]);
                return (
                  <tr key={r.cameraId}>
                    <td>{r.label}</td>
                    <td className="num">{(r.scores['twin-alpha']*100).toFixed(1)}%</td>
                    <td className="num">{(r.scores['twin-beta']*100).toFixed(1)}%</td>
                    <td className={best.id === result.chosen ? 'pass' : 'fail'}>支持候选 {best.code}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {sideReport && (
            <details className="height-details">
              <summary>S90° 标定侧视 · 六个标记点的膜面高度反演（峰值，世界单位）</summary>
              <table className="measure-table compact">
                <thead><tr><th>标记</th>{sideReport.heights.map(h => <th key={h.markerId}>{h.label}</th>)}</tr></thead>
                <tbody><tr><td>h 峰值</td>{sideReport.heights.map(h => <td key={h.markerId} className="num">{h.height.toFixed(4)}</td>)}</tr>
                <tr><td>相位</td>{sideReport.heights.map(h => <td key={h.markerId} className="num">{h.phaseDeg.toFixed(0)}°</td>)}</tr></tbody>
              </table>
            </details>
          )}
          <p className="lab-foot">
            采样 {result.sampleHz}Hz × {result.windowSec.toFixed(1)}s（{result.sampleHz * result.windowSec} 点/机位）；
            判定只依据未参与正视拟合的三组标定侧视。版本 {version.versionId} 已被曲面观察、扰动播放与作品记录引用；
            张力或边界几何改变后该版本自动失效，需重新实测。
          </p>
        </div>
      )}

      {/* 相机量测表 */}
      <div className="lab-block">
        <div className="lab-block-title">{result ? '③' : '②'} 相机量测 · 标记点膜面高度与贡献分离</div>
        <div className="camera-tabs" role="tablist" aria-label="量测机位">
          {[...CALIBRATED_CAMERAS.map(c => ({ id:c.id as CalibratedCameraId, label:c.label })), { id:'cam-live' as CalibratedCameraId, label:'当前拖拽视角' }].map(t => (
            <button key={t.id} type="button" role="tab" aria-selected={lab.measureCamera === t.id}
              className={lab.measureCamera === t.id ? 'active' : ''}
              onClick={() => props.onMeasureCamera(t.id)}>{t.label}</button>
          ))}
        </div>
        <p className="camera-note">{activeCameraNote}</p>
        <div className="table-scroll">
          <table className="measure-table">
            <thead><tr><th>标记点</th><th>膜面高度 h（相机反演）</th><th>相机运动贡献 Δpx</th><th>真实振动贡献 Δpx</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.def.id}>
                  <td><b>{r.def.label}</b><small className="row-pos">j={r.def.j} i={r.def.i}</small></td>
                  <td className="num height-val">{r.height >= 0 ? '+' : ''}{r.height.toFixed(4)}</td>
                  <td className="num cam-val">({r.camDx.toFixed(1)}, {r.camDy.toFixed(1)})</td>
                  <td className="num vib-val">({r.vibDx.toFixed(1)}, {r.vibDy.toFixed(1)})</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="decomp-legend">
          <span><i className="swatch cam" />相机运动贡献：机位 yaw/pitch/zoom 变化对<b>静止基准点</b>的投影位移</span>
          <span><i className="swatch vib" />真实振动贡献：固定机位下膜面位移产生的投影位移</span>
        </div>
        <button type="button" className="ref-btn" onClick={props.onCalibrateRef}>把当前视角标定为分解基准机位</button>
        <p className="lab-foot">屏上总位移 = 相机运动贡献 + 真实振动贡献（按 Π(P,V)−Π(P₀,V_ref) 望远镜分解，逐分量相加严格成立）。标定机位固定时相机贡献为 0。</p>
      </div>
    </section>
  );
}

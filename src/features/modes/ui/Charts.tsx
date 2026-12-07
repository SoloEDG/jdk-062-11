import type { TraceSeries } from '../../../shared/types';

const W = 320;

/** 多序列时序折线（自动归一到共同量程） */
export function LineChart({ series, height = 104 }: { series:TraceSeries[]; height?:number }) {
  const all = series.flatMap(s => s.values);
  if (!all.length) return <div className="chart-empty">暂无记录</div>;
  let min = Math.min(...all), max = Math.max(...all);
  if (min === max) { min -= 0.01; max += 0.01; }
  const pad = 8;
  const span = max - min;
  const n = Math.max(...series.map(s => s.values.length));
  const xAt = (i:number) => pad + (i / Math.max(1, n - 1)) * (W - pad * 2);
  const yAt = (v:number) => height - pad - ((v - min) / span) * (height - pad * 2);
  const zeroY = min < 0 && max > 0 ? yAt(0) : null;
  return (
    <svg className="chart-svg" viewBox={`0 0 ${W} ${height}`} role="img" aria-label="响应时序曲线">
      {zeroY !== null && <line x1={pad} x2={W - pad} y1={zeroY} y2={zeroY} stroke="#9fb2cc" strokeWidth={1} strokeDasharray="3 3" />}
      {series.map(s => {
        const pts = s.values.map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ');
        return <polyline key={s.id} points={pts} fill="none" stroke={s.color} strokeWidth={1.6} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />;
      })}
    </svg>
  );
}

/** 扫频幅度曲线 + 实测峰与张力理论基频标记 */
export function SweepChart({ points, peak, theory }: { points:{ f:number; a:number }[]; peak:number; theory:number }) {
  const H = 132, padL = 34, padR = 10, padT = 12, padB = 22;
  const fs = points.map(p => p.f), as = points.map(p => p.a);
  const fMin = Math.min(...fs), fMax = Math.max(...fs);
  const aMax = Math.max(...as) * 1.12;
  const xAt = (f:number) => padL + ((f - fMin) / (fMax - fMin)) * (W - padL - padR);
  const yAt = (a:number) => H - padB - (a / aMax) * (H - padT - padB);
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(p.f).toFixed(1)},${yAt(p.a).toFixed(1)}`).join(' ');
  const peakPoint = points.reduce((b, p) => (p.a > b.a ? p : b), points[0]);
  return (
    <svg className="chart-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="扫频响应曲线">
      {[0, 0.5, 1].map(k => {
        const y = H - padB - k * (H - padT - padB);
        return <g key={k}><line x1={padL} x2={W - padR} y1={y} y2={y} stroke="#e3e9f4" /><text x={padL - 5} y={y + 3} textAnchor="end" className="axis-text">{(aMax * k).toFixed(2)}</text></g>;
      })}
      <path d={`${line} L${xAt(fMax)},${H - padB} L${xAt(fMin)},${H - padB} Z`} fill="#30598518" />
      <path d={line} fill="none" stroke="#305985" strokeWidth={2} />
      <line x1={xAt(theory)} x2={xAt(theory)} y1={padT} y2={H - padB} stroke="#2f9e6e" strokeWidth={1.4} strokeDasharray="4 3" />
      <text x={xAt(theory)} y={padT + 8} textAnchor="middle" className="axis-text" fill="#2f9e6e">f₀(T)</text>
      <circle cx={xAt(peakPoint.f)} cy={yAt(peakPoint.a)} r={4} fill="#e07a3f" stroke="#fff" strokeWidth={1.5} />
      <line x1={xAt(peak)} x2={xAt(peak)} y1={padT} y2={H - padB} stroke="#e07a3f" strokeWidth={1.2} />
      <text x={xAt(peak)} y={H - 7} textAnchor="middle" className="axis-text" fill="#e07a3f">实测 {peak.toFixed(2)}Hz</text>
      <text x={padL} y={H - 7} textAnchor="start" className="axis-text">{fMin.toFixed(1)}Hz</text>
      <text x={W - padR} y={H - 7} textAnchor="end" className="axis-text">{fMax.toFixed(1)}Hz</text>
    </svg>
  );
}

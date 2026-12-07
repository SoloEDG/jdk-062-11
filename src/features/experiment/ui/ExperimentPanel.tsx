import { useState } from 'react';
import type { ModeShapeVersion } from '../../../shared/types';
import { VersionChip } from '../../modes';

export function ExperimentPanel({amplitude,tension,setTension,kick,running,toggle,modeVersion,playbackOn,togglePlayback}:{
  amplitude:number;
  tension:number;
  setTension:(v:number)=>void;
  kick:()=>void;
  running:boolean;
  toggle:()=>void;
  modeVersion:ModeShapeVersion|null;
  playbackOn:boolean;
  togglePlayback:()=>void;
}) {
  const [times,setTimes]=useState(0);
  const playbackDisabled = !modeVersion || modeVersion.status!=='valid';
  return <section className="panel experiment-panel"><h2>扰动播放</h2>
    <VersionChip version={modeVersion} />
    {modeVersion?.status==='stale' && <div className="stale-banner" role="alert">⚠ {modeVersion.staleReason}</div>}
    <label>相对张力<output>{tension.toFixed(1)}</output><input aria-label="相对张力" type="range" min=".4" max="2.5" step=".1" value={tension} onChange={e=>setTension(+e.target.value)}/></label>
    <div className="pair">
      <button onClick={()=>{kick();setTimes(times+1);}}>轻触薄膜</button>
      <button aria-pressed={running} onClick={toggle}>{running?'暂停时钟':'继续时钟'}</button>
      <button aria-pressed={playbackOn} disabled={playbackDisabled} onClick={togglePlayback}
        title={playbackDisabled?'请先在“振型实测”中生成有效版本':'按实测版本的形状、基频与相位回放'}>
        {playbackOn&&!playbackDisabled?'■ 停止实测振型回放':'▶ 回放实测振型'}
      </button>
    </div>
    <p className="readout">轻触残余幅度 <strong>{amplitude.toFixed(3)}</strong> · 已轻触 {times} 次 · 张力改变会使基频按 √T 漂移，旧版本自动失效</p>
    <small>轻触是未标定的自由衰减扰动；持续的振型播放必须引用上方实测版本（形状 / 候选相位 / 实测基频），不再只按振型编号显示。</small>
  </section>;
}

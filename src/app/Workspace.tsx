import { FramePanel } from '../features/frames';
import { FilmPanel } from '../features/membrane';
import { SurfaceView,ViewControls } from '../features/observer';
import { ExperimentPanel } from '../features/experiment';
import { ArchivePanel } from '../features/archive';
import { ModeLabPanel, VersionChip } from '../features/modes';
import { useSculpture } from './useSculpture';

export function Workspace() {
  const s=useSculpture();
  return <main><header className="masthead"><div><span className="wordmark">MEMBRANE STUDIO</span><h1>膜间 <small>肥皂膜曲面雕塑台 · 振型实测</small></h1></div><p>在边界之间，观察形态；用实测版本标定振型。</p></header>
    <div className="studio"><aside><FramePanel {...s}/><FilmPanel surface={s.surface} rewet={s.rewet}/></aside>
      <div className="canvas-column">
        <section className="viewport">
          <header><h2>曲面观察</h2><span className="viewport-head-right">
            <VersionChip version={s.lab.version} compact />
            {s.comparison?'当前形态 / 保存形态':'拖动旋转 · 金色支点拖动 · 蓝/橙箭头为贡献分解'}
          </span></header>
          <div className={s.comparison?'compare-views':''}>
            <SurfaceView {...s} change={s.changeView} camRef={s.camRef}/>
            {s.comparison&&<SurfaceView surface={s.comparison.surface} frames={s.comparison.frames} view={s.view} selected={s.selected} change={s.changeView} dragFrame={()=>{}}/>}
          </div><ViewControls view={s.view} change={s.changeView} onCalibrateRef={s.calibrateRef}/>
          {s.comparison&&<div className="comparison-note"><span>{s.comparison.title} · 面积差 {(s.surface.area-s.comparison.surface.area).toFixed(3)}
            {s.comparison.modeVersion&&<span className="compare-version">记录引用 {s.comparison.modeVersion.versionId} · 候选{s.comparison.modeVersion.candidateCode} · f₁ {s.comparison.modeVersion.fundamental.toFixed(2)}Hz</span>}
          </span><button onClick={()=>s.compare(null)}>结束对比</button></div>}
        </section>
        <p role="status">{s.notice}</p>
        <ExperimentPanel
          amplitude={s.amplitude} tension={s.tension} setTension={s.setTension}
          kick={s.kick} running={s.running} toggle={s.toggleRunning}
          modeVersion={s.lab.version} playbackOn={s.lab.playbackOn} togglePlayback={s.togglePlayback}/>
        <ModeLabPanel
          frames={s.frames} surface={s.surface} view={s.view} camRef={s.camRef} tension={s.tension}
          lab={s.lab} measuring={s.measuring}
          onDrivePatch={s.patchDrive} onPhase={s.setPhase} onPhasePreset={s.applyPhasePreset}
          onRun={s.runIdentification} onMeasureCamera={s.setMeasureCamera} onCalibrateRef={s.calibrateRef}/>
        <ArchivePanel works={s.works} save={s.save} compare={s.compare} restore={s.restore}/>
      </div>
    </div><footer>离散曲面实验 · 相对长度与面积 · 相机量测为标定投影反演 · 彩色用于观察几何，不作为膜厚测量</footer>
  </main>;
}

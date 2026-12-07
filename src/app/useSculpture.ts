import { useCallback,useRef,useState } from 'react';
import type {
  CalibratedCameraId, DriveProgram, DriveStationId, Frame, ModeLabState, PhasePreset, View, Work,
} from '../shared/types';
import { clamp } from '../shared/vector';
import { initialFrames,updateFrame,spreadFrames } from '../features/frames';
import { createSurface } from '../features/membrane';
import { initialView } from '../features/observer';
import { decay,impulse,useOscillation } from '../features/experiment';
import { readWorks,writeWorks,snapshot } from '../features/archive';
import {
  CAMERA_BY_ID, DEFAULT_DRIVE, PHASE_PRESETS, SPECIMEN_MODE_SIGN, TENSION_TOLERANCE,
  identify, buildVersion, geometryKey, markStale, revalidateVersion,
} from '../features/modes';
import type { MotionParams } from '../features/modes/lib/field';

function initialLab():ModeLabState {
  return {
    drive:{ ...DEFAULT_DRIVE, phases:{ ...DEFAULT_DRIVE.phases } },
    version:null,
    result:null,
    playbackOn:true,
    measureCamera:'cam-side',
    runCount:0,
  };
}

export function useSculpture() {
  const [frames,setFrames]=useState(initialFrames);
  const [surface,setSurface]=useState(()=>createSurface(initialFrames(),true));
  const [view,setView]=useState(initialView);
  const [selected,choose]=useState(2);
  const [amplitude,setAmplitude]=useState(0);
  const [tension,setTension]=useState(1);
  const [running,setRunning]=useState(true);
  const [works,setWorks]=useState(readWorks);
  const [comparison,compare]=useState<Work|null>(null);
  const [notice,setNotice]=useState('拖动空白处旋转观察，金色支点用于移动线框；在“振型实测”中可让几段线框按相位微振并判定振型版本。');
  const [camRef,setCamRef]=useState(initialView);
  const [lab,setLab]=useState<ModeLabState>(initialLab);
  const [measuring,setMeasuring]=useState(false);

  const simRef=useRef({ time:0, tick:0, tap:0, lastTs:null as number|null });
  const framesRef=useRef(frames); framesRef.current=frames;
  const tensionRef=useRef(tension); tensionRef.current=tension;
  const labRef=useRef(lab); labRef.current=lab;
  const surfaceRef=useRef(surface); surfaceRef.current=surface;
  const viewRef=useRef(view); viewRef.current=view;

  /** 当前运动参数：有效版本回放优先；否则线框激励带标本共振；轻触为叠加包络 */
  function motionParams(time:number,tick:number,tap:number):MotionParams {
    const l=labRef.current;
    const drive=l.drive.enabled?l.drive:null;
    let modal:MotionParams['modal']=null;
    const v=l.version;
    if(v&&v.status==='valid'&&l.playbackOn){
      modal={ source:'version', version:v };
    } else if(drive){
      modal={
        source:'specimen', frequency:l.drive.frequency, tension:tensionRef.current,
        sign:SPECIMEN_MODE_SIGN, driveAmplitude:l.drive.amplitude,
      };
    }
    return { time,tick,tap,drive,modal };
  }

  const rebuild=useCallback(()=>{
    const m=simRef.current;
    const motion=motionParams(m.time,m.tick,m.tap);
    const next=createSurface(
      framesRef.current, surfaceRef.current.state==='joined', m.tap, m.tick, motion,
    );
    surfaceRef.current=next;
    setSurface(next);
    return next;
  },[]);

  const tick=useCallback(()=>{
    const m=simRef.current;
    const now=performance.now();
    const dt=m.lastTs===null?0.075:Math.min(0.1,(now-m.lastTs)/1000);
    m.lastTs=now;
    const l=labRef.current;
    const moving=m.tap!==0||l.drive.enabled||(l.version?.status==='valid'&&l.playbackOn);
    if(!moving)return;
    m.time+=dt;
    m.tick+=1;
    if(m.tap!==0){
      m.tap=decay(m.tap,tensionRef.current);
      if(Math.abs(m.tap)<0.002)m.tap=0;
      setAmplitude(m.tap);
    }
    rebuild();
  },[rebuild]);
  useOscillation(running,tick);

  function geometry(next:Frame[]) {
    const prevState=surfaceRef.current.state;
    setFrames(next); framesRef.current=next;
    const m=simRef.current;
    const motion=motionParams(m.time,m.tick,m.tap);
    const result=createSurface(next,prevState==='joined',m.tap,m.tick,motion);
    surfaceRef.current=result; setSurface(result);
    const v=labRef.current.version;
    if(v&&v.status==='valid'&&geometryKey(next)!==v.geometryKey){
      const stale=markStale(v,`边界几何已改变（线框位置/形状/半径/转角或框间距）；版本 ${v.versionId} 的几何指纹不再一致`);
      setLab(l=>({...l,version:stale}));
      setNotice(`线框与膜面已更新；实测振型版本 ${v.versionId} 已随几何变化过期，请重新实测。`);
    } else {
      setNotice(result.state!==prevState
        ?'连接膜已断开为双盘。拉近并重新蘸膜可以尝试连接。'
        :'线框与膜面已同步更新。');
    }
  }

  function save() {
    const modeVersion=labRef.current.version;
    const next=[snapshot({frames,surface,view,tension,modeVersion},works.length+1),...works].slice(0,8);
    try{writeWorks(next);setWorks(next);setNotice('已保存当前几何、张力与实测振型版本引用。');}
    catch{setNotice('保存空间不足，请先下载已存作品。');}
  }

  const changeTension=useCallback((v:number)=>{
    tensionRef.current=v; setTension(v);
    const ver=labRef.current.version;
    if(ver&&ver.status==='valid'&&Math.abs(v-ver.tension)>TENSION_TOLERANCE){
      const predicted=ver.fundamental*Math.sqrt(v/ver.tension);
      const stale=markStale(ver,`张力 ${ver.tension.toFixed(2)}→${v.toFixed(2)}：基频由 ${ver.fundamental.toFixed(2)}Hz 漂移到约 ${predicted.toFixed(2)}Hz`);
      setLab(l=>({...l,version:stale}));
      setNotice(`张力改变：${ver.versionId} 的实测基频已失效（新基频约 ${predicted.toFixed(2)}Hz）。旧振型不能只按编号继续显示，请重新实测生成新版本。`);
    }
  },[]);

  const patchDrive=useCallback((patch:Partial<DriveProgram>)=>{
    setLab(l=>({...l,drive:{...l.drive,...patch}}));
  },[]);
  const setPhase=useCallback((id:DriveStationId,deg:number)=>{
    setLab(l=>({...l,drive:{...l.drive,preset:'custom',phases:{...l.drive.phases,[id]:deg}}}));
  },[]);
  const applyPhasePreset=useCallback((preset:PhasePreset)=>{
    const presetDef=PHASE_PRESETS[preset];
    if(!presetDef)return;
    setLab(l=>({...l,drive:{...l.drive,preset,phases:{...presetDef.phases}}}));
  },[]);
  const setMeasureCamera=useCallback((id:CalibratedCameraId)=>{
    setLab(l=>({...l,measureCamera:id}));
    // 选择标定机位时把主观察画布同步到该机位，便于与量测表/留出核对读数对照
    if(id!=='cam-live'){
      const cam=CAMERA_BY_ID[id];
      if(cam)setView({...cam.view});
    }
  },[]);
  const togglePlayback=useCallback(()=>{
    setLab(l=>({...l,playbackOn:!l.playbackOn}));
  },[]);
  const calibrateRef=useCallback(()=>{
    setCamRef({...viewRef.current});
    setNotice('已把当前视角标定为相机运动贡献分解的基准机位；此后拖动旋转产生的屏移将单列显示。');
  },[]);
  const toggleRunning=useCallback(()=>{
    setRunning(r=>{
      const next=!r;
      if(next)simRef.current.lastTs=null;
      return next;
    });
  },[]);

  const runIdentification=useCallback(()=>{
    if(measuring)return;
    const framesNow=framesRef.current;
    if(surfaceRef.current.state!=='joined'){
      setNotice('当前为双盘膜，没有连接膜振型可判定；请恢复连接后再实测。');
      return;
    }
    setMeasuring(true);
    window.setTimeout(()=>{
      try{
        const drive=labRef.current.drive;
        const result=identify(framesNow,tensionRef.current,drive);
        const seq=labRef.current.runCount+1;
        const version=buildVersion({
          seq,result,frames:framesNow,tension:tensionRef.current,driveFrequency:drive.frequency,
        });
        setLab(l=>({
          ...l,
          result,
          version,
          runCount:l.runCount+1,
          measureCamera:'cam-side',
          playbackOn:true,
          drive:{ ...l.drive, enabled:true, frequency:Number(result.fundamental.toFixed(2)) },
        }));
        setNotice(`实测完成并生成 ${version.versionId}：判定为候选 ${version.candidateCode}（${version.candidateName}）；正视拟合 ${(version.fitScore*100).toFixed(0)}% 两候选近似，三组标定侧视留出核对 ${(version.heldOutScore*100).toFixed(0)}%。曲面观察与扰动播放已切换到该版本。`);
      }catch(err){
        console.error('mode identification failed',err);
        setNotice('实测计算出错，请调整参数后重试。');
      }finally{
        setMeasuring(false);
      }
    },80);
  },[measuring]);

  const rewet=()=>{
    simRef.current.tap=0; simRef.current.time=0; simRef.current.tick=0;
    setAmplitude(0);
    const next=createSurface(framesRef.current,true);
    surfaceRef.current=next; setSurface(next);
    const v=labRef.current.version;
    if(v){
      const stale=markStale(v,`重新蘸膜生成了新膜；版本 ${v.versionId} 对应的膜面已被替换`);
      setLab(l=>({...l,version:stale}));
    }
    setNotice(next.state==='joined'
      ?'已生成新的连接膜；请重新运行振型实测，生成新版本后再播放。'
      :'边界间距过大，当前生成两张独立盘膜。');
  };
  const kick=()=>{
    const next=impulse(simRef.current.tap);
    simRef.current.tap=next;
    setAmplitude(next);
    simRef.current.tick+=1;
    rebuild();
  };
  const restore=(w:Work)=>{
    const rf=structuredClone(w.frames);
    const rs=structuredClone(w.surface);
    const rv={...w.view};
    setFrames(rf); framesRef.current=rf;
    setSurface(rs); surfaceRef.current=rs;
    setView(rv); viewRef.current=rv; setCamRef({...rv});
    const t=w.tension??1;
    tensionRef.current=t; setTension(t);
    simRef.current={ time:0,tick:0,tap:0,lastTs:null };
    setAmplitude(0);
    const restored=w.modeVersion?revalidateVersion(structuredClone(w.modeVersion),rf,t):null;
    // 恢复作品只带回几何与版本引用；上一轮实测报告属于当前实验会话，避免与恢复版本错配
    setLab(l=>({ ...l, version:restored, result:null }));
    compare(null);
    setNotice(restored
      ?`已恢复作品「${w.title}」并重新引用实测振型版本 ${restored.versionId}（${restored.status==='valid'?'与当前张力/几何一致，可直接回放':'已过期，需重新实测'}）。`
      :`已恢复作品「${w.title}」；该记录未关联实测振型版本。`);
  };

  return {
    frames,surface,view,selected,choose,amplitude,tension,setTension:changeTension,running,toggleRunning,
    works,comparison,compare,notice,save,
    camRef,lab,measuring,
    patchDrive,setPhase,applyPhasePreset,runIdentification,togglePlayback,setMeasureCamera,calibrateRef,
    update:(patch:Partial<Frame>)=>geometry(updateFrame(frames,selected,patch)),
    spread:(d:number)=>geometry(spreadFrames(frames,d)),
    dragFrame:(id:number,dx:number,dy:number)=>{
      const f=frames.find(f=>f.id===id)!;choose(id);
      geometry(updateFrame(frames,id,{center:{...f.center,x:clamp(f.center.x+dx,-1,1),y:clamp(f.center.y+dy,-2,2)}}));
    },
    changeView:(change:Partial<View>)=>setView(v=>({...v,...change})),
    rewet,kick,restore,
  };
}

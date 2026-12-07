import type { ModeShapeVersion, Work } from '../../../shared/types';

type SnapshotSource = {
  frames:Work['frames'];
  surface:Work['surface'];
  view:Work['view'];
  tension:number;
  modeVersion:ModeShapeVersion | null;
};

export function snapshot(s:SnapshotSource,index:number):Work {
  return structuredClone({
    id:Date.now(),
    title:'形态 '+index,
    date:new Date().toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}),
    frames:s.frames,
    surface:s.surface,
    view:s.view,
    tension:s.tension,
    modeVersion:s.modeVersion,
  });
}
export function downloadWork(work:Work) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(work,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='soap-film-'+work.id+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

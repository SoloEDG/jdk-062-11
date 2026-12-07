import type { Work } from '../../../shared/types';
import { downloadWork } from '../lib/snapshot';

export function ArchivePanel({works,save,compare,restore}:{works:Work[];save:()=>void;compare:(w:Work|null)=>void;restore:(w:Work)=>void}) {
  return <section className="panel archive"><header><h2>作品记录</h2><button className="primary" disabled={works.length>=8} onClick={save}>保存当前形态</button></header>
    {!works.length?<p className="hint">保存拉伸、扰动与振型实测后的形态；每条记录都会附带实测振型版本引用，可再作并列比较。</p>:<div className="work-list">{works.map(w=>{
      const mv=w.modeVersion??null;
      return <article key={w.id}>
        <strong>{w.title}</strong>
        <small>{w.date} · {w.surface.state==='joined'?'连接膜':'双盘膜'} · 面积 {w.surface.area.toFixed(3)} · 张力 {(w.tension??1).toFixed(1)}</small>
        <div className={`work-version ${mv?(mv.status==='stale'?'stale':'valid'):'none'}`}>
          {mv
            ? <span><b>{mv.versionId}</b> 候选{mv.candidateCode} · f₁ {mv.fundamental.toFixed(2)}Hz
              {mv.status==='stale'&&<em>记录时版本现已过期</em>}</span>
            : <span>未关联实测振型版本</span>}
        </div>
        <div className="pair"><button onClick={()=>compare(w)}>对比</button><button onClick={()=>restore(w)}>恢复并引用版本</button><button aria-label={'下载'+w.title} onClick={()=>downloadWork(w)}>下载</button></div>
      </article>;
    })}</div>}
  </section>;
}

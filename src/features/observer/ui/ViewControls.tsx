import type { View } from '../../../shared/types';
export function ViewControls({view,change,onCalibrateRef}:{view:View;change:(v:Partial<View>)=>void;onCalibrateRef?:()=>void}) {
  return <div className="view-controls"><button onClick={()=>change({yaw:0,pitch:0})}>正视</button><button onClick={()=>change({yaw:Math.PI/2,pitch:0})}>侧视</button><button aria-pressed={view.wire} onClick={()=>change({wire:!view.wire})}>网格</button>{onCalibrateRef&&<button className="ref-btn-view" onClick={onCalibrateRef} title="把当前视角记为相机运动贡献分解的基准机位">标定基准机位</button>}<label>缩放<input aria-label="观察缩放" type="range" min=".7" max="1.3" step=".05" value={view.zoom} onChange={e=>change({zoom:+e.target.value})}/></label></div>;
}

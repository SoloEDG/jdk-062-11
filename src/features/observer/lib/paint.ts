import type { Frame, Surface, View } from '../../../shared/types';
import { boundaries, SLICES } from '../../frames';
import { project } from './project';
import {
  DRIVE_STATIONS, JOINED_VERTEX_COUNT, MARKERS, RINGS, STATION_COLORS, markerVertexIndex,
} from '../../modes/model/catalog';
import { markerRestPoint } from '../../modes/lib/field';

function drawArrow(ctx:CanvasRenderingContext2D, x1:number,y1:number,x2:number,y2:number,color:string,width:number) {
  const dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy);
  if(len<0.6)return;
  const ang=Math.atan2(dy,dx),head=Math.min(7,len*0.45);
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
  ctx.fillStyle=color;ctx.beginPath();
  ctx.moveTo(x2,y2);
  ctx.lineTo(x2-head*Math.cos(ang-0.42),y2-head*Math.sin(ang-0.42));
  ctx.lineTo(x2-head*Math.cos(ang+0.42),y2-head*Math.sin(ang+0.42));
  ctx.closePath();ctx.fill();
}

export function paint(ctx:CanvasRenderingContext2D,surface:Surface,frames:Frame[],view:View,selected:number,refView?:View) {
  const w=ctx.canvas.width,h=ctx.canvas.height;
  ctx.clearRect(0,0,w,h);ctx.fillStyle='#111d34';ctx.fillRect(0,0,w,h);
  ctx.strokeStyle='#526e8c20';ctx.lineWidth=1;
  for(let x=0;x<w;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();}
  for(let y=0;y<h;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}
  const points=surface.vertices.map(p=>project(p,view,w,h));
  const triangles=surface.triangles.map((ids,i)=>({ids,i,z:ids.reduce((s,id)=>s+points[id].z,0)/3})).sort((a,b)=>a.z-b.z);
  for(const {ids,i} of triangles) {
    const a=points[ids[0]],b=points[ids[1]],c=points[ids[2]];
    const hue=(180+(i%112)*.9+surface.tick*.8+view.yaw*30)%360;
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.lineTo(c.x,c.y);ctx.closePath();
    ctx.fillStyle=`hsla(${hue},75%,70%,.45)`;ctx.fill();
    if(view.wire){ctx.strokeStyle='#c3eeff25';ctx.lineWidth=.5;ctx.stroke();}
  }
  boundaries(frames).forEach((loop,index)=>{
    ctx.beginPath();loop.forEach((p,i)=>{const q=project(p,view,w,h);if(i)ctx.lineTo(q.x,q.y);else ctx.moveTo(q.x,q.y);});ctx.closePath();
    ctx.strokeStyle=frames[index].id===selected?'#ffd3a0':'#83a8c2';ctx.lineWidth=frames[index].id===selected?3:2;ctx.stroke();
    const q=project(loop[0],view,w,h);ctx.beginPath();ctx.arc(q.x,q.y,7,0,Math.PI*2);ctx.fillStyle='#ffd3a0';ctx.fill();
  });

  // 驱动段支点：沿实际（含支点相位位移的）膜边界行绘制彩色环，标明被驱动的几段线框
  if(surface.state==='joined'&&surface.vertices.length===JOINED_VERTEX_COUNT){
    DRIVE_STATIONS.forEach((st,si)=>{
      const framePos=frames.findIndex(f=>f.id===st.frameId);
      const rowBase=framePos===0?0:RINGS*SLICES;
      const p=surface.vertices[rowBase+st.index];
      if(!p)return;
      const q=project(p,view,w,h);
      ctx.beginPath();ctx.arc(q.x,q.y,st.index===0?9:6,0,Math.PI*2);
      ctx.strokeStyle=STATION_COLORS[si%STATION_COLORS.length];ctx.lineWidth=2.2;ctx.stroke();
    });

    // 标记点 + 相机运动/真实振动贡献分解箭头
    const ref=refView??view;
    for(const m of MARKERS){
      const idx=markerVertexIndex(m);
      const P=surface.vertices[idx];
      if(!P)continue;
      const P0=markerRestPoint(frames,m.j,m.i);
      const q=project(P,view,w,h);          // 当前机位下的实测点
      const q0=project(P0,view,w,h);       // 当前机位看静止基准点
      const qr=project(P0,ref,w,h);         // 基准机位看静止基准点
      drawArrow(ctx,qr.x,qr.y,q0.x,q0.y,'#7db4ff',1.6);  // 相机运动贡献
      drawArrow(ctx,q0.x,q0.y,q.x,q.y,'#ff9a62',2.2);     // 真实振动贡献
      ctx.beginPath();ctx.arc(q.x,q.y,4.5,0,Math.PI*2);
      ctx.fillStyle='#0e223f';ctx.fill();ctx.strokeStyle='#eaf6ff';ctx.lineWidth=1.6;ctx.stroke();
      ctx.font='bold 12px monospace';
      ctx.lineWidth=3;ctx.strokeStyle='#0e223f';
      ctx.strokeText(m.label,q.x+7,q.y-7);
      ctx.fillStyle='#eaf6ff';ctx.fillText(m.label,q.x+7,q.y-7);
    }
  }

  ctx.fillStyle='#9bb0c8';ctx.font='12px monospace';ctx.fillText('x →',w-55,h-17);ctx.fillText('y ↓',20,h-17);
}

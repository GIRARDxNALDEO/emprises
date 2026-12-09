import {ShapeUtils,Vector2} from 'three'
import type {CloudData,ViewerBounds,ViewerPoint} from './viewerTypes'

export const classNames:Record<number,string>={
 0:'Jamais classé',1:'Non classé',2:'Sol',3:'Végétation basse',4:'Végétation moyenne',
 5:'Végétation haute',6:'Bâtiment',7:'Bruit bas',9:'Eau',10:'Rail',11:'Chaussée',
 13:'Câble de garde',14:'Conducteur',15:'Pylône',17:'Tablier de pont',18:'Bruit haut',
}
export const classColor:Record<number,string>={
 0:'#93a9b5',1:'#ccd5d8',2:'#c99b65',3:'#84cd83',4:'#4eb779',5:'#1a9258',
 6:'#ff896f',7:'#c9a1d9',9:'#55ace7',10:'#efbde4',11:'#b1bdc7',17:'#f3ce70',18:'#b294cb',
}
export function colorForClass(code:number){
 return classColor[code]??'hsl('+Math.round(code*137.508%360)+' 67% 67%)'
}
export function inBox(x:number,y:number,z:number,box:ViewerBounds|null){
 return !box||(x>=box.min[0]&&x<=box.max[0]&&y>=box.min[1]&&y<=box.max[1]&&z>=box.min[2]&&z<=box.max[2])
}
export function localBox(box:ViewerBounds,origin:ViewerPoint):ViewerBounds{
 return {min:box.min.map((n,i)=>n-origin[i]) as ViewerPoint,max:box.max.map((n,i)=>n-origin[i]) as ViewerPoint}
}
const cross2=(a:Vector2,b:Vector2,c:Vector2)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)

export function polygonMetrics(vertices:ViewerPoint[]){
 if(vertices.length<3)return null
 let nx=0,ny=0,nz=0
 for(let i=0;i<vertices.length;i++){
  const [x,y,z]=vertices[i],[u,v,w]=vertices[(i+1)%vertices.length]
  nx+=(y-v)*(z+w);ny+=(z-w)*(x+u);nz+=(x-u)*(y+v)
 }
 const normal=[Math.abs(nx),Math.abs(ny),Math.abs(nz)]
 const drop=normal.indexOf(Math.max(...normal))
 const axes=[0,1,2].filter(i=>i!==drop)
 const outline=vertices.map(p=>new Vector2(p[axes[0]],p[axes[1]]))
 if(Math.max(...normal)<1e-10)return null
 for(let i=0;i<outline.length;i++){
  const a=outline[i],b=outline[(i+1)%outline.length]
  if(a.distanceToSquared(b)<1e-16)return null
  for(let j=i+2;j<outline.length-(i===0?1:0);j++){
   const c=outline[j],d=outline[(j+1)%outline.length]
   if(Math.max(a.x,b.x)<Math.min(c.x,d.x)||Math.max(c.x,d.x)<Math.min(a.x,b.x)
    ||Math.max(a.y,b.y)<Math.min(c.y,d.y)||Math.max(c.y,d.y)<Math.min(a.y,b.y))continue
   if(cross2(a,b,c)*cross2(a,b,d)<=0&&cross2(c,d,a)*cross2(c,d,b)<=0)return null
  }
 }
 const faces=ShapeUtils.triangulateShape(outline,[])
 if(!faces.length)return null
 const surface=faces.reduce((total,[i,j,k])=>{
  const [a,b,c]=vertices[i], [u,v,w]=vertices[j], [x,y,z]=vertices[k]
  return total+Math.hypot((v-b)*(z-c)-(w-c)*(y-b),(w-c)*(x-a)-(u-a)*(z-c),(u-a)*(y-b)-(v-b)*(x-a))/2
 },0)
 return {plan:Math.abs(nz)/2,surface,faces}
}

function verticalColumns(cloud:CloudData,anchor:ViewerPoint,radius:number,hidden:ReadonlySet<number>,box:ViewerBounds|null){
 const cells=new Map<string,{x:number;y:number;low:number;high:number;count:number}>()
 const grid=radius/18
 const [ax,ay]=anchor
 let maximum=0
 for(let i=0;i<cloud.positions.length;i+=3){
  const x=cloud.positions[i],y=cloud.positions[i+1],z=cloud.positions[i+2]
  if((x-ax)**2+(y-ay)**2>radius**2||hidden.has(cloud.classes[i/3])||!inBox(x,y,z,box))continue
  const key=Math.floor((x-ax)/grid)+':'+Math.floor((y-ay)/grid)
  const cell=cells.get(key)
  if(cell){cell.x+=x;cell.y+=y;cell.low=Math.min(cell.low,z);cell.high=Math.max(cell.high,z);cell.count++;maximum=Math.max(maximum,cell.high-cell.low)}
  else cells.set(key,{x,y,low:z,high:z,count:1})
 }
 const height=Math.max(radius*.08,maximum*.13)
 return [...cells.values()].filter(c=>c.count>=3&&c.high-c.low>=height).map(c=>[c.x/c.count,c.y/c.count])
}

// Detect a line through local vertical columns, avoiding flat ground in the fit.
export function sampledFacade(cloud:CloudData,anchor:ViewerPoint,radius:number,hidden:ReadonlySet<number>,box:ViewerBounds|null){
 const samples:ViewerPoint[]=[]
 const [ax,ay,az]=anchor
 const stride=Math.max(1,Math.floor(cloud.positions.length/(3*1_200_000)))*3
 const rad2=radius*radius
 for(let i=0;i<cloud.positions.length;i+=stride){
  const x=cloud.positions[i],y=cloud.positions[i+1],z=cloud.positions[i+2]
  if((x-ax)**2+(y-ay)**2>rad2||Math.abs(z-az)>radius||hidden.has(cloud.classes[i/3])||!inBox(x,y,z,box))continue
  samples.push([x-ax,y-ay,z-az])
 }
 if(samples.length<10)return null
 const nth=Math.max(1,Math.ceil(samples.length/4500)),bin=radius*.038
 let best:{angle:number;score:number}|null=null
 for(let degree=0;degree<180;degree+=3){
  const angle=degree*Math.PI/180,u=Math.cos(angle),v=Math.sin(angle)
  const bands=new Map<number,{count:number;span:number;zmin:number;zmax:number;amin:number;amax:number;covered:Set<number>}>()
  for(let i=0;i<samples.length;i+=nth){
   const [x,y,z]=samples[i],normal=y*u-x*v
   if(Math.abs(normal)>bin*3)continue
   const key=Math.round(normal/bin),along=x*u+y*v
   const row=bands.get(key)??{count:0,span:0,zmin:z,zmax:z,amin:along,amax:along,covered:new Set<number>()}
   row.count++;row.zmin=Math.min(row.zmin,z);row.zmax=Math.max(row.zmax,z)
   row.amin=Math.min(row.amin,along);row.amax=Math.max(row.amax,along)
   row.covered.add(Math.floor(z/bin)*128+Math.floor(along/bin))
   bands.set(key,row)
  }
  for(const band of bands.values()){
   const horizontal=band.amax-band.amin,vertical=band.zmax-band.zmin
   if(band.count<8||band.covered.size<8||horizontal<radius*.27||vertical<radius*.17)continue
   const score=band.count*Math.sqrt(horizontal*vertical)*Math.min(1,band.covered.size/16)
   if(!best||score>best.score)best={angle:degree,score}
  }
 }
 return best?.angle??null
}

function columnFacadeDirection(cloud:CloudData,anchor:ViewerPoint,radius:number,hidden:ReadonlySet<number>,box:ViewerBounds|null){
 const [ax,ay]=anchor,grid=radius/18
 const pts=verticalColumns(cloud,anchor,radius,hidden,box)
 if(pts.length<4)return null
 const fit=(subset:number[][])=>{
  const mx=subset.reduce((s,p)=>s+p[0],0)/subset.length,my=subset.reduce((s,p)=>s+p[1],0)/subset.length
  let xx=0,xy=0,yy=0
  for(const [x,y] of subset){xx+=(x-mx)**2;xy+=(x-mx)*(y-my);yy+=(y-my)**2}
  const angle=Math.atan2(2*xy,xx-yy)/2
  const spread=Math.hypot(xx-yy,2*xy)
  return {angle,mx,my,ratio:(xx+yy-spread)/Math.max(1e-12,xx+yy+spread)}
 }
 const first=fit(pts)
 const u=Math.cos(first.angle),v=Math.sin(first.angle)
 const along=pts.filter(([x,y])=>Math.abs((y-first.my)*u-(x-first.mx)*v)<=grid*1.35)
 if(along.length<4||along.length<pts.length*.55)return null
 const refined=fit(along)
 if(refined.ratio>.18||Math.abs((ay-refined.my)*Math.cos(refined.angle)-(ax-refined.mx)*Math.sin(refined.angle))>grid*2.7)return null
 return (refined.angle*180/Math.PI+180)%180
}

export function facadeDirection(cloud:CloudData,anchor:ViewerPoint,radius:number,hidden:ReadonlySet<number>,box:ViewerBounds|null){
 return columnFacadeDirection(cloud,anchor,radius,hidden,box)??sampledFacade(cloud,anchor,radius,hidden,box)
}

export function alignedSection(anchor:ViewerPoint,degrees:number,length:number,offset:number):[ViewerPoint,ViewerPoint]{
 const angle=degrees*Math.PI/180,u=Math.cos(angle),v=Math.sin(angle)
 const x=anchor[0]-v*offset,y=anchor[1]+u*offset
 return [[x-u*length/2,y-v*length/2,anchor[2]],[x+u*length/2,y+v*length/2,anchor[2]]]
}

// Two well-supported local vertical directions are needed before adjusting X/Y.
export function snapCorner(cloud:CloudData,anchor:ViewerPoint,tolerance:number,hidden:ReadonlySet<number>,box:ViewerBounds|null):ViewerPoint|null{
 const radius=Math.min(5,tolerance*5)
 if(radius<1e-4)return null
 const all=verticalColumns(cloud,anchor,radius,hidden,box)
 if(all.length<8)return null
 const pts=all.sort((a,b)=>Math.hypot(a[0]-anchor[0],a[1]-anchor[1])-Math.hypot(b[0]-anchor[0],b[1]-anchor[1])).slice(0,125)
 const epsilon=radius/36
 function bestLine(points:number[][]){
  let best:{x:number;y:number;u:number;v:number;count:number}|null=null
  for(let i=0;i<points.length;i+=2)for(let j=i+1;j<points.length;j+=2){
   const [x,y]=points[i],dx=points[j][0]-x,dy=points[j][1]-y,d=Math.hypot(dx,dy)
   if(d<radius*.18)continue
   const u=dx/d,v=dy/d
   let count=0
   for(const [a,b] of points)if(Math.abs((b-y)*u-(a-x)*v)<epsilon)count++
   if(count>=4&&(!best||count>best.count))best={x,y,u,v,count}
  }
  return best
 }
 const first=bestLine(pts)
 if(!first)return null
 const second=bestLine(pts.filter(([x,y])=>Math.abs((y-first.y)*first.u-(x-first.x)*first.v)>=epsilon))
 if(!second)return null
 const sin=first.u*second.v-first.v*second.u
 if(Math.abs(sin)<.5)return null
 const t=((second.x-first.x)*second.v-(second.y-first.y)*second.u)/sin
 const x=first.x+first.u*t,y=first.y+first.v*t
 if(Math.hypot(x-anchor[0],y-anchor[1])>Math.min(tolerance,radius*.35)||!inBox(x,y,anchor[2],box))return null
 return [x,y,anchor[2]]
}

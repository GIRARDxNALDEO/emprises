import * as T from 'three'
import {cutAxis,resizeCutFace} from './viewerCuts'
import type {ViewerCut,ViewerLabel} from './viewerTypes'

export function sceneOverlays(host:HTMLElement,scene:T.Scene,camera:()=>T.Camera,onResize:(box:ViewerCut)=>void){
 const widgets=document.createElement('div')
 widgets.className='viewer-scene-widgets';host.appendChild(widgets)
 const textLayer=document.createElement('div'),handleLayer=document.createElement('div')
 widgets.append(textLayer,handleLayer)
 const shape=new T.BoxGeometry(1,1,1),edges=new T.EdgesGeometry(shape)
 const group=new T.Group();scene.add(group)
 let cuts:ViewerCut[]=[]
 let selected=''
 let labels:{label:ViewerLabel;node:HTMLElement}[]=[]
 let preview:ViewerCut|null=null
 const meshes=new Map<string,{group:T.Group;body:T.Mesh<T.BoxGeometry,T.MeshBasicMaterial>;frame:T.LineSegments<T.EdgesGeometry,T.LineBasicMaterial>}>()
 const handles:{node:HTMLButtonElement;axis:number;side:number}[]=[]
 function project(v:T.Vector3){
  const n=v.clone().project(camera())
  return {x:(n.x+1)*host.clientWidth/2,y:(1-n.y)*host.clientHeight/2,visible:n.z>=-1&&n.z<=1&&Math.abs(n.x)<=1.05&&Math.abs(n.y)<=1.05}
 }
 function position(node:HTMLElement,p:ReturnType<typeof project>){
  node.hidden=!p.visible
  node.style.left=p.x+'px';node.style.top=p.y+'px'
 }
 function sync(){
  for(const [id,m] of meshes)if(!cuts.some(c=>c.id===id)){
   m.body.material.dispose();m.frame.material.dispose();group.remove(m.group);meshes.delete(id)
  }
  for(const c of cuts){
   const cut=preview?.id===c.id?preview:c
   let mesh=meshes.get(cut.id)
   if(!mesh){
    const body=new T.Mesh(shape,new T.MeshBasicMaterial({transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true}))
    body.renderOrder=1
    const frame=new T.LineSegments(edges,new T.LineBasicMaterial({depthTest:false,depthWrite:false}))
    frame.renderOrder=2
    const node=new T.Group().add(body,frame);group.add(node)
    mesh={group:node,body,frame};meshes.set(cut.id,mesh)
   }
   mesh.group.visible=cut.enabled||cut.id===selected
   mesh.group.position.set(...cut.center);mesh.group.scale.set(...cut.size);mesh.group.rotation.z=cut.yaw
   mesh.body.material.opacity=cut.enabled?cut.opacity:0;mesh.body.material.color.set(cut.color)
   mesh.frame.material.color.set(cut.color)
  }
 }
 function update(){
  const cut=preview??cuts.find(c=>c.id===selected)
  const center=cut?new T.Vector3(...cut.center):null
  const occupied:{x:number;y:number}[]=[]
  for(const {node,axis,side} of handles){
   if(!cut||!center){node.hidden=true;continue}
   const direction=new T.Vector3(...cutAxis(cut.yaw,axis))
   const face=center.clone().addScaledVector(direction,cut.size[axis]*side/2)
   const positionOnScreen=project(face)
   if(positionOnScreen.visible){
    let shift=0
    while(occupied.some(point=>Math.hypot(point.x-positionOnScreen.x,point.y-positionOnScreen.y)<29)&&shift<5){
     positionOnScreen.x+=side*15;positionOnScreen.y+=side*13;shift++
    }
    occupied.push(positionOnScreen)
   }
   position(node,positionOnScreen)
  }
  for(const {node,label} of labels)position(node,project(new T.Vector3(...label.position)))
 }
 const itemNames=['X','Y','Z']
 for(let axis=0;axis<3;axis++)for(const side of [-1,1]){
  const node=document.createElement('button')
  node.type='button';node.className='viewer-cut-handle';node.hidden=true
  node.setAttribute('aria-label','Déplacer face '+itemNames[axis]+(side<0?'−':'+'))
  node.title=node.getAttribute('aria-label')!
  node.textContent=itemNames[axis]+(side<0?'−':'+')
  handleLayer.appendChild(node);handles.push({node,axis,side})
  node.addEventListener('pointerdown',event=>{
   const cut=cuts.find(c=>c.id===selected)
   if(!cut||event.button!==0)return
   event.stopPropagation();event.preventDefault()
   node.setPointerCapture(event.pointerId)
   const startX=event.clientX,startY=event.clientY
   const vector=new T.Vector3(...cutAxis(cut.yaw,axis))
   const center=new T.Vector3(...cut.center).addScaledVector(vector,cut.size[axis]*side/2)
   const pixelA=project(center),pixelB=project(center.clone().add(vector))
   let dx=pixelB.x-pixelA.x,dy=pixelB.y-pixelA.y
   if(dx*dx+dy*dy<1e-4){
    const scale=Math.max(1,host.clientHeight/Math.max(...cut.size))
    dx=0;dy=-scale
   }
   let lastUpdate=0
   function move(e:PointerEvent){
    const delta=((e.clientX-startX)*dx+(e.clientY-startY)*dy)/(dx*dx+dy*dy)
    preview=resizeCutFace(cut!,axis,side,delta)
    if(performance.now()-lastUpdate>=60){lastUpdate=performance.now();onResize(preview)}
   }
   function end(){
    if(preview)onResize(preview)
    node.removeEventListener('pointermove',move);node.removeEventListener('pointerup',end);node.removeEventListener('pointercancel',end)
    preview=null
   }
   node.addEventListener('pointermove',move);node.addEventListener('pointerup',end);node.addEventListener('pointercancel',end)
  })
 }
 return {
  setCuts(next:ViewerCut[],id:string){cuts=next;selected=id;sync();update()},
  setLabels(next:ViewerLabel[]){
   textLayer.replaceChildren()
   labels=next.slice(0,2000).map(label=>{
    const node=document.createElement('span');node.className='viewer-point-label';node.textContent=label.text
    textLayer.appendChild(node);return {label,node}
   })
   update()
  },
  update,
  dispose(){for(const mesh of meshes.values()){mesh.body.material.dispose();mesh.frame.material.dispose()}shape.dispose();edges.dispose();scene.remove(group);widgets.remove()},
 }
}

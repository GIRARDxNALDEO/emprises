import {useEffect,useRef} from 'react'
import * as T from 'three'
import {Line2} from 'three/addons/lines/Line2.js'
import {LineGeometry} from 'three/addons/lines/LineGeometry.js'
import {LineMaterial} from 'three/addons/lines/LineMaterial.js'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {colorForClass,inBox,snapCorner} from '../lib/viewerGeometry'
import type {CloudData,ViewerBounds,ViewerColor,ViewerData,ViewerDrawing,ViewerPoint} from '../lib/viewerTypes'
export type {ViewerPoint} from '../lib/viewerTypes'

type Display={color:ViewerColor;hidden:ReadonlySet<number>;clip:ViewerBounds|null;opacity:number}
type Props={data:ViewerData;view:{kind:'plan'|'orbit';revision:number};picking:boolean;snapAngles:boolean;marks:ViewerPoint[];pointSize:number;
 display:Display;drawings:ViewerDrawing[];onPanorama:(id:string)=>void;onPick:(p:ViewerPoint)=>void;onError:(message:string)=>void}
type Setup={frame:(kind:'plan'|'orbit')=>void;setMarks:(marks:ViewerPoint[],drawings:ViewerDrawing[])=>void;size:(n:number)=>void;
 display:(v:Display)=>void;picking:(v:boolean)=>void}
export function ViewerCanvas({data,view,picking,snapAngles,marks,drawings,display,pointSize,onPanorama,onPick,onError}:Props){
 const host=useRef<HTMLDivElement>(null)
 const setup=useRef<Setup|null>(null)
 const live=useRef({onPick,onError,picking,snapAngles,onPanorama})
 live.current={onPick,onError,picking,snapAngles,onPanorama}

 useEffect(()=>{
  if(!host.current)return
  let renderer:T.WebGLRenderer
  try{renderer=new T.WebGLRenderer({antialias:false,powerPreference:'high-performance'})}
  catch{live.current.onError('WebGL est indisponible sur ce navigateur.');return}
  const element=host.current
  const scene=new T.Scene()
  scene.background=new T.Color('#081721')
  const camera=new T.OrthographicCamera()
  camera.up.set(0,0,1)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5))
  renderer.domElement.setAttribute('aria-label',data.kind==='cloud'?'Nuage de points 3D':'Orthophoto')
  renderer.domElement.style.touchAction='none'
  element.appendChild(renderer.domElement)
  const controls=new OrbitControls(camera,renderer.domElement)
  controls.enableRotate=data.kind==='cloud'
  controls.touches={ONE:data.kind==='cloud'?T.TOUCH.ROTATE:T.TOUCH.PAN,TWO:T.TOUCH.DOLLY_PAN}
  controls.mouseButtons={LEFT:data.kind==='cloud'?T.MOUSE.ROTATE:T.MOUSE.PAN,MIDDLE:T.MOUSE.DOLLY,RIGHT:T.MOUSE.PAN}
  controls.minZoom=.12;controls.maxZoom=1000
  let nearest:T.Points|T.Mesh
  let radius:number
  const marksGroup=new T.Group()
  scene.add(marksGroup)
  const hit=new T.Raycaster()
  let texture:T.Texture|undefined
  if(data.kind==='cloud'){
   const geometry=new T.BufferGeometry()
   geometry.setAttribute('position',new T.BufferAttribute(data.positions,3))

   geometry.computeBoundingSphere()
   radius=Math.max(geometry.boundingSphere?.radius??0,0.25)
   const material=new T.PointsMaterial({color:0xffffff,vertexColors:true,size:2,sizeAttenuation:false})
   nearest=new T.Points(geometry,material)
  }else{
   texture=new T.Texture(data.image)
   texture.colorSpace=T.SRGBColorSpace
   texture.needsUpdate=true
   nearest=new T.Mesh(new T.PlaneGeometry(data.width,data.height),new T.MeshBasicMaterial({map:texture,side:T.DoubleSide}))
   radius=Math.max(.25,Math.hypot(data.width,data.height)/2)
  }
  scene.add(nearest)
  const guide=new T.Box3Helper(new T.Box3(),0x66e5e0)
  guide.visible=false
  scene.add(guide)
  let previous:Display|undefined
  let panoramas:ViewerDrawing[]=[]
  const hintGeometry=new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(new Float32Array(3),3))
  const hintMaterial=new T.PointsMaterial({color:0xffffff,size:12,sizeAttenuation:false,depthTest:false})
  const cursor=new T.Points(hintGeometry,hintMaterial)
  cursor.visible=false;cursor.frustumCulled=false;cursor.renderOrder=10
  scene.add(cursor)
  const render=()=>renderer.render(scene,camera)
  function resize(){
   const w=Math.max(1,element.clientWidth),h=Math.max(1,element.clientHeight),aspect=w/h
   const half=radius*1.12/Math.min(1,aspect)
   camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half
   camera.updateProjectionMatrix();renderer.setSize(w,h);render()
  }
  function frame(kind:'plan'|'orbit'){
   camera.zoom=1
   camera.near=.00001;camera.far=radius*50+100
   const d=radius*2.7
   if(kind==='plan'||data.kind==='raster')camera.position.set(0,-d*.000001,d)
   else camera.position.set(d*.65,-d*.8,d*.55)
   controls.target.set(0,0,0);controls.update();resize()
  }
  function clearMarks(){
   for(const object of [...marksGroup.children]){
    if(object instanceof Line2||object instanceof T.Points){
     object.geometry.dispose();(object.material as T.Material).dispose()
    }
    marksGroup.remove(object)
   }
  }
  function setMarks(vertices:ViewerPoint[],saved:ViewerDrawing[]){
   clearMarks()
   function stroke(points:ViewerPoint[],color:number,active:boolean){
    if(!points.length)return
    const geometry=new T.BufferGeometry().setFromPoints(points.map(p=>new T.Vector3(...p)))
    if(points.length>1){
     const positions=points.flat()
     for(const [width,shade,order] of [[active?7:5,0x101821,3],[active?3.5:2.5,color,4]]){
      const line=new Line2(new LineGeometry().setPositions(positions),new LineMaterial({color:shade,linewidth:width,depthTest:false,depthWrite:false}))
      line.frustumCulled=false;line.renderOrder=order;marksGroup.add(line)
     }
    }
    const outline=new T.Points(geometry,new T.PointsMaterial({color:0x101821,size:active?14:10,sizeAttenuation:false,depthTest:false,depthWrite:false}))
    outline.renderOrder=5;marksGroup.add(outline)
    const dot=new T.Points(geometry.clone(),new T.PointsMaterial({color,size:active?9:6,sizeAttenuation:false,depthTest:false,depthWrite:false}))
    dot.renderOrder=6;marksGroup.add(dot)
   }
   panoramas=saved.filter(d=>d.layer==='PANORAMIQUES'&&d.kind==='point')
   for(const drawing of saved)stroke(drawing.kind==='polygon'?[...drawing.vertices,drawing.vertices[0]]:drawing.vertices,
    panoramas.includes(drawing)?0xc7a3ff:0x68dfcb,panoramas.includes(drawing))
   stroke(vertices,0xffd26e,true)
   render()
  }
  setup.current={frame,setMarks,size:n=>{
   if(nearest instanceof T.Points)(nearest.material as T.PointsMaterial).size=n
   render()
  },picking:enabled=>{
   controls.enableRotate=data.kind==='cloud'
   controls.mouseButtons.RIGHT=enabled&&data.kind==='cloud'?T.MOUSE.ROTATE:T.MOUSE.PAN
   controls.touches.ONE=data.kind==='cloud'?T.TOUCH.ROTATE:T.TOUCH.PAN
   controls.mouseButtons.LEFT=enabled?T.MOUSE.PAN:data.kind==='cloud'?T.MOUSE.ROTATE:T.MOUSE.PAN
   cursor.visible=false
   render()
  },display:next=>{
   const material=nearest.material as T.Material
   material.opacity=next.opacity;material.transparent=next.opacity<1;material.depthWrite=next.opacity===1
   const box=next.clip
   if(data.kind==='cloud'&&nearest instanceof T.Points){
    const geometry=nearest.geometry
    if(!previous||next.color!==previous.color)geometry.setAttribute('color',new T.BufferAttribute(cloudColors(data,next.color),3))
    if(!previous||next.hidden!==previous.hidden||box!==previous.clip){
     if(!box&&!next.hidden.size)geometry.setIndex(null)
     else{
      const indexes=new Uint32Array(data.positions.length/3)
      let count=0
      for(let i=0;i<indexes.length;i++)if(!next.hidden.has(data.classes[i])&&inBox(data.positions[i*3],data.positions[i*3+1],data.positions[i*3+2],box))indexes[count++]=i
      geometry.setIndex(new T.BufferAttribute(indexes.subarray(0,count),1))
     }
    }
   }
   guide.visible=Boolean(box)
   if(box)guide.box.set(new T.Vector3(...box.min),new T.Vector3(...box.max))
   cursor.visible=false;previous=next;render()
  }}
  controls.addEventListener('change',render)
  const pointers=new Set<number>()
  let origin:{id:number;x:number;y:number}|null=null
  const canvas=renderer.domElement
  function down(event:PointerEvent){
   pointers.add(event.pointerId)
   if(pointers.size===1&&event.button===0)origin={id:event.pointerId,x:event.clientX,y:event.clientY}
   else origin=null
  }
  let hover:number|undefined
  function find(x:number,y:number):{point:ViewerPoint;angle:boolean}|null{
   const bounds=canvas.getBoundingClientRect()
   const tolerance=(camera.top-camera.bottom)/camera.zoom/Math.max(1,bounds.height)*8
   hit.params.Points={threshold:tolerance}
   hit.setFromCamera(new T.Vector2((x-bounds.left)/bounds.width*2-1,1-(y-bounds.top)/bounds.height*2),camera)
   let best:T.Intersection|undefined
   for(const entry of hit.intersectObject(nearest))
    if(!best||(entry.distanceToRay??0)<(best.distanceToRay??0))best=entry
   if(!best)return null
   if(data.kind==='cloud'&&best.index!==undefined){
    const i=best.index*3
    const point:ViewerPoint=[data.positions[i],data.positions[i+1],data.positions[i+2]]
    const angle=live.current.snapAngles&&previous&&snapCorner(data,point,tolerance,previous.hidden,previous.clip)
    return angle?{point:angle,angle:true}:{point,angle:false}
   }
   return {point:[best.point.x,best.point.y,0],angle:false}
  }
  function hideCursor(){
   window.clearTimeout(hover)
   delete element.dataset.snap
   if(cursor.visible){cursor.visible=false;render()}
  }
  function move(event:PointerEvent){
   if(origin&&Math.hypot(event.clientX-origin.x,event.clientY-origin.y)>7)origin=null
   hideCursor()
   if(!live.current.picking||pointers.size||event.pointerType==='touch')return
   hover=window.setTimeout(()=>{
    if(!live.current.picking)return
    const point=find(event.clientX,event.clientY)
    if(point){
     hintMaterial.color.set(point.angle?0xffa245:0xffffff)
     hintMaterial.size=point.angle?14:7
     if(point.angle)element.dataset.snap='angle'
     cursor.position.set(...point.point);cursor.visible=true;render()
    }
   },85)
  }
  function end(event:PointerEvent){
   pointers.delete(event.pointerId)
   if(!origin||origin.id!==event.pointerId){origin=null;return}
   origin=null
   if(!live.current.picking){
    const bounds=canvas.getBoundingClientRect()
    for(const pano of panoramas){
     const p=new T.Vector3(...pano.vertices[0]).project(camera)
     if(p.z< -1||p.z>1)continue
     const x=bounds.left+(p.x+1)*bounds.width/2,y=bounds.top+(1-p.y)*bounds.height/2
     if(Math.hypot(x-event.clientX,y-event.clientY)<=13){live.current.onPanorama(pano.id);break}
    }
    return
   }
   const point=find(event.clientX,event.clientY)
   if(point){if(point.angle)element.dataset.snap='angle';live.current.onPick(point.point)}
   else live.current.onError('Aucun point visible à cet endroit. Zoome ou vise un point du nuage.')
  }
  const cancel=(e:PointerEvent)=>{pointers.delete(e.pointerId);origin=null;hideCursor()}
  canvas.addEventListener('pointerdown',down)
  canvas.addEventListener('pointermove',move)
  canvas.addEventListener('pointerup',end)
  canvas.addEventListener('pointercancel',cancel)
  canvas.addEventListener('pointerleave',hideCursor)
  const observer=new ResizeObserver(resize);observer.observe(element)
  frame(data.kind==='cloud'?'orbit':'plan')
  return ()=>{
   setup.current=null;observer.disconnect();controls.dispose();clearMarks()
   canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointermove',move)
   canvas.removeEventListener('pointerup',end);canvas.removeEventListener('pointercancel',cancel)
   canvas.removeEventListener('pointerleave',hideCursor);window.clearTimeout(hover)
   hintGeometry.dispose();hintMaterial.dispose();guide.dispose()
   nearest.geometry.dispose();(nearest.material as T.Material).dispose();texture?.dispose()
   renderer.dispose();renderer.forceContextLoss();canvas.remove()
  }
 },[data])
 useEffect(()=>{setup.current?.frame(view.kind)},[data,view])
 useEffect(()=>{setup.current?.setMarks(marks,drawings)},[data,marks,drawings])
 useEffect(()=>{setup.current?.display(display)},[data,display])
 useEffect(()=>{setup.current?.picking(picking)},[data,picking])
 useEffect(()=>{setup.current?.size(pointSize)},[data,pointSize])
 return <div ref={host} className={'viewer-canvas'+(picking?' viewer-picking':'')}/>
}

function cloudColors(data:CloudData,mode:ViewerColor){
 const values=new Float32Array(data.positions.length),lookup=new Map<number,T.Color>(),color=new T.Color()
 const dz=Math.max(.001,data.bounds.max[2]-data.bounds.min[2])
 let intensityMax=1
 if(mode==='intensity')for(const v of data.intensity)intensityMax=Math.max(intensityMax,v)
 for(let i=0;i<data.positions.length;i+=3){
  if(mode==='class'){
   const code=data.classes[i/3]
   let shade=lookup.get(code)
   if(!shade){shade=new T.Color(colorForClass(code).replace(/(\d+) +([\d.]+)% +([\d.]+)%/, '$1,$2%,$3%'));lookup.set(code,shade)}
   color.copy(shade)
  }else if(mode==='altitude'){
   const z=(data.positions[i+2]+data.origin[2]-data.bounds.min[2])/dz
   color.setHSL(.65*(1-T.MathUtils.clamp(z,0,1)),.9,.55,T.SRGBColorSpace)
  }else if(mode==='intensity'){
   const value=.12+.88*Math.sqrt(data.intensity[i/3]/intensityMax)
   color.setRGB(value,value,value,T.SRGBColorSpace)
  }else if(data.colors)color.setRGB(data.colors[i]/255,data.colors[i+1]/255,data.colors[i+2]/255,T.SRGBColorSpace)
  else color.set(0x5bc7b9)
  color.toArray(values,i)
 }
 return values
}

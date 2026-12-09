import {useEffect,useRef} from 'react'
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import type {ViewerData} from '../lib/viewerTypes'

export type ViewerPoint=[number,number,number]
type Props={data:ViewerData;view:{kind:'plan'|'orbit';revision:number};picking:boolean;marks:ViewerPoint[];pointSize:number;onPick:(p:ViewerPoint)=>void;onError:(message:string)=>void}
type Setup={frame:(kind:'plan'|'orbit')=>void;setMarks:(marks:ViewerPoint[])=>void;size:(n:number)=>void}
export function ViewerCanvas({data,view,picking,marks,pointSize,onPick,onError}:Props){
 const host=useRef<HTMLDivElement>(null)
 const setup=useRef<Setup|null>(null)
 const live=useRef({onPick,onError,picking})
 live.current={onPick,onError,picking}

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
  let pixelSize=2
  const marksGroup=new T.Group()
  scene.add(marksGroup)
  const hit=new T.Raycaster()
  let texture:T.Texture|undefined
  if(data.kind==='cloud'){
   const geometry=new T.BufferGeometry()
   geometry.setAttribute('position',new T.BufferAttribute(data.positions,3))
   if(data.colors)geometry.setAttribute('color',new T.BufferAttribute(data.colors,3,true))
   geometry.computeBoundingSphere()
   radius=Math.max(geometry.boundingSphere?.radius??0,0.25)
   const material=new T.PointsMaterial({color:data.colors?0xffffff:0x5bc7b9,vertexColors:Boolean(data.colors),size:pixelSize,sizeAttenuation:false})
   nearest=new T.Points(geometry,material)
  }else{
   texture=new T.Texture(data.image)
   texture.colorSpace=T.SRGBColorSpace
   texture.needsUpdate=true
   nearest=new T.Mesh(new T.PlaneGeometry(data.width,data.height),new T.MeshBasicMaterial({map:texture,side:T.DoubleSide}))
   radius=Math.max(.25,Math.hypot(data.width,data.height)/2)
  }
  scene.add(nearest)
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
    if(object instanceof T.Line||object instanceof T.Points){
     object.geometry.dispose();(object.material as T.Material).dispose()
    }
    marksGroup.remove(object)
   }
  }
  function setMarks(vertices:ViewerPoint[]){
   clearMarks()
   if(vertices.length){
    const geometry=new T.BufferGeometry().setFromPoints(vertices.map(p=>new T.Vector3(...p)))
    const dot=new T.Points(geometry,new T.PointsMaterial({color:0xffd26e,size:9,sizeAttenuation:false,depthTest:false}))
    dot.renderOrder=4;marksGroup.add(dot)
    if(vertices.length>1){
     const line=new T.Line(geometry.clone(),new T.LineBasicMaterial({color:0xffd26e,depthTest:false}))
     line.renderOrder=3;marksGroup.add(line)
    }
   }
   render()
  }
  setup.current={frame,setMarks,size:n=>{
   pixelSize=n
   if(nearest instanceof T.Points)(nearest.material as T.PointsMaterial).size=pixelSize
   render()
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
  function move(event:PointerEvent){if(origin&&Math.hypot(event.clientX-origin.x,event.clientY-origin.y)>7)origin=null}
  function end(event:PointerEvent){
   pointers.delete(event.pointerId)
   if(!live.current.picking||!origin||origin.id!==event.pointerId){origin=null;return}
   origin=null
   const bounds=canvas.getBoundingClientRect()
   hit.params.Points={threshold:(camera.top-camera.bottom)/camera.zoom/Math.max(1,bounds.height)*8}
   hit.setFromCamera(new T.Vector2((event.clientX-bounds.left)/bounds.width*2-1,1-(event.clientY-bounds.top)/bounds.height*2),camera)
   const results=hit.intersectObject(nearest)
   const match=results[0]
   if(!match){live.current.onError('Aucun point à cet endroit. Zoome ou touche un point du nuage.');return}
   if(data.kind==='cloud'&&match.index!==undefined){
    const i=match.index*3
    live.current.onPick([data.positions[i],data.positions[i+1],data.positions[i+2]])
   }else live.current.onPick([match.point.x,match.point.y,0])
  }
  const cancel=(e:PointerEvent)=>{pointers.delete(e.pointerId);origin=null}
  canvas.addEventListener('pointerdown',down)
  canvas.addEventListener('pointermove',move)
  canvas.addEventListener('pointerup',end)
  canvas.addEventListener('pointercancel',cancel)
  const observer=new ResizeObserver(resize);observer.observe(element)
  frame(data.kind==='cloud'?'orbit':'plan')
  return ()=>{
   setup.current=null;observer.disconnect();controls.dispose();clearMarks()
   canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointermove',move)
   canvas.removeEventListener('pointerup',end);canvas.removeEventListener('pointercancel',cancel)
   nearest.geometry.dispose();(nearest.material as T.Material).dispose();texture?.dispose()
   renderer.dispose();renderer.forceContextLoss();canvas.remove()
  }
 },[data])
 useEffect(()=>{setup.current?.frame(view.kind)},[data,view])
 useEffect(()=>{setup.current?.setMarks(marks)},[data,marks])
 useEffect(()=>{setup.current?.size(pointSize)},[data,pointSize])
 return <div ref={host} className={'viewer-canvas'+(picking?' viewer-picking':'')}/>
}

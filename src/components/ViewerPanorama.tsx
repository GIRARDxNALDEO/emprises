import {useEffect,useRef,useState} from 'react'
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'

export function ViewerPanorama({file,onClose}:{file:File;onClose:()=>void}){
 const host=useRef<HTMLDivElement>(null)
 const [error,setError]=useState('')
 useEffect(()=>{
  if(!host.current)return
  const root=host.current
  root.scrollIntoView({block:'nearest'})
  let renderer:T.WebGLRenderer
  try{renderer=new T.WebGLRenderer({antialias:true})}catch{setError('WebGL est nécessaire pour afficher le panoramique.');return}
  let alive=true,bitmap:ImageBitmap|undefined
  const camera=new T.PerspectiveCamera(70,1,.01,100)
  camera.position.set(.001,0,0)
  const scene=new T.Scene()
  scene.background=new T.Color('#081721')
  const geometry=new T.SphereGeometry(30,48,32).scale(-1,1,1)
  const material=new T.MeshBasicMaterial()
  scene.add(new T.Mesh(geometry,material))
  const canvas=renderer.domElement
  canvas.setAttribute('aria-label','Image panoramique à 360 degrés')
  canvas.style.touchAction='none'
  root.appendChild(canvas)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5))
  const orbit=new OrbitControls(camera,canvas)
  orbit.enablePan=false;orbit.enableZoom=false;orbit.rotateSpeed=-.4
  const render=()=>renderer.render(scene,camera)
  const resize=()=>{
   const w=Math.max(1,root.clientWidth),h=Math.max(1,root.clientHeight)
   camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);render()
  }
  orbit.addEventListener('change',render)
  function wheel(e:WheelEvent){
   e.preventDefault();camera.fov=T.MathUtils.clamp(camera.fov+Math.sign(e.deltaY)*5,32,100)
   camera.updateProjectionMatrix();render()
  }
  canvas.addEventListener('wheel',wheel,{passive:false})
  const observer=new ResizeObserver(resize);observer.observe(root)
  void (async()=>{
   try{
    const img=await createImageBitmap(file,{imageOrientation:'flipY'})
    if(!alive){img.close();return}
    if(Math.abs(img.width/img.height-2)>.12){img.close();throw Error('Choisis un panoramique équirectangulaire au format 2:1.')}
    const limit=Math.min(renderer.capabilities.maxTextureSize,4096)
    if(img.width>limit){
     try{bitmap=await createImageBitmap(img,{resizeWidth:limit,resizeHeight:Math.round(limit*img.height/img.width)})}finally{img.close()}
     if(!alive){bitmap?.close();return}
    }else bitmap=img
    const map=new T.Texture(bitmap)
    map.colorSpace=T.SRGBColorSpace;map.needsUpdate=true
    material.map=map;material.needsUpdate=true
    resize()
   }catch(e){if(alive)setError(e instanceof Error?e.message:'Impossible de lire ce panoramique.')}
  })()
  return ()=>{
   alive=false;canvas.removeEventListener('wheel',wheel);observer.disconnect();orbit.dispose()
   geometry.dispose();material.map?.dispose();material.dispose();bitmap?.close();renderer.dispose();renderer.forceContextLoss();canvas.remove()
  }
 },[file])
 return <section className="viewer-pano" aria-label="Panoramique 360">
  <header className="viewer-toolbar"><strong>{file.name}</strong><button className="ghost" type="button" onClick={onClose}>Fermer le panoramique</button></header>
  {error&&<p role="alert" className="viewer-alert">{error}</p>}
  <div ref={host} className="viewer-canvas"/>
 </section>
}

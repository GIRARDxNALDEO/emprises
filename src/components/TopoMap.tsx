import {useEffect,useRef} from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {fixedAnchorScale,type TopoCoding} from '../lib/topoCodes'
import {pointLabel,waterSurface} from '../lib/topoBathymetry'
import {hasGeometry,topoObjects} from '../lib/topoObjects'
import type {TopoPoint} from '../lib/topoOffline'
import type {GnssFix} from '../lib/topoNmea'
import type {TopoLayer,StakeTarget} from '../lib/topoLayers'
import type {TopoPhoto} from '../lib/topoPhoto'

const osm='https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
const ign='https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg'
const satellite='https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
const layerColors=['#ffbf3f','#29ced7','#bb8ffc','#ee796e','#71d786']
export type TopoBase='plan'|'ortho'|'satellite'|'none'
const start:[number,number]=[44.41,4.2]

export function drawTopoSymbol(canvas:HTMLCanvasElement,coding:TopoCoding,preview=false){
 const context=canvas.getContext('2d')
 if(!context)return
 const size=canvas.width,center=size/2
 const {shape,color,geometry}=coding.definition
 const fallback:Record<typeof geometry,{points:[number,number][];closed?:boolean}[]>={
  point:[],pair:[{points:[[-.45,-.2],[.45,.2]]}],line:[{points:[[-.5,-.35],[-.12,.31],[.49,.12]]}],
  polygon:[{points:[[-.49,-.29],[.3,-.4],[.48,.18],[.02,.47],[-.44,.2]],closed:true}]
 }
 const paths=shape?.paths??(preview?fallback[geometry]:[])
 const extent=Math.max(.5,...paths.flatMap(p=>p.points.map(([x,y])=>Math.hypot(x,y))))
 const scale=Math.min(size*.40,size*.20*fixedAnchorScale(coding))/extent
 context.clearRect(0,0,size,size)
 context.save()
 context.translate(center,center)
 context.rotate(-coding.rotation*Math.PI/180)
 context.lineJoin='round'
 context.lineCap='round'
 for(const path of paths){
  context.beginPath()
  path.points.forEach(([x,y],i)=>i?context.lineTo(x*scale,-y*scale):context.moveTo(x*scale,-y*scale))
  if(path.closed)context.closePath()
  context.strokeStyle='#14232b'
  context.lineWidth=size*.085
  context.stroke()
  context.strokeStyle=color
  context.lineWidth=size*.045
  context.stroke()
 }
 context.restore()
 context.beginPath()
 context.arc(center,center,size*.044,0,Math.PI*2)
 context.strokeStyle='#14232b'
 context.lineWidth=size*.045
 context.stroke()
 context.fillStyle='#fff'
 context.fill()
}

export function TopoMap({points,fix,valid,base,projectId,openGroup,recenter,onPoint,overlays,photos,onPhoto,target,annotationPoints,showMat,showAlti}:{
 points:TopoPoint[];fix:GnssFix|null;valid:boolean;base:TopoBase;projectId:string
 openGroup:string|undefined;recenter:number;onPoint:(point:TopoPoint)=>void
 annotationPoints:TopoPoint[];showMat:boolean;showAlti:boolean
 overlays:TopoLayer[];photos:TopoPhoto[];onPhoto:(photo:TopoPhoto)=>void;target:StakeTarget|null
}){
 const host=useRef<HTMLDivElement>(null)
 const map=useRef<L.Map|null>(null)
 const pointsLayer=useRef<L.LayerGroup|null>(null)
 const positionLayer=useRef<L.LayerGroup|null>(null)
 const overlaysLayer=useRef<L.FeatureGroup|null>(null)
 const photoLayer=useRef<L.LayerGroup|null>(null)
 const stakeLayer=useRef<L.LayerGroup|null>(null)
 const noteLayer=useRef<L.LayerGroup|null>(null)
 const onPhotoRef=useRef(onPhoto)
 onPhotoRef.current=onPhoto
 const onPointRef=useRef(onPoint)
 const view=useRef<{center:L.LatLng;zoom:number}|null>(null)
 const centered=useRef('')
 const handledRecenter=useRef(0)
 onPointRef.current=onPoint

 useEffect(()=>{
  if(!host.current)return
  const m=L.map(host.current,{zoomControl:false}).setView(view.current?.center??start,view.current?.zoom??14)
  L.control.zoom({position:'topright'}).addTo(m)
  L.control.scale({position:'bottomleft',imperial:false}).addTo(m)
  map.current=m
  overlaysLayer.current=L.featureGroup().addTo(m)
  photoLayer.current=L.layerGroup().addTo(m)
  stakeLayer.current=L.layerGroup().addTo(m)
  pointsLayer.current=L.layerGroup().addTo(m)
  noteLayer.current=L.layerGroup().addTo(m)
  positionLayer.current=L.layerGroup().addTo(m)
  const observer=new ResizeObserver(()=>m.invalidateSize({pan:false}))
  observer.observe(host.current)
  return ()=>{
   view.current={center:m.getCenter(),zoom:m.getZoom()}
   observer.disconnect()
   m.remove()
   map.current=null
   pointsLayer.current=null
   positionLayer.current=null
   noteLayer.current=null
   overlaysLayer.current=null;photoLayer.current=null;stakeLayer.current=null
  }
 },[])
 useEffect(()=>{
  const m=map.current
  if(!m||base==='none')return
  const layer=base==='ortho'
   ?L.tileLayer(ign,{attribution:'© IGN Géoplateforme',maxNativeZoom:19,maxZoom:22})
   :base==='satellite'?L.tileLayer(satellite,{attribution:'© Esri, Maxar, Earthstar Geographics',maxNativeZoom:19,maxZoom:22})
   :L.tileLayer(osm,{attribution:'© OpenStreetMap',maxNativeZoom:19,maxZoom:22})
  layer.addTo(m)
  return ()=>{layer.remove()}
 },[base])

 useEffect(()=>{
  const layer=overlaysLayer.current,m=map.current
  if(!layer||!m)return
  layer.clearLayers()
  overlays.forEach((overlay,i)=>{
   const color=layerColors[i%layerColors.length]
   L.geoJSON(overlay.data,{interactive:false,style:{color,weight:2,fillOpacity:.12},pointToLayer:(_,p)=>L.circleMarker(p,{radius:4,color,weight:2,fillOpacity:.5,interactive:false})}).addTo(layer)
  })
  const bounds=layer.getBounds()
  if(centered.current!==projectId&&bounds.isValid()){
   m.fitBounds(bounds,{maxZoom:19,padding:[36,36]})
   centered.current=projectId
  }
 },[overlays,projectId])
 useEffect(()=>{
  const layer=photoLayer.current
  if(!layer)return
  layer.clearLayers()
  for(const photo of photos){
   const icon=document.createElement('span')
   icon.className='topo-photo-pin'
   icon.textContent=photo.heading===null?'●':'↑'
   if(photo.heading!==null)icon.style.transform='rotate('+photo.heading+'deg)'
   L.marker([photo.lat,photo.lon],{title:photo.filename,icon:L.divIcon({html:icon,className:'topo-photo-marker',iconSize:[30,30],iconAnchor:[15,15]})})
    .on('click',()=>onPhotoRef.current(photo)).addTo(layer)
  }
 },[photos])
 useEffect(()=>{
  const layer=stakeLayer.current,m=map.current
  if(!layer||!m)return
  layer.clearLayers()
  if(!target)return
  const p:L.LatLngTuple=[target.lat,target.lon]
  L.circleMarker(p,{radius:12,color:'#ffca54',weight:3,fillOpacity:.12,interactive:false}).addTo(layer)
  L.circleMarker(p,{radius:3,color:'#ffca54',fillOpacity:1,interactive:false}).addTo(layer)
  m.setView(p,Math.max(m.getZoom(),18))
 },[target])
 useEffect(()=>{
  const layer=stakeLayer.current
  if(!layer||!target||!fix)return
  const line=L.polyline([[fix.lat,fix.lon],[target.lat,target.lon]],{color:'#ffca54',weight:3,dashArray:'6 5',interactive:false}).addTo(layer)
  return ()=>{line.remove()}
 },[target,fix])

 useEffect(()=>{
  const layer=noteLayer.current
  if(!layer)return
  layer.clearLayers()
  if(!showMat&&!showAlti)return
  for(const p of annotationPoints){
   const lines:string[]=[]
   if(showMat)lines.push(pointLabel(p))
   const altitude=p.z_orthometric_m??p.z_ellipsoid_m
   if(showAlti&&altitude!==null){
    const ref=p.z_orthometric_m===null?'h ': ''
    lines.push(ref+altitude.toFixed(3))
    const water=waterSurface(p)
    const surface=water?.ngf??water?.ellipsoid
    if(surface!=null)lines.push('Eau '+ref+surface.toFixed(3))
   }
   if(!lines.length)continue
   const label=document.createElement('span')
   label.textContent=lines.join('\n')
   L.marker([p.lat,p.lon],{interactive:false,keyboard:false,zIndexOffset:200,
    icon:L.divIcon({html:label,className:'topo-map-note',iconSize:[1,1],iconAnchor:[-12,7]})}).addTo(layer)
  }
 },[annotationPoints,showMat,showAlti])

 useEffect(()=>{
  const layer=pointsLayer.current,m=map.current
  if(!layer||!m)return
  layer.clearLayers()
  for(const object of topoObjects(points)){
   const {coding,points:vertices}=object
   const {definition:{code,geometry,label,color}}=coding
   const ll=vertices.map(p=>L.latLng(p.lat,p.lon))
   if(geometry!=='point'&&ll.length>=2){
    const complete=hasGeometry(object)
    const active=vertices[0].group_id===openGroup
    const style={color,weight:4,opacity:.95,fillOpacity:.22,dashArray:active||!complete?'6 6':undefined}
    let feature:L.Path
    if(complete&&geometry==='pair'&&code==='TEL_CHB'){
     feature=L.rectangle(L.latLngBounds(ll),style).addTo(layer)
    }else if(complete&&geometry==='polygon'){
     feature=L.polygon(ll,style).addTo(layer)
    }else{
     feature=L.polyline(ll,style).addTo(layer)
    }
    const tooltip=document.createElement('span')
    tooltip.textContent=code==='MUR_LARG'&&complete?`${label} · ${m.distance(ll[0],ll[1]).toFixed(2)} m`:label
    feature.bindTooltip(tooltip,{sticky:true})
   }
   vertices.forEach((point,i)=>{
    const tip=document.createElement('span')
    tip.textContent=point.code+' · '+label+(coding.dn?' · DN '+coding.dn:'')+(point.vertex_no?' · #'+point.vertex_no:'')
    const options={title:tip.textContent,alt:tip.textContent}
    const canvas=document.createElement('canvas')
    canvas.width=96;canvas.height=96
    drawTopoSymbol(canvas,coding)
    const marker=L.marker(ll[i],{...options,icon:L.divIcon({
     html:canvas,className:'topo-map-marker',iconSize:[40,40],iconAnchor:[20,20]
    })})
    marker.bindTooltip(tip).on('click',()=>onPointRef.current(point)).addTo(layer)
   })
  }
  if(centered.current!==projectId&&points.length){
   m.fitBounds(L.latLngBounds(points.map(p=>[p.lat,p.lon])).pad(.2),{maxZoom:19,padding:[42,42]})
   centered.current=projectId
  }
 },[points,projectId,openGroup])

 useEffect(()=>{
  const layer=positionLayer.current
  if(!layer)return
  layer.clearLayers()
  if(!fix)return
  const pos:[number,number]=[fix.lat,fix.lon],color=valid?'#00ab7a':'#d4822a'
  if(fix.h_accuracy_m&&fix.h_accuracy_m>0&&Number.isFinite(fix.h_accuracy_m)){
   L.circle(pos,{radius:fix.h_accuracy_m,color,weight:1,fillOpacity:.17,interactive:false}).addTo(layer)
  }
  L.circleMarker(pos,{radius:8,color:'#fff',weight:2,fillColor:color,fillOpacity:1,interactive:false}).addTo(layer)
 },[fix,valid])

 useEffect(()=>{
  if(handledRecenter.current===recenter||!map.current)return
  handledRecenter.current=recenter
  if(fix)map.current.setView([fix.lat,fix.lon],Math.max(map.current.getZoom(),19))
  else if(points.length)map.current.fitBounds(L.latLngBounds(points.map(p=>[p.lat,p.lon])).pad(.2),{maxZoom:19,padding:[42,42]})
  else {const bounds=overlaysLayer.current?.getBounds();if(bounds?.isValid())map.current.fitBounds(bounds,{maxZoom:19,padding:[36,36]})}
 },[recenter,fix,points])
 return <div ref={host} className={'topo-map'+(base==='none'?' topo-map-cad':'')} aria-label="Carte des levés topographiques"/>
}

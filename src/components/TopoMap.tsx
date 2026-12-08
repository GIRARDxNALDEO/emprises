import {useEffect,useRef} from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {fixedAnchorScale,type TopoCoding} from '../lib/topoCodes'
import {hasGeometry,topoObjects} from '../lib/topoObjects'
import type {TopoPoint} from '../lib/topoOffline'
import type {GnssFix} from '../lib/topoNmea'

const osm='https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
const ign='https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg'
const start:[number,number]=[44.41,4.2]

export function drawTopoSymbol(canvas:HTMLCanvasElement,coding:TopoCoding){
 const context=canvas.getContext('2d')
 if(!context)return
 const size=canvas.width,center=size/2
 const {shape,color}=coding.definition
 const extent=Math.max(.5,...(shape?.paths.flatMap(p=>p.points.map(([x,y])=>Math.hypot(x,y)))??[]))
 const scale=Math.min(size*.40,size*.20*fixedAnchorScale(coding))/extent
 context.clearRect(0,0,size,size)
 context.save()
 context.translate(center,center)
 context.rotate(-coding.rotation*Math.PI/180)
 context.lineJoin='round'
 context.lineCap='round'
 for(const path of shape?.paths??[]){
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

export function TopoMap({points,fix,valid,base,projectId,openGroup,recenter,onPoint}:{
 points:TopoPoint[];fix:GnssFix|null;valid:boolean;base:'plan'|'ortho';projectId:string
 openGroup:string|undefined;recenter:number;onPoint:(point:TopoPoint)=>void
}){
 const host=useRef<HTMLDivElement>(null)
 const map=useRef<L.Map|null>(null)
 const pointsLayer=useRef<L.LayerGroup|null>(null)
 const positionLayer=useRef<L.LayerGroup|null>(null)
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
  pointsLayer.current=L.layerGroup().addTo(m)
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
  }
 },[])
 useEffect(()=>{
  const m=map.current
  if(!m)return
  const layer=base==='ortho'
   ?L.tileLayer(ign,{attribution:'© IGN Géoplateforme',maxNativeZoom:19,maxZoom:22})
   :L.tileLayer(osm,{attribution:'© OpenStreetMap',maxNativeZoom:19,maxZoom:22})
  layer.addTo(m)
  return ()=>{layer.remove()}
 },[base])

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
 },[recenter,fix,points])
 return <div ref={host} className="topo-map" aria-label="Carte des levés topographiques"/>
}

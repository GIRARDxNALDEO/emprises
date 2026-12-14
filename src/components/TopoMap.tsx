import {topoPlanNotes} from '../lib/topoPlanNotes'
import type {HorizontalCrs} from '../lib/topoGeodesy'
import {referenceStyle} from '../lib/topoLayerStyle'
import {useEffect,useRef} from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {fixedAnchorScale,type TopoCoding} from '../lib/topoCodes'
import {pointLabel,waterSurface} from '../lib/topoBathymetry'
import {hasGeometry,orientPair,topoObjects} from '../lib/topoObjects'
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

export function drawTopoSymbol(canvas:HTMLCanvasElement,coding:TopoCoding,preview=false,collected=0){
 const context=canvas.getContext('2d')
 if(!context)return
 const size=canvas.width,center=size/2
 const {code,shape,color,geometry}=coding.definition
 const fallback:Record<typeof geometry,{points:[number,number][];closed?:boolean}[]>={
  point:[],pair:[{points:[[-.45,-.2],[.45,.2]]}],line:[{points:[[-.5,-.35],[-.12,.31],[.49,.12]]}],
  polygon:[{points:[[-.49,-.29],[.3,-.4],[.48,.18],[.02,.47],[-.44,.2]],closed:true}]
 }
 const chamber:typeof fallback.pair=[{points:[[-.5,-.3],[.5,-.3],[.5,.3],[-.5,.3]],closed:true},{points:[[-.5,0],[.5,0]]}]
 const paths=shape?.paths??(preview?(code==='TEL_CHB'?chamber:fallback[geometry]):[])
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
 if(preview&&geometry==='pair'){
  const anchors=shape?.anchors??(code==='TEL_CHB'?[[-.5,-.3],[.5,.3]]:fallback.pair[0].points)
  anchors.forEach(([x,y],i)=>{
   context.beginPath();context.arc(x*scale,-y*scale,size*.073,0,Math.PI*2)
   context.fillStyle=i<collected?'#45d997':i===collected?'#ffc558':'#b2c4cd';context.fill()
   context.fillStyle='#102330';context.font='bold '+size*.095+'px sans-serif';context.textAlign='center';context.textBaseline='middle'
   context.fillText(String(i+1),x*scale,-y*scale)
  })
 }
 context.restore()
 if(geometry==='pair'&&preview)return
 context.beginPath()
 context.arc(center,center,size*.044,0,Math.PI*2)
 context.strokeStyle='#14232b'
 context.lineWidth=size*.045
 context.stroke()
 context.fillStyle='#fff'
 context.fill()
}

export function TopoMap({points,fix,fallback,valid,base,opacity,projectId,openGroup,recenter,focusedPoint,onPoint,overlays,photos,onPhoto,focusedPhoto,selectedPhotoId,target,annotationPoints,showMat,showAlti,planCrs,showPlanNotes}:{
 points:TopoPoint[];fix:GnssFix|null;fallback:GnssFix|null;valid:boolean;base:TopoBase;opacity:number;projectId:string
 openGroup:string|undefined;recenter:number;focusedPoint?:TopoPoint|null;onPoint:(point:TopoPoint,nearby:TopoPoint[])=>void
 annotationPoints:TopoPoint[];showMat:boolean;showAlti:boolean;planCrs:HorizontalCrs;showPlanNotes:boolean
 overlays:TopoLayer[];photos:TopoPhoto[];onPhoto:(photo:TopoPhoto,neighbors:TopoPhoto[])=>void
 focusedPhoto?:TopoPhoto|null;selectedPhotoId?:string;target:StakeTarget|null
}){
 const host=useRef<HTMLDivElement>(null)
 const map=useRef<L.Map|null>(null)
 const tiles=useRef<L.TileLayer|null>(null)
 const pointsLayer=useRef<L.LayerGroup|null>(null)
 const positionLayer=useRef<L.LayerGroup|null>(null)
 const positionDot=useRef<L.CircleMarker|null>(null)
 const positionAccuracy=useRef<L.Circle|null>(null)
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
   positionDot.current=null
   positionAccuracy.current=null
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
  tiles.current=layer
  layer.addTo(m)
  return ()=>{layer.remove();tiles.current=null}
 },[base])
 useEffect(()=>{tiles.current?.setOpacity(opacity)},[base,opacity])

 useEffect(()=>{
  const layer=overlaysLayer.current,m=map.current
  if(!layer||!m)return
  layer.clearLayers()
  overlays.forEach((overlay,i)=>{
   const style=overlay.style??referenceStyle(layerColors[i%layerColors.length])
   const {stroke:color,fill:fillColor,weight,opacity,fillOpacity,radius,marker,dash}=style
   const vectors={color,fillColor,weight,opacity,fillOpacity,dashArray:dash?'6 5':undefined}
   L.geoJSON(overlay.data,{interactive:false,style:vectors,pointToLayer:(_,p)=>{
    if(marker==='circle')return L.circleMarker(p,{...vectors,radius,interactive:false})
    const ns='http://www.w3.org/2000/svg'
    const symbol=document.createElementNS(ns,'svg')
    const polygon=document.createElementNS(ns,'polygon')
    const size=radius*2+weight
    symbol.setAttribute('viewBox','0 0 '+size+' '+size)
    symbol.setAttribute('width',String(size));symbol.setAttribute('height',String(size))
    const offset=weight/2, edge=size-offset
    const coordinates=marker==='square'?[[offset,offset],[edge,offset],[edge,edge],[offset,edge]]:
     marker==='triangle'?[[size/2,offset],[edge,edge],[offset,edge]]:[[size/2,offset],[edge,size/2],[size/2,edge],[offset,size/2]]
    polygon.setAttribute('points',coordinates.map(pair=>pair.join(',')).join(' '))
    polygon.setAttribute('fill',fillColor);polygon.setAttribute('fill-opacity',String(fillOpacity))
    polygon.setAttribute('stroke',color);polygon.setAttribute('stroke-opacity',String(opacity));polygon.setAttribute('stroke-width',String(weight))
    if(dash)polygon.setAttribute('stroke-dasharray','6 5')
    symbol.append(polygon)
    const icon=document.createElement('span')
    icon.append(symbol)
    return L.marker(p,{interactive:false,keyboard:false,icon:L.divIcon({html:icon,className:'topo-reference-icon',iconSize:[size,size]})})
   }}).addTo(layer)
  })
  const bounds=layer.getBounds()
  if(centered.current!==projectId&&bounds.isValid()){
   m.fitBounds(bounds,{maxZoom:19,padding:[36,36]})
   centered.current=projectId
  }
 },[overlays,projectId])
 useEffect(()=>{
  const layer=photoLayer.current,m=map.current
  if(!layer||!m)return
  layer.clearLayers()
  for(const photo of photos){
   const icon=document.createElement('span')
   icon.className='topo-photo-pin'
   if(photo.heading!==null){
    const direction=document.createElement('span')
    direction.className='topo-photo-bearing'
    direction.style.transform='rotate('+photo.heading+'deg)'
    icon.append(direction)
   }
   const lens=document.createElement('span')
   lens.className='topo-photo-camera'
   icon.append(lens)
   const selected=photo.id===selectedPhotoId
   L.marker([photo.lat,photo.lon],{title:photo.filename,alt:'Photo terrain · '+photo.filename,zIndexOffset:selected?1100:350,
    icon:L.divIcon({html:icon,className:'topo-photo-marker'+(selected?' is-selected':''),iconSize:[34,34],iconAnchor:[17,17]})})
    .on('click',()=>{
     const anchor=m.latLngToContainerPoint([photo.lat,photo.lon])
     const neighbors=photos.filter(candidate=>m.latLngToContainerPoint([candidate.lat,candidate.lon]).distanceTo(anchor)<=34)
     onPhotoRef.current(photo,neighbors)
    }).addTo(layer)
  }
 },[photos,selectedPhotoId])
 useEffect(()=>{
  const m=map.current
  if(!m||!photos.length||points.length||overlays.length||centered.current===projectId)return
  m.fitBounds(L.latLngBounds(photos.map(photo=>[photo.lat,photo.lon])).pad(.2),{maxZoom:19,padding:[42,42]})
  centered.current=projectId
 },[photos,points.length,overlays.length,projectId])
 useEffect(()=>{
  if(!focusedPhoto||focusedPhoto.affaire_id!==projectId||!map.current)return
  const m=map.current
  const frame=requestAnimationFrame(()=>{
   m.invalidateSize({pan:false})
   m.setView([focusedPhoto.lat,focusedPhoto.lon],Math.max(m.getZoom(),19))
  })
  return ()=>cancelAnimationFrame(frame)
 },[focusedPhoto,projectId])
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
  const m=map.current
  if(!m||!showPlanNotes)return
  const notes=topoPlanNotes(annotationPoints,planCrs)
  const layer=L.layerGroup().addTo(m)
  function draw(){
   layer.clearLayers()
   if(!m||m.getZoom()<17)return
   const occupied=new Set<string>()
   notes.forEach(({anchor,title,color,lines,inline})=>{
    const location=L.latLng(anchor.lat,anchor.lon),pixel=m.latLngToLayerPoint(location)
    if(!m.getBounds().contains(location))return
    const cell=Math.floor(pixel.x/108)+':'+Math.floor(pixel.y/74)
    if(occupied.has(cell))return
    occupied.add(cell)
    const element=document.createElement('span')
    element.className='topo-plan-note'+(inline?' topo-plan-area':'')
    element.style.setProperty('--topo-note-color',color)
    const heading=document.createElement('strong');heading.textContent=title
    const body=document.createElement('span');body.textContent=lines.join('\n')
    element.append(heading,body)
    L.marker(location,{interactive:false,keyboard:false,zIndexOffset:100,icon:L.divIcon({
     html:element,className:'topo-plan-note-icon',iconSize:[1,1],iconAnchor:inline?[0,0]:[-20,36],
    })}).addTo(layer)
   })
  }
  draw()
  m.on('zoomend moveend',draw)
  return ()=>{m.off('zoomend moveend',draw);layer.remove()}
 },[annotationPoints,planCrs,showPlanNotes])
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
    const a=ll[0],b=ll[1]
    const oriented=complete&&geometry==='pair'?orientPair(coding,{x:a.lng*Math.cos(a.lat*Math.PI/180),y:a.lat},{x:b.lng*Math.cos(a.lat*Math.PI/180),y:b.lat}):null
    if(oriented?.length){
     const paths=oriented.map(path=>[...path.points,...(path.closed?[path.points[0]]:[])].map(({x,y}):L.LatLngTuple=>[y,x/Math.cos(a.lat*Math.PI/180)]))
     feature=L.polyline(paths,style).addTo(layer)
    }else if(complete&&geometry==='pair'&&code==='TEL_CHB'){
     const middle=(a.lat+b.lat)/2
     L.polyline([[middle,a.lng],[middle,b.lng]],{...style,weight:2,interactive:false}).addTo(layer)
     feature=L.rectangle(L.latLngBounds(ll),style).addTo(layer)
    }else if(complete&&geometry==='polygon'){
     feature=L.polygon(ll,style).addTo(layer)
     const element=feature.getElement()
     if(code==='MUR_EMPR'&&element){
      const ns='http://www.w3.org/2000/svg'
      const pattern=document.createElementNS(ns,'pattern')
      pattern.id='topo-hatch-'+vertices[0].id
      for(const [name,value] of Object.entries({width:'9',height:'9',patternUnits:'userSpaceOnUse',patternTransform:'rotate(45)'}))pattern.setAttribute(name,value)
      const line=document.createElementNS(ns,'line')
      line.setAttribute('y2','9');line.setAttribute('stroke',color);line.setAttribute('stroke-width','2')
      pattern.append(line);element.parentNode?.appendChild(pattern)
      element.setAttribute('fill','url(#'+pattern.id+')');element.setAttribute('fill-opacity','.85')
      feature.on('remove',()=>pattern.remove())
     }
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
    marker.bindTooltip(tip).on('click',()=>{
     const anchor=m.latLngToContainerPoint(ll[i])
     const nearby=points.filter(candidate=>candidate.id!==point.id)
      .map(candidate=>({candidate,distance:m.latLngToContainerPoint([candidate.lat,candidate.lon]).distanceTo(anchor)}))
      .filter(({distance})=>distance<=24)
      .sort((a,b)=>a.distance-b.distance||b.candidate.captured_at.localeCompare(a.candidate.captured_at))
      .map(({candidate})=>candidate)
     onPointRef.current(point,[point,...nearby])
    }).addTo(layer)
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
  const visible=fix??fallback
  if(!visible){
   layer.clearLayers()
   positionDot.current=null
   positionAccuracy.current=null
   return
  }
  const pos:[number,number]=[visible.lat,visible.lon],color=valid?'#00ab7a':'#d4822a'
  const accuracy=visible.h_accuracy_m
  if(accuracy&&accuracy>0&&Number.isFinite(accuracy)){
   if(positionAccuracy.current)positionAccuracy.current.setLatLng(pos).setRadius(accuracy).setStyle({color})
   else positionAccuracy.current=L.circle(pos,{radius:accuracy,color,weight:1,fillOpacity:.17,interactive:false}).addTo(layer).bringToBack()
  }else if(positionAccuracy.current){
   layer.removeLayer(positionAccuracy.current)
   positionAccuracy.current=null
  }
  if(positionDot.current)positionDot.current.setLatLng(pos).setStyle({fillColor:color})
  else positionDot.current=L.circleMarker(pos,{radius:8,color:'#fff',weight:2,fillColor:color,fillOpacity:1,interactive:false}).addTo(layer)
 },[fix,fallback,valid])

 useEffect(()=>{
  if(handledRecenter.current===recenter||!map.current)return
  handledRecenter.current=recenter
  const visible=fix??fallback
  if(visible)map.current.setView([visible.lat,visible.lon],Math.max(map.current.getZoom(),19))
  else if(points.length||photos.length)map.current.fitBounds(L.latLngBounds([...points,...photos].map(p=>[p.lat,p.lon])).pad(.2),{maxZoom:19,padding:[42,42]})
  else {const bounds=overlaysLayer.current?.getBounds();if(bounds?.isValid())map.current.fitBounds(bounds,{maxZoom:19,padding:[36,36]})}
 },[recenter,fix,fallback,points,photos])
 useEffect(()=>{
  if(!focusedPoint||!map.current)return
  const m=map.current
  m.invalidateSize()
  m.setView([focusedPoint.lat,focusedPoint.lon],Math.max(m.getZoom(),19))
 },[focusedPoint])
 return <div ref={host} className={'topo-map'+(base==='none'?' topo-map-cad':'')} aria-label="Carte des levés topographiques"/>
}

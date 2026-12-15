import {useEffect,useRef,useState} from 'react'
import L from 'leaflet'
import {Layers3,PenLine,Upload,ChevronDown,RotateCcw,LocateFixed} from 'lucide-react'
import 'leaflet/dist/leaflet.css'
import type {ZoneJson} from '../lib/exports'
import {supabase} from '../lib/supabase'
import {parseKml} from '../lib/importKml'
const tileOptions={tileSize:256,maxZoom:19,updateWhenZooming:true}
const ignTile=(layer:string,matrix:string,format='image/png')=>
 `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=normal&TILEMATRIXSET=${matrix}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=${format}`
type Props={affaireId:string,zones:ZoneJson[],onSaved:()=>void,canEdit:boolean,altitudeAgl?:number|null,focusRequest?:{affaireId:string;zoneId:string}|null,onFocusHandled?:()=>void}
export function ZoneMap({affaireId,zones,onSaved,canEdit,altitudeAgl=null,focusRequest,onFocusHandled}:Props){
 const host=useRef<HTMLDivElement|null>(null)
 const layerMenu=useRef<HTMLDetailsElement|null>(null)
 const map=useRef<L.Map|null>(null)
 const drawing=useRef<L.LatLng[]>([])
 const draft=useRef<L.Polyline|L.Polygon|null>(null)
 const vertexLayer=useRef<L.LayerGroup|null>(null)
 const liveLine=useRef<L.Polyline|null>(null)
 const searchMarker=useRef<L.CircleMarker|null>(null)
 const initialFit=useRef(false)
 const handledFocus=useRef<Props['focusRequest']>(null)
 const locationWatch=useRef<number|null>(null)
 const positionMark=useRef<L.CircleMarker|null>(null)
 const positionAccuracy=useRef<L.Circle|null>(null)
 const [locating,setLocating]=useState(false)
 const [locationStatus,setLocationStatus]=useState('')
 const group=useRef<L.FeatureGroup|null>(null)
 const editLayer=useRef<L.LayerGroup|null>(null)
 const bufferLayer=useRef<L.LayerGroup|null>(null)
 const restrictionLayer=useRef<L.TileLayer|null>(null)
 const rteLayer=useRef<L.TileLayer.WMS|null>(null)
 const baseLayer=useRef<L.TileLayer|null>(null)
 const [showParcels,setShowParcels]=useState(false)
 const [parcelsError,setParcelsError]=useState(false)
 const [showRestrictions,setShowRestrictions]=useState(false)
 const [showRte,setShowRte]=useState(false)
 const [rteError,setRteError]=useState(false)
 const [restrictionsOpacity,setRestrictionsOpacity]=useState(70)
 const [restrictionsError,setRestrictionsError]=useState(false)
 const [drawingMode,setDrawingMode]=useState(false)
 const [geometryMode,setGeometryMode]=useState<'Polygon'|'LineString'>('Polygon')
 const geometryModeRef=useRef<'Polygon'|'LineString'>('Polygon')
 const [corridorHalfWidth,setCorridorHalfWidth]=useState(10)
 const [points,setPoints]=useState(0)
 const [name,setName]=useState('Zone 1')
 const [tech,setTech]=useState<'lidar'|'photogrammetrie'>('lidar')
 const [message,setMessage]=useState('')
 const [base,setBase]=useState<'osm'|'ortho'>('osm')
 const [busy,setBusy]=useState(false)
 const [editId,setEditId]=useState<string|null>(null)
 const [editGeometry,setEditGeometry]=useState<{type:'Polygon'|'MultiPolygon'|'LineString',coordinates:number[][][]|number[][][][]|number[][]}|null>(null)
 const [editHalfWidth,setEditHalfWidth]=useState(10)
 const [editName,setEditName]=useState('')
 const [editTech,setEditTech]=useState<'lidar'|'photogrammetrie'>('lidar')
 const [showContingency,setShowContingency]=useState(false)
 const [showGroundBuffer,setShowGroundBuffer]=useState(false)
 const [query,setQuery]=useState('')
 const [searching,setSearching]=useState(false)
 const [places,setPlaces]=useState<{label:string,lat:number,lng:number}[]>([])
 // Native <details> retains multi-layer selection, but closes as a true popover.
 useEffect(()=>{
  const closeOutside=(event:PointerEvent)=>{
   const panel=layerMenu.current
   if(panel?.open&&event.target instanceof Node&&!panel.contains(event.target))panel.open=false
  }
  const closeEscape=(event:KeyboardEvent)=>{
   if(event.key==='Escape'&&layerMenu.current?.open){
    layerMenu.current.open=false
    layerMenu.current.querySelector('summary')?.focus()
   }
  }
  document.addEventListener('pointerdown',closeOutside,true)
  document.addEventListener('keydown',closeEscape)
  return()=>{
   document.removeEventListener('pointerdown',closeOutside,true)
   document.removeEventListener('keydown',closeEscape)
  }
 },[])
 const active=useRef(false)
 useEffect(()=>{
  active.current=drawingMode
  const m=map.current
  if(!m)return
  m.getContainer().classList.toggle('emprises-drawing',drawingMode)
  if(drawingMode)m.doubleClickZoom.disable()
  else{m.doubleClickZoom.enable();liveLine.current?.remove();liveLine.current=null}
 },[drawingMode])
 function renderDraft(m:L.Map){
  const vertices=drawing.current
  const polygon=geometryModeRef.current==='Polygon'&&vertices.length>=3
  const style={color:'#22c7c1',weight:3,fillColor:'#22c7c1',fillOpacity:.17,dashArray:'7 5',interactive:false,smoothFactor:0,className:'mission-draft'}
  if(draft.current&&(draft.current instanceof L.Polygon)===polygon)draft.current.setLatLngs(vertices)
  else{
   draft.current?.remove()
   draft.current=(polygon?L.polygon(vertices,style):L.polyline(vertices,style)).addTo(m)
  }
 }
 useEffect(()=>{
  if(!host.current || map.current)return
  const m=L.map(host.current,{crs:L.CRS.EPSG3857,maxZoom:19,zoomAnimation:false,fadeAnimation:false}).setView([44.45,4.2],11)
  const pane=m.createPane('operationalTiles')
  pane.style.zIndex='250'
  pane.style.pointerEvents='none'
  const bufferPane=m.createPane('missionBuffers')
  bufferPane.style.zIndex='390'
  bufferPane.style.pointerEvents='none'
  m.createPane('missionDevicePosition').style.zIndex='450'
  initialFit.current=false
  handledFocus.current=null
  const observer=new ResizeObserver(()=>m.invalidateSize({pan:false}))
  observer.observe(host.current)
  const layer=L.featureGroup().addTo(m);group.current=layer;map.current=m
  vertexLayer.current=L.layerGroup().addTo(m)
  editLayer.current=L.layerGroup().addTo(m)
  bufferLayer.current=L.layerGroup().addTo(m)
  m.on('click',(evt:L.LeafletMouseEvent)=>{
   if(!active.current)return
   drawing.current.push(evt.latlng);setPoints(drawing.current.length)
   renderDraft(m)
   L.circleMarker(evt.latlng,{radius:7,color:'#07363a',weight:2,fillColor:'#37e2d5',fillOpacity:1,interactive:false}).addTo(vertexLayer.current!)
  })
  m.on('mousemove',(evt:L.LeafletMouseEvent)=>{
   if(!active.current||!drawing.current.length)return
   const last=drawing.current[drawing.current.length-1]
   if(!liveLine.current)liveLine.current=L.polyline([last,evt.latlng],{color:'#45e7de',weight:2,dashArray:'4 6',interactive:false}).addTo(m)
   else liveLine.current.setLatLngs([last,evt.latlng])
  })
  return()=>{stopLocation();observer.disconnect();m.remove();map.current=null;group.current=null;draft.current=null;vertexLayer.current=null;editLayer.current=null;bufferLayer.current=null;liveLine.current=null;searchMarker.current=null;restrictionLayer.current=null;rteLayer.current=null}
 },[])
 useEffect(()=>{
  if(!map.current)return
  baseLayer.current?.remove()
  baseLayer.current=base==='osm'
    ?L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{...tileOptions,attribution:'© OpenStreetMap contributors'}).addTo(map.current)
    :L.tileLayer(ignTile('ORTHOIMAGERY.ORTHOPHOTOS','PM_0_19','image/jpeg'),{...tileOptions,attribution:'© IGN Géoplateforme'}).addTo(map.current)
 },[base])
 useEffect(()=>{
  const m=map.current
  setParcelsError(false)
  if(!m||!showParcels)return
  const cadastral=L.tileLayer(ignTile('CADASTRALPARCELS.PARCELLAIRE_EXPRESS','PM_0_19'),{
   ...tileOptions,pane:'operationalTiles',zIndex:2,attribution:'© IGN — Parcellaire Express',opacity:.8,
  })
  cadastral.on('tileerror',()=>setParcelsError(true))
  cadastral.addTo(m)
  return()=>{cadastral.off();cadastral.remove()}
 },[showParcels])
 useEffect(()=>{
  const m=map.current
  setRestrictionsError(false)
  if(!m||!showRestrictions)return
  const overlay=L.tileLayer(ignTile('TRANSPORTS.DRONES.RESTRICTIONS','PM_3_15'),{
   ...tileOptions,pane:'operationalTiles',zIndex:1,minZoom:3,maxNativeZoom:15,
   attribution:'Restrictions UAS catégorie Ouverte © DGAC / IGN',
  })
  overlay.on('tileerror',()=>setRestrictionsError(true))
  overlay.addTo(m)
  restrictionLayer.current=overlay
  return()=>{overlay.off();overlay.remove();restrictionLayer.current=null}
 },[showRestrictions])
 useEffect(()=>{
  restrictionLayer.current?.setOpacity(restrictionsOpacity/100)
 },[showRestrictions,restrictionsOpacity])
 useEffect(()=>{
  if(!map.current)return
  rteLayer.current?.remove();rteLayer.current=null
  if(!showRte){setRteError(false);return}
  // RTE transport power lines, GeoBretagne OGC WMS (indicative, not a flight obstacle survey).
  setRteError(false)
  const layer=L.tileLayer.wms('https://geobretagne.fr/geoserver/rte/wms',{
   ...tileOptions,pane:'operationalTiles',zIndex:3,crs:L.CRS.EPSG3857,
   layers:'rte:lignes_aeriennes',format:'image/png',transparent:true,version:'1.1.1',
   opacity:.9,attribution:'Réseau RTE © RTE / GéoBretagne',maxNativeZoom:15,
  })
  layer.on('tileerror',()=>setRteError(true))
  layer.addTo(map.current);rteLayer.current=layer
  return()=>{layer.off();layer.remove();if(rteLayer.current===layer)rteLayer.current=null}
 },[showRte])
 useEffect(()=>{
  const m=map.current,layer=group.current
  if(!m||!layer)return
  layer.clearLayers()
  for(const z of zones){
   if(z.id===editId)continue
   const label=document.createElement('span')
   label.textContent=z.name
   const linear=z.geometry.type==='LineString'
   const style:L.PolylineOptions={color:linear?'#ffbf6b':'#009d98',weight:linear?5:3,
    fillOpacity:.16,smoothFactor:0,className:'mission-zone-outline'}
   L.geoJSON(z.geometry as GeoJSON.Geometry,{style}).bindTooltip(label).addTo(layer)
  }
  const bounds=layer.getBounds()
  if(!initialFit.current&&bounds.isValid()){
   m.fitBounds(bounds,{padding:[24,24],maxZoom:19,animate:false})
   initialFit.current=true
  }
 },[zones,editId])
 useEffect(()=>{
  const m=map.current
  if(!m||!focusRequest||focusRequest===handledFocus.current||focusRequest.affaireId!==affaireId)return
  const zone=zones.find(candidate=>candidate.id===focusRequest.zoneId)
  if(!zone)return
  const bounds=L.geoJSON(zone.geometry as GeoJSON.Geometry).getBounds()
  if(!bounds.isValid())return
  handledFocus.current=focusRequest
  m.invalidateSize()
  m.fitBounds(bounds,{padding:[30,30],maxZoom:19,animate:false})
  m.getContainer().scrollIntoView({block:'center'})
  m.getContainer().focus({preventScroll:true})
  onFocusHandled?.()
 },[affaireId,focusRequest,onFocusHandled,zones])
 // Draggable vertices: editing works on previously imported and hand-drawn polygons.
 function startEdit(z:ZoneJson){
  if(!canEdit||!['Polygon','MultiPolygon','LineString'].includes(z.geometry.type))return
  reset();setEditId(z.id);setEditName(z.name);setEditTech(z.type==='photogrammetrie'?'photogrammetrie':'lidar');setEditHalfWidth(z.corridor_half_width_m??10)
  setEditGeometry(JSON.parse(JSON.stringify(z.geometry)) as {type:'Polygon'|'MultiPolygon'|'LineString',coordinates:number[][][]|number[][][][]|number[][]})
  setMessage('Déplace les points turquoise, puis enregistre les modifications.')
 }
 function cancelEdit(){setEditId(null);setEditGeometry(null);editLayer.current?.clearLayers()}
 useEffect(()=>{
  const m=map.current,layer=editLayer.current
  if(!m||!layer)return
  layer.clearLayers()
  if(!editGeometry)return
  if(editGeometry.type==='LineString'){
   const points=editGeometry.coordinates as number[][]
   const shape=L.polyline(points.map(p=>L.latLng(p[1],p[0])),{color:'#15e0c3',weight:4,smoothFactor:0,className:'mission-zone-edit'}).addTo(layer)
   points.forEach((point,index)=>{
    const vertex=L.marker([point[1],point[0]],{draggable:true,autoPan:true,icon:L.divIcon({className:'emprises-vertex',html:'<span></span>',iconSize:[18,18],iconAnchor:[9,9]})}).addTo(layer)
    vertex.on('drag',(evt:L.LeafletEvent)=>{
     const pos=(evt.target as L.Marker).getLatLng()
     shape.setLatLngs(points.map((p,i)=>i===index?[pos.lat,pos.lng]:[p[1],p[0]]))
    })
    vertex.on('dragend',(evt:L.LeafletEvent)=>{
     const pos=(evt.target as L.Marker).getLatLng()
     setEditGeometry({type:'LineString',coordinates:points.map((p,i)=>i===index?[pos.lng,pos.lat]:[...p])})
    })
   })
   return()=>{layer.clearLayers()}
  }
  const polys=editGeometry.type==='Polygon'?[editGeometry.coordinates as number[][][]]:editGeometry.coordinates as number[][][][]
  const drawPolys=()=>L.polygon(polys.map(poly=>poly.map(ring=>ring.map(pt=>L.latLng(pt[1],pt[0])))),{color:'#15e0c3',weight:3,fillOpacity:.08,smoothFactor:0,className:'mission-zone-edit'}).addTo(layer)
  const polyShape=drawPolys()
  for(let pi=0;pi<polys.length;pi++)for(let ri=0;ri<polys[pi].length;ri++){
   const ring=polys[pi][ri]
   for(let vi=0;vi<ring.length-1;vi++){
    const pt=ring[vi]
    const marker=L.marker([pt[1],pt[0]],{draggable:true,autoPan:true,
     icon:L.divIcon({className:'emprises-vertex',html:'<span></span>',iconSize:[18,18],iconAnchor:[9,9]})}).addTo(layer)
    marker.on('drag',(evt:L.LeafletEvent)=>{
     const pos=(evt.target as L.Marker).getLatLng()
     const temp=polys.map(poly=>poly.map(rr=>rr.map(v=>[...v])))
     temp[pi][ri][vi]=[pos.lng,pos.lat]
     if(vi===0)temp[pi][ri][ring.length-1]=[pos.lng,pos.lat]
     polyShape.setLatLngs(temp.map(poly=>poly.map(rr=>rr.map(x=>L.latLng(x[1],x[0])))))
    })
    marker.on('dragend',(evt:L.LeafletEvent)=>{
     const pos=(evt.target as L.Marker).getLatLng()
     const update=polys.map(poly=>poly.map(rr=>rr.map(v=>[...v])))
     update[pi][ri][vi]=[pos.lng,pos.lat]
     if(vi===0)update[pi][ri][ring.length-1]=[pos.lng,pos.lat]
     setEditGeometry(editGeometry.type==='Polygon'?{type:'Polygon',coordinates:update[0]}:{type:'MultiPolygon',coordinates:update})
    })
   }
  }
  return()=>{layer.clearLayers()}
 },[editGeometry])
 async function saveEdit(){
  if(!supabase||!editId||!editGeometry||!editName.trim())return
  setBusy(true)
  try{
   const {error}=editGeometry.type==='LineString'
    ?await supabase.rpc('save_flight_track',{p_affaire:affaireId,p_track:editId,p_name:editName.trim(),p_survey_type:editTech,p_geojson:editGeometry,p_half_width_m:editHalfWidth})
    :await supabase.rpc('save_zone',{p_affaire:affaireId,p_zone:editId,p_name:editName.trim(),p_survey_type:editTech,p_geojson:editGeometry})
   if(error)throw error
   cancelEdit();setMessage('Emprise modifiée et enregistrée sur le serveur.');onSaved()
  }catch(e){setMessage(e instanceof Error?e.message:'Modification impossible : vérifie la géométrie.')}
  finally{setBusy(false)}
 }
 useEffect(()=>{
  const layer=bufferLayer.current
  if(!layer||!showContingency&&!showGroundBuffer)return
  let alive=true
  void import('@turf/buffer').then(({default:buffer})=>{
   if(!alive)return
   for(const z of zones){
    const geometry=z.geometry as GeoJSON.LineString|GeoJSON.Polygon|GeoJSON.MultiPolygon
    const halfWidth=geometry.type==='LineString'?(z.corridor_half_width_m??10):0
    const distances=[
     {distance:showGroundBuffer?(altitudeAgl??0):0,color:'#db7b52',opacity:.14,kind:'ground'},
     {distance:showContingency?10:0,color:'#f5c66f',opacity:.24,kind:'contingency'},
    ]
    for(const {distance,color,opacity,kind} of distances){
     if(distance<=0)continue
     try{
      const shape=buffer(geometry,distance+halfWidth,{units:'meters'})
      const style:L.PolylineOptions={pane:'missionBuffers',color,weight:1,fillOpacity:opacity,
       interactive:false,smoothFactor:0,className:'mission-buffer-'+kind}
      if(shape)L.geoJSON(shape,{style}).addTo(layer)
     }catch{setMessage('Une enveloppe indicative ne peut pas être calculée pour '+z.name+'.')}
    }
   }
  }).catch(()=>{if(alive)setMessage('Le calcul des enveloppes indicatives est indisponible.')})
  return()=>{alive=false;layer.clearLayers()}
 },[zones,showContingency,showGroundBuffer,altitudeAgl])
 function stopLocation(){
  if(locationWatch.current!==null)navigator.geolocation?.clearWatch(locationWatch.current)
  locationWatch.current=null
  positionMark.current?.remove();positionMark.current=null
  positionAccuracy.current?.remove();positionAccuracy.current=null
 }
 function toggleLocation(){
  if(locating){stopLocation();setLocating(false);setLocationStatus('');return}
  if(!navigator.geolocation){setLocationStatus('Géolocalisation indisponible sur cet appareil.');return}
  const m=map.current
  if(!m)return
  setLocating(true);setLocationStatus('Recherche de ta position…')
  let center=true
  locationWatch.current=navigator.geolocation.watchPosition(({coords})=>{
   if(map.current!==m||locationWatch.current===null)return
   const at:L.LatLngTuple=[coords.latitude,coords.longitude]
   const pane='missionDevicePosition'
   if(!positionMark.current)positionMark.current=L.circleMarker(at,{pane,radius:8,color:'white',weight:3,
    fillColor:'#147df3',fillOpacity:1,interactive:false,className:'mission-position-dot'}).addTo(m)
   if(!positionAccuracy.current)positionAccuracy.current=L.circle(at,{pane,radius:coords.accuracy,color:'#147df3',
    weight:1,fillOpacity:.14,interactive:false,className:'mission-position-accuracy'}).addTo(m)
   positionMark.current.setLatLng(at).bringToFront()
   positionAccuracy.current.setLatLng(at).setRadius(coords.accuracy)
   if(center){m.setView(at,Math.max(17,m.getZoom()),{animate:false});initialFit.current=true;center=false}
   setLocationStatus('Position du téléphone · précision estimée ± '+Math.ceil(coords.accuracy)+' m')
  },error=>{
   if(map.current!==m||locationWatch.current===null)return
   if(error.code===1){stopLocation();setLocating(false);setLocationStatus('Autorise la géolocalisation du site dans ton navigateur.')}
   else setLocationStatus('Signal GPS indisponible. Recherche en cours…')
  },{enableHighAccuracy:true,maximumAge:2000,timeout:12000})
 }
 async function importKmlFile(file:File){
  if(!supabase||!canEdit)return
  setBusy(true)
  try{
   if(file.size>5_000_000)throw Error('Fichier KML trop volumineux (5 Mo maximum).')
   const entries=parseKml(await file.text())
   let imported=0
   for(const zone of entries){
    const {error}=zone.geometry.type==='LineString'
      ?await supabase.rpc('save_flight_track',{p_affaire:affaireId,p_name:zone.name,p_survey_type:tech,p_geojson:zone.geometry,p_half_width_m:corridorHalfWidth})
      :await supabase.rpc('save_zone',{p_affaire:affaireId,p_name:zone.name,p_survey_type:tech,p_geojson:zone.geometry})
    if(error)throw Error(`${imported} zone(s) enregistrée(s). ${error.message}`)
    imported++
   }
   setMessage(`${imported} emprise(s) importée(s).`)
   onSaved()
  }catch(e){setMessage(e instanceof Error?e.message:'Erreur d’import KML.')}
  finally{setBusy(false)}
 }
 function reset(){drawing.current=[];draft.current?.remove();draft.current=null;liveLine.current?.remove();liveLine.current=null;vertexLayer.current?.clearLayers();setPoints(0);setDrawingMode(false)}
 function undoPoint(){
  if(!drawing.current.length)return
  drawing.current.pop()
  liveLine.current?.remove();liveLine.current=null
  vertexLayer.current?.clearLayers()
  const m=map.current
  if(m&&drawing.current.length){
   drawing.current.forEach(p=>L.circleMarker(p,{radius:7,color:'#07363a',weight:2,fillColor:'#37e2d5',fillOpacity:1,interactive:false}).addTo(vertexLayer.current!))
   renderDraft(m)
  }else{draft.current?.remove();draft.current=null}
  setPoints(drawing.current.length)
 }
 async function searchPlace(e:React.FormEvent){e.preventDefault();const value=query.trim();if(value.length<2){setMessage('Saisis au moins 2 caractères pour chercher une adresse ou une commune.');return}setSearching(true);setPlaces([]);try{const response=await fetch(`https://data.geopf.fr/geocodage/search?q=${encodeURIComponent(value)}&limit=6`);if(!response.ok)throw Error('Le service de recherche IGN est indisponible.');const data=await response.json() as {features?:Array<{geometry?:{coordinates?:number[]},properties?:{label?:string,name?:string}}>};const items=(data.features??[]).flatMap(f=>{const coords=f.geometry?.coordinates;return coords&&coords.length>=2?[{lng:coords[0],lat:coords[1],label:f.properties?.label??f.properties?.name??value}]:[]});setPlaces(items);if(!items.length)setMessage('Aucun lieu trouvé. Précise la commune ou le code postal.')}catch(err){setMessage(err instanceof Error?err.message:'Recherche impossible.')}finally{setSearching(false)}}
 function goToPlace(place:{label:string,lat:number,lng:number}){const m=map.current;if(!m)return;m.setView([place.lat,place.lng],Math.max(m.getZoom(),16));searchMarker.current?.remove();searchMarker.current=L.circleMarker([place.lat,place.lng],{radius:8,color:'#fff',weight:2,fillColor:'#009b98',fillOpacity:1}).addTo(m).bindPopup(place.label).openPopup();setQuery(place.label);setPlaces([])}
 async function save(){
  if(!supabase || drawing.current.length<(geometryMode==='LineString'?2:3))return
  const line=drawing.current.map(p=>[p.lng,p.lat])
  const ring=[...line,line[0]]
  const {error}=geometryMode==='LineString'
    ?await supabase.rpc('save_flight_track',{p_affaire:affaireId,p_name:name,p_survey_type:tech,p_geojson:{type:'LineString',coordinates:line},p_half_width_m:corridorHalfWidth})
    :await supabase.rpc('save_zone',{p_affaire:affaireId,p_name:name,p_survey_type:tech,p_geojson:{type:'Polygon',coordinates:[ring]}})
  if(error){setMessage(error.message);return}
  setMessage(geometryMode==='LineString'?'Tracé linéaire enregistré':'Zone surfacique enregistrée');reset();onSaved()
 }
 return <section className="panel map-panel">
  <div className="panel-head"><h3>Carte et emprises</h3><span className="hint">Linéaires et surfaces · WGS84 EPSG:4326</span></div>
  <form className="map-search" onSubmit={searchPlace}><input aria-label="Rechercher une adresse ou une commune" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Rechercher une adresse, commune, lieu-dit…"/><button type="submit" disabled={searching}>{searching?'Recherche…':'Rechercher'}</button></form>
  {places.length>0&&<div className="map-search-results" role="listbox" aria-label="Résultats de recherche">{places.map((p,i)=><button type="button" key={`${p.lng}-${p.lat}-${i}`} className="ghost" onClick={()=>goToPlace(p)}>{p.label}</button>)}</div>}
  <div className="map-workbar">
   <div className="map-primary-actions">
    {canEdit&&<div className="geometry-mode" role="group" aria-label="Type de géométrie"><button type="button" className={geometryMode==='Polygon'?'selected':''} onClick={()=>{reset();geometryModeRef.current='Polygon';setGeometryMode('Polygon')}}>Surfacique</button><button type="button" className={geometryMode==='LineString'?'selected':''} onClick={()=>{reset();geometryModeRef.current='LineString';setGeometryMode('LineString')}}>Linéaire</button></div>}
    {canEdit&&<><label className="map-file-action"><Upload size={16}/> Importer KML<input type="file" accept=".kml,application/vnd.google-earth.kml+xml" disabled={busy} onChange={e=>{const file=e.target.files?.[0];if(file)void importKmlFile(file);e.target.value=""}}/></label><button type="button" className={drawingMode?'map-action-active':''} onClick={()=>setDrawingMode(!drawingMode)}><PenLine size={16}/>{drawingMode?'Terminer le dessin':'Dessiner un tracé'}</button></>}
    <button type="button" className={locating?'map-action-active':'ghost'} aria-pressed={locating} onClick={toggleLocation}><LocateFixed size={17}/> Ma position</button>
    <details className="map-layer-menu" ref={layerMenu}>
     <summary><Layers3 size={17}/> Couches et fonds <ChevronDown size={15}/>{[showParcels,showRestrictions,showRte,showContingency,showGroundBuffer].filter(Boolean).length>0&&<span className="map-layer-count">{[showParcels,showRestrictions,showRte,showContingency,showGroundBuffer].filter(Boolean).length}</span>}</summary>
     <div className="map-layer-panel"><h4>Fonds cartographiques</h4><label>Fond de carte<select value={base} onChange={e=>{setBase(e.target.value as typeof base);if(layerMenu.current)layerMenu.current.open=false}}><option value="osm">Plan OpenStreetMap</option><option value="ortho">Orthophotographie IGN</option></select></label>
      <h4>Surcouches opérationnelles</h4>
      <label className="map-layer-choice"><input type="checkbox" checked={showParcels} onChange={e=>setShowParcels(e.target.checked)}/> Cadastre</label>
      <label className="map-layer-choice"><input type="checkbox" checked={showRestrictions} onChange={e=>setShowRestrictions(e.target.checked)}/> Restrictions UAS (DGAC)</label>
      <label className="map-layer-choice"><input type="checkbox" checked={showRte} onChange={e=>setShowRte(e.target.checked)}/> Lignes haute tension RTE</label>
      <h4>Enveloppes de sécurité</h4>
      <label className="map-layer-choice"><input type="checkbox" checked={showContingency} onChange={e=>setShowContingency(e.target.checked)}/> Contingence STS-01 (+10 m)</label>
      <label className="map-layer-choice"><input type="checkbox" checked={showGroundBuffer} onChange={e=>setShowGroundBuffer(e.target.checked)} disabled={!altitudeAgl||altitudeAgl<=0}/> Tampon sol indicatif 1:1 {altitudeAgl?('('+altitudeAgl+' m)'):'(hauteur non définie)'}</label>
      {showRestrictions&&<label>Opacité restrictions UAS <input type="range" min="20" max="100" step="10" value={restrictionsOpacity} onChange={e=>setRestrictionsOpacity(Number(e.target.value))}/></label>}
      <p className="hint">Les couches de sécurité et les lignes RTE ne sont pas incluses dans le KML de vol. Contrôler les données et le terrain avant toute mission.</p>
     </div>
    </details>
   </div>
   {locationStatus&&<p className="hint mission-position-status" role="status">{locationStatus}</p>}
   {canEdit&&<div className="map-draw-actions"><label>Nom <input aria-label="Nom de zone" value={name} onChange={e=>setName(e.target.value)} placeholder="Zone 1"/></label>{geometryMode==='LineString'&&<label>Demi-largeur du vol (m)<input type="number" min="1" max="500" step="1" value={corridorHalfWidth} onChange={e=>setCorridorHalfWidth(Math.max(1,Math.min(500,Number(e.target.value)||1)))}/></label>}<label>Acquisition<select aria-label="Type de levé" value={tech} onChange={e=>setTech(e.target.value as typeof tech)}><option value="lidar">LiDAR</option><option value="photogrammetrie">Photogrammétrie</option></select></label>
    <button className="ghost" type="button" disabled={!points} onClick={undoPoint}>Retirer un point</button><button type="button" disabled={points<(geometryMode==='LineString'?2:3)} onClick={()=>void save()}>Enregistrer {points>0?'('+points+')':''}</button><button className="map-quiet-button" type="button" onClick={reset}><RotateCcw size={14}/> Annuler</button>
   </div>}
  </div>
  {canEdit&&zones.length>0&&<div className="zone-edit-list"><strong>Modifier les emprises enregistrées</strong><div>{zones.map(z=><button type="button" className="ghost" key={z.id} onClick={()=>startEdit(z)} disabled={busy}>{z.name} · Modifier la forme</button>)}</div></div>}
  {editId&&editGeometry&&<div className="zone-edit-panel"><strong>Édition des sommets</strong><label>Nom<input value={editName} onChange={e=>setEditName(e.target.value)}/></label>{editGeometry.type==='LineString'&&<label>Demi-largeur du vol (m)<input type="number" min="1" max="500" step="1" value={editHalfWidth} onChange={e=>setEditHalfWidth(Math.max(1,Math.min(500,Number(e.target.value)||1)))}/></label>}<label>Technique<select value={editTech} onChange={e=>setEditTech(e.target.value as typeof editTech)}><option value="lidar">LiDAR</option><option value="photogrammetrie">Photogrammétrie</option></select></label><button disabled={busy} onClick={()=>void saveEdit()}>Enregistrer la forme modifiée</button><button type="button" className="ghost" onClick={cancelEdit}>Annuler</button></div>}
  {(showContingency||showGroundBuffer)&&<p className="hint">Bandes de visualisation indicatives : +10 m en STS-01, tampon sol 1:1 facultatif selon le régime. Ce ne sont pas des calculs de périmètres réglementaires validés. Jamais inclus dans le KML de vol.</p>}
  {showParcels&&parcelsError&&<p className="uas-error" role="status">Une partie du cadastre est indisponible.</p>}
  {(rteError||showRte)&&<div className="map-rte-note">{rteError&&<strong>Couche RTE indisponible : vérifie la source officielle.</strong>}<span>RTE : localisation indicative des lignes du réseau de transport. Ne remplace pas une reconnaissance terrain ou les vérifications d’obstacles.</span><a href="https://odre.opendatasoft.com/explore/dataset/lignes-aeriennes-rte-nv/" target="_blank" rel="noopener noreferrer">Données RTE récentes</a></div>}
  {showRestrictions&&<div className="uas-panel"><div className="uas-panel-top"><strong>Restrictions UAS — catégorie Ouverte</strong><label>Opacité <input type="range" min="20" max="100" step="10" value={restrictionsOpacity} onChange={e=>setRestrictionsOpacity(Number(e.target.value))}/><span>{restrictionsOpacity}%</span></label></div><p>Couche DGAC / IGN, édition juin 2026. La couleur indique une restriction ou un plafond applicable selon la zone : elle ne constitue pas une autorisation de vol professionnel.</p>{restrictionsError&&<p className="uas-error">Le chargement de la couche a rencontré une erreur. Ne conclus pas à l'absence de restriction.</p>}<div className="uas-links"><a href="https://www.geoportail.gouv.fr/donnees/restrictions-uas-categorie-ouverte-et-aeromodelisme" target="_blank" rel="noopener noreferrer">Carte DGAC et légende officielle</a><a href="https://www.sia.aviation-civile.gouv.fr/produits-numeriques-en-libre-disposition/donnees-zones-geographiques-uas.html" target="_blank" rel="noopener noreferrer">Zones géographiques UAS — SIA</a></div></div>}
  {drawingMode&&<p className="hint map-drawing-hint">Mode dessin actif : clique pour placer chaque sommet ({points} point{points>1?'s':''}). Utilise « Retirer dernier point » pour corriger.</p>}
  <div ref={host} className="map-canvas" aria-label="Carte de l’affaire"/>
  {message&&<p className="hint">{message}</p>}
  <p className="hint">Choisis « Surfacique » (3 points ou plus) ou « Linéaire » (2 points ou plus). En mode linéaire, le KML contient uniquement une ligne ; la largeur de vol est réservée à l'affichage du dossier Préfecture. Les tracés importés sont modifiables sommet par sommet. Le parcellaire est une représentation cartographique, pas un bornage légal.</p>
 </section>
}

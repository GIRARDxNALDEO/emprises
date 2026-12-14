import {useEffect,useState} from 'react'
import {Camera,ChevronLeft,ChevronRight,MapPin} from 'lucide-react'
import {downloadTopoPhoto,photoCaption,type PhotoDraft,type TopoPhoto} from '../lib/topoPhoto'
import {pointLabel} from '../lib/topoBathymetry'
import type {TopoPoint} from '../lib/topoOffline'

const locationLabels={nmea_serial:'Antenne GNSS',device_gps:'GPS de l’appareil',exif:'GPS de la photo'}

export function TopoPhotoPanel({photos,drafts,points,selected,onSelect,onLocate,offline,nearby,onClearNearby}:{
 photos:TopoPhoto[]; drafts:PhotoDraft[]; points:TopoPoint[]; selected:TopoPhoto|null
 onSelect:(photo:TopoPhoto|null)=>void; onLocate:(photo:TopoPhoto)=>void; offline:boolean
 nearby?:string[]; onClearNearby?:()=>void
}){
 const [search,setSearch]=useState('')
 const [preview,setPreview]=useState<{url:string;error:string}|null>(null)
 const draft=drafts.find(item=>item.row.id===selected?.id)
 const pending=new Set(drafts.map(item=>item.row.id))
 const byId=new Map(points.map(point=>[point.id,point]))
 const point=byId.get(selected?.point_id??'')
 const query=search.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fr').trim()
 const visible=photos.filter(photo=>{
  if(nearby?.length&&!nearby.includes(photo.id))return false
  const linked=byId.get(photo.point_id??'')
  const name=[photo.filename,...photoCaption(photo),linked&&pointLabel(linked),linked?.code].filter(Boolean).join(' ')
  return name.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fr').includes(query)
 })
 const index=visible.findIndex(photo=>photo.id===selected?.id)
 useEffect(()=>{
  let alive=true
  let url=''
  setPreview(null)
  if(selected){
   if(offline&&!draft)setPreview({url:'',error:'Reconnectez-vous pour charger cette image.'})
   else void (draft?Promise.resolve(draft.file):downloadTopoPhoto(selected)).then(blob=>{
    if(!alive)return
    url=URL.createObjectURL(blob)
    setPreview({url,error:''})
   }).catch(()=>{if(alive)setPreview({url:'',error:'L’image n’a pas pu être chargée.'})})
  }
  return ()=>{alive=false;if(url)URL.revokeObjectURL(url)}
 },[selected,draft,offline])
 useEffect(()=>{setSearch('')},[nearby])
 const author=draft?.author
 return <div className="topo-photo-panel">
  {selected&&<section aria-label="Photo sélectionnée">
   <div className="topo-photo-nav">
    {index>=0&&<><button type="button" className="ghost" aria-label="Photo précédente" disabled={index===0} onClick={()=>onSelect(visible[index-1])}><ChevronLeft size={17}/></button>
     <span>{index+1} / {visible.length}</span>
     <button type="button" className="ghost" aria-label="Photo suivante" disabled={index===visible.length-1} onClick={()=>onSelect(visible[index+1])}><ChevronRight size={17}/></button></>}
    <button type="button" className="ghost topo-photo-back" onClick={()=>onSelect(null)}>Retour à la liste</button>
   </div>
   <figure className="topo-photo-view">
    {preview?.url&&<div className="topo-photo-image"><img src={preview.url} alt={selected.filename}
     onError={()=>setPreview({url:'',error:'Ce navigateur ne peut pas afficher ce format. L’original est disponible dans l’export.'})}/>
     <span aria-hidden="true">{photoCaption(selected,author).map((text,index)=><span key={index}>{text}</span>)}</span>
    </div>}
    {!preview&&<p role="status">Chargement de la photo…</p>}
    {preview?.error&&<p role="status">{preview.error}</p>}
    <figcaption>
     <strong>{selected.filename}</strong>
     <span>{photoCaption(selected,author).join(' · ')}</span>
     <span>{selected.lat.toFixed(7)}°, {selected.lon.toFixed(7)}° · {locationLabels[selected.location_source]}
      {selected.h_accuracy_m!=null?' · H '+selected.h_accuracy_m.toLocaleString('fr-FR')+' m':''}</span>
     {point&&<span>Point {pointLabel(point)} · {point.code}</span>}
    </figcaption>
   </figure>
   <button type="button" className="ghost" onClick={()=>onLocate(selected)}><MapPin size={16}/> Localiser sur le plan</button>
  </section>}
  {nearby&&nearby.length>0&&<button type="button" className="ghost" onClick={onClearNearby}>Voir toutes les photos</button>}
  {!selected&&photos.length>0&&<label>Rechercher une photo<input type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Nom, opérateur, date ou matricule"/></label>}
  {!selected&&<div className="topo-photo-list">
   {visible.length===0&&<p className="hint">{photos.length?'Aucune photo ne correspond à la recherche.':'Aucune photo pour ce chantier.'}</p>}
   {visible.map(photo=>{
    const [date,operator]=photoCaption(photo)
    const linked=byId.get(photo.point_id??'')
    return <button type="button" key={photo.id} className="ghost topo-photo-entry" onClick={()=>onSelect(photo)}>
     <Camera size={18}/><span><strong>{photo.filename}</strong><small>{date} · {operator}{linked?' · '+pointLabel(linked):''}{pending.has(photo.id)?' · En attente d’envoi':''}</small></span>
    </button>
   })}
  </div>}
 </div>
}

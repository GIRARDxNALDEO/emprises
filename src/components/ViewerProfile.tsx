import {useState} from 'react'
import {sectionCoordinateTransform} from '../lib/viewerProjection'
import type {CloudData,ViewerBounds,ViewerPoint,ViewerUnit} from '../lib/viewerTypes'
import {inBox} from '../lib/viewerGeometry'
import {profileDxf,sectionDxf} from '../lib/viewerDxf'
import {downloadText} from '../lib/exports'

export function buildProfile(cloud:CloudData,a:ViewerPoint,b:ViewerPoint,width:number,hidden:ReadonlySet<number>,clip:ViewerBounds|null,zRange?:[number,number]){
 const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy)
 if(length<.000001)return null
 const ux=dx/length,uy=dy/length
 const entries:{distance:number;z:number;offset:number;index:number}[]=[]
 let low=Infinity,high=-Infinity
 for(let i=0;i<cloud.positions.length;i+=3){
  if(hidden.has(cloud.classes[i/3])||!inBox(cloud.positions[i],cloud.positions[i+1],cloud.positions[i+2],clip))continue
  if(zRange&&(cloud.positions[i+2]<zRange[0]||cloud.positions[i+2]>zRange[1]))continue
  const x=cloud.positions[i]-a[0],y=cloud.positions[i+1]-a[1],offset=y*ux-x*uy,distance=x*ux+y*uy
  if(distance<0||distance>length||Math.abs(offset)>width/2)continue
  const {integers,scale,offset:worldOffset}=cloud.grid
  const z=integers[i+2]*scale[2]+worldOffset[2]
  low=Math.min(low,z);high=Math.max(high,z)
  entries.push({distance,z,offset,index:i})
 }
 return {length,low,high,entries,grid:cloud.grid}
}
export function ViewerProfile({profile,unit,sourceEpsg,targetEpsg}:{profile:NonNullable<ReturnType<typeof buildProfile>>;unit:ViewerUnit;sourceEpsg:number|null;targetEpsg:number|null}){
 const [error,setError]=useState('')
 function exportSection(){
  try{
   const transform=sectionCoordinateTransform(sourceEpsg,targetEpsg,unit)
   function* points(){
    const {integers,scale,offset}=profile.grid
    for(const {index:i,z} of profile.entries)yield transform.point([integers[i]*scale[0]+offset[0],integers[i+1]*scale[1]+offset[1],z])
   }
   downloadText('coupe-3d'+(targetEpsg?'-EPSG-'+targetEpsg:'')+'.dxf',sectionDxf(points(),transform.unit,targetEpsg),'application/dxf')
   setError('')
  }catch(e){setError(e instanceof Error?e.message:'Export XYZ indisponible.')}
 }
 const {entries,low,high,length}=profile
 if(!entries.length)return <p role="status">Aucun point dans la bande. Augmente sa largeur ou déplace les extrémités.</p>
 const span=high-low||1
 const sample=Math.ceil(entries.length/4500)
 const dots=entries.filter((_,i)=>i%sample===0).map(e=>{
  const x=59+e.distance/length*517,y=155-(e.z-low)/span*128
  return 'M'+x.toFixed(2)+' '+y.toFixed(2)+'h.1'
 }).join('')
 return <section className="viewer-profile" aria-label="Profil de coupe">
  <div className="viewer-toolbar"><strong>Profil de coupe</strong><span>{entries.length.toLocaleString('fr-FR')} points de l’aperçu</span>
   <button type="button" className="ghost" onClick={()=>downloadText('profil-coupe.csv','distance_'+unit+';z_'+unit+';ecart_lateral_'+unit+'\n'+[...entries].sort((a,b)=>a.distance-b.distance).map(p=>[p.distance,p.z,p.offset].join(';')).join('\n'),'text/csv')}>CSV du profil</button>
   <button type="button" onClick={exportSection}>DXF coupe 3D XYZ</button>
   <button type="button" className="ghost" onClick={()=>downloadText('profil-coupe.dxf',profileDxf(entries,unit),'application/dxf')}>DXF profil 2D</button></div>
  {error&&<p role="alert" className="viewer-alert">{error}</p>}
  <svg viewBox="0 0 600 190" role="img" aria-label="Distance cumulée et altitude des points dans la bande">
   <path d="M58 16V156H582" fill="none" stroke="#688592"/>
   <path d={dots} fill="none" stroke="#69e1ca" strokeWidth="2" strokeLinecap="round"/>
   <g fill="#ccdee5" fontSize="11"><text x="4" y="24">{high.toFixed(2)}</text><text x="4" y="154">{low.toFixed(2)}</text><text x="58" y="175">0</text><text x="522" y="175">{length.toFixed(2)} {unit}</text><text x="12" y="185">Z · {unit}</text></g>
  </svg>
 </section>
}

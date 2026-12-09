import {Copy,LocateFixed,Plus,Trash2} from 'lucide-react'
import type {ViewerCut,ViewerPoint} from '../lib/viewerTypes'

const axes=['X','Y','Z']
type Props={cuts:ViewerCut[];selected:ViewerCut|undefined;worldOrigin:ViewerPoint;unit:string;positioning:boolean;
 onSelect:(id:string)=>void;onEdit:(cut:ViewerCut)=>void;onAdd:()=>void;onDuplicate:(cut:ViewerCut)=>void;
 onRemove:(id:string)=>void;onPosition:()=>void}
export function ViewerCutPanel({cuts,selected,worldOrigin,unit,positioning,onSelect,onEdit,onAdd,onDuplicate,onRemove,onPosition}:Props){
 return <>
  <button type="button" className="ghost" onClick={onAdd}><Plus size={16}/> Ajouter une boîte</button>
  <div className="viewer-cut-list">{cuts.map(cut=><div key={cut.id}>
   <label className="viewer-check"><input type="checkbox" checked={cut.enabled} aria-label={'Activer '+cut.name}
    onChange={event=>onEdit({...cut,enabled:event.target.checked})}/></label>
   <button type="button" className="ghost" aria-pressed={selected?.id===cut.id} onClick={()=>onSelect(cut.id)}>
    <i style={{background:cut.color}}/>{cut.name}</button>
  </div>)}</div>
  {selected&&<>
   <label>Nom de la coupe<input value={selected.name} maxLength={70} onChange={e=>onEdit({...selected,name:e.target.value})}/></label>
   <div className="viewer-toolbar viewer-filters">
    <label>Couleur<input type="color" value={selected.color} onChange={e=>onEdit({...selected,color:e.target.value})}/></label>
    <label>Opacité de la boîte · {Math.round(selected.opacity*100)} %<input type="range" min="0" max=".7" step=".01"
     value={selected.opacity} onChange={e=>onEdit({...selected,opacity:e.target.valueAsNumber})}/></label>
   </div>
   <div className="viewer-cut-numbers">
    <strong>Dimensions locales ({unit})</strong>
    {axes.map((axis,i)=><label key={axis}>{axis}<input type="number" step="any" min=".005" aria-label={'Dimension '+axis}
     key={selected.id+'s'+i+selected.size[i]} defaultValue={Number(selected.size[i].toFixed(4))}
     onBlur={e=>{
      const n=e.currentTarget.valueAsNumber
      if(!(n>=.005&&Number.isFinite(n))){e.currentTarget.value=String(Number(selected.size[i].toFixed(4)));return}
      onEdit({...selected,size:selected.size.map((v,j)=>i===j?n:v) as ViewerPoint})
     }} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/></label>)}
   </div>
   <div className="viewer-cut-numbers">
    <strong>Centre dans le SCR ({unit})</strong>
    {axes.map((axis,i)=><label key={axis}>{axis}<input type="number" step="any" aria-label={'Centre '+axis}
     key={selected.id+'c'+i+selected.center[i]} defaultValue={Number((selected.center[i]+worldOrigin[i]).toFixed(4))}
     onBlur={e=>{
      const n=e.currentTarget.valueAsNumber
      if(!Number.isFinite(n)){e.currentTarget.value=String(Number((selected.center[i]+worldOrigin[i]).toFixed(4)));return}
      onEdit({...selected,center:selected.center.map((v,j)=>i===j?n-worldOrigin[i]:v) as ViewerPoint})
     }} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/></label>)}
   </div>
   <label>Orientation (° depuis l’est)<input type="number" step="any" key={selected.id+selected.yaw}
    defaultValue={Number((selected.yaw*180/Math.PI).toFixed(3))} onBlur={e=>{
     if(Number.isFinite(e.currentTarget.valueAsNumber))onEdit({...selected,yaw:e.currentTarget.valueAsNumber*Math.PI/180})
    }} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/></label>
   <div className="viewer-toolbar">
    <button className="ghost" type="button" aria-pressed={positioning} onClick={onPosition}><LocateFixed size={15}/> Fixer le centre</button>
    <button className="ghost" type="button" onClick={()=>onDuplicate(selected)}><Copy size={15}/> Dupliquer</button>
    <button className="ghost" type="button" onClick={()=>onRemove(selected.id)}><Trash2 size={15}/> Supprimer</button>
   </div>
  </>}
 </>
}

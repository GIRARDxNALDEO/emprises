import {useEffect,useRef} from 'react'
import {MAX_WATER_DEPTH_CM,waterDepth} from '../lib/topoBathymetry'

export function TopoWaterDepth({value,onChange,disabled}:{value:string;onChange:(value:string)=>void;disabled:boolean}){
 const input=useRef<HTMLInputElement>(null)
 const parsed=waterDepth(value)
 const drag=useRef<{pointer:number;y:number;initial:number}|null>(null)
 const select=(cm:number)=>onChange(String(Math.min(MAX_WATER_DEPTH_CM,Math.max(0,cm))))
 const step=(delta:number)=>select((parsed??0)+delta)
 useEffect(()=>{
  const element=input.current
  if(!element)return
  const wheel=(event:WheelEvent)=>{
   if(disabled||document.activeElement!==element||event.deltaY===0)return
   event.preventDefault()
   step(event.deltaY<0?1:-1)
  }
  element.addEventListener('wheel',wheel,{passive:false})
  return()=>element.removeEventListener('wheel',wheel)
 })
 return <div className="topo-water-wheel"><label htmlFor="water-depth">Hauteur d’eau sur la canne (cm)</label>
  <div className="topo-water-stepper">
   <button type="button" className="ghost" aria-label="Retirer 1 cm" disabled={disabled||parsed===0} onClick={()=>step(-1)}>−</button>
   <input ref={input} id="water-depth" aria-label="Hauteur d’eau (cm)" type="number" inputMode="numeric" min={0} max={MAX_WATER_DEPTH_CM} step={1} value={value}
    disabled={disabled} onChange={e=>onChange(e.target.value)}/>
   <span className="topo-water-dial" role="slider" aria-label="Molette tactile de hauteur d’eau"
    aria-valuemin={0} aria-valuemax={MAX_WATER_DEPTH_CM} aria-valuenow={parsed??0} aria-disabled={disabled} tabIndex={disabled?-1:0}
    title="Faire glisser vers le haut ou vers le bas"
    onPointerDown={event=>{
     if(disabled)return
     event.currentTarget.setPointerCapture(event.pointerId)
     drag.current={pointer:event.pointerId,y:event.clientY,initial:parsed??0}
    }}
    onPointerMove={event=>{
     const start=drag.current
     if(!start||start.pointer!==event.pointerId||disabled)return
     const offset=Math.round((start.y-event.clientY)/7)
     if(offset||parsed!==null)select(start.initial+offset)
    }}
    onLostPointerCapture={()=>{drag.current=null}}
    onKeyDown={event=>{
     if(disabled)return
     if(!['ArrowUp','ArrowDown','PageUp','PageDown'].includes(event.key))return
     event.preventDefault()
     step({ArrowUp:1,ArrowDown:-1,PageUp:10,PageDown:-10}[event.key]??0)
    }}>↕</span>
   <button type="button" className="ghost" aria-label="Ajouter 1 cm"  disabled={disabled||parsed===MAX_WATER_DEPTH_CM} onClick={()=>step(1)}>+</button>
  </div>
 </div>
}

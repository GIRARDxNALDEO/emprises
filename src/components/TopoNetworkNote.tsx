import {useState} from 'react'
import {networkNote} from '../lib/topoPlanNotes'

export function TopoNetworkNote({value,onChange}:{value:string;onChange:(note:string)=>void}){
 const [top,setTop]=useState('')
 const [invert,setInvert]=useState('')
 const note=networkNote(top,invert,value)
 return <details>
  <summary>Cotes tampon et fil d’eau</summary>
  <div className="topo-form-pair">
   <label>Z tampon (m)<input inputMode="decimal" value={top} onChange={e=>setTop(e.target.value)}/></label>
   <label>Z fil d’eau (m)<input inputMode="decimal" value={invert} onChange={e=>setInvert(e.target.value)}/></label>
  </div>
  <p className="hint">Saisis les deux cotes dans le même référentiel. La profondeur est calculée par différence.</p>
  <button type="button" className="ghost" disabled={!note} onClick={()=>{if(note){onChange(note);setTop('');setInvert('')}}}>Appliquer les cotes au cartouche</button>
 </details>
}

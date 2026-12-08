import {useState} from 'react'
import {readReferenceStyle,referenceStyle,type ReferenceStyle} from '../lib/topoLayerStyle'
import type {TopoLayer} from '../lib/topoLayers'

export function TopoLayerStyle({layer,save,busy}:{layer:TopoLayer;save:(style:ReferenceStyle)=>void;busy:boolean}){
 const [style,setStyle]=useState(layer.style??referenceStyle())
 const [error,setError]=useState('')
 return <details>
  <summary>Style · {layer.label}</summary>
  <div className="topo-form-pair">
   <label>Contour<input type="color" value={style.stroke} onChange={e=>setStyle({...style,stroke:e.target.value})}/></label>
   <label>Remplissage<input type="color" value={style.fill} onChange={e=>setStyle({...style,fill:e.target.value})}/></label>
   <label>Épaisseur · {style.weight} px<input type="range" min="0" max="12" step=".5" value={style.weight} onChange={e=>setStyle({...style,weight:e.target.valueAsNumber})}/></label>
   <label>Opacité du contour · {Math.round(style.opacity*100)} %<input type="range" min="0" max="1" step=".05" value={style.opacity} onChange={e=>setStyle({...style,opacity:e.target.valueAsNumber})}/></label>
   <label>Opacité du remplissage · {Math.round(style.fillOpacity*100)} %<input type="range" min="0" max="1" step=".05" value={style.fillOpacity} onChange={e=>setStyle({...style,fillOpacity:e.target.valueAsNumber})}/></label>
   <label>Symbole ponctuel<select value={style.marker} onChange={e=>setStyle({...style,marker:e.target.value as ReferenceStyle['marker']})}>
    <option value="circle">Cercle</option><option value="square">Carré</option><option value="triangle">Triangle</option><option value="diamond">Losange</option>
   </select></label>
   <label>Taille du point · {style.radius} px<input type="range" min="1" max="20" step=".5" value={style.radius} onChange={e=>setStyle({...style,radius:e.target.valueAsNumber})}/></label>
   <label className="topo-confirm-datum"><input type="checkbox" checked={style.dash} onChange={e=>setStyle({...style,dash:e.target.checked})}/> Contour en tirets</label>
  </div>
  <label>Importer un style simple QGIS ou SLD<input type="file" accept=".qml,.sld" onChange={e=>{
   const file=e.target.files?.[0]
   e.target.value=''
   if(!file)return
   setError('')
   if(file.size>250000){setError('Fichier de style trop volumineux.');return}
   void file.text().then(text=>setStyle(readReferenceStyle(text))).catch(e=>setError(String(e)))
  }}/></label>
  {error&&<p role="alert">{error}</p>}
  <button disabled={busy} onClick={()=>save(style)}>Enregistrer le style</button>
 </details>
}

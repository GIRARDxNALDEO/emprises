import {useState} from 'react'
import {CRS_OPTIONS} from '../lib/topoGeodesy'

const options=[...CRS_OPTIONS,{code:'EPSG:3857',label:'Web Mercator'},{code:'EPSG:32631',label:'WGS 84 · UTM 31N'},{code:'EPSG:32632',label:'WGS 84 · UTM 32N'}]
const normal=(s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
export function ViewerCrsPicker({value,placeholder,label="SCR des données",onChange}:{value:string;placeholder:string;label?:string;onChange:(s:string)=>void}){
 const [query,setQuery]=useState('')
 const words=normal(query.trim()).split(/\s+/).filter(Boolean)
 const matches=words.length?options.filter(c=>words.every(w=>normal(c.code+' '+c.label).includes(w))):[]
 return <div className="viewer-crs">
  <label>Rechercher un SCR<input type="search" value={query} placeholder="Lambert, CC44, 2154…" onChange={e=>setQuery(e.target.value)}/></label>
  {query.trim()&&<div className="viewer-crs-results">{matches.length?matches.map(c=><button type="button" className="ghost" key={c.code}
   onClick={()=>{onChange(c.code);setQuery('')}}>{c.code} · {c.label}</button>):<small>Aucun résultat. Tu peux saisir le code EPSG ci-dessous.</small>}</div>}
  <label>{label}<input value={value} placeholder={placeholder} onChange={e=>onChange(e.target.value)}/></label>
 </div>
}

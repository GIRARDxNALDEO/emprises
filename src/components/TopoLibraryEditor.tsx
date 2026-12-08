import {useState} from 'react'
import {GEOMETRY_LABEL,parseTopoLibrary,type Geometry,type ShapePath,type TopoCode,type ProjectLibrary} from '../lib/topoCodes'
import {drawTopoSymbol} from './TopoMap'

const blank:TopoCode={code:'',label:'',family:'Mobilier urbain',layer:'',color:'#e2a479',geometry:'point'}
export function TopoLibraryEditor({catalog,library,save,enabled}:{catalog:TopoCode[];library:ProjectLibrary;save:(value:ProjectLibrary)=>Promise<void>;enabled:boolean}){
 const [query,setQuery]=useState('')
 const [edit,setEdit]=useState<TopoCode|null>(null)
 const [originalCode,setOriginalCode]=useState('')
 const [vertices,setVertices]=useState<ShapePath['points']>([])
 const [mode,setMode]=useState<'path'|'anchor'>('path')
 const [busy,setBusy]=useState(false)
 const [message,setMessage]=useState('')
 const results=catalog.filter(code=>[code.label,code.code,code.family].some(v=>v.toLowerCase().includes(query.toLowerCase())))
 const run=async(next:ProjectLibrary)=>{
  setBusy(true);setMessage('')
  try{await save(next);setEdit(null);setMessage('Bibliothèque du chantier enregistrée.')}
  catch(e){setMessage(e instanceof Error?e.message:String(e))}
  finally{setBusy(false)}
 }
 const start=(item:TopoCode)=>{setEdit(item);setOriginalCode(item.code);setVertices([]);setMode('path');setMessage('')}
 const paths=edit?.shape?.paths??[]
 const anchors=edit?.shape?.anchors??[]
 const plot=(x:number,y:number):[number,number]=>[Math.round(x*20)/20,Math.round(y*20)/20]
 const svgPoint=([x,y]:[number,number])=>`${100+x*80},${100-y*80}`
 return <div className="topo-library-editor">
  <h4>Symboles du chantier · {catalog.length}</h4>
  {!enabled&&<p className="hint">L’édition partagée nécessite la mise à jour 020 de la base.</p>}
  <label>Rechercher dans la bibliothèque<input type="search" value={query} onChange={e=>setQuery(e.target.value)}/></label>
  <select aria-label="Code de la bibliothèque" value={edit?.code??''} onChange={e=>{const code=catalog.find(c=>c.code===e.target.value);if(code)start(code)}}>
   <option value="">Choisir un symbole</option>
   {results.map(code=><option key={code.code} value={code.code}>{code.family} · {code.label} · {code.code}</option>)}
  </select>
  <button className="ghost" disabled={!enabled||busy} onClick={()=>start(blank)}>Ajouter un symbole</button>
  {edit&&<>
   <div className="topo-form-pair">
    <label>Code<input readOnly={Boolean(originalCode)} value={edit.code} maxLength={40} onChange={e=>setEdit({...edit,code:e.target.value.toUpperCase()})}/></label>
    <label>Nom du symbole<input value={edit.label} maxLength={100} onChange={e=>setEdit({...edit,label:e.target.value})}/></label>
    <label>Catégorie<input value={edit.family} maxLength={40} onChange={e=>setEdit({...edit,family:e.target.value})}/></label>
    <label>Calque DXF<input value={edit.layer} maxLength={60} placeholder="Déduit du code" onChange={e=>setEdit({...edit,layer:e.target.value})}/></label>
    <label>Couleur<input type="color" value={edit.color} onChange={e=>setEdit({...edit,color:e.target.value})}/></label>
    <label>Géométrie<select value={edit.geometry} onChange={e=>{setVertices([]);setEdit({...edit,geometry:e.target.value as Geometry,shape:undefined})}}>
     {Object.entries(GEOMETRY_LABEL).map(([key,label])=><option key={key} value={key}>{label}</option>)}
    </select></label>
   </div>
   {edit.covadis&&<p className="hint">Nuwa {edit.covadis.code} · Covadis {edit.covadis.asset||edit.covadis.layer}</p>}
   {(edit.geometry==='point'||edit.geometry==='pair')&&<>
    <svg viewBox="0 0 200 200" className="topo-symbol-pad" aria-label="Zone de dessin du symbole" onPointerDown={e=>{
     if(!enabled)return
     const bounds=e.currentTarget.getBoundingClientRect()
     const point=plot(((e.clientX-bounds.left)/bounds.width-.5)*2.5,(.5-(e.clientY-bounds.top)/bounds.height)*2.5)
     if(mode==='anchor'&&edit.geometry==='pair')setEdit({...edit,shape:{...edit.shape,paths,anchors:[...anchors.slice(-1),point]}})
     else if(vertices.length<128)setVertices([...vertices,point])
    }}>
     <path d="M 0 100 H 200 M 100 0 V 200" stroke="#688592" strokeDasharray="3 4"/>
     {paths.map((path,i)=><polyline key={i} points={[...path.points,...(path.closed?[path.points[0]]:[])].map(svgPoint).join(' ')} stroke={edit.color} strokeWidth="2" fill="none"/>)}
     {vertices.length>0&&<polyline points={vertices.map(svgPoint).join(' ')} stroke="#fff" strokeWidth="2" fill="none"/>}
     {anchors.map((point,i)=><g key={i} transform={'translate('+svgPoint(point)+')'}><circle r="8" fill="#ffb63f"/><text textAnchor="middle" y="4" fontSize="10">{i+1}</text></g>)}
    </svg>
    <div className="topo-toolbar-actions">
     <button className="ghost" disabled={!enabled} aria-pressed={mode==='path'} onClick={()=>setMode('path')}>Tracer</button>
     {edit.geometry==='pair'&&<button className="ghost" disabled={!enabled} aria-pressed={mode==='anchor'} onClick={()=>{setMode('anchor');setEdit({...edit,shape:{...edit.shape,paths,anchors:[]}})}}>Placer les ancrages 1 et 2</button>}
     {[false,true].map(closed=><button key={String(closed)} className="ghost" disabled={!enabled||vertices.length<(closed?3:2)||paths.length>=24} onClick={()=>{
      setEdit({...edit,shape:{...edit.shape,paths:[...paths,{points:vertices,closed}]}});setVertices([])
     }}>{closed?'Fermer le tracé':'Ajouter le tracé'}</button>)}
     <button className="ghost" disabled={!enabled} onClick={()=>{setVertices([]);setEdit({...edit,shape:undefined})}}>Effacer le dessin</button>
    </div>
   </>}
   <canvas width={104} height={104} ref={canvas=>{if(canvas)drawTopoSymbol(canvas,{definition:edit,dn:edit.shape?.defaultDn??null,rotation:0},true)}} aria-label={edit.label||'Aperçu du symbole'}/>
   <div className="topo-toolbar-actions">
    <button disabled={!enabled||busy||Boolean(vertices.length)} onClick={()=>{
     try{
      if(!originalCode&&catalog.some(item=>item.code===edit.code))throw Error('Ce code existe déjà sur le chantier.')
      const [code]=parseTopoLibrary({version:1,codes:[{...edit,layer:edit.layer||'TOPO_'+edit.code}]})
      void run({version:1,hidden:library.hidden.filter(key=>key!==code.code),codes:[...library.codes.filter(c=>c.code!==code.code),code]})
     }catch(e){setMessage(e instanceof Error?e.message:String(e))}
    }}>Enregistrer le symbole</button>
    {catalog.some(c=>c.code===edit.code)&&!['DRTK','BATH_FOND'].includes(edit.code)&&<button className="ghost" disabled={!enabled||busy} onClick={()=>void run({
     version:1,hidden:[...new Set([...library.hidden,edit.code])],codes:library.codes
    })}>Retirer du chantier</button>}
   </div>
  </>}
  {library.hidden.length>0&&<details><summary>Symboles retirés</summary>{library.hidden.map(key=><button key={key} className="ghost" disabled={!enabled||busy} onClick={()=>void run({...library,hidden:library.hidden.filter(code=>code!==key)})}>Rétablir {key}</button>)}</details>}
  {message&&<p role="status">{message}</p>}
 </div>
}

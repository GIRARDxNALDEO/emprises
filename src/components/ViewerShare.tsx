import {useRef,useState} from 'react'
import {openViewerProject,sealViewerProject} from '../lib/viewerBundle'
import type {ViewerProject} from '../lib/viewerStorage'

export function ViewerShare({source,project,onOpen}:{source?:File;project:ViewerProject;onOpen:(file:File,project:ViewerProject)=>void}){
 const input=useRef<HTMLInputElement>(null)
 const [password,setPassword]=useState('')
 const [pending,setPending]=useState(false)
 const [status,setStatus]=useState('')
 async function process(file?:File){
  const key=password
  if(pending||key.length<10)return
  setPending(true);setStatus('')
  try{
   if(file){
    const imported=await openViewerProject(file,key)
    onOpen(imported.source,imported.project)
    setStatus('Fichier déchiffré. Ouverture du projet…')
   }else if(source){
    const encrypted=await sealViewerProject(source,project,key)
    const url=URL.createObjectURL(encrypted)
    const link=document.createElement('a')
    link.href=url;link.download=source.name+'.emviewer'
    link.click()
    window.setTimeout(()=>URL.revokeObjectURL(url),30_000)
    setStatus('Le fichier chiffré est prêt à être transmis.')
   }
   setPassword('')
  }catch(e){setStatus(e instanceof Error?e.message:'Impossible de traiter le projet chiffré.')}
  finally{setPending(false)}
 }
 return <details className="viewer-adjustments">
  <summary>Partage par fichier chiffré</summary>
  <div className="viewer-toolbar viewer-filters">
   <label>Phrase secrète (10 caractères minimum)<input type="password" autoComplete="new-password" value={password}
    onChange={e=>setPassword(e.target.value)}/></label>
   {source&&<button type="button" className="ghost" disabled={pending||password.length<10} onClick={()=>void process()}>Exporter le projet chiffré</button>}
   <button type="button" className="ghost" disabled={pending||password.length<10} onClick={()=>input.current?.click()}>Ouvrir un projet chiffré</button>
   <input ref={input} type="file" accept=".emviewer" hidden onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void process(file)}}/>
  </div>
  <p className="hint">Le fichier contient les données et les annotations. Transmets la phrase secrète par un autre canal.</p>
  {(pending||status)&&<p role="status">{pending?'Traitement du fichier chiffré…':status}</p>}
 </details>
}

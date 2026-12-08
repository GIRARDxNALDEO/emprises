import {makeRelayCode} from '../lib/topoRelay'
import {useState} from 'react'
import {androidReceiverDevice,newReceiver,receiverAvailable,validReceiver,type Receiver} from '../lib/topoReceiver'

const labels:Record<Receiver['transport'],string>={serial:'Port série (NMEA)',bt:'Bluetooth classique (SPP / NMEA)',ble:'Bluetooth Low Energy (BLE / NMEA)',tcp:'TCP via passerelle',udp:'UDP via passerelle',relay:'Passerelle Emprises sur PC'}

export function TopoReceiverForm({profiles,save,connect,connecting}:{profiles:Receiver[];save:(profiles:Receiver[])=>void;connect:(receiver:Receiver)=>void;connecting:boolean}){
 const [copied,setCopied]=useState(false)
 const [edit,setEdit]=useState<Receiver|null>(null)
 const android=androidReceiverDevice()
 const classic=receiverAvailable('bt')
 const ble=receiverAvailable('ble')
 const installed=window.matchMedia('(display-mode: standalone)').matches
 const browserUrl=new URL(import.meta.env.BASE_URL,location.origin)
 const chromeUrl='intent://'+browserUrl.host+browserUrl.pathname+'#Intent;scheme='+browserUrl.protocol.slice(0,-1)+';package=com.android.chrome;S.browser_fallback_url='+encodeURIComponent(browserUrl.href)+';end'
 const tryReceiver=(receiver:Receiver)=>connect({...receiver,name:receiver.name.trim()||'Antenne GNSS'})
 return <section className="topo-receivers">
  <h4>Mes antennes GNSS</h4>
  {android&&<div className="topo-receivers">
   <p className="hint">Pour une antenne Bluetooth classique, associer d’abord le récepteur dans les réglages Android. Déconnecter ensuite la session Nuwa avant de lancer le sélecteur Emprises.</p>
   <div className="topo-toolbar-actions">
    {classic&&<button className="ghost" disabled={connecting} onClick={()=>tryReceiver(newReceiver('bt'))}>Choisir une antenne Bluetooth associée</button>}
    {ble&&<button className="ghost" disabled={connecting} onClick={()=>setEdit(newReceiver('ble'))}>Configurer une antenne BLE</button>}
    {(installed||!classic)&&<a href={chromeUrl}>Ouvrir Emprises dans Chrome</a>}
   </div>
   {!classic&&<p className="hint">Le port Bluetooth classique est indisponible dans cette session. Essayer Chrome à jour dans un onglet.</p>}
  </div>}
  {!android&&!classic&&!ble&&<p className="hint">Sur iPhone, utiliser Lier une antenne via un PC pour recevoir le GNSS externe. Le GPS intégré reste disponible.</p>}
  {profiles.map(profile=><div key={profile.id} className="topo-layer-row">
   <span><strong>{profile.name}</strong><br/>{labels[profile.transport]}{profile.model?' · '+profile.model:''}</span>
   <div className="topo-toolbar-actions">
    <button className="ghost" disabled={connecting||!receiverAvailable(profile.transport)} onClick={()=>connect(profile)}>Connecter</button>
    <button className="ghost" onClick={()=>setEdit(profile)}>Modifier</button>
   </div>
  </div>)}
  <div className="topo-toolbar-actions">
   <button className="ghost" onClick={()=>setEdit(newReceiver())}>Ajouter une antenne</button>
   <button className="ghost" disabled={!receiverAvailable('relay')} onClick={()=>{setCopied(false);setEdit({...newReceiver('relay'),name:'Antenne via PC',endpoint:makeRelayCode()})}}>Lier une antenne via un PC</button>
  </div>
  {edit&&<>
   <label>Nom du profil<input value={edit.name} maxLength={70} onChange={e=>setEdit({...edit,name:e.target.value})}/></label>
   <label>Modèle (facultatif)<input value={edit.model} maxLength={70} placeholder="Tersus LUKA" onChange={e=>setEdit({...edit,model:e.target.value})}/></label>
   <label>Type de connexion<select value={edit.transport} onChange={e=>setEdit({...edit,transport:e.target.value as Receiver['transport']})}>
    {Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label}</option>)}
   </select></label>
   {['serial','bt'].includes(edit.transport)&&<label>Débit (bauds)<input type="number" value={edit.baud||''} onChange={e=>setEdit({...edit,baud:e.target.valueAsNumber})}/></label>}
   {edit.transport==='ble'&&<div className="topo-form-pair">
    <label>UUID du service<input value={edit.service} onChange={e=>setEdit({...edit,service:e.target.value})}/></label>
    <label>UUID notifications NMEA<input value={edit.characteristic} onChange={e=>setEdit({...edit,characteristic:e.target.value})}/></label>
   </div>}
   {edit.transport==='relay'&&<div className="topo-receivers">
    <p className="hint">Sur le PC connecté à l’antenne, décompresser la passerelle, ouvrir Lancer.cmd, puis coller le code ci-dessous. Le PC et le téléphone doivent avoir accès à Internet.</p>
    <a href={import.meta.env.BASE_URL+'emprises-gnss-windows.zip'} download>Télécharger la passerelle Windows</a>
    <label>Code de liaison GNSS<input type="password" autoComplete="off" autoCapitalize="none" spellCheck={false} value={edit.endpoint} onChange={e=>{setCopied(false);setEdit({...edit,endpoint:e.target.value})}}/></label>
    <div className="topo-toolbar-actions">
     <button className="ghost" onClick={()=>{setCopied(false);setEdit({...edit,endpoint:makeRelayCode()})}}>Générer un code</button>
     <button className="ghost" disabled={!edit.endpoint} onClick={()=>void navigator.clipboard.writeText(edit.endpoint).then(()=>setCopied(true)).catch(()=>setCopied(false))}>{copied?'Code copié':'Copier le code'}</button>
    </div>
   </div>}
   {['tcp','udp'].includes(edit.transport)&&<><label>Adresse WSS de la passerelle<input type="url" value={edit.endpoint} placeholder="wss://…" onChange={e=>setEdit({...edit,endpoint:e.target.value})}/></label>
    <p className="hint">La passerelle doit transmettre les trames NMEA du récepteur au navigateur. Elle ouvre la connexion TCP ou écoute les datagrammes UDP.</p></>}
   {!receiverAvailable(edit.transport)&&<p className="hint">Le mode {labels[edit.transport]} est indisponible dans cette session.</p>}
   <div className="topo-toolbar-actions">
    <button disabled={!edit.name.trim()||!validReceiver(edit)} onClick={()=>{save([...profiles.filter(p=>p.id!==edit.id),edit]);setEdit(null)}}>Enregistrer le profil</button>
    <button className="ghost" disabled={!validReceiver(edit)||!receiverAvailable(edit.transport)||connecting} onClick={()=>tryReceiver(edit)}>
     {edit.transport==='relay'?'Connecter la passerelle PC':['tcp','udp'].includes(edit.transport)?'Tester la passerelle':edit.transport==='serial'?'Sélectionner le port':edit.transport==='bt'?'Choisir une antenne associée':'Rechercher les appareils BLE à proximité'}</button>
    {profiles.some(p=>p.id===edit.id)&&<button className="ghost" onClick={()=>{save(profiles.filter(p=>p.id!==edit.id));setEdit(null)}}>Retirer le profil</button>}
   </div>
  </>}
  <p className="hint">Le nom diffusé en BLE et l’identifiant USB dépendent du récepteur. Le modèle du profil est renseigné manuellement.</p>
 </section>
}

import {supabase} from './supabase'
import {NmeaDecoder,type GnssFix} from './topoNmea'

const encode=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const decode=(encoded:string)=>Uint8Array.from(atob(encoded.replaceAll('-','+').replaceAll('_','/')),char=>char.charCodeAt(0))
export const makeRelayCode=()=>encode(crypto.getRandomValues(new Uint8Array(32)))
export const validRelayCode=(code:string)=>/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(code.trim())
export const relayAvailable=()=>Boolean(supabase&&crypto.subtle)

export async function connectTopoRelay(code:string,onFix:(fix:GnssFix)=>void,onState:(state:string)=>void){
 if(!supabase||!validRelayCode(code))throw Error('Code de liaison GNSS invalide ou relais indisponible.')
 const secret=decode(code.trim())
 const topicHash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('emprises-gnss-v1:'+code.trim())))
 const key=await crypto.subtle.importKey('raw',secret,{name:'AES-GCM'},false,['decrypt'])
 const topic='gnss-'+encode(topicHash)
 const parser=new NmeaDecoder()
 const decoder=new TextDecoder()
 const client=supabase
 const channel=client.channel(topic,{config:{broadcast:{self:false}}})
 let active=true
 let lastSent=-Infinity
 let lastReceived=0
 let receiving=false
 let queue=Promise.resolve()
 const stop=async()=>{
  if(!active)return
  active=false
  window.clearInterval(watchdog)
  await client.removeChannel(channel)
  onState('GNSS déconnecté')
 }
 const watchdog=window.setInterval(()=>{
  if(receiving&&Date.now()-lastReceived>6000){
   receiving=false
   onState('Relais en attente de nouvelles trames du PC')
  }
 },2000)
 channel.on('broadcast',{event:'gnss'},({payload})=>{
  if(typeof payload?.iv!=='string'||typeof payload.data!=='string'||payload.iv.length!==16||payload.data.length>16000)return
  queue=queue.then(async()=>{
   if(!active)return
   const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(payload.iv)},key,decode(payload.data))
   const message=JSON.parse(decoder.decode(bytes)) as {at:number;lines:unknown}
   if(!Number.isFinite(message.at)||message.at<=lastSent||Math.abs(Date.now()-message.at)>20000||typeof message.lines!=='string')return
   if(!active)return
   lastSent=message.at
   lastReceived=Date.now()
   if(!receiving){receiving=true;onState('Passerelle PC connectée · réception NMEA')}
   for(const line of message.lines.split('\n')){
    const fix=parser.parse(line)
    if(fix)onFix({...fix,captured_at:new Date(Math.min(lastReceived,message.at)).toISOString()})
   }
  }).catch(()=>{/* Reject messages that fail authenticated decryption. */})
 })
 try{
  await new Promise<void>((resolve,reject)=>{
   const timeout=window.setTimeout(()=>reject(Error('Le relais GNSS ne répond pas. Vérifier la connexion Internet.')),12000)
   channel.subscribe((status,error)=>{
    if(!active)return
    if(status==='SUBSCRIBED'){
     window.clearTimeout(timeout)
     onState('Relais connecté · en attente de la passerelle sur le PC')
     resolve()
    }
    if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){
     window.clearTimeout(timeout)
     const failure=error?.message||'Connexion réseau au relais interrompue.'
     onState(failure)
     reject(Error(failure))
    }
   })
  })
 }catch(e){await stop();throw e}
 return stop
}

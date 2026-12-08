import {connectTopoRelay,relayAvailable,validRelayCode} from './topoRelay'
import {NmeaDecoder,type GnssFix} from './topoNmea'
import {connectTopoSerial,serialAvailable} from './topoSerial'

export type Receiver = {
 id:string;name:string;model:string;transport:'serial'|'bt'|'ble'|'tcp'|'udp'|'relay';baud:number;
 endpoint:string;service:string;characteristic:string;
}
export const androidReceiverDevice=()=>/Android/i.test(navigator.userAgent)
export const newReceiver=(transport:Receiver['transport']=androidReceiverDevice()?'bt':'serial'):Receiver=>({
 id:crypto.randomUUID(),name:'',model:'',transport,baud:115200,endpoint:'',
 service:'6e400001-b5a3-f393-e0a9-e50e24dcca9e',characteristic:'6e400003-b5a3-f393-e0a9-e50e24dcca9e'
})
type BleCharacteristic=EventTarget&{value?:DataView;startNotifications():Promise<unknown>;stopNotifications():Promise<unknown>}
type BleDevice=EventTarget&{name?:string;gatt?:{connect():Promise<{
 getPrimaryService(uuid:string):Promise<{getCharacteristic(uuid:string):Promise<BleCharacteristic>}>
}>;disconnect():void}}
const bluetooth=()=>(navigator as Navigator&{bluetooth?:{requestDevice(o:{acceptAllDevices:true;optionalServices:string[]}):Promise<BleDevice>}}).bluetooth
export function receiverAvailable(transport:Receiver['transport']){
 if(transport==='relay')return relayAvailable()
 if(transport==='ble')return typeof bluetooth()?.requestDevice==='function'
 if(transport==='serial'||transport==='bt')return serialAvailable()
 return typeof WebSocket!=='undefined'
}

export function validReceiver(profile:Receiver){
 if(profile.transport==='relay')return validRelayCode(profile.endpoint)
 if(profile.transport==='serial'||profile.transport==='bt')return Number.isInteger(profile.baud)&&profile.baud>=1200&&profile.baud<=2000000
 if(profile.transport==='ble')return [profile.service,profile.characteristic].every(v=>/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(v))
 try{
  const url=new URL(profile.endpoint)
  return url.protocol==='wss:'&&!url.username&&!url.password
 }catch{return false}
}

export async function connectReceiver(profile:Receiver,onFix:(fix:GnssFix)=>void,onState:(state:string)=>void):Promise<()=>Promise<void>>{
 if(profile.transport==='relay')return connectTopoRelay(profile.endpoint,onFix,onState)
 if(profile.transport==='serial'||profile.transport==='bt')return connectTopoSerial(onFix,onState,profile.baud,profile.transport==='bt')
 const parser=new NmeaDecoder()
 const decoder=new TextDecoder()
 let buffer=''
 const ingest=(chunk:string|BufferSource)=>{
  buffer+=typeof chunk==='string'?chunk:decoder.decode(chunk,{stream:true})
  const lines=buffer.split(/[\r\n]+/)
  buffer=(lines.pop()??'').slice(-4096)
  for(const sentence of lines){const fix=parser.parse(sentence);if(fix)onFix(fix)}
 }
 if(profile.transport==='ble'){
  const api=bluetooth()
  if(!api)throw Error('Recherche BLE indisponible sur ce navigateur.')
  const device=await api.requestDevice({acceptAllDevices:true,optionalServices:[profile.service]})
  if(!device.gatt)throw Error('Le récepteur n’expose aucun service BLE.')
  const onDisconnect=()=>onState('GNSS déconnecté')
  device.addEventListener('gattserverdisconnected',onDisconnect)
  try{
   const server=await device.gatt.connect()
   const service=await server.getPrimaryService(profile.service).catch(error=>{
    if(error instanceof DOMException&&error.name==='NotFoundError')throw Error('Cet appareil BLE ne fournit pas le service NMEA configuré. Vérifier son UUID ou utiliser le Bluetooth classique si le récepteur expose un port SPP.')
    throw error
   })
   const characteristic=await service.getCharacteristic(profile.characteristic)
   const notification=()=>{if(characteristic.value)ingest(characteristic.value)}
   characteristic.addEventListener('characteristicvaluechanged',notification)
   await characteristic.startNotifications()
   onState((device.name||profile.name)+' · BLE connecté · attente NMEA')
   return async()=>{
    characteristic.removeEventListener('characteristicvaluechanged',notification)
    device.removeEventListener('gattserverdisconnected',onDisconnect)
    await characteristic.stopNotifications().catch(()=>{})
    device.gatt?.disconnect()
    onDisconnect()
   }
  }catch(e){device.removeEventListener('gattserverdisconnected',onDisconnect);device.gatt.disconnect();throw e}
 }
 const socket=new WebSocket(profile.endpoint)
 socket.binaryType='arraybuffer'
 socket.onmessage=event=>{if(typeof event.data==='string'||event.data instanceof ArrayBuffer)ingest(event.data)}
 await new Promise<void>((resolve,reject)=>{
  const timeout=window.setTimeout(()=>{socket.close();reject(Error('La passerelle GNSS ne répond pas.'))},10000)
  socket.onopen=()=>{clearTimeout(timeout);resolve()}
  socket.onerror=()=>{clearTimeout(timeout);socket.close();reject(Error('Connexion à la passerelle GNSS impossible.'))}
 })
 socket.onclose=()=>onState('GNSS déconnecté')
 socket.onerror=()=>onState('Erreur de la passerelle GNSS')
 onState(profile.name+' · passerelle connectée · attente NMEA')
 return async()=>socket.close()
}

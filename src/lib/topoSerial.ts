import {NmeaDecoder,type GnssFix} from './topoNmea'

type SerialPortLike={
 getInfo?():{usbVendorId?:number;usbProductId?:number;bluetoothServiceClassId?:string|number}
 readable:ReadableStream<Uint8Array>|null
 open(options:{baudRate:number}):Promise<void>
 close():Promise<void>
}
type SerialLike={requestPort(options?:{filters?:{bluetoothServiceClassId:number}[];allowedBluetoothServiceClassIds?:number[]}):Promise<SerialPortLike>}
function available():SerialLike|null{
 const nav=navigator as Navigator&{serial?:SerialLike}
 return nav.serial??null
}
export function serialAvailable(){return Boolean(available())}
/** Connects to a NMEA 0183 stream exposed as a serial COM/USB/Bluetooth RFCOMM port.
 * The receiver must already be configured to emit GGA + GST; no corrections/NTRIP are sent.
 * Returns a stop function; disconnection and page close close the serial port.
 */
export async function connectTopoSerial(
 onFix:(fix:GnssFix)=>void,
 onState:(state:string)=>void,
 baudRate=115200,
 bluetooth=false
):Promise<()=>Promise<void>>{
 const serial=available()
 if(!serial)throw Error('Web Serial indisponible sur ce navigateur. Utilise Chrome/Edge compatible ou un pont GNSS natif.')
 const port=await serial.requestPort(bluetooth?{filters:[{bluetoothServiceClassId:0x1101}],allowedBluetoothServiceClassIds:[0x1101]}:undefined)
 await port.open({baudRate})
 if(!port.readable){await port.close();throw Error('Le port série ne fournit aucun flux de données.')}
 const reader=port.readable.getReader()
 const decoder=new TextDecoder()
 const parser=new NmeaDecoder()
 let active=true,buffer=''
 const info=port.getInfo?.()
 const ids=info?.usbVendorId!=null&&info.usbProductId!=null?` · USB ${info.usbVendorId.toString(16)}:${info.usbProductId.toString(16)}`:''
 onState('GNSS connecté'+ids+' · attente de trames NMEA GGA/GST')
 const stop=async()=>{
  if(!active)return
  active=false
  try{await reader.cancel()}catch{/* Already disconnected */}
  try{reader.releaseLock()}catch{/* Reader already released */}
  try{await port.close()}catch{/* Port may have disconnected */}
  onState('GNSS déconnecté')
 }
 void (async()=>{
  try{
   while(active){
    const {value,done}=await reader.read()
    if(done)break
    buffer+=decoder.decode(value,{stream:true})
    if(buffer.length>32768)buffer=buffer.slice(-4096)
    const sentences=buffer.split(/\r?\n/)
    buffer=sentences.pop()??''
    for(const sentence of sentences){
     const result=parser.parse(sentence)
     if(result)onFix(result)
    }
   }
  }catch(e){if(active)onState('Erreur GNSS : '+(e instanceof Error?e.message:'Connexion interrompue'))}
  finally{
   active=false
   try{reader.releaseLock()}catch{/* No-op */}
   try{await port.close()}catch{/* No-op */}
   onState('GNSS déconnecté')
  }
 })()
 return stop
}

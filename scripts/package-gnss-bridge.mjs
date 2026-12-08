import {readFile, writeFile} from 'node:fs/promises'
import {zipSync, strToU8} from 'fflate'

const url=process.env.VITE_SUPABASE_URL
const key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY
if(!url||!key)throw Error('Missing GNSS relay configuration')
const files={}
for(const name of ['bridge.py','Lancer.cmd','requirements.txt']){
 files[name]=await readFile(new URL('../tools/gnss-bridge/'+name,import.meta.url))
}
files['relais.json']=strToU8(JSON.stringify({url,key},null,2))
await writeFile(new URL('../dist/emprises-gnss-windows.zip',import.meta.url),zipSync(files))

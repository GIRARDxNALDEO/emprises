import {createHash} from 'node:crypto'
import {readFile, writeFile} from 'node:fs/promises'

const file = new URL('../public/RAF20.tac', import.meta.url)
const expected = '4196c68d1a5789c04f2ee104417462bcd5c3c70d83c9a64ca68467424e8c38ea'
let content = await readFile(file).catch(error => {
 if (error.code !== 'ENOENT') throw error
 return null
})
if (!content) {
 const response = await fetch('https://raw.githubusercontent.com/ignfab/raf20-ign-howto/ffc3f50c34891c19eea5f92c8f8076d512fc325b/RAF20.tac', {signal: AbortSignal.timeout(30000)})
 if (!response.ok) throw Error('Téléchargement de RAF20 impossible (HTTP '+response.status+')')
 content = Buffer.from(await response.arrayBuffer())
}
if (createHash('sha256').update(content).digest('hex') !== expected) throw Error('Empreinte de RAF20 différente de la grille de référence')
await writeFile(file, content)

import sharp from 'sharp'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
const file=await readFile(join('public','emprises-icon.svg'))
for(const px of [16,32,180,192,512]){
 const filename=px===180?'apple-touch-icon.png':px===16?'favicon-16.png':px===32?'favicon-32.png':`icon-${px}.png`
 await sharp(file,{density:300}).resize(px,px).png({compressionLevel:9}).toFile(join('public',filename))
 console.log('Created',filename)
}

const supported=/\.(las|laz|tif|tiff|jpe?g|png|webp)$/i
const raster=/\.(tiff?|jpe?g|png|webp)$/i
const key=(file:File)=>(file.webkitRelativePath||file.name).toLowerCase()
export const viewerSources=(files:File[])=>files.filter(file=>supported.test(file.name))
export function matchingWorldFile(source:File,files:File[]){
 if(!raster.test(source.name))return undefined
 const path=key(source)
 const dot=path.lastIndexOf('.'),stem=path.slice(0,dot),ext=path.slice(dot+1)
 const short=ext[0]+ext.at(-1)+'w'
 const candidates=[stem+'.'+short,stem+'.'+ext+'w',stem+'.wld',stem+'.'+short+'x',path+'.wld']
 return candidates.map(name=>files.find(file=>key(file)===name)).find(Boolean)
}

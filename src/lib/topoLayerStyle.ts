export type ReferenceStyle={
 stroke:string;fill:string;weight:number;opacity:number;fillOpacity:number;radius:number;marker:'circle'|'square'|'triangle'|'diamond';dash:boolean
}
export const referenceStyle=(stroke='#ffbf3f'):ReferenceStyle=>({stroke,fill:stroke,weight:2,opacity:1,fillOpacity:.2,radius:5,marker:'circle',dash:false})

function color(value:string|undefined){
 if(!value)return null
 if(/^#[0-9a-f]{6}$/i.test(value))return {color:value,alpha:1}
 const rgb=value.split(',').map(Number)
 if((rgb.length===3||rgb.length===4)&&rgb.every(n=>Number.isInteger(n)&&n>=0&&n<=255)){
  return {color:'#'+rgb.slice(0,3).map(n=>n.toString(16).padStart(2,'0')).join(''),alpha:(rgb[3]??255)/255}
 }
 return null
}
const bounded=(value:string|undefined,backup:number,max:number,scale=1)=>{
 const parsed=value?Number(value)*scale:NaN
 return Number.isFinite(parsed)?Math.max(0,Math.min(max,parsed)):backup
}
export function readReferenceStyle(xml:string):ReferenceStyle{
 if(xml.length>250000)throw Error('Fichier de style trop volumineux.')
 // QGIS writes an external DTD declaration. Simple styles do not need that definition.
 const content=xml.replace(/<!DOCTYPE\s+[\w:.-]+(?:\s+(?:PUBLIC|SYSTEM)\s+(?:"[^"]*"|'[^']*')(?:\s+(?:"[^"]*"|'[^']*'))?)?\s*>/i,'')
 if(/<!DOCTYPE|<!ENTITY/i.test(content))throw Error('Déclaration XML de style non prise en charge.')
 const root=new DOMParser().parseFromString(content,'application/xml')
 if(root.querySelector('parsererror'))throw Error('Le fichier de style XML est illisible.')
 const qml=root.querySelector('renderer-v2')
 const nodes=(name:string)=>Array.from(root.getElementsByTagNameNS('*',name))
 const options:Record<string,string>={}
 const base=referenceStyle()
 if(qml){
  const layers=qml.querySelectorAll('symbols > symbol > layer')
  const layer=layers[0]
  if(qml.getAttribute('type')!=='singleSymbol'||layers.length!==1||!['SimpleMarker','SimpleLine','SimpleFill'].includes(layer?.getAttribute('class')??''))throw Error('Seul le rendu QML à symbole simple est pris en charge.')
  for(const entry of layer.querySelectorAll('Option[name],prop[k]')){
   const name=entry.getAttribute('name')??entry.getAttribute('k')
   const value=entry.getAttribute('value')??entry.getAttribute('v')
   if(name&&value!==null)options[name]=value
  }
  const line=layer.getAttribute('class')==='SimpleLine'
  const stroke=color(line?options.line_color:options.outline_color)
  const fill=color(options.color)
  const marker=options.name
  return {...base,stroke:stroke?.color??fill?.color??base.stroke,fill:fill?.color??base.fill,
   opacity:options.outline_style==='no'&&!line?0:stroke?.alpha??1,fillOpacity:options.style==='no'?0:fill?.alpha??base.fillOpacity,
   weight:bounded(line?options.line_width:options.outline_width,2,12,3.78),radius:bounded(options.size,5,20,1.89),
   marker:marker==='square'||marker==='triangle'||marker==='diamond'?marker:'circle',dash:/dash/.test(options.line_style??options.outline_style??'')}
 }
 const symbols=['PointSymbolizer','LineSymbolizer','PolygonSymbolizer'].flatMap(nodes)
 if(nodes('Rule').length!==1||symbols.length!==1||nodes('Filter').length||nodes('ExternalGraphic').length)throw Error('Seuls les SLD à une règle et symbole simple sont pris en charge.')
 for(const entry of [...nodes('CssParameter'),...nodes('SvgParameter')]){
  const name=entry.getAttribute('name')
  if(name)options[name]=entry.textContent?.trim()??''
 }
 const marker=nodes('WellKnownName')[0]?.textContent?.trim()
 return {...base,stroke:color(options.stroke)?.color??base.stroke,fill:color(options.fill)?.color??base.fill,
  weight:bounded(options['stroke-width'],2,12),opacity:bounded(options['stroke-opacity'],1,1),
  fillOpacity:bounded(options['fill-opacity'],base.fillOpacity,1),radius:bounded(nodes('Size')[0]?.textContent??undefined,5,20,.5),
  marker:marker==='square'||marker==='triangle'||marker==='diamond'?marker:'circle',dash:Boolean(options['stroke-dasharray'])}
}

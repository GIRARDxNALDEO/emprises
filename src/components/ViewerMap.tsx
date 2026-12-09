import {viewerProjection} from '../lib/viewerProjection'
import {useEffect,useMemo,useRef} from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {inCuts,prepareCuts} from '../lib/viewerCuts'
import {colorForClass,inBox} from '../lib/viewerGeometry'
import type {RasterGeo,ViewerBounds,ViewerColor,ViewerCut,ViewerData} from '../lib/viewerTypes'

const osm='https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
const ign='https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg'
export type ViewerBackground='plan'|'ign'|'none'

type Props={data:ViewerData;epsg:number|null;affine:RasterGeo['affine']|null;background:ViewerBackground;baseOpacity:number;opacity:number;
 recenter:number;color:ViewerColor;hidden:ReadonlySet<number>;clip:ViewerBounds|null;cuts:ViewerCut[]}
type Pixel=[number,number]
type MapPoint={position:Pixel;index:number}
function altitudeColor(t:number){return 'hsl('+Math.round(230*(1-Math.max(0,Math.min(1,t))))+' 92% 63%)'}
export function ViewerMap({data,epsg,affine,background,baseOpacity,opacity,color,hidden,clip,cuts,recenter}:Props){
 const host=useRef<HTMLDivElement>(null)
 const api=useRef<{map:L.Map;layer:L.TileLayer|null;draw:()=>void;fit:()=>void}|null>(null)
 const transform=useMemo(()=>viewerProjection(epsg),[epsg])
 const prepared=useMemo(()=>{
  if(!transform)return null
  const toPixel=(x:number,y:number):Pixel=>{
   try{
    const [lon,lat]=transform.forward([x,y])
    if(!Number.isFinite(lon)||!Number.isFinite(lat)||Math.abs(lon)>180||Math.abs(lat)>85.051)return [NaN,NaN]
    const p=L.CRS.EPSG3857.latLngToPoint(L.latLng(lat,lon),0)
    return [p.x,p.y]
   }catch{return [NaN,NaN]}
  }
  const points:MapPoint[]=[]
  if(data.kind==='cloud'){
   const count=data.positions.length/3,step=Math.max(1,Math.ceil(count/130000))
   for(let i=0;i<count;i+=step){const p=toPixel(data.positions[i*3]+data.origin[0],data.positions[i*3+1]+data.origin[1]);if(Number.isFinite(p[0]))points.push({position:p,index:i})}
   return points.length?{points,grid:null,image:null}:null
  }
  if(!affine)return null
  const [a,b,c,d,e,f]=affine,grid:Pixel[][]=[]
  const n=8
  for(let row=0;row<=n;row++){
   const line:Pixel[]=[]
   for(let col=0;col<=n;col++){
    const x=col*data.sourceWidth/n,y=row*data.sourceHeight/n,p=toPixel(a*x+b*y+c,d*x+e*y+f)
    if(!Number.isFinite(p[0]))return null
    line.push(p);points.push({position:p,index:0})
   }
   grid.push(line)
  }
  const image=document.createElement('canvas')
  image.width=data.image.width;image.height=data.image.height
  const g=image.getContext('2d')
  if(!g)return null
  g.setTransform(1,0,0,-1,0,image.height);g.drawImage(data.image,0,0)
  return {points,grid,image}
 },[data,affine,transform])
 const preparedCuts=useMemo(()=>prepareCuts(cuts),[cuts])
 const live=useRef({opacity,color,hidden,clip,preparedCuts})
 live.current={opacity,color,hidden,clip,preparedCuts}
 useEffect(()=>{
  if(!host.current||!prepared)return
  const element=host.current
  const map=L.map(element,{zoomControl:true,zoomAnimation:false,fadeAnimation:false,preferCanvas:true,maxZoom:24})
  const layerCanvas=L.DomUtil.create('canvas','viewer-map-overlay')
  layerCanvas.setAttribute('aria-hidden','true')
  let raf=0
  let xmin=Infinity,ymin=Infinity,xmax=-Infinity,ymax=-Infinity
  for(const {position:[x,y]} of prepared.points){xmin=Math.min(xmin,x);xmax=Math.max(xmax,x);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y)}
  const ll=(x:number,y:number)=>L.CRS.EPSG3857.pointToLatLng(L.point(x,y),0)
  const bounds=L.latLngBounds(ll(xmin,ymax),ll(xmax,ymin))
  const fit=()=>map.fitBounds(bounds,{padding:[35,35],maxZoom:21,animate:false})
  fit()
  map.getPanes().overlayPane.appendChild(layerCanvas)
  const ctx=layerCanvas.getContext('2d')!
  function draw(){
   cancelAnimationFrame(raf)
   raf=requestAnimationFrame(()=>{
    const size=map.getSize(),dpr=Math.min(devicePixelRatio,1.5)
    layerCanvas.style.width=size.x+'px';layerCanvas.style.height=size.y+'px'
    layerCanvas.width=size.x*dpr;layerCanvas.height=size.y*dpr
    ctx.setTransform(dpr,0,0,dpr,0,0)
    layerCanvas.style.opacity=String(live.current.opacity)
    const scale=map.options.crs!.scale(map.getZoom())/map.options.crs!.scale(0)
    const topLeft=map.containerPointToLayerPoint(L.point(0,0))
    L.DomUtil.setPosition(layerCanvas,topLeft)
    const origin=map.getPixelOrigin().add(topLeft)
    const toScreen=([x,y]:Pixel):Pixel=>[x*scale-origin.x,y*scale-origin.y]
    if(data.kind==='cloud'){
     ctx.globalAlpha=1
     const span=Math.max(.001,data.bounds.max[2]-data.bounds.min[2])
     for(const {position,index:i} of prepared!.points){
      if(live.current.hidden.has(data.classes[i])||!inBox(data.positions[i*3],data.positions[i*3+1],data.positions[i*3+2],live.current.clip)||!inCuts(data.positions[i*3],data.positions[i*3+1],data.positions[i*3+2],live.current.preparedCuts))continue
      const x=position[0]*scale-origin.x,y=position[1]*scale-origin.y
      if(x<0||y<0||x>size.x||y>size.y)continue
      const intensity=Math.round(data.intensity[i]/257)
      ctx.fillStyle=live.current.color==='class'?colorForClass(data.classes[i]):live.current.color==='altitude'?altitudeColor((data.positions[i*3+2]+data.origin[2]-data.bounds.min[2])/span):
       live.current.color==='intensity'?'rgb('+intensity+' '+intensity+' '+intensity+')':
       data.colors?'rgb('+data.colors[i*3]+' '+data.colors[i*3+1]+' '+data.colors[i*3+2]+')':'#67dad3'
      ctx.fillRect(x-1,y-1,2.4,2.4)
     }
    }else if(prepared!.grid&&prepared!.image){
     const grid=prepared!.grid,image=prepared!.image,n=grid.length-1,dx=image.width/n,dy=image.height/n
     const p=grid.map(row=>row.map(toScreen))
     ctx.globalAlpha=1
     for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const a=p[j][i],b=p[j][i+1],c=p[j+1][i],d=p[j+1][i+1]
      triangle(ctx,image,a,b,c,i*dx,j*dy,dx,dy,false)
      triangle(ctx,image,d,c,b,(i+1)*dx,(j+1)*dy,dx,dy,true)
     }
    }
   })
  }
  api.current={map,layer:null,draw,fit}
  map.on('move zoom zoomend viewreset resize',draw)
  const observer=new ResizeObserver(()=>{map.invalidateSize({pan:false});draw()});observer.observe(element)
  draw()
  return ()=>{observer.disconnect();cancelAnimationFrame(raf);api.current=null;layerCanvas.remove();map.remove()}
 },[prepared,data])
 useEffect(()=>{
  const current=api.current
  if(!current)return
  current.layer?.remove()
  current.layer=background==='none'?null:L.tileLayer(background==='ign'?ign:osm,{maxZoom:24,maxNativeZoom:19,
   attribution:background==='ign'?'Orthophotographie © IGN':'© OpenStreetMap contributors'}).addTo(current.map)
 },[prepared,background])
 useEffect(()=>{api.current?.layer?.setOpacity(baseOpacity);api.current?.draw()},[prepared,background,baseOpacity,opacity,color,hidden,clip,preparedCuts])
 useEffect(()=>{if(recenter)api.current?.fit()},[recenter])
 if(!prepared)return <p className="viewer-alert" role="status">Pour contrôler le calage sur la carte, indique un SCR pris en charge{data.kind==='raster'?' et une transformation de calage (GeoTIFF ou fichier de calage)':''}.</p>
 return <div className="viewer-map-stage"><div ref={host} className="viewer-map" aria-label="Carte de contrôle du calage"/></div>
}
function triangle(ctx:CanvasRenderingContext2D,image:HTMLCanvasElement,a:Pixel,b:Pixel,c:Pixel,sx:number,sy:number,dx:number,dy:number,reverse:boolean){
 const sign=reverse?-1:1,ux=(b[0]-a[0])/(sign*dx),uy=(b[1]-a[1])/(sign*dx),vx=(c[0]-a[0])/(sign*dy),vy=(c[1]-a[1])/(sign*dy)
 ctx.save()
 ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.lineTo(...c);ctx.closePath();ctx.clip()
 ctx.transform(ux,uy,vx,vy,a[0]-ux*sx-vx*sy,a[1]-uy*sx-vy*sy)
 const x=reverse?sx-dx:sx,y=reverse?sy-dy:sy
 ctx.drawImage(image,x,y,dx,dy,x,y,dx,dy)
 ctx.restore()
}

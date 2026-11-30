import {useEffect,useState} from 'react'
import {Download,FileText,RefreshCw} from 'lucide-react'
import type {ZoneJson} from '../lib/exports'
import {supabase} from '../lib/supabase'
import {getBrandAsset} from '../lib/sharedAssets'
type Company='NALDEO'|'RHOTOR'
type Affaire={id:string,reference:string,title:string,client:string,commune:string}
type Estimate={id:string,total_ht:number,surface_ha:number,gcp_count:number,created_at:string}
type Line={label:string,quantity:number,unit:string,unit_price:number,total_ht:number}
type Props={affaire:Affaire,zones:ZoneJson[],company:Company,estimateRevision:number}
const esc=(x:string)=>x.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c))
const eur=(value:number)=>Number(value).toLocaleString('fr-FR',{style:'currency',currency:'EUR'})
const fmt=(value:number)=>Number(value).toLocaleString('fr-FR',{maximumFractionDigits:3})
type Point=[number,number]
function mapMarkup(zones:ZoneJson[]){
 const pts:Point[]=[]
 for(const z of zones){
  if(z.geometry.type!=='Polygon'&&z.geometry.type!=='MultiPolygon')continue
  const polys=(z.geometry.type==='Polygon'?[z.geometry.coordinates]:z.geometry.coordinates) as number[][][][]
  for(const poly of polys)for(const ring of poly)for(const p of ring)if(Number.isFinite(p[0])&&Number.isFinite(p[1]))pts.push([p[0],p[1]])
 }
 if(!pts.length)return null
 const W=960,H=485,pad=65
 const lx=(lon:number,z:number)=>(lon+180)/360*2**z
 const ly=(lat:number,z:number)=>(1-Math.log(Math.tan(lat*Math.PI/180)+1/Math.cos(lat*Math.PI/180))/Math.PI)/2*2**z
 const minLon=Math.min(...pts.map(p=>p[0])),maxLon=Math.max(...pts.map(p=>p[0]))
 const minLat=Math.min(...pts.map(p=>p[1])),maxLat=Math.max(...pts.map(p=>p[1]))
 let zoom=17
 while(zoom>2){if((lx(maxLon,zoom)-lx(minLon,zoom))*256<W-pad*2&&(ly(minLat,zoom)-ly(maxLat,zoom))*256<H-pad*2)break;zoom--}
 const cx=lx((minLon+maxLon)/2,zoom)*256,cy=ly((minLat+maxLat)/2,zoom)*256
 const px=(lon:number)=>lx(lon,zoom)*256-cx+W/2
 const py=(lat:number)=>ly(lat,zoom)*256-cy+H/2
 const merc=20037508.342789244
 const toMeters=(tile:number)=>((tile/2**zoom)*2-1)*merc
 const left=toMeters((cx-W/2)/256),right=toMeters((cx+W/2)/256)
 const top=-toMeters((cy-H/2)/256),bottom=-toMeters((cy+H/2)/256)
 const url=new URL('https://data.geopf.fr/wms-r/wms')
 Object.entries({SERVICE:'WMS',VERSION:'1.3.0',REQUEST:'GetMap',LAYERS:'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2',STYLES:'',FORMAT:'image/png',CRS:'EPSG:3857',BBOX:[left,bottom,right,top].join(','),WIDTH:String(W),HEIGHT:String(H)}).forEach(([k,v])=>url.searchParams.set(k,v))
 const shapes=zones.map((z,i)=>{
  const polygons=(z.geometry.type==='Polygon'?[z.geometry.coordinates]:z.geometry.type==='MultiPolygon'?z.geometry.coordinates:[]) as number[][][][]
  return polygons.map(poly=>'<path d="'+poly.map(ring=>ring.map((p,j)=>(j?'L':'M')+px(p[0]).toFixed(2)+','+py(p[1]).toFixed(2)).join(' ')+'Z').join(' ')+'" fill="#0caaa4" fill-opacity=".12" stroke="'+(i%2===0?'#089eaa':'#df8359')+'" stroke-width="3" fill-rule="evenodd"/>').join('')
 }).join('')
 return {image:url.toString(),svg:'<svg viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none">'+shapes+'</svg>'}
}
export function SimpleEstimate({affaire,zones,company,estimateRevision}:Props){
 const [estimate,setEstimate]=useState<Estimate|null>(null)
 const [lines,setLines]=useState<Line[]>([])
 const [error,setError]=useState('')
 const [loading,setLoading]=useState(false)
 const [logo,setLogo]=useState('')
 useEffect(()=>{let active=true;void getBrandAsset(company==='NALDEO'?'logos/naldeo-logo':'logos/rhotor-logo').then(url=>{if(active)setLogo(url??'')});return()=>{active=false}},[company])
 useEffect(()=>{
  if(!supabase)return
  let active=true;setLoading(true);setError('');setEstimate(null);setLines([])
  void (async()=>{
   try{
    const missions=await supabase!.from('missions').select('id').eq('affaire_id',affaire.id)
    if(missions.error)throw missions.error
    const ids=(missions.data??[]).map(x=>x.id)
    if(!ids.length)return
    const latest=await supabase!.from('estimates').select('id,total_ht,surface_ha,gcp_count,created_at').in('mission_id',ids).order('created_at',{ascending:false}).limit(1).maybeSingle()
    if(latest.error)throw latest.error
    if(!latest.data)return
    const details=await supabase!.from('estimate_lines').select('label,quantity,unit,unit_price,total_ht').eq('estimate_id',latest.data.id).order('sort_order')
    if(details.error)throw details.error
    if(active){setEstimate(latest.data as Estimate);setLines((details.data??[]) as Line[])}
   }catch(e){if(active)setError(e instanceof Error?e.message:'Impossible de récupérer le chiffrage.')}
   finally{if(active)setLoading(false)}
  })()
  return()=>{active=false}
 },[affaire.id,estimateRevision])
 function print(){
  if(!estimate)return
  const map=mapMarkup(zones)
  const brand=logo||(company==='RHOTOR'?new URL(`${import.meta.env.BASE_URL}rhotor-logo.png`,window.location.origin).href:'')
  const rows=lines.map((l,i)=>`<tr><td class="seq">${i+1}</td><td>${esc(l.label)}</td><td class="qty">${fmt(l.quantity)}</td><td>${esc(l.unit)}</td><td class="price">${eur(l.unit_price)}</td><td class="price"><strong>${eur(l.total_ht)}</strong></td></tr>`).join('')
  const html=`<!doctype html><html lang="fr"><head><meta charset="utf-8"/><title>Chiffrage ${esc(affaire.reference)}</title>
  <style>@page{size:A4 portrait;margin:0}*{box-sizing:border-box}body{margin:0;color:#163445;background:#e8eef0;font:11px Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .bar{max-width:210mm;margin:0 auto 15px;background:#dcefeb;padding:12px 20px;display:flex;justify-content:space-between;align-items:center}.bar button{background:#087f85;color:white;padding:10px 15px;border:0;border-radius:6px;cursor:pointer}
  .sheet{background:#fff;margin:0 auto 20px;width:210mm;min-height:297mm;padding:15mm 15mm 11mm;box-shadow:0 12px 40px #1233}
  .top{display:flex;align-items:center;justify-content:space-between;gap:15mm;border-bottom:2px solid #148c95;padding-bottom:8mm;margin-bottom:8mm}
  .brand{max-width:55mm;max-height:22mm;object-fit:contain;display:block}.wordmark{font-size:23px;font-weight:bold;color:#376a7d}
  .tag{font-size:9px;color:#0b8d95;font-weight:800;letter-spacing:1.6px}.top h1{font-size:25px;margin:3mm 0 2mm;letter-spacing:-.8px}
  .meta{display:flex;gap:15mm;font-size:10px;color:#4f7280;line-height:1.6;margin:3mm 0 8mm}.meta b{display:block;color:#193e4f;font-size:11px}
  .metric{display:grid;grid-template-columns:repeat(3,1fr);gap:4mm;margin-bottom:7mm}.metric div{border:1px solid #e0eaed;padding:4mm;background:#f5f9fa}.metric span{display:block;color:#678591;font-size:9px;text-transform:uppercase;letter-spacing:1px}.metric b{font-size:17px;display:block;margin-top:2mm}
  h2{font-size:13px;border-left:3px solid #119da3;padding-left:9px;margin:9mm 0 4mm}
  table{width:100%;border-collapse:collapse;font-size:10px}th{text-align:left;background:#133e4d;color:white;padding:9px 7px;font-size:9px}td{padding:10px 7px;border-bottom:1px solid #e1eaed}tr:nth-child(even){background:#f6fafb}
  .seq{color:#7d99a3}.qty,.price{text-align:right}.price{white-space:nowrap}
  .total{display:flex;justify-content:space-between;align-items:center;background:#133e4d;color:white;padding:15px 19px;margin-top:5mm;font-weight:700;font-size:13px}.total strong{font-size:20px}
  .map{height:74mm;position:relative;overflow:hidden;border:1px solid #d5e0e5;background:#f0f3f5}.map img,.map svg{width:100%;height:100%;position:absolute;inset:0}.map svg{pointer-events:none}
  .note{font-size:9px;line-height:1.5;color:#6b8995}footer{margin-top:8mm;border-top:1px solid #d2e0e5;padding-top:4mm;display:flex;justify-content:space-between;gap:15mm}
  @media print{body{background:white}.bar{display:none}.sheet{margin:0;box-shadow:none;break-after:avoid}}
  </style></head><body><div class="bar">Chiffrage de mission · ${esc(affaire.reference)} <button onclick="window.print()">Imprimer / Enregistrer PDF</button></div>
  <article class="sheet"><div class="top"><div><div class="tag">${company} · MISSION DRONE</div><h1>Chiffrage de mission</h1><span>${esc(affaire.reference)} · ${esc(affaire.title)}</span></div>${brand?'<img class="brand" src="'+esc(brand)+'" alt="Logo '+company+'"/>':'<div class="wordmark">'+company+'</div>'}</div>
  <div class="meta"><div>CLIENT<b>${esc(affaire.client||'Non renseigné')}</b></div><div>COMMUNE<b>${esc(affaire.commune||'Non renseignée')}</b></div><div>DATE DU CHIFFRAGE<b>${new Date(estimate.created_at).toLocaleDateString('fr-FR')}</b></div></div>
  <div class="metric"><div><span>Surface calculée</span><b>${fmt(estimate.surface_ha)} ha</b></div><div><span>Points GCP</span><b>${fmt(estimate.gcp_count)}</b></div><div><span>Total estimé HT</span><b>${eur(estimate.total_ht)}</b></div></div>
  <h2>Détail des prestations</h2><table><thead><tr><th>N°</th><th>Prestation</th><th>Qté</th><th>Unité</th><th>Prix unit. HT</th><th>Montant HT</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="total"><span>TOTAL ESTIMATIF HORS TAXES</span><strong>${eur(estimate.total_ht)}</strong></div>
  <h2>Localisation de la mission</h2>${map?'<div class="map"><img src="'+esc(map.image)+'" alt="Plan IGN"/>'+map.svg+'</div>':'<p class="note">Aucune emprise disponible.</p>'}
  <footer class="note"><span>Document de chiffrage préparatoire, établi à partir de la surface calculée et du barème de mission. Hors taxes. Non contractuel tant que non validé.</span><span>Fond © IGN / Géoplateforme<br/>${company} · EMPRISES</span></footer></article></body></html>`
  const blob=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}))
  const windowRef=window.open(blob,'_blank','noopener,noreferrer')
  if(!windowRef){setError('Autorise les fenêtres pop-up pour obtenir le PDF.');URL.revokeObjectURL(blob);return}
  window.setTimeout(()=>URL.revokeObjectURL(blob),120000)
 }
 return <section className="panel simple-estimate"><div className="panel-head"><div><h3><FileText size={18}/> Chiffrage simplifié</h3><p className="hint">Document interne avec détail des postes, surface calculée et plan de la mission. Les mentions administratives sont gérées automatiquement.</p></div></div>
 {loading?<p className="hint"><RefreshCw size={14}/> Récupération du dernier chiffrage…</p>:estimate?<><div className="simple-estimate-figures"><div><span>Surface</span><strong>{fmt(estimate.surface_ha)} ha</strong></div><div><span>Points GCP</span><strong>{estimate.gcp_count}</strong></div><div><span>Total HT</span><strong>{eur(estimate.total_ht)}</strong></div></div>
 <div className="simple-estimate-lines">{lines.map((line,i)=><div key={i}><span>{line.label} · {fmt(line.quantity)} {line.unit}</span><b>{eur(line.total_ht)}</b></div>)}</div>
 <button onClick={print}><Download size={16}/> Exporter le chiffrage et la carte en PDF</button></>:<p className="hint">Aucun chiffrage calculé. Utilise « Créer le chiffrage » ci-dessus : le détail apparaît automatiquement ici.</p>}
 {error&&<p className="quote-alert" role="alert">{error}</p>}</section>
}

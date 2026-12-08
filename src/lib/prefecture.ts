import type {ZoneJson} from './exports'
import {getBrandAsset} from './sharedAssets'
import {flightLineSegments} from './flightLine'

type Vertex=[number,number]
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]||c))
const polys=(z:ZoneJson):number[][][][]=> z.geometry.type==='Polygon'?[z.geometry.coordinates as number[][][]]:z.geometry.type==='MultiPolygon'?z.geometry.coordinates as number[][][][]:[]
const coords=(z:ZoneJson):Vertex[]=> (z.geometry.type==='LineString' ? (z.geometry.coordinates as number[][]) : polys(z).flat(2)).filter(p=>Number.isFinite(p[0])&&Number.isFinite(p[1])).map(p=>[p[0],p[1]])
const lng2x=(lng:number,z:number)=>(lng+180)/360*2**z
const lat2y=(lat:number,z:number)=>(1-Math.log(Math.tan(lat*Math.PI/180)+1/Math.cos(lat*Math.PI/180))/Math.PI)/2*2**z
const palette=['#06a6a1','#e76f51','#497bd1','#b78825','#9b72c1','#378e69']
/** Creates a printable A4 cartographic report. No canvas screenshot, multi-zone retained.
 * Browser print dialog permits Save as PDF. External imagery can be blocked by print/privacy settings.
 */
export async function printPrefecture(affaire:{reference:string,title:string,commune:string,client:string},zones:ZoneJson[],operator:{name:string,pilot:string,phone:string,email:string,start:string,end:string,drone:string,registration:string,altitudeAgl:number|null,feasibility:string,notes:string,nightFlight?:boolean},basemap:'osm'|'ortho'='osm'){
 if(!zones.length)throw new Error('Aucune zone ou trajet à exporter.')
 const pts=zones.flatMap(coords)
 if(!pts.length)throw new Error('Géométries vides.')
 const width=1050,height=660,pad=90
 const minLon=Math.min(...pts.map(p=>p[0])),maxLon=Math.max(...pts.map(p=>p[0]));const minLat=Math.min(...pts.map(p=>p[1])),maxLat=Math.max(...pts.map(p=>p[1]))
 let zoom=17
 while(zoom>2){const dx=(lng2x(maxLon,zoom)-lng2x(minLon,zoom))*256;const dy=(lat2y(minLat,zoom)-lat2y(maxLat,zoom))*256;if(dx<width-pad*2&&dy<height-pad*2)break;zoom--}
 const cx=(lng2x((minLon+maxLon)/2,zoom))*256,cy=(lat2y((minLat+maxLat)/2,zoom))*256
 const px=(lng:number)=>lng2x(lng,zoom)*256-cx+width/2
 const py=(lat:number)=>lat2y(lat,zoom)*256-cy+height/2
 // IGN WMS GetMap: one render avoids 403 from the public OSM tile server.
 const merc=20037508.342789244
 const toMeters=(tile:number)=>((tile/2**zoom)*2-1)*merc
 const left=toMeters((cx-width/2)/256),right=toMeters((cx+width/2)/256)
 const top=-toMeters((cy-height/2)/256),bottom=-toMeters((cy+height/2)/256)
 const wms=new URL('https://data.geopf.fr/wms-r/wms')
 const params={SERVICE:'WMS',VERSION:'1.3.0',REQUEST:'GetMap',LAYERS:basemap==='osm'?'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2':'ORTHOIMAGERY.ORTHOPHOTOS',STYLES:'',FORMAT:basemap==='osm'?'image/png':'image/jpeg',CRS:'EPSG:3857',BBOX:[left,bottom,right,top].join(','),WIDTH:String(width),HEIGHT:String(height)}
 Object.entries(params).forEach(([key,value])=>wms.searchParams.set(key,value))
 const mapImage=esc(wms.toString())
 const company=operator.name==='NALDEO'?'NALDEO':operator.name==='Neutre'?'NEUTRE':'RHOTOR'
 const sharedLogo=company==='NEUTRE'?null:await getBrandAsset(company==='NALDEO'?'logos/naldeo-logo':'logos/rhotor-logo')
 const logoUrl=sharedLogo||(company==='RHOTOR'?new URL(`${import.meta.env.BASE_URL}rhotor-logo.png`,window.location.origin).href:null)
 const logoMarkup=logoUrl?`<img class="brand-logo" src="${esc(logoUrl)}" alt="Logo officiel ${company}"/>`:company==='NALDEO'?'<strong class="brand-fallback">NALDEO</strong>':'' 
 const dateLabel=(value:string)=>{if(!value)return 'À définir';const date=new Date(value);return Number.isNaN(date.getTime())?value:new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(date).replaceAll('/','-')}
 const shapes=zones.map((z,i)=>{
  if(z.geometry.type==='LineString'){
   const line=z.geometry.coordinates as number[][]
   const d=line.map((p,k)=>`${k?'L':'M'}${px(p[0]).toFixed(2)},${py(p[1]).toFixed(2)}`).join(' ')
   const metresPerPixel=156543.03392*Math.cos((minLat+maxLat)/2*Math.PI/180)/2**zoom
   const halfWidth=z.corridor_half_width_m??10
   // Drawing only: an indicative central corridor and an outer contingency band.
   const flightWidth=Math.min(1100,2*halfWidth/metresPerPixel)
   const contingencyWidth=Math.min(1100,2*(halfWidth+10)/metresPerPixel)
   return `<path d="${d}" fill="none" stroke="#f4a35c" stroke-opacity=".24" stroke-width="${contingencyWidth.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${palette[i%palette.length]}" stroke-opacity=".34" stroke-width="${flightWidth.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#176c71" stroke-width="2.6" stroke-dasharray="7 3"/>`
  }
  return polys(z).map(poly=>poly.map((ring,j)=>`<path d="${ring.map((p,k)=>`${k?'L':'M'}${px(p[0]).toFixed(2)},${py(p[1]).toFixed(2)}`).join(' ')}Z" fill="${j?'white':palette[i%palette.length]}" fill-opacity="${j?0:.16}" stroke="${palette[i%palette.length]}" stroke-width="3" fill-rule="evenodd"/>`).join('')).join('')
 }).join('')
 const labels=zones.map(z=>{const pp=coords(z);if(!pp.length)return '';const x=pp.reduce((s,p)=>s+px(p[0]),0)/pp.length;const y=pp.reduce((s,p)=>s+py(p[1]),0)/pp.length;return `<g><text x="${x}" y="${y+4}" font-size="15" font-family="Arial" font-weight="700" text-anchor="middle" fill="#172e3f" stroke="#ffffff" stroke-width="3" paint-order="stroke">${esc(z.name.slice(0,24))}</text></g>`}).join('')
 const metersPerPixel=156543.03392*Math.cos((minLat+maxLat)/2*Math.PI/180)/2**zoom
 const ideal=width*.22*metersPerPixel
 const power=10**Math.floor(Math.log10(Math.max(ideal,.1)))
 const scaleMeters=[1,2,5,10].map(v=>v*power).filter(v=>v<=ideal).at(-1)??power
 const barWidthPct=Math.min(35,100*(scaleMeters/metersPerPixel)/width)
 const distanceLabel=(m:number)=>m<1000?
  m.toLocaleString('fr-FR',{maximumFractionDigits:1})+' m':
  (m/1000).toLocaleString('fr-FR',{maximumFractionDigits:3})+' km'
 const areaLabel=(m2:number)=>(m2/10000).toLocaleString('fr-FR',{maximumFractionDigits:3})+' ha'
 const zoneMeasures=zones.map(zone=>{
  if(zone.geometry.type!=='LineString')return {kind:'area' as const,value:zone.surface_m2}
  const known=zone.length_m
  const metres=typeof known==='number'&&Number.isFinite(known)&&known>0?known:flightLineSegments(zone.geometry.coordinates).total
  return {kind:'line' as const,value:metres>0?metres:null}
 })
 const areas=zoneMeasures.filter(metric=>metric.kind==='area')
 const lengths=zoneMeasures.filter(metric=>metric.kind==='line')
 const lineTotal=lengths.length?'<div>Linéaire total<br/><strong>'+(
  lengths.some(metric=>metric.value===null)?'Indisponible':distanceLabel(lengths.reduce((sum,metric)=>sum+(metric.value??0),0))
 )+'</strong></div>':''
 const areaTotal=areas.length?'<div>Surface totale indicative<br/><strong>'+areaLabel(areas.reduce((sum,metric)=>sum+metric.value,0))+'</strong></div>':''
 const measureSummary='<div class="detail">'+lineTotal+areaTotal+'</div>'
 const flightHeading=lengths.length?(areas.length?'EMPRISES ET TRACÉS DE VOL':'TRACÉS DE VOL'):'EMPRISES DE VOL'
 const html=`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(affaire.reference)} — Dossier cartographique</title><style>@page{size:A4 landscape;margin:0}*{box-sizing:border-box}body{font:12px Arial,sans-serif;color:#142536;margin:0;background:#e9eff2}header{display:flex;justify-content:space-between;align-items:center;gap:16mm;border-bottom:2px solid #0e8592;padding:0 0 6mm;margin:0 0 6mm;min-height:35mm}header>div:first-child{min-width:0;flex:1}header>div:last-child{min-width:38mm;max-width:48mm;text-align:right;font-size:9px}header>div:last-child .muted{font-size:8px}h1{font-size:21px;line-height:1.16;letter-spacing:-.3px;color:#122f40;margin:3mm 0 4mm}.muted{color:#617c8a;font-size:9px;letter-spacing:.05em}.map{width:100%;height:125mm;position:relative;overflow:hidden;border:1px solid #c7d8df;border-radius:2mm;background:#e6edf1;box-shadow:0 1px 3px rgba(18,47,64,.08)}.map svg{position:absolute;width:100%;height:100%;inset:0}.legend{display:flex;flex-direction:column;gap:4mm;margin:0;padding:0;background:#f1f6f8;border:1px solid #dbe7ec;border-radius:2mm;min-width:0}.sidebar-title{padding:4mm 5mm 3mm;border-bottom:1px solid #dce7ed;font-weight:800;letter-spacing:.06em;font-size:10px;color:#11384a}.legend-items{display:flex;flex-direction:column;gap:3mm;padding:0 5mm 3mm}.legend .detail{font-size:10px;color:#607989;line-height:1.5;padding:2mm 5mm 4mm;border-top:1px solid #dce7ed}.legend .detail strong{color:#173a4a}.sheet-body{display:grid;grid-template-columns:minmax(0,1fr) 70mm;gap:5mm;align-items:stretch}.chip{display:flex;align-items:flex-start;gap:7px;line-height:1.35;font-size:10px;font-weight:700;color:#1b3b49;overflow-wrap:anywhere}.dot{height:11px;width:11px;flex:0 0 11px;display:inline-block;border-radius:3px;margin-top:1px}footer{font-size:8px;line-height:1.5;margin-top:4mm;padding-top:3mm;border-top:1px solid #dbe5e9;display:flex;justify-content:space-between;gap:7mm;color:#667c87}footer>span:last-child{text-align:right}.meta{line-height:1.7;color:#334d5b;font-size:10px}.tools{position:absolute;right:4mm;top:4mm;background:#fff;border-radius:4px;padding:8px 11px;font-size:13px;font-weight:bold;box-shadow:0 2px 6px #0002}.scalebox{position:absolute;bottom:4mm;left:4mm;background:#fffffff2;padding:8px 10px;font-size:10px;border-radius:3px;box-shadow:0 2px 6px #0002}.printbar{max-width:297mm;margin:0 auto 12px;padding:13px 20px;background:#e5f4f2;color:#114b54;font-weight:600;border-radius:0 0 8px 8px;display:flex;justify-content:space-between;align-items:center;gap:10px}.printbar button{background:#117e89;color:#fff;border:none;border-radius:6px;padding:10px 15px;font-weight:700;cursor:pointer}.printbar button:disabled{opacity:.45;cursor:not-allowed}.sheet{width:297mm;height:210mm;margin:0 auto 18px;background:#fff;padding:11mm 12mm 9mm;overflow:hidden;box-shadow:0 7px 38px #13394c28}.doc-kicker{color:#087989;font-size:9px;font-weight:800;letter-spacing:1.2px}.doc-rule{background:#0e8592;height:2mm;width:15mm;margin:3mm 0}.note{font-size:9px;line-height:1.55;color:#425a68}.doc-summary{padding:4mm 5mm;margin:3mm 5mm 0;background:#fff;border-radius:2mm;border:1px solid #dce7ed}.doc-summary div{margin:2mm 0}.doc-summary b{display:block;color:#617c88;text-transform:uppercase;font-size:8px;letter-spacing:.05em;margin-bottom:1mm}.doc-summary span{display:block;font-weight:650;font-size:10px;overflow-wrap:anywhere}@media print{html,body{width:297mm;height:210mm;background:#fff;print-color-adjust:exact;-webkit-print-color-adjust:exact}.printbar{display:none}.sheet{margin:0;box-shadow:none;break-after:avoid;page-break-after:avoid}}
/* Executive cartographic layout. A4 landscape, print-safe. */
.sheet{display:flex;flex-direction:column;padding:10mm 11mm 8mm;box-shadow:0 10px 35px #183b4b24}
header{min-height:32mm;display:flex;align-items:center;gap:12mm;margin-bottom:5mm;padding-bottom:6mm;border-bottom:1px solid #d2e2e6}
.heading-main{flex:1;min-width:0}.header-ref{color:#648793;letter-spacing:1px;margin-left:6px}
.heading-main h1{font-size:23px;line-height:1.15;margin:3mm 0 5mm;color:#102f40;letter-spacing:-.5px}
.meta-row{display:flex;gap:9mm;flex-wrap:wrap}.meta-row div{display:grid;gap:1mm;min-width:20mm}
.meta-row small{font-size:8px;letter-spacing:.10em;color:#71909b;font-weight:bold}
.meta-row b{font-size:10px;line-height:1.3;color:#2d5060}
.brand-header{display:flex;flex-direction:column;align-items:flex-end;justify-content:center;gap:2mm;width:47mm;flex:0 0 47mm}
.brand-logo{display:block;max-width:46mm;max-height:20mm;width:auto;height:auto;object-fit:contain;object-position:right center;background:none!important;padding:0!important;border:none!important;border-radius:0!important}
.brand-fallback{font-size:20px;color:#567c8d;font-weight:bold}
.brand-stamp{color:#456b78;font-size:8px;font-weight:800;letter-spacing:1.5px}.brand-header>span{font-size:8px;color:#90a3ac}
.sheet-body{display:grid;grid-template-columns:minmax(0,1fr) 66mm;gap:5mm;align-items:stretch;flex:1;min-height:0}
.map{height:100%;min-height:0;border-radius:1.5mm;box-shadow:none}
.legend{height:100%;min-height:0;background:#f6f9fa;overflow:hidden}
.legend-items{max-height:37mm;overflow:hidden;gap:2mm;padding-top:3mm;padding-bottom:3mm}
.sidebar-title{background:#133d4b;color:#f4fbfc;border-color:#133d4b;padding:3mm 4mm;font-size:9px}
.doc-summary{padding:2mm 4mm;margin:1mm 3mm;border:0;background:transparent}
.doc-summary div{margin:1.7mm 0}.doc-summary b{font-size:7.5px;margin-bottom:.5mm}
.doc-summary span{font-size:9.2px;line-height:1.25}
.legend .detail{font-size:9px;line-height:1.3;margin-top:auto;background:#e5f2f3}
footer{min-height:9mm;flex-shrink:0;font-size:8px;margin-top:4mm;padding-top:3mm;line-height:1.35}
@media print{.sheet{display:flex;margin:0!important;box-shadow:none}.map{box-shadow:none}.printbar{display:none}}

/* Paper map furniture: transparent north arrow, responsive real-world scale. */
.map .tools{background:transparent!important;box-shadow:none!important;padding:2px!important}
.map .scalebox{background:transparent!important;box-shadow:none!important;font-size:12px!important;font-weight:800;text-shadow:0 1px 3px #fff,0 -1px 3px #fff}
.map .scalebox>div{border-bottom-width:5px!important;border-image:none;border-color:#0a2b3a!important}
.map svg text{paint-order:stroke;stroke:#ffffff99;stroke-width:.35px}
</style></head><body><div class="printbar"><span id="map-status">Chargement du fond IGN…</span> · Contrôler la carte avant impression. <button id="print-button" disabled onclick="window.print()">Imprimer / Enregistrer en PDF</button></div><div class="sheet"><header><div class="heading-main"><div class="doc-kicker">DOSSIER CARTOGRAPHIQUE · MISSION DRONE <span class="header-ref">${esc(affaire.reference)}</span></div><h1>${esc(affaire.title)}</h1><div class="meta-row"><div><small>COMMUNE</small><b>${esc(affaire.commune||"Non renseignée")}</b></div><div><small>CLIENT</small><b>${esc(affaire.client||"Non renseigné")}</b></div><div><small>PÉRIODE DE VOL</small><b>${esc(dateLabel(operator.start))} → ${esc(dateLabel(operator.end))}</b></div></div></div><div class="brand-header">${logoMarkup}<div class="brand-stamp">${company==="NEUTRE"?"MISSION DRONE":esc(company)}</div><span>EMPRISES · ${new Date().toLocaleDateString("fr-FR")}</span></div></header><div class="sheet-body"><div class="map"><img id="ign-basemap" src="${mapImage}" onload="document.getElementById('map-status').textContent='Fond IGN chargé';document.getElementById('print-button').disabled=false" onerror="document.getElementById('map-status').textContent='Fond IGN indisponible : ne pas imprimer'" alt="Fond IGN" style="position:absolute;inset:0;width:100%;height:100%;object-fit:fill"/><svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">${shapes}${labels}</svg><div class="tools"><svg width="35" height="50" viewBox="0 0 35 50" aria-label="Nord"><path d="M17.5 2L5 37l12.5-9L30 37Z" fill="#142e3a"/><path d="M17.5 2V28L5 37Z" fill="#f2f7f8" stroke="#142e3a" stroke-width="1"/><text x="17.5" y="48" text-anchor="middle" font-size="11" font-weight="800" fill="#142e3a">N</text></svg></div><div class="scalebox"><div style="border-bottom:4px solid #1e293b;width:${barWidthPct}%;min-width:40px">&nbsp;</div>${scaleMeters>=1000?scaleMeters/1000+' km':scaleMeters+' m'}</div></div><aside class="legend"><div class="sidebar-title">${flightHeading}</div><div class="legend-items">${zones.map((z,i)=>`<span class="chip"><i class="dot" style="background:${palette[i%palette.length]}"></i>${esc(z.name)} :  ${zoneMeasures[i].kind==='line'?(zoneMeasures[i].value===null?'Longueur indisponible':distanceLabel(zoneMeasures[i].value!)):areaLabel(z.surface_m2)}</span>`).join('')}</div><div class="sidebar-title">INFORMATIONS DE MISSION</div><div class="doc-summary"><div><b>Référence</b><span>${esc(affaire.reference)}</span></div><div><b>Organisation</b><span>${esc(operator.name)}</span></div><div><b>Aéronef</b><span>${esc(operator.drone||'Non sélectionné')}</span></div><div><b>Enregistrement UAS</b><span>${esc(operator.registration||'À compléter')}</span></div><div><b>Hauteur de vol prévue</b><span>${operator.altitudeAgl==null?'À définir':esc(String(operator.altitudeAgl))+' m AGL'}</span></div><div><b>Analyse technique</b><span>${operator.feasibility==='faisable'?'Faisable sous réserve des autorisations':operator.feasibility==='non_faisable'?'Non faisable en l’état':'À vérifier'}</span></div><div><b>Période</b><span>${esc(dateLabel(operator.start))} → ${esc(dateLabel(operator.end))}</span></div><div><b>Vol en nuit aéronautique</b><span>${operator.nightFlight?'OUI · vérifier dérogation requise':'Non déclaré'}</span></div></div>${measureSummary}</aside></div><footer><span>${esc(operator.notes||'Emprises indicatives. Les contraintes réglementaires et autorisations sont vérifiées séparément.')}</span><span>Fond © IGN Géoplateforme — ${basemap==='osm'?'PLAN IGN':'BD ORTHO'} · Échelle graphique indicative à l’impression 100 %</span></footer></div></body></html>`
 const blob=new Blob([html],{type:'text/html;charset=utf-8'});const url=URL.createObjectURL(blob);window.open(url,'_blank','noopener,noreferrer');setTimeout(()=>URL.revokeObjectURL(url),120000)
}

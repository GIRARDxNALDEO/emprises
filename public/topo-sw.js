/* EMPRISES TOPO: offline app shell and visited cartographic tiles.
 * No prefetch of third-party OSM tiles (respects usage policy).
 * Auth/API responses are never cached. Survey points live in IndexedDB instead.
 */
const VERSION='emprises-topo-shell-v2'
const TILE='emprises-topo-visited-maps-v1'
const ROOT='/emprises/'
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(VERSION).then(cache=>cache.addAll([ROOT,ROOT+'emprises-icon.svg',ROOT+'manifest.webmanifest',ROOT+'RAF20.tac'])).then(()=>self.skipWaiting()))
})
self.addEventListener('activate',event=>{
 event.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('emprises-topo-')&&k!==VERSION&&k!==TILE).map(k=>caches.delete(k)))),self.clients.claim()]))
})
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url)
 if(req.method!=='GET'||url.protocol!=='https:'&&url.protocol!=='http:')return
 if(url.hostname.includes('supabase.co')||url.pathname.includes('/auth/v1/')||url.pathname.includes('/rest/v1/'))return
 if(req.mode==='navigate'&&url.origin===self.location.origin&&url.pathname.startsWith(ROOT)){
  event.respondWith(fetch(req).then(response=>{if(response.ok){const copy=response.clone();void caches.open(VERSION).then(c=>c.put(ROOT,copy))}return response}).catch(async()=>await caches.match(ROOT)||Response.error()))
  return
 }
 const asset=url.origin===self.location.origin&&url.pathname.startsWith(ROOT)&&(/\.(js|css|svg|png|tac|wasm|woff2?)$/.test(url.pathname))
 const tile=(url.hostname==='tile.openstreetmap.org'||url.hostname.endsWith('.tile.openstreetmap.org'))&&/\/\d+\/\d+\/\d+\.png$/.test(url.pathname)
 if(!asset&&!tile)return
 event.respondWith(caches.match(req).then(async hit=>{
  if(hit)return hit
  const response=await fetch(req)
  if(response.ok&&response.type!=='opaque'){
   const cache=await caches.open(tile?TILE:VERSION)
   void cache.put(req,response.clone())
  }
  return response
 }))
})

export type Geometry = 'point' | 'pair' | 'line' | 'polygon'
export type ShapePath = {points: [number, number][]; closed?: boolean}
export type TopoShape = {paths: ShapePath[]; referenceDn?: number; defaultDn?: number}
export type TopoCode = {
 code: string
 label: string
 family: string
 geometry: Geometry
 color: string
 layer: string
 shape?: TopoShape
}
export type TopoCoding = {definition: TopoCode; dn: number | null; rotation: number}

export const GEOMETRY_LABEL: Record<Geometry, string> = {
 point: '1 point', pair: '2 points', line: 'Ligne · 2 points min.', polygon: 'Polygone · 3 points min.'
}
export const minVertices = (geometry: Geometry) => geometry === 'polygon' ? 3 : geometry === 'point' ? 1 : 2
export const isContinuous = (geometry: Geometry) => geometry === 'line' || geometry === 'polygon'

const path = (points: ShapePath['points'], closed = false): ShapePath => ({points, closed})
const square = path([[-.35,-.35],[.35,-.35],[.35,.35],[-.35,.35]], true)
const diamond = path([[0,-.4],[.4,0],[0,.4],[-.4,0]], true)
const cross = [path([[-.4,0],[.4,0]]),path([[0,-.4],[0,.4]])]
const ring = (radius: number) => path(Array.from({length: 24}, (_, i) => {
 const angle = i * Math.PI / 12
 return [radius * Math.cos(angle), radius * Math.sin(angle)]
}), true)
const valve = path([[-.5,-.32],[.5,.32],[.5,-.32],[-.5,.32]], true)
// Centre géométrique de la section du fût et de la branche pour ce symbole de départ.
const teeCentreY = (.26*.33*(.13+.33/2)) / (.26+.26*.33)
const teeProfile: ShapePath['points'] = [[-.5,-.13],[.5,-.13],[.5,.13],[.13,.13],[.13,.46],[-.13,.46],[-.13,.13],[-.5,.13]]
const tee = path(teeProfile.map(([x,y])=>[x,y-teeCentreY]),true)
const byDn = (paths: ShapePath[]): TopoShape => ({paths, referenceDn: 125, defaultDn: 125})
const code = (family: string, color: string, key: string, label: string, geometry: Geometry, shape?: TopoShape): TopoCode =>
 ({code:key, family, color, label, geometry, layer:'TOPO_'+key, ...(shape ? {shape} : {})})

const lightArm=path([[0,0],[0,.65],[.14,.77],[.37,.77],[.51,.64],[.51,.52]])
const lightHead=path([[.37,.52],[.65,.52],[.58,.42],[.44,.42]],true)
const lightTwin=(p:ShapePath):ShapePath=>({...p,points:p.points.map(([x,y])=>[-x,y])})
const rays=Array.from({length:8},(_,i)=>{
 const a=i*Math.PI/4
 return path([[.22*Math.cos(a),.22*Math.sin(a)],[.34*Math.cos(a),.34*Math.sin(a)]])
})
const lamp={paths:[lightArm,lightHead,ring(.085)]}

export const TOPO_CODES: TopoCode[] = [
 code('Bathymétrie','#35d4e5','BATH_FOND','Fond de rivière · hauteur d’eau','point',{paths:[path([[-.48,.2],[-.24,.3],[0,.2],[.24,.3],[.48,.2]]),path([[-.3,0],[0,-.3],[.3,0]]),path([[0,-.3],[0,.12]])]}),
 code('Éclairage','#f6ca75','ECL_CAN','Candélabre simple','point',lamp),
 code('Éclairage','#f6ca75','ECL_DBL','Candélabre double','point',{paths:[...lamp.paths,lightTwin(lightArm),lightTwin(lightHead)]}),
 code('Éclairage','#f6ca75','ECL_LAN','Lanterne','point',{paths:[ring(.17),...rays]}),
 code('Éclairage','#f6ca75','ECL_LUM','Borne lumineuse','point',{paths:[diamond,ring(.12)]}),
 code('Éclairage','#f6ca75','ECL_MAS','Candélabre sur massif','point',{paths:[lightArm,lightHead,path([[-.16,-.16],[.16,-.16],[.16,.16],[-.16,.16]],true)]}),
 code('Signalisation','#f4ac6c','SIG_PAN','Panneau routier','point',{paths:[path([[0,0],[0,.34]]),path([[-.26,.34],[.26,.34],[.26,.63],[-.26,.63]],true)]}),
 code('Signalisation','#f4ac6c','SIG_FEU','Feu tricolore','point',{paths:[path([[0,0],[0,.16]]),path([[-.18,.16],[.18,.16],[.18,.74],[-.18,.74]],true),path([[-.17,.35],[.17,.35]]),path([[-.17,.54],[.17,.54]])]}),
 code('Signalisation','#f4ac6c','SIG_PAS','Passage piéton · 2 bords','pair'),
 code('Voirie','#a9b5b9','V_BORNE','Borne de délimitation','point',{paths:[square,...cross]}),
 code('Télécom','#d7a9ef','TEL_ARMOIRE','Armoire télécom','point',{paths:[square,path([[-.3,-.17],[.3,-.17]])]}),
 code('Accessoires','#d2ddeb','TOP_CLOU','Clou topo','point',{paths:[ring(.17),...cross]}),
 code('Accessoires','#d2ddeb','TOP_PIQUET','Piquet topo','point',{paths:[path([[0,-.34],[.26,.23],[-.26,.23]],true)]}),
 code('AEP','#238de3','AEP_VAN','Vanne AEP','point',byDn([valve])),
 code('AEP','#238de3','AEP_TE','Té AEP','point',byDn([tee])),
 code('AEP','#238de3','AEP_VENT','Ventouse AEP','point',byDn([ring(.32), ...cross])),
 code('AEP','#238de3','AEP_COUD','Coude AEP','point',byDn([path([[-.5,0],[0,0],[0,.5]])])),
 code('AEP','#238de3','AEP_RED','Réduction AEP','point',byDn([path([[-.5,-.3],[.5,-.14],[.5,.14],[-.5,.3]],true)])),
 code('AEP','#238de3','AEP_REG','Regard AEP','point',{paths:[square]}),
 code('AEP','#238de3','AEP_BR','Branchement AEP','point',{paths:[diamond]}),
 code('AEP','#238de3','AEP_PI','Poteau incendie','point',{paths:cross}),
 code('AEP','#238de3','AEP_COND','Conduite AEP','line'),
 code('EU','#a76bd6','EU_REG','Regard eaux usées','point',{paths:[ring(.33)]}),
 code('EU','#a76bd6','EU_BOI','Boîte de branchement EU','point',{paths:[square]}),
 code('EU','#a76bd6','EU_FE','Fil d’eau EU','point',{paths:cross}),
 code('EU','#a76bd6','EU_COND','Collecteur EU','line'),
 code('EP','#10aead','EP_REG','Regard pluvial','point',{paths:[ring(.33)]}),
 code('EP','#10aead','EP_AV','Avaloir / grille','point',{paths:[square,...cross]}),
 code('EP','#10aead','EP_COND','Collecteur EP','line'),
 code('EP','#10aead','EP_FOS','Fond de fossé','line'),
 code('EP','#10aead','EP_CAN','Caniveau','line'),
 code('Télécom','#f1a655','TEL_CHB','Chambre télécom · 2 angles opposés','pair'),
 code('Télécom','#f1a655','TEL_BOR','Borne télécom','point',{paths:[diamond]}),
 code('Télécom','#f1a655','TEL_FOUR','Fourreau télécom','line'),
 code('Énergie','#e5bc45','ELE_POT','Poteau électrique','point',{paths:[ring(.2),...cross]}),
 code('Énergie','#e5bc45','ELE_COF','Coffret électrique','point',{paths:[square]}),
 code('Énergie','#e5bc45','ELE_RES','Réseau électrique','line'),
 code('Voirie','#647d95','VOI_AXE','Axe de voirie','line'),
 code('Voirie','#647d95','VOI_BORD','Bord de chaussée','line'),
 code('Voirie','#647d95','VOI_BOR_H','Haut de bordure','line'),
 code('Voirie','#647d95','VOI_BOR_B','Pied de bordure','line'),
 code('Voirie','#647d95','VOI_TROT','Bord de trottoir','line'),
 code('Voirie','#647d95','VOI_ACC','Accotement','line'),
 code('Voirie','#647d95','VOI_EMPR','Emprise revêtue','polygon'),
 code('Voirie','#647d95','VOI_PAN','Panneau de signalisation','point',{paths:[diamond]}),
 code('Murs','#ca7051','MUR_HAUT','Haut de mur','line'),
 code('Murs','#ca7051','MUR_BAS','Pied de mur','line'),
 code('Murs','#ca7051','MUR_LARG','Largeur du mur · 2 faces','pair'),
 code('Murs','#ca7051','MUR_EMPR','Emprise du mur','polygon'),
 code('Murs','#ca7051','MUR_CLOT','Clôture','line'),
 code('Végétation','#4da348','VEG_ARB','Arbre · centre du tronc','point',{paths:[ring(.45),ring(.07)]}),
 code('Végétation','#4da348','VEG_ARBU','Arbuste','point',{paths:[ring(.24),...cross]}),
 code('Végétation','#4da348','VEG_HAIE','Axe de haie','line'),
 code('Végétation','#4da348','VEG_HAIE_S','Emprise de haie','polygon'),
 code('Végétation','#4da348','VEG_MASS','Massif planté','polygon'),
 code('Bâti','#bb795e','BAT_EMPR','Emprise du bâtiment','polygon'),
 code('Bâti','#bb795e','BAT_SEUIL','Seuil','point',{paths:[diamond]}),
 code('GCP','#ef7964','GCP','Point de contrôle drone (GCP)','point',{paths:[ring(.4),...cross]}),
 code('Topo','#478f99','REF','Point de référence topo','point',{paths:[ring(.3),...cross]}),
 code('Topo','#478f99','TN','Point de terrain naturel','point',{paths:cross}),
 code('Topo','#478f99','TAL_H','Crête de talus','line'),
 code('Topo','#478f99','TAL_B','Pied de talus','line'),
 code('Topo','#478f99','DIV','Point divers','point',{paths:[diamond]})
]
const base = new Map(TOPO_CODES.map(item => [item.code,item]))
export const defaultCode = (key: string) => base.get(key)
export const mergeLibrary = (custom: TopoCode[]) => [...new Map([...TOPO_CODES,...custom].map(item => [item.code,item])).values()]
export const fixedAnchorScale = (coding: TopoCoding) =>
 coding.definition.shape?.referenceDn && coding.dn ? coding.dn / coding.definition.shape.referenceDn : 1

const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const numberIn = (value: unknown, min: number, max: number): value is number =>
 typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
export function parseTopoLibrary(input: unknown): TopoCode[] {
 if (!record(input) || input.version !== 1 || !Array.isArray(input.codes) || input.codes.length > 200) {
  throw Error('Bibliothèque JSON attendue avec version 1 et une liste de 200 codes maximum.')
 }
 const seen = new Set<string>()
 return input.codes.map((entry: unknown): TopoCode => {
  if (!record(entry)) throw Error('Entrée de bibliothèque invalide.')
  const {code, label, family, color, layer, geometry, shape} = entry
  if (typeof code !== 'string' || !/^[A-Z0-9_]{2,40}$/.test(code) || seen.has(code)) throw Error('Code invalide ou dupliqué : '+String(code))
  seen.add(code)
  if (typeof label !== 'string' || !label.trim() || label.length > 100 ||
   typeof family !== 'string' || !family.trim() || family.length > 40 ||
   typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color) ||
   typeof layer !== 'string' || !/^[A-Za-z0-9_-]{1,60}$/.test(layer) ||
   typeof geometry !== 'string' || !Object.hasOwn(GEOMETRY_LABEL,geometry)) throw Error('Définition invalide pour '+code)
  if(code==='BATH_FOND'&&geometry!=='point')throw Error('Le fond bathymétrique doit rester un monopoint.')
  const definition: TopoCode = {code,label:label.trim(),family:family.trim(),color,layer,geometry:geometry as Geometry}
  if (shape === undefined) return definition
  if (geometry !== 'point' || !record(shape) || !Array.isArray(shape.paths) || !shape.paths.length || shape.paths.length > 24) {
   throw Error('Autoshape invalide pour '+code)
  }
  const paths = shape.paths.map((line: unknown): ShapePath => {
   if (!record(line) || !Array.isArray(line.points) || line.points.length < (line.closed ? 3 : 2) ||
    line.points.length > 128 || (line.closed !== undefined && typeof line.closed !== 'boolean')) throw Error('Tracé invalide pour '+code)
   return {closed: Boolean(line.closed),points:line.points.map((xy: unknown) => {
    if (!Array.isArray(xy) || xy.length !== 2 || !numberIn(xy[0],-100,100) || !numberIn(xy[1],-100,100)) throw Error('Sommet invalide pour '+code)
    return [xy[0],xy[1]]
   })}
  })
  const {referenceDn,defaultDn} = shape
  if ((referenceDn !== undefined || defaultDn !== undefined) &&
   (!numberIn(referenceDn,1,10000) || !numberIn(defaultDn,1,10000) || !Number.isInteger(referenceDn) || !Number.isInteger(defaultDn))) {
   throw Error('DN de référence et DN par défaut invalides pour '+code)
  }
  return {...definition,shape:{paths,...(typeof referenceDn === 'number' && typeof defaultDn === 'number' ? {referenceDn,defaultDn} : {})}}
 })
}

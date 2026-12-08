export type Geometry = 'point' | 'pair' | 'line' | 'polygon'
export type ShapePath = {points: [number, number][]; closed?: boolean}
export type TopoShape = {paths: ShapePath[]; referenceDn?: number; defaultDn?: number; anchors?: [number,number][]}
export type TopoCode = {
 code: string
 label: string
 family: string
 geometry: Geometry
 color: string
 layer: string
 covadis?: {code:string; asset:string; layer:string}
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
const boucheACle:TopoShape={paths:[ring(.25),path([[-.5,0],[.5,0]]),path([[0,-.063],[0,.063]])]}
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
 code('Mobilier urbain','#e2a479','MOB_BANC','Banc','pair',{paths:[path([[-.5,-.17],[.5,-.17],[.5,.17],[-.5,.17]],true),path([[-.5,.06],[.5,.06]])],anchors:[[-.5,0],[.5,0]]}),
 code('Mobilier urbain','#e2a479','MOB_CORB','Corbeille','point',{paths:[ring(.3),ring(.18)]}),
 code('Mobilier urbain','#e2a479','MOB_VELO','Arceau vélo','point',{paths:[path([[-.4,-.14],[-.4,.15],[-.3,.24],[.3,.24],[.4,.15],[.4,-.14]])]}),
 code('Mobilier urbain','#e2a479','MOB_POT','Potelet','point',{paths:[ring(.22),diamond]}),
 code('GCP','#c06cff','DRTK','Station DJI D-RTK 2','point',{paths:[path([[0,.57],[-.5,-.31],[.5,-.31]],true),ring(.21),...cross]}),
 code('GCP','#ef7964','GCP','Point de contrôle drone (GCP)','point',{paths:[ring(.4),...cross]}),
 code('Topo','#478f99','REF','Point de référence topo','point',{paths:[ring(.3),...cross]}),
 code('Topo','#478f99','TN','Point de terrain naturel','point',{paths:cross}),
 code('Topo','#478f99','TAL_H','Crête de talus','line'),
 code('Topo','#478f99','TAL_B','Pied de talus','line'),
 code('Topo','#478f99','DIV','Point divers','point',{paths:[diamond]})
]
// Mapping recovered from the validated Nuwa/Covadis V4 table. Assets are identifiers.
const nuwa = [
 ['T01Z','GCP','T010','TOPO GCP','GCP','point','GCP'],
 ['T02Z','AXE voirie','','AXE DE ROUTE','VOI_AXE','line','VOI_AXE'],
 ['T03Z','Bordure trottoir gauche','BordureTrottoir.syl','TROTTOIR','VOI_BOR_H','line','VOI_BOR_H'],
 ['T04Z','Bordure trottoir droite','BordureTrottoir.syl','TROTTOIR','VOI_BOR_H','line',''],
 ['T05Z','Chaussee','','BORD ROUTE','VOI_BORD','line','VOI_BORD'],
 ['T06Z','Trottoir','BordureTrottoir.syl','TROTTOIR','VOI_TROT','line','VOI_TROT'],
 ['T07Z','Accotement','','BORD ROUTE','VOI_ACC','line','VOI_ACC'],
 ['T08Z','Fosse','','FOND DE FOSSE','EP_FOS','line','EP_FOS'],
 ['T09Z','Talus','','HAUT DE TALUS','TAL_H','line','TAL_H'],
 ['T10Z','Mur de soutenement','Mur_Dur.sym','MUR DUR','MUR_HAUT','line','MUR_HAUT'],
 ['T11Z','Cloture','Mur_Grille.syg','CLOTURE','MUR_CLOT','line','MUR_CLOT'],
 ['T12Z','Emprise batiment','Bati.syl','BATIMENT','BAT_EMPR','line',''],
 ['T13Z','Regard EU','GU03','Eaux Usees','EU_REG','point','EU_REG'],
 ['T14Z','Regard EP','GW05','Eau Pluviale','EP_REG','point','EP_REG'],
 ['T15Z','Bouche à clé','a010','Eau Potable','AEP_VAN','point',''],
 ['T16Z','Poteau EDF','E004','EDF','ELE_POT','point','ELE_POT'],
 ['T17Z','Poteau Telecom','P001','PTT','ELE_POT','point',''],
 ['T18Z','Chambre Telecom','GD01','PTT','TEL_BOR','point',''],
 ['T19Z','Candelabre','L003','Eclairage','ECL_CAN','point','ECL_CAN'],
 ['T20Z','Borne incendie','A004','Eau Potable','AEP_PI','point','AEP_PI'],
 ['T21Z','Coffret Gaz','GE20','Gaz','ELE_COF','point',''],
 ['T22Z','Trappe divers reseaux','GD01','Plaques','DIV','point',''],
 ['T23Z','Arbre isole','V017','Vegetation','VEG_ARB','point','VEG_ARB'],
 ['T24Z','Haie','','HAIE','VEG_HAIE','line','VEG_HAIE'],
 ['T25Z','Mobilier urbain','M012','Mobilier Urbain','MOB_POT','point',''],
 ['T26Z','Panneau signalisation','R023','Signalisation','SIG_PAN','point','SIG_PAN'],
 ['T27Z','Marquage au sol','','MARQUAGE AU SOL','VOI_AXE','line',''],
 ['T28Z','Limite propriete','','PARCELLAIRE','VOI_TROT','line',''],
 ['T29Z','Repere topo','T021','Nivellement','REF','point','REF']
] as const
for(const [key,label,asset,layer,template,geometry,alias] of nuwa){
 const model=TOPO_CODES.find(item=>item.code===template)!
 const covadis={code:key,asset,layer}
 if(alias){
  const equivalent=TOPO_CODES.find(item=>item.code===alias)
  if(equivalent)equivalent.covadis=covadis
 }
 const family=key==='T25Z'?'Mobilier urbain':key==='T17Z'||key==='T18Z'?'Télécom':key==='T21Z'?'Gaz':model.family
 const shape=geometry==='point'?(key==='T15Z'?boucheACle:key==='T18Z'?{paths:[square,path([[-.34,0],[.34,0]])]}:model.shape):undefined
 TOPO_CODES.push({code:key,label,family,geometry,color:model.color,layer:'TOPO_'+key,covadis,shape})
}
const base = new Map(TOPO_CODES.map(item => [item.code,item]))
export const UNCODED='SANS_CODE'
const uncoded:TopoCode={code:UNCODED,label:'Point sans code',family:'Topo',geometry:'point',color:'#70818c',layer:'TOPO_POINTS_MESURES'}
export const defaultCode = (key: string) => key===UNCODED?uncoded:base.get(key)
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
  if (typeof code !== 'string' || !/^[A-Z0-9_]{2,40}$/.test(code) || code===UNCODED || seen.has(code)) throw Error('Code invalide ou dupliqué : '+String(code))
  seen.add(code)
  if (typeof label !== 'string' || !label.trim() || label.length > 100 ||
   typeof family !== 'string' || !family.trim() || family.length > 40 ||
   typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color) ||
   typeof layer !== 'string' || !/^[A-Za-z0-9_-]{1,60}$/.test(layer) ||
   typeof geometry !== 'string' || !Object.hasOwn(GEOMETRY_LABEL,geometry)) throw Error('Définition invalide pour '+code)
  if(['BATH_FOND','DRTK'].includes(code)&&geometry!=='point')throw Error('Ce code doit rester un monopoint.')
  const definition: TopoCode = {code,label:label.trim(),family:family.trim(),color,layer,geometry:geometry as Geometry}
  if(record(entry.covadis)&&typeof entry.covadis.code==='string'&&/^T[0-9]{2}Z$/.test(entry.covadis.code)&&
   typeof entry.covadis.asset==='string'&&/^[A-Za-z0-9_.-]{0,40}$/.test(entry.covadis.asset)&&
   typeof entry.covadis.layer==='string'&&/^[A-Za-z0-9 _-]{1,60}$/.test(entry.covadis.layer)){
   definition.covadis={code:entry.covadis.code,asset:entry.covadis.asset,layer:entry.covadis.layer}
  }
  if (shape === undefined) return definition
  if ((geometry !== 'point' && geometry !== 'pair') || !record(shape) || !Array.isArray(shape.paths) || !shape.paths.length || shape.paths.length > 24) {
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
  let anchors:TopoShape['anchors']
  if(geometry==='pair'){
   if(!Array.isArray(shape.anchors)||shape.anchors.length!==2)throw Error('Deux ancrages distincts sont requis pour '+code)
   anchors=shape.anchors.map((xy:unknown)=>{
    if(!Array.isArray(xy)||xy.length!==2||!numberIn(xy[0],-100,100)||!numberIn(xy[1],-100,100))throw Error('Ancrage invalide pour '+code)
    return [xy[0],xy[1]]
   })
   if(Math.hypot(anchors[1][0]-anchors[0][0],anchors[1][1]-anchors[0][1])<.00001)throw Error('Les deux ancrages doivent être distincts.')
  }
  const {referenceDn,defaultDn} = shape
  if ((referenceDn !== undefined || defaultDn !== undefined) &&
   (!numberIn(referenceDn,1,10000) || !numberIn(defaultDn,1,10000) || !Number.isInteger(referenceDn) || !Number.isInteger(defaultDn))) {
   throw Error('DN de référence et DN par défaut invalides pour '+code)
  }
  return {...definition,shape:{paths,...(anchors?{anchors}:{}),...(typeof referenceDn === 'number' && typeof defaultDn === 'number' ? {referenceDn,defaultDn} : {})}}
 })
}

export type ProjectLibrary={version:1;codes:TopoCode[];hidden:string[]}
export const emptyProjectLibrary:ProjectLibrary={version:1,codes:[],hidden:[]}
export function projectLibrary(value:unknown):ProjectLibrary{
 if(!record(value))return emptyProjectLibrary
 try{
  return {version:1,codes:parseTopoLibrary(value),hidden:Array.isArray(value.hidden)?value.hidden.filter((key):key is string=>
   typeof key==='string'&&/^[A-Z0-9_]{2,40}$/.test(key)&&!['DRTK','BATH_FOND'].includes(key)):[]}
 }catch{return emptyProjectLibrary}
}

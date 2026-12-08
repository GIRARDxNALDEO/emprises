/** Editable catalog version will be managed by admin in Supabase; this baseline ships offline.
 * Codes represent examples, NOT a national regulatory naming standard.
 */
export type TopoCode={code:string;label:string;family:'AEP'|'EU'|'EP'|'Télécom'|'Énergie'|'GCP'|'Topo';symbol:string;color:string;vertices:number}
export const TOPO_CODES:TopoCode[]=[
 {code:'AEP_VAN',label:'Vanne AEP',family:'AEP',symbol:'◆',color:'#3ba7ec',vertices:1},
 {code:'AEP_REG',label:'Regard AEP',family:'AEP',symbol:'▣',color:'#3ba7ec',vertices:1},
 {code:'AEP_BR',label:'Branchement AEP',family:'AEP',symbol:'●',color:'#3ba7ec',vertices:1},
 {code:'AEP_PI',label:'Poteau incendie',family:'AEP',symbol:'✚',color:'#3ba7ec',vertices:1},
 {code:'EU_REG',label:'Regard eaux usées',family:'EU',symbol:'▣',color:'#a66cde',vertices:1},
 {code:'EU_BOI',label:'Boîte de branchement EU',family:'EU',symbol:'◇',color:'#a66cde',vertices:1},
 {code:'EP_REG',label:'Regard pluvial',family:'EP',symbol:'▣',color:'#5bd6cd',vertices:1},
 {code:'EP_AV',label:'Avaloir / grille',family:'EP',symbol:'▤',color:'#5bd6cd',vertices:1},
 {code:'TEL_CHB',label:'Chambre télécom (2 angles)',family:'Télécom',symbol:'▰',color:'#eea85b',vertices:2},
 {code:'TEL_BOR',label:'Borne télécom',family:'Télécom',symbol:'▴',color:'#eea85b',vertices:1},
 {code:'ELE_POT',label:'Poteau électrique',family:'Énergie',symbol:'✳',color:'#e4c15c',vertices:1},
 {code:'GCP',label:'Point de contrôle drone (GCP)',family:'GCP',symbol:'⊕',color:'#f67e6c',vertices:1},
 {code:'REF',label:'Point de référence topo',family:'Topo',symbol:'⊗',color:'#a6e9d8',vertices:1},
 {code:'DIV',label:'Point divers',family:'Topo',symbol:'●',color:'#bbc5d8',vertices:1}
]
export const TOPO_FAMILIES=['AEP','EU','EP','Télécom','Énergie','GCP','Topo'] as const

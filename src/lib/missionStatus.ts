/** French métier labels; database codes must never be shown in the UI. */
export const MISSION_STATUS:Record<string,{label:string,description:string,tone:'neutral'|'progress'|'success'|'warning'|'muted'}>={
 brouillon:{label:'Brouillon',description:'Dossier en cours de rédaction',tone:'neutral'},
 a_chiffrer:{label:'En attente de validation',description:'Transmis à l’administrateur',tone:'warning'},
 a_preparer:{label:'À préparer',description:'Mission validée, préparation opérationnelle',tone:'progress'},
 en_cours:{label:'En cours',description:'Mission opérationnelle',tone:'progress'},
 realisee:{label:'Réalisée',description:'Mission terminée',tone:'success'},
 archivee:{label:'Archivée',description:'Dossier conservé en archive',tone:'muted'},
 supprimee:{label:'Dans la corbeille',description:'Dossier en attente de suppression',tone:'warning'}
}
export const missionStatusLabel=(status:string)=>MISSION_STATUS[status]?.label??status.replaceAll('_',' ')
export const missionStatusTone=(status:string)=>MISSION_STATUS[status]?.tone??'neutral'

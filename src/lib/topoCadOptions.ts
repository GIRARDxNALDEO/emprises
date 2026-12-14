export const CAD_LAYERS=[
 ['raw','Points GNSS'],['mat','MAT · matricules'],['alti','ALTI · cotes'],['symbols','Codes et symboles'],
 ['notes','Cartouches et surfaces'],['water','Bathymétrie · surface'],['references','Couches de référence visibles (2D)']
] as const
export type CadLayer=typeof CAD_LAYERS[number][0]

export const COVADIS_PLOT_SCALE=200
export const paperMmToDrawingMetres=(paperMm:number)=>paperMm*COVADIS_PLOT_SCALE/1000

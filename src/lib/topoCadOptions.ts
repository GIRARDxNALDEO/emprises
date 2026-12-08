export const CAD_LAYERS=[
 ['raw','Points GNSS'],['mat','MAT · matricules'],['alti','ALTI · cotes'],['symbols','Codes et symboles'],
 ['water','Bathymétrie · surface'],['references','Couches de référence visibles (2D)']
] as const
export type CadLayer=typeof CAD_LAYERS[number][0]

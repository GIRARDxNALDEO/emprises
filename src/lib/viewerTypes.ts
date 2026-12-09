export type ViewerUnit='m'|'ft'|'px'|'u.'
export type ViewerPoint=[number,number,number]
export type ViewerBounds={min:ViewerPoint;max:ViewerPoint}
export type ViewerColor='rgb'|'altitude'|'class'|'intensity'
export type ViewerDrawing={id:string;kind:'point'|'line'|'polygon';vertices:ViewerPoint[];layer:string;label:string;matricule?:string;vertexMatricules?:string[];code?:string;annotation?:boolean}
export type CloudData={kind:'cloud';positions:Float32Array;grid:{integers:Int32Array;scale:ViewerPoint;offset:ViewerPoint};colors:Uint8Array|null;classes:Uint8Array;intensity:Uint16Array;origin:ViewerPoint;bounds:ViewerBounds;epsg:number|null;total:number;unit:ViewerUnit}
export type RasterNativeUnit='m'|'ft'|'us-ft'|'deg'
export type RasterGeo={affine:[number,number,number,number,number,number];epsg:number|null;native:RasterNativeUnit|null}
export type RasterData={kind:'raster';image:ImageBitmap;width:number;height:number;unit:ViewerUnit;sourceWidth:number;sourceHeight:number;geo:RasterGeo|null}
export type ViewerData=CloudData|RasterData
export type ViewerWorkerMessage={progress:string}|{data:ViewerData}|{error:string}

export type ViewerCut={id:string;name:string;center:ViewerPoint;size:ViewerPoint;yaw:number;enabled:boolean;color:string;opacity:number}
export type ViewerProjection='orthographic'|'perspective'
export type ViewerLabel={id:string;position:ViewerPoint;text:string}

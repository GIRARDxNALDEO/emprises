export type ViewerUnit='m'|'ft'|'px'|'u.'
export type CloudData={kind:'cloud';positions:Float32Array;colors:Uint8Array|null;origin:[number,number,number];total:number;unit:ViewerUnit}
export type RasterData={kind:'raster';image:ImageBitmap;width:number;height:number;unit:ViewerUnit;sourceWidth:number;sourceHeight:number;note:string}
export type ViewerData=CloudData|RasterData
export type ViewerWorkerMessage={progress:string}|{data:ViewerData}|{error:string}

export type SurveyMode='topo_only'|'topo_drone'
export const modeLabel=(mode?:SurveyMode)=>mode==='topo_only'?'TOPO seul':'TOPO + drone'

export function SurveyModeSwitch({mode,onChange,disabled=false}:{mode:SurveyMode;onChange:(mode:SurveyMode)=>void;disabled?:boolean}){
 return <button type="button" className="ghost survey-mode" role="switch" aria-label="Inclure le module drone" aria-checked={mode==='topo_drone'} disabled={disabled}
  onClick={()=>onChange(mode==='topo_drone'?'topo_only':'topo_drone')}>
  <span aria-hidden="true" className="survey-mode-track"><i/></span><span className="survey-mode-label">{modeLabel(mode)}</span>
 </button>
}

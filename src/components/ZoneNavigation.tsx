import {LocateFixed,Navigation} from 'lucide-react'
import type {ZoneJson} from '../lib/exports'
import {isPosition} from '../lib/flightLine'

export function ZoneNavigation({zone,onFocus}:{zone:ZoneJson;onFocus:()=>void}){
 const {type,coordinates}=zone.geometry
 const polygon=Array.isArray(coordinates)?(type==='MultiPolygon'?coordinates[0]:coordinates):null
 const vertices=type==='LineString'?coordinates:Array.isArray(polygon)?polygon[0]:null
 const point=Array.isArray(vertices)?vertices.find(isPosition):undefined
 if(!point)return null
 const [longitude,latitude]=point
 const location=encodeURIComponent(latitude+','+longitude)
 const destination=type==='LineString'?'Départ du tracé':'Point sur le contour'
 return <div className="zone-navigation" role="group" aria-label={'Actions pour '+zone.name}>
  <button type="button" className="ghost" onClick={onFocus}><LocateFixed size={16}/> Recentrer sur la zone dans la carte</button>
  <a className="ghost" title={destination} href={'https://www.waze.com/ul?ll='+location+'&navigate=yes&utm_source=emprises'} target="_blank" rel="noopener noreferrer"><Navigation size={15}/> Aller avec Waze</a>
  <a className="ghost" title={destination} href={'https://www.google.com/maps/dir/?api=1&destination='+location+'&travelmode=driving&dir_action=navigate'} target="_blank" rel="noopener noreferrer"><Navigation size={15}/> Aller avec Google Maps</a>
 </div>
}

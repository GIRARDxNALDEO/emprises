import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import {ErrorBoundary} from './ErrorBoundary'
import './style.css'
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><ErrorBoundary><App/></ErrorBoundary></React.StrictMode>)

if('serviceWorker' in navigator&&import.meta.env.PROD){
 window.addEventListener('load',()=>{
  void navigator.serviceWorker.register(import.meta.env.BASE_URL+'topo-sw.js',{scope:import.meta.env.BASE_URL})
   .catch(err=>console.warn('Mode hors ligne EMPRISES indisponible :',err))
 })
}

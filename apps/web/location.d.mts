import type * as Leaflet from 'leaflet'
export type Lang = 'en'|'ta'|'te'
export type Fix = {lat:number;lng:number;accuracy?:number;time?:number}
export function parsePoint(input:string): Fix|null
export function valid(lat:number,lng:number): boolean
export function mountLocation(root:HTMLElement,L:typeof Leaflet,options?:{lang?:Lang;onChange?:(p:Fix|null)=>void}):{route(line:GeoJSON.LineString|null):void; language(lang:Lang):void;dispose():void}

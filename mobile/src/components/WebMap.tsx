import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";
import { WebView, WebViewMessageEvent } from "react-native-webview";
import { colors, radius, space, touch } from "@/theme";
import { useAuth } from "@/auth/AuthContext";
import { useI18n } from "@/i18n";

export interface MapVehicle {
  imei: string;
  lat: number;
  lng: number;
  course: number;
  /** Status colour — fills the avatar badge and the name pill (same rule as the web map). */
  color: string;
  /** Name shown above the marker. */
  label: string;
  /** Avatar: BOY | GIRL | OLD_MAN | PERSON. Anything else, including legacy CAR/MOTORBIKE, draws PERSON. */
  vehicleType?: string | null;
  /** Kept for callers; the badge is tinted by status, not by this. */
  iconColor?: string | null;
  /** Above the configured SPEED_OVER threshold — red badge + blinking marker. */
  overspeed?: boolean;
  /** Draw the heading pointer. Only set while the person is actually moving. */
  moving?: boolean;
  /**
   * Radius in metres within which the person really is, for a position worked out from Wi-Fi or
   * phone towers. Drawn as a faint circle, so a marker on the wrong side of a road reads as
   * "somewhere in here", not as a wrong position.
   */
  accuracyM?: number | null;
}

export interface MapPoint {
  lat: number;
  lng: number;
  course?: number;
}

/**
 * Route playback. The page runs it by itself, frame by frame; the app only says play or pause,
 * how fast and where to jump to, and hears back where the arrow is (`onPlayback`).
 */
export interface MapPlayer {
  /** [lat, lng] of each recorded point, in time order. Keep the same array while the route is the same. */
  points: [number, number][];
  playing: boolean;
  /** Metres of route per second. */
  pace: number;
  /** Jump to this distance (metres from the start); bump `nonce` to re-issue. */
  seek: { d: number; nonce: number };
}

export interface MapCircle {
  lat: number;
  lng: number;
  radiusM: number;
  /** Outline/fill colour; brand teal when omitted. */
  color?: string | null;
}

/** A saved place or boundary drawn as an overview (places / boundaries screens). */
export interface MapZone {
  id: string;
  name: string;
  color?: string | null;
  /** CIRCLE */
  center?: { lat: number; lng: number } | null;
  radiusM?: number | null;
  /** POLYGON */
  polygon?: { lat: number; lng: number }[];
}

/** One piece of a day route (GET /devices/:imei/route): [lat, lng] pairs, dashed = an estimate. */
export interface MapRoutePiece {
  coords: [number, number][];
  dashed: boolean;
  /** Start / end time in ms; colours the line from light (start of day) to deep teal (now). */
  from?: number;
  to?: number;
}

interface Props {
  vehicles?: MapVehicle[];
  /** imei -> data: URI of the person's uploaded photo (see src/photos.ts). */
  photos?: Record<string, string>;
  /** Route polyline as [lng, lat] pairs (trip playback). */
  route?: [number, number][];
  /** Plays a route with an arrow travelling along it. */
  player?: MapPlayer;
  /** Where the playback arrow is, a few times a second while it plays; `ended` at the end of the route. */
  onPlayback?: (d: number, ended: boolean) => void;
  /** Center command; bump `nonce` to re-issue the same center. */
  center?: { lat: number; lng: number; zoom?: number; nonce?: number } | null;
  /** This phone's own position ("Locate me"): a blue dot with its accuracy circle. null removes it. */
  me?: { lat: number; lng: number; accuracyM?: number | null } | null;
  /** Keep this point in view by panning (never zooming) once it nears the edge; send a new object per update. */
  follow?: { lat: number; lng: number } | null;
  /** Zoom step command (+1 / -1); bump `nonce` to re-issue. */
  zoomStep?: { dir: 1 | -1; nonce: number } | null;
  /**
   * Base layer. "google" (the default when a key is configured, since 2026-10-21) is billed per
   * map load; "street" (OpenStreetMap, used without a key) and "satellite" (Esri imagery) are free.
   */
  baseLayer?: "street" | "satellite" | "google";
  /** Circle overlay (geofence preview); null clears it. */
  circle?: MapCircle | null;
  /** Polygon being drawn (boundary editor): 1-2 points draw a line, 3+ a filled shape; null clears it. */
  polygon?: { color?: string | null; points: { lat: number; lng: number }[] } | null;
  /** Saved zones shown for overview; tapping one calls onZonePress. */
  zones?: MapZone[];
  /** Fit the view to `zones` whenever this nonce changes. */
  fitZones?: { nonce: number } | null;
  onZonePress?: (id: string) => void;
  /** Day route made of pieces (solid GPS track, dashed estimates); [] clears it. */
  routePieces?: MapRoutePiece[];
  /** A second, dashed grey line as [lng, lat] pairs (e.g. the other direction of a usual route); [] clears it. */
  ghostRoute?: [number, number][];
  /** Numbered points (1, 2, ...) such as the turns tapped on a route; [] clears them. */
  pins?: MapPoint[];
  fitRoute?: boolean;
  /** Auto-fit map to show all vehicles; bump `nonce` to re-trigger. */
  fitVehicles?: { nonce: number } | null;
  /** Google live-traffic overlay (only effective on the Google base layer). */
  showTraffic?: boolean;
  /** Reports whether the traffic overlay is available (Google base active). */
  onTrafficAvailable?: (available: boolean) => void;
  /** Reports whether a Google key is configured, i.e. whether "google" can be offered. */
  onGoogleAvailable?: (available: boolean) => void;
  onSelect?: (imei: string) => void;
  /** Fires when the user taps empty map (not a marker). */
  onMapPress?: (p: { lat: number; lng: number }) => void;
}

// Bangladesh default view.
const DEFAULT = { lat: 23.685, lng: 90.3563, zoom: 10 };
// Platform default; an org-owned key from /orgs/me takes precedence (see useAuth).
const GOOGLE_MAPS_API_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";

// The WebView page gets this origin (via `baseUrl`) so a referrer-restricted
// Google key works: add https://mobile.eyeongps.app/* to the key's allowed
// referrers in Google Cloud Console. Domain doesn't need to exist.
const MAP_REFERRER = "https://mobile.eyeongps.app/";

// Leaflet in the WebView, mirroring the web dashboard (frontend/src/lib/leaflet.ts): free
// OpenStreetMap tiles by default. Every Google map shown is a billed map load, so since
// 2026-10-02 the Google JS API (and the GoogleMutant plugin) is only downloaded when the user
// picks "Google" in the view menu, and only if a key is configured.
function buildHtml(googleKey: string, language: "en" | "bn"): string {
  // Injected as JSON string literals; language → Bengali place names when the app is in Bengali.
  const googleScripts = `<script>var GKEY = ${JSON.stringify(googleKey)}, GLANG = ${JSON.stringify(language)};</script>`;
  return `<!doctype html><html><head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no"/>
<link href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" rel="stylesheet"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
${googleScripts}
<style>
  html,body,#map{margin:0;height:100%;width:100%;background:${colors.bg}}
  #mlload{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;
          background:${colors.bg};z-index:2000;pointer-events:none;transition:opacity .35s ease}
  #mlload.gone{opacity:0}
  #mlload .spin{width:30px;height:30px;border-radius:50%;border:3px solid ${colors.border};
          border-top-color:${colors.brand};animation:mlspin .8s linear infinite}
  @keyframes mlspin{to{transform:rotate(360deg)}}
  .vwrap{position:relative;width:48px;height:48px}
  .veh{width:40px;height:40px;cursor:pointer;transform-origin:center}
  .veh svg{display:block;filter:drop-shadow(0 2px 3px rgba(10,25,40,.45))}
  .ava{position:absolute;inset:0;cursor:pointer}
  .ava svg{display:block;filter:drop-shadow(0 2px 3px rgba(10,25,40,.45))}
  .ptr{position:absolute;inset:0;transform-origin:center;pointer-events:none}
  .pho{position:absolute;left:50%;top:50%;width:39px;height:39px;margin:-19.5px 0 0 -19.5px;border-radius:50%;object-fit:cover}
  .ava svg.ring{position:absolute;left:0;top:0;filter:none}
  .lbl{position:absolute;bottom:calc(100% + 9px);left:50%;transform:translateX(-50%);
       font:700 12px -apple-system,Roboto,'Noto Sans Bengali',sans-serif;color:#fff;
       padding:2px 8px;border-radius:999px;border:1px solid rgba(255,255,255,.55);
       box-shadow:0 1px 4px rgba(10,25,40,.35);white-space:nowrap}
  .ovs{animation:mlblink 1s step-start infinite}
  .zlbl{background:rgba(255,255,255,.92);border:1px solid #D2DEDA;border-radius:8px;box-shadow:none;
        font:700 12px -apple-system,Roboto,'Noto Sans Bengali',sans-serif;color:#0B2E28;padding:2px 6px}
  .zlbl:before{display:none}
  @keyframes mlblink{50%{opacity:.25}}
</style></head><body>
<div id="map"></div>
<div id="mlload" aria-hidden="true"><div class="spin"></div></div>
<script>
  const RN = window.ReactNativeWebView;
  const post = (o) => RN && RN.postMessage(JSON.stringify(o));
  // Leaflet comes from the network. When it did not arrive (offline when the map was opened) the
  // next line throws and this page never reports 'ready': say so at once, the app offers Retry.
  if(typeof L === 'undefined') post({type:'loadfailed'});
  const map = L.map('map', {
    center:[${DEFAULT.lat},${DEFAULT.lng}], zoom:${DEFAULT.zoom},
    zoomControl:false, attributionControl:true, maxZoom:20,
    bounceAtZoomLimits:false
  });
  map.attributionControl.setPrefix(false);

  // Base layers. 'street' (OpenStreetMap) and 'satellite' (Esri imagery) are free tiles;
  // 'google' is the Google roadmap through GoogleMutant, loaded on demand.
  let googleOk = false;
  let googleWaiters = null;
  function loadGoogle(cb){
    if(googleOk) return cb(true);
    if(!GKEY) return cb(false);
    if(googleWaiters){ googleWaiters.push(cb); return; }
    googleWaiters = [cb];
    function done(ok){
      googleOk = ok;
      const q = googleWaiters; googleWaiters = null;
      q.forEach(function(f){ f(ok); });
    }
    window.__mlGoogleReady = function(){
      const plugin = document.createElement('script');
      plugin.src = 'https://unpkg.com/leaflet.gridlayer.googlemutant@0.14.1/dist/Leaflet.GoogleMutant.js';
      plugin.onload = function(){ done(!!(window.google && window.google.maps && L.gridLayer.googleMutant)); };
      plugin.onerror = function(){ done(false); };
      document.head.appendChild(plugin);
    };
    const api = document.createElement('script');
    api.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(GKEY)
      + '&language=' + GLANG + '&region=BD&callback=__mlGoogleReady';
    api.onerror = function(){ done(false); };
    document.head.appendChild(api);
  }
  function makeBase(kind){
    if(kind==='google' && googleOk){
      try { return L.gridLayer.googleMutant({type:'roadmap', maxZoom:21}); } catch(e){}
    }
    return kind==='satellite'
      ? L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
          {maxNativeZoom:19, maxZoom:20, attribution:'Tiles &copy; Esri'})
      : L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
          {maxNativeZoom:19, maxZoom:20, attribution:'&copy; OpenStreetMap'});
  }
  // The first map shown is the one that stays (owner, 2026-11-04: opening on OpenStreetMap and
  // then switching to Google looked unprofessional). With a Google key the page shows a plain
  // background and a small loader until Google has loaded, then Google; only if Google cannot
  // load within GOOGLE_WAIT_MS does it open on OpenStreetMap, and it does not switch later.
  const GOOGLE_WAIT_MS = 8000;
  const loader = document.getElementById('mlload');
  function hideLoader(){ if(loader) loader.classList.add('gone'); }
  let baseKind = GKEY ? 'google' : 'street';
  let base = null;
  function showFirst(){
    base = makeBase(baseKind).addTo(map);
    // 'load' = the first screen of tiles is in; the timer covers a layer that never reports it.
    base.once('load', hideLoader);
    setTimeout(hideLoader, 2500);
    applyTraffic();
    post({type:'traffic', available: !!(base && base.addGoogleLayer)});
  }
  if(GKEY){
    let settled = false;
    const giveUp = setTimeout(function(){
      if(settled) return;
      settled = true;
      if(baseKind === 'google') baseKind = 'street';
      if(!base) showFirst();
    }, GOOGLE_WAIT_MS);
    loadGoogle(function(){
      if(settled) return;
      settled = true;
      clearTimeout(giveUp);
      if(!base) showFirst();   // makeBase falls back to OpenStreetMap when Google failed
    });
  } else {
    showFirst();
  }
  function swapBase(){
    if(!base) return showFirst();
    map.removeLayer(base);
    base = makeBase(baseKind).addTo(map);
    applyTraffic();
    post({type:'traffic', available: !!(base && base.addGoogleLayer)});
  }

  // Google live-traffic overlay — only exists on the GoogleMutant base layer.
  let traffic = false;
  function applyTraffic(){
    if(!base || !base.addGoogleLayer) return;
    if(traffic) base.addGoogleLayer('TrafficLayer');
    else base.removeGoogleLayer('TrafficLayer');
  }
  // Google key rejected (bad key / referrer) — swap to free tiles so the map still works.
  window.gm_authFailure = function(){
    googleOk = false;
    swapBase();
  };

  // A WebView that was in the background can come back with a stale size: re-measure.
  document.addEventListener('visibilitychange', function(){ landGlides(); if(!document.hidden){ map.invalidateSize(); wakePlay(); } });

  const markers = {};       // imei -> L.Marker
  let moving = null;         // playback marker
  let route = null;          // trip polyline
  let circle = null;         // geofence preview
  let ghost = null;          // dashed second line
  let pins = [];             // numbered points
  let poly = null;           // polygon being drawn
  let zones = [];            // saved zones (overview)
  let pieces = [];           // day route pieces

  function esc(s){ return String(s==null?'':s).replace(/[<>&]/g,''); }

  // Person avatars — same art as the web map (frontend/src/lib/personIcons.ts; keep the two in
  // sync): an upright round portrait (a face is never rotated) inside a ring tinted by state,
  // and a heading pointer that orbits it while moving. No ids in the SVG: it is repeated per marker.
  function personType(t){ t = String(t||'').toUpperCase(); return (t==='BOY'||t==='GIRL'||t==='OLD_MAN') ? t : 'PERSON'; }
  var SKIN = '#E9B48C', HAIR = '#2A1B14';
  var BACKDROP = {BOY:'#D6EBFF', GIRL:'#FFE1EC', OLD_MAN:'#E8F0DC', PERSON:'#E3F3EF'};
  // Lower edge runs along the ring's centre line, so the ring hides the cut (no clipPath).
  function shoulders(fill){ return '<path d="M-11.4 9 C-9.6 5 -5 4 0 4 C5 4 9.6 5 11.4 9 A14.5 14.5 0 0 1 -11.4 9 Z" fill="'+fill+'"/>'; }
  var EARS = '<circle cx="-7.5" cy="-1.5" r="1.6" fill="'+SKIN+'"/><circle cx="7.5" cy="-1.5" r="1.6" fill="'+SKIN+'"/>';
  var HEAD = '<circle cy="-2.2" r="7.6" fill="'+SKIN+'"/>';
  var EYES = '<circle cx="-2.8" cy="-1.5" r="1" fill="'+HAIR+'"/><circle cx="2.8" cy="-1.5" r="1" fill="'+HAIR+'"/>';
  var SMILE = '<path d="M-2.5 1.7 Q0 4 2.5 1.7" fill="none" stroke="#8A3B2E" stroke-width="1" stroke-linecap="round"/>';
  var CHEEKS = '<circle cx="-4.7" cy="1.3" r="1.4" fill="#F0857A" opacity=".45"/><circle cx="4.7" cy="1.3" r="1.4" fill="#F0857A" opacity=".45"/>';
  var PORTRAIT = {
    BOY: shoulders('#2F80ED') + '<path d="M-2.6 4.2 L0 6.6 L2.6 4.2 Z" fill="#fff"/>' + EARS + HEAD
      + '<path d="M-7.9 -3 C-8.8 -9.6 -4.4 -12.2 0.4 -12 C5.6 -11.8 8.8 -8.6 7.9 -2.8 C7.2 -5.4 5.4 -7 3 -7.4 C0 -6 -4 -5.8 -6.4 -6.6 C-7.2 -5.6 -7.6 -4.4 -7.9 -3 Z" fill="'+HAIR+'"/>'
      + EYES + SMILE + CHEEKS,
    GIRL: '<ellipse cx="-9" cy="1.6" rx="2.7" ry="4.6" fill="'+HAIR+'"/><ellipse cx="9" cy="1.6" rx="2.7" ry="4.6" fill="'+HAIR+'"/>'
      + '<circle cy="-3" r="8.5" fill="'+HAIR+'"/>' + shoulders('#EC4899') + '<path d="M-2.6 4.2 Q0 6.4 2.6 4.2 Z" fill="#fff"/>' + HEAD
      + '<path d="M-7.6 -2.4 C-7.8 -8.4 -4 -10.4 0 -10.4 C4 -10.4 7.8 -8.4 7.6 -2.4 C6.8 -5.6 4 -7.8 0 -8.6 C-4 -7.8 -6.8 -5.6 -7.6 -2.4 Z" fill="'+HAIR+'"/>'
      + '<circle cx="-8.4" cy="-3" r="1.5" fill="#FFC857"/><circle cx="8.4" cy="-3" r="1.5" fill="#FFC857"/>'
      + EYES + SMILE + CHEEKS,
    OLD_MAN: '<circle cx="-7" cy="-4.6" r="3.1" fill="#DADFE3"/><circle cx="7" cy="-4.6" r="3.1" fill="#DADFE3"/>'
      + shoulders('#5B7083') + EARS + HEAD
      + '<path d="M-2.6 -7.4 Q0 -8 2.6 -7.4" fill="none" stroke="#CF9A72" stroke-width=".6" stroke-linecap="round"/>'
      + '<path d="M-7 0 C-6.8 6.4 -3.4 9.4 0 9.4 C3.4 9.4 6.8 6.4 7 0 C5 2.4 2.6 1.5 0 1.5 C-2.6 1.5 -5 2.4 -7 0 Z" fill="#F7F7F5" stroke="#D5DADE" stroke-width=".4"/>'
      + '<path d="M-3.4 1.9 Q-1.7 .4 0 1.6 Q1.7 .4 3.4 1.9 Q1.7 3.2 0 2.5 Q-1.7 3.2 -3.4 1.9 Z" fill="#E1E5E8"/>'
      + '<path d="M-1.3 3.9 Q0 4.7 1.3 3.9" fill="none" stroke="#B56A5A" stroke-width=".7" stroke-linecap="round"/>'
      + '<path d="M-4.9 -5.3 Q-3 -6.2 -1.3 -5.3 M1.3 -5.3 Q3 -6.2 4.9 -5.3" fill="none" stroke="#C4CACF" stroke-width="1" stroke-linecap="round"/>'
      + '<circle cx="-2.9" cy="-2" r="2.2" fill="#fff" fill-opacity=".4" stroke="#3B3B3B" stroke-width=".7"/><circle cx="2.9" cy="-2" r="2.2" fill="#fff" fill-opacity=".4" stroke="#3B3B3B" stroke-width=".7"/>'
      + '<path d="M-.7 -2.2 Q0 -2.7 .7 -2.2 M-5.1 -2.4 L-7.2 -3 M5.1 -2.4 L7.2 -3" fill="none" stroke="#3B3B3B" stroke-width=".7" stroke-linecap="round"/>'
      + '<circle cx="-2.9" cy="-1.9" r=".85" fill="'+HAIR+'"/><circle cx="2.9" cy="-1.9" r=".85" fill="'+HAIR+'"/>',
    PERSON: shoulders('#0F6B5C') + '<path d="M-2.6 4.2 L0 6.6 L2.6 4.2 Z" fill="#fff"/>' + EARS + HEAD
      + '<path d="M-7.8 -2.6 C-8.6 -9 -4.6 -11.8 0 -11.8 C4.8 -11.8 8.6 -9 7.8 -2.6 C7.2 -5 6 -6.8 4.4 -7.8 C1.6 -8.4 -1.8 -8.2 -4.6 -8.6 C-6.2 -7.2 -7.2 -5 -7.8 -2.6 Z" fill="'+HAIR+'"/>'
      + EYES + SMILE
  };
  function avatarSvg(type, color){
    return '<svg width="48" height="48" viewBox="-18 -18 36 36">'
      + '<circle r="14.5" fill="'+BACKDROP[type]+'"/>' + PORTRAIT[type]
      + '<circle r="14.5" fill="none" stroke="'+color+'" stroke-width="3.6"/>'
      + '<circle r="16.9" fill="none" stroke="#fff" stroke-width="1.4"/></svg>';
  }
  function pointerSvg(color){
    return '<svg width="48" height="48" viewBox="-24 -24 48 48" style="overflow:visible">'
      + '<path d="M0 -35 L10 -20.5 L0 -24.5 L-10 -20.5 Z" fill="'+color+'" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg>';
  }
  // Uploaded photos, imei -> data URI. The photo sits over the drawn portrait and under a
  // repainted ring; if it cannot be shown it removes itself and the portrait is visible again.
  var photos = {};
  function ringSvg(color){
    return '<svg class="ring" width="48" height="48" viewBox="-18 -18 36 36">'
      + '<circle r="14.5" fill="none" stroke="'+color+'" stroke-width="3.6"/>'
      + '<circle r="16.9" fill="none" stroke="#fff" stroke-width="1.4"/></svg>';
  }
  function vehHtml(v){
    const color = v.overspeed ? '#D92D20' : (v.color||'#0F6B5C');
    const photo = photos[v.imei];
    return '<div class="vwrap'+(v.overspeed?' ovs':'')+'">'
      + (v.label ? '<div class="lbl" style="background:'+color+'">'+esc(v.label)+'</div>' : '')
      // Always present; turned and shown/hidden in place (setPointer) so a new heading does not
      // rebuild the marker - a rebuilt marker reloads the photo, which blinks.
      + '<div class="ptr" style="display:none">'+pointerSvg(color)+'</div>'
      + '<div class="ava">'+avatarSvg(personType(v.vehicleType), color)
      + (photo ? '<img class="pho" alt="" src="'+photo+'" onerror="this.remove()"/>'+ringSvg(color) : '')
      + '</div>'
      + '</div>';
  }
  function vehIcon(v){
    return L.divIcon({className:'', iconSize:[48,48], iconAnchor:[24,24], html: vehHtml(v)});
  }
  function vehSig(v){ return [v.vehicleType,v.color,v.label,v.overspeed?1:0,(photos[v.imei]||'').length].join('|'); }

  // Heading arrow. A person walks at 2-6 km/h and GPS course is unreliable at that pace, so the
  // arrow follows how the position actually moved: shown when it moved 8 m or more since the last
  // position (held 25 s), pointing along that step; at vehicle speed the GPS course is used.
  const motion = {};
  function bearing(a, b){
    const toR = Math.PI / 180, la1 = a.lat * toR, la2 = b.lat * toR, dl = (b.lng - a.lng) * toR;
    const y = Math.sin(dl) * Math.cos(la2), x = Math.cos(la1) * Math.sin(la2) - Math.sin(la1) * Math.cos(la2) * Math.cos(dl);
    return (Math.atan2(y, x) / toR + 360) % 360;
  }
  function noteMotion(v){
    const now = Date.now(), here = L.latLng(v.lat, v.lng), m = motion[v.imei];
    if(!m){ motion[v.imei] = {at: here, heading: null, until: 0}; return; }
    if(m.at.distanceTo(here) >= 8){ m.heading = bearing(m.at, here); m.until = now + 25000; m.at = here; }
  }
  function pointerState(v){
    const m = motion[v.imei], walking = !!m && m.heading != null && Date.now() < m.until;
    return {shown: !!v.moving || walking, course: walking ? m.heading : (v.course || 0)};
  }
  function setPointer(marker, st){
    const root = marker.getElement(), el = root && root.querySelector('.ptr');
    if(!el) return;
    el.style.display = st.shown ? '' : 'none';
    el.style.transform = 'rotate('+Math.round(st.course)+'deg)';
  }
  setInterval(function(){
    Object.keys(markers).forEach(function(imei){ const mk = markers[imei]; if(mk._mlV) setPointer(mk, pointerState(mk._mlV)); });
  }, 5000);

  // Playback marker keeps the plain arrow (it marks a position on the route, not a person).
  function arrowIcon(color, course){
    return L.divIcon({className:'', iconSize:[26,26], iconAnchor:[13,13],
      html: '<div class="veh" style="width:26px;height:26px;transition:transform .25s linear;transform:rotate('+(course||0)+'deg)">'
        + '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M12 2 L19 21 L12 16 L5 21 Z" fill="'+color+'" stroke="#0A1928" stroke-width="1.2"/></svg>'
        + '</div>'});
  }
  // Person markers rotate only their pointer layer; the playback arrow rotates as a whole.
  function rotate(marker, course){
    const root = marker.getElement();
    const el = root && (root.querySelector('.ptr') || root.querySelector('.veh'));
    if(el) el.style.transform = 'rotate('+(course||0)+'deg)';
  }

  // Playback. The page itself moves the arrow along the recorded line, frame by frame, at an even
  // pace in metres per second. Until 2026-12-16 the app sent a step every 300-600 ms and the page
  // glided over it: each step arrived a little early or late, so the arrow stopped and started,
  // and a stretch between two far-apart points was rushed through in one step.
  let player = null, playAngle = 0;
  const PLAY_UI_MS = 200;      // how often the app hears where the arrow is
  const PLAY_FRAME_MAX = 100;  // a late frame carries on from where the arrow was, it does not leap
  function turnPlay(course){
    playAngle += ((course - playAngle) % 360 + 540) % 360 - 180;
    rotate(moving, playAngle);
  }
  function setPlayer(pts){
    stopPlay();
    if(moving){ moving.remove(); moving = null; }
    player = null;
    if(!pts || !pts.length) return;
    const cum = [0], dir = [];
    for(let i = 1; i < pts.length; i++){
      // 111195 m per degree: the same Earth radius the app measures the route with.
      const y = (pts[i][0] - pts[i-1][0]) * 111195;
      const x = (pts[i][1] - pts[i-1][1]) * 111195 * Math.cos(pts[i][0] * Math.PI / 180);
      cum.push(cum[i-1] + Math.sqrt(x*x + y*y));
      dir.push((Math.atan2(x, y) * 180 / Math.PI + 360) % 360);
    }
    player = {pts:pts, cum:cum, dir:dir, total:cum[cum.length-1], d:0, i:0, shown:-1, pace:0, on:false, frame:null, last:0, told:0, panned:0};
    playAngle = dir.length ? dir[0] : 0;
    moving = L.marker(pts[0], {icon: arrowIcon('#fff', playAngle), interactive:false, zIndexOffset:1000}).addTo(map);
    placePlay();
  }
  function placePlay(){
    const p = player;
    if(!p || !moving || p.pts.length < 2) return;
    if(p.cum[p.i] > p.d) p.i = 0;
    while(p.i < p.pts.length - 2 && p.cum[p.i + 1] <= p.d) p.i++;
    const a = p.pts[p.i], b = p.pts[p.i + 1], len = p.cum[p.i + 1] - p.cum[p.i];
    const k = len > 0 ? Math.min(1, (p.d - p.cum[p.i]) / len) : 1;
    const at = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    if(!playZooming) moving.setLatLng(at);
    if(p.shown !== p.i){ p.shown = p.i; turnPlay(p.dir[p.i]); }
    return at;
  }
  function playFrame(now){
    const p = player;
    if(!p || !p.on) return;
    p.frame = null;
    const dt = Math.min(PLAY_FRAME_MAX, Math.max(0, now - p.last));
    p.last = now;
    p.d = Math.min(p.total, p.d + p.pace * dt / 1000);
    const at = placePlay();
    // Follow: pan only once the arrow nears the edge, and let one pan finish before the next.
    if(at && !playZooming && now - p.panned > 600){
      const size = map.getSize(), q = map.latLngToContainerPoint(at);
      if(q.x < size.x * 0.2 || q.x > size.x * 0.8 || q.y < size.y * 0.2 || q.y > size.y * 0.8){
        p.panned = now;
        map.panTo(at, {animate:true, duration:0.6, easeLinearity:0.5});
      }
    }
    const ended = p.d >= p.total;
    if(ended || now - p.told >= PLAY_UI_MS){ p.told = now; post({type:'play', d:p.d, ended:ended}); }
    if(ended){ p.on = false; return; }
    p.frame = requestAnimationFrame(playFrame);
  }
  function stopPlay(){
    if(!player) return;
    player.on = false;
    if(player.frame){ cancelAnimationFrame(player.frame); player.frame = null; }
  }
  function startPlay(pace){
    if(!player || player.total <= 0) return;
    player.pace = pace;
    if(player.on) return;
    player.on = true;
    player.last = performance.now();
    player.frame = requestAnimationFrame(playFrame);
  }
  // A frame asked for before the app was minimized may never come (Android pauses the page), so
  // playback asks again when the page is shown and on the foreground ping.
  function wakePlay(){
    if(!player || !player.on) return;
    if(player.frame) cancelAnimationFrame(player.frame);
    player.last = performance.now();
    player.frame = requestAnimationFrame(playFrame);
  }
  let playZooming = false;
  map.on('zoomstart', function(){ playZooming = true; });
  map.on('zoomend', function(){ playZooming = false; placePlay(); });

  // A person's marker glides to its new position instead of jumping. The glide is kept short
  // (at most 2.5 s): gliding over a whole reporting interval, as the web map does, left the
  // marker up to 12 s behind the position the app already had. Glides are landed before a zoom, which re-lays markers out.
  //
  // The glide must never be the only way a marker reaches its position: an animation frame asked
  // for while the app is minimized may not come back (Android pauses the WebView), and then
  // glideFrame stayed set, no new frame was ever asked for, and every later position left the
  // marker where it was - "after minimizing, the map does not update" (2026-11-17). So: no glide
  // while the page is hidden, glides are landed when the page is hidden or shown and on the
  // foreground ping, and a timer lands them when no frame has run for a second.
  const glides = {};
  const lastMoveAt = {};
  let glideFrame = null, glideRan = 0, glideWatch = null;
  function landGlides(){
    if(glideFrame){ cancelAnimationFrame(glideFrame); glideFrame = null; }
    Object.keys(glides).forEach(function(imei){ const m = markers[imei]; if(m) m.setLatLng(glides[imei].to); delete glides[imei]; });
  }
  function watchGlide(){
    if(glideWatch) return;
    glideWatch = setTimeout(function(){
      glideWatch = null;
      if(!glideFrame) return;
      if(performance.now() - glideRan > 1000) landGlides(); else watchGlide();
    }, 1200);
  }
  function glidePos(g, now){
    const p = Math.min(1, (now - g.start) / g.duration);
    return L.latLng(g.from.lat + (g.to.lat - g.from.lat) * p, g.from.lng + (g.to.lng - g.from.lng) * p);
  }
  function glideStep(){
    glideFrame = null;
    const now = performance.now();
    glideRan = now;
    let active = false;
    Object.keys(glides).forEach(function(imei){
      const g = glides[imei], m = markers[imei];
      if(!m){ delete glides[imei]; return; }
      if(now - g.start >= g.duration){ m.setLatLng(g.to); delete glides[imei]; }
      else { m.setLatLng(glidePos(g, now)); active = true; }
    });
    if(active){ glideFrame = requestAnimationFrame(glideStep); watchGlide(); }
  }
  function moveMarker(imei, m, lat, lng){
    const now = performance.now();
    const g = glides[imei];
    const from = g ? glidePos(g, now) : m.getLatLng();
    const to = L.latLng(lat, lng);
    const since = lastMoveAt[imei];
    lastMoveAt[imei] = now;
    const d = from.distanceTo(to);
    if(d < 0.5 || d > 3000 || document.hidden){ delete glides[imei]; m.setLatLng(to); return; }
    glides[imei] = { from: from, to: to, start: now, duration: Math.min(2500, Math.max(600, since ? now - since : 600)) };
    m.setLatLng(from);
    if(!glideFrame){ glideRan = now; glideFrame = requestAnimationFrame(glideStep); watchGlide(); }
  }
  map.on('zoomstart', function(){
    Object.keys(glides).forEach(function(imei){ const m = markers[imei]; if(m) m.setLatLng(glides[imei].to); delete glides[imei]; });
  });

  // Day route colours and direction arrows (kept in step with the web's FleetMap).
  var ROUTE_EST = '#6B7A77';
  function routeColor(f){
    f = Math.min(1, Math.max(0, f));
    const a = [0x9b,0xe0,0xd0], b = [0x06,0x4b,0x40];
    return 'rgb('+a.map((x,i) => Math.round(x + (b[i]-x)*f)).join(',')+')';
  }
  var routeArrows = [], arrowLayer = L.layerGroup().addTo(map);
  function bearingOf(a, b){ return bearing(L.latLng(a), L.latLng(b)); }
  // Arrows are only made for the part of the route that is on screen (a day's route zoomed in
  // had hundreds off screen), at most ARROW_MAX of them, and only once the map has come to rest:
  // rebuilding them at the end of every zoom step is what made zooming stutter (client feedback
  // 2026-11-17). While a zoom runs they are hidden, so nothing has to be scaled along.
  var ARROW_MAX = 120, arrowTimer = null;
  function layoutRouteArrows(){
    arrowLayer.clearLayers();
    const SP = 90;
    let since = SP / 2, made = 0;
    const view = map.getBounds().pad(0.15);
    routeArrows.forEach(function(s2){
      const pa = map.latLngToLayerPoint(s2.a), pb = map.latLngToLayerPoint(s2.b), seg = pa.distanceTo(pb);
      if(seg < 1) return;
      let pos = SP - since;
      since += seg;
      const deg = Math.round(bearingOf(s2.a, s2.b));
      while(pos <= seg){
        const f = pos / seg;
        const at = [s2.a[0] + (s2.b[0]-s2.a[0])*f, s2.a[1] + (s2.b[1]-s2.a[1])*f];
        if(made < ARROW_MAX && view.contains(at)){ made++; L.marker(at, {interactive:false, keyboard:false, icon: L.divIcon({className:'', iconSize:[18,18], iconAnchor:[9,9],
          html:'<svg width="18" height="18" viewBox="0 0 12 12" style="display:block;transform:rotate('+deg+'deg)"><path d="M6 0.8 L11 11 L6 8.2 L1 11 Z" fill="'+s2.color+'" stroke="#fff" stroke-width="1.1" stroke-linejoin="round"/></svg>'})}).addTo(arrowLayer); }
        pos += SP;
        since = seg - (pos - SP);
      }
    });
  }
  function layoutRouteArrowsSoon(){
    if(arrowTimer) clearTimeout(arrowTimer);
    arrowTimer = setTimeout(function(){ arrowTimer = null; if(!map.hasLayer(arrowLayer)) arrowLayer.addTo(map); layoutRouteArrows(); }, 180);
  }
  map.on('zoomstart', function(){ if(arrowTimer){ clearTimeout(arrowTimer); arrowTimer = null; } arrowLayer.clearLayers(); });
  map.on('moveend', layoutRouteArrowsSoon);

  // "Somewhere in here" for a position from Wi-Fi or phone towers (v.accuracyM), drawn under the
  // markers. Placed at the reported position at once; the marker glides to it.
  const accCircles = {};
  function setAccuracy(v){
    const c = accCircles[v.imei];
    const r = v.accuracyM != null && v.accuracyM >= 25 ? Math.min(v.accuracyM, 800) : 0;
    if(!r){ if(c){ c.remove(); delete accCircles[v.imei]; } return; }
    if(c){ c.setLatLng([v.lat, v.lng]); c.setRadius(r); }
    else accCircles[v.imei] = L.circle([v.lat, v.lng], {radius:r, color:'#0F6B5C', weight:1, opacity:0.5,
      fillColor:'#0F6B5C', fillOpacity:0.08, interactive:false}).addTo(map);
  }
  // This phone's own position: a blue dot and the circle it is accurate to.
  let meDot = null, meRing = null;

  window.MLMap = {
    setMe(p){
      if(meDot){ meDot.remove(); meDot = null; }
      if(meRing){ meRing.remove(); meRing = null; }
      if(!p) return;
      if(p.accuracyM != null && p.accuracyM > 8)
        meRing = L.circle([p.lat, p.lng], {radius: Math.min(p.accuracyM, 2000), color:'#2563EB', weight:1, opacity:0.6,
          fillColor:'#2563EB', fillOpacity:0.10, interactive:false}).addTo(map);
      meDot = L.circleMarker([p.lat, p.lng], {radius:8, color:'#fff', weight:3, fillColor:'#2563EB', fillOpacity:1,
        interactive:false}).addTo(map);
    },
    setVehicles(list){
      const seen = {};
      list.forEach(v => {
        seen[v.imei]=1;
        const m = markers[v.imei];
        noteMotion(v);
        if(m){
          moveMarker(v.imei, m, v.lat, v.lng);
          setAccuracy(v);
          m._mlV = v;
          if(m._mlSig !== vehSig(v)){ m.setIcon(vehIcon(v)); m._mlSig = vehSig(v); }
          setPointer(m, pointerState(v));
        } else {
          const nm = L.marker([v.lat,v.lng], {icon: vehIcon(v)});
          nm._mlV = v;
          nm._mlSig = vehSig(v);
          nm.on('click', () => post({type:'select', imei:v.imei}));
          nm.addTo(map);
          markers[v.imei] = nm;
          setAccuracy(v);
          setPointer(nm, pointerState(v));
        }
      });
      Object.keys(markers).forEach(imei => {
        if(!seen[imei]){ markers[imei].remove(); delete markers[imei]; delete glides[imei]; setAccuracy({imei: imei}); }
      });
    },
    // Photos arrive after the markers (each is fetched with the user's token): redraw those affected.
    setPhotos(map){
      photos = map || {};
      Object.keys(markers).forEach(imei => {
        const m = markers[imei];
        if(m._mlV && m._mlSig !== vehSig(m._mlV)){
          m.setIcon(vehIcon(m._mlV)); m._mlSig = vehSig(m._mlV); setPointer(m, pointerState(m._mlV));
        }
      });
    },
    setTraffic(on){ traffic = !!on; applyTraffic(); },
    setRoute(coords){
      const latlngs = coords.map(c => [c[1], c[0]]);   // [lng,lat] -> [lat,lng]
      if(route){ route.setLatLngs(latlngs); }
      else { route = L.polyline(latlngs, {color:'${colors.brand}', weight:3, opacity:0.85}).addTo(map); }
    },
    setGhost(coords){
      if(ghost){ ghost.remove(); ghost = null; }
      if(coords && coords.length > 1){
        ghost = L.polyline(coords.map(c => [c[1], c[0]]), {color:'#637370', weight:3, opacity:0.7, dashArray:'6 8'}).addTo(map);
      }
    },
    setPins(list){
      pins.forEach(m => m.remove());
      pins = (list || []).map((p, i) => L.marker([p.lat, p.lng], {interactive:false, icon: L.divIcon({className:'',
        html:'<div style="width:26px;height:26px;border-radius:13px;background:${colors.brand};color:#fff;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;font:600 13px/1 sans-serif">'+(i+1)+'</div>',
        iconSize:[26,26], iconAnchor:[13,13]})}).addTo(map));
    },
    setPlayer(pts){ setPlayer(pts); },
    playerSeek(d){ if(player){ player.d = Math.min(player.total, Math.max(0, d)); placePlay(); } },
    playerRun(on, pace){ if(on) startPlay(pace); else stopPlay(); },
    setCircle(c){
      if(!c){ if(circle){circle.remove(); circle=null;} return; }
      const col = c.color || '${colors.brand}';
      if(circle){ circle.setLatLng([c.lat,c.lng]); circle.setRadius(c.radiusM); circle.setStyle({color:col, fillColor:col}); }
      else {
        circle = L.circle([c.lat,c.lng], {radius:c.radiusM,
          color:col, weight:2, fillColor:col, fillOpacity:0.15}).addTo(map);
      }
    },
    setPolygon(p){
      if(poly){ poly.remove(); poly = null; }
      if(!p || !p.points || !p.points.length) return;
      const col = p.color || '${colors.brand}';
      const ll = p.points.map(q => [q.lat, q.lng]);
      poly = ll.length >= 3
        ? L.polygon(ll, {color:col, weight:2, fillColor:col, fillOpacity:0.15, interactive:false}).addTo(map)
        : L.polyline(ll, {color:col, weight:2, dashArray:'6 6', interactive:false}).addTo(map);
    },
    setZones(list){
      zones.forEach(z => z.remove());
      zones = (list || []).map(z => {
        const col = z.color || '${colors.brand}';
        const opt = {color:col, weight:2, fillColor:col, fillOpacity:0.15};
        let layer = null;
        if(z.polygon && z.polygon.length >= 3) layer = L.polygon(z.polygon.map(q => [q.lat, q.lng]), opt);
        else if(z.center && z.radiusM) layer = L.circle([z.center.lat, z.center.lng], Object.assign({radius:z.radiusM}, opt));
        if(!layer) return null;
        layer.bindTooltip(esc(z.name), {permanent:true, direction:'center', className:'zlbl'});
        layer.on('click', function(e){ L.DomEvent.stopPropagation(e); post({type:'zone', id:z.id}); });
        return layer.addTo(map);
      }).filter(Boolean);
    },
    fitZones(){
      if(!zones.length) return;
      let b = null;
      zones.forEach(z => { const zb = z.getBounds(); b = b ? b.extend(zb) : L.latLngBounds(zb.getSouthWest(), zb.getNorthEast()); });
      if(b) map.fitBounds(b, {padding:[32,32], maxZoom:18});
    },
    // Same drawing as the web day route (FleetMap): light teal at the start of the day deepening
    // to dark teal now, white casing, dashed grey estimates, direction arrows every ~90 px of
    // screen in the colour of the line under them (re-laid out on zoom) and a flag at the start.
    setPieces(list){
      pieces.forEach(l => l.remove());
      pieces = [];
      routeArrows = [];
      list = (list || []).filter(pc => pc.coords && pc.coords.length >= 2);
      if(!list.length){ layoutRouteArrows(); return; }
      const t0 = list[0].from != null ? list[0].from : 0;
      const tEnd = list[list.length-1].to != null ? list[list.length-1].to : 1;
      const t1 = Math.max(tEnd, t0 + 1);
      const fracAt = ms => (ms - t0) / (t1 - t0);
      const add = l => { pieces.push(l.addTo(map)); };
      list.forEach((pc, idx) => {
        const c = pc.coords;
        if(pc.dashed){
          add(L.polyline(c, {color:'#fff', weight:5, opacity:0.8, interactive:false}));
          add(L.polyline(c, {color:ROUTE_EST, weight:2.5, opacity:0.9, dashArray:'2 7', lineCap:'round', interactive:false}));
          for(let i=1;i<c.length;i++) routeArrows.push({a:c[i-1], b:c[i], color:ROUTE_EST});
          return;
        }
        const fromMs = pc.from != null ? pc.from : t0 + (t1 - t0) * idx / list.length;
        const toMs = pc.to != null ? pc.to : t0 + (t1 - t0) * (idx + 1) / list.length;
        // Time along the piece follows distance along it (the snapped line has no timestamps).
        const cum = [0];
        for(let i=1;i<c.length;i++) cum.push(cum[i-1] + L.latLng(c[i-1]).distanceTo(L.latLng(c[i])));
        const total = cum[cum.length-1] || 1;
        add(L.polyline(c, {color:'#fff', weight:7, opacity:0.9, interactive:false, lineJoin:'round', lineCap:'round'}));
        let run = [c[0]], bucket = -1;
        for(let i=1;i<c.length;i++){
          const b = Math.round(fracAt(fromMs + (toMs - fromMs) * cum[i] / total) * 24);
          if(bucket !== -1 && b !== bucket && run.length >= 2){
            add(L.polyline(run, {color:routeColor(bucket/24), weight:4, opacity:1, interactive:false, lineJoin:'round', lineCap:'round'}));
            run = [c[i-1]];
          }
          bucket = b;
          run.push(c[i]);
          routeArrows.push({a:c[i-1], b:c[i], color:routeColor(b/24)});
        }
        if(run.length >= 2) add(L.polyline(run, {color:routeColor(bucket/24), weight:4, opacity:1, interactive:false, lineJoin:'round', lineCap:'round'}));
      });
      // Where the day started.
      add(L.marker(list[0].coords[0], {interactive:false, keyboard:false, icon: L.divIcon({className:'', iconSize:[18,22], iconAnchor:[3,21],
        html:'<svg width="18" height="22" viewBox="0 0 18 22"><path d="M3 21V2" stroke="#2B3B38" stroke-width="2" stroke-linecap="round"/><path d="M4 2h11l-3 4 3 4H4Z" fill="'+routeColor(0)+'" stroke="#2B3B38" stroke-width="1.2" stroke-linejoin="round"/></svg>'})}));
      layoutRouteArrows();
    },
    // Liveness check after the app comes back to the foreground (see WebMap below).
    ping(){ landGlides(); map.invalidateSize(); wakePlay(); post({type:'pong'}); },
    center(lat,lng,zoom){ map.flyTo([lat,lng], zoom||17, {duration:0.8}); },
    // Keep a followed person in view without touching the zoom: pan only once they leave the
    // middle 60 % of the map (the web's Follow rule), so the map does not twitch on every report.
    follow(lat,lng){
      const size = map.getSize();
      const p = map.latLngToContainerPoint([lat,lng]);
      const mx = size.x * 0.2, my = size.y * 0.2;
      if(p.x < mx || p.x > size.x - mx || p.y < my || p.y > size.y - my) map.panTo([lat,lng], {animate:true, duration:0.6});
    },
    zoomBy(d){ map.setZoom(map.getZoom()+d); },
    setBase(kind){
      if(kind === baseKind) return;
      baseKind = kind;
      if(kind === 'google'){
        // Stay on the current tiles until Google has loaded; if it cannot, the free map remains.
        loadGoogle(function(){ if(baseKind === 'google') swapBase(); });
      } else {
        swapBase();
      }
    },
    fit(coords){
      if(!coords.length) return;
      const b = L.latLngBounds(coords.map(c => [c[1], c[0]]));
      map.fitBounds(b, {padding:[40,40], maxZoom:18});
    },
    fitVehicles(){
      const imeis = Object.keys(markers);
      if(imeis.length === 0) return;
      const pts = imeis.map(imei => markers[imei].getLatLng());
      if(pts.length === 1){
        // Single person: zoom in close (street level, houses visible). 19 since 2026-11-02
        // (client feedback, a second time: "need to zoom more"), the web's follow zoom.
        map.setView(pts[0], 19, {animate:true});
      } else {
        // Multiple vehicles: calculate optimal zoom based on spread
        const b = L.latLngBounds(pts);
        const latSpread = b.getNorth() - b.getSouth();
        const lngSpread = b.getEast() - b.getWest();
        const maxSpread = Math.max(latSpread, lngSpread);
        // Dynamic zoom based on spread
        // One level closer than before (client feedback 2026-11-01: "zoom in a bit"),
        // and fitted tightly: the people are inside the view, not lost in a wide margin.
        // And one more on 2026-11-02 ("need to zoom more").
        let maxZoom = 17;
        if(maxSpread < 0.002) maxZoom = 19;
        else if(maxSpread < 0.005) maxZoom = 18;
        else if(maxSpread < 0.02) maxZoom = 17;
        else if(maxSpread < 0.05) maxZoom = 16;
        else if(maxSpread < 0.1) maxZoom = 15;
        else if(maxSpread < 0.3) maxZoom = 14;
        else if(maxSpread < 0.6) maxZoom = 13;
        else if(maxSpread < 1.0) maxZoom = 12;
        else maxZoom = 11;
        map.fitBounds(b, {padding:[48,48], maxZoom:maxZoom, animate:true});
      }
    }
  };
  map.on('click', (e) => post({type:'mapclick', lat:e.latlng.lat, lng:e.latlng.lng}));
  map.whenReady(() => post({type:'ready', google: !!GKEY}));
</script></body></html>`;
}

/** How long the page may take to answer a ping after the app returns to the foreground. */
const PING_TIMEOUT_MS = 3_000;
/** How long the page may take to report 'ready' after it started loading before Retry is offered. */
const LOAD_TIMEOUT_MS = 12_000;
/** Commands that move the view: replayed after everything is drawn, or a fit would find no markers. */
const VIEW_KEYS = new Set(["center", "fitVehicles", "fitRoute", "fitZones"]);

export default function WebMap({
  vehicles,
  photos,
  route,
  player,
  onPlayback,
  center,
  me,
  follow,
  zoomStep,
  baseLayer,
  circle,
  polygon,
  zones,
  fitZones,
  onZonePress,
  routePieces,
  ghostRoute,
  pins,
  fitRoute,
  fitVehicles,
  showTraffic,
  onTrafficAvailable,
  onGoogleAvailable,
  onSelect,
  onMapPress,
}: Props) {
  // Org-owned Google key (settings on the web dashboard) beats the build-time default.
  const { org } = useAuth();
  const { locale, t } = useI18n();
  const googleKey = org?.googleMapsApiKey?.trim() || GOOGLE_MAPS_API_KEY;
  const mapLanguage: "en" | "bn" = locale === "bn" ? "bn" : "en";

  // Built once per key and language: the page is large and playback re-renders several times a second.
  const source = useMemo(() => ({ html: buildHtml(googleKey, mapLanguage), baseUrl: MAP_REFERRER }), [googleKey, mapLanguage]);

  const ref = useRef<WebView>(null);
  /** Bumped to throw the WebView away and build a new one (its page died in the background). */
  const [webKey, setWebKey] = useState(0);
  const ready = useRef(false);
  /**
   * The latest command of each kind, replayed in order every time the page reports 'ready'.
   * Android may kill or reload a WebView while the app is minimized; the old code only flushed
   * a queue once, so a reloaded page came back empty (no people, no route) - the
   * "nothing on the map after minimizing" report of 2026-11-02.
   */
  const state = useRef(new Map<string, string>());
  const pingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * The page never reported 'ready' (Leaflet could not be downloaded: offline when the map was
   * opened, or the page failed to load). Nothing else notices that - the foreground check only
   * pings a page that was ready - so the map stayed blank until the app was killed. A small
   * "Map could not load - Retry" card is shown; Retry, and the next return to the foreground,
   * build a new WebView. A page that does become ready later (slow network) clears it.
   */
  const [loadFailed, setLoadFailed] = useState(false);
  const loadFailedRef = useRef(false);
  const loadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const markLoadFailed = useCallback((failed: boolean) => {
    loadFailedRef.current = failed;
    setLoadFailed(failed);
  }, []);

  const armLoadWatchdog = useCallback(() => {
    if (loadTimer.current) clearTimeout(loadTimer.current);
    loadTimer.current = setTimeout(() => {
      loadTimer.current = null;
      if (!ready.current) markLoadFailed(true);
    }, LOAD_TIMEOUT_MS);
  }, [markLoadFailed]);

  const pageFailed = useCallback(() => {
    if (ready.current) return; // a page that works is never covered
    if (loadTimer.current) clearTimeout(loadTimer.current);
    loadTimer.current = null;
    markLoadFailed(true);
  }, [markLoadFailed]);

  const inject = useCallback((js: string) => {
    ref.current?.injectJavaScript(`try{${js}}catch(e){};true;`);
  }, []);

  /** `key` = kind of command; the newest one per key is remembered for replay. One-shot commands pass no key. */
  const run = useCallback(
    (key: string | null, js: string) => {
      if (key) {
        state.current.delete(key); // re-insert so replay order follows the latest change
        state.current.set(key, js);
      }
      if (ready.current) inject(js);
    },
    [inject],
  );

  const rebuild = useCallback(() => {
    ready.current = false;
    if (pingTimer.current) clearTimeout(pingTimer.current);
    pingTimer.current = null;
    markLoadFailed(false);
    setWebKey((k) => k + 1);
  }, [markLoadFailed]);

  // Every WebView (the first one and each rebuilt one) gets the load watchdog.
  useEffect(() => {
    armLoadWatchdog();
    return () => {
      if (loadTimer.current) clearTimeout(loadTimer.current);
      loadTimer.current = null;
    };
  }, [webKey, armLoadWatchdog]);

  // Back from the background: check the page is still alive; if it does not answer, rebuild it.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") return;
      if (!ready.current) {
        // Never became ready: try again with a new page if it failed, otherwise it is still
        // loading ('ready' will replay) - make sure the watchdog is running for it.
        if (loadFailedRef.current) rebuild();
        else if (!loadTimer.current) armLoadWatchdog();
        return;
      }
      if (pingTimer.current) clearTimeout(pingTimer.current);
      pingTimer.current = setTimeout(rebuild, PING_TIMEOUT_MS);
      inject("window.MLMap.ping()");
    });
    return () => {
      sub.remove();
      if (pingTimer.current) clearTimeout(pingTimer.current);
    };
  }, [inject, rebuild, armLoadWatchdog]);

  useEffect(() => {
    if (vehicles) run("vehicles", `window.MLMap.setVehicles(${JSON.stringify(vehicles)})`);
  }, [vehicles, run]);

  useEffect(() => {
    if (photos) run("photos", `window.MLMap.setPhotos(${JSON.stringify(photos)})`);
  }, [photos, run]);

  useEffect(() => {
    if (route) {
      run("route", `window.MLMap.setRoute(${JSON.stringify(route)})`);
      if (fitRoute) run("fitRoute", `window.MLMap.fit(${JSON.stringify(route)})`);
    }
  }, [route, fitRoute, run]);

  useEffect(() => {
    if (routePieces) run("pieces", `window.MLMap.setPieces(${JSON.stringify(routePieces)})`);
  }, [routePieces, run]);

  // Order matters, also for the replay after a reload of the page: route, position, play / pause.
  const playerPoints = player?.points;
  const playerSeek = player?.seek;
  const playerPlaying = player?.playing ?? false;
  const playerPace = player?.pace ?? 0;
  useEffect(() => {
    if (playerPoints) run("player", `window.MLMap.setPlayer(${JSON.stringify(playerPoints)})`);
  }, [playerPoints, run]);
  useEffect(() => {
    if (playerSeek) run("playerAt", `window.MLMap.playerSeek(${playerSeek.d})`);
  }, [playerPoints, playerSeek, run]);
  useEffect(() => {
    if (playerPoints) run("playerRun", `window.MLMap.playerRun(${playerPlaying},${playerPace})`);
  }, [playerPoints, playerSeek, playerPlaying, playerPace, run]);

  useEffect(() => {
    if (center) run("center", `window.MLMap.center(${center.lat},${center.lng},${center.zoom ?? 17})`);
  }, [center, run]);
  useEffect(() => {
    if (me !== undefined) run("me", `window.MLMap.setMe(${JSON.stringify(me ?? null)})`);
  }, [me, run]);

  useEffect(() => {
    if (follow) run(null, `window.MLMap.follow(${follow.lat},${follow.lng})`);
  }, [follow, run]);

  useEffect(() => {
    if (zoomStep) run(null, `window.MLMap.zoomBy(${zoomStep.dir})`);
  }, [zoomStep, run]);

  useEffect(() => {
    if (baseLayer) run("base", `window.MLMap.setBase(${JSON.stringify(baseLayer)})`);
  }, [baseLayer, run]);

  useEffect(() => {
    if (circle !== undefined) run("circle", `window.MLMap.setCircle(${JSON.stringify(circle ?? null)})`);
  }, [circle, run]);

  useEffect(() => {
    if (polygon !== undefined) run("polygon", `window.MLMap.setPolygon(${JSON.stringify(polygon ?? null)})`);
  }, [polygon, run]);

  useEffect(() => {
    if (zones) run("zones", `window.MLMap.setZones(${JSON.stringify(zones)})`);
  }, [zones, run]);

  useEffect(() => {
    if (fitZones) run("fitZones", `window.MLMap.fitZones()`);
  }, [fitZones, run]);

  useEffect(() => {
    if (ghostRoute) run("ghost", `window.MLMap.setGhost(${JSON.stringify(ghostRoute)})`);
  }, [ghostRoute, run]);

  useEffect(() => {
    if (pins) run("pins", `window.MLMap.setPins(${JSON.stringify(pins.map((p) => ({ lat: p.lat, lng: p.lng })))})`);
  }, [pins, run]);

  useEffect(() => {
    if (showTraffic !== undefined) run("traffic", `window.MLMap.setTraffic(${showTraffic ? "true" : "false"})`);
  }, [showTraffic, run]);

  useEffect(() => {
    if (fitVehicles) run("fitVehicles", `window.MLMap.fitVehicles()`);
  }, [fitVehicles, run]);

  const onMessage = useCallback(
    (e: WebViewMessageEvent) => {
      try {
        const msg = JSON.parse(e.nativeEvent.data) as {
          type: string;
          imei?: string;
          id?: string;
          lat?: number;
          lng?: number;
          google?: boolean;
          available?: boolean;
          d?: number;
          ended?: boolean;
        };
        if (msg.type === "ready") {
          // Also after a reload of the page: draw everything again.
          ready.current = true;
          if (loadTimer.current) clearTimeout(loadTimer.current);
          loadTimer.current = null;
          markLoadFailed(false);
          const entries = [...state.current.entries()];
          for (const [k, js] of entries) if (!VIEW_KEYS.has(k)) inject(js);
          for (const [k, js] of entries) if (VIEW_KEYS.has(k)) inject(js);
          // The map opens on free tiles: Google can be offered if a key exists, traffic only once it is shown.
          onGoogleAvailable?.(msg.google === true);
          onTrafficAvailable?.(false);
        } else if (msg.type === "loadfailed") {
          pageFailed();
        } else if (msg.type === "pong") {
          if (pingTimer.current) clearTimeout(pingTimer.current);
          pingTimer.current = null;
        } else if (msg.type === "play" && msg.d != null) {
          // A page rebuilt during playback carries on from here (same key, so the order is kept).
          state.current.set("playerAt", `window.MLMap.playerSeek(${msg.d})`);
          onPlayback?.(msg.d, msg.ended === true);
        } else if (msg.type === "traffic") {
          onTrafficAvailable?.(msg.available === true);
        } else if (msg.type === "select" && msg.imei) onSelect?.(msg.imei);
        else if (msg.type === "zone" && msg.id) onZonePress?.(msg.id);
        else if (msg.type === "mapclick" && msg.lat != null && msg.lng != null) {
          onMapPress?.({ lat: msg.lat, lng: msg.lng });
        }
      } catch {
        /* ignore */
      }
    },
    [inject, onPlayback, onSelect, onZonePress, onMapPress, onTrafficAvailable, onGoogleAvailable, markLoadFailed, pageFailed],
  );

  return (
    <View style={styles.fill}>
      <WebView
        key={webKey}
        ref={ref}
        style={styles.fill}
        originWhitelist={["*"]}
        source={source}
        onMessage={onMessage}
        onLoadStart={() => {
          ready.current = false;
          armLoadWatchdog();
        }}
        onError={pageFailed}
        onHttpError={pageFailed}
        // Android kills the WebView's renderer to free memory while the app is minimized, which
        // leaves a blank map; iOS does the same to its content process. Build a new one.
        onRenderProcessGone={rebuild}
        onContentProcessDidTerminate={rebuild}
        javaScriptEnabled
        domStorageEnabled
      />
      {loadFailed ? (
        <View style={styles.failedWrap} pointerEvents="box-none">
          <View style={styles.failed} accessibilityRole="alert">
            <Text style={styles.failedText}>{t("map.loadFailed")}</Text>
            <Pressable
              onPress={rebuild}
              accessibilityRole="button"
              style={({ pressed }) => [styles.retry, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.retryText}>{t("common.retry")}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  failedWrap: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", padding: space.lg },
  failed: {
    maxWidth: 300,
    alignItems: "center",
    gap: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
  },
  failedText: { color: colors.text, fontSize: 15, fontWeight: "600", textAlign: "center" },
  retry: {
    minHeight: touch.min,
    minWidth: 120,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brand,
    borderRadius: radius.sm,
    paddingHorizontal: space.lg,
  },
  retryText: { color: colors.onBrand, fontSize: 16, fontWeight: "700" },
});

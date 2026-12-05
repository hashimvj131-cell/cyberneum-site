"use strict";
// Versioned, same-origin static shell only. Never cache offers or account data.
const CACHE="cyberneum-plus-shell-v28";
const ASSETS=["./index.html","./plus.css","./plus.js","./apps.js","./tools-core.js","./life-core.js","./optimizer-core.js","./optimizer-ui.js","./verified-core.js","./verified-basket.js","./watchlist-core.js","./verified-ui.js","./tutorials.js","./manifest.webmanifest","./icon.svg"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(p=>new Request(p,{cache:"reload"})))).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("cyberneum-plus-shell-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",e=>{
  const url=new URL(e.request.url),scope=new URL(self.registration.scope);
  if(e.request.method!=="GET"||url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname))return;
  const navigation=e.request.mode==="navigate"&&(url.pathname===scope.pathname||url.pathname===scope.pathname+"index.html");
  const asset=navigation?"./index.html":ASSETS.find(p=>new URL(p,scope).pathname===url.pathname);
  if(!asset)return;
  // Serve the installed shell as a coherent version, including query-string variants.
  // Updates arrive through the next service-worker install, not mixed network assets.
  e.respondWith(caches.open(CACHE).then(async cache=>{
    const hit=await cache.match(new URL(asset,scope).href);
    if(hit)return hit;
    return fetch(e.request);
  }));
});

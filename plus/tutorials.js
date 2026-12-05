"use strict";
// Tutorial videos beside each tool: play muted (with captions) while the tool is on screen,
// pause when it scrolls away, and only ever play one at a time.
(()=>{
  const videos=[...document.querySelectorAll("video[data-tutorial]")];
  if(!videos.length)return;
  const reduce=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;
  const saveData=navigator.connection&&navigator.connection.saveData;
  const autoplay=!reduce&&!saveData&&"IntersectionObserver" in window;
  const userPaused=new WeakSet();
  let current=null;

  const showCaptions=v=>{for(const t of v.textTracks||[])if(t.kind==="captions")t.mode="showing"};
  const pauseOthers=v=>videos.forEach(o=>{if(o!==v&&!o.paused)o.pause()});

  videos.forEach(v=>{
    v.addEventListener("loadedmetadata",()=>showCaptions(v));
    v.addEventListener("play",()=>{current=v;pauseOthers(v);userPaused.delete(v)});
    // A pause the visitor chose (not one caused by scrolling) is respected.
    v.addEventListener("pause",()=>{if(v.dataset.autoPausing!=="1"&&!v.ended)userPaused.add(v);v.dataset.autoPausing=""});
    v.addEventListener("volumechange",()=>{if(!v.muted)pauseOthers(v)});
  });

  if(!autoplay)return;

  const ratios=new Map();
  const pick=()=>{
    let best=null,bestRatio=0;
    ratios.forEach((r,v)=>{if(r>bestRatio&&!userPaused.has(v)){best=v;bestRatio=r}});
    if(current&&current!==best&&!current.paused&&current.muted){current.dataset.autoPausing="1";current.pause()}
    if(best&&bestRatio>=0.55&&best.paused){
      if(best.preload==="none")best.preload="auto";
      best.muted=true;
      const p=best.play();if(p&&p.catch)p.catch(()=>{});
    }
  };
  // Start fetching a video shortly before its tool scrolls into view.
  const warm=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting&&e.target.preload==="none"){e.target.preload="metadata";warm.unobserve(e.target)}}),{rootMargin:"400px 0px"});
  const watch=new IntersectionObserver(es=>{es.forEach(e=>ratios.set(e.target,e.isIntersecting?e.intersectionRatio:0));pick()},{threshold:[0,.25,.55,.75,1]});
  videos.forEach(v=>{warm.observe(v);watch.observe(v)});
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&current&&!current.paused){current.dataset.autoPausing="1";current.pause()}else if(!document.hidden)pick()});
})();

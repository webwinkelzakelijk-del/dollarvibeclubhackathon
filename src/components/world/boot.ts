/**
 * First-paint bootstrap. The camera fit is pure maths, shared by React and by a tiny inline
 * script that runs while the HTML is parsed, so the world is placed (and lit for the viewer's
 * local time) BEFORE the first paint: no hidden stage, no intro fade, no layout shift, fast LCP.
 *
 * These functions must stay self-contained (no imports, no closures): bootScript() serialises them.
 */
export type Bounds = { cx: number; cy: number; w: number; h: number };
export type Cam = { x: number; y: number; z: number };

export function fitCamera(b: Bounds, vw: number, vh: number): Cam {
  const small = vw < 640;
  const top = small ? 112 : 96;
  const bottom = small ? 96 : 72;
  const fitW = (vw - 32) / b.w;
  const fitH = (vh - top - bottom) / b.h;
  // portrait phones: let the city bleed a little past the sides instead of floating tiny in the middle
  const z = Math.min(vh > vw * 1.3 ? fitW * 1.55 : fitW, fitH, 1.2);
  return { x: b.cx, y: b.cy - (top - bottom) / 2 / z, z };
}

/** "Inside the room" view. box = roomArtBox, raise = tower lift in world px, s = world px per canvas px. */
export function roomCamera(box: { left: number; top: number }, raise: number, s: number, vw: number, vh: number): Cam {
  const top = vw < 640 ? 112 : 92;
  const availH = vh - top - 56;
  const z = Math.min((vw * 0.92) / (560 * s), availH / (540 * s + raise), 2.9);
  return { x: box.left + 256 * s, y: box.top + 300 * s - raise / 2 - (top - 56) / 2 / z, z };
}

export function daylightOf(h: number): number {
  const sm = (t: number) => t * t * (3 - 2 * t);
  if (h >= 8 && h < 18) return 1;
  if (h >= 20 || h < 6) return 0;
  if (h < 8) return Math.round(sm((h - 6) / 2) * 1000) / 1000;
  return Math.round(sm(1 - (h - 18) / 2) * 1000) / 1000;
}

export function transformOf(c: Cam, vw: number, vh: number): string {
  return `translate3d(${(vw / 2 - c.x * c.z).toFixed(2)}px, ${(vh / 2 - c.y * c.z).toFixed(2)}px, 0) scale(${c.z.toFixed(5)})`;
}

type BootArgs = {
  bounds: Bounds;
  /** 3D engine, terrace mall layout: the default frame (plaza + nearest two levels) in stage px */
  bounds3d?: Bounds;
  room: { box: { left: number; top: number }; raise: number; s: number } | null;
  /** server's engine hint (cookie / default policy) */
  e3d?: boolean;
  /** tiny room list for the early 3D massing */
  rooms?: { slug: string; x: number; y: number; netVotes: number; floors: number; brand: string }[];
};

/** Inline <script> body: places the stage, sets --d / data-day and picks the plaza variant. */
export function bootScript(args: BootArgs): string {
  return `(function(){try{
var fit=${fitCamera.toString()};var room=${roomCamera.toString()};var dl=${daylightOf.toString()};var tf=${transformOf.toString()};
var A=${JSON.stringify(args)};var vw=innerWidth,vh=innerHeight;
var q=new URLSearchParams(location.search),t=q.get("time"),d=null;
var e3=!!A.e3d,qe=q.get("engine"),grid=q.get("layout")==="grid";try{var ls=localStorage.getItem("vt_engine");if(qe==="3d"||qe==="2d")e3=qe==="3d";else if(ls==="3d"||ls==="2d")e3=ls==="3d";if(e3&&sessionStorage.getItem("vt_engine_failed")&&qe!=="3d"&&ls!=="3d")e3=false;if(!q.get("layout")&&localStorage.getItem("vt_layout")==="grid")grid=true;}catch(_){}
if(e3&&!window.WebGL2RenderingContext)e3=false;
var c=A.room?room(A.room.box,A.room.raise,A.room.s,vw,vh):fit(e3&&A.bounds3d&&!grid?A.bounds3d:A.bounds,vw,vh);
var st=document.getElementById("vt-stage");if(st){st.style.transform=tf(c,vw,vh);st.style.setProperty("--iz",(1/c.z).toFixed(5));}
if(t==="day")d=1;else if(t==="night")d=0;else if(t==="dusk"||t==="dawn")d=.5;else if(q.get("daylight")!=null&&!isNaN(+q.get("daylight")))d=Math.min(1,Math.max(0,+q.get("daylight")));
if(d==null){var n=new Date();d=dl(n.getHours()+n.getMinutes()/60);}
var w=document.getElementById("vt-world");if(w){w.style.setProperty("--d",String(d));if(d>=.5)w.setAttribute("data-day","");w.setAttribute("data-boot-d",String(d));}
window.__VT_BOOT={cam:c,d:d,e3d:e3,rooms:A.rooms||[]};if(window.__vtStartEarly)window.__vtStartEarly();
var ps=document.querySelectorAll("img[data-plaza]");for(var i=0;i<ps.length;i++){var im=ps[i],v=im.getAttribute("data-plaza");if((v==="night"&&d<1)||(v==="day"&&d>0)||v==="single"){im.src=im.getAttribute("data-src");}}
}catch(e){}})();`;
}

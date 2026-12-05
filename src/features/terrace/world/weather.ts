import { WEATHERS, type WeatherKind } from "./shared";

/**
 * Weather choice store (tools-rail picker <-> world) + the visitor's REAL local weather from Open-Meteo
 * (free, no key; data CC BY 4.0, see public/city3d/LICENSES.md). No geolocation prompt: the location is
 * approximated from the browser's time zone. Cached 30 min in sessionStorage; any failure -> "clear".
 */
export type WeatherChoice = WeatherKind | "auto";

export type WeatherParams = {
  clouds: number;
  dark: number;
  cover: number;
  rain: number;
  snow: number;
  wet: number;
  snowCover: number;
  /** fog distance beyond the dome (units) */
  fogFar: number;
  lightning: boolean;
  wind: [number, number];
};

export const PARAMS: Record<WeatherKind, WeatherParams> = {
  clear: { clouds: 7, dark: 0, cover: 0.12, rain: 0, snow: 0, wet: 0, snowCover: 0, fogFar: 260, lightning: false, wind: [0.5, 0.2] },
  cloudy: { clouds: 30, dark: 0.22, cover: 0.62, rain: 0, snow: 0, wet: 0, snowCover: 0, fogFar: 200, lightning: false, wind: [0.8, 0.3] },
  rain: { clouds: 36, dark: 0.55, cover: 0.88, rain: 0.7, snow: 0, wet: 1, snowCover: 0, fogFar: 140, lightning: false, wind: [1.2, 0.5] },
  storm: { clouds: 44, dark: 0.82, cover: 1, rain: 1, snow: 0, wet: 1, snowCover: 0, fogFar: 115, lightning: true, wind: [2.2, 0.9] },
  snow: { clouds: 32, dark: 0.28, cover: 0.8, rain: 0, snow: 1, wet: 0.2, snowCover: 0.85, fogFar: 125, lightning: false, wind: [0.5, 0.25] },
  fog: { clouds: 10, dark: 0.15, cover: 0.55, rain: 0, snow: 0, wet: 0.35, snowCover: 0, fogFar: 48, lightning: false, wind: [0.25, 0.1] },
};

/* ---------------- store ---------------- */
const KEY = "vt_weather";
let choice: WeatherChoice | null = null;
let live: WeatherKind | null = null;
const subs = new Set<(c: WeatherChoice, effective: WeatherKind) => void>();

function read(): WeatherChoice {
  if (choice) return choice;
  try {
    const q = typeof location !== "undefined" ? new URLSearchParams(location.search).get("weather") : null;
    if (q && (q === "auto" || (WEATHERS as string[]).includes(q))) return (choice = q as WeatherChoice);
    const s = localStorage.getItem(KEY);
    if (s && (s === "auto" || (WEATHERS as string[]).includes(s))) return (choice = s as WeatherChoice);
  } catch {
    /* storage blocked */
  }
  return (choice = "auto");
}
export function weatherChoice(): WeatherChoice {
  return read();
}
export function effectiveWeather(): WeatherKind {
  const c = read();
  return c === "auto" ? (live ?? "clear") : c;
}
export function setWeatherChoice(c: WeatherChoice) {
  choice = c;
  try {
    localStorage.setItem(KEY, c);
  } catch {
    /* ignore */
  }
  if (c === "auto") void loadLiveWeather();
  emit();
}
export function subscribeWeather(cb: (c: WeatherChoice, effective: WeatherKind) => void): () => void {
  subs.add(cb);
  return () => subs.delete(cb);
}
function emit() {
  const c = read();
  const e = effectiveWeather();
  subs.forEach((f) => f(c, e));
}
/** the live weather's label for the picker ("Live: rain, 7°C") */
export let liveLabel: string | null = null;

/* ---------------- Open-Meteo ---------------- */
// approximate coordinates of common IANA time zones (no permission prompt, no IP lookup)
const TZ: Record<string, [number, number]> = {
  "Europe/Amsterdam": [52.37, 4.9],
  "Europe/Brussels": [50.85, 4.35],
  "Europe/London": [51.51, -0.13],
  "Europe/Dublin": [53.35, -6.26],
  "Europe/Paris": [48.86, 2.35],
  "Europe/Berlin": [52.52, 13.4],
  "Europe/Madrid": [40.42, -3.7],
  "Europe/Lisbon": [38.72, -9.14],
  "Europe/Rome": [41.9, 12.5],
  "Europe/Zurich": [47.37, 8.54],
  "Europe/Vienna": [48.21, 16.37],
  "Europe/Stockholm": [59.33, 18.07],
  "Europe/Oslo": [59.91, 10.75],
  "Europe/Copenhagen": [55.68, 12.57],
  "Europe/Helsinki": [60.17, 24.94],
  "Europe/Warsaw": [52.23, 21.01],
  "Europe/Prague": [50.08, 14.44],
  "Europe/Athens": [37.98, 23.73],
  "Europe/Istanbul": [41.01, 28.98],
  "Europe/Kiev": [50.45, 30.52],
  "Europe/Kyiv": [50.45, 30.52],
  "Europe/Moscow": [55.76, 37.62],
  "America/New_York": [40.71, -74.0],
  "America/Toronto": [43.65, -79.38],
  "America/Chicago": [41.88, -87.63],
  "America/Denver": [39.74, -104.99],
  "America/Phoenix": [33.45, -112.07],
  "America/Los_Angeles": [34.05, -118.24],
  "America/Vancouver": [49.28, -123.12],
  "America/Mexico_City": [19.43, -99.13],
  "America/Sao_Paulo": [-23.55, -46.63],
  "America/Argentina/Buenos_Aires": [-34.6, -58.38],
  "America/Bogota": [4.71, -74.07],
  "Asia/Dubai": [25.2, 55.27],
  "Asia/Kolkata": [19.08, 72.88],
  "Asia/Calcutta": [19.08, 72.88],
  "Asia/Singapore": [1.35, 103.82],
  "Asia/Bangkok": [13.76, 100.5],
  "Asia/Jakarta": [-6.2, 106.85],
  "Asia/Hong_Kong": [22.32, 114.17],
  "Asia/Shanghai": [31.23, 121.47],
  "Asia/Taipei": [25.03, 121.57],
  "Asia/Seoul": [37.57, 126.98],
  "Asia/Tokyo": [35.68, 139.69],
  "Asia/Manila": [14.6, 120.98],
  "Australia/Sydney": [-33.87, 151.21],
  "Australia/Melbourne": [-37.81, 144.96],
  "Pacific/Auckland": [-36.85, 174.76],
  "Africa/Johannesburg": [-26.2, 28.05],
  "Africa/Lagos": [6.52, 3.38],
  "Africa/Cairo": [30.04, 31.24],
  "Africa/Nairobi": [-1.29, 36.82],
};

/** WMO weather interpretation codes -> our states */
export function fromWmo(code: number): WeatherKind {
  if (code >= 95) return "storm";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if (code === 45 || code === 48) return "fog";
  if (code === 3 || code === 2) return "cloudy";
  return "clear";
}

let inflight: Promise<void> | null = null;
export function loadLiveWeather(): Promise<void> {
  if (live || inflight || typeof window === "undefined") return inflight ?? Promise.resolve();
  inflight = (async () => {
    try {
      const cached = sessionStorage.getItem("vt_weather_live");
      if (cached) {
        const c = JSON.parse(cached) as { at: number; kind: WeatherKind; label: string };
        if (Date.now() - c.at < 30 * 60_000) {
          live = c.kind;
          liveLabel = c.label;
          emit();
          return;
        }
      }
    } catch {
      /* ignore */
    }
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const [lat, lon] = TZ[tz] ?? TZ["Europe/Amsterdam"];
      const ctl = new AbortController();
      const to = setTimeout(() => ctl.abort(), 5000);
      const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=weather_code,temperature_2m,cloud_cover&timezone=auto`, { signal: ctl.signal });
      clearTimeout(to);
      const j = (await r.json()) as { current?: { weather_code?: number; temperature_2m?: number } };
      const code = j.current?.weather_code ?? 0;
      live = fromWmo(code);
      const city = tz.split("/").pop()?.replace(/_/g, " ") ?? "";
      liveLabel = `${city}: ${live}${j.current?.temperature_2m != null ? `, ${Math.round(j.current.temperature_2m)}°C` : ""}`;
      try {
        sessionStorage.setItem("vt_weather_live", JSON.stringify({ at: Date.now(), kind: live, label: liveLabel }));
      } catch {
        /* ignore */
      }
    } catch {
      live = "clear";
    }
    emit();
  })();
  return inflight;
}

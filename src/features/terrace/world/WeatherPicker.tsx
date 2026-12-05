"use client";
import { useEffect, useState } from "react";
import { WEATHERS, type WeatherKind } from "./shared";
import { effectiveWeather, liveLabel, loadLiveWeather, setWeatherChoice, subscribeWeather, weatherChoice, type WeatherChoice } from "./weather";

/**
 * T-9 weather picker for the tools rail: Live (the visitor's local weather, Open-Meteo) or a fixed state.
 * Imports no three.js. Drop it in the rail: <WeatherPicker />. The mounted world follows the shared store.
 */
const ICON: Record<WeatherKind, string> = { clear: "☀", cloudy: "☁", rain: "🌧", storm: "⛈", snow: "❄", fog: "🌫" };
const LABEL: Record<WeatherKind, string> = { clear: "Clear", cloudy: "Cloudy", rain: "Rain", storm: "Storm", snow: "Snow", fog: "Fog" };

export function WeatherPicker({ className }: { className?: string }) {
  const [choice, setChoice] = useState<WeatherChoice>("auto");
  const [eff, setEff] = useState<WeatherKind>("clear");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const sync = (c: WeatherChoice, e: WeatherKind) => {
      setChoice(c);
      setEff(e);
    };
    sync(weatherChoice(), effectiveWeather());
    if (weatherChoice() === "auto") void loadLiveWeather();
    return subscribeWeather(sync);
  }, []);
  const btn: React.CSSProperties = { display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "6px 10px", border: 0, borderRadius: 8, background: "transparent", color: "#F4F1E9", font: "500 13px/1.2 inherit", cursor: "pointer", textAlign: "left" };
  return (
    <div className={className} style={{ position: "relative" }}>
      <button
        type="button"
        aria-label={`Weather: ${choice === "auto" ? `live (${LABEL[eff]})` : LABEL[eff]}`}
        title={choice === "auto" ? (liveLabel ? `Live weather: ${liveLabel}` : "Live weather") : `Weather: ${LABEL[eff]}`}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        style={{ width: 40, height: 40, borderRadius: 999, border: "1px solid rgba(244,241,233,.18)", background: "rgba(16,21,29,.82)", color: "#F4F1E9", fontSize: 18, cursor: "pointer" }}
      >
        {ICON[eff]}
      </button>
      {open && (
        <div role="menu" style={{ position: "absolute", right: 48, bottom: 0, minWidth: 168, padding: 6, borderRadius: 12, background: "rgba(16,21,29,.94)", border: "1px solid rgba(244,241,233,.14)", boxShadow: "0 8px 24px rgba(0,0,0,.35)", zIndex: 30 }}>
          <button type="button" role="menuitemradio" aria-checked={choice === "auto"} style={{ ...btn, background: choice === "auto" ? "rgba(114,198,189,.18)" : "transparent" }} onClick={() => (setWeatherChoice("auto"), setOpen(false))}>
            <span style={{ width: 20 }}>📍</span>
            <span>
              Live
              <span style={{ display: "block", fontSize: 11, opacity: 0.65 }}>{liveLabel ?? "your local weather"}</span>
            </span>
          </button>
          {WEATHERS.map((w) => (
            <button key={w} type="button" role="menuitemradio" aria-checked={choice === w} style={{ ...btn, background: choice === w ? "rgba(114,198,189,.18)" : "transparent" }} onClick={() => (setWeatherChoice(w), setOpen(false))}>
              <span style={{ width: 20 }}>{ICON[w]}</span>
              {LABEL[w]}
            </button>
          ))}
          <div style={{ padding: "4px 10px 2px", fontSize: 10, opacity: 0.5, color: "#F4F1E9" }}>Weather data: Open-Meteo.com (CC BY 4.0)</div>
        </div>
      )}
    </div>
  );
}

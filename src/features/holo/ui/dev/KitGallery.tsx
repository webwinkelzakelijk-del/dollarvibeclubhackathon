"use client";
/** /dev/holo-kit — the whole HOLO UI kit at 1440 and 390 widths (dev only). */
import { useState } from "react";
import { HoloLogo, HoloMark } from "../logo";
import { Button, Card, Chip, Input, Label, Panel, Sq, Tag } from "../primitives";
import { Compass, SoundToggle, ZoomScale } from "../hud";
import { holoToast, HoloToasts, MapLabel } from "../panels";

const VIEWS = [
  { id: "boot", label: "Boot (full)" },
  { id: "boot-short", label: "Boot (short)" },
  { id: "howto", label: "How-to" },
  { id: "hud", label: "HUD + drawers" },
];

function Frame({ view, w, h, scale }: { view: string; w: number; h: number; scale: number }) {
  return (
    <div className="holo-kit-frame" style={{ width: w * scale, height: h * scale }}>
      <iframe title={`${view} ${w}`} src={`/dev/holo-kit/frame?view=${view}`} width={w} height={h} style={{ transform: `scale(${scale})` }} />
      <span className="holo-num holo-dim holo-kit-dim">
        {w} × {h}
      </span>
    </div>
  );
}

export function KitGallery() {
  const [chips, setChips] = useState<string[]>(["AI tools"]);
  const [nonce, setNonce] = useState(0);
  return (
    <main className="holo-page holo holo-kit">
      <header className="holo-kit-head">
        <HoloLogo className="holo-kit-logo" />
        <Label dim>HOLO UI kit · H-1 · dev only</Label>
      </header>

      <section className="holo-kit-sec">
        <Label dim>001 / Logotype</Label>
        <div className="holo-kit-row">
          <HoloLogo style={{ height: 40 }} />
          <HoloLogo variant="outline" style={{ height: 40 }} />
          <HoloLogo goldMark style={{ height: 40 }} />
          <HoloMark style={{ height: 40 }} />
          <HoloMark variant="outline" style={{ height: 40 }} />
        </div>
      </section>

      <section className="holo-kit-sec">
        <Label dim>002 / Primitives</Label>
        <div className="holo-kit-row">
          <Button variant="primary" glyph>
            Enter the map
          </Button>
          <Button cut="tl" glyph="menu">
            Line
          </Button>
          <Button variant="glass" cut="tl br">
            Glass
          </Button>
          <Button variant="gold" cut="tr bl">
            Sponsor
          </Button>
          <Button variant="ghost">Ghost</Button>
          <Button size="sm" variant="primary" cut="tr">
            Small
          </Button>
        </div>
        <div className="holo-kit-row">
          <Tag>AI tools</Tag>
          <Tag tone="gold">Sponsored</Tag>
          <Tag tone="teal">Live</Tag>
          <Tag tone="dim">Draft</Tag>
          {["AI tools", "Fitness", "Web design"].map((c) => (
            <Chip key={c} active={chips.includes(c)} count={3} onClick={() => setChips((v) => (v.includes(c) ? v.filter((x) => x !== c) : [...v, c]))}>
              {c}
            </Chip>
          ))}
          <span className="holo-label">
            <Sq /> Square marker
          </span>
          <span className="holo-live-dot" />
        </div>
        <div className="holo-kit-row" style={{ maxWidth: 380 }}>
          <Input placeholder="Search rooms" />
        </div>
        <div className="holo-kit-row">
          <Panel style={{ padding: 18, width: 260 }}>
            <Label dim>Panel · glass</Label>
            <p style={{ margin: "8px 0 0", fontSize: 14 }}>Chamfered TL + BR with a hairline that follows the cut.</p>
          </Panel>
          <Panel surface="solid" cut="tr bl" hair="glow" style={{ padding: 18, width: 260 }}>
            <Label dim>Panel · solid · glow</Label>
          </Panel>
          <Card index={7} style={{ width: 200, height: 140 }}>
            <div style={{ marginTop: 70, fontWeight: 700, textTransform: "uppercase" }}>Card</div>
          </Card>
        </div>
        <div className="holo-kit-row">
          <Compass heading={32} />
          <div style={{ width: 120 }}>
            <ZoomScale zoom={2} metersPerPx={14} />
          </div>
          <SoundToggle />
          <Button onClick={() => holoToast({ title: "New neighbor moved in", body: "Acme opened a room", tone: nonce % 2 ? "gold" : "glow" })} cut="tr">
            Fire toast
          </Button>
          <Button onClick={() => setNonce((n) => n + 1)} variant="ghost">
            Reload frames
          </Button>
          <div style={{ position: "relative", width: 220, height: 60 }}>
            <MapLabel name="Neuron Labs" category="AI tools" votes={41} x={110} y={50} />
          </div>
        </div>
      </section>

      {VIEWS.map((v, i) => (
        <section className="holo-kit-sec" key={v.id + nonce}>
          <Label dim>
            {String(i + 3).padStart(3, "0")} / {v.label}
          </Label>
          <div className="holo-kit-frames">
            <Frame view={v.id} w={1440} h={900} scale={0.6} />
            <Frame view={v.id} w={390} h={844} scale={0.64} />
          </div>
        </section>
      ))}
      <HoloToasts />
    </main>
  );
}

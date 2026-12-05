// public/city3d/manifest.json from the Blender kit report (art/blender/city3d/kit-report.json).
import fs from "node:fs";
const report = JSON.parse(fs.readFileSync("art/blender/city3d/kit-report.json", "utf8"));
const CONTRACT = ["Brand_Primary", "Brand_Accent", "LED_Brand", "Windows_Lit", "Glass", "Sign_Face", "Logo_Face", "Billboard_Face"];
const manifest = {
  version: 1,
  file: "kit.glb",
  bytes: fs.statSync("public/city3d/kit.glb").size,
  contract: "src/lib/city3d.ts (1 unit = 1 cell, Y up, block 0.76, ground floor 0.22, floor 0.16)",
  styles: ["glass-tower", "office", "brick-loft", "storefront", "studio", "landmark"],
  roofs: ["flat", "garden", "terrace", "antenna", "billboard", "dome"],
  origins: {
    building: "<style>__ground/__floor and roof__*: origin = block ground centre; place at (gx+0.5, base, gy+0.5); ground base 0, floor k base 0.22+0.16*(k-1), roof base 0.22+0.16*(floors-1)",
    piece: "road__*, sidewalk__block, park__tile, water__open, quay__edge, lot__for_lease, maglev__track: origin = cell centre at y=0; place at (gx+0.5, 0, gy+0.5)",
    plaza: "plaza__center: origin = centre of the 2x2 plaza = (1, 0, 1)",
    prop: "prop__*: origin = foot on the ground (trees, lamp, bench, car, boat) or craft centre (flyers, drone, maglev cars, hoverboat)",
  },
  orientation: {
    facades: "front-left facade = +Z face, front-right facade = +X face (seen by the +X+Z camera). Sign_Face is on the +Z face of <style>__ground; Logo_Face on the +X face of each part (use the top part's).",
    faceUVs: "Sign_Face / Logo_Face / Billboard_Face are single quads with UV (0,0) bottom-left .. (1,1) top-right as seen by the camera.",
    road__straight: "lanes along X; rotate 90° about Y for lanes along Z",
    road__crosswalk: "lanes along X, zebra across the middle",
    quay__edge: "land (quay) along the -X edge of the cell, water elsewhere; rotate about Y for other sides",
    maglev__track: "beam along X at height 0.55, one cell long; maglev cars ride on top (y ≈ 0.6)",
    vehicles: "flyers / car / maglev / hoverboat / boat face +X (front = +X)",
  },
  materials: Object.fromEntries(CONTRACT.map((m) => [m, Object.entries(report).filter(([, r]) => r.materials.includes(m)).map(([n]) => n)])),
  nodes: Object.fromEntries(Object.entries(report).map(([n, r]) => [n, { kind: r.kind, tris: r.tris }])),
};
fs.writeFileSync("public/city3d/manifest.json", JSON.stringify(manifest, null, 2) + "\n");
console.log("manifest:", Object.keys(manifest.nodes).length, "nodes,", (manifest.bytes / 1024).toFixed(0), "KB");

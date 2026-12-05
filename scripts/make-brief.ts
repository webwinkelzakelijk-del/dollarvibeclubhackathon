/** Writes sample briefs: npx tsx scripts/make-brief.ts <outDir> */
import { readFileSync, writeFileSync } from "node:fs";
import { buildBriefPdf } from "../src/lib/brief-pdf";
const out = process.argv[2] ?? ".";
const origin = "https://vibetribe.apps.breezedeploy.dev";
const styleImage = new Uint8Array(readFileSync("public/brief/style-reference.jpg"));
(async () => {
  writeFileSync(`${out}/brief-generic.pdf`, await buildBriefPdf({ origin, styleImage }));
  writeFileSync(
    `${out}/brief-member.pdf`,
    await buildBriefPdf({ origin, styleImage, member: { displayName: "Tommy Ünal", username: "tommy", paid: true, connected: false, room: { slug: "tommys-studio", status: "changes_requested", version: 2, adminNote: "Sign is cut off at the top — move it down a bit.", live: false } } }),
  );
  console.log("ok");
})();

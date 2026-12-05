// Optimise the Blender export WITHOUT touching the contract (node + material names):
// dedup, prune, weld, quantize, meshopt compression. No join/flatten/palette/simplify.
//   node art/city3d-optimize.mjs  (public/city3d/kit.raw.glb -> public/city3d/kit.glb)
import fs from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { dedup, prune, weld, quantize, reorder, textureCompress } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";

const [src = "public/city3d/kit.raw.glb", dst = "public/city3d/kit.glb"] = process.argv.slice(2);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(src);
await doc.transform(dedup({ keepUniqueNames: true }), prune({ keepLeaves: true }), weld(), reorder({ encoder: MeshoptEncoder }), quantize());
let tex = doc.getRoot().listTextures().length;
if (tex) {
  const sharp = (await import("sharp")).default;
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: "webp", resize: [1024, 1024] }));
}
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(dst, doc);
const root = doc.getRoot();
const names = root.listNodes().map((n) => n.getName());
const mats = root.listMaterials().map((m) => m.getName());
console.log(`${src} (${(fs.statSync(src).size / 1024).toFixed(0)} KB) -> ${dst} (${(fs.statSync(dst).size / 1024).toFixed(0)} KB)`);
console.log(`nodes ${names.length}: ${names.join(" ")}`);
console.log(`materials ${mats.length}: ${mats.filter((m) => !/^[ME]_/.test(m)).join(" ")} (+ ${mats.filter((m) => /^[ME]_/.test(m)).length} neutral)`);

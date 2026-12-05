// Optimise the Blender export WITHOUT touching the contract (node + material names):
// dedup, prune, weld, quantize, meshopt compression. No join/flatten/palette/simplify.
//   node art/city3d-optimize.mjs  (public/city3d/kit.raw.glb -> public/city3d/kit.glb)
import fs from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from "@gltf-transform/extensions";
import { dedup, prune, weld, quantize, reorder } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";

const [src = "public/city3d/kit.raw.glb", dst = "public/city3d/kit.glb"] = process.argv.slice(2);
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(src);
await doc.transform(dedup({ keepUniqueNames: true }), prune({ keepLeaves: true, keepAttributes: true }), weld(), reorder({ encoder: MeshoptEncoder }), quantize({ pattern: /^(NORMAL|TEXCOORD_\d+)$/ }) /* POSITION stays float: node transforms stay identity, so clone().position.set() is safe */);
// textures: Blender already exports the AO atlas as WebP (export_image_format="WEBP")
// quantized NORMAL/TEXCOORD are only valid with KHR_mesh_quantization declared
doc.createExtension(KHRMeshQuantization).setRequired(true);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(dst, doc);
const root = doc.getRoot();
const names = root.listNodes().map((n) => n.getName());
const mats = root.listMaterials().map((m) => m.getName());
console.log(`${src} (${(fs.statSync(src).size / 1024).toFixed(0)} KB) -> ${dst} (${(fs.statSync(dst).size / 1024).toFixed(0)} KB)`);
console.log(`nodes ${names.length}: ${names.join(" ")}`);
console.log(`materials ${mats.length}: ${mats.filter((m) => !/^[ME]_/.test(m)).join(" ")} (+ ${mats.filter((m) => /^[ME]_/.test(m)).length} neutral)`);

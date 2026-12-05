// List node names + material names of a GLB (verifies the city3d.ts contract survives optimisation).
import { NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMaterialsEmissiveStrength, KHRTextureTransform, EXTTextureWebP } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
const file = process.argv[2] ?? "public/city3d/kit.glb";
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMaterialsEmissiveStrength, KHRTextureTransform, EXTTextureWebP]).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(file);
const root = doc.getRoot();
console.log("nodes", root.listNodes().length, root.listNodes().map((n) => n.getName()).join(" "));
console.log("materials", root.listMaterials().map((m) => m.getName()).join(" "));
console.log("textures", root.listTextures().length);

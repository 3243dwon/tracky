// Copies the pose engine out of node_modules so the site serves it itself: the version always
// matches the package, and nothing about a visitor's swing depends on a third-party CDN.
import { cp, mkdir, readFile, rm } from "node:fs/promises";

const pkg = "node_modules/@mediapipe/tasks-vision";
const { version } = JSON.parse(await readFile(`${pkg}/package.json`, "utf8"));
await rm("public/engine", { recursive: true, force: true });
await mkdir("public/engine", { recursive: true });
for (const f of ["vision_wasm_internal", "vision_wasm_nosimd_internal"])
  for (const ext of ["js", "wasm"]) await cp(`${pkg}/wasm/${f}.${ext}`, `public/engine/${version}/${f}.${ext}`);

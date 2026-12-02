// Décode une image EXR avec le lecteur de three (tests/node_modules : « cd tests && npm install --no-save three@0.180.0 ») et écrit ses
// valeurs RGB en flottants bruts, plus un résumé (taille, maximum) sur la sortie. Appelé par meshy.py : node exr.mjs <image.exr> <sortie.f32>
import {EXRLoader} from '../../tests/node_modules/three/examples/jsm/loaders/EXRLoader.js';
import * as THREE from '../../tests/node_modules/three/build/three.module.js';
import fs from 'fs';
const [,, src, dst] = process.argv;
const b = fs.readFileSync(src); const l = new EXRLoader(); l.setDataType(THREE.FloatType);
const d = l.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
const n = d.width * d.height, c = d.data.length / n, rgb = new Float32Array(n * 3); let max = 0, som = 0; const h = new Array(12).fill(0);
for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const v = d.data[i * c + k]; rgb[i * 3 + k] = v; if (v > max) max = v; som += v; h[Math.min(11, Math.floor(v * 4))]++; }
fs.writeFileSync(dst, Buffer.from(rgb.buffer));
console.log(JSON.stringify({w: d.width, h: d.height, canaux: c, max, moyenne: som / n / 3, histo_quarts: h}));

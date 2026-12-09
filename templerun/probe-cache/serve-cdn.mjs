// T-44 probe support: local HTTPS mirror of the Babylon CDN paths the game requests.
// The sandbox blocks Chromium's outbound connection to cdn.babylonjs.com (curl succeeds, the
// browser gets ERR_CONNECTION_CLOSED), and the Draco worker's importScripts() bypasses
// Playwright's page.route. Mirroring the host at 127.0.0.1:443 (via
// --host-resolver-rules + --ignore-certificate-errors in the probe launch args) intercepts
// every request, including worker ones. Probe-only: game code and deployment are untouched.
import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAP = {
    '/babylon.js': ['babylon.js', 'application/javascript'],
    '/loaders/babylonjs.loaders.min.js': ['babylonjs.loaders.min.js', 'application/javascript'],
    '/v9.38.1/draco_decoder_gltf.wasm': ['draco_decoder_gltf.wasm', 'application/wasm'],
    '/v9.38.1/draco_wasm_wrapper_gltf.js': ['draco_wasm_wrapper_gltf.js', 'application/javascript'],
};

const server = https.createServer({
    key: fs.readFileSync(path.join(HERE, 'key.pem')),
    cert: fs.readFileSync(path.join(HERE, 'cert.pem')),
}, (req, res) => {
    const entry = MAP[req.url.split('?')[0]];
    if (!entry) { res.writeHead(404); res.end('not mirrored'); return; }
    res.writeHead(200, { 'Content-Type': entry[1], 'Cache-Control': 'no-store' });
    fs.createReadStream(path.join(HERE, entry[0])).pipe(res);
});
server.listen(443, '127.0.0.1', () => console.log('cdn mirror on https://127.0.0.1:443'));
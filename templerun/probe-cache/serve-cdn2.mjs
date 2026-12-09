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
    if (!entry) { console.log('404', req.url); res.writeHead(404); res.end('not mirrored'); return; }
    console.log('SERVE', req.url, 'conn', req.socket.remoteAddress);
    res.writeHead(200, { 'Content-Type': entry[1], 'Cache-Control': 'no-store' });
    const rs = fs.createReadStream(path.join(HERE, entry[0]));
    rs.on('error', e => { console.log('STREAM ERR', req.url, e.message); res.end(); });
    res.on('error', e => console.log('RES ERR', req.url, e.message));
    rs.pipe(res);
});
server.on('tlsClientError', e => console.log('TLS ERR', e.message));
server.listen(443, '127.0.0.1', () => console.log('cdn mirror v2 on 443'));

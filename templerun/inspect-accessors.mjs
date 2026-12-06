import fs from 'fs';

function parseGLB(path) {
    const buf = fs.readFileSync(path);
    let off = 12;
    const jsonLen = buf.readUInt32LE(off); off += 4;
    return JSON.parse(buf.slice(off, off + jsonLen).toString('utf8'));
}

const gltf = parseGLB('C:/Users/admin/git/edugames4children/templerun/assets/tracks/Machu/Base/base_pack.glb');

// Per-mesh POSITION accessor bbox (raw vertex data)
for (let mi = 0; mi < gltf.meshes.length; mi++) {
    const m = gltf.meshes[mi];
    const prim = m.primitives[0];
    if (!prim.attributes.POSITION) continue;
    const acc = gltf.accessors[prim.attributes.POSITION];
    const baseName = m.name.replace(/\.\d+$/, '');
    // Only print key pieces
    if (['straight_a', 'turn_left_a', 'turn_right_a', 'curve_a', 'jump_over_a', 'slide_under_a'].includes(baseName)) {
        console.log('mesh=' + m.name);
        console.log('  bbox min=[' + acc.min.map(v => v.toFixed(3)).join(',') + ']');
        console.log('  bbox max=[' + acc.max.map(v => v.toFixed(3)).join(',') + ']');
    }
}

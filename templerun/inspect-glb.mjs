import fs from 'fs';

function parseGLB(path) {
    const buf = fs.readFileSync(path);
    let off = 12;
    const jsonLen = buf.readUInt32LE(off); off += 4;
    return JSON.parse(buf.slice(off, off + jsonLen).toString('utf8'));
}

const gltf = parseGLB('assets/tracks/Machu/Base/base_pack.glb');
const nodes = gltf.nodes;

// Per-mesh POSITION accessor bbox
const meshBBox = [];
for (let mi = 0; mi < gltf.meshes.length; mi++) {
    const m = gltf.meshes[mi];
    const prim = m.primitives[0];
    if (!prim.attributes.POSITION) { meshBBox.push(null); continue; }
    const acc = gltf.accessors[prim.attributes.POSITION];
    meshBBox.push({ min: acc.min, max: acc.max });
}

const targets = ['straight_a', 'turn_left_a', 'turn_right_a', 'curve_a', 'jump_over_a', 'slide_under_a'];
for (const t of targets) {
    const topIdx = nodes.findIndex(n => n.name === t);
    console.log('=== ' + t + ' (top node idx=' + topIdx + ') ===');
    if (topIdx < 0) { console.log('NOT FOUND'); continue; }

    function walk(idx, depth) {
        const n = nodes[idx];
        let info = '';
        if (n.mesh !== undefined) {
            const bb = meshBBox[n.mesh];
            const minStr = bb ? '[' + bb.min.map(v => v.toFixed(2)).join(',') + ']' : '(no pos)';
            info += ' mesh=' + gltf.meshes[n.mesh].name + ' bboxMin=' + minStr;
        }
        if (n.translation) info += ' t=[' + n.translation.map(v => +v.toFixed(3)).join(',') + ']';
        const isIdentity = JSON.stringify(n.rotation) === '[0,0,0,-1]' || JSON.stringify(n.rotation) === '[-1,0,0,0]';
        if (n.rotation && !isIdentity) info += ' r=[' + n.rotation.map(v => +v.toFixed(2)).join(',') + ']';
        console.log(' '.repeat(depth * 2) + idx + ': ' + (n.name || '?') + info);
        if (n.children) for (const c of n.children) walk(c, depth + 1);
    }

    const root = nodes[topIdx];
    console.log('root: name=' + root.name + ' mesh=' + (root.mesh !== undefined ? gltf.meshes[root.mesh].name : '(none)'));
    if (root.children) for (const c of root.children) walk(c, 1);
}

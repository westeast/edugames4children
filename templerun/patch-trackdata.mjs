// T-44: rewrite TRACK_PIECE_DATA pts to the measured authored floor centerline (path frame:
// pts[0]=[0,0] at the path-start end, z decreasing along travel, x = authored lateral center offset).
import { readFileSync, writeFileSync } from 'fs';

const lines = readFileSync('centerlines.json', 'utf8').split('\n').filter(l => l.trim());
const byType = {};
for (const l of lines) {
    if (l.startsWith('PAGEERRORS')) continue;
    const i = l.indexOf(' ');
    const key = l.slice(0, i);
    if (key.endsWith('__meta') || key.endsWith('__zspan')) continue;
    const rows = JSON.parse(l.slice(i + 1));
    if (rows.length) byType[key] = rows;
}

const src = readFileSync('js/trackData.js', 'utf8');
const nl = src.indexOf('\n');
const header = src.slice(0, src.indexOf('export const TRACK_PIECE_DATA'));
const jsonStart = src.indexOf('{', src.indexOf('TRACK_PIECE_DATA'));
const jsonEnd = src.lastIndexOf('}');
const data = JSON.parse(src.slice(jsonStart, jsonEnd + 1));

let changed = 0;
for (const [t, rows] of Object.entries(byType)) {
    if (!data[t]) { console.log('SKIP (not in trackData):', t); continue; }
    const c0 = rows[0].c, z0 = rows[0].z;
    const pts = rows.map(r => [+(r.c - c0).toFixed(2), +(r.z - z0).toFixed(2)]);
    // ensure exact start point
    pts[0] = [0, 0];
    data[t].pts = pts;
    changed++;
}
writeFileSync('js/trackData.js', header + 'export const TRACK_PIECE_DATA = ' + JSON.stringify(data) + ';\n');
console.log('PATCHED', changed, 'types');

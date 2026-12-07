// D-07 verification: player world position should follow the piece's path polyline
// (hug the L corner on turn pieces), not cut the inner corner via a straight chord.
import { chromium } from 'playwright';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
page.on('pageerror', e => console.log('PAGEERR', String(e)));
await page.goto('http://localhost:8765/templerun/index.html', { waitUntil: 'load' });
await page.waitForSelector('#menuScreen', { state: 'visible', timeout: 60000 });
await page.evaluate(async () => { window.__state = (await import('./js/config.js')).state; });
await page.click('#playButton');
await page.waitForTimeout(8000);
const info = await page.evaluate(async () => {
    const s = window.__state;
    const track = await import('./js/track.js');
    const data = (await import('./js/trackData.js')).TRACK_PIECE_DATA;
    // Walk the track, sampling getWorldPositionAt across each piece's distance range.
    const rows = [];
    const pieces = s.trackPieces;
    for (let i = 0; i < pieces.length; i++) {
        const p = pieces[i];
        const type = p._pieceType;
        const d = data[type];
        const start = p._pieceZ;
        const len = p._pieceLength || 0;
        // sample 5 points across the piece
        const samples = [];
        for (let k = 0; k <= 4; k++) {
            const dist = start + (len * k / 4);
            const wp = track.getWorldPositionAt(dist);
            samples.push({ x: +wp.x.toFixed(2), z: +wp.z.toFixed(2) });
        }
        rows.push({ i, type, start: +start.toFixed(2), len: +len.toFixed(2), pts: d ? d.pts : null, samples });
    }
    return { phase: s.gamePhase, distance: +s.distance.toFixed(1), rows };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
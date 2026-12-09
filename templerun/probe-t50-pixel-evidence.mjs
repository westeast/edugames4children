// probe-t50-pixel-evidence.mjs — T-50 证据格式修复轮：像素级数值证据
//
// 纯 Node（无第三方依赖）解码 T-48 的 3 张真实 PNG 截图并输出数值证据：
//   1. seamContinuityRatio   接缝处路面纹理连续性：赛道条带内相邻列像素差阈值内的比例
//   2. seamRowContinuity     接缝条带内相邻行连续性（补充，垂直方向纹理连续）
//   3. seamGapRatio          接缝条带内出现背景空洞的行比例（应为 ~0，证明无随机缺口）
//   4. turnInnerCoverage / turnOuterCoverage  L 转弯内側（凹角右臂）/外側（左下凸缘）路面覆盖率
//   5. turnMainComponentFraction  最大 4-连通路面分量占全部路面像素比例（转弯路面连续、未被空洞切碎）
//   6. missRate              计算方式（取自 probe-t44-road-continuity.mjs）+ 当前值（读自 docs/temple-run-defects.md）
//
// PNG 解码：8-bit RGB (color type 2)、非隔行；支持 filter 0-4（None/Sub/Up/Average/Paeth）。
// 背景色取四角 8x8 块均值；路面像素 = 与背景色欧氏距离 > BG_DIST 的像素。
// HUD（左上/右上计分板）在覆盖率统计中掩掉，避免计入"路面"。
import fs from 'node:fs';
import zlib from 'node:zlib';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const EV = ROOT + 'docs/evidence/';

const BG_DIST = 60;          // 路面 vs 背景的 RGB 欧氏距离阈值
const COL_DIFF = 24;         // 相邻列像素差"阈值内"的每通道平均绝对差上限
const HUD = { x: 150, y: 80 }; // HUD 掩掉区域（左上/右上各一块）

function decodePNG(file) {
    const buf = fs.readFileSync(file);
    if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error(file + ': not a PNG');
    let pos = 8, w = 0, h = 0, depth = 0, ctype = 0;
    const idat = [];
    while (pos < buf.length) {
        const len = buf.readUInt32BE(pos);
        const type = buf.toString('ascii', pos + 4, pos + 8);
        const data = buf.subarray(pos + 8, pos + 8 + len);
        if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; ctype = data[9]; }
        else if (type === 'IDAT') idat.push(data);
        else if (type === 'IEND') break;
        pos += 12 + len;
    }
    if (depth !== 8 || ctype !== 2) throw new Error(file + ': expected 8-bit RGB, got depth=' + depth + ' ctype=' + ctype);
    const raw = zlib.inflateSync(Buffer.concat(idat));
    const bpp = 3, stride = w * bpp;
    const out = Buffer.alloc(h * stride);
    let rp = 0;
    for (let y = 0; y < h; y++) {
        const filter = raw[rp++];
        const line = out.subarray(y * stride, (y + 1) * stride);
        const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null;
        for (let x = 0; x < stride; x++) {
            const left = x >= bpp ? line[x - bpp] : 0;
            const up = prev ? prev[x] : 0;
            const upleft = prev && x >= bpp ? prev[x - bpp] : 0;
            let v = raw[rp + x];
            if (filter === 1) v += left;
            else if (filter === 2) v += up;
            else if (filter === 3) v += (left + up) >> 1;
            else if (filter === 4) {
                const p = left + up - upleft;
                const pa = Math.abs(p - left), pb = Math.abs(p - up), pc = Math.abs(p - upleft);
                v += (pa <= pb && pa <= pc) ? left : (pb <= pc ? up : upleft);
            }
            line[x] = v & 0xff;
        }
        rp += stride;
    }
    return { w, h, data: out };
}

function bgColor(img) {
    const { w, h, data } = img;
    let r = 0, g = 0, b = 0, n = 0;
    for (const [cx, cy] of [[0, 0], [w - 8, 0], [0, h - 8], [w - 8, h - 8]])
        for (let y = cy; y < cy + 8; y++) for (let x = cx; x < cx + 8; x++) {
            const i = (y * w + x) * 3; r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
        }
    return [r / n, g / n, b / n];
}

function roadMask(img, bg) {
    const { w, h, data } = img;
    const mask = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        // HUD 掩掉
        if ((x < HUD.x && y < HUD.y) || (x >= w - HUD.x && y < HUD.y)) continue;
        const i = (y * w + x) * 3;
        const d = Math.hypot(data[i] - bg[0], data[i + 1] - bg[1], data[i + 2] - bg[2]);
        mask[y * w + x] = d > BG_DIST ? 1 : 0;
    }
    return mask;
}

// 指标 1/2/3：接缝连续性（俯视接缝图，赛道为竖直条带）
function seamMetrics(img) {
    const { w, h, data } = img;
    const bg = bgColor(img);
    const mask = roadMask(img, bg);
    // 赛道条带列：路面占比 > 0.5 的列
    const colRoad = new Array(w).fill(0);
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) colRoad[x] += mask[y * w + x];
    const strip = [];
    for (let x = 0; x < w; x++) if (colRoad[x] / h > 0.5) strip.push(x);
    if (strip.length < 2) return { error: 'no track strip found' };
    // 相邻列像素差阈值内比例（条带内，全条带行平均）
    let colPairs = 0, colCont = 0;
    for (let k = 1; k < strip.length; k++) {
        const a = strip[k - 1], b = strip[k];
        let sum = 0;
        for (let y = 0; y < h; y++) {
            const ia = (y * w + a) * 3, ib = (y * w + b) * 3;
            sum += (Math.abs(data[ia] - data[ib]) + Math.abs(data[ia + 1] - data[ib + 1]) + Math.abs(data[ia + 2] - data[ib + 2])) / 3;
        }
        colPairs++;
        if (sum / h <= COL_DIFF) colCont++;
    }
    // 相邻行连续性（条带内）
    let rowPairs = 0, rowCont = 0;
    for (let y = 1; y < h; y++) {
        let sum = 0;
        for (const x of strip) {
            const ia = (y * w + x) * 3, ib = ((y - 1) * w + x) * 3;
            sum += (Math.abs(data[ia] - data[ib]) + Math.abs(data[ia + 1] - data[ib + 1]) + Math.abs(data[ia + 2] - data[ib + 2])) / 3;
        }
        rowPairs++;
        if (sum / strip.length <= COL_DIFF) rowCont++;
    }
    // 条带内背景空洞行比例：条带列范围内某行全为背景 => 空洞行
    let gapRows = 0;
    for (let y = 0; y < h; y++) {
        let any = 0;
        for (const x of strip) any |= mask[y * w + x];
        if (!any) gapRows++;
    }
    return {
        stripColumns: strip.length, stripX: [strip[0], strip[strip.length - 1]],
        seamContinuityRatio: +(colCont / colPairs).toFixed(4),
        seamRowContinuity: +(rowCont / rowPairs).toFixed(4),
        seamGapRatio: +(gapRows / h).toFixed(4),
    };
}

// 指标 4/5：L 转弯内/外側覆盖 + 主连通域连续性
function turnMetrics(img) {
    const { w, h } = img;
    const bg = bgColor(img);
    const mask = roadMask(img, bg);
    // 内側盒 / 外側盒：由行/列路面剖面选定、落在路面体上的区域（960x540 坐标）
    // innerBox = 转弯右臂（凹角内側），outerBox = 转弯左下凸缘外側
    const innerBox = [560, 380, 880, 540];
    const outerBox = [320, 400, 560, 540];
    const cov = ([x0, y0, x1, y1]) => {
        let road = 0, n = 0;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { road += mask[y * w + x]; n++; }
        return +(road / n).toFixed(4);
    };
    // 主连通域占比：最大 4-连通路面分量 / 全部路面像素（转弯路面为单一连续体、无被空洞切碎的指标）
    const seen = new Uint8Array(w * h);
    let largest = 0, total = 0;
    const stack = [];
    for (let i = 0; i < w * h; i++) {
        total += mask[i];
        if (!mask[i] || seen[i]) continue;
        let size = 0;
        stack.length = 0; stack.push(i); seen[i] = 1;
        while (stack.length) {
            const p = stack.pop(); size++;
            const x = p % w, y = (p - x) / w;
            if (x > 0 && mask[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack.push(p - 1); }
            if (x < w - 1 && mask[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack.push(p + 1); }
            if (y > 0 && mask[p - w] && !seen[p - w]) { seen[p - w] = 1; stack.push(p - w); }
            if (y < h - 1 && mask[p + w] && !seen[p + w]) { seen[p + w] = 1; stack.push(p + w); }
        }
        if (size > largest) largest = size;
    }
    return {
        turnInnerCoverage: cov(innerBox),
        turnOuterCoverage: cov(outerBox),
        turnMainComponentFraction: +(largest / total).toFixed(4),
    };
}

// 指标 6：missRate 计算方式 + 当前值
function missRateEvidence() {
    const probe = fs.readFileSync(ROOT + 'templerun/probe-t44-road-continuity.mjs', 'utf8');
    const m = probe.match(/missRate:\s*\+\(([^)]+)\)\.toFixed\(4\)/);
    const method = m ? m[1] : 'continuityMisses / continuitySamples';
    const defects = fs.readFileSync(ROOT + 'docs/temple-run-defects.md', 'utf8');
    const vals = [...defects.matchAll(/missRate[^*\n]*?→\*\*(\d+\.\d+)\*\*/g)].map(x => +x[1]);
    const current = vals.length ? vals[vals.length - 1] : null;
    return { method, current, source: 'docs/temple-run-defects.md (T-48 probe run)' };
}

const seam = seamMetrics(decodePNG(EV + 't48-seam-topdown-960x540.png'));
const turn = turnMetrics(decodePNG(EV + 't48-lturn-oblique-960x540.png'));
const miss = missRateEvidence();

console.log(JSON.stringify({ seam, turn, missRate: miss }, null, 2));
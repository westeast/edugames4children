/**
 * analyze-phonetics.mjs - 全面分析音标数据质量
 * 1. 统计所有单词总数
 * 2. 检测所有含非法 IPA 的单词（buggy 脚本产物）
 * 3. 检查本地词典 phonetic-dict.js 的覆盖情况
 */
import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const files = [
    'data/words-part1.js',
    'data/words-part2.js',
    'data/words-part3.js',
    'data/words-part4.js'
];

// 加载本地词典
let dict = {};
try {
    const dictContent = readFileSync(join(__dirname, 'data/phonetic-dict.js'), 'utf-8');
    const match = dictContent.match(/const\s+PHONETIC_DICT\s*=\s*(\{[\s\S]*?\});/);
    if (match) dict = eval(`(${match[1]})`);
} catch (e) { console.error('dict load fail:', e.message); }

// 非法 IPA 片段（真实音标绝不会出现）
const BAD = [
    'ɒɒ', 'ææ', 'ɪɪ', 'ɛɛ', 'əə', 'ʊʊ', 'ɑɑ', 'ɔɔ',
    'æɪ', 'ɪɒ', 'ɒæ', 'pæss', 'ɪɒn', 'ɪnɪɒ',
    'ɛræ', 'æll', 'ræll',
    'ɪ̩', 'z̥', 'n̥', 's̥', 't̥', 'd̥',
    'ɝː', 'ɜːː', 'ʊː', 'æɪl'
];

function isBad(ipa) {
    for (const s of BAD) if (ipa.includes(s)) return true;
    // 含明显错误的元音序列
    if (/ɛræ/.test(ipa)) return true;
    return false;
}

let totalWords = 0;
const corrupted = new Map(); // word -> {uk, us, count}

for (const f of files) {
    const content = readFileSync(join(__dirname, f), 'utf-8');
    for (const line of content.split('\n')) {
        if (!line.includes('phoneticUK') || !line.includes('phoneticUS')) continue;
        const w = line.match(/word:\s*"([^"]+)"/);
        const uk = line.match(/phoneticUK:\s*"([^"]+)"/);
        const us = line.match(/phoneticUS:\s*"([^"]+)"/);
        if (!w || !uk || !us) continue;
        totalWords++;

        const word = w[1];
        if (isBad(uk[1]) || isBad(us[1])) {
            if (!corrupted.has(word)) corrupted.set(word, { uk: uk[1], us: us[1], count: 0 });
            corrupted.get(word).count++;
        }
    }
}

// 检查词典覆盖
let inDict = 0, notInDict = 0;
const notInDictList = [];
for (const [word] of corrupted) {
    if (dict[word]) inDict++;
    else { notInDict++; notInDictList.push(word); }
}

console.log(`=== 音标数据质量分析 ===`);
console.log(`总单词行数: ${totalWords}`);
console.log(`含非法音标的唯一单词: ${corrupted.size}`);
console.log(`  其中本地词典已有: ${inDict}`);
console.log(`  本地词典缺失: ${notInDict}`);
console.log('');
console.log(`词典总条目: ${Object.keys(dict).length}`);

writeFileSync(join(__dirname, 'corrupted-words.txt'),
    [...corrupted.entries()].map(([w, v]) => `${w} | UK=${v.uk} | US=${v.us} | x${v.count}`).join('\n'), 'utf-8');
writeFileSync(join(__dirname, 'not-in-dict.txt'), notInDictList.join('\n'), 'utf-8');
console.log(`已写入 corrupted-words.txt (${corrupted.size} 词) 和 not-in-dict.txt (${notInDict} 词)`);

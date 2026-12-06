/**
 * scan-invalid-phonetics.mjs - 检测所有单词中不合法的 IPA 音标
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

// 明确非法的 IPA 片段（真实音标绝不会出现）
const SUSPECT = [
    'ɒɒ', 'ææ', 'ɪɪ', 'ɛɛ', 'əə', 'ʊʊ', 'ɑɑ', 'ɔɔ',
    'æɪ', 'ɪɒ', 'ɒæ', 'pæss', 'ɪɒn', 'ɪnɪɒ',
    'ɛræ', 'æll', 'ræll', 'ɪɒn',
    'ɪ̩', 'z̥', 'n̥', 's̥', 't̥',   // 带点的浊化符号（buggy 产物）
    'ɝː', 'ɜːː', 'ʊː'              // 非法长音符号
];

const results = [];

for (const f of files) {
    const content = readFileSync(join(__dirname, f), 'utf-8');
    for (const line of content.split('\n')) {
        if (!line.includes('phoneticUK') || !line.includes('phoneticUS')) continue;
        const w = line.match(/word:\s*"([^"]+)"/);
        const uk = line.match(/phoneticUK:\s*"([^"]+)"/);
        const us = line.match(/phoneticUS:\s*"([^"]+)"/);
        if (!w || !uk || !us) continue;

        const bad = [];
        for (const s of SUSPECT) {
            if (uk[1].includes(s)) bad.push('UK:' + s);
            if (us[1].includes(s)) bad.push('US:' + s);
        }
        if (bad.length) {
            results.push({ word: w[1], uk: uk[1], us: us[1], bad: bad.join(',') });
        }
    }
}

const seen = new Set();
const uniq = [];
for (const r of results) {
    if (seen.has(r.word)) continue;
    seen.add(r.word);
    uniq.push(r);
}

writeFileSync(join(__dirname, 'invalid-phonetics.txt'),
    uniq.map(r => `${r.word} | UK=${r.uk} | US=${r.us} | [${r.bad}]`).join('\n'), 'utf-8');
console.log(`Total word-lines with suspect phonetics: ${results.length}`);
console.log(`Unique words: ${uniq.length}`);

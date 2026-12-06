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

const seen = new Set();
const list = [];

for (const f of files) {
    const content = readFileSync(join(__dirname, f), 'utf-8');
    for (const line of content.split('\n')) {
        if (!line.includes('phoneticUK') || !line.includes('phoneticUS')) continue;
        const w = line.match(/word:\s*"([^"]+)"/);
        const uk = line.match(/phoneticUK:\s*"([^"]+)"/);
        const us = line.match(/phoneticUS:\s*"([^"]+)"/);
        if (!w || !uk || !us) continue;
        if (uk[1] === us[1]) continue;
        if (!seen.has(w[1])) {
            seen.add(w[1]);
            list.push({ word: w[1], uk: uk[1], us: us[1] });
        }
    }
}

writeFileSync(join(__dirname, 'distinct-words-list.txt'),
    list.map(x => `${x.word} | ${x.uk} | ${x.us}`).join('\n'), 'utf-8');
console.log(`Unique words with distinct UK/US: ${list.length}`);

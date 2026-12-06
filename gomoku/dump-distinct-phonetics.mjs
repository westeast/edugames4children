import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const files = [
    'data/words-part1.js',
    'data/words-part2.js',
    'data/words-part3.js',
    'data/words-part4.js'
];

const results = [];

for (const f of files) {
    const content = readFileSync(join(__dirname, f), 'utf-8');
    const lines = content.split('\n');

    for (const line of lines) {
        if (!line.includes('phoneticUK') || !line.includes('phoneticUS')) continue;

        const wordM = line.match(/word:\s*"([^"]+)"/);
        const ukM = line.match(/phoneticUK:\s*"([^"]+)"/);
        const usM = line.match(/phoneticUS:\s*"([^"]+)"/);
        if (!wordM || !ukM || !usM) continue;

        const uk = ukM[1], us = usM[1];
        if (uk === us) continue; // only distinct ones

        results.push({ file: f, word: wordM[1], uk, us });
    }
}

console.log(`Total words with DISTINCT UK/US phonetics: ${results.length}\n`);

// Print all in batches of 50
for (let i = 0; i < results.length; i += 50) {
    console.log(`--- Batch ${Math.floor(i / 50) + 1} ---`);
    const batch = results.slice(i, i + 50);
    for (const r of batch) {
        console.log(`${r.word}: UK=${r.uk} US=${r.us}`);
    }
    console.log('');
}

/**
 * fix-phonetics.mjs - 修复 phoneticUK === phoneticUS 的问题
 *
 * 策略：用本地词典 phonetic-dict.js（已有正确 UK/US 区分）替换相同值。
 */

import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load local dict (has correct UK/US distinction)
let localDict = {};
try {
    const dictContent = readFileSync(join(__dirname, 'data/phonetic-dict.js'), 'utf-8');
    const match = dictContent.match(/const\s+PHONETIC_DICT\s*=\s*(\{[\s\S]*?\});/);
    if (match) localDict = eval(`(${match[1]})`);
} catch (e) { console.error('Failed to load phonetic-dict.js:', e.message); process.exit(1); }

const files = [
    'data/words-part1.js',
    'data/words-part2.js',
    'data/words-part3.js',
    'data/words-part4.js'
];

let totalFixed = 0;
let part1Converted = 0;
let notInDict = 0;

for (const f of files) {
    const content = readFileSync(join(__dirname, f), 'utf-8');
    let lines = content.split('\n');
    let changed = false;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];

        // Case A: both phoneticUK + phoneticUS present but identical — fix from dict
        if (/phoneticUK/.test(line) && /phoneticUS/.test(line)) {
            const ukMatch = line.match(/phoneticUK:\s*"([^"]+)"/);
            const usMatch = line.match(/phoneticUS:\s*"([^"]+)"/);
            if (!ukMatch || !usMatch) continue;

            const wordM = line.match(/word:\s*"([^"]+)"/);
            if (!wordM) continue;
            const word = wordM[1];

            const uk = ukMatch[1];
            const us = usMatch[1];

            // If identical, try local dict
            if (uk === us && localDict[word]) {
                const local = localDict[word];
                lines[i] = line.replace(
                    `phoneticUK: "${uk}", phoneticUS: "${us}"`,
                    `phoneticUK: "${local.uk}", phoneticUS: "${local.us}"`
                );
                changed = true;
                totalFixed++;
            } else if (uk === us && !localDict[word]) {
                notInDict++;
            }
        }

        // Case B: only generic "phonetic" (part1) — split into phoneticUK + phoneticUS from dict
        if (/,\s*phonetic:\s*"/.test(line) && !/phoneticUK/.test(line)) {
            const wordM = line.match(/word:\s*"([^"]+)"/);
            if (!wordM) continue;
            const phonMatch = line.match(/phonetic:\s*"([^"]+)"/);
            if (!phonMatch || !localDict[wordM[1]]) continue;

            const local = localDict[wordM[1]];
            lines[i] = line.replace(
                `phonetic: "${phonMatch[1]}"`,
                `phoneticUK: "${local.uk}", phoneticUS: "${local.us}"`
            );
            changed = true;
            part1Converted++;
        }
    }

    if (changed) {
        writeFileSync(join(__dirname, f), lines.join('\n'), 'utf-8');
        console.log(`${f}: fixed.`);
    } else {
        console.log(`${f}: no changes needed.`);
    }
}

console.log(`\nSummary:`);
console.log(`  phoneticUK/phoneticUS identical → fixed from dict: ${totalFixed}`);
console.log(`  generic "phonetic" → split to UK+US (part1): ${part1Converted}`);
console.log(`  Words not in local dict (still identical): ${notInDict}`);

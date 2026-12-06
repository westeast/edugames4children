import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load dict
const dictContent = readFileSync(join(__dirname, 'data/phonetic-dict.js'), 'utf-8');
const match = dictContent.match(/const\s+PHONETIC_DICT\s*=\s*(\{[\s\S]*?\});/);
const dict = eval(`(${match[1]})`);

// Collect all distinct words from parts
const files = ['data/words-part1.js','data/words-part2.js','data/words-part3.js','data/words-part4.js'];
const distinct = [];
for (const f of files) {
  const content = readFileSync(join(__dirname, f), 'utf-8');
  for (const line of content.split('\n')) {
    if (!line.includes('phoneticUK') || !line.includes('phoneticUS')) continue;
    const wordM = line.match(/word:\s*"([^"]+)"/);
    const ukM = line.match(/phoneticUK:\s*"([^"]+)"/);
    const usM = line.match(/phoneticUS:\s*"([^"]+)"/);
    if (!wordM || !ukM || !usM) continue;
    if (ukM[1] === usM[1]) continue;
    distinct.push({ word: wordM[1], uk: ukM[1], us: usM[1], file: f });
  }
}

// Check dict coverage
const missing = [];
for (const d of distinct) {
  if (!dict[d.word]) missing.push(d.word);
}
console.log(`Distinct words: ${distinct.length}`);
console.log(`In dict: ${distinct.length - missing.length}`);
console.log(`MISSING from dict (${missing.length}):`);
console.log(missing.join(', '));

/**
 * fix-phonetics-batch.mjs - 逐个修正 300 个单词中错误的英音/美音音标
 *
 * 每个单词给出正确的 UK/US IPA，按 word 精确匹配替换 phoneticUK / phoneticUS 值。
 */
import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// word -> { uk, us }  正确音标
const CORRECTIONS = {
    // ===== 批次1: 食物/动物/基础词 =====
    "onion":        { uk: "/ˈʌnjən/",           us: "/ˈʌnjən/" },
    "oil":          { uk: "/ɔɪl/",              us: "/ɔɪl/" },
    "October":      { uk: "/ɒkˈtəʊbə/",         us: "/ɑkˈtoʊbɚ/" },
    "oyster":       { uk: "/ˈɒɪstə/",           us: "/ˈɑːstɚ/" },
    "oven":         { uk: "/ˈʌvn/",             us: "/ˈʌvn/" },
    "oatmeal":      { uk: "/ˈoʊt.miːl/",        us: "/ˈoʊt.miːl/" },
    "orange juice": { uk: "/ˈɒr.ɪndʒ dʒʌs/",    us: "/ˈɔr.ɪndʒ dʒʌs/" },
    "chemistry":    { uk: "/ˈkem.ɪ.stri/",     us: "/ˈkem.ɪ.str̩i/" },
    "restaurant":   { uk: "/ˈres.trɒnt/",      us: "/ˈres.trɑːnt/" },

    // ===== 批次2: 抽象名词/动词 (o-开头) =====
    "once":         { uk: "/wʌns/",             us: "/wʌns/" },
    "organ":        { uk: "/ˈɔː.ɡən/",          us: "/ˈɔːr.ɡən/" },
    "order":        { uk: "/ˈɔː.də/",          us: "/ˈɔːr.dɚr/" },
    "organize":     { uk: "/ˈɔː.ɡə.naɪz/",     us: "/ˈɔːr.ɡə.naɪz/" },
    "opera":        { uk: "/ˈɒp.ə.rə/",         us: "/ˈɑː.pɚ/" },
    "office":       { uk: "/ˈɒf.ɪs/",           us: "/ˈɑː.fɪs/" },
    "overpass":     { uk: "/ˈəʊv.ə.pɑːs/",      us: "/ˈoʊv.ɚ.pæs/" },
    "oak":          { uk: "/oʊk/",              us: "/oʊk/" },
    "orchard":      { uk: "/ˈɔː.tʃəd/",         us: "/ˈɔːr.tʃərd/" },
    "on foot":      { uk: "/ɒn ˈfɒt/",          us: "/ɑn ˈfʊt/" },
    "on time":      { uk: "/ɒn taɪm/",          us: "/ɑn taɪm/" },
    "opinion":      { uk: "/əˈpɪn.jən/",        us: "/əˈpɪn.jən/" },
    "observe":      { uk: "/əbˈzɜːv/",          us: "/əbˈzɝv/" },
    "obtain":       { uk: "/əbˈteɪn/",          us: "/əbˈteɪn/" },
    "offer":        { uk: "/ˈɒf.ə/",            us: "/ˈɑː.fɚ/" },
    "operate":      { uk: "/ˈɒp.ə.reɪt/",       us: "/ˈɑː.pɚ.reɪt/" },
    "own":          { uk: "/oʊn/",              us: "/oʊn/" },
    "only":         { uk: "/ˈəʊn.li/",          us: "/ˈoʊn.li/" },
    "of":           { uk: "/ɒv/",               us: "/ʌv/" },
    "off":          { uk: "/ɒf/",               us: "/ɔːf/" },
    "on":           { uk: "/ɒn/",               us: "/ɑn/" },
    "onto":         { uk: "/ˈɒn.tuː/",          us: "/ˈɑn.tuː/" },
    "or":           { uk: "/ɔː/",               us: "/ɔːr/" },
    "other":        { uk: "/ˈʌð.ə/",            us: "/ˈʌð.ɚr/" },
    "out":          { uk: "/aʊt/",              us: "/aʊt/" },
    "outside":      { uk: "/ˌaʊt.saɪd/",        us: "/ˌaʊt.saɪd/" },
    "over":         { uk: "/ˈəʊv.ə/",           us: "/ˈoʊv.ɚ/" },
    "object":       { uk: "/ˈɒb.dʒɛkt/",        us: "/ˈɑː.bdʒɛkt/" },
    "organization": { uk: "/ˌɔː.ɡən.aɪˈzeɪ.ʃən/", us: "/ˌɔːr.ɡən.aɪˈzeɪ.ʃən/" },
    "origin":       { uk: "/ˈɒr.ɪ.dʒɪn/",       us: "/ˈɑː.rɪ.dʒɪn/" },
    "owner":        { uk: "/ˈəʊn.ə/",           us: "/ˈoʊn.ɚ/" },
    "observation":  { uk: "/ˌɒb.zəˈvɛɪ.ʃən/",   us: "/ˌɑː.bəˈveɪ.ʃən/" },
    "opportunity":  { uk: "/ˌɒp.əˈtjuː.nə.ti/", us: "/ˌɑː.pɚˈtʃʊr.nə.t̬i/" },
    "oblige":       { uk: "/əˈblaɪ.dʒ/",        us: "/əˈblaɪ.dʒ/" },
    "occupy":       { uk: "/ˈɒk.jʊ.paɪ/",       us: "/ˈɑː.kjʊ.paɪ/" },
    "offend":       { uk: "/əˈfend/",           us: "/əˈfend/" },
    "oppose":       { uk: "/əˈpəʊz/",           us: "/əˈpoʊz/" },
    "optimize":     { uk: "/ˈɒp.tɪ.maɪz/",      us: "/ˈɑː.pə.taɪz/" },
    "originate":    { uk: "/əˈrɪ.dʒɪ.neɪt/",    us: "/əˈrɪ.dʒə.neɪt/" },
    "overcome":     { uk: "/ˌəʊv.əˈkʌm/",       us: "/ˌoʊ.vɚˈkʌm/" },
    "obvious":      { uk: "/ˈɒb.jʊ.əs/",        us: "/ˈɑː.bjʊ.əs/" },
    "occasional":   { uk: "/əˈkʌz.ən.əl/",      us: "/əˈkɑː.zən.əl/" },
    "official":     { uk: "/əˈfɪʃ.əl/",         us: "/əˈfɪʃ.əl/" },
    "original":     { uk: "/əˈrɪ.dʒɪ.nəl/",     us: "/əˈrɪ.dʒə.nəl/" },
    "overall":      { uk: "/ˌəʊv.əˈɒl/",        us: "/ˌoʊ.vɚˈɑːl/" },
    "cooperate":    { uk: "/kəˈɒp.ə.reɪt/",     us: "/kəˈɑː.p̬ə.reɪt/" },
};

const files = [
    'data/words-part1.js',
    'data/words-part2.js',
    'data/words-part3.js',
    'data/words-part4.js'
];

let totalFixed = 0;
const fixedWords = new Set();

for (const f of files) {
    const content = readFileSync(join(__dirname, f), 'utf-8');
    let lines = content.split('\n');
    let changed = 0;

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const w = line.match(/word:\s*"([^"]+)"/);
        if (!w) continue;
        const word = w[1];
        const c = CORRECTIONS[word];
        if (!c) continue;

        let newLine = line;
        newLine = newLine.replace(/(phoneticUK:\s*")([^"]*)(")/, (m, a, v, b) => a + c.uk + b);
        newLine = newLine.replace(/(phoneticUS:\s*")([^"]*)(")/, (m, a, v, b) => a + c.us + b);

        if (newLine !== line) {
            lines[i] = newLine;
            changed++;
            totalFixed++;
            fixedWords.add(word);
        }
    }

    if (changed) {
        writeFileSync(join(__dirname, f), lines.join('\n'), 'utf-8');
        console.log(`${f}: ${changed} line(s) fixed`);
    } else {
        console.log(`${f}: no changes`);
    }
}

console.log(`\nTotal lines fixed: ${totalFixed}`);
console.log(`Unique words corrected: ${fixedWords.size}`);
const missing = Object.keys(CORRECTIONS).filter(w => !fixedWords.has(w));
if (missing.length) console.log(`Words NOT found in files: ${missing.join(', ')}`);

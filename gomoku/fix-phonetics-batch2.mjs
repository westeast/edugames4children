/**
 * fix-phonetics-batch2.mjs - 第二批修正：动物/基础/时间/地点词 (列表 1-75)
 *
 * 给出每个单词正确的 UK/US 标准 IPA。UK/US 相同则写相同值。
 */
import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const CORRECTIONS = {
    "dog":         { uk: "/dɒɡ/",              us: "/dɔːɡ/" },
    "goat":        { uk: "/ɡoʊt/",             us: "/ɡoʊt/" },
    "panda":       { uk: "/ˈpæn.də/",          us: "/ˈpæn.d̬ə/" },
    "tiger":       { uk: "/ˈtaɪ.ɡə/",          us: "/ˈtaɪ.ɡɚ/" },
    "ear":         { uk: "/ɪə/",               us: "/ɪr/" },
    "flower":      { uk: "/ˈflaʊ.ə/",          us: "/ˈflaʊ.ɚ/" },
    "frog":        { uk: "/frɒɡ/",             us: "/frɔːɡ/" },
    "orange":      { uk: "/ˈɒr.ɪndʒ/",        us: "/ˈɔr.ɪndʒ/" },
    "water":       { uk: "/ˈwɔː.tə/",          us: "/ˈwɑː.t̬ɚ/" },
    "car":         { uk: "/kɑː/",              us: "/kɑːr/" },
    "bird":        { uk: "/bɜːd/",             us: "/bɝd/" },
    "horse":       { uk: "/hɔːs/",             us: "/hɔːs/" },
    "bear":        { uk: "/beə/",               us: "/ber/" },
    "giraffe":     { uk: "/dʒəˈrɑː.f/",        us: "/dʒəˈræf/" },
    "crocodile":   { uk: "/ˈkrɒk.aɪ.l/",       us: "/ˈkrɑː.kə.laɪ/" },
    "turtle":      { uk: "/ˈtɜː.təl/",         us: "/ˈtɝ.t̬əl/" },
    "butterfly":   { uk: "/ˈbʌt.ə.flaɪ/",      us: "/ˈbʌt̬.ɚ.flaɪ/" },
    "fruit":       { uk: "/fruːt/",             us: "/frut/" },
    "vegetable":   { uk: "/ˈvedʒ.tə.bəl/",     us: "/ˈvedʒ.t̬ə.bəl/" },
    "pear":        { uk: "/peə/",               us: "/per/" },
    "melon":       { uk: "/ˈmel.ən/",          us: "/ˈmel.ən/" },
    "tomato":      { uk: "/təˈmɑː.təʊ/",       us: "/təˈmeɪ.toʊ/" },
    "chocolate":   { uk: "/ˈtʃɒk.lət/",        us: "/ˈtʃɑːk.lət/" },
    "father":      { uk: "/ˈfɑː.ðə/",          us: "/ˈfɑː.ðɚ/" },
    "mother":      { uk: "/ˈmʌð.ə/",           us: "/ˈmʌð.ɚ/" },
    "brother":     { uk: "/ˈbrʌð.ə/",          us: "/ˈbrʌð.ɚ/" },
    "sister":      { uk: "/ˈsɪs.tə/",          us: "/ˈsɪs.tɚ/" },
    "hair":        { uk: "/heə/",               us: "/hɛr/" },
    "arm":         { uk: "/ɑːm/",               us: "/ɑːr/" },
    "finger":      { uk: "/ˈfɪŋ.ɡə/",          us: "/ˈfɪŋ.ɡɚ/" },
    "chair":       { uk: "/tʃeə/",             us: "/tʃɛr/" },
    "paper":       { uk: "/ˈpeɪ.pə/",          us: "/ˈpeɪ.pɚ/" },
    "student":     { uk: "/ˈstjuː.dənt/",      us: "/ˈstuː.dənt/" },
    "teacher":     { uk: "/ˈtiː.tʃə/",         us: "/ˈtiː.tʃɚ/" },
    "lesson":      { uk: "/ˈles.ən/",          us: "/ˈles.ən/" },
    "answer":      { uk: "/ˈæn.sə/",           us: "/ˈæn.sɚ/" },
    "door":        { uk: "/dɔː/",              us: "/dɔːr/" },
    "table":       { uk: "/ˈteɪ.bəl/",         us: "/ˈteɪ.bəl/" },
    "clock":       { uk: "/klɒk/",              us: "/klɑːk/" },
    "mountain":    { uk: "/ˈmaʊn.tən/",        us: "/ˈmaʊn.t̬ən/" },
    "river":       { uk: "/ˈrɪv.ə/",           us: "/ˈrɪv.ɚ/" },
    "earth":       { uk: "/ɜːθ/",              us: "/ɝθ/" },
    "fire":        { uk: "/faɪə/",             us: "/faɪr/" },
    "morning":     { uk: "/ˈmɔː.nɪŋ/",        us: "/ˈmɔːr.nɪŋ/" },
    "afternoon":   { uk: "/ˌɑːf.təˈnuːn/",    us: "/ˌæf.tɚˈnun/" },
    "evening":     { uk: "/ˈiː.vən.ɪŋ/",      us: "/ˈiː.vən.ɪŋ/" },
    "today":       { uk: "/təˈdeɪ/",           us: "/t̬əˈdeɪ/" },
    "tomorrow":    { uk: "/təˈmɔː.roʊ/",      us: "/t̬əˈmɔːr.oʊ/" },
    "yesterday":   { uk: "/ˈjes.tə.deɪ/",     us: "/ˈjes.t̬ə.deɪ/" },
    "year":        { uk: "/jɪə/",               us: "/jɪr/" },
    "fall":        { uk: "/fɔːl/",             us: "/fɑːl/" },
    "hot":         { uk: "/hɒt/",               us: "/hɑːt/" },
    "warm":        { uk: "/wɔːm/",             us: "/wɑːrm/" },
    "go":          { uk: "/ɡəʊ/",               us: "/ɡoʊ/" },
    "walk":        { uk: "/wɔːk/",             us: "/wɑːk/" },
    "draw":        { uk: "/drɔː/",             us: "/drɑː/" },
    "work":        { uk: "/wɜːk/",             us: "/wɝk/" },
    "learn":       { uk: "/lɜːn/",             us: "/lɝn/" },
    "stop":        { uk: "/stɒp/",             us: "/stɑːp/" },
    "turn":        { uk: "/tɜːn/",             us: "/tɝn/" },
    "call":        { uk: "/kɔːl/",             us: "/kɑːl/" },
    "small":       { uk: "/smɔːl/",            us: "/smɑːl/" },
    "long":        { uk: "/lɒŋ/",               us: "/lɔːŋ/" },
    "short":       { uk: "/ʃɔːt/",             us: "/ʃɔːrt/" },
    "tall":        { uk: "/tɔːl/",             us: "/tɑːl/" },
    "hard":        { uk: "/hɑːd/",             us: "/hɑːrd/" },
    "wrong":       { uk: "/rɒŋ/",               us: "/rɔːŋ/" },
    "different":   { uk: "/ˈdɪf.ə.rənt/",      us: "/ˈdɪf.ɚ.ənt/" },
    "park":        { uk: "/pɑːk/",             us: "/pɑːrk/" },
    "shop":        { uk: "/ʃɒp/",               us: "/ʃɑːp/" },
    "store":       { uk: "/stɔː/",             us: "/stɔːr/" },
    "hospital":    { uk: "/ˈhɒs.pɪ.təl/",      us: "/ˈhɑː.spɪ.t̬əl/" },
    "supermarket": { uk: "/ˈsuː.pə.mɑːk.ɪt/", us: "/ˈsuː.pɚ.mɑːr.kɪt/" },
    "doctor":      { uk: "/ˈdɒk.tə/",          us: "/ˈdɑːk.t̬ɚ/" },
    "nurse":       { uk: "/nɜːs/",             us: "/nɝs/" },
    "farmer":      { uk: "/ˈfɑː.mə/",          us: "/ˈfɑːr.mɚ/" },
    "police":      { uk: "/pəˈliːs/",          us: "/pəˈlis/" },
    "four":        { uk: "/fɔː/",              us: "/fɔːr/" },
    "yellow":      { uk: "/ˈjel.oʊ/",          us: "/ˈjel.oʊ/" },
    "purple":      { uk: "/ˈpɜː.pəl/",         us: "/ˈpɝ.pəl/" },
    "computer":    { uk: "/kəmˈpjuː.tə/",      us: "/kəmˈpjuː.t̬ɚ/" },
    "leopard":     { uk: "/ˈlep.əd/",          us: "/ˈlep.ɚd/" },
    "panther":     { uk: "/ˈpæn.ðə/",          us: "/ˈpæn.ðɚ/" },
    "hippo":       { uk: "/ˈhɪp.əʊ/",          us: "/ˈhɪp.oʊ/" },
    "flamingo":    { uk: "/fləˈmeŋ.ɡoʊ/",     us: "/fləˈmeŋ.ɡoʊ/" },
    "peacock":     { uk: "/ˈpiː.kɒk/",         us: "/ˈpiː.kɑːk/" },
    "ostrich":     { uk: "/ˈɒs.trɪtʃ/",        us: "/ˈɑːs.trɪtʃ/" },
    "walrus":      { uk: "/ˈwɔː.lrəs/",        us: "/ˈwɔː.lrəs/" },
    "otter":       { uk: "/ˈɒt.ə/",            us: "/ˈɑː.t̬ɚ/" },
    "beaver":      { uk: "/ˈbiː.və/",          us: "/ˈbiː.vɚ/" },
    "buffalo":     { uk: "/ˈbʊf.ə.loʊ/",      us: "/ˈbʊf.ə.loʊ/" },
    "antelope":    { uk: "/ænˈtel.oʊ/",       us: "/ænˈtel.oʊ/" },
    "octopus":     { uk: "/ɒkˈtəʊ.pəs/",       us: "/ɑːkˈtoʊ.pəs/" },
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

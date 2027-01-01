import { hanData, basicHanCharacters } from './han-data.js';
import { enData } from './en-data.js';
import { words } from './words.js';

const icons = new Map(words.map(w => [w.en, w.icon]));
const marks = ['āēīōūǖ', 'áéíóúǘ', 'ǎěǐǒǔǚ', 'àèìòùǜ'];
const labels = ['一声 ˉ', '二声 ˊ', '三声 ˇ', '四声 ˋ', '轻声'];

function tone(py) {
    const i = marks.findIndex(group => [...py].some(c => group.includes(c)));
    return i < 0 ? 4 : i;
}

// Shuffle within short blocks so early readers start with the first entries.
// Progress advances only when a round is completed, including across restarts.
function order(size) {
    const ids = Array.from({length:size}, (_, i)=>i);
    let seed = 4729;
    for (let i=0; i<size; i++) {
        seed = (1664525*seed + 1013904223) >>> 0;
        const j = i - seed % (i%40+1);
        [ids[i],ids[j]] = [ids[j],ids[i]];
    }
    return ids;
}

const byCharacter = new Map(hanData);
const basic = [...basicHanCharacters].map(ch => [ch,byCharacter.get(ch)]);
const rest = hanData.filter(([ch])=>!basicHanCharacters.includes(ch));
const decks = {han:[...basic,...rest], en:enData};
const orders = {
    han: [...order(basic.length), ...order(rest.length).map(i=>basic.length+i)],
    en: order(enData.length)
};

// Read the entire word to distinguish similar choices.
const groups = [
    '小鸟 xiǎo niǎo,小猫 xiǎo māo,小狗 xiǎo gǒu',
    '花园 huā yuán,花朵 huā duǒ,花草 huā cǎo',
    '书包 shū bāo,书本 shū běn,书店 shū diàn',
    '白云 bái yún,白雪 bái xuě,白天 bái tiān',
    '水杯 shuǐ bēi,水牛 shuǐ niú,水果 shuǐ guǒ',
    '大海 dà hǎi,大山 dà shān,大米 dà mǐ',
    '春风 chūn fēng,春雨 chūn yǔ,春天 chūn tiān',
    '红花 hóng huā,红旗 hóng qí,红豆 hóng dòu',
    '火车 huǒ chē,汽车 qì chē,风车 fēng chē',
    '学校 xué xiào,学生 xué shēng,学习 xué xí',
    '雨衣 yǔ yī,雨伞 yǔ sǎn,雨点 yǔ diǎn',
    '太阳 tài yáng,山羊 shān yáng,海洋 hǎi yáng',
    '清水 qīng shuǐ,青山 qīng shān,青草 qīng cǎo',
    '早晨 zǎo chén,早饭 zǎo fàn,早操 zǎo cāo',
    '开心 kāi xīn,小心 xiǎo xīn,爱心 ài xīn',
    '公园 gōng yuán,公路 gōng lù,公鸡 gōng jī'
].map(group => group.split(',').map(word => [word.slice(0,2),word.slice(3)]));

function question(subject,kind,prompt,choices,reveal) {
    const answer = Math.floor(Math.random()*3);
    [choices[0],choices[answer]] = [choices[answer],choices[0]];
    return {subject,kind,prompt,answer,choices,reveal:reveal ?? choices[answer].join('  ')};
}

function arithmetic(position) {
    const max = position<6 ? 20 : 100;
    const total = 6+Math.floor(Math.random()*(max-5));
    const part = 1+Math.floor(Math.random()*(total-1));
    const subtract = position%2 === 1;
    const expression = subtract ? total+' − '+part : part+' + '+(total-part);
    const value = subtract ? total-part : total;
    const offsets = [-1,1,-2,2,-10,10].filter(d=>value+d>=0 && value+d<=max);
    const numbers = [value];
    while (numbers.length<3) {
        const index = Math.floor(Math.random()*offsets.length);
        numbers.push(value+offsets.splice(index,1)[0]);
    }
    return question('math','math',expression+' = ?',numbers.map(n=>[String(n)]),expression+' = '+value);
}

export function challenge(subject, position) {
    if (subject==='math') return arithmetic(position);
    const kind = subject==='han' ? ['character','pinyin','phrase','tone'][position%4] : 'en';
    if (kind==='phrase') {
        const n = Math.floor(position/4);
        const group = groups[n%groups.length];
        const target = group[Math.floor(n/groups.length)%3];
        return question(subject,kind,'选词组 · '+target[1],[target,...group.filter(w=>w!==target)]);
    }
    // Phrase rounds advance independently of the individual character deck.
    if (subject==='han') position -= Math.floor((position+1)/4);
    const deck = decks[subject];
    const id = orders[subject][position % deck.length];
    const entry = deck[id];
    const sound = tone(entry[1]);
    const choices = [entry];
    const limit = Math.min(deck.length, Math.max(300,id+1));
    const start = Math.floor(Math.random()*limit);
    for (let i=0; i<limit && choices.length<3; i++) {
        const candidate = deck[(start+i)%limit];
        if (choices.some(([a,b])=>a===candidate[0] || b===candidate[1])) continue;
        if (kind === "tone" && tone(candidate[1])===sound) continue;
        choices.push(candidate);
    }
    const [text,reading] = entry;
    const prompts = {
        character: '选汉字 · '+reading,
        pinyin: '选拼音 · '+text,
        tone: '找'+labels[sound]+' · 左右换道',
        en: (icons.get(text) || '')+' 找英语 · '+reading
    };
    return question(subject,kind,prompts[kind],choices);
}

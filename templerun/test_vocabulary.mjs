import assert from 'node:assert/strict';
import { challenge } from './js/challenges.js';
import { enData } from './js/en-data.js';
import { hanData } from './js/han-data.js';

for (const [key,deck] of [['han',hanData],['en',enData]]) {
    const first = new Set();
    const han = key === 'han';
    assert.ok(deck.length >= (han ? 3500 : 2000));
    for (const [text,value] of deck) {
        assert.ok(text && value && text.trim()===text && value.trim()===value,text);
        assert.ok(!first.has(text.toLowerCase()),text);
        first.add(text.toLowerCase());
        if (han) {
            assert.match(text,/^\p{Script=Han}$/u);
            assert.match(value,/^[a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜńňǹḿ]+$/u,text+value);
        } else {
            assert.match(value,/\p{Script=Han}/u,text+value);
        }
    }
    const seen = new Set();
    for (let i=0;seen.size<deck.length && i<deck.length*2;i++) {
        const {kind,prompt,answer,choices,reveal} = challenge(key,i);
        assert.equal(new Set(choices.map(c=>c[0])).size,3);
        assert.equal(new Set(choices.map(c=>c[1])).size,3);
        const [text,value] = choices[answer];
        assert.ok(reveal.includes(text) && reveal.includes(value));
        if (kind==='phrase') {
            assert.equal(text.length,2);
            assert.ok(prompt.includes(value));
            continue;
        }
        if (kind==='character') assert.ok(prompt.includes(value));
        else if (kind==='pinyin') assert.ok(prompt.includes(text));
        else if (han) {
            const tone = ['āēīōūǖ','áéíóúǘ','ǎěǐǒǔǚ','àèìòùǜ'].findIndex(g=>[...value].some(c=>g.includes(c)));
            const mark = ['一声','二声','三声','四声'][tone] || '轻声';
            assert.ok(prompt.includes(mark));
        } else assert.ok(prompt.includes(value));
        seen.add(text);
    }
    assert.equal(seen.size,deck.length);
    console.log(key,deck.length,'unique entries and complete challenge coverage');
}

assert.deepEqual([0,1,2,3].map(i=>challenge('han',i).kind),['character','pinyin','phrase','tone']);
for (let i=0;i<1000;i++) {
    const {prompt,choices,answer,reveal} = challenge('math',i);
    const [a,op,b] = prompt.split(' ');
    const max = i<6 ? 20 : 100;
    assert.equal(op,i%2 ? '−' : '+');
    const result = i%2 ? Number(a)-Number(b) : Number(a)+Number(b);
    assert.equal(Number(choices[answer][0]),result);
    assert.equal(reveal,prompt.replace('?',String(result)));
    assert.equal(new Set(choices.map(c=>c[0])).size,3);
    assert.ok([a,b,...choices.flat()].every(n=>Number(n)>=0 && Number(n)<=max));
}
console.log('Arithmetic OK');

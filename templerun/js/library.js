import { hanData } from './han-data.js';
import { enData } from './en-data.js';

const PAGE_SIZE = 24;
const normalize = value => value.toLowerCase().normalize('NFC').trim();
const withoutTone = value => normalize(value)
    .replace(/u:/g, 'ü')
    .normalize('NFD')
    .replace(/[\u0300\u0301\u0304\u030c]/g, '')
    .normalize('NFC')
    .replace(/ü/g, 'v');

const styles = `
    #templeLibrary {
        color-scheme: dark;
        width: min(92vw, 41rem);
        height: min(85vh, 42rem);
        height: min(85dvh, 42rem);
        margin: auto;
        padding: 0;
        border: 1px solid #8d7748;
        border-radius: 18px;
        background: #102923;
        color: #fff5db;
        box-shadow: 0 18px 70px #0009;
        font: 16px/1.45 system-ui, sans-serif;
        text-align: left;
        overflow: hidden;
    }
    #templeLibrary::backdrop { background: #05100cbb; }
    #templeLibrary .library-panel {
        height: 100%;
        display: grid;
        grid-template-rows: auto auto auto minmax(0, 1fr) auto;
        gap: 12px;
        padding: 16px clamp(12px, 4vw, 24px);
    }
    #templeLibrary header, #templeLibrary footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
    }
    #templeLibrary h2 { margin: 0; font-size: 1.4rem; color: #f7d88d; }
    #templeLibrary button, #templeLibrary input {
        min-height: 44px;
        padding: 6px 12px;
        font: inherit;
        color: inherit;
        background: #193a31;
        border: 1px solid #587264;
        border-radius: 8px;
    }
    #templeLibrary button { cursor: pointer; white-space: nowrap; }
    #templeLibrary button[aria-pressed="true"] {
        background: #f1ce7e;
        border-color: #f1ce7e;
        color: #172a20;
        font-weight: 700;
    }
    #templeLibrary button:disabled { cursor: default; opacity: .5; }
    #templeLibrary :focus-visible { outline: 2px solid #ffe5a9; outline-offset: 2px; }
    #templeLibrary .library-categories { display: flex; gap: 8px; }
    #templeLibrary input { width: 100%; min-width: 0; }
    #templeLibrary .library-results {
        overflow: auto;
        overscroll-behavior: contain;
        touch-action: pan-y;
    }
    #templeLibrary ul {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 6px;
        margin: 0;
        padding: 0;
        list-style: none;
    }
    #templeLibrary ul[data-category="en"] { grid-template-columns: 1fr; }
    #templeLibrary li {
        display: flex;
        align-items: baseline;
        gap: 10px;
        padding: 8px 12px;
        border-radius: 8px;
        background: #193a31;
        overflow-wrap: anywhere;
    }
    #templeLibrary li strong { color: #f7d88d; }
    #templeLibrary ul[data-category="han"] strong { font-size: 1.3rem; }
    #templeLibrary footer output { font-size: .79rem; text-align: center; }
    @media (max-width: 360px) {
        #templeLibrary footer button { padding-inline: 6px; }
        #templeLibrary li { padding-inline: 8px; gap: 6px; }
    }
    @media (max-height: 420px) {
        #templeLibrary { height: 94dvh; }
        #templeLibrary .library-panel { gap: 5px; padding-block: 6px; }
    }
`;

export function initLibrary() {
    const opener = document.getElementById('libraryButton');
    if (!opener || document.getElementById('templeLibrary')) return;

    const style = document.createElement('style');
    style.textContent = styles;
    document.head.append(style);

    const dialog = document.createElement('dialog');
    dialog.id = 'templeLibrary';
    dialog.setAttribute('aria-labelledby', 'templeLibraryTitle');
    dialog.innerHTML = `
        <div class="library-panel">
            <header>
                <h2 id="templeLibraryTitle">学习词库</h2>
                <button type="button" data-close autofocus>关闭</button>
            </header>
            <div class="library-categories" role="group" aria-label="词库分类">
                <button type="button" data-category="han" aria-pressed="true">汉字拼音</button>
                <button type="button" data-category="en" aria-pressed="false">英语单词</button>
            </div>
            <input type="search" autocomplete="off" spellcheck="false" aria-label="搜索词库">
            <div class="library-results">
                <ul></ul>
                <p hidden>没有找到匹配的词条。</p>
            </div>
            <footer>
                <button type="button" data-previous>上一页</button>
                <output aria-live="polite"></output>
                <button type="button" data-next>下一页</button>
            </footer>
        </div>
    `;
    document.body.append(dialog);

    const search = dialog.querySelector('input');
    const categories = dialog.querySelectorAll('button[data-category]');
    const results = dialog.querySelector('.library-results');
    const list = results.querySelector('ul');
    const empty = results.querySelector('p');
    const previous = dialog.querySelector('[data-previous]');
    const next = dialog.querySelector('[data-next]');
    const status = dialog.querySelector('output');
    const decks = {
        han: hanData.map(([term, meaning]) => ({ term, meaning, key: withoutTone(meaning) })),
        en: enData.map(([term, meaning]) => ({ term, meaning, key: normalize(term) }))
    };
    let category = 'han';
    let page = 0;
    let matches = decks.han;

    function renderPage() {
        const pages = Math.ceil(matches.length / PAGE_SIZE);
        const start = page * PAGE_SIZE;
        const rows = matches.slice(start, start + PAGE_SIZE).map(({ term, meaning }) => {
            const row = document.createElement('li');
            const label = document.createElement('strong');
            const detail = document.createElement('span');
            label.textContent = term;
            detail.textContent = meaning;
            if (category === 'en') label.lang = 'en';
            row.append(label, detail);
            return row;
        });
        list.dataset.category = category;
        list.replaceChildren(...rows);
        results.scrollTop = 0;
        empty.hidden = matches.length > 0;
        previous.disabled = page === 0;
        next.disabled = page + 1 >= pages;
        status.textContent = pages ? `第 ${page + 1} / ${pages} 页 · 共 ${matches.length} 条` : '共 0 条';
    }

    function filter() {
        const query = normalize(search.value);
        const key = category === 'han' ? withoutTone(query) || query : query;
        matches = query ? decks[category].filter(({ term, meaning, key: entryKey }) =>
            term.includes(query) || meaning.includes(query) || entryKey.includes(key)
        ) : decks[category];
        page = 0;
        renderPage();
    }

    for (const button of categories) {
        button.addEventListener('click', () => {
            category = button.dataset.category;
            for (const tab of categories) {
                tab.setAttribute('aria-pressed', String(tab === button));
            }
            search.value = '';
            search.placeholder = category === 'han' ? '搜索汉字或拼音' : '搜索单词或中文释义';
            filter();
        });
    }
    search.placeholder = '搜索汉字或拼音';
    search.addEventListener('input', filter);
    previous.addEventListener('click', () => { page--; renderPage(); });
    next.addEventListener('click', () => { page++; renderPage(); });
    dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
        if (event.target === dialog) dialog.close();
    });
    opener.addEventListener('click', () => {
        if (!dialog.open) dialog.showModal();
    });
    renderPage();
}

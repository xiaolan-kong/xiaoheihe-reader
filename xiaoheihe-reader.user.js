// ==UserScript==
// @name         小黑盒 · 看帖
// @namespace    https://github.com/xiaolan-kong/xiaoheihe-reader
// @version      0.7.1
// @license      允许安装和使用本脚本。修改或再分发须另获授权。
// @description  为小黑盒网页版添加板块侧栏和常用板块，默认收起推荐右栏，优化帖子图文与评论排版。可选灰阶深色或跟随系统，支持精简顶栏、过滤纯插眼评论和视频手动播放。
// @match        https://www.xiaoheihe.cn/*
// @match        https://xiaoheihe.cn/*
// @run-at       document-start
// @noframes
// @grant        GM_addStyle
// @grant        GM_info
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @grant        window.onurlchange
// ==/UserScript==

(() => {
    'use strict';

    const directoryURL = 'https://api.xiaoheihe.cn/bbs/app/topic/categories';
    const directoryKey = 'xhr-public-boards-v2';
    let directoryRequest, currentNav, syncHomeBoards;

    function siteImageURL(value) {
        try {
            const url = new URL(value);
            if (url.protocol === 'https:' && !url.username && !url.password &&
                /(^|\.)(max-c\.com|steamstatic\.com|xiaoheihe\.cn)$/.test(url.hostname)) return url.href;
        } catch { /* Ignore missing or invalid image URLs. */ }
        return '';
    }

    function publicBoard(item) {
        if (!/^[1-9]\d*$/.test(item?.topic_id) || item.valid === 0 || typeof item.name !== 'string' || !item.name.trim()) return null;
        return {topic_id:String(item.topic_id), name:item.name.trim(), small_pic_url:siteImageURL(item.small_pic_url || item.pic_url)};
    }

    function boardIcon(topic) {
        const icon = document.createElement('span');
        icon.className = 'xhr-board-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.dataset.initial = [...topic.name][0];
        if (topic.small_pic_url) {
            const img = document.createElement('img');
            img.alt = '';
            img.loading = 'lazy';
            img.addEventListener('error', () => img.remove(), {once:true});
            img.src = topic.small_pic_url;
            icon.append(img);
        }
        return icon;
    }

    function boardLink(topic) {
        const link = document.createElement('a');
        link.href = '/app/topic/link/' + topic.topic_id;
        link.append(boardIcon(topic), topic.name);
        return link;
    }

    function categoryIcon(name) {
        const paths = {
            '推荐首页':'M3 10l9-7 9 7M5 9v11h5v-7h4v7h5V9',
            '首页板块':'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
            '推荐':'M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z',
            '盒友之家':'M15 20v-2a5 5 0 00-5-5H8a5 5 0 00-5 5v2M19 20v-2a5 5 0 00-3-4.6M13 7a4 4 0 11-8 0 4 4 0 018 0zM16 3.3a4 4 0 010 7.4',
            '网游竞技':'M8 3h8v7a4 4 0 01-8 0zM8 5H4v2a4 4 0 004 4m8-6h4v2a4 4 0 01-4 4M12 14v5m-4 2h8',
            '单机热游':'M7 6h10c2 0 3 2 4 8 1 6-2 6-5 2H8c-3 4-6 4-5-2 1-6 2-8 4-8zM8 9v4m-2-2h4m5 0h.1m2-2h.1',
            '热门手游':'M8 2h8a2 2 0 012 2v16a2 2 0 01-2 2H8a2 2 0 01-2-2V4a2 2 0 012-2zM11 18h2'
        };
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const path = document.createElementNS(svg.namespaceURI, 'path');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        svg.classList.add('xhr-category-icon');
        path.setAttribute('d', paths[name] || paths['首页板块']);
        svg.append(path);
        return svg;
    }

    function publicBoardGroups(categories) {
        if (!Array.isArray(categories)) return [];
        return categories.flatMap(group => {
            if (typeof group?.name !== 'string' || !Array.isArray(group.children)) return [];
            const topics = new Map();
            for (const item of group.children) {
                const board = publicBoard(item);
                if (board) topics.set(board.topic_id, board);
            }
            return topics.size ? [{name:group.name, children:[...topics.values()]}] : [];
        });
    }

    async function getBoardDirectory() {
        try {
            const cache = JSON.parse(sessionStorage.getItem(directoryKey));
            if (cache && Date.now() - cache.time < 3600000) {
                const groups = publicBoardGroups(cache.groups);
                if (groups.length) return groups;
            }
        } catch { /* Storage can be disabled. */ }
        const response = await fetch(directoryURL, {credentials:'omit', signal:AbortSignal.timeout(10000)});
        if (!response.ok) return [];
        const data = await response.json();
        const groups = data.status === 'ok' ? publicBoardGroups(data.result?.categories) : [];
        if (groups.length) {
            try { sessionStorage.setItem(directoryKey, JSON.stringify({time:Date.now(), groups})); } catch { /* Optional cache. */ }
        }
        return groups;
    }

    function mountPinnedBoards(list) {
        const section = document.createElement('section');
        section.className = 'xhr-pinned-boards';
        section.innerHTML = `<div class="xhr-pins-head"><strong>常用板块</strong>
            <button type="button" aria-label="设置常用板块" aria-expanded="false" aria-controls="xhr-pins-settings">设置</button></div>
            <div class="xhr-pins-links"></div><div id="xhr-pins-settings" hidden>
            <input type="search" placeholder="查找板块" aria-label="查找板块"><div class="xhr-pins-choices"></div></div>`;
        list.firstElementChild.after(section);
        const edit = section.querySelector('button'), settings = section.querySelector('#xhr-pins-settings');
        const search = settings.querySelector('input'), choices = settings.querySelector('.xhr-pins-choices');
        const links = section.querySelector('.xhr-pins-links');
        let directory = [];
        let directoryLoaded = false;
        function readPins() {
            const saved = GM_getValue('pinnedBoards', []);
            return new Map((Array.isArray(saved) ? saved : []).map(publicBoard).filter(Boolean).map(board => [board.topic_id, board]));
        }
        function showPins(pins) {
            links.replaceChildren();
            for (const board of pins.values()) {
                const link = boardLink(board);
                if (link.pathname === location.pathname.replace(/\/$/, '')) link.setAttribute('aria-current', 'page');
                links.append(link);
            }
        }
        function showChoices() {
            const pins = readPins(), all = new Map(pins);
            for (const board of directory) all.set(board.topic_id, board);
            const query = search.value.trim().toLowerCase();
            choices.replaceChildren();
            for (const board of all.values()) {
                if (!board.name.toLowerCase().includes(query)) continue;
                const row = document.createElement('label'), check = document.createElement('input');
                check.type = 'checkbox';
                check.checked = pins.has(board.topic_id);
                check.onchange = () => {
                    const saved = readPins();
                    if (check.checked) saved.set(board.topic_id, board);
                    else saved.delete(board.topic_id);
                    GM_setValue('pinnedBoards', [...saved.values()]);
                    showPins(saved);
                };
                row.append(check, boardIcon(board), board.name);
                choices.append(row);
            }
            if (!choices.childElementCount) choices.textContent = !directoryLoaded ? '正在读取板块…'
                : !all.size ? '暂时无法读取板块目录' : '没有匹配的板块';
        }
        edit.onclick = () => {
            const open = settings.hidden;
            settings.hidden = !open;
            edit.setAttribute('aria-expanded', String(open));
            edit.textContent = open ? '完成' : '设置';
            edit.setAttribute('aria-label', open ? '完成设置' : '设置常用板块');
            if (open) { search.value = ''; showChoices(); search.focus(); }
        };
        settings.onkeydown = event => {
            if (event.key === 'Escape') { event.stopPropagation(); edit.click(); edit.focus(); }
        };
        search.oninput = showChoices;
        showPins(readPins());
        return groups => {
            directoryLoaded = true;
            directory = groups.flatMap(group => group.children);
            if (!settings.hidden) showChoices();
        };
    }

    function revealCurrentBoard(nav) {
        const active = nav.querySelector('.xhr-board-items [aria-current="page"]');
        const scroller = active?.parentElement;
        if (!scroller?.clientHeight) return;
        const item = active.getBoundingClientRect(), bounds = scroller.getBoundingClientRect();
        if (item.bottom > bounds.bottom) scroller.scrollTop += item.bottom - bounds.bottom + 4;
        else if (item.top < bounds.top) scroller.scrollTop += item.top - bounds.top - 4;
    }

    function selectCurrentBoard(nav) {
        const href = '/app/topic/link/' + location.pathname.split('/').filter(Boolean).at(-1);
        nav.querySelectorAll('[aria-current="page"]').forEach(link => link.removeAttribute('aria-current'));
        const matches = [...nav.querySelectorAll(`.xhr-board-items a[href="${href}"]`)];
        const selected = matches.find(link => link.closest('details').open)
            || matches.find(link => link.closest('details').querySelector('summary').textContent !== '推荐') || matches[0];
        const pinned = nav.querySelector(`.xhr-pins-links a[href="${href}"]`);
        pinned?.setAttribute('aria-current', 'page');
        if (selected) {
            selected.setAttribute('aria-current', 'page');
            selected.closest('details').open = true;
            requestAnimationFrame(() => revealCurrentBoard(nav));
        } else if (!nav.querySelector('details[open]')) {
            nav.querySelector('details')?.setAttribute('open', '');
        }
        nav.querySelector('.xhr-board-picker').textContent = ((selected || pinned)?.textContent || '板块') + ' ▾';
    }

    function mountBoardNav() {
        if (!isFeedPage()) return;
        const host = document.querySelector(pageType === 'board' ? '#page-topic-link > .topic-link__content' : '#page-bbs-community > .content');
        if (!host || currentNav?.parentElement === host) return;
        if (currentNav && pageType === 'board') {
            host.prepend(currentNav);
            return;
        }
        const nav = document.createElement('nav');
        nav.id = 'xhr-board-nav';
        nav.setAttribute('aria-label', '社区板块');
        nav.innerHTML = `<div class="xhr-board-head"><strong>社区板块</strong>
            <button type="button" class="xhr-board-picker" aria-label="选择板块" aria-controls="xhr-board-list" aria-expanded="false">板块 ▾</button></div>
            <div id="xhr-board-list"><a href="/app/bbs/home">推荐首页</a></div>`;
        const list = nav.querySelector('#xhr-board-list'), picker = nav.querySelector('.xhr-board-picker');
        picker.onclick = () => {
            const opening = picker.getAttribute('aria-expanded') !== 'true';
            picker.setAttribute('aria-expanded', String(opening));
            if (opening) revealCurrentBoard(nav);
        };
        nav.addEventListener('keydown', e => {
            if (e.key === 'Escape' && picker.getAttribute('aria-expanded') === 'true') {
                picker.setAttribute('aria-expanded', 'false');
                picker.focus();
            }
        });
        const home = pageType === 'list';
        if (home) list.firstElementChild.setAttribute('aria-current', 'page');
        list.firstElementChild.prepend(categoryIcon('推荐首页'));
        const setPinDirectory = mountPinnedBoards(list);
        if (!home) selectCurrentBoard(nav);
        syncHomeBoards = null;
        currentNav = nav;
        host.prepend(nav);
        directoryRequest ??= getBoardDirectory().catch(() => []);
        directoryRequest.then(groups => {
            if (!groups.length) directoryRequest = undefined;
            if (nav !== currentNav) return;
            setPinDirectory(groups);
            for (const group of groups) {
                const section = document.createElement('details');
                section.name = 'xhr-board-category';
                section.open = home && group === groups[0];
                const title = document.createElement('summary');
                title.append(categoryIcon(group.name), group.name);
                const items = document.createElement('div');
                items.className = 'xhr-board-items';
                section.append(title, items);
                for (const topic of group.children) items.append(boardLink(topic));
                list.append(section);
            }
            if (groups.length) {
                nav.dataset.directory = 'ready';
                if (home) {
                    const topics = new Map(groups.flatMap(group => group.children.map(topic => [topic.name, topic])));
                    let previousNames;
                    syncHomeBoards = () => {
                        const source = host.querySelector('.bbs-home__topic-list-wrapper');
                        const originals = [...(source?.querySelectorAll('button.bbs-home__topic-item') || [])];
                        const names = originals.map(el => el.textContent.trim());
                        const signature = JSON.stringify(names);
                        if (signature === previousNames) return;
                        previousNames = signature;
                        let native = list.querySelector('.xhr-home-boards');
                        if (!originals.length) { native?.remove(); return; }
                        if (!native) {
                            native = document.createElement('details');
                            native.className = 'xhr-home-boards';
                            native.name = 'xhr-board-category';
                            list.querySelector('.xhr-pinned-boards').after(native);
                            native.open = true;
                        }
                        const summary = document.createElement('summary');
                        summary.append(categoryIcon('首页板块'), '首页板块');
                        const items = document.createElement('div');
                        items.className = 'xhr-board-items';
                        native.replaceChildren(summary, items);
                        for (const [index, name] of names.entries()) {
                            if (!name || names.indexOf(name) !== index) continue;
                            const topic = topics.get(name);
                            if (topic) { items.append(boardLink(topic)); continue; }
                            const option = document.createElement('button');
                            option.type = 'button';
                            option.append(boardIcon({name, small_pic_url:siteImageURL(originals[index].querySelector('img')?.src)}), name);
                            option.onclick = () => [...host.querySelectorAll('.bbs-home__topic-item')].find(el => el.textContent.trim() === name)?.click();
                            items.append(option);
                        }
                    };
                    syncHomeBoards();
                }
            }
            else {
                const message = document.createElement('p');
                message.textContent = '板块目录暂未载入';
                list.append(message);
            }
            if (!home) selectCurrentBoard(nav);
        });
    }

    GM_addStyle(`
        #page-topic-link .topic-link__list:has(.hb-cpt__loading):not(:has(.topic-link__item)) {
            min-height:min(38vh, 250px); background:#fff;
        }
        html:is([data-xhr-page="list"], [data-xhr-page="board"]) :is(#page-bbs-community, #page-topic-link):has(#xhr-board-nav) {
            max-width:1220px;
        }
        :is(#page-bbs-community > .content, #page-topic-link > .topic-link__content):has(> #xhr-board-nav) {
            display:grid; grid-template-columns:190px minmax(0, 1fr); gap:16px; align-items:start;
        }
        html:not([data-xhr-hide-side]) :is(#page-bbs-community > .content, #page-topic-link > .topic-link__content):has(> #xhr-board-nav) {
            grid-template-columns:190px minmax(0, 1fr) minmax(190px, 28%);
        }
        :is(#page-bbs-community > .content, #page-topic-link > .topic-link__content):has(> #xhr-board-nav) > main {
            min-width:0; max-width:none; width:100%; box-sizing:border-box;
        }
        #page-topic-link > .topic-link__content:has(> #xhr-board-nav) > .cpt-right-side,
        #page-bbs-community > .content:has(> #xhr-board-nav) > .cpt-right-side { max-width:100%; min-width:0; }
        html[data-xhr-page="board"][data-xhr-hide-side] #page-topic-link > .topic-link__content > .cpt-right-side,
        #page-bbs-community .content:has(> #xhr-board-nav .xhr-home-boards) .bbs-home__topic-list-wrapper { display:none !important; }
        #xhr-board-nav {
            /* The site's fixed header masks reach z-index 40. Its global menu is at 5000. */
            box-sizing:border-box; position:sticky; top:76px; z-index:41; min-width:0;
            display:flex; flex-direction:column; max-height:calc(100dvh - 88px); overflow:hidden;
            padding:12px; background:#fff; color:#20282f; border:1px solid #e5e9ec; border-radius:9px;
            font:14px/1.4 system-ui,"Microsoft YaHei",sans-serif;
        }
        /* The native sticky search starts at 80px and is 42px tall. */
        #page-bbs-community:has(#xhr-board-nav) > .bbs-community__search-module { z-index:43; }
        #page-bbs-community .bbs-community__search-module ~ .content > #xhr-board-nav {
            top:130px; max-height:calc(100dvh - 142px);
        }
        #page-bbs-community .bbs-community__search-module .search__pull-list {
            box-sizing:border-box; max-height:calc(100dvh - 142px); overscroll-behavior:contain;
        }
        #xhr-board-nav .xhr-board-head { flex:none; display:grid; gap:8px; padding:0 2px 10px; border-bottom:1px solid #e8edef; }
        #xhr-board-nav .xhr-board-head strong { font-weight:650; font-size:15px; }
        #xhr-board-nav .xhr-board-picker { display:none; }
        #xhr-board-list { overflow-y:auto; min-height:0; margin-top:6px; scrollbar-width:thin; }
        #xhr-board-list :is(a, summary, button) {
            display:flex; align-items:center; gap:8px; box-sizing:border-box; width:100%; padding:5px 8px; border:0; border-radius:5px;
            font:inherit; text-decoration:none; text-align:left; color:inherit; background:transparent; cursor:pointer;
        }
        #xhr-board-list summary { list-style:none; font-weight:600; }
        #xhr-board-list summary::-webkit-details-marker { display:none; }
        #xhr-board-list summary::after { content:''; flex:none; margin-inline-start:auto; width:6px; height:6px;
            border:solid #788783; border-width:0 1.5px 1.5px 0; transform:rotate(-45deg); }
        #xhr-board-list details[open] > summary::after { transform:rotate(45deg); }
        #xhr-board-list .xhr-category-icon { width:19px; height:19px; flex:none; fill:none; stroke:currentColor;
            stroke-width:1.65; stroke-linecap:round; stroke-linejoin:round; color:#526966; }
        #xhr-board-list .xhr-board-icon { position:relative; flex:none; width:22px; height:22px; border-radius:5px;
            overflow:hidden; background:#eaf0ef; color:#49635e; display:grid; place-items:center; font:600 12px/1 system-ui,sans-serif; }
        #xhr-board-list .xhr-board-icon::before { content:attr(data-initial); }
        #xhr-board-list .xhr-board-icon img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; }
        #xhr-board-list .xhr-pinned-boards { margin-block:4px; padding-block:4px; border-block:1px solid #edf0f1; }
        #xhr-board-list .xhr-pins-head { display:flex; align-items:center; justify-content:space-between; padding-left:8px; }
        #xhr-board-list .xhr-pins-head strong { color:#53615f; font-size:12px; }
        #xhr-board-list .xhr-pins-head button { width:auto; padding:4px 8px; color:#28685a; font-size:12px; }
        #xhr-board-list .xhr-pins-links { max-height:min(20dvh,200px); overflow:auto; scrollbar-width:thin; }
        #xhr-pins-settings { padding:4px 3px; }
        #xhr-pins-settings input[type="search"] { box-sizing:border-box; width:100%; height:30px; margin-bottom:4px;
            padding:3px 7px; font:inherit; color:inherit; background:#fff; border:1px solid #c8d3d0; border-radius:5px; }
        #xhr-pins-settings .xhr-pins-choices { max-height:min(38dvh,300px); overflow:auto; scrollbar-width:thin;
            color:#4a5753; font-size:13px; }
        #xhr-pins-settings label { display:flex; align-items:center; gap:6px; padding:4px 2px; cursor:pointer; }
        #xhr-pins-settings input[type="checkbox"] { flex:none; width:14px; height:14px; margin:0; accent-color:#28685a; }
        #xhr-board-list:has(#xhr-pins-settings:not([hidden])) > details,
        #xhr-board-list:has(#xhr-pins-settings:not([hidden])) .xhr-pins-links { display:none; }
        #xhr-board-list :is(a, button, summary, input):focus-visible { outline:2px solid #30796c; outline-offset:-2px; }
        #xhr-board-list .xhr-board-items { max-height:min(28dvh,240px); overflow:auto; overscroll-behavior:contain; scrollbar-width:thin;
            margin:1px 0 4px 7px; padding-left:5px; border-left:1px solid #e5ebed; }
        #xhr-board-list :is(a, summary, button):hover { background:#f1f4f5; }
        #xhr-board-list [aria-current="page"] { color:#1d6153; background:#eaf4ef; font-weight:650; }
        #xhr-board-list p { margin:10px 8px; color:#66717a; font-size:13px; }
        @media (min-width:761px) and (max-width:980px) {
            html:not([data-xhr-hide-side]) :is(#page-bbs-community > .content, #page-topic-link > .topic-link__content):has(> #xhr-board-nav) {
                grid-template-columns:172px minmax(0,1fr);
            }
            :is(#page-topic-link, #page-bbs-community):has(#xhr-board-nav) .cpt-right-side { grid-column:2; }
        }
        @media (max-width:760px) {
            html :is(#page-bbs-community > .content, #page-topic-link > .topic-link__content):has(> #xhr-board-nav),
            html:not([data-xhr-hide-side]) :is(#page-bbs-community > .content, #page-topic-link > .topic-link__content):has(> #xhr-board-nav) {
                grid-template-columns:minmax(0,1fr); gap:8px;
            }
            #xhr-board-nav { top:64px; padding:6px 8px; max-height:calc(88dvh - 64px); }
            #page-topic-link:has(#xhr-board-nav) .topic-link__header { top:108px; }
            #page-topic-link:has(#xhr-board-nav) .topic-link__filter-row { top:168px; }
            #xhr-board-nav .xhr-board-head { display:flex; align-items:center; justify-content:space-between; gap:6px; padding:0; border:0; }
            #xhr-board-nav .xhr-board-head strong { display:none; }
            #xhr-board-nav .xhr-board-picker { display:block; min-width:0; padding:5px 8px; color:#245b50;
                font:600 14px/1.4 system-ui,sans-serif; white-space:nowrap; text-overflow:ellipsis; overflow:hidden;
                background:#edf5f1; border:0; border-radius:5px; cursor:pointer; }
            #xhr-board-nav:has(.xhr-board-picker[aria-expanded="false"]) #xhr-board-list { display:none; }
        }
    `);

    const pageRoots = {list:'#page-bbs-community', board:'#page-topic-link', post:'#page-bbs-link'};
    const toolsRows = {list:'.bbs-community__search-module', board:'.topic-link__filter-row', post:'.hb-bbs-link__header'};
    const wideTools = matchMedia('(min-width:1340px)');
    let compactHeader = GM_getValue('compactHeader', false);
    let pageTools;

    function pageScrollContent() {
        return document.querySelector(pageRoots[pageType])?.querySelector('.bbs-home__content-item, .topic-link__item, .image-text__content, .post__content, #post-static, .link-comment');
    }

    function resetPageScroll(content = pageScrollContent()) {
        for (let node = content; node; node = node.parentElement) {
            if (node.scrollTop) node.scrollTo({top:0, behavior:'instant'});
        }
        window.scrollTo({top:0, behavior:'instant'});
    }

    function goToPageTop() {
        const native = document.querySelector(pageRoots[pageType])?.querySelector('.scroll-list__button-group > .scroll-list__top-btn');
        if (native) native.click();
        else resetPageScroll();
    }

    function keepRefreshAtTop() {
        if (document.hidden) return;
        const address = location.href;
        const controller = new AbortController();
        const options = {capture:true, passive:true, signal:controller.signal};
        let settleTimer, firstPostObserver;
        const release = () => {
            controller.abort();
            clearTimeout(settleTimer);
            clearTimeout(deadline);
            firstPostObserver?.disconnect();
        };
        const deadline = setTimeout(release, 5000);
        const restore = event => {
            if (location.href !== address) return release();
            const content = pageScrollContent();
            if (event?.type === 'scroll' && event.target !== document && event.target !== window && !event.target.contains?.(content)) return;
            resetPageScroll(content);
        };
        const settle = () => {
            restore();
            if (controller.signal.aborted) return;
            // Limit scroll correction to boot. If the first posts arrive late, correct once when they appear.
            settleTimer = setTimeout(() => {
                window.removeEventListener('scroll', restore, true);
                if (pageScrollContent()) return release();
                firstPostObserver = new MutationObserver(() => {
                    if (pageScrollContent()) { restore(); release(); }
                });
                firstPostObserver.observe(document, {childList:true, subtree:true});
            }, 1000);
        };
        for (const name of ['wheel', 'pointerdown', 'touchstart', 'keydown', 'click', 'pagehide', 'popstate', 'hashchange']) {
            window.addEventListener(name, release, options);
        }
        document.addEventListener('visibilitychange', release, options);
        window.addEventListener('urlchange', () => { if (location.href !== address) release(); }, options);
        window.addEventListener('scroll', restore, options);
        if (document.readyState === 'complete') settle();
        else window.addEventListener('pageshow', settle, {...options, once:true});
    }

    function toolsHostSelector() {
        return compactHeader && !wideTools.matches ? pageRoots[pageType] + ' ' + toolsRows[pageType] : '#app > .nav .nav-content';
    }

    function mountPageTools() {
        if (!isReaderPage()) return;
        const logo = document.querySelector('#app > .nav a.nav-icon:not([aria-label], [aria-labelledby], [title])');
        if (logo && !logo.textContent.trim()) logo.setAttribute('aria-label', '小黑盒首页');
        const host = document.querySelector(toolsHostSelector()) || document.querySelector(pageRoots[pageType]);
        if (!host || pageTools?.parentElement === host) return;
        if (!pageTools) {
            pageTools = document.createElement('div');
            pageTools.id = 'xhr-page-tools';
            pageTools.setAttribute('role', 'group');
            pageTools.setAttribute('aria-label', '页面工具');
            pageTools.innerHTML = '<button type="button" aria-label="刷新" title="刷新当前页"><span aria-hidden="true">↻</span></button>' +
                '<button type="button" aria-label="回到顶部" title="回到顶部"><span aria-hidden="true">↑</span></button>';
            pageTools.firstElementChild.onclick = () => location.reload();
            pageTools.lastElementChild.onclick = goToPageTop;
        }
        if (host.matches(pageRoots[pageType])) host.prepend(pageTools);
        else host.insertBefore(pageTools, host.querySelector(':scope > .nav-actions'));
    }
    wideTools.addEventListener('change', mountPageTools);

    const CARD_SELECTOR = ':is(.bbs-home__content-item, .topic-link__item)';
    const cardLink = ':scope > a.hb-cpt__bbs-list-content[href]';

    const feedPositionKey = 'xhr-tab-feed-position';
    let hiddenFeedPosition, cancelFeedResume;

    function feedScroller(card) {
        for (let node = card.parentElement; node && node !== document.body; node = node.parentElement) {
            if (node.scrollHeight > node.clientHeight && /^(auto|scroll)$/.test(getComputedStyle(node).overflowY)) return node;
        }
        return document.scrollingElement;
    }

    function captureFeedPosition() {
        const root = document.querySelector(pageRoots[pageType]);
        const cards = root?.querySelectorAll(CARD_SELECTOR);
        if (!cards?.length) return;
        const host = feedScroller(cards[0]);
        if (!host?.scrollTop && !window.scrollY) return;
        const box = host === document.scrollingElement ? null : host.getBoundingClientRect();
        for (const card of cards) {
            const rect = card.getBoundingClientRect();
            if (rect.top >= Math.min(innerHeight, box?.bottom ?? innerHeight)) break;
            if (rect.bottom <= Math.max(0, box?.top ?? 0) || !rect.height) continue;
            const link = card.querySelector(cardLink);
            if (getPostUrl(link?.href)) return {url:location.href, href:link.getAttribute('href'), top:rect.top, outer:window.scrollY};
        }
    }

    function resumeFeed(position) {
        if (!isFeedPage() || position?.url !== location.href || !getPostUrl(position.href) ||
            !Number.isFinite(position.top) || !Number.isFinite(position.outer)) return;
        const controller = new AbortController();
        const options = {capture:true, passive:true, signal:controller.signal};
        let frame, timer, link;
        const stop = () => {
            controller.abort();
            changes.disconnect();
            cancelAnimationFrame(frame);
            clearTimeout(timer);
            cancelFeedResume = null;
        };
        const restore = () => {
            frame = 0;
            if (location.href !== position.url || document.hidden) return stop();
            if (!link?.isConnected || link.getAttribute('href') !== position.href) {
                const root = document.querySelector(pageRoots[pageType]);
                link = root?.querySelector(CARD_SELECTOR + ' > a.hb-cpt__bbs-list-content[href="' + CSS.escape(position.href) + '"]');
            }
            if (!link) return;
            const card = link.parentElement;
            const host = feedScroller(card);
            if (!card.getClientRects().length || !host) return;
            if (host !== document.scrollingElement && window.scrollY !== position.outer) {
                window.scrollTo({top:position.outer, behavior:'instant'});
            }
            const offset = card.getBoundingClientRect().top - position.top;
            if (Math.abs(offset) > 1) host.scrollBy({top:offset, behavior:'instant'});
        };
        const schedule = () => { if (!frame) frame = requestAnimationFrame(restore); };
        const changes = new MutationObserver(schedule);
        changes.observe(document, {childList:true, subtree:true, attributeFilter:['href']});
        for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'click', 'popstate', 'hashchange', 'pagehide']) {
            window.addEventListener(event, stop, options);
        }
        window.addEventListener('scroll', schedule, options);
        // A resumed list may remount after the tab becomes visible. Yield immediately to reader input.
        timer = setTimeout(stop, 5000);
        cancelFeedResume = stop;
        schedule();
    }

    document.addEventListener('visibilitychange', () => {
        cancelFeedResume?.();
        if (!isFeedPage()) return;
        if (document.hidden) {
            hiddenFeedPosition = captureFeedPosition();
            try {
                if (hiddenFeedPosition) sessionStorage.setItem(feedPositionKey, JSON.stringify(hiddenFeedPosition));
                else sessionStorage.removeItem(feedPositionKey);
            } catch { /* An ordinary tab switch can still use the in-memory position. */ }
        } else {
            resumeFeed(hiddenFeedPosition);
            hiddenFeedPosition = null;
        }
    }, true);

    GM_addStyle(`
        html[data-xhr-page]:has(#xhr-page-tools) :is(#page-bbs-community, #page-topic-link, #page-bbs-link) .scroll-list__button-group > .scroll-list__top-btn { display:none !important; }
        #xhr-page-tools {
            display:flex; flex:none; align-items:center; width:max-content; box-sizing:border-box;
            margin-inline-start:auto; border:1px solid #dce3e5; border-radius:8px;
            background:#fff; color:#46605a;
        }
        #xhr-page-tools button {
            display:grid; place-items:center; box-sizing:border-box; width:34px; height:32px; padding:0;
            background:transparent; color:inherit; border:0; border-radius:6px; cursor:pointer;
            font:500 21px/1 system-ui,sans-serif;
        }
        #xhr-page-tools button:hover { color:#185c52; background:#edf5f2; }
        #xhr-page-tools button:focus-visible { outline:2px solid #30796c; outline-offset:1px; }
        html[data-xhr-page] #app > .nav .nav-links { min-width:0; overflow-x:auto; scrollbar-width:none; }
        html[data-xhr-compact-header] {
            #app > .nav {
                position:fixed; inset:19px 12px auto; width:auto; height:36px; padding:0;
                z-index:510; background:transparent; box-shadow:none; backdrop-filter:none; pointer-events:none;
            }
            #app > .nav .nav-links, #app > .nav .publish-btn, #app > .nav .nav-user::after { display:none !important; }
            #app > .nav :is(.nav-icon, .nav-actions, #xhr-page-tools) { pointer-events:auto; }
            #app > .nav .nav-actions { margin-inline-start:auto; }
            #app > .nav .nav-user { margin-left:0; }
            #app > main { min-height:100dvh; }
            #page-bbs-community::before { height:82px; }
            #page-bbs-community > .bbs-community__search-module { top:16px; }
            #page-bbs-community .list::before, #page-bbs-community .right { top:74px; }
            #page-bbs-community .bbs-community__search-module ~ .content > #xhr-board-nav { top:66px; max-height:calc(100dvh - 78px); }
            #page-bbs-community .bbs-community__search-module .search__pull-list { max-height:calc(100dvh - 78px); }
            #page-topic-link::before { height:76px; }
            #page-topic-link #xhr-board-nav { top:16px; max-height:calc(100dvh - 28px); }
            #page-topic-link .topic-link__header, #page-topic-link .topic-link__right { top:16px; }
            #page-topic-link .topic-link__filter-row { top:76px; }
            #page-bbs-link > .content > .right { top:16px; }
            #page-bbs-link .hb-bbs-link__header { top:0; }
            #page-bbs-link.layout-normal { --xhr-post-header-top:0px; }
            /* The native frame still paints its top edge at the full header's 80px offset. */
            #page-bbs-link > [data-mask-frame] > :is([data-mask="top-bg"], [data-mask="top-edge"]) { display:none; }
            #page-bbs-link.layout-normal > .content > .list { min-height:calc(100dvh - 32px); }
        }
        /* When the side gutters cannot hold the native controls, share the page's first action row. */
        @media (max-width:1439.98px) {
            html[data-xhr-compact-header] {
                --xhr-account-space:clamp(0px, calc((1460px - 100vw) / 2), 116px);
                #app > .nav { left:auto; }
                #app > .nav .nav-content { gap:4px; }
                #app > .nav .nav-icon { width:52px; }
                #app > .nav .login-btn { min-width:0; padding-inline:8px; }
                #app > .nav .nav-user-trigger { padding-inline:2px; gap:2px; }
                &[data-xhr-page="post"] #app > .nav { top:16px; }
                #page-bbs-community > .bbs-community__search-module,
                #page-bbs-link .hb-bbs-link__header { box-sizing:border-box; padding-inline-end:var(--xhr-account-space); }
            }
        }
        @media (min-width:761px) and (max-width:1439.98px) {
            html[data-xhr-compact-header] #page-topic-link .topic-link__header { padding-inline-end:var(--xhr-account-space); }
        }
        @media (max-width:760px) {
            html[data-xhr-compact-header] #page-topic-link #xhr-board-nav .xhr-board-head { padding-inline-end:var(--xhr-account-space); }
            html[data-xhr-compact-header] #page-topic-link:has(#xhr-board-nav) .topic-link__header { top:60px; }
            html[data-xhr-compact-header] #page-topic-link:has(#xhr-board-nav) .topic-link__filter-row { top:120px; }
        }
        @media (max-width:460px) {
            html[data-xhr-compact-header] {
                --xhr-account-space:84px;
                #app > .nav .nav-icon { width:26px; overflow:hidden; }
                #app > .nav .nav-icon svg { flex:none; width:82px; clip-path:inset(0 62px 0 0); }
                #page-bbs-link .hb-bbs-link__header { gap:4px; }
                #page-bbs-link .hb-bbs-link__header > .page-header__container { padding-inline:6px; }
                #page-bbs-link .page-header__back-btn { padding-inline:4px; min-width:0; }
                #page-bbs-link .page-header__user-info { min-width:0; overflow-x:auto; scrollbar-width:none; }
                #page-bbs-link .page-header--right:has(> [data-xhr-jump]) { gap:6px; }
                #page-bbs-link [data-xhr-jump] { padding-inline:4px; }
                #page-bbs-link #xhr-page-tools { flex-direction:column; }
                #page-bbs-link #xhr-page-tools button { width:30px; height:24px; font-size:18px; }
            }
        }
        @media (max-width:1339.98px) {
            .bbs-community__search-module:has(> #xhr-page-tools), .hb-bbs-link__header:has(> #xhr-page-tools) {
                display:flex; align-items:center; gap:8px;
            }
            .bbs-community__search-module:has(> #xhr-page-tools) > .search-input-wrap,
            .hb-bbs-link__header:has(> #xhr-page-tools) > .page-header__container {
                flex:1 1 0; min-width:0; width:auto;
            }
            .topic-link__filter-row > #xhr-page-tools { margin-inline-start:6px; }
            .topic-link__filter-row:has(> #xhr-page-tools) > .topic-link__filter-tabs { flex:1; min-width:0; }
        }
        @media (min-width:1340px) {
            #xhr-page-tools {
                position:fixed; right:max(12px, calc((100vw - 1340px) / 2)); bottom:clamp(24px, 8vh, 84px);
                z-index:42; flex-direction:column; padding:3px; box-shadow:0 3px 14px #1a302015;
            }
            #xhr-page-tools button { width:37px; height:36px; }
            #xhr-page-tools button + button { border-top:1px solid #e9eeeb; border-radius:0 0 5px 5px; }
        }
        html[data-xhr-page="list"][data-xhr-hide-side] #page-bbs-community > .content > .cpt-right-side,
        html[data-xhr-page="post"][data-xhr-hide-side] #page-bbs-link > .content > .cpt-right-side {
            display: none !important;
        }
        html[data-xhr-page="list"][data-xhr-hide-side] #page-bbs-community > .content > .list {
            max-width: none;
            min-width: 0;
        }
        @media (max-width: 800px) {
            html[data-xhr-page] #app { min-width: 0; }
            html[data-xhr-page] #app > .nav .nav-links {
                overflow-x: auto; scrollbar-width: none; overscroll-behavior-inline: contain;
            }
            html[data-xhr-page="list"] #page-bbs-community::before,
            html[data-xhr-page="list"] #page-bbs-community::after { left: 0; }
            html[data-xhr-page="list"] .bbs-home__topic-list-wrapper.hb-bbs-home__splitline::after {
                left: 0; width: 100%;
            }
        }
        html[data-xhr-page] :is(.bbs-home__content-list, .topic-link__list) { container-type: inline-size; }
        html[data-xhr-page] ${CARD_SELECTOR}:has(> .xhr-comment-count) {
            --xhr-cover: clamp(124px, 26cqi, 264px);
            --xhr-ink: #20282f;
            display: grid;
            grid-template-columns: auto minmax(0, 1fr) auto;
            grid-template-rows: auto auto auto auto minmax(0, 1fr) auto auto;
            margin: 0; padding: 16px 12px;
            border-bottom: 1px solid #e9edef;
            font-family: system-ui, "Microsoft YaHei", sans-serif;
        }
        html[data-xhr-page] ${CARD_SELECTOR}:has(> .xhr-comment-count)::after { content: none; }
        ${CARD_SELECTOR}:has(> .xhr-comment-count) > .hb-cpt__bbs-list-content {
            grid-area: 1 / 1 / 8 / -1;
            display: grid; grid-template: subgrid / subgrid; align-items: start;
            min-width: 0; padding: 0; color: var(--xhr-ink);
        }
        ${CARD_SELECTOR}:has(> .xhr-comment-count) > .hb-cpt__bbs-list-content > * {
            grid-column: 1 / 3; min-width: 0;
        }
        ${CARD_SELECTOR}:has(> .xhr-comment-count) > .hb-cpt__bbs-list-content {
            > .bbs-list-content__header { grid-row: 1; margin-bottom: 6px; }
            > .bbs-content__game-card { grid-row: 2; }
            > .bbs-content__title {
                grid-row: 3; margin: 0;
                color: var(--xhr-ink); font-size: 17px; font-weight: 650; line-height: 1.45;
                white-space: normal; overflow-wrap: anywhere;
            }
            > .bbs-content__content {
                grid-row: 4; margin: 4px 0 0;
                display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
                overflow: hidden; color: #56616b; font-size: 14px; line-height: 1.55;
            }
            &:not(:has(> .bbs-content__title)) > .bbs-content__content {
                color: var(--xhr-ink); font-size: 16px; -webkit-line-clamp: 3;
            }
            > :is(.bbs-content__imgs-wrapper, .bbs-content__video_wrapper) {
                grid-area: 1 / 3 / 8 / 4; align-self: center; box-sizing: border-box;
                width: var(--xhr-cover) !important; height: auto !important; aspect-ratio: 1.9;
                margin: 0 0 0 18px; overflow: hidden; border-radius: 8px;
            }
            > .bbs-content__imgs-wrapper {
                position: relative; display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column;
                gap: 2px; background: #eff2f4; pointer-events: none;
                * { pointer-events: none; }
            }
            > .bbs-content__imgs-wrapper:has(> .bbs-content__image:nth-child(3)) {
                grid-template: repeat(2, minmax(0, 1fr)) / minmax(0, 1.65fr) minmax(0, 1fr);
                > .bbs-content__image:first-child { grid-row: span 2; }
            }
            > .bbs-content__imgs-wrapper > .bbs-content__image {
                position: relative !important; inset: auto !important;
                width: 100% !important; height: 100% !important; min-width: 0; min-height: 0;
                box-shadow: none; border-radius: 0; overflow: hidden;
            }
            > .bbs-content__imgs-wrapper > .bbs-content__image img,
            > .bbs-content__video_wrapper > .bbs-content__video-cover {
                display: block; width: 100%; height: 100%; object-fit: cover;
            }
            > .bbs-content__imgs-wrapper > .bbs-content__image:nth-child(n+4),
            > .bbs-content__imgs-wrapper[data-xhr-extra] > .bbs-content__image-cnt { display: none; }
            > .bbs-content__imgs-wrapper[data-xhr-extra]:not([data-xhr-extra=""])::after {
                content: attr(data-xhr-extra); position: absolute; right: 3px; bottom: 3px;
                padding: 0 4px; border-radius: 3px; background: #162029bd;
                color: white; font: 600 11px/17px system-ui; pointer-events: none;
            }
            &:not(:has(> .bbs-content__title, > .bbs-content__content)) > :is(.bbs-content__imgs-wrapper, .bbs-content__video_wrapper) {
                grid-area: 4 / 1 / 5 / -1; width: min(100%, 420px) !important;
                aspect-ratio: 2.4; margin: 0;
            }
            &:has(> .bbs-content__title, > .bbs-content__content):has(> .bbs-content__video_wrapper) > .bbs-content__imgs-wrapper { grid-row: 1 / 5; }
            &:has(> .bbs-content__imgs-wrapper) > .bbs-content__video_wrapper { grid-row: 5 / 6; }
            > .bbs-content__forward-wrapper { grid-area: 6 / 1 / 7 / 3; margin: 4px 0; }
            > .bbs-new-style-bottom {
                grid-area: 7 / 2 / 8 / 3; align-self: center; margin: 8px 0 0 12px;
                .bbs-new-style-bottom__actions:has(> .bbs-new-style-bottom__like) { order: -1; margin-inline-end: 8px; }
            }
        }
        .xhr-comment-count {
            grid-area: 7 / 1 / 8 / 2; z-index: 1; align-self: center;
            margin-top: 8px; color: #66747b; cursor: text;
            font: 400 12px/1.5 system-ui, "Microsoft YaHei", sans-serif; white-space: nowrap;
        }
        .xhr-comment-count:empty { display: none; }
        @container (max-width: 520px) {
            html[data-xhr-page] ${CARD_SELECTOR}:has(> .xhr-comment-count) {
                --xhr-cover: clamp(88px, 30cqi, 132px); padding: 12px 2px;
            }
            ${CARD_SELECTOR}:has(> .xhr-comment-count) > .hb-cpt__bbs-list-content > :is(.bbs-content__imgs-wrapper, .bbs-content__video_wrapper) {
                margin-inline-start: 10px;
            }
            ${CARD_SELECTOR}:has(> .xhr-comment-count) > .hb-cpt__bbs-list-content {
                &:not(:has(> .bbs-content__video_wrapper)) > .bbs-content__imgs-wrapper,
                &:not(:has(> .bbs-content__imgs-wrapper)) > .bbs-content__video_wrapper { grid-row-end: 6; }
                > .bbs-new-style-bottom { grid-column-end: -1; }
            }
        }
        html[data-xhr-page] ${CARD_SELECTOR}:has(> .xhr-comment-count) :is(.bbs-new-style-bottom__comment, .content-list__comment) {
            display: none;
        }
        html[data-xhr-page] ${CARD_SELECTOR}:has(> .xhr-comment-count) .bbs-new-style-bottom__like { margin-inline-start: 0; }
    `);

    function getPostUrl(value) {
        if (!value || !String(value).trim()) return null;
        try {
            const url = new URL(value, location.href);
            if (url.origin !== location.origin || url.username || url.password || !/^https?:$/.test(url.protocol)) return null;
            return /^\/(?:app\/bbs|bbs\/app)\/link\/\d+\/?$/.test(url.pathname) ? url : null;
        } catch {
            return null;
        }
    }

    function decorateCard(card) {
        const link = card.querySelector(cardLink);
        let commentCount = card.querySelector(':scope > .xhr-comment-count');
        if (!getPostUrl(link?.getAttribute('href'))) {
            commentCount?.remove();
            for (const gallery of card.querySelectorAll('[data-xhr-extra]')) gallery.removeAttribute('data-xhr-extra');
            return;
        }
        if (!commentCount) {
            commentCount = document.createElement('span');
            commentCount.className = 'xhr-comment-count';
            card.append(commentCount);
        }
        const countText = link.querySelector('.bbs-new-style-bottom__comment, .content-list__comment')?.textContent.trim();
        const count = countText?.match(/^[\d,.]+[万千wWkK]?\+?$/)?.[0];
        const label = count ? '评论 ' + count : '';
        if (commentCount.textContent !== label) commentCount.textContent = label;

        const photos = link.querySelector(':scope > .bbs-content__imgs-wrapper');
        if (!photos) return;
        const rendered = photos.querySelectorAll(':scope > .bbs-content__image').length;
        const nativeCount = photos.querySelector('.bbs-content__image-cnt')?.textContent.trim() || '';
        const number = nativeCount.match(/\d+/);
        const total = Math.max(rendered, number ? Number(number[0]) : 0);
        const extra = total - Math.min(rendered, 3);
        // The site reports "10+张" rather than an exact total for larger albums.
        const badge = nativeCount.includes('+') ? nativeCount : extra > 0 ? '+' + extra : '';
        if (photos.dataset.xhrExtra !== badge) photos.dataset.xhrExtra = badge;
    }

    let detailBinding;
    const detailLinkSelector = 'a[data-user-id], a[href^="heybox://"], a[href*="/open_inapp/#heybox://"]';
    const commentBodySelector = '.link-comment :is(.comment-item__content, .children-item__comment-content)';

    function markPureCy(body) {
        const text = body.textContent.trim();
        const pure = /^(cy|插眼)$/i.test(text) || (!text && body.classList.contains('cy'));
        body.toggleAttribute('data-xhr-pure-cy', pure && !body.querySelector('img, svg, a, video, audio, iframe, button'));
    }

    function webLinkFor(anchor) {
        const id = value => /^[1-9]\d*$/.test(String(value ?? ''));
        if (id(anchor.dataset.userId)) return '/app/user/profile/' + anchor.dataset.userId;
        let href = anchor.getAttribute('href') || '';
        if (!href.startsWith('heybox://')) {
            let wrapper;
            try { wrapper = new URL(href, anchor.ownerDocument.baseURI); } catch { return null; }
            if (wrapper.protocol !== 'https:' || !/(^|\.)xiaoheihe\.cn$/.test(wrapper.hostname) ||
                !wrapper.pathname.endsWith('/open_inapp/') || !wrapper.hash.startsWith('#heybox://')) return null;
            href = wrapper.hash.slice(1);
        }
        let payload = href.slice('heybox://'.length);
        for (let i = 0; i <= 2; i++) {
            try {
                const data = JSON.parse(payload);
                if (!data || typeof data !== 'object') return null;
                if (data.protocol_type === 'openGameDetail') {
                    const type = data.game_type || 'pc';
                    return /^[a-z0-9_-]+$/i.test(type) && id(data.app_id)
                        ? '/app/topic/game/' + type + '/' + data.app_id : null;
                }
                const linkId = data.link?.linkid ?? data.linkid;
                return id(linkId) ? '/app/bbs/link/' + linkId : null;
            } catch {
                if (!payload.includes('%')) return null;
                try { payload = decodeURIComponent(payload); } catch { return null; }
            }
        }
        return null;
    }

    function jumpToComments() {
        const comments = document.querySelector('#page-bbs-link .link-comment, .hb-bbs-link .link-comment');
        comments?.scrollIntoView({ block: 'start' });
        return comments;
    }

    function bindDetailDocument() {
        const controller = new AbortController();
        const options = { capture: true, signal: controller.signal };
        const allowedVideos = new WeakMap();
        const mediaSource = video => video.getAttribute('src') || video.querySelector('source[src]')?.getAttribute('src') || video.currentSrc || null;
        function rememberPlay(event) {
            if (!event.isTrusted || event.button > 0) return;
            if (event.type === 'keydown' && ![' ', 'Enter', 'k', 'K', 'MediaPlayPause'].includes(event.key)) return;
            const target = event.target;
            const control = target.closest?.('video, .vjs-play-control, .vjs-big-play-button, .vjs-poster');
            const focusedPlayer = event.type === 'keydown' && target.matches?.('.video-js');
            if (!control && !focusedPlayer) return;
            const video = control?.matches('video') ? control : target.closest('.video-js')?.querySelector('video');
            if (video) allowedVideos.set(video, mediaSource(video));
        }
        function blockAutoplay(video) {
            if (!video.matches?.('video')) return;
            video.removeAttribute('autoplay');
            if (video.paused) return;
            const selected = allowedVideos.get(video);
            const source = mediaSource(video);
            if (selected === null) {
                // A first click may precede the player assigning its source.
                allowedVideos.set(video, source);
            } else if (selected !== source) {
                allowedVideos.delete(video);
                video.pause();
            }
        }
        for (const name of ['pointerdown', 'keydown', 'click']) document.addEventListener(name, rememberPlay, options);
        document.addEventListener('play', event => blockAutoplay(event.target), options);
        window.addEventListener('click', event => {
            const link = event.target.closest?.('a[data-xhr-web-link]');
            if (!link || link.getAttribute('href') !== link.dataset.xhrWebLink) return;
            event.stopPropagation();
            followSiteLink(event, link);
        }, options);
        return { controller, blockAutoplay };
    }

    // The site's image/text renderer keeps paragraph breaks as literal newlines.
    function formatImageTextParagraphs(content) {
        for (const node of [...content.childNodes]) {
            if (node.nodeType !== Node.TEXT_NODE) continue;
            const parts = node.data.split(/(\r?\n(?:[ \t]*\r?\n)+)/);
            if (parts.length === 1) continue;
            const fragment = document.createDocumentFragment();
            parts.forEach((part, index) => {
                if (index % 2 === 0) fragment.append(part);
                else {
                    const gap = document.createElement('span');
                    gap.className = 'xhr-paragraph-gap';
                    gap.textContent = part;
                    fragment.append(gap);
                }
            });
            node.replaceWith(fragment);
        }
    }

    function updateDetail(root = document) {
        detailBinding ??= bindDetailDocument();
        function visit(selector, apply) {
            if (root.matches?.(selector)) apply(root);
            root.querySelectorAll(selector).forEach(apply);
        }
        visit('.image-text__content', formatImageTextParagraphs);
        visit('video', detailBinding.blockAutoplay);
        visit(detailLinkSelector, anchor => {
            if (!anchor.closest('.post__content, .image-text__content, .link-comment, .bbs-video__content-wrapper')) return;
            const path = webLinkFor(anchor);
            if (path && anchor.getAttribute('href') !== path) {
                anchor.setAttribute('href', path);
                anchor.dataset.xhrWebLink = path;
            }
        });
        if (hidePureCy) visit(commentBodySelector, markPureCy);
        const header = document.querySelector('#page-bbs-link .page-header--right');
        if (header && !header.querySelector('[data-xhr-jump]')) {
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset.xhrJump = '';
            button.textContent = '看评论';
            button.addEventListener('click', jumpToComments);
            header.prepend(button);
        }
    }

    GM_addStyle(`
        html[data-xhr-page="messages"] #app #page-message-center {
            max-width:1232px;
            .message-center__main { max-width:none; }
            .message-center__aside { width:clamp(230px, 24vw, 310px); }
            .message-chat__content { max-width:min(76%, 54ch); }
        }
        @media (max-width:720px) {
            html[data-xhr-page="messages"] #app #page-message-center {
                .message-center__main { flex-direction:column; }
                .message-center__aside { display:grid; grid-template-columns:auto 1fr; width:100%; overflow:visible; }
                .message-center__aside-title { position:static; height:auto; padding:10px 12px; align-self:center; }
                .message-center__aside-title::after { content:none; }
                .message-center__search-box { position:static; padding:6px 12px 6px 0; }
                .message-center__conversation-list { grid-column:1 / -1; display:flex; gap:4px; min-width:0; overflow-x:auto; padding:0 8px 4px; }
                .message-center__conversation-list .message-list-item { flex:0 0 auto; width:auto; max-width:11rem; padding:4px 8px; }
                .message-center__conversation-list :is(.message-list-item__time, .message-list-item__text) { display:none; }
                .message-center__content { min-height:0; }
            }
        }
        html[data-xhr-dark][data-xhr-page="messages"] #app #page-message-center {
            .message-center__main, .message-center__aside-title, .message-center__search-box, .message-home__tabs,
            .message-content-header, .scroll-list__top-btn, .hb-cpt__loading.circle { background-color:var(--xhr-surface); color:var(--xhr-text); }
            .hb-loading-spinner { background-color:var(--xhr-surface) !important; }
            .message-center__search, .message-content-preview, .message-chat__content, .message-notify-item__card,
            .message-discount__card, :is(.message-list-item, .comment-message-item, .follow-message-item):hover { background-color:var(--xhr-raised); }
            .message-content-preview.message-type-1 .message-content-preview__post { background-color:var(--xhr-surface); }
            .message-list-item.active { background-color:#424242; }
            .message-center__search input, .message-list-item__title, .comment-message-item__username, .follow-message-item__username,
            .message-notify-item__title, .message-discount__desc, .slide-tab__tab-item.active { color:var(--xhr-text); }
            .message-chat__content, .comment-message-item__text, .message-content-preview__reply-text,
            .message-content-preview__text, .message-notify-item__sender-name { color:var(--xhr-body); }
            .message-center__search input::placeholder, .message-center__search .hb-icon, .message-list-item__time, .message-list-item__text,
            .comment-message-item__time, .follow-message-item__desc, .message-content-preview__username, .message-chat__loading,
            .message-notify-item__time, .message-notify-item__desc, .message-notify-item__footer, .message-discount__time,
            .hb-empty_desc, .scroll-list__no-more-desc, .slide-tab__tab-item:not(.active) { color:var(--xhr-muted); }
            .message-center__divider, .message-content-header::after, .message-home__tabs.underline::after, .message-notify-item__footer::before,
            .comment-message-item + .comment-message-item::before, .follow-message-item + .follow-message-item::before,
            .message-stranger__item + .message-stranger__item::before { background-color:var(--xhr-line); }
            .message-center__aside-title::after, .slide-tab-tab__bar { background-color:var(--xhr-text); }
            .message-center__search:focus-within { outline:1px solid var(--xhr-muted); }
        }
    `);

    function leaveDetail() {
        detailBinding?.controller.abort();
        detailBinding = null;
        document.querySelector('[data-xhr-jump]')?.remove();
    }

    GM_addStyle(`
        html[data-xhr-page="post"][data-xhr-hide-side] #page-bbs-link.layout-normal {
            max-width:1200px; margin-inline:auto;
        }
        #page-bbs-link, #post-static {
            --xhr-prose-width:960px;
            --xhr-media-height:min(56dvh, 440px);
        }
        #page-bbs-link > .content > .list { min-width:0; }
        #page-bbs-link.layout-normal > .content > .list > .hb-bbs-link:has(> .hb-cpt__scroll-list + .hb-bbs-link__reply-target) {
            display:flex; flex-direction:column; min-height:inherit;
            > .hb-cpt__scroll-list {
                flex:1 0 auto;
                &:has(> .hb-empty) { display:flex; flex-direction:column; }
                > .hb-empty { margin-block:auto; }
            }
        }
        #page-bbs-link .hb-bbs-link__content { container-type:inline-size; }
        /* The site scrolls these pages on the document, with a 52px sticky post toolbar. */
        #page-bbs-link.layout-normal .hb-bbs-link > .hb-cpt-page-header + .hb-cpt__scroll-list {
            --xhr-post-toolbar-bottom:calc(var(--xhr-post-header-top, 80px) + 52px);
        }
        #page-bbs-link.layout-normal .hb-bbs-link > .hb-cpt-page-header + .hb-cpt__scroll-list .comment__comment-header {
            top:var(--xhr-post-toolbar-bottom);
        }
        @media (max-width:460px) {
            html:not([data-xhr-compact-header]) #page-bbs-link.layout-normal .hb-bbs-link > .hb-cpt-page-header:has(+ .hb-cpt__scroll-list) { top:80px; }
        }
        #page-bbs-link :is(.post__container, .image-text__container, .hb-bbs__video),
        #post-static {
            box-sizing:border-box; width:100%; max-width:var(--xhr-prose-width); margin-inline:auto;
        }
        #page-bbs-link :is(.post__container, .image-text__container, .hb-bbs__video), #post-static {
            padding-inline:clamp(12px, 2.1vw, 24px);
        }
        #page-bbs-link :is(.image-text__content, .post__content, .bbs-video__content-wrapper), #post-static {
            font:400 15px/1.55 system-ui, "Microsoft YaHei", sans-serif; color:#303942;
            word-break:normal; overflow-wrap:anywhere;
        }
        #page-bbs-link .link-section-title, #post-static h1 {
            min-height:0; font:650 20px/1.45 system-ui, "Microsoft YaHei", sans-serif; color:#19232a;
        }
        #page-bbs-link .hb-article { white-space:normal; }
        #page-bbs-link .hb-article :is(.text, .line), #post-static p {
            margin-block:7px 0; font:inherit; color:inherit; word-break:normal; overflow-wrap:anywhere;
        }
        #page-bbs-link .hb-article .text { white-space:pre-wrap; }
        #page-bbs-link .hb-article :is(.main-title, .sub-title), #post-static :is(h2, h3) {
            margin-block:15px 5px; font-size:17px; font-weight:650; line-height:1.5; word-break:normal;
        }
        #page-bbs-link .hb-article .sub-title, #post-static h3 { font-size:16px; }
        #page-bbs-link .hb-article :is(.order-line, .unorder-line) { margin-block:6px; padding-inline-start:1.65em; line-height:inherit; }
        #page-bbs-link .hb-article .line .text { margin-block:2px; }
        #page-bbs-link .hb-article .blockquote { margin:10px 0; padding:2px 12px; border-left:3px solid #d2dedb; color:#516269; }
        #page-bbs-link .hb-article .img-desc, #post-static figcaption {
            margin:5px 0 10px; font-size:12px; line-height:1.5; color:#646f77; text-align:center;
        }
        #page-bbs-link .post__header-image { padding-bottom:0; }
        #page-bbs-link .post_header-image-item {
            position:static; display:block; width:auto; height:auto; max-width:100%; max-height:min(34dvh, 260px); margin-inline:auto;
        }
        #page-bbs-link .image-text__header-image .header-image__container { max-height:min(33dvh, 280px); }
        #page-bbs-link .header-image__item-image { max-width:100%; max-height:100%; }
        #page-bbs-link .image-text__content br + br { display:block; content:""; margin-top:7px; }
        #page-bbs-link .image-text__content br + br + br { display:none; }
        #page-bbs-link .image-text__content .xhr-paragraph-gap { display:block; height:7px; white-space:normal; }
        @container (min-width:840px) {
            #page-bbs-link .hb-bbs-image-text:has(> .image-text__header-image) {
                display:grid; grid-template-columns:minmax(0, .44fr) minmax(0, 1fr);
                align-items:start; gap:clamp(20px, 2vw, 32px); padding:8px 8px 18px;
            }
            #page-bbs-link .hb-bbs-image-text > .image-text__header-image {
                position:sticky; top:calc(var(--xhr-post-toolbar-bottom, 0px) + 8px); min-width:0;
            }
            #page-bbs-link .image-text__header-image .header-image__container { max-height:var(--xhr-media-height); }
            #page-bbs-link .image-text__header-image + .image-text__container {
                min-width:0; padding:0; margin:0;
            }
        }
        #page-bbs-link .hb-bbs-link__container { scroll-padding-block-end:64px; }
        #page-bbs-link .hb-article .img-media {
            display:grid; place-items:center; max-height:var(--xhr-media-height); margin:10px auto 0;
        }
        /* ArticleKit assigns pixel heights to both the wrapper and the photo. Keep its lazy placeholder until loaded. */
        #page-bbs-link .hb-article .img-media:has(> .img-item:not(.is-hidden)) { height:auto !important; min-height:0 !important; }
        #page-bbs-link .hb-article .img-item, #post-static :is(figure, p) > img:only-child {
            display:block; width:auto !important; height:auto !important; max-width:100%; max-height:var(--xhr-media-height);
            margin-inline:auto; object-fit:contain;
        }
        #page-bbs-link .bbs-video__video-container { aspect-ratio:16/9; padding:0; max-width:min(100%, 96dvh); margin-inline:auto; }
        #page-bbs-link .link-comment { scroll-margin-top:calc(var(--xhr-post-toolbar-bottom, 72px) + 8px); }
        #page-bbs-link .comment-item__content { font-size:14px; line-height:1.55; word-break:normal; overflow-wrap:anywhere; }
        #page-bbs-link .children-item__comment-content { font-size:13px; line-height:1.55; }
        #page-bbs-link .hb-bbs-link__reply-target {
            box-sizing:border-box; width:100%; margin-block-start:8px;
            background-color:var(--xhr-raised, #f5f6f7); border-top:1px solid var(--xhr-line, #cdd2d7);
            box-shadow:0 -3px 9px rgb(0 0 0 / 9%);
        }
        #page-bbs-link .hb-bbs-link__reply-target > .link-reply { background-color:inherit; }
        #page-bbs-link .hb-bbs-link__reply-target > .link-reply::before { content:none; }
        #page-bbs-link .link-reply__input-wrapper { background-color:var(--xhr-canvas, white); }
        #page-bbs-link .link-reply__input-wrapper:focus-within { outline:1px solid var(--xhr-muted, #66727c); }
        @media (max-width:460px) {
            #page-bbs-link .hb-bbs-link__reply-target { container-type:inline-size; padding-inline:0; }
            /* The native composer is fixed to the viewport on phones. Size it to the post column. */
            #page-bbs-link .hb-bbs-link__reply-target > .link-reply { left:auto; width:100cqi; }
        }
        html[data-xhr-hide-cy] #page-bbs-link .link-comment {
            .comment-children-item:has(.children-item__comment-content[data-xhr-pure-cy]),
            .link-comment__comment-item:has(.comment-item__content[data-xhr-pure-cy]):not(:has(
                .comment-item__image-wrapper, .comment-children__load-all,
                .children-item__comment-content:not([data-xhr-pure-cy])
            )) { display:none !important; }
        }
        #page-bbs-link .page-header--right:has(> [data-xhr-jump]) {
            display:inline-flex; align-items:center; gap:12px; width:auto; flex:none;
        }
        #page-bbs-link [data-xhr-jump] {
            min-height:30px; padding:3px 10px; border:0; border-radius:6px;
            font:500 13px/1.4 system-ui, sans-serif; white-space:nowrap; cursor:pointer;
            color:#47515a; background:#f2f4f5;
        }
        #page-bbs-link [data-xhr-jump]:hover { color:#151b20; background:#e8ecef; }
        #page-bbs-link [data-xhr-jump]:focus-visible { outline:2px solid #2876b6; outline-offset:2px; }
    `);

    GM_addStyle(`
        html[data-xhr-page="creator"] :is(#page-creator-content-management, #page-creator-content-management-detail) {
            box-sizing:border-box; width:calc(100% - 24px);
            > .content > .list { min-width:0; }
            @media (max-width:600px) {
                .creator-content-item__image { width:76px; height:52px; }
                .creator-content-item__data-wrapper { flex-wrap:wrap; gap:6px 10px; }
                .creator-content-item__data-wrapper .creator-content-item__data-item { margin-left:0; }
                .content-detail__section .content-detail__interaction-data-item { width:calc(50% - 12px); }
            }
        }
        html[data-xhr-page="creator"][data-xhr-hide-side] .layout-normal > .content > .cpt-right-side { display:none; }
        html[data-xhr-page="creator"][data-xhr-dark] :is(#page-creator-content-management, #page-creator-content-management-detail) {
            > .content > .list, .creator-content-management__header, .creator-content-management__tabs,
            .hb-cpt__slide-tab, .content-detail__content-wrapper, .page-header__container-bg, .hb-cpt__loading.circle,
            .right-side-default :is(.qr-section, .app-link-item) { background-color:var(--xhr-surface); }
            .hb-loading-spinner { background-color:var(--xhr-surface) !important; }
            .hb-cpt__pagination--left { background:linear-gradient(to right,var(--xhr-surface),transparent); }
            .hb-cpt__pagination--right { background:linear-gradient(to left,var(--xhr-surface),transparent); }
            .creator-content-management__header, .creator-content-item__title, .slide-tab__tab-item.active, .page-header__back-btn,
            .content-detail__title, .content-detail__section-header, .data-indicator__data,
            .com-chart .nav, .right-side-default :is(.title, .app-link-item span) { color:var(--xhr-text); }
            .slide-tab__tab-item, .sorter, .creator-content-item__type, .creator-content-item__create_at,
            .creator-content-item__data-item, .creator-content-item__operation-item:not(.danger:hover), .scroll-list__no-more-desc,
            .data-indicator__title, .com-chart .selection .text, .right-side-default :is(.subtitle, .footer-info span, .footer-link, .copyright-text, .report-text) { color:var(--xhr-muted); }
            .creator-content-management__tabs::after, .content-management-home__content + .content-management-home__content::after {
                background-color:var(--xhr-line);
            }
            .slide-tab-tab__bar { background-color:var(--xhr-text); }
            .content-management-home__content:hover, .sorter:hover, .page-header__back-btn, .creator__data-indicator,
            .creator-content-item__operation-item:hover, .creator__data-indicator.forbid-click:hover { background-color:var(--xhr-raised); }
            .creator-content-item__operation-item:hover, .creator__data-indicator { box-shadow:0 0 0 1px var(--xhr-line); }
            .creator__data-indicator:hover, .creator__data-indicator.active { background-color:#424242; }
            .content-detail__content-wrapper, .content-detail__section { border-color:var(--xhr-line); }
            .highcharts-background, .highcharts-tooltip-box { fill:var(--xhr-surface); }
            .highcharts-axis-labels text, .highcharts-tooltip text { fill:var(--xhr-body) !important; }
            .highcharts-grid-line, .highcharts-axis-line { stroke:var(--xhr-line); }
        }
    `);

    const commentHash = '#xhr-comments';
    GM_addStyle(`
        html[data-xhr-dark] {
            --xhr-surface:#202428; --xhr-raised:#2b3035; --xhr-line:#383f45;
            --xhr-text:#e3e8ec; --xhr-body:#cfd7dd; --xhr-muted:#a6b1ba; --xhr-link:#a8cbef;
            --hb-general-color-bg-1:var(--xhr-line); --hb-general-color-bg-2:var(--xhr-raised);
            --hb-general-color-bg-3:var(--xhr-canvas); --hb-general-color-bg-4:var(--xhr-surface);
            --hb-general-color-text-1:var(--xhr-text); --hb-general-color-text-2:var(--xhr-body);
            --hb-general-color-text-3:var(--xhr-muted); --hb-general-color-text-4:var(--xhr-muted);
            --hb-general-color-text-5:var(--xhr-link); --hb-general-color-stroke-1:var(--xhr-line);
            --el-bg-color:var(--xhr-surface); --el-bg-color-overlay:var(--xhr-raised);
            --el-fill-color-blank:var(--xhr-raised); --el-fill-color-light:var(--xhr-raised);
            --el-text-color-primary:var(--xhr-text); --el-text-color-regular:var(--xhr-body);
            --el-text-color-secondary:var(--xhr-muted); --el-text-color-placeholder:var(--xhr-muted);
            --el-border-color:var(--xhr-line); --el-border-color-light:var(--xhr-line);
            color:var(--xhr-text);

            body { color:var(--xhr-text); }
            #app > .nav {
                --nav-background:var(--xhr-surface); --nav-logo-color:var(--xhr-text);
                --nav-link-color:var(--xhr-muted); --nav-link-hover-color:var(--xhr-text);
                --nav-link-active-color:var(--xhr-text); --nav-user-arrow-color:var(--xhr-muted);
                --nav-user-name-color:var(--xhr-text); --nav-user-divider-color:var(--xhr-line);
                --nav-user-bg:var(--xhr-raised); --nav-user-bg-hover:#424242;
            }

            :is(#xhr-board-nav, #xhr-page-tools) { background:var(--xhr-surface); color:var(--xhr-text); border-color:var(--xhr-line); }
            #xhr-board-nav :is(.xhr-board-head, .xhr-pinned-boards, .xhr-board-items),
            #xhr-page-tools button + button { border-color:var(--xhr-line); }
            #xhr-board-nav :is(.xhr-pins-head strong, .xhr-category-icon, .xhr-pins-head button, p), #xhr-page-tools button {
                color:var(--xhr-muted);
            }
            #xhr-board-nav :is(.xhr-board-icon, .xhr-board-picker), #xhr-pins-settings input[type="search"] {
                background:var(--xhr-raised); color:var(--xhr-text); border-color:var(--xhr-line);
            }
            #xhr-pins-settings .xhr-pins-choices { color:var(--xhr-body); }
            #xhr-pins-settings input[type="checkbox"] { accent-color:#c8c8c8; }
            #xhr-board-list :is(a, summary, button):hover, #xhr-page-tools button:hover {
                background:#2e2e2e; color:var(--xhr-text);
            }
            #xhr-board-list a[aria-current="page"], #xhr-board-list a[aria-current="page"]:hover {
                background:#424242; color:#f1f1f1; font-weight:650;
            }
            #xhr-board-list [aria-current="page"] .xhr-category-icon { color:inherit; }
            :is(#xhr-board-nav, #xhr-page-tools) :focus-visible, #page-bbs-link [data-xhr-jump]:focus-visible {
                outline:2px solid #d6dbe0; outline-offset:-2px;
            }

            :is(#page-bbs-community, #page-topic-link)::before, :is(#page-bbs-community, #page-topic-link)::after {
                background-color:var(--xhr-canvas);
            }
            :is(#page-bbs-link, #page-user-profile, #page-creator-content-management, #page-creator-content-management-detail) > [data-mask-frame] {
                > :is([data-mask="top-bg"], [data-mask="bottom-bg"]) { background-color:var(--xhr-canvas) !important; }
                > :is([data-mask="top-edge"], [data-mask="bottom-edge"]) { background-color:var(--xhr-surface) !important; }
            }
            :is(#page-user-profile, #page-creator-content-management, #page-creator-content-management-detail) .scroll-list__top-btn {
                background-color:var(--xhr-raised); color:var(--xhr-muted);
            }
            #page-bbs-community .list::before, #page-bbs-community .list::after, #page-topic-link .topic-link__main::after,
            #page-topic-link .topic-link__list:has(.hb-cpt__loading):not(:has(.topic-link__item)) {
                background-color:var(--xhr-surface);
            }
            :is(#page-bbs-community, #page-topic-link, #page-bbs-link) {
                .list, .hb-bbs-home, .bbs-home__content-list, .topic-link__panel, .topic-link__header, .topic-link__filter-row,
                .hb-cpt-page-header, .page-header__container-bg, .hb-cpt__slide-tab, .hb-cpt-slide-tab__function,
                .hb-cpt__loading.circle, .link-comment, .comment__comment-header,
                .hb-bbs-link__header, .link-reply__emoji-box,
                .bbs-community-hot-topic, .bbs-link__related-recommend, .topic-aside__topic-indicator,
                .topic__aside-miniprogram, .right-side-default :is(.qr-section, .app-link-item) {
                    color:var(--xhr-text); background-color:var(--xhr-surface);
                }
                .bbs-content__forward-wrapper, .bbs-content__imgs-wrapper, .bbs-new-style-bottom__sub-rich, .image-text__games,
                .page-header__back-btn:not(.trans), .header-image__container, .header-image__container .swiper-slide,
                .link-comment__comment-children, .comment-children-item, .link-reply input,
                .emoji-box__module-container, .aside-miniprogram__item, [data-xhr-jump] {
                    background-color:var(--xhr-raised); color:var(--xhr-body);
                }
                .hb-bbs-home__feed-splitline::after, .hb-bbs-home__splitline::after, .topic-link__splitline::after,
                .hb-bbs-post::after, .hb-bbs-image-text::after, .hb-bbs__video::after,
                .link-comment__comment-item + .link-comment__comment-item:not(:hover)::before,
                .comment-children__load-all::before, .link-comment .hb-cpt__slide-tab.underline::after {
                    background-color:var(--xhr-line);
                }
                /* The site's 1px comment divider becomes a full-row overlay on hover. */
                .link-comment__comment-item:hover::before, .comment-children-item:hover::after {
                    background-color:rgba(255,255,255,.035);
                }
                .bbs-content__title, .link-section-title, .link-user__username, .page-header__username,
                .page-header__share-btn, .slide-tab__tab-item.active, .hot-topic__header, .hot-topic-item__name,
                .link-item__title, .related-recommend__container--header, .aside-miniprogram__header,
                .aside-miniprogram__item--name, .right-side-default :is(.title, .app-link-item span),
                .info-box__username, .bbs-home__topic-name {
                    color:var(--xhr-text);
                }
                .bbs-content__content, .image-text__content, .post__content, .bbs-video__content-wrapper,
                .comment-item__content, .children-item__comment-content, .link-reply__input, .hb-article .text {
                    color:var(--xhr-body);
                }
                .link-reply__editor .hb-editor, .link-reply__editor .hb-editor p {
                    color:var(--xhr-text); caret-color:currentColor;
                }
                .link-section-link-data, .user-info__line-2, .info-box__line-2, .list-content__username,
                .bbs-new-style-bottom__actions, .bbs-new-style-bottom__feedback, .bbs-new-style-bottom__user-name,
                .list-cotent__operation-btn, .xhr-comment-count, .slide-tab__tab-item:not(.active),
                .topic-link__sorter, .link-item__desc, .hot-topic-item__hot, .right-side-default .subtitle,
                .children-item__other-info, .children-item__reply-to, .comment-children__load-all, .link-reply__placeholder, .link-comment__target--comment,
                .link-reply__operation-desc, .hb-article :is(.blockquote, .img-desc), .like-box:not(.active), .unlike-box:not(.active) {
                    color:var(--xhr-muted);
                }
                /* Feed badges and pending loaders receive their original light palette as inline styles. */
                .bbs-new-style-bottom__rich-stack, .bbs-new-style-bottom__rich-block.is-clickable, .hb-cpt__content-tag, .hb-cpt__image--default {
                    background-color:var(--xhr-raised) !important;
                }
                span.bbs-new-style-bottom__rich-node, .hb-cpt__content-tag .content-tag-text { color:var(--xhr-body) !important; }
                .hb-loading-spinner { background-color:var(--xhr-surface) !important; }
                .page-header__user-info .page-header__username, .hb-bbs-link__header .page-header__share-btn,
                .link-section-title .section-title__content, .link-reply__operation-item.active .hb-icon { color:var(--xhr-text) !important; }
                .search__hot-rank .hot-rank__tab-item:not(.active) { color:var(--xhr-muted); }
                .search__hot-rank .hot-rank__tab-item.active { color:var(--xhr-text); }
                .children-item__comment-creator, :is(.link-comment, .hb-article, .image-text__content) a { color:var(--xhr-link); }
                .link-reply__input-wrapper::after, .hb-article .blockquote, .hb-bbs-link__reply-target { border-color:var(--xhr-line); }
                [data-xhr-jump]:hover { background-color:#383c40; }
                .slide-tab-tab__bar, .swiper-pagination-bullet-active { background-color:var(--xhr-text); }
                .el-input__wrapper { background-color:var(--xhr-raised); }
                .el-input__wrapper input { color:var(--xhr-text); }
                .el-input__wrapper input::placeholder, .link-reply__input::placeholder { color:var(--xhr-muted); }
            }
            ${CARD_SELECTOR}:has(> .xhr-comment-count) { --xhr-ink:var(--xhr-text); border-color:var(--xhr-line); }
            #post-static, #post-static h1 { color:var(--xhr-text); }
            #post-static figcaption { color:var(--xhr-muted); }

            /* Account and search overlays may be mounted outside the page's content column. */
            :is(.search__pull-list, .search-history, .nav-user-popover, .el-popper.search-input-popper,
                .hb-cpt__popover-menu, .hb-cpt__alert) { background-color:var(--xhr-surface); color:var(--xhr-text); }
            :is(.search__pull-list, .search-history, .search-input-popper, .nav-user-popover, .hb-cpt__popover-menu, .hb-cpt__alert) {
                :is(.search-pull__section-title, .search-history__item, .search-pull__found-item, .suggestion__item-name,
                    .hot-rank__list-item-game-name, .item-text, .nav-user-popover-name, .nav-user-popover-item,
                    .hb-cpt__alert-title, .hb-cpt__popover-menu-item.plain) { color:var(--xhr-text) !important; }
                .search-pull__history-item, .search-history__item::before { background-color:var(--xhr-raised); color:var(--xhr-text); }
                :is(.suggestion__item, .search-pull__history-item, .hot-rank__list-item,
                    .nav-user-popover-item, .hb-cpt__popover-menu-item):hover { background-color:#383c40; }
                .nav-user-popover-divider, .suggestion__item + .suggestion__item::after { background-color:var(--xhr-line); }
            }
        }
    `);
    GM_addStyle(`
        html[data-xhr-page="profile"] #page-user-profile {
            .list { min-width:0; }
            .name-box .detail-info { max-width:min(315px, calc(100vw - 122px)); }
        }
        html[data-xhr-page="profile"][data-xhr-hide-side] #page-user-profile {
            max-width:960px;
            > .content > .cpt-right-side { display:none; }
        }
        html[data-xhr-page="profile"][data-xhr-dark] #app #page-user-profile {
            .user-profile-wrapper {
                background:var(--xhr-surface); border-color:var(--xhr-line);
            }
            .list, .page-header__container-bg, .tab-list--wrapper, .qr-section, .app-link-item {
                color:var(--xhr-text); background-color:var(--xhr-surface);
            }
            .page-header__back-btn, .link-tab-list, .detail-info, .detail-info::after,
            .forbid-info, .bbs-content__forward-wrapper {
                background-color:var(--xhr-raised); color:var(--xhr-text);
            }
            .name-box .name, .main-info, .bbs-info-item .value, .list-content__username,
            .bbs-content__title, .article-title, .tab-item.active, .qr-text .title, .app-link-item span {
                color:var(--xhr-text);
            }
            .bbs-content__content, .forbid-info p { color:var(--xhr-body); }
            .info-box .desc, .sub-info, .bbs-info-item, .thumbs-up-box, .tab-item,
            .content-list__bottom-line--modify, .content-list__comment, .content-list__like,
            .bottom-line .left, .bottom-line .comment :is(span, i), .operation-btn, .list-cotent__operation-btn,
            .qr-text .subtitle, .footer-info :is(a, span) { color:var(--xhr-muted); }
            .list-content__forward-user { color:var(--xhr-link); }
            .hb-cpt__article-list-content .operation-btn:hover::after { background-color:var(--xhr-raised); }
            .tab-active-block { background-color:#424242; }
            .user-profile-moment-item::after, .user-profile-article-item::after {
                height:1px; background-color:var(--xhr-line);
            }
            .hb-loading-spinner, .hb-cpt__image--default { background-color:var(--xhr-surface) !important; }
        }
    `);
    let pageType = '';
    let currentPath;
    let pendingComments = false;
    let showSidebar = GM_getValue('showRecommendationSidebar', false);
    let hidePureCy = GM_getValue('hidePureCy', false);
    const appearanceLabels = { site:'原站', dark:'深色', system:'跟随系统' };
    let appearance = GM_getValue('appearance', 'site');
    if (!Object.hasOwn(appearanceLabels, appearance)) appearance = 'site';
    const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

    function applyAppearance() {
        const dark = appearance === 'dark' || (appearance === 'system' && systemDark.matches);
        document.documentElement?.toggleAttribute('data-xhr-dark', Boolean(pageType && dark));
    }

    systemDark.addEventListener('change', applyAppearance);

    function applySidebarPreference() {
        document.documentElement?.toggleAttribute('data-xhr-hide-side', !showSidebar);
    }

    GM_addStyle(`
        #xhr-reader-settings {
            position:fixed; inset:0; margin:auto; box-sizing:border-box; width:min(360px,calc(100vw - 24px));
            max-height:calc(100dvh - 24px); overflow:auto; overscroll-behavior:contain; padding:20px;
            border:1px solid var(--xhr-line,#d6dbdf); border-radius:14px; box-shadow:0 12px 48px #0003;
            background:var(--xhr-surface,#fff); color:var(--xhr-text,#20252a);
            font:14px/1.5 system-ui,sans-serif; text-align:start;
            &::backdrop { background:rgb(0 0 0 / 36%); }
            header { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:16px; }
            h2 { margin:0; color:inherit; font:650 18px/1.4 system-ui,sans-serif; }
            button { width:30px; height:30px; padding:0; border:0; border-radius:6px; color:var(--xhr-muted,#52606b);
                background:transparent; font:22px/1 system-ui,sans-serif; cursor:pointer; }
            button:hover { background:var(--xhr-raised,#edf0f2); }
            fieldset { min-width:0; margin:0 0 12px; padding:0 0 18px; border:0; border-bottom:1px solid var(--xhr-line,#e1e5e8); }
            legend { margin:0 0 8px; padding:0; font-weight:600; }
            .xhr-appearance { display:flex; gap:2px; padding:3px; border-radius:8px; background:var(--xhr-canvas,#eff1f3); }
            .xhr-appearance label { position:relative; flex:1; min-width:0; text-align:center; cursor:pointer; }
            .xhr-appearance input { position:absolute; inset:0; z-index:1; width:100%; height:100%; margin:0; opacity:0; cursor:pointer; }
            .xhr-appearance span { display:block; padding:5px 0; border:1px solid transparent; border-radius:6px; }
            .xhr-appearance input:checked + span { border-color:var(--xhr-line,#cbd1d5); background:var(--xhr-raised,#fff); font-weight:650; }
            .xhr-switch-row { display:flex; align-items:center; justify-content:space-between; min-height:44px; gap:14px; cursor:pointer; }
            input[role=switch] { appearance:none; flex:none; box-sizing:border-box; width:36px; height:22px; margin:0;
                padding:2px; border:1px solid transparent; border-radius:99px; background:#747c83; cursor:pointer; }
            input[role=switch]::before { content:''; display:block; width:16px; height:16px; border-radius:50%; background:white; }
            input[role=switch]:checked { background:#467d32; }
            input[role=switch]:checked::before { transform:translateX(14px); }
            button:focus-visible, input[role=switch]:focus-visible, .xhr-appearance input:focus-visible + span {
                outline:2px solid var(--xhr-link,#246b9c); outline-offset:2px;
            }
            @media (forced-colors:active) {
                input[role=switch] { appearance:auto; }
                input[role=switch]::before { content:none; }
                .xhr-appearance input:checked + span { border-color:Highlight; }
            }
        }
    `);

    GM_registerMenuCommand('阅读设置', () => {
        if (document.querySelector('#xhr-reader-settings[open]')) return;
        const dialog = document.createElement('dialog');
        dialog.id = 'xhr-reader-settings';
        dialog.setAttribute('aria-labelledby', 'xhr-settings-title');
        dialog.innerHTML = `<header><h2 id="xhr-settings-title">阅读设置</h2>
            <button type="button" aria-label="关闭" autofocus>×</button></header>
            <fieldset><legend>阅读外观</legend><div class="xhr-appearance">` +
            Object.entries(appearanceLabels).map(([mode, label]) =>
                `<label><input type="radio" name="xhr-appearance" value="${mode}"><span>${label}</span></label>`).join('') +
            '</div></fieldset>';
        dialog.querySelector(`input[value="${appearance}"]`).checked = true;
        dialog.querySelector('fieldset').onchange = event => {
            const mode = event.target.value;
            if (!Object.hasOwn(appearanceLabels, mode)) return;
            appearance = mode;
            GM_setValue('appearance', mode);
            applyAppearance();
        };

        function addSwitch(text, key, checked, apply) {
            const row = document.createElement('label');
            row.className = 'xhr-switch-row';
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.setAttribute('role', 'switch');
            input.checked = checked;
            input.onchange = () => {
                GM_setValue(key, input.checked);
                apply(input.checked);
            };
            row.append(text, input);
            dialog.append(row);
        }
        addSwitch('显示推荐右栏', 'showRecommendationSidebar', showSidebar, enabled => {
            showSidebar = enabled;
            applySidebarPreference();
        });
        addSwitch('精简顶栏', 'compactHeader', compactHeader, enabled => {
            compactHeader = enabled;
            document.documentElement.toggleAttribute('data-xhr-compact-header', isReaderPage() && enabled);
            mountPageTools();
        });
        addSwitch('隐藏纯插眼评论', 'hidePureCy', hidePureCy, enabled => {
            hidePureCy = enabled;
            if (pageType === 'post') {
                document.documentElement.toggleAttribute('data-xhr-hide-cy', enabled);
                if (enabled) document.querySelectorAll(commentBodySelector).forEach(markPureCy);
                observePage();
            }
        });
        dialog.querySelector('button').onclick = () => dialog.close();
        dialog.addEventListener('close', () => dialog.remove(), {once:true});
        (document.body || document.documentElement).append(dialog);
        dialog.showModal();
    });

    function isFeedPage() {
        return pageType === 'list' || pageType === 'board';
    }

    function isReaderPage() {
        return isFeedPage() || pageType === 'post';
    }

    function observePage() {
        const options = { childList: true, subtree: true };
        if (isFeedPage()) Object.assign(options, { attributeFilter: ['href'], characterData: true });
        if (pageType === 'post' && hidePureCy) Object.assign(options, { attributeFilter: ['class'], characterData: true });
        observer.observe(document, options);
    }

    GM_registerMenuCommand('查看本页运行状态', () => {
        const pageName = { list:'社区列表', board:'板块帖子', post:'帖子详情', profile:'个人主页', creator:'创作者中心', messages:'消息中心' }[pageType] || '其他页面';
        const lines = [`小黑盒 · 看帖 ${GM_info.script.version}`, `当前页面：${pageName}`];
        if (pageType) {
            if (pageType !== 'messages') {
                const side = document.querySelector('.layout-normal > .content > .cpt-right-side, #page-bbs-community > .content > .cpt-right-side, #page-topic-link > .topic-link__content > .cpt-right-side, #page-bbs-link > .content > .cpt-right-side');
                lines.push('推荐右栏：' + (side ? (side.getBoundingClientRect().width ? '可见' : '已收起') : '未找到'));
            }
            lines.push('网站顶栏：' + (isReaderPage() && compactHeader ? '精简' : '完整'));
            const effective = document.documentElement.hasAttribute('data-xhr-dark') ? '深色' : '原站';
            lines.push('阅读外观：' + appearanceLabels[appearance] + (appearance === 'system' ? '（' + effective + '）' : ''));
        }
        window.alert(lines.join('\n'));
    });

    function applyToTree(root) {
        if (pageType === 'post') {
            updateDetail(root);
        } else if (isFeedPage()) {
            const parentCard = root.closest?.(CARD_SELECTOR);
            if (parentCard) decorateCard(parentCard);
            else root.querySelectorAll(CARD_SELECTOR).forEach(decorateCard);
        }
    }

    let startupStyleInstalled = false;
    function syncRoute() {
        if (!document.documentElement || currentPath === location.pathname) return false;
        const firstRoute = currentPath === undefined;
        const isReload = firstRoute && !document.wasDiscarded && performance.getEntriesByType('navigation')[0]?.type === 'reload';
        cancelFeedResume?.();
        hiddenFeedPosition = null;
        observer.disconnect();
        const fromBoard = pageType === 'board';
        if (pageType === 'post') leaveDetail();
        currentPath = location.pathname;
        if (/^\/(?:app\/)?bbs\/home\/?$/.test(currentPath)) pageType = 'list';
        else if (/^\/app\/topic\/link\/[1-9]\d*\/?$/.test(currentPath)) pageType = 'board';
        else if (/^\/(?:app\/bbs|bbs\/app)\/link\/\d+\/?$/.test(currentPath)) pageType = 'post';
        else if (/^\/(?:app\/)?user\/profile\/\d+\/?$/.test(currentPath)) pageType = 'profile';
        else if (/^\/(?:app\/)?creator\/content_management(?:\/home|\/detail\/\d+)?\/?$/.test(currentPath)) pageType = 'creator';
        else if (/^\/(?:app\/)?message(?:\/home(?:\/(?:comment|award|follow|at))?|\/(?:notify|chat)\/[^/]+|\/stranger|\/discount)?\/?$/.test(currentPath)) pageType = 'messages';
        else pageType = '';
        if (fromBoard && pageType === 'board' && currentNav) {
            const picker = currentNav.querySelector('.xhr-board-picker');
            if (picker.getAttribute('aria-expanded') === 'true') {
                picker.setAttribute('aria-expanded', 'false');
                if (currentNav.contains(document.activeElement)) picker.focus({preventScroll:true});
            }
            selectCurrentBoard(currentNav);
        } else {
            currentNav?.remove();
            currentNav = syncHomeBoards = null;
        }
        if (pageType) {
            document.documentElement.dataset.xhrPage = pageType;
            // At document-start the root can be missing; register as soon as it exists, before the first paint.
            if (!startupStyleInstalled) {
                GM_addStyle(`
                    html[data-xhr-dark] {
                        --xhr-canvas:#171a1d; color-scheme:dark; background-color:var(--xhr-canvas);
                    }
                    html[data-xhr-dark] body, html[data-xhr-dark] #app { background-color:var(--xhr-canvas); }
                    html[data-xhr-page] #app > .website-loading { background:var(--xhr-canvas, #f7f8f9); }
                `);
                startupStyleInstalled = true;
            }
        } else delete document.documentElement.dataset.xhrPage;
        applyAppearance();
        pendingComments = pageType === 'post' && location.hash === commentHash && !isReload;
        if (firstRoute && isFeedPage() && document.wasDiscarded) {
            try {
                hiddenFeedPosition = JSON.parse(sessionStorage.getItem(feedPositionKey));
                sessionStorage.removeItem(feedPositionKey);
            } catch { /* Storage may be unavailable. */ }
            if (!document.hidden) resumeFeed(hiddenFeedPosition);
        }
        if (isReaderPage() && isReload) keepRefreshAtTop();
        document.documentElement.toggleAttribute('data-xhr-hide-cy', pageType === 'post' && hidePureCy);
        applySidebarPreference();
        document.documentElement.toggleAttribute('data-xhr-compact-header', isReaderPage() && compactHeader);
        if (isReaderPage()) mountPageTools();
        else pageTools?.remove();
        mountBoardNav();
        applyToTree(document);
        if (isReaderPage()) observePage();
        return true;
    }

    function finishCommentJump() {
        if (!pendingComments || document.readyState === 'loading') return;
        const comments = jumpToComments();
        if (!comments) return;
        pendingComments = false;
        if (document.readyState === 'complete') return;

        // Recheck once after initial images load, unless the reader has taken over.
        const address = location.href;
        const controller = new AbortController();
        for (const name of ['wheel', 'pointerdown', 'keydown', 'touchstart']) {
            window.addEventListener(name, () => controller.abort(), { capture:true, passive:true, signal:controller.signal });
        }
        window.addEventListener('load', () => {
            controller.abort();
            if (!comments.isConnected || location.href !== address) return;
            const box = comments.getBoundingClientRect();
            if (box.top >= innerHeight || box.bottom <= 0) comments.scrollIntoView({ block:'start' });
        }, { signal:controller.signal });
    }

    function onNavigation() {
        syncRoute();
        finishCommentJump();
    }

    function plainClick(event) {
        return !event.defaultPrevented && event.button === 0 &&
            !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
    }

    function siteApp() {
        // Tampermonkey may run in a different JS world from the site's Vue app.
        const site = typeof unsafeWindow === 'undefined' ? window : unsafeWindow;
        return site.document.getElementById('app');
    }

    function completeSearchGallery(image) {
        function findImage(node) {
            if (!node || (node.el?.nodeType === 1 && !node.el.contains(image))) return;
            if (node.component) {
                if (node.el === image && node.component.props?.useViewer) return node.component;
                return findImage(node.component.subTree);
            }
            if (Array.isArray(node.children)) {
                for (const child of node.children) {
                    const match = findImage(child);
                    if (match) return match;
                }
            }
        }

        try {
            // The site passes only the visible tiles to the viewer. Keep the thumbnail layout intact.
            const component = findImage(siteApp()?._vnode);
            const props = component?.props;
            const images = component?.parent?.props?.link?.imgs;
            if (!Array.isArray(images) || !Array.isArray(props?.imgs) || images.length <= props.imgs.length) return;
            if (props.imgs.every((tile, i) => tile?.src === images[i]) &&
                images.every(url => typeof url === 'string' && siteImageURL(url))) props.imgs = images;
        } catch { /* Leave the native click handler in charge if the component changes. */ }
    }

    let navigationAttempt = 0;
    function useSiteRouter(url) {
        const attempt = ++navigationAttempt;
        const from = location.href;
        if (url.origin !== location.origin) return false;
        const path = url.pathname + url.search + url.hash;
        try {
            const router = siteApp()?.__vue_app__?.config?.globalProperties?.$router;
            if (typeof router?.push !== 'function' || !router.resolve(path).matched.length) return false;
            Promise.resolve(router.push(path)).then(onNavigation, () => {
                if (attempt === navigationAttempt && location.href === from) location.assign(url.href);
            });
            return true;
        } catch {
            return false;
        }
    }

    function followSiteLink(event, link) {
        if (!plainClick(event) || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
        if (useSiteRouter(new URL(link.href))) event.preventDefault();
    }

    document.addEventListener('click', event => {
        if (!plainClick(event)) return;
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (!isFeedPage()) {
            const image = target.closest('#page-bbs-list .bbs-content__imgs-wrapper > .bbs-content__image');
            if (image) completeSearchGallery(image);
            return;
        }
        const board = target.closest('#xhr-board-nav a[href]');
        if (board) {
            followSiteLink(event, board);
            return;
        }
        // A native link or button may start a newer site navigation of its own.
        if (target.closest('a, button')) navigationAttempt++;
    }, true);

    const observer = new MutationObserver(records => {
        if (!syncRoute() && pageType) {
            if (!pageTools?.isConnected || !pageTools.parentElement.matches(toolsHostSelector())) mountPageTools();
            if (isFeedPage() && !currentNav?.isConnected) mountBoardNav();
            const changedCards = new Set();
            for (const record of records) {
                const element = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
                if (pageType === 'post' && element?.matches('.image-text__content')) formatImageTextParagraphs(element);
                if (syncHomeBoards && (element?.closest('.bbs-home__topic-list-wrapper') ||
                    [...record.addedNodes].some(n => n.nodeType === 1 && (n.matches('.bbs-home__topic-list-wrapper') || n.querySelector('.bbs-home__topic-list-wrapper'))))) {
                    syncHomeBoards();
                }
                if (pageType === 'post' && hidePureCy) {
                    const body = element?.closest(commentBodySelector);
                    if (body?.isConnected) markPureCy(body);
                }
                if (isFeedPage()) {
                    const card = element?.closest(CARD_SELECTOR);
                    if (card) {
                        if (card.isConnected) changedCards.add(card);
                        continue;
                    }
                }
                for (const node of record.addedNodes) {
                    if (node.nodeType === Node.ELEMENT_NODE && node.isConnected) applyToTree(node);
                }
            }
            changedCards.forEach(decorateCard);
        }
        finishCommentJump();
    });
    if (!document.documentElement) observer.observe(document, { childList: true });
    document.addEventListener('DOMContentLoaded', finishCommentJump, { once: true });
    window.addEventListener('urlchange', onNavigation);
    window.addEventListener('popstate', () => {
        navigationAttempt++;
        onNavigation();
    });
    window.addEventListener('hashchange', () => {
        pendingComments = pageType === 'post' && location.hash === commentHash;
        onNavigation();
    });
    onNavigation();
})();

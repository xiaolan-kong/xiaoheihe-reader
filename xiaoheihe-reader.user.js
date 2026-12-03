// ==UserScript==
// @name         小黑盒 · 看帖
// @namespace    https://github.com/xiaolan-kong/xiaoheihe-reader
// @version      0.4.0
// @description  在板块间切换并浏览帖子，收起推荐右栏，直达原帖与评论。
// @match        https://www.xiaoheihe.cn/*
// @match        https://xiaoheihe.cn/*
// @run-at       document-start
// @noframes
// @grant        GM_addStyle
// @grant        GM_info
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        window.onurlchange
// ==/UserScript==

(() => {
    'use strict';

    const directoryURL = 'https://api.xiaoheihe.cn/bbs/app/topic/categories';
    const directoryKey = 'xhr-public-boards-v1';
    let directoryRequest, currentNav, syncHomeBoards;

    function publicBoardGroups(categories) {
        if (!Array.isArray(categories)) return [];
        return categories.flatMap(group => {
            if (typeof group?.name !== 'string' || !Array.isArray(group.children)) return [];
            const topics = new Map();
            for (const item of group.children) {
                if (!/^[1-9]\d*$/.test(item?.topic_id) || item.valid === 0 || typeof item.name !== 'string') continue;
                const name = item.name.trim();
                if (name) topics.set(String(item.topic_id), {topic_id:String(item.topic_id), name});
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

    function mountBoardNav() {
        if (!isFeedPage()) return;
        const host = document.querySelector(pageType === 'board' ? '#page-topic-link > .topic-link__content' : '#page-bbs-community > .content');
        if (!host || currentNav?.parentElement === host) return;
        const nav = document.createElement('nav');
        nav.id = 'xhr-board-nav';
        nav.setAttribute('aria-label', '社区板块');
        nav.innerHTML = `<div class="xhr-board-head"><strong>社区板块</strong>
            <button type="button" class="xhr-board-picker" aria-label="选择板块" aria-controls="xhr-board-list" aria-expanded="false">板块 ▾</button>
            <div class="xhr-board-tools"></div></div>
            <div id="xhr-board-list"><a href="/app/bbs/home">推荐首页</a></div>`;
        mountBoardTools(nav.querySelector('.xhr-board-tools'));
        const list = nav.querySelector('#xhr-board-list'), picker = nav.querySelector('.xhr-board-picker');
        function revealCurrentBoard() {
            const active = list.querySelector('.xhr-board-items [aria-current="page"]');
            const scroller = active?.parentElement;
            if (scroller?.clientHeight) scroller.scrollTop += Math.max(0, active.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom + 8);
        }
        picker.onclick = () => {
            const opening = picker.getAttribute('aria-expanded') !== 'true';
            picker.setAttribute('aria-expanded', String(opening));
            if (opening) revealCurrentBoard();
        };
        nav.addEventListener('keydown', e => {
            if (e.key === 'Escape' && picker.getAttribute('aria-expanded') === 'true') {
                picker.setAttribute('aria-expanded', 'false');
                picker.focus();
            }
        });
        const currentID = pageType === 'board' ? location.pathname.split('/').filter(Boolean).at(-1) : '';
        if (!currentID) list.firstElementChild.setAttribute('aria-current', 'page');
        syncHomeBoards = null;
        currentNav = nav;
        host.prepend(nav);
        directoryRequest ??= getBoardDirectory().catch(() => []);
        directoryRequest.then(groups => {
            if (!groups.length) directoryRequest = undefined;
            if (!nav.isConnected || nav !== currentNav) return;
            const selectedGroup = groups.find(group => group.name !== '推荐' && group.children.some(t => t.topic_id === currentID))
                || groups.find(group => group.children.some(t => t.topic_id === currentID));
            for (const group of groups) {
                const section = document.createElement('details');
                section.name = 'xhr-board-category';
                section.open = group === (selectedGroup || groups[0]);
                const title = document.createElement('summary');
                title.textContent = group.name;
                const items = document.createElement('div');
                items.className = 'xhr-board-items';
                section.append(title, items);
                for (const topic of group.children) {
                    const link = document.createElement('a');
                    link.href = '/app/topic/link/' + topic.topic_id;
                    link.textContent = topic.name;
                    if (group === selectedGroup && topic.topic_id === currentID) {
                        link.setAttribute('aria-current', 'page');
                        picker.textContent = topic.name + ' ▾';
                    }
                    items.append(link);
                }
                list.append(section);
            }
            if (groups.length) {
                nav.dataset.directory = 'ready';
                if (!currentID) {
                    const ids = new Map(groups.flatMap(group => group.children.map(topic => [topic.name, topic.topic_id])));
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
                            list.firstElementChild.after(native);
                            native.open = true;
                        }
                        const summary = document.createElement('summary');
                        summary.textContent = '首页板块';
                        const items = document.createElement('div');
                        items.className = 'xhr-board-items';
                        native.replaceChildren(summary, items);
                        for (const name of new Set(names.filter(Boolean))) {
                            const id = ids.get(name);
                            const option = document.createElement(id ? 'a' : 'button');
                            option.textContent = name;
                            if (id) option.href = '/app/topic/link/' + id;
                            else {
                                option.type = 'button';
                                option.onclick = () => [...(host.querySelectorAll('.bbs-home__topic-item'))].find(el => el.textContent.trim() === name)?.click();
                            }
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
            if (selectedGroup) requestAnimationFrame(revealCurrentBoard);
        });
    }

    GM_addStyle(`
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
        #xhr-board-nav .xhr-board-head { flex:none; display:grid; gap:8px; padding:0 2px 10px; border-bottom:1px solid #e8edef; }
        #xhr-board-nav .xhr-board-head strong { font-weight:650; font-size:15px; }
        #xhr-board-nav .xhr-board-picker { display:none; }
        #xhr-board-list { overflow-y:auto; min-height:0; margin-top:6px; scrollbar-width:thin; }
        #xhr-board-list :is(a, summary, button) {
            display:block; box-sizing:border-box; width:100%; padding:5px 8px; border:0; border-radius:4px;
            font:inherit; text-decoration:none; text-align:left; color:inherit; background:transparent; cursor:pointer;
        }
        #xhr-board-list summary { display:list-item; list-style-position:inside; font-weight:600; }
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

    function mountBoardTools(slot) {
        if (slot.querySelector('button')) return;
        const refresh = document.createElement('button');
        refresh.type = 'button';
        refresh.textContent = '刷新';
        refresh.title = '重新加载当前板块';
        refresh.addEventListener('click', () => location.reload());

        const top = document.createElement('button');
        top.type = 'button';
        top.textContent = '回到顶部';
        top.addEventListener('click', () => {
            const page = slot.closest('#page-bbs-community, #page-topic-link');
            const feed = page?.querySelector('.bbs-home__content-item, .topic-link__item')
                || page?.querySelector('.bbs-home__content-list, .topic-link__list');
            // 首页和板块页的滚动容器不同，只复位帖子列表及其祖先。
            for (let node = feed; node; node = node.parentElement) {
                if (node.scrollTop) node.scrollTo({ top:0, behavior:'instant' });
            }
            if (!feed) window.scrollTo({ top:0, behavior:'instant' });
        });
        slot.append(refresh, top);
    }

    const CARD_SELECTOR = ':is(.bbs-home__content-item, .topic-link__item)';
    const cardLink = ':scope > a.hb-cpt__bbs-list-content[href]';

    GM_addStyle(`
        #xhr-board-nav .xhr-board-tools {
            display:flex; align-items:center; gap:6px;
        }
        #xhr-board-nav .xhr-board-tools button {
            border:1px solid #d9e0e2; border-radius:6px; background:#fff; color:#38494c;
            padding:4px 10px; min-height:30px; cursor:pointer; white-space:nowrap;
            font:500 13px/1.4 system-ui, "Microsoft YaHei", sans-serif;
        }
        #xhr-board-nav .xhr-board-tools button:hover { color:#185c52; background:#edf5f2; }
        #xhr-board-nav .xhr-board-tools button:focus-visible { outline:2px solid #30796c; outline-offset:2px; }
        html[data-xhr-page="list"][data-xhr-hide-side] #page-bbs-community > .content > .cpt-right-side,
        html[data-xhr-page="post"][data-xhr-hide-side] #page-bbs-link > .content > .cpt-right-side {
            display: none !important;
        }
        html[data-xhr-page="list"][data-xhr-hide-side] #page-bbs-community > .content > .list {
            max-width: none;
            min-width: 0;
        }
        html[data-xhr-page="post"][data-xhr-hide-side] #page-bbs-link.layout-normal {
            max-width: 820px;
            margin-inline: auto;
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
        html[data-xhr-page] ${CARD_SELECTOR}:has(> .xhr-card-actions) {
            --xhr-cover: clamp(108px, 16cqi, 156px);
            --xhr-ink: #20282f;
            display: grid;
            grid-template-columns: auto minmax(0, 1fr) auto;
            margin: 0; padding: 15px 12px 12px;
            border-bottom: 1px solid #e9edef;
            font-family: system-ui, "Microsoft YaHei", sans-serif;
        }
        html[data-xhr-page] ${CARD_SELECTOR}:has(> .xhr-card-actions)::after { content: none; }
        ${CARD_SELECTOR}:has(> .xhr-card-actions) > .hb-cpt__bbs-list-content {
            grid-area: 1 / 1 / 8 / -1;
            display: grid; grid-template: subgrid / subgrid; align-items: start;
            min-width: 0; padding: 0; color: var(--xhr-ink);
        }
        ${CARD_SELECTOR}:has(> .xhr-card-actions) > .hb-cpt__bbs-list-content > * {
            grid-column: 1 / 3; min-width: 0;
        }
        ${CARD_SELECTOR}:has(> .xhr-card-actions) > .hb-cpt__bbs-list-content {
            > .bbs-list-content__header { grid-row: 1; margin-bottom: 5px; }
            > .bbs-content__game-card { grid-row: 2; }
            > .bbs-content__title {
                grid-row: 3; margin: 0;
                color: var(--xhr-ink); font-size: 17px; font-weight: 650; line-height: 1.45;
                white-space: normal; overflow-wrap: anywhere;
            }
            > .bbs-content__content {
                grid-row: 4; margin: 2px 0 0;
                display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
                overflow: hidden; color: #56616b; font-size: 14px; line-height: 1.55;
            }
            &:not(:has(> .bbs-content__title)) > .bbs-content__content {
                color: var(--xhr-ink); font-size: 16px;
            }
            > :is(.bbs-content__imgs-wrapper, .bbs-content__video_wrapper) {
                grid-area: 1 / 3 / 5 / 4; align-self: center;
                width: var(--xhr-cover) !important; height: auto !important; aspect-ratio: 8 / 5;
                margin: 0 0 0 18px; overflow: hidden; border-radius: 7px;
            }
            > .bbs-content__imgs-wrapper {
                display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column;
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
                grid-area: 4 / 1 / 5 / -1; width: min(100%, 246px) !important;
                aspect-ratio: 2 / 1; margin: 0;
            }
            &:has(> .bbs-content__imgs-wrapper) > .bbs-content__video_wrapper { grid-row: 5; }
            > .bbs-content__forward-wrapper { grid-area: 6 / 1 / 7 / -1; margin: 4px 0; }
            > .bbs-new-style-bottom {
                grid-area: 7 / 2 / 8 / -1; align-self: center; margin: 8px 0 0 12px;
                .bbs-new-style-bottom__actions:has(> .bbs-new-style-bottom__like) { order: -1; margin-inline-end: 8px; }
            }
        }
        .xhr-card-actions {
            grid-area: 7 / 1 / 8 / 2; z-index: 1; align-self: center;
            margin-top: 8px;
            min-height: 26px; padding: 2px 7px; border: 0; border-radius: 4px;
            color: #52616b; background: transparent; cursor: pointer;
            font: 500 12px/1.4 system-ui, "Microsoft YaHei", sans-serif; white-space: nowrap;
        }
        .xhr-card-actions:hover { color: #173d38; background: #dcece6; }
        .xhr-card-actions:focus-visible { outline: 2px solid #30796c; outline-offset: 1px; }
        @container (max-width: 520px) {
            html[data-xhr-page] ${CARD_SELECTOR}:has(> .xhr-card-actions) {
                --xhr-cover: 82px; padding: 12px 2px 10px;
            }
            ${CARD_SELECTOR}:has(> .xhr-card-actions) > .hb-cpt__bbs-list-content > :is(.bbs-content__imgs-wrapper, .bbs-content__video_wrapper) {
                margin-inline-start: 10px;
            }
        }
        html[data-xhr-page] ${CARD_SELECTOR}[data-xhr-comments] :is(.bbs-new-style-bottom__comment, .content-list__comment) {
            display: none;
        }
        html[data-xhr-page] ${CARD_SELECTOR}[data-xhr-comments] .bbs-new-style-bottom__like { margin-inline-start: 0; }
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
        let commentButton = card.querySelector(':scope > .xhr-card-actions');
        if (!getPostUrl(link?.getAttribute('href'))) {
            commentButton?.remove();
            card.removeAttribute('data-xhr-comments');
            for (const gallery of card.querySelectorAll('[data-xhr-extra]')) gallery.removeAttribute('data-xhr-extra');
            return;
        }
        if (!commentButton) {
            commentButton = document.createElement('button');
            commentButton.type = 'button';
            commentButton.className = 'xhr-card-actions';
            commentButton.dataset.xhrAction = 'comments';
            card.append(commentButton);
        }
        const countText = link.querySelector('.bbs-new-style-bottom__comment, .content-list__comment')?.textContent.trim();
        const count = countText?.match(/^[\d,.]+[万千wWkK]?\+?$/)?.[0];
        const label = count ? '评论 ' + count : '评论';
        if (commentButton.textContent !== label) commentButton.textContent = label;
        card.toggleAttribute('data-xhr-comments', !!count);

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
            if (link && link.getAttribute('href') === link.dataset.xhrWebLink) event.stopPropagation();
        }, options);
        return { controller, blockAutoplay };
    }

    function updateDetail(root = document) {
        detailBinding ??= bindDetailDocument();
        function visit(selector, apply) {
            if (root.matches?.(selector)) apply(root);
            root.querySelectorAll(selector).forEach(apply);
        }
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

    function leaveDetail() {
        detailBinding?.controller.abort();
        detailBinding = null;
        document.querySelector('[data-xhr-jump]')?.remove();
    }

    GM_addStyle(`
        #page-bbs-link :is(.image-text__content, .post__content), #post-static {
            font-family:system-ui, "Microsoft YaHei", sans-serif;
            font-size:16px; line-height:1.8; color:#252b31;
            word-break:normal; overflow-wrap:anywhere;
        }
        #page-bbs-link .link-section-title {
            font-size:clamp(20px, 2vw, 24px); line-height:1.4; font-weight:650;
        }
        html[data-xhr-page="post"][data-xhr-hide-side] #page-bbs-link :is(.image-text__container, .post__container) {
            box-sizing:border-box; max-width:48rem; margin-inline:auto; padding-inline:clamp(12px, 3vw, 28px);
        }
        #page-bbs-link .link-comment { scroll-margin-top: 5rem; }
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

    const commentHash = '#xhr-comments';
    let pageType = '';
    let currentPath;
    let pendingComments = false;
    let showSidebar = GM_getValue('showRecommendationSidebar', false);
    let hidePureCy = GM_getValue('hidePureCy', false);

    function applySidebarPreference() {
        document.documentElement?.toggleAttribute('data-xhr-hide-side', !showSidebar);
    }

    GM_registerMenuCommand('显示 / 隐藏推荐右栏', () => {
        showSidebar = !showSidebar;
        GM_setValue('showRecommendationSidebar', showSidebar);
        applySidebarPreference();
    });

    GM_registerMenuCommand('显示 / 隐藏纯插眼评论', () => {
        hidePureCy = !hidePureCy;
        GM_setValue('hidePureCy', hidePureCy);
        if (pageType === 'post') {
            document.documentElement.toggleAttribute('data-xhr-hide-cy', hidePureCy);
            if (hidePureCy) document.querySelectorAll(commentBodySelector).forEach(markPureCy);
            observePage();
        }
    });

    function isFeedPage() {
        return pageType === 'list' || pageType === 'board';
    }

    function observePage() {
        const options = { childList: true, subtree: true };
        if (isFeedPage()) Object.assign(options, { attributeFilter: ['href'], characterData: true });
        if (pageType === 'post' && hidePureCy) Object.assign(options, { attributeFilter: ['class'], characterData: true });
        observer.observe(document, options);
    }

    GM_registerMenuCommand('查看本页运行状态', () => {
        const pageName = { list:'社区列表', board:'板块帖子', post:'帖子详情' }[pageType] || '其他页面';
        const lines = [`小黑盒 · 看帖 ${GM_info.script.version}`, `当前页面：${pageName}`];
        if (pageType) {
            const side = document.querySelector('#page-bbs-community > .content > .cpt-right-side, #page-topic-link > .topic-link__content > .cpt-right-side, #page-bbs-link > .content > .cpt-right-side');
            const sideState = side ? (side.getBoundingClientRect().width ? '可见' : '已收起') : '未找到';
            lines.push('推荐右栏：' + sideState);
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

    function syncRoute() {
        if (!document.documentElement || currentPath === location.pathname) return false;
        observer.disconnect();
        currentNav?.remove();
        currentNav = syncHomeBoards = null;
        if (pageType === 'post') leaveDetail();
        currentPath = location.pathname;
        if (/^\/(?:app\/)?bbs\/home\/?$/.test(currentPath)) pageType = 'list';
        else if (/^\/app\/topic\/link\/[1-9]\d*\/?$/.test(currentPath)) pageType = 'board';
        else if (/^\/(?:app\/bbs|bbs\/app)\/link\/\d+\/?$/.test(currentPath)) pageType = 'post';
        else pageType = '';
        if (pageType) document.documentElement.dataset.xhrPage = pageType;
        else delete document.documentElement.dataset.xhrPage;
        pendingComments = pageType === 'post' && location.hash === commentHash;
        document.documentElement.toggleAttribute('data-xhr-hide-cy', pageType === 'post' && hidePureCy);
        applySidebarPreference();
        mountBoardNav();
        applyToTree(document);
        if (pageType) observePage();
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

    document.addEventListener('click', event => {
        if (!isFeedPage() || event.defaultPrevented || event.button !== 0 ||
            event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (!target.closest('[data-xhr-action="comments"], .bbs-new-style-bottom__comment, .content-list__comment')) return;
        const link = target.closest(CARD_SELECTOR)?.querySelector(cardLink);
        const url = getPostUrl(link?.getAttribute('href'));
        if (!url) return;
        event.preventDefault();
        event.stopPropagation();
        url.hash = commentHash;
        location.assign(url.href);
    }, true);

    const observer = new MutationObserver(records => {
        if (!syncRoute() && pageType) {
            if (isFeedPage() && !currentNav?.isConnected) mountBoardNav();
            const changedCards = new Set();
            for (const record of records) {
                const element = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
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
    window.addEventListener('popstate', onNavigation);
    window.addEventListener('hashchange', () => {
        pendingComments = pageType === 'post' && location.hash === commentHash;
        onNavigation();
    });
    onNavigation();
})();

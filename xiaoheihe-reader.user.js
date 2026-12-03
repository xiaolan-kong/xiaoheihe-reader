// ==UserScript==
// @name         小黑盒 · 看帖
// @namespace    https://github.com/xiaolan-kong/xiaoheihe-reader
// @version      0.3.0
// @description  隐藏推荐右栏，紧凑浏览社区帖子，原位查看正文、图片和评论。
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

    const CARD_SELECTOR = '.bbs-home__content-item';
    const cardLink = ':scope > a.hb-cpt__bbs-list-content[href]';
    const thumbnailSelector = ':scope > .bbs-content__imgs-wrapper > .bbs-content__image';

    GM_addStyle(`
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
        html[data-xhr-page="list"] .bbs-home__content-list { container-type: inline-size; }
        html[data-xhr-page="list"] .bbs-home__content-item:has(> .xhr-card-actions) {
            --xhr-cover: clamp(108px, 16cqi, 156px);
            --xhr-ink: #20282f;
            display: grid;
            grid-template-columns: auto minmax(0, 1fr) auto;
            margin: 0; padding: 15px 12px 12px;
            border-bottom: 1px solid #e9edef;
            font-family: system-ui, "Microsoft YaHei", sans-serif;
        }
        html[data-xhr-page="list"] .bbs-home__content-item:has(> .xhr-card-actions)::after { content: none; }
        .bbs-home__content-item:has(> .xhr-card-actions) > .hb-cpt__bbs-list-content {
            grid-area: 1 / 1 / 8 / -1;
            display: grid; grid-template: subgrid / subgrid; align-items: start;
            min-width: 0; padding: 0; color: var(--xhr-ink);
        }
        .bbs-home__content-item:has(> .xhr-card-actions) > .hb-cpt__bbs-list-content > * {
            grid-column: 1 / 3; min-width: 0;
        }
        .bbs-home__content-item:has(> .xhr-card-actions) > .hb-cpt__bbs-list-content {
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
                gap: 2px; background: #eff2f4;
            }
            > .bbs-content__imgs-wrapper:has(> .bbs-content__image:nth-child(3)) {
                grid-template: repeat(2, minmax(0, 1fr)) / minmax(0, 1.65fr) minmax(0, 1fr);
                > .bbs-content__image:first-child { grid-row: span 2; }
            }
            > .bbs-content__imgs-wrapper > .bbs-content__image {
                position: relative !important; inset: auto !important;
                width: 100% !important; height: 100% !important; min-width: 0; min-height: 0;
                box-shadow: none; border-radius: 0; overflow: hidden; cursor: zoom-in; pointer-events: auto;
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
            display: flex; align-items: center; gap: 5px; margin-top: 8px;
        }
        .xhr-card-actions button {
            min-height: 26px; padding: 2px 7px; border: 0; border-radius: 4px;
            color: #52616b; background: transparent; cursor: pointer;
            font: 500 12px/1.4 system-ui, "Microsoft YaHei", sans-serif; white-space: nowrap;
        }
        .xhr-card-actions [data-xhr-action="preview"] { color: #2c605b; background: #edf5f2; }
        .xhr-card-actions button:hover { color: #173d38; background: #dcece6; }
        .xhr-card-actions button:focus-visible { outline: 2px solid #30796c; outline-offset: 1px; }
        @container (max-width: 520px) {
            html[data-xhr-page="list"] .bbs-home__content-item:has(> .xhr-card-actions) {
                --xhr-cover: 82px; padding: 12px 2px 10px;
            }
            .bbs-home__content-item:has(> .xhr-card-actions) > .hb-cpt__bbs-list-content > :is(.bbs-content__imgs-wrapper, .bbs-content__video_wrapper) {
                margin-inline-start: 10px;
            }
        }
        html[data-xhr-page="list"] .bbs-home__content-item[data-xhr-comments] :is(.bbs-new-style-bottom__comment, .content-list__comment) {
            display: none;
        }
        html[data-xhr-page="list"] .bbs-home__content-item[data-xhr-comments] .bbs-new-style-bottom__like { margin-inline-start: 0; }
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

    function readCard(card) {
        const link = card.querySelector(cardLink);
        const summary = link?.querySelector(':scope > .bbs-content__content')?.textContent.trim() || '';
        const images = [];
        for (const image of link?.querySelectorAll(thumbnailSelector + ' img') || []) {
            const src = image.currentSrc || image.getAttribute('src');
            if (!src) continue;
            try {
                const url = new URL(src, location.href);
                if (/^https?:$/.test(url.protocol)) images.push(url.href);
            } catch { /* A lazy image may not yet have a usable URL. */ }
        }
        return {
            url: getPostUrl(link?.getAttribute('href')),
            title: link?.querySelector(':scope > .bbs-content__title')?.textContent.trim() || summary.slice(0, 60) || '帖子',
            summary,
            images,
        };
    }

    function decorateCard(card) {
        const link = card.querySelector(cardLink);
        let actions = card.querySelector(':scope > .xhr-card-actions');
        if (!getPostUrl(link?.getAttribute('href'))) {
            actions?.remove();
            card.removeAttribute('data-xhr-comments');
            for (const gallery of card.querySelectorAll('[data-xhr-extra]')) gallery.removeAttribute('data-xhr-extra');
            return;
        }
        if (!actions) {
            actions = document.createElement('div');
            actions.className = 'xhr-card-actions';
            for (const [action, label] of [['preview', '预览'], ['comments', '评论']]) {
                const button = document.createElement('button');
                button.type = 'button';
                button.dataset.xhrAction = action;
                button.textContent = label;
                actions.append(button);
            }
            card.append(actions);
        }
        const countText = link.querySelector('.bbs-new-style-bottom__comment, .content-list__comment')?.textContent.trim();
        const count = countText?.match(/^[\d,.]+[万千wWkK]?\+?$/)?.[0];
        const commentButton = actions.querySelector('[data-xhr-action="comments"]');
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

    const articleTypography = `
        #page-bbs-link :is(.image-text__content, .post__content), #post-static {
            font-family:system-ui, "Microsoft YaHei", sans-serif;
            font-size:16px; line-height:1.8; color:#252b31;
            word-break:normal; overflow-wrap:anywhere;
        }
        #page-bbs-link .link-section-title {
            font-size:clamp(20px, 2vw, 24px); line-height:1.4; font-weight:650;
        }
    `;

    GM_addStyle(`
        #xhr-preview { box-sizing:border-box; padding:0; border:1px solid #d8dde1; border-radius:14px;
            color:#20262b; background:#fff; font-family:system-ui, "Microsoft YaHei", sans-serif;
            width:min(820px, calc(100vw - 32px)); max-width:100vw; height:min(880px, 92dvh);
            max-height:100dvh; overscroll-behavior:contain; box-shadow:0 18px 80px #15232d38; }
        #xhr-preview[open] { display:flex; flex-direction:column; }
        html:has(#xhr-preview[open]), body:has(> #xhr-preview[open]) {
            overflow:hidden !important; overscroll-behavior:none !important; }
        #xhr-preview::backdrop { background:rgb(22 30 36 / 52%); }
        #xhr-preview [hidden] { display:none !important; }
        #xhr-preview .xhr-bar { flex:none; display:flex; align-items:center; gap:6px;
            padding:12px clamp(14px, 3vw, 28px); border-bottom:1px solid #e6e9eb; }
        #xhr-preview h2 { flex:1; min-width:0; margin:0 8px 0 0; font-size:16px;
            line-height:1.45; font-weight:650; overflow-wrap:anywhere; }
        #xhr-preview :is(button,a) { box-sizing:border-box; display:inline-flex; align-items:center;
            justify-content:center; min-height:32px; padding:4px 10px; border:0; border-radius:6px;
            font:500 13px/1.4 system-ui, sans-serif; white-space:nowrap; text-decoration:none;
            color:#47515a; background:#f2f4f5; cursor:pointer; }
        #xhr-preview :is(button,a):hover { color:#151b20; background:#e8ecef; }
        #xhr-preview [data-close] { color:#fff; background:#263038; }
        #xhr-preview [data-close]:hover { color:#fff; background:#414d57; }
        #xhr-preview :is(button,a):focus-visible { outline:2px solid #2876b6; outline-offset:2px; }
        @media (max-width:600px) {
            #xhr-preview { width:calc(100vw - 12px); height:95dvh; border-radius:10px; }
            #xhr-preview .xhr-bar { flex-wrap:wrap; padding:10px 12px; }
            #xhr-preview h2 { flex-basis:100%; margin:0; }
        }
        #xhr-preview button:disabled { opacity:.45; cursor:default; }
        #xhr-preview .xhr-body { position:relative; flex:1; min-height:0; overflow:auto; overscroll-behavior:contain; }
        #xhr-preview .xhr-note { max-width:45rem; margin:auto; padding:20px clamp(16px, 4vw, 36px);
            font-size:16px; line-height:1.8; white-space:pre-wrap; overflow-wrap:anywhere; }
        #xhr-preview .xhr-note small { display:block; font-size:13px; color:#57636e; }
        #xhr-preview iframe { width:100%; height:100%; display:block; border:0; }
        #xhr-preview iframe[data-loading] { position:absolute; inset:0; visibility:hidden; }
        #xhr-preview .xhr-gallery { flex:1; min-height:0; display:flex; flex-direction:column; background:#17191c; }
        #xhr-preview .xhr-gallery img { flex:1; min-height:0; width:100%; object-fit:contain; }
        #xhr-preview .xhr-gallery footer { display:flex; align-items:center; justify-content:center; gap:12px;
            padding:10px; color:#fff; }
        #xhr-preview .xhr-gallery button { color:#202428; }
    `);

    let activePreview = null;

    function closePreview() {
        if (activePreview) activePreview.close();
    }

    function openPreview(cardData, opener, options = {}) {
        closePreview();
        const { title, summary } = cardData;
        const url = getPostUrl(cardData.url);
        if (!url) return;
        if (options.postStep) opener.scrollIntoView({ block:'nearest', behavior:'instant' });

        const dialog = document.createElement('dialog');
        dialog.id = 'xhr-preview';
        dialog.setAttribute('aria-labelledby', 'xhr-preview-title');
        dialog.innerHTML = `
            <header class="xhr-bar"><h2 id="xhr-preview-title"></h2>
                <button type="button" data-post-prev>上一帖</button><button type="button" data-post-next>下一帖</button>
                <button type="button" data-gallery hidden></button>
                <a target="_blank" rel="noopener noreferrer">打开原帖</a>
                <button type="button" data-close autofocus aria-label="关闭预览">关闭</button></header>
            <section class="xhr-body"><div class="xhr-note"><small role="status"></small><p></p></div></section>
            <section class="xhr-gallery" aria-label="帖子图片" hidden><img alt="">
                <footer><button type="button" data-prev>上一张</button><span aria-live="polite"></span>
                <button type="button" data-next>下一张</button></footer></section>`;
        const find = selector => dialog.querySelector(selector);
        const reader = find('.xhr-body');
        const gallery = find('.xhr-gallery');
        const toggle = find('[data-gallery]');
        const status = find('[role=status]');
        const images = [];
        const card = opener.closest(CARD_SELECTOR);
        const previousPost = find('[data-post-prev]');
        const nextPost = find('[data-post-next]');
        function adjacentPost(step) {
            if (!card?.isConnected || getPostUrl(card.querySelector(cardLink)?.getAttribute('href'))?.pathname !== url.pathname) return null;
            const sibling = step < 0 ? 'previousElementSibling' : 'nextElementSibling';
            for (let node = card[sibling]; node; node = node[sibling]) {
                if (!node.matches(CARD_SELECTOR)) continue;
                const target = getPostUrl(node.querySelector(cardLink)?.getAttribute('href'));
                if (target && target.pathname !== url.pathname) return node;
            }
            return null;
        }
        function updatePostButtons() {
            previousPost.disabled = !adjacentPost(-1);
            nextPost.disabled = !adjacentPost(1);
        }
        function switchPost(step) {
            const target = adjacentPost(step);
            const button = target?.querySelector('[data-xhr-action="preview"]');
            if (button) openPreview(readCard(target), button, { postStep:step });
        }
        previousPost.onclick = () => switchPost(-1);
        nextPost.onclick = () => switchPost(1);
        updatePostButtons();
        const listObserver = new MutationObserver(updatePostButtons);
        if (card?.parentElement) listObserver.observe(card.parentElement, { childList:true, subtree:true, attributeFilter:['href'] });
        const originalLocation = location.href;
        const scrollPositions = [];
        const openerTop = opener?.getBoundingClientRect().top;
        let listScroller;
        for (let node = opener; node; node = node.parentElement) {
            if (node.scrollTop || node.scrollLeft) scrollPositions.push([node, node.scrollLeft, node.scrollTop]);
            if (!listScroller && node.scrollHeight > node.clientHeight &&
                /^(auto|scroll|overlay)$/.test(getComputedStyle(node).overflowY)) listScroller = node;
        }
        listScroller ??= document.scrollingElement;
        let imageIndex = 0;
        let frame, observer, timer;

        function addImage(src) {
            if (!src) return -1;
            let imageUrl;
            try { imageUrl = new URL(src, url); } catch { return -1; }
            if (!['https:', 'http:'].includes(imageUrl.protocol) || imageUrl.username || imageUrl.password) return -1;
            const existing = images.indexOf(imageUrl.href);
            if (existing >= 0) return existing;
            images.push(imageUrl.href);
            return images.length - 1;
        }

        function showImage(index) {
            if (!images.length) return;
            frame?.contentDocument?.querySelectorAll('video').forEach(video => video.pause());
            imageIndex = Math.max(0, Math.min(images.length - 1, index));
            reader.hidden = true;
            gallery.hidden = false;
            const label = `${imageIndex + 1} / ${images.length}`;
            const image = find('.xhr-gallery img');
            image.alt = `帖子图片 ${label}`;
            image.src = images[imageIndex];
            find('.xhr-gallery span').textContent = label;
            find('[data-prev]').disabled = imageIndex === 0;
            find('[data-next]').disabled = imageIndex === images.length - 1;
            toggle.textContent = '看正文';
        }

        function showReader() {
            gallery.hidden = true;
            reader.hidden = false;
            toggle.textContent = `看图（${images.length}）`;
            if (!frame) loadArticle();
        }

        function fail(reason = 'unavailable') {
            if (!dialog.open) return;
            observer?.disconnect();
            clearTimeout(timer);
            if (frame?.contentDocument) leaveDetail(frame.contentDocument);
            frame?.remove();
            dialog.dataset.xhrResult = reason;
            const message = reason === 'verification'
                ? '小黑盒要求安全验证，请点“打开原帖”在原站完成。'
                : '暂未载入全文，可点“打开原帖”继续阅读。';
            status.textContent = summary ? message + '以下是帖子摘要。' : message;
            find('.xhr-note').hidden = false;
        }

        function loadArticle() {
            // 原站有些帖子只返回应用外壳，让同源页面自行渲染正文。
            frame = document.createElement('iframe');
            frame.title = '帖子正文';
            frame.allow = "autoplay 'none'";
            frame.dataset.loading = '';
            frame.addEventListener('error', () => fail());
            frame.addEventListener('load', () => {
                if (!dialog.open || !frame.isConnected) return;
                const doc = frame.contentDocument;
                if (!doc?.body || doc.location.pathname.replace(/\/$/, '') !== url.pathname.replace(/\/$/, '')) {
                    fail();
                    return;
                }
                const base = doc.createElement('base');
                base.target = '_blank';
                doc.head.prepend(base);
                const targets = '#post-static, #page-bbs-link .post__content, #page-bbs-link .hb-bbs-image-text, #page-bbs-link .hb-bbs__video';
                const verification = 'iframe[src*="/template/drag_ele.html"], iframe[title*="安全验证"]';
                const target = `:is(${targets})`;
                const parent = `:is(body, body *):has(${target}):not(${target}, ${target} *)`;
                const style = doc.createElement('style');
                style.textContent = `
                    html, body { overscroll-behavior:contain; }
                    ${parent} > :not(${target}, :has(${target})) { display:none !important; }
                    ${parent} { width:100% !important; min-width:0 !important; max-width:none !important;
                        margin:0 !important; padding:0 !important; }
                    ${target}:not(${target} *) { box-sizing:border-box; width:100% !important; max-width:48rem;
                        padding:16px clamp(12px, 4vw, 28px) 32px; margin:0 auto !important; }
                    ${target} img { max-width:100%; }
                    ${articleTypography}
                `;
                doc.head.append(style);
                function checkRoute() {
                    if (!frame.isConnected || !doc.location) return false;
                    if (doc.location.pathname.replace(/\/$/, '') === url.pathname.replace(/\/$/, '')) return true;
                    fail();
                    return false;
                }
                function updateArticle(node) {
                    const element = node.nodeType === 1 ? node : node.parentElement;
                    if (!frame.isConnected || !element) return;
                    if (element.matches(verification) || element.querySelector(verification)) {
                        fail('verification');
                        return;
                    }
                    const inside = element.closest(targets);
                    const article = inside || element.querySelector(targets);
                    if (!article) return;
                    updateDetail(inside ? element : article);
                    if (frame.hasAttribute('data-loading') && (article.textContent.trim() || article.querySelector('img, video'))) {
                        clearTimeout(timer);
                        delete frame.dataset.loading;
                        dialog.dataset.xhrResult = 'article';
                        find('.xhr-note').hidden = true;
                    }
                }
                updateDetail(doc);
                observer = new MutationObserver(records => {
                    if (!checkRoute()) return;
                    for (const record of records) {
                        if (!frame.isConnected) return;
                        if (record.type === 'attributes') {
                            if (record.target.matches(verification)) fail('verification');
                        } else {
                            for (const node of record.addedNodes) updateArticle(node);
                        }
                    }
                });
                observer.observe(doc.body, {childList:true, subtree:true, attributes:true, attributeFilter:['src','title']});
                updateArticle(doc.body);
                if (!frame.isConnected) return;
                doc.defaultView.navigation?.addEventListener('currententrychange', checkRoute);
                doc.defaultView.addEventListener('popstate', checkRoute);
                doc.addEventListener('keydown', e => {
                    if (e.key === 'Escape') { e.preventDefault(); closePreview(); }
                }, true);
                doc.addEventListener('click', e => {
                    const clicked = e.target.closest?.(`${target} img`);
                    if (clicked && !clicked.closest('a') && !clicked.classList.contains('hb-emoji')) {
                        const articleImages = doc.querySelectorAll(`${target} img:not(.hb-emoji)`);
                        for (const img of articleImages) if (img.naturalWidth >= 48) addImage(img.currentSrc || img.src);
                        const index = addImage(clicked.currentSrc || clicked.src);
                        if (index >= 0) {
                            e.preventDefault();
                            e.stopImmediatePropagation();
                            toggle.hidden = false;
                            showImage(index);
                            toggle.focus();
                        }
                    }
                }, true);
            });
            status.textContent = summary ? '正在载入全文，以下是帖子摘要。' : '正在载入帖子正文…';
            frame.src = url.href;
            timer = setTimeout(() => fail('timeout'), 20000);
            reader.append(frame);
        }

        for (const src of cardData.images) addImage(src);
        find('h2').textContent = title || '帖子预览';
        find('.xhr-note p').textContent = summary;
        find('a').href = url.href;
        toggle.hidden = images.length === 0;
        toggle.onclick = () => gallery.hidden ? showImage(imageIndex) : showReader();
        find('[data-prev]').onclick = () => showImage(imageIndex - 1);
        find('[data-next]').onclick = () => showImage(imageIndex + 1);
        find('[data-close]').onclick = closePreview;
        dialog.addEventListener('keydown', e => {
            if (gallery.hidden || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
            e.preventDefault();
            showImage(imageIndex + (e.key === 'ArrowLeft' ? -1 : 1));
        });
        dialog.addEventListener('close', () => {
            clearTimeout(timer);
            listObserver.disconnect();
            observer?.disconnect();
            if (frame?.contentDocument) leaveDetail(frame.contentDocument);
            dialog.remove();
            if (activePreview === dialog) {
                activePreview = null;
                if (opener?.isConnected) opener.focus({preventScroll:true});
                if (location.href === originalLocation) {
                    for (const [node, left, top] of scrollPositions) {
                        if (node.isConnected && (node.scrollLeft !== left || node.scrollTop !== top)) {
                            node.scrollTo({left, top, behavior:'instant'});
                        }
                    }
                    // Images above the post may have changed height while the preview was open.
                    if (opener?.isConnected && listScroller?.isConnected) {
                        const shift = opener.getBoundingClientRect().top - openerTop;
                        if (Math.abs(shift) >= 1) listScroller.scrollBy({top:shift, behavior:'instant'});
                    }
                }
            }
        }, {once:true});
        document.body.append(dialog);
        activePreview = dialog;
        dialog.showModal();
        const repeat = options.postStep > 0 ? nextPost : previousPost;
        if (options.postStep && !repeat.disabled) repeat.focus({ preventScroll:true });
        const selectedImage = addImage(options.imageSrc || cardData.images[options.imageIndex]);
        if (selectedImage >= 0) showImage(selectedImage);
        else showReader();
    }

    const detailDocuments = new WeakMap();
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

    function jumpToComments(doc = document) {
        const comments = doc.querySelector('#page-bbs-link .link-comment, .hb-bbs-link .link-comment');
        comments?.scrollIntoView({ block: 'start' });
        return comments;
    }

    function bindDetailDocument(doc) {
        const controller = new doc.defaultView.AbortController();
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
        for (const name of ['pointerdown', 'keydown', 'click']) doc.addEventListener(name, rememberPlay, options);
        doc.addEventListener('play', event => blockAutoplay(event.target), options);
        doc.defaultView.addEventListener('click', event => {
            const link = event.target.closest?.('a[data-xhr-web-link]');
            if (link && link.getAttribute('href') === link.dataset.xhrWebLink) event.stopPropagation();
        }, options);
        const binding = { controller, blockAutoplay };
        detailDocuments.set(doc, binding);
        return binding;
    }

    function updateDetail(root = document) {
        const doc = root.ownerDocument || root;
        if (!doc.defaultView) return;
        const binding = detailDocuments.get(doc) || bindDetailDocument(doc);
        function visit(selector, apply) {
            if (root.matches?.(selector)) apply(root);
            root.querySelectorAll(selector).forEach(apply);
        }
        visit('video', binding.blockAutoplay);
        visit(detailLinkSelector, anchor => {
            if (!anchor.closest('.post__content, .image-text__content, .link-comment, .bbs-video__content-wrapper')) return;
            const path = webLinkFor(anchor);
            if (path && anchor.getAttribute('href') !== path) {
                anchor.setAttribute('href', path);
                anchor.dataset.xhrWebLink = path;
            }
        });
        if (doc !== document) return;
        if (hidePureCy) visit(commentBodySelector, markPureCy);
        const header = doc.querySelector('#page-bbs-link .page-header--right');
        if (header && !header.querySelector('[data-xhr-jump]')) {
            const button = doc.createElement('button');
            button.type = 'button';
            button.dataset.xhrJump = '';
            button.textContent = '看评论';
            button.addEventListener('click', () => jumpToComments(doc));
            header.prepend(button);
        }
    }

    function leaveDetail(doc = document) {
        detailDocuments.get(doc)?.controller.abort();
        detailDocuments.delete(doc);
        doc.querySelector('[data-xhr-jump]')?.remove();
    }

    GM_addStyle(`
        ${articleTypography}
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

    function observePage() {
        const options = { childList: true, subtree: true };
        if (pageType === 'list') Object.assign(options, { attributeFilter: ['href'], characterData: true });
        if (pageType === 'post' && hidePureCy) Object.assign(options, { attributeFilter: ['class'], characterData: true });
        observer.observe(document, options);
    }

    GM_registerMenuCommand('查看本页运行状态', () => {
        const pageName = { list:'社区列表', post:'帖子详情' }[pageType] || '其他页面';
        const lines = [`小黑盒 · 看帖 ${GM_info.script.version}`, `当前页面：${pageName}`];
        if (pageType) {
            const side = document.querySelector('#page-bbs-community > .content > .cpt-right-side, #page-bbs-link > .content > .cpt-right-side');
            const sideState = side ? (side.getBoundingClientRect().width ? '可见' : '已收起') : '未找到';
            lines.push('推荐右栏：' + sideState);
        }
        if (pageType === 'list') lines.push('预览入口：' + document.querySelectorAll('[data-xhr-action="preview"]').length + ' 个');
        window.alert(lines.join('\n'));
    });

    function applyToTree(root) {
        if (pageType === 'post') {
            updateDetail(root);
        } else if (pageType === 'list') {
            const parentCard = root.closest?.(CARD_SELECTOR);
            if (parentCard) decorateCard(parentCard);
            else root.querySelectorAll(CARD_SELECTOR).forEach(decorateCard);
        }
    }

    function syncRoute() {
        if (!document.documentElement || currentPath === location.pathname) return false;
        observer.disconnect();
        if (pageType === 'post') leaveDetail();
        closePreview();
        currentPath = location.pathname;
        if (/^\/(?:app\/)?bbs\/home\/?$/.test(currentPath)) pageType = 'list';
        else if (/^\/(?:app\/bbs|bbs\/app)\/link\/\d+\/?$/.test(currentPath)) pageType = 'post';
        else pageType = '';
        if (pageType) document.documentElement.dataset.xhrPage = pageType;
        else delete document.documentElement.dataset.xhrPage;
        pendingComments = pageType === 'post' && location.hash === commentHash;
        document.documentElement.toggleAttribute('data-xhr-hide-cy', pageType === 'post' && hidePureCy);
        applySidebarPreference();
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
        if (pageType !== 'list' || event.defaultPrevented || event.button !== 0 ||
            event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const target = event.target;
        if (!(target instanceof Element)) return;
        const action = target.closest('[data-xhr-action]');
        const card = target.closest(CARD_SELECTOR);
        if (!card) return;
        const isComments = action?.dataset.xhrAction === 'comments' ||
            target.closest('.bbs-new-style-bottom__comment, .content-list__comment');
        const thumb = target.closest('.hb-cpt__bbs-list-content > .bbs-content__imgs-wrapper > .bbs-content__image');
        if (!isComments && !thumb && action?.dataset.xhrAction !== 'preview') return;
        const data = readCard(card);
        if (!data?.url) return;
        event.preventDefault();
        event.stopPropagation();
        if (isComments) {
            const url = new URL(data.url);
            url.hash = commentHash;
            location.assign(url.href);
        } else {
            const img = thumb?.querySelector('img');
            const opener = action || card.querySelector('[data-xhr-action="preview"]');
            openPreview(data, opener, { imageSrc: img?.currentSrc || img?.src });
        }
    }, true);

    const observer = new MutationObserver(records => {
        if (!syncRoute() && pageType) {
            const changedCards = new Set();
            for (const record of records) {
                const element = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
                if (pageType === 'post' && hidePureCy) {
                    const body = element?.closest(commentBodySelector);
                    if (body?.isConnected) markPureCy(body);
                }
                if (pageType === 'list') {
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

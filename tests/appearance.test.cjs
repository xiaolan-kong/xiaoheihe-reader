const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright-core');
const {openSettings, changeSetting} = require('./settings-controls.cjs');

const site = 'https://www.xiaoheihe.cn';
const home = site + '/app/bbs/home';
const post = site + '/app/bbs/link/123';
const script = fs.readFileSync(path.join(__dirname, '..', 'xiaoheihe-reader.user.js'), 'utf8');
const listing = `<section id="page-bbs-community"><div class="content"><main class="list"><div class="hb-bbs-home">
    <div class="bbs-home__content-list"><div class="bbs-home__content-item hb-bbs-home__feed-splitline">
    <a class="hb-cpt__bbs-list-content hb-cpt__bbs-content" href="/app/bbs/link/123"><h2 class="bbs-content__title">配色样例</h2>
    <p class="bbs-content__content">摘要</p><div class="bbs-new-style-bottom"><span class="bbs-new-style-bottom__comment">2</span></div></a>
    </div></div></div></main></div></section>`;
const photo = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="50" height="40"><rect width="50" height="40" fill="#ee6516"/></svg>');
const article = `<section id="page-bbs-link" class="layout-normal"><div class="content"><div class="list"><div class="hb-bbs-link">
    <div class="hb-bbs-link__content"><article class="hb-bbs-post"><div class="post__container"><h1 class="link-section-title">实拍</h1>
    <div class="post__content"><div class="hb-article"><p class="text">这张图保留原色</p><div class="img"><div class="img-media">
    <img class="img-item" src="${photo}" alt="橙色配图"></div></div></div></div></div></article>
    <section class="link-comment"><h2 class="comment__comment-header">全部评论</h2><div class="link-comment__comment-item">
    <div class="comment-item__content-container"><p class="comment-item__content">主评论</p><div class="link-comment__comment-children">
    <div class="comment-children-item"><p class="children-item__comment-content">楼中楼</p></div></div></div></div></section></div></div></div></div></section>`;

async function newPage(t, postMarkup = article) {
    const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chrome')});
    t.after(() => browser.close());
    const page = await browser.newPage({viewport:{width:1400, height:850}, colorScheme:'light'});
    await page.route('https://api.xiaoheihe.cn/bbs/app/topic/categories', route => route.fulfill({
        json:{status:'ok', result:{categories:[{name:'网游竞技', children:[{name:'Steam', topic_id:425422}]}]}},
        headers:{'access-control-allow-origin':'*'},
    }));
    await page.route(site + '/**', route => route.fulfill({contentType:'text/html; charset=utf-8', body:`<!doctype html>
        <style>:root{color-scheme:light;--hb-general-color-text-1:#181a1d}
        body{background:#f7f8f9;color:var(--hb-general-color-text-1)}.website-loading{background:#000}</style>
        <div id="app"><div class="website-loading"></div>${route.request().url() === post ? postMarkup : listing}</div>
        <script defer src="/boot.js"></script>`}));
    await page.route(site + '/boot.js', route => route.fulfill({contentType:'application/javascript', body:'document.querySelector(".website-loading").remove()'}));
    await page.addInitScript({content:`
        window.GM_info = {script:{version:'test'}};
        window.GM_getValue = (key, fallback) => JSON.parse(localStorage.getItem(key)) ?? fallback;
        window.GM_setValue = (key, value) => localStorage.setItem(key, JSON.stringify(value));
        window.readerMenus = {};
        window.GM_registerMenuCommand = (label, fn) => { window.readerMenus[label] = fn };
        window.GM_addStyle = css => {
            const add = () => {
                const style = document.createElement('style');
                style.textContent = css;
                (document.head || document.documentElement).append(style);
            };
            if (document.documentElement) add(); else document.addEventListener('DOMContentLoaded', add, {once:true});
        };
        ${script}
    `});
    return page;
}

const mode = (page, name) => changeSetting(page, 'radio', name);
const waitDark = (page, expected) => page.waitForFunction(dark => document.documentElement.hasAttribute('data-xhr-dark') === dark, expected, {timeout:3000});

test('阅读设置沿用已有偏好，开关和三档外观可用键盘操作', async t => {
    const page = await newPage(t);
    await page.goto(post);
    await page.evaluate(() => {
        localStorage.setItem('appearance', '"system"');
        localStorage.setItem('showRecommendationSidebar', 'true');
        localStorage.setItem('compactHeader', 'true');
    });
    await page.reload();
    assert.deepEqual(await page.evaluate(() => Object.keys(window.readerMenus).sort()), ['查看本页运行状态', '阅读设置']);
    const dialog = await openSettings(page);
    await openSettings(page);
    assert.equal(await dialog.count(), 1);
    const sidebar = dialog.getByRole('switch', {name:'显示推荐右栏'});
    const compact = dialog.getByRole('switch', {name:'精简顶栏'});
    const hideCy = dialog.getByRole('switch', {name:'隐藏纯插眼评论'});
    assert.equal(await sidebar.isChecked(), true);
    assert.equal(await compact.isChecked(), true);
    assert.equal(await hideCy.isChecked(), false);
    assert.equal(await dialog.getByRole('radio', {name:'跟随系统'}).isChecked(), true);

    for (const width of [1400, 360]) {
        await page.setViewportSize({width, height:640});
        const box = await dialog.boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= width + 1 && box.y >= 0 && box.y + box.height <= 641);
        await dialog.getByRole('button', {name:'关闭'}).click({trial:true});
        await hideCy.click({trial:true});
    }
    await hideCy.focus();
    await page.keyboard.press('Space');
    assert.equal(await hideCy.isChecked(), true);
    assert.ok(await page.locator('html[data-xhr-hide-cy]').count());
    await dialog.getByRole('radio', {name:'深色'}).focus();
    await page.keyboard.press('Space');
    await waitDark(page, true);
    assert.equal(await dialog.getByRole('radio', {checked:true}).count(), 1);
    assert.equal(await dialog.getByRole('radio', {name:'深色'}).isChecked(), true);
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    await page.reload();
    await openSettings(page);
    assert.equal(await hideCy.isChecked(), true);
    assert.equal(await dialog.getByRole('radio', {name:'深色'}).isChecked(), true);
    await dialog.getByRole('button', {name:'关闭'}).click();
    await dialog.waitFor({state:'hidden'});
});

test('外观选择跨刷新生效，系统变化实时响应；离开适配范围后交还官网配色', async t => {
    const page = await newPage(t);
    await page.emulateMedia({colorScheme:'dark'});
    await page.goto(home);
    const siteColor = () => page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor);
    const original = await siteColor();
    await waitDark(page, false);
    await mode(page, '深色');
    await waitDark(page, true);
    await page.emulateMedia({colorScheme:'light'});
    await waitDark(page, true);

    // Hold the site's deferred app bundle so the loading frame can be inspected before DOMContentLoaded.
    let releaseBundle;
    const blocked = new Promise(resolve => { releaseBundle = resolve; });
    await page.route(site + '/boot.js', async route => { await blocked; await route.fallback(); }, {times:1});
    try {
        await page.reload({waitUntil:'commit'});
        await page.locator('.website-loading').waitFor({state:'attached'});
        const startup = await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve(
            [document.documentElement, document.querySelector('.website-loading')].map(el => getComputedStyle(el).backgroundColor)
        ))));
        for (const background of startup) {
            const rgb = background.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
            assert.ok(rgb && rgb.slice(1).every(channel => Number(channel) < 90), '首帧背景应为不透明深色：' + background);
        }
    } finally { releaseBundle(); }
    await page.waitForLoadState();
    await waitDark(page, true);
    await mode(page, '跟随系统');
    await waitDark(page, false);
    await page.emulateMedia({colorScheme:'dark'});
    await waitDark(page, true);
    const status = await page.evaluate(() => {
        let message;
        window.alert = value => { message = value; };
        window.readerMenus['查看本页运行状态']();
        return message;
    });
    assert.match(status, /阅读外观：跟随系统.*深色/);
    await page.reload();
    await waitDark(page, true);
    await page.emulateMedia({colorScheme:'light'});
    await waitDark(page, false);
    await page.emulateMedia({colorScheme:'dark'});
    await waitDark(page, true);
    async function navigate(pathname) {
        await page.evaluate(path => { history.pushState({}, '', path); window.dispatchEvent(new Event('urlchange')); }, pathname);
    }
    await navigate('/open');
    await waitDark(page, false);
    assert.equal(await siteColor(), original);
    await navigate('/app/bbs/home');
    await waitDark(page, true);
    await mode(page, '原站');
    await page.reload();
    await waitDark(page, false);
    assert.equal(await siteColor(), original);
});

test('账户菜单的三个目标页保留完整导航，支持直达、站内切换及三种阅读外观', async t => {
    const page = await newPage(t);
    const pages = [
        {kind:'profile', path:'/app/user/profile/123', surface:'.user-profile-wrapper', ink:'.name-box .name',
            markup:'<section id="page-user-profile"><div class="content"><div class="list"><div class="user-profile-wrapper"><div class="name-box"><span class="name">测试用户</span></div></div></div></div></section>'},
        {kind:'creator', path:'/creator/content_management/home', surface:'.list', ink:'.creator-content-item__title',
            markup:'<section id="page-creator-content-management" class="layout-normal"><div class="content"><div class="list"><div class="creator-content-item__title">作品标题</div></div></div></section>'},
        {kind:'messages', path:'/message/home/comment', surface:'.message-center__main', ink:'.comment-message-item__text',
            markup:'<div id="page-message-center"><section class="message-center__main"><aside class="message-center__aside"><div class="message-center__aside-title">最近消息</div></aside><section class="message-center__content"><div class="comment-message-item"><span class="comment-message-item__text">测试评论</span></div></section></section></div>'},
    ];
    for (const entry of pages) {
        await page.route(site + entry.path, route => route.fulfill({contentType:'text/html; charset=utf-8', body:`
            <style>.user-profile-wrapper,.list,.message-center__main{background:#fff}.name,.creator-content-item__title,.comment-message-item__text{color:#14191e}</style>
            <div id="app"><header class="nav"><div class="nav-content"><div class="nav-links">首页</div></div></header><main id="fixture-view">${entry.markup}</main></div>`}));
    }
    await page.goto(home);
    await page.evaluate(() => localStorage.setItem('compactHeader', 'true'));
    const background = selector => page.locator(selector).evaluate(el => getComputedStyle(el).backgroundColor);
    for (const entry of pages) {
        await page.goto(site + entry.path);
        await page.waitForFunction(kind => document.documentElement.dataset.xhrPage === kind, entry.kind, {timeout:3000});
        assert.ok(await page.getByText('首页', {exact:true}).isVisible(), entry.path + ' 保留原站导航');
        assert.equal(await page.locator('#xhr-page-tools, #xhr-board-nav, html[data-xhr-compact-header]').count(), 0);
        await mode(page, '原站');
        assert.equal(await background(entry.surface), 'rgb(255, 255, 255)');
        await mode(page, '深色');
        assert.equal(await background(entry.surface), 'rgb(32, 36, 40)');
        await assertReadable(page.locator(entry.ink));
        await mode(page, '跟随系统');
        await waitDark(page, false);
        await page.emulateMedia({colorScheme:'dark'});
        await waitDark(page, true);
        assert.equal(await background(entry.surface), 'rgb(32, 36, 40)');
        await page.emulateMedia({colorScheme:'light'});
        await waitDark(page, false);
    }

    async function navigate(path, markup) {
        await page.evaluate(({path, markup}) => {
            history.pushState({}, '', path);
            window.dispatchEvent(new Event('urlchange'));
            document.querySelector('#fixture-view').innerHTML = markup;
        }, {path, markup});
    }
    await mode(page, '深色');
    for (const entry of pages) {
        const alias = entry.path.startsWith('/app/') ? entry.path.slice(4) : '/app' + entry.path;
        await navigate(alias, entry.markup);
        await page.waitForFunction(kind => document.documentElement.dataset.xhrPage === kind, entry.kind, {timeout:3000});
        assert.equal(await background(entry.surface), 'rgb(32, 36, 40)');
    }
    await navigate('/open', '');
    await waitDark(page, false);
    assert.equal(await page.locator('html[data-xhr-page], #xhr-page-tools, #xhr-board-nav').count(), 0);
    await navigate('/app/bbs/home', listing);
    await page.locator('html[data-xhr-compact-header] #xhr-board-nav').waitFor();
    await page.locator('#xhr-page-tools').waitFor();
    await waitDark(page, true);
});

async function assertReadable(locator) {
    const {color, backdrop} = await locator.evaluate(el => {
        let parent = el;
        while (parent && getComputedStyle(parent).backgroundColor === 'rgba(0, 0, 0, 0)') parent = parent.parentElement;
        return {color:getComputedStyle(el).color, backdrop:parent ? getComputedStyle(parent).backgroundColor : 'rgb(255, 255, 255)'};
    });
    const luminance = rgb => {
        const channels = rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => value / 255);
        const linear = channels.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    };
    const [dark, light] = [luminance(color), luminance(backdrop)].sort((a, b) => a - b);
    assert.ok((light + 0.05) / (dark + 0.05) >= 4.5, locator + ' 文字对比度不足：' + color + ' / ' + backdrop);
}

test('连续楼层及楼中楼在移入、移出时仍绘制正文', async t => {
    const page = await newPage(t);
    await page.goto(post);
    await mode(page, '深色');
    await waitDark(page, true);
    // The site's one-pixel separator becomes a full-size overlay above the hovered floor.
    await page.addStyleTag({content:`
        .link-comment__comment-item, .comment-children-item { position:relative }
        .link-comment__comment-item + .link-comment__comment-item::before {
            content:""; position:absolute; top:0; left:12px; width:calc(100% - 24px); height:1px;
            background-color:#f3f4f5; transform:scaleY(.5)
        }
        .link-comment__comment-item:hover::before {
            content:""; position:absolute; inset:0; width:100%; height:100%; background-color:rgba(20,25,30,.016);
            transform:none; z-index:300; pointer-events:none
        }
        .link-comment__comment-children .comment-children-item * { position:relative; z-index:10 }
        .link-comment__comment-children .comment-children-item:hover::after {
            content:""; position:absolute; inset:-3px -4px; background-color:rgba(20,25,30,.016)
        }`});
    const floors = page.locator('.link-comment__comment-item');
    await floors.first().evaluate(first => first.after(first.cloneNode(true)));
    const second = floors.nth(1);
    const parentText = second.locator('.comment-item__content');
    const replyText = second.locator('.children-item__comment-content');
    for (const hoverTarget of [parentText, replyText, page.getByRole('heading', {name:'全部评论'})]) {
        await hoverTarget.hover();
        for (const text of [parentText, replyText]) {
            // If an opaque overlay hides the glyphs, hiding the text produces the very same screenshot.
            const rendered = await text.screenshot();
            const blank = await text.screenshot({style:'.comment-item__content, .children-item__comment-content { color:transparent !important }'});
            assert.ok(!rendered.equals(blank), `${hoverTarget} 悬停后 ${text} 的文字没有绘制`);
        }
    }
});

test('评论编辑器的多行草稿清晰可见，滚到底时末条评论与输入栏分开', async t => {
    // Native post markup and cascade: the editable paragraph sets its own ink, and the footer is sticky.
    const markup = `<style>
        *{box-sizing:border-box} body{margin:0}
        .hb-bbs-link__reply-target{position:sticky;bottom:16px;padding:0 16px;z-index:501}
        .link-reply,.link-comment{background:#fff}
        .link-reply__main-box{display:flex}.link-reply__input-wrapper{flex:1;position:relative;padding:8px 10px;background:#f7f8f9}
        .link-reply .link-reply__main-box .link-reply__input-wrapper .link-reply__input{color:#14191e}
        .hb-editor>p,.hb-editor ol p,.hb-editor ul p,.hb-editor blockquote p{min-height:25px;font-size:16px;line-height:25px;color:#14191e;margin:10px 0 0}
        .hb-editor>:nth-child(1){margin-top:0!important}
        .link-reply__editor *{font-size:13px;line-height:22px}
        .link-comment__target--comment{color:#8c9196}
        .link-reply__placeholder{position:absolute;top:8px;left:10px;color:#8c9196;pointer-events:none}
        .collapse .link-reply__menu-box,.collapse .link-comment__target-box{display:none}
        .link-reply__editor{width:100%;max-height:132px;overflow-y:auto}
        .collapse .link-reply__editor{max-height:22px}
        @media(max-width:460px){.link-reply{position:fixed;bottom:0}}
        #page-bbs-link .link-comment__reply{position:relative;bottom:auto;width:100%}
    </style><section id="page-bbs-link" class="layout-normal"><div class="content"><div class="list"><div class="hb-bbs-link">
        <main class="hb-cpt__scroll-list"><div class="hb-bbs-link__content"><section class="link-comment">
        <div style="height:125vh"></div><div class="link-comment__comment-item"><p class="comment-item__content">最后一条评论</p></div>
        </section></div></main><div class="hb-bbs-link__reply-target"><div class="link-reply link-comment__reply collapse">
        <div class="link-comment__target-box"><span class="link-comment__target--comment">回复 盒友</span></div>
        <div class="link-reply__main-box"><div class="link-reply__input-wrapper">
        <div class="link-reply__editor link-reply__input"><div class="ProseMirror hb-editor" contenteditable="true"><p><br></p></div></div>
        <span class="link-reply__placeholder">我要评论</span><div class="link-reply__menu-box"><button>发送</button></div>
        </div></div></div></div></div></div></div></section>`;
    const page = await newPage(t, markup);
    for (const [width, theme] of [[1400, '深色'], [390, '深色'], [390, '原站']]) {
        await page.setViewportSize({width, height:800});
        await page.goto(post);
        await mode(page, theme);
        await waitDark(page, theme === '深色');
        const bar = page.locator('.link-reply');
        const ink = bar.locator('.hb-editor > p');
        const editor = bar.locator('[contenteditable]');
        const panel = page.locator('.hb-bbs-link__reply-target');
        const surface = el => getComputedStyle(el).backgroundColor;
        assert.notEqual(await panel.evaluate(surface), await page.locator('.link-comment').evaluate(surface),
            theme + ' 写评论区域与评论列表应可区分');
        await editor.click();
        // Replay the two Vue states; edit the actual contenteditable through the keyboard.
        await bar.evaluate(el => {
            el.classList.replace('collapse', 'expand');
            el.querySelector('.link-reply__placeholder').remove();
        });
        await page.keyboard.insertText('第一行草稿');
        await editor.press('Shift+Enter');
        await page.keyboard.insertText('第二行草稿');
        assert.match(await ink.innerText(), /第一行草稿\s*\n\s*第二行草稿/);
        await assertReadable(ink);
        if (theme === '深色') await assertReadable(bar.locator('.link-comment__target--comment'));
        const painted = await ink.screenshot();
        const blank = await ink.screenshot({style:'.hb-editor p { -webkit-text-fill-color:transparent !important }'});
        assert.ok(!painted.equals(blank), theme + ' 编辑中的草稿未实际绘制');
        await page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
        const last = await page.getByText('最后一条评论').boundingBox();
        const footer = await panel.boundingBox();
        assert.ok(last.y >= 0 && last.y + last.height <= footer.y + 1, '末条评论与输入栏重叠');
        assert.ok(await bar.getByRole('button', {name:'发送'}).isVisible());
        await bar.getByRole('button', {name:'发送'}).click({trial:true});
        assert.ok(await editor.evaluate(el => el === document.activeElement), '草稿输入期间保持焦点');
        assert.ok(await bar.locator('.link-reply__input-wrapper').evaluate(el => parseFloat(getComputedStyle(el).outlineWidth) > 0),
            '编辑草稿时输入区域有焦点轮廓');
    }
});

test('深色列表区分灰阶选中与悬停，宽窄原帖和两级评论均可读，配图保留原色', async t => {
    const page = await newPage(t);
    await page.goto(home);
    await mode(page, '深色');
    await waitDark(page, true);
    const current = page.getByRole('link', {name:'推荐首页'});
    const steam = page.getByRole('link', {name:'Steam'});
    await steam.hover();
    const rowStyle = el => [getComputedStyle(el).backgroundColor, Number(getComputedStyle(el).fontWeight)];
    const [selected, bold] = await current.evaluate(rowStyle);
    const [hover, regular] = await steam.evaluate(rowStyle);
    for (const color of [selected, hover]) {
        const channels = color.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
        assert.ok(channels && new Set(channels.slice(1)).size === 1, '灰阶选中色或悬停色：' + color);
    }
    assert.ok(Number(selected.match(/\d+/)[0]) > Number(hover.match(/\d+/)[0]) && bold > regular);
    assert.equal(await current.getAttribute('aria-current'), 'page');
    await assertReadable(page.locator('.bbs-content__title'));

    await page.goto(post);
    await waitDark(page, true);
    for (const width of [1400, 390]) {
        await page.setViewportSize({width, height:850});
        for (const target of ['.link-section-title', '.hb-article .text', '.comment-item__content', '.children-item__comment-content']) {
            await assertReadable(page.locator(target));
        }
        const image = page.getByAltText('橙色配图');
        for (const theme of ['深色', '原站']) {
            await mode(page, theme);
            const screenshot = await image.screenshot();
            const painted = await page.evaluate(async encoded => {
                const img = new Image();
                img.src = 'data:image/png;base64,' + encoded;
                await img.decode();
                const ctx = document.createElement('canvas').getContext('2d');
                ctx.drawImage(img, 0, 0);
                return [...ctx.getImageData(Math.floor(img.width / 2), Math.floor(img.height / 2), 1, 1).data];
            }, screenshot.toString('base64'));
            assert.deepEqual(painted, [238, 101, 22, 255], width + 'px ' + theme + ' 配图颜色');
        }
        await mode(page, '深色');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + 'px 横向溢出');
    }
});

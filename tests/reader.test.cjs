const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const site = 'https://www.xiaoheihe.cn';
const home = site + '/app/bbs/home';
const script = fs.readFileSync(path.join(__dirname, '..', 'xiaoheihe-reader.user.js'), 'utf8');

async function testPage(t) {
    const browser = await chromium.launch({
        channel: process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chrome'),
        headless: true,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.addInitScript({ content: `
        if (window === top && location.origin === '${site}') {
            window.GM_info = { script: { version: '${require('../package.json').version}' } };
            window.GM_getValue = (key, fallback) => JSON.parse(localStorage.getItem(key)) ?? fallback;
            window.GM_setValue = (key, value) => localStorage.setItem(key, JSON.stringify(value));
            window.readerMenus = Object.create(null);
            window.GM_registerMenuCommand = (name, callback) => { window.readerMenus[name] = callback; };
            window.toggleReaderSidebar = () => window.readerMenus['显示 / 隐藏推荐右栏']();
            window.GM_addStyle = css => {
                const add = () => {
                    const style = document.createElement('style');
                    style.textContent = css;
                    (document.head || document.documentElement).append(style);
                };
                if (document.documentElement) add();
                else document.addEventListener('DOMContentLoaded', add, { once: true });
            };
            ${script}
        }
    ` });
    return page;
}

test('纯插眼过滤可恢复，保留带图、正文及有回复的楼层', async t => {
    const page = await testPage(t);
    const post = site + '/app/bbs/link/500';
    const child = (id, content) => `<div class="comment-children-item" id="${id}">
        <p class="children-item__comment-content cy">${content}</p></div>`;
    const floor = (id, content, extra = '') => `<div class="link-comment__comment-item" id="${id}">
        <div class="comment-item__content-container"><div class="comment-item__content cy">${content}</div>${extra}</div></div>`;
    const rows = [
        floor('empty', ''), floor('literal', 'CY'), floor('text', '插眼，等实测'),
        floor('picture', '插眼', '<div class="comment-item__image-wrapper"><img alt="原图"></div>'),
        floor('link', '<a href="#source">CY</a>'),
        floor('replies', '插眼', child('pure-reply', 'cy') + child('substance', '已经试过')),
        floor('unloaded', '', '<button class="comment-children__load-all">查看更多回复</button>'),
        floor('all-pure', 'CY', child('flagged-child', ''))
    ].join('');
    await page.route(post, route => route.fulfill({ contentType: 'text/html; charset=utf-8',
        body: '<div id="page-bbs-link"><div class="link-comment">' + rows + '</div></div>' }));
    await page.goto(post);
    const toggle = () => page.evaluate(() => window.readerMenus['显示 / 隐藏纯插眼评论']());
    const empty = page.locator('#empty');
    assert.equal(await page.locator('#literal').isVisible(), true);
    await toggle();
    await page.locator('#literal').waitFor({ state: 'hidden' });
    for (const id of ['empty', 'literal', 'pure-reply', 'all-pure']) {
        assert.equal(await page.locator('#' + id).evaluate(el => getComputedStyle(el).display), 'none', id);
    }
    for (const id of ['text', 'picture', 'link', 'replies', 'substance', 'unloaded']) {
        assert.equal(await page.locator('#' + id).isVisible(), true, id);
    }
    await page.locator('#literal .comment-item__content').evaluate(el => { el.firstChild.data = '补充一个细节'; });
    await page.locator('#literal').waitFor({ state: 'visible' });
    await page.reload();
    await page.locator('#literal').waitFor({ state: 'hidden' });
    await toggle();
    assert.notEqual(await empty.evaluate(el => getComputedStyle(el).display), 'none');
    assert.equal(await page.locator('#pure-reply').isVisible(), true);
});

function card(id) {
    const pictures = [1, 2, 3, 4].map(n =>
        `<div class="bbs-content__image"><img src="/image-${n}.svg"></div>`).join('');
    return `<div class="bbs-home__content-item hb-bbs-home__feed-splitline"><a class="hb-cpt__bbs-list-content hb-cpt__bbs-content" href="/app/bbs/link/${id}">
        <div class="bbs-list-content__header"><span class="header__user">作者</span></div>
        <h2 class="bbs-content__title">标题 ${id}</h2><p class="bbs-content__content">摘要 ${id}</p>
        <div class="bbs-content__imgs-wrapper">${pictures}<span class="bbs-content__image-cnt">共4张</span></div>
        <div class="bbs-new-style-bottom"><div class="bbs-new-style-bottom__main-row">
        <span class="bbs-new-style-bottom__rich">社区</span><span class="bbs-new-style-bottom__spacer"></span>
        <div class="bbs-new-style-bottom__actions"><span class="bbs-new-style-bottom__comment">12</span>
        <span class="bbs-new-style-bottom__like">0</span></div></div></div></a></div>`;
}

async function mockCommunity(page, listing = card(101)) {
    await page.route(site + '/**', route => {
        const pathname = new URL(route.request().url()).pathname;
        if (pathname.endsWith('.svg')) return route.fulfill({ contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' });
        const id = pathname.split('/').pop();
        const content = id === '303' ? '<iframe title="安全验证" src="about:blank"></iframe>' :
            pathname === '/app/bbs/home' ?
            `<div id="page-bbs-community"><div class="content"><main class="list"><div class="bbs-home__content-list">${listing}</div></main>
             <aside class="cpt-right-side">热门社区</aside></div></div>` :
            `<div id="page-bbs-link" class="layout-normal"><div class="content"><div class="list">
             <header class="hb-bbs-link__header"><span>作者</span><div class="page-header--right">
             <button class="page-header__share-btn" aria-label="分享"></button></div></header>
             <article class="post__content"><p>完整正文 ${id}</p><img src="/image-1.svg" alt="正文配图">
             <p style="margin-top:1100px">正文末段 ${id}</p></article><div class="link-comment">全部评论</div></div>
             <aside class="cpt-right-side">相似内容</aside></div></div>`;
        const style = '<style>.hb-bbs-link__header{display:flex}.page-header--right{margin-left:auto}' +
            '.page-header__share-btn{display:block;width:16px;height:16px}' +
            '.bbs-new-style-bottom__main-row,.bbs-new-style-bottom__actions{display:flex;align-items:center}' +
            '.bbs-new-style-bottom__spacer{flex:1}.bbs-new-style-bottom__like{margin-left:14px}</style>';
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html>' + style + content });
    });
}

test('推荐栏开关、动态卡片、正文与图片预览、评论入口', async t => {
    const page = await testPage(t);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await mockCommunity(page);
    await page.goto(home);
    const side = page.locator('.cpt-right-side');
    const preview = page.locator('[data-xhr-action="preview"]');
    await preview.first().waitFor();
    assert.equal(await side.isVisible(), false);
    const status = await page.evaluate(() => {
        let message;
        window.alert = text => { message = text; };
        window.readerMenus['查看本页运行状态']();
        return message;
    });
    assert.ok(status.includes('小黑盒 · 看帖 ' + require('../package.json').version));
    assert.match(status, /当前页面：社区列表\n推荐右栏：已收起\n预览入口：1 个/);
    await page.evaluate(() => window.toggleReaderSidebar());
    await page.reload();
    assert.equal(await side.isVisible(), true);
    await page.evaluate(() => window.toggleReaderSidebar());
    const listing = page.locator('.bbs-home__content-list');
    await listing.evaluate((el, html) => el.insertAdjacentHTML('beforeend', html), card(202));
    await preview.nth(1).waitFor();
    assert.equal(await preview.count(), 2);
    await page.locator('.bbs-new-style-bottom__comment').nth(1).evaluate(el => { el.firstChild.data = '18'; });
    await page.getByRole('button', { name: '评论 18' }).waitFor();
    assert.equal(await page.locator('[data-xhr-extra]').first().getAttribute('data-xhr-extra'), '+1');
    await page.locator('.bbs-content__image img').nth(1).click();
    assert.match(await page.locator('dialog .xhr-gallery span').innerText(), /2\s*\/\s*4/);
    await page.keyboard.press('ArrowRight');
    assert.match(await page.locator('dialog .xhr-gallery img').getAttribute('src'), /image-3\.svg$/);
    await page.keyboard.press('Escape');
    await page.locator('dialog').waitFor({ state: 'detached' });
    for (const [index, id] of [[0, 101], [1, 202]]) {
        await preview.nth(index).click();
        await page.locator('dialog iframe:not([data-loading])').waitFor();
        const article = page.frameLocator('dialog iframe').locator('.post__content');
        assert.match(await article.innerText(), new RegExp('完整正文 ' + id + '[\\s\\S]*正文末段 ' + id + '$'));
        await page.getByRole('button', { name: '关闭预览' }).click();
        await page.locator('dialog').waitFor({ state: 'detached' });
        assert.equal(await preview.nth(index).evaluate(el => el === document.activeElement), true);
    }
    await listing.evaluate((el, html) => el.insertAdjacentHTML('beforeend', html), card(303));
    await preview.nth(2).click();
    await page.locator('dialog[data-xhr-result="verification"]').waitFor();
    assert.match(await page.locator('dialog .xhr-note').innerText(), /摘要 303/);
    assert.match(await page.getByRole('link', { name: '打开原帖' }).getAttribute('href'), /link\/303$/);
    await page.keyboard.press('Escape');
    await page.locator('dialog').waitFor({ state: 'detached' });
    await page.locator('[data-xhr-action="comments"]').nth(1).click();
    await page.waitForURL('**/link/202#xhr-comments');
    await page.waitForFunction(() => document.querySelector('.link-comment')?.getBoundingClientRect().top < innerHeight);
    assert.equal(await side.isVisible(), false);
    assert.equal(await page.getByRole('button', { name: '看评论' }).isVisible(), true);
    assert.deepEqual(errors, []);
});

async function assertLikeBesideComments(card) {
    const comments = await card.getByRole('button', { name: /^评论/ }).boundingBox();
    const like = await card.locator('.bbs-new-style-bottom__like').boundingBox();
    const gap = like.x - comments.x - comments.width;
    assert.ok(gap >= 0 && gap <= 16, `原生点赞应紧邻评论右边，实际间距 ${gap}px`);
    assert.ok(Math.abs(like.y + like.height / 2 - comments.y - comments.height / 2) <= 2, '点赞和评论应在同一行');
    return gap;
}

test('宽窄窗口读到图文末段、关闭原位续刷、详情与分享同排', async t => {
    const page = await testPage(t);
    const cards = Array.from({ length: 20 }, (_, i) => card(800 + i)).join('');
    await mockCommunity(page, cards);
    const target = page.locator('.bbs-home__content-item').filter({ hasText: '标题 810' });
    const preview = target.getByRole('button', { name: '预览' });
    const comments = target.getByRole('button', { name: '评论 12' });
    const position = () => target.evaluate(el => [
        Math.round(el.getBoundingClientRect().top), el.closest('main').scrollTop, window.scrollY
    ]);
    for (const width of [1400, 390]) {
        await page.setViewportSize({ width, height: 720 });
        await page.goto(home);
        await page.locator('main').evaluate(el => {
            el.style.height = '70vh';
            el.style.overflowY = 'auto';
        });
        await preview.scrollIntoViewIfNeeded();
        const start = await position();
        assert.ok(start[1] > 0, '预览应从列表中段打开');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '列表超出窗口');
        const previewBox = await preview.boundingBox();
        const commentBox = await comments.boundingBox();
        await assertLikeBesideComments(target);
        assert.ok(Math.abs(previewBox.y + previewBox.height / 2 - commentBox.y - commentBox.height / 2) <= 2,
            '卡片预览、评论应当在同一行');
        assert.ok(previewBox.x + previewBox.width <= commentBox.x || commentBox.x + commentBox.width <= previewBox.x,
            '卡片按钮不应互相遮挡');
        await preview.click();
        const frame = page.frameLocator('dialog iframe:not([data-loading])');
        const lastParagraph = frame.getByText('正文末段 810', { exact: true });
        await lastParagraph.scrollIntoViewIfNeeded();
        const tail = await lastParagraph.boundingBox();
        const frameBox = await page.locator('dialog iframe').boundingBox();
        assert.ok(tail.y >= frameBox.y && tail.y + tail.height <= frameBox.y + frameBox.height + 1,
            '预览应能滚到底并读到原帖末段');
        assert.equal(await frame.getByAltText('正文配图').isVisible(), true);
        const close = page.getByRole('button', { name: '关闭预览' });
        const closeBox = await close.boundingBox();
        assert.ok(closeBox.x >= 0 && closeBox.x + closeBox.width <= width, '关闭按钮应可触及');
        await close.click();
        await page.locator('dialog').waitFor({ state: 'detached' });
        assert.deepEqual(await position(), start, '关闭应保留原卡片和列表滚动位置');
        await preview.hover();
        await page.mouse.wheel(0, 320);
        await page.waitForFunction(before => document.querySelector('main').scrollTop > before, start[1]);
        if (width === 1400) {
            const previousLink = page.getByRole('link').filter({ hasText: '标题 809' });
            await previousLink.evaluate(el => el.insertAdjacentHTML('beforeend',
                '<div class="bbs-content__forward-wrapper"><img alt="" width="96" style="display:block;height:auto"></div>'));
            await preview.scrollIntoViewIfNeeded();
            const beforeLoad = await position();
            await preview.click();
            await page.locator('dialog iframe:not([data-loading])').waitFor();
            const growth = await previousLink.locator('.bbs-content__forward-wrapper img').evaluate(async img => {
                const before = img.getBoundingClientRect().height;
                img.src = '/delayed.svg';
                await img.decode();
                return img.getBoundingClientRect().height - before;
            });
            assert.ok(growth >= 48, '前一帖应因图片到达而明显变高');
            await page.getByRole('button', { name: '关闭预览' }).click();
            await page.locator('dialog').waitFor({ state: 'detached' });
            const afterLoad = await position();
            t.diagnostic(`上方图片迟到后增加 ${growth}px；关窗前后同一帖距视口顶部 ${beforeLoad[0]} → ${afterLoad[0]}px`);
            assert.ok(Math.abs(afterLoad[0] - beforeLoad[0]) <= 2, '前一帖变高时，关闭预览后当前帖仍应原位');
        }
        await page.goto(site + '/app/bbs/link/810');
        const jump = await page.getByRole('button', { name: '看评论' }).boundingBox();
        const share = await page.getByRole('button', { name: '分享' }).boundingBox();
        assert.ok(Math.abs(jump.y + jump.height / 2 - share.y - share.height / 2) <= 2,
            '详情的看评论、分享应当在同一行');
        assert.ok(jump.x + jump.width <= share.x && share.x + share.width <= width,
            '详情两个入口应独立可点且可见');
        t.diagnostic(`${width}px：末段可见，关闭前后卡片距视口顶部 ${start[0]}px，列表已继续滚动`);
    }
});

test('公开小黑盒首页、原帖预览和进入评论', { skip: !process.env.XHR_LIVE }, async t => {
    const page = await testPage(t);
    await page.goto(home, { waitUntil: 'domcontentloaded' });
    const firstCard = page.locator('.bbs-home__content-item').filter({ has: page.getByRole('button', { name: '预览' }) }).first();
    const preview = firstCard.getByRole('button', { name: '预览' });
    await preview.waitFor({ timeout: 45000 });
    const sidebar = page.locator('#page-bbs-community .cpt-right-side');
    assert.equal(await sidebar.count(), 1);
    assert.equal(await sidebar.isVisible(), false);
    const list = page.locator('#page-bbs-community main.list');
    const wide = (await list.boundingBox()).width;
    await page.evaluate(() => window.toggleReaderSidebar());
    assert.equal(await sidebar.isVisible(), true);
    const normal = (await list.boundingBox()).width;
    assert.ok(wide > normal, '隐藏右栏后列表应当变宽');
    await page.evaluate(() => window.toggleReaderSidebar());
    for (const width of [390, 900, 1400]) {
        await page.setViewportSize({ width, height: 900 });
        const controls = firstCard.getByRole('button', { name: /^评论/ });
        const previewBox = await preview.boundingBox();
        const commentsBox = await controls.boundingBox();
        const cardBox = await firstCard.boundingBox();
        const likeGap = await assertLikeBesideComments(firstCard);
        t.diagnostic(`实站 ${width}px：帖子宽 ${Math.round(cardBox.width)}px，预览/评论入口纵坐标 ${Math.round(previewBox.y)}/${Math.round(commentsBox.y)}px，点赞距评论 ${Math.round(likeGap)}px`);
        assert.ok(Math.abs(previewBox.y - commentsBox.y) <= 2);
        assert.ok(previewBox.x >= 0 && commentsBox.x + commentsBox.width <= width, '操作入口应在窗口内');
    }
    await preview.click();
    await page.locator('dialog[data-xhr-result]').waitFor({ timeout: 30000 });
    const result = await page.locator('dialog').getAttribute('data-xhr-result');
    assert.ok(['article', 'verification'].includes(result), '未取得正文或明确的验证提示：' + result);
    if (result === 'article') {
        const article = page.frameLocator('dialog iframe').locator(
            '#page-bbs-link .post__content, #page-bbs-link .hb-bbs-image-text, #page-bbs-link .hb-bbs__video, #post-static'
        ).first();
        assert.equal(await article.isVisible(), true);
    } else {
        assert.match(await page.locator('dialog .xhr-note').innerText(), /验证/);
        assert.equal(await page.getByRole('link', { name: '打开原帖' }).isVisible(), true);
    }
    await page.getByRole('button', { name: '关闭预览' }).click();
    await page.locator('[data-xhr-action="comments"]').first().click();
    await page.waitForURL('**/link/*#xhr-comments');
    const postSide = page.locator('#page-bbs-link .cpt-right-side');
    await postSide.waitFor({ state: 'attached' });
    assert.equal(await postSide.count(), 1);
    assert.equal(await postSide.isVisible(), false);
    const comments = page.locator('.link-comment').first();
    const verification = page.locator('iframe[src*="/template/drag_ele.html"], iframe[title*="安全验证"]').first();
    await comments.or(verification).first().waitFor({ state: 'attached', timeout: 30000 });
    if (await comments.isVisible()) {
        await page.getByRole('button', { name: '看评论' }).click();
        const box = await comments.boundingBox();
        assert.ok(box.y < 900 && box.y + box.height > 0, '评论应当进入视口');
    } else assert.equal(await verification.count(), 1);
    t.diagnostic(`社区主栏 ${normal}px → ${wide}px；预览 ${result}；详情评论 ${await comments.isVisible() ? '已显示' : '原站要求验证'}`);
});

test('连续预览按已加载列表换帖，图集与原帖链接跟随，关窗回最后读的帖子', async t => {
    const page = await testPage(t);
    await page.setViewportSize({ width:390, height:720 });
    await mockCommunity(page, [801, 'invalid', 801, 802, 803].map(card).join(''));
    await page.goto(home);
    await page.addStyleTag({ content:'main.list { height:460px; overflow:auto } .bbs-home__content-item { min-height:220px }' });
    const prev = page.getByRole('button', { name:'上一帖', exact:true });
    const next = page.getByRole('button', { name:'下一帖', exact:true });
    await page.locator('.bbs-content__image img').first().click();
    assert.equal(await prev.isDisabled(), true);
    await page.keyboard.press('ArrowRight');
    assert.match(await page.locator('dialog .xhr-gallery span').innerText(), /2\s*\/\s*4/);
    await next.click();
    await page.frameLocator('dialog[open] iframe').getByText('正文末段 802').waitFor();
    assert.equal(await page.getByRole('link', { name:'打开原帖' }).getAttribute('href'), site + '/app/bbs/link/802');
    assert.equal(await next.evaluate(el => el === document.activeElement), true);
    await prev.click();
    await page.locator('dialog[open]').getByRole('heading', { name:'标题 801', exact:true }).waitFor();
    await next.click();
    await next.click();
    await page.frameLocator('dialog[open] iframe').getByText('正文末段 803').waitFor();
    assert.equal(await next.isDisabled(), true);
    await page.locator('.bbs-home__content-list').evaluate((list, html) => list.insertAdjacentHTML('beforeend', html), card(804));
    await next.click();
    await page.locator('dialog[open]').getByRole('heading', { name:'标题 804', exact:true }).waitFor();
    assert.equal(await next.isDisabled(), true);
    await page.keyboard.press('Escape');
    await page.locator('dialog').waitFor({ state:'detached' });
    const last = page.locator('.bbs-home__content-item').filter({hasText:'标题 804'}).getByRole('button', {name:'预览'});
    assert.equal(await last.evaluate(el => el === document.activeElement), true);
    const anchor = await last.boundingBox();
    const list = await page.locator('main').boundingBox();
    assert.ok(anchor.y >= list.y && anchor.y + anchor.height <= list.y + list.height + 1);
});

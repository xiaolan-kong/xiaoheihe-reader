const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { changeSetting } = require('./settings-controls.cjs');

const site = 'https://www.xiaoheihe.cn';
const home = site + '/app/bbs/home';
const script = fs.readFileSync(path.join(__dirname, '..', 'xiaoheihe-reader.user.js'), 'utf8');

async function testPage(t, beforeScript = '') {
    const browser = await chromium.launch({
        channel: process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chrome'),
        headless: true,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.addInitScript({ content: `
        if (window === top && location.origin === '${site}') {
            ${beforeScript}
            window.unsafeWindow = window;
            window.GM_info = { script: { version: '${require('../package.json').version}' } };
            window.GM_getValue = (key, fallback) => JSON.parse(localStorage.getItem(key)) ?? fallback;
            window.GM_setValue = (key, value) => localStorage.setItem(key, JSON.stringify(value));
            window.readerMenus = Object.create(null);
            window.GM_registerMenuCommand = (name, callback) => { window.readerMenus[name] = callback; };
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
    const toggle = () => changeSetting(page, 'switch', '隐藏纯插眼评论');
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
        <span class="bbs-new-style-bottom__like" onclick="event.preventDefault();this.textContent='1'">0</span></div></div></div></a></div>`;
}


const boardPath = '/app/topic/link/425422';
const directoryUrl = 'https://api.xiaoheihe.cn/bbs/app/topic/categories';
const directory = [{name:'游戏', children:[{topic_id:425422, name:'Steam', valid:1}]},
    {name:'盒友之家', children:[{topic_id:18745, name:'数码硬件', valid:1}]}];

async function mockCommunity(page, {loading = false} = {}) {
    await page.route(directoryUrl + '**', route => route.fulfill({
        contentType:'application/json', headers:{'access-control-allow-origin':'*'},
        body:JSON.stringify({status:'ok', result:{categories:directory}}),
    }));
    await page.route(site + '/**', route => {
        const pathname = new URL(route.request().url()).pathname;
        if (pathname.endsWith('.svg')) return route.fulfill({ contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' });
        const id = pathname.split('/').pop();
        let content;
        if (pathname === '/app/bbs/home') {
            const cards = Array.from({length:12}, (_, i) => card(101 + i)).join('');
            content = '<section id="page-bbs-community"><div class="content"><main class="list"><div class="hb-bbs-home">' +
                '<div class="bbs-home__topic-list-wrapper"><button class="bbs-home__topic-item"><p class="bbs-home__topic-name">Steam</p></button>' +
                '<button class="bbs-home__topic-item" onclick="location.assign(\'/app/topic/link/7792\')">临时板块</button></div>' +
                '<div class="bbs-home__content-list">' + cards + '</div></div></main><aside class="cpt-right-side">热门社区</aside></div></section>';
        } else if (pathname.startsWith('/app/topic/link/')) {
            const baseId = id === '425422' ? 301 : 501;
            const cards = Array.from({length:12}, (_, i) => card(baseId + i).replace('bbs-home__content-item hb-bbs-home__feed-splitline', 'topic-link__item topic-link__splitline')).join('');
            content = '<section id="page-topic-link"><div class="topic-link__content"><main class="topic-link__main"><div class="topic-link__panel">' +
                '<div class="topic-link__filter-tabs"><button>综合</button></div><div class="topic-link__list">' + cards +
                '</div></div></main><aside class="cpt-right-side topic-link__right">推荐</aside></div></section>';
        } else {
            content = '<div id="page-bbs-link" class="layout-normal"><div class="content"><div class="list">' +
                '<header class="hb-bbs-link__header"><span>作者</span><div class="page-header--right">' +
                '<button class="page-header__share-btn" aria-label="分享"></button></div></header>' +
                '<article class="post__content"><p>完整正文 ' + id + '</p><img src="/image-1.svg" alt="正文配图">' +
                '<p style="margin-top:1100px">正文末段 ' + id + '</p></article><div class="link-comment">全部评论</div></div>' +
                '<aside class="cpt-right-side">相似内容</aside></div></div>';
        }
        const style = '<style>body{margin:0}.nav{position:sticky;top:0;height:64px;z-index:5000;background:white}.nav-content{display:flex;align-items:center;height:100%}' +
            '.content,.topic-link__content,.hb-bbs-link__header{display:flex}main{flex:1;min-width:0}' +
            '.page-header--right{margin-left:auto}.page-header__share-btn{display:block;width:16px;height:16px}' +
            '.bbs-new-style-bottom__main-row,.bbs-new-style-bottom__actions{display:flex;align-items:center}' +
            '.bbs-new-style-bottom__spacer{flex:1}.bbs-new-style-bottom__like{margin-left:14px}</style>';
        const header = '<nav class="nav"><div class="nav-content"><a class="nav-icon" href="/">小黑盒</a>' +
            '<div class="nav-links"><button>社区</button></div><div class="nav-actions"><button class="publish-btn">发布内容</button>' +
            '<details class="nav-user"><summary>头像</summary><a href="/profile">个人主页</a></details></div></div></nav>';
        const loader = loading ? '<style>.website-loading{position:fixed;inset:0;z-index:99999;background:#000}</style><div class="website-loading"></div>' : '';
        return route.fulfill({ contentType:'text/html; charset=utf-8', body:'<!doctype html>' + style + '<div id="app">' + loader + header + content + '</div>' });
    });
}

async function assertLikeBesideComments(card) {
    const comments = await card.locator('.xhr-comment-count').boundingBox();
    const like = await card.locator('.bbs-new-style-bottom__like').boundingBox();
    const gap = like.x - comments.x - comments.width;
    assert.ok(gap >= 0 && gap <= 16, '点赞与评论的横向间距 ' + gap);
    assert.ok(Math.abs(like.y + like.height / 2 - comments.y - comments.height / 2) <= 2, '点赞与评论同排');
}

async function setTabVisible(page, visible) {
    // Headless Chromium keeps all tabs visible. Replay the browser lifecycle independently of its scroll position.
    await page.evaluate(visible => {
        Object.defineProperties(document, {
            visibilityState: {configurable:true, value:visible ? 'visible' : 'hidden'},
            hidden: {configurable:true, value:!visible},
        });
        document.dispatchEvent(new Event('visibilitychange', {bubbles:true}));
    }, visible);
}

test('切回首页与板块列表保持原帖位置，随后可继续阅读', async t => {
    const page = await testPage(t);
    await mockCommunity(page);
    for (const [pathname, list, scroll, id] of [
        [home, '.bbs-home__content-list', '.bbs-home__content-list', 106],
        [site + boardPath, '.topic-link__list', 'html', 306],
    ]) {
        await page.goto(pathname);
        const post = 'a[href="/app/bbs/link/' + id + '"]';
        const feed = page.locator(list);
        if (list === scroll) await feed.evaluate(el => Object.assign(el.style, {height:'580px', overflow:'auto'}));
        const scroller = page.locator(scroll);
        const previous = await page.locator(post).evaluate((a, scroll) => {
            document.querySelector(scroll).scrollTop += a.getBoundingClientRect().top - 260;
            return a.getBoundingClientRect().top;
        }, scroll);
        assert.ok(await scroller.evaluate(el => el.scrollTop > 300));
        await setTabVisible(page, false);
        await scroller.evaluate(el => { el.scrollTop = 0; });
        // Replay the site's return render: the list appears late with one new post above the saved one.
        await feed.evaluate(el => {
            const replacement = el.cloneNode(true), added = replacement.firstElementChild.cloneNode(true);
            added.querySelector('a').setAttribute('href', '/app/bbs/link/9999');
            replacement.prepend(added);
            el.replaceChildren();
            document.addEventListener('visibilitychange', () => setTimeout(() => el.replaceWith(replacement), 80), {once:true});
        });
        await setTabVisible(page, true);
        await page.waitForFunction(({post, previous}) =>
            Math.abs(document.querySelector(post)?.getBoundingClientRect().top - previous) <= 1,
        {post, previous}, {timeout:3000});

        await setTabVisible(page, false);
        await setTabVisible(page, true);
        assert.ok(Math.abs((await page.locator(post).boundingBox()).y - previous) <= 1);
        const target = await scroller.evaluate(el => el.scrollTop + 160);
        const box = await page.locator(post).boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + 12);
        await page.mouse.wheel(0, 160);
        await page.waitForFunction(({scroll, target}) => Math.abs(document.querySelector(scroll).scrollTop - target) <= 1,
            {scroll, target}, {timeout:3000});
        await feed.evaluate(el => el.lastElementChild.append(document.createComment('列表更新')));
        await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        const actual = await scroller.evaluate(el => el.scrollTop);
        assert.ok(Math.abs(actual - target) <= 1, '继续滚动后应停在 ' + target + '，实际 ' + actual);
    }
});

test('浏览器回收标签后恢复原帖，手动刷新仍回顶', async t => {
    const page = await testPage(t, `
        history.scrollRestoration = 'manual';
        if (sessionStorage.getItem('simulate-discard')) {
            Object.defineProperty(document, 'wasDiscarded', {value:true});
            sessionStorage.removeItem('simulate-discard');
        }
    `);
    await mockCommunity(page);
    await page.goto(home);
    const post = 'a[href="/app/bbs/link/106"]';
    const previous = await page.locator(post).evaluate(a => {
        window.scrollBy(0, a.getBoundingClientRect().top - 240);
        return a.getBoundingClientRect().top;
    });
    assert.ok(await page.evaluate(() => scrollY > 300));
    await setTabVisible(page, false);
    await page.evaluate(() => sessionStorage.setItem('simulate-discard', '1'));
    await page.reload();
    assert.equal(await page.evaluate(() => document.wasDiscarded), true);
    await page.waitForFunction(({post, previous}) =>
        Math.abs(document.querySelector(post)?.getBoundingClientRect().top - previous) <= 1,
    {post, previous}, {timeout:3000});
    await page.reload();
    assert.equal(await page.evaluate(() => scrollY), 0);
});

test('精简顶栏保留可操作的个人菜单，跨页、刷新后保留，也可恢复', async t => {
    const page = await testPage(t);
    await mockCommunity(page);
    await page.goto(home);
    const header = page.locator('#app > .nav');
    const toggle = () => changeSetting(page, 'switch', '精简顶栏');
    const publish = header.getByText('发布内容');
    assert.ok(await publish.isVisible());
    await toggle();
    for (const pathname of [home, site + boardPath, site + '/app/bbs/link/101']) {
        await page.goto(pathname);
        assert.equal(await publish.isVisible(), false);
        assert.equal(await header.locator('.nav-links').isVisible(), false);
        for (const width of [390, 1400]) {
            await page.setViewportSize({width, height:850});
            await page.getByRole('link', {name:'小黑盒', exact:true}).click({trial:true});
            await page.getByText('头像', {exact:true}).click();
            await page.getByRole('link', {name:'个人主页'}).click({trial:true});
            await page.getByText('头像', {exact:true}).click();
        }
    }
    await page.reload();
    assert.equal(await publish.isVisible(), false);
    await toggle();
    assert.ok(await publish.isVisible());
    assert.ok(await header.getByRole('button', {name:'社区'}).isVisible());
});

test('卡片点击缩略图及标题直接进入原帖，保留动态评论和点赞排版', async t => {
    const page = await testPage(t);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await mockCommunity(page);
    for (const width of [1400, 390]) {
        await page.setViewportSize({width, height:720});
        await page.goto(home);
        const firstCard = page.locator('.bbs-home__content-item').first();
        await firstCard.getByText('评论 12', {exact:true}).waitFor();
        assert.equal(await page.locator('[data-xhr-action="preview"], #xhr-preview').count(), 0);
        assert.equal(await page.locator('.cpt-right-side').isVisible(), false);
        await assertLikeBesideComments(firstCard);
        const cover = await firstCard.locator('.bbs-content__imgs-wrapper').boundingBox();
        const cardBox = await firstCard.boundingBox();
        assert.ok(width === 1400 ? cover.width > 200 : cover.width < 140, '配图宽度应适配列表');
        assert.ok(cover.y >= cardBox.y && cover.y + cover.height <= cardBox.y + cardBox.height + 1, '配图应落在卡片内');
        if (width === 390) {
            const footer = await firstCard.locator('.bbs-new-style-bottom').boundingBox();
            assert.ok(footer.x + footer.width >= cover.x + cover.width - 1, '窄屏的社区标签可以使用配图下方的空间');
        }
        const status = await page.evaluate(() => {
            let message;
            window.alert = value => { message = value; };
            window.readerMenus['查看本页运行状态']();
            return message;
        });
        assert.ok(status.includes(require('../package.json').version));
        assert.ok(!status.includes('预览'));
        await changeSetting(page, 'switch', '显示推荐右栏');
        await page.reload();
        assert.equal(await page.locator('.cpt-right-side').isVisible(), true);
        await changeSetting(page, 'switch', '显示推荐右栏');
        const listing = page.locator('.bbs-home__content-list');
        await listing.evaluate((el, html) => el.insertAdjacentHTML('beforeend', html), card(202));
        const appended = listing.locator('.bbs-home__content-item').last();
        const sourceCount = appended.locator('.bbs-new-style-bottom__comment');
        const count = appended.locator('.xhr-comment-count');
        await sourceCount.evaluate(el => { el.firstChild.data = '0'; });
        await appended.getByText('评论 0', {exact:true}).waitFor();
        await sourceCount.evaluate(el => { el.firstChild.data = '评论'; });
        await count.waitFor({state:'hidden'});
        await sourceCount.evaluate(el => { el.firstChild.data = '18'; });
        await appended.getByText('评论 18', {exact:true}).waitFor();
        assert.ok(await count.evaluate(el => !el.closest('a,button,[role=button],[role=link]') && el.tabIndex === -1));
        await count.hover();
        assert.equal(await count.evaluate(el => getComputedStyle(el).cursor), 'text');
        await count.click();
        assert.equal(page.url(), home);
        await appended.locator('.bbs-new-style-bottom__like').click();
        assert.equal(await appended.locator('.bbs-new-style-bottom__like').textContent(), '1');
        assert.equal(page.url(), home);
        await appended.getByRole('heading', {name:'标题 202'}).click();
        await page.waitForURL('**/link/202');
        assert.equal(await page.locator('.cpt-right-side').isVisible(), false);
        const jump = await page.getByRole('button', {name:'看评论'}).boundingBox();
        const share = await page.getByRole('button', {name:'分享'}).boundingBox();
        assert.ok(Math.abs(jump.y + jump.height / 2 - share.y - share.height / 2) <= 2);
        await page.getByRole('button', {name:'看评论'}).click();
        await page.waitForFunction(() => document.querySelector('.link-comment')?.getBoundingClientRect().top < innerHeight);
        await page.evaluate(() => window.scrollTo(0, 250));
        assert.ok(await page.evaluate(() => scrollY > 0));
        await page.getByRole('group', {name:'页面工具'}).getByRole('button', {name:'回到顶部'}).click();
        await page.waitForFunction(() => scrollY === 0);
        await page.goto(home);
        await firstCard.getByText('评论 12', {exact:true}).waitFor();
        if (width === 1400) {
            const image = await firstCard.locator('.bbs-content__image img').first().boundingBox();
            await page.mouse.click(image.x + image.width / 2, image.y + image.height / 2);
        } else {
            await firstCard.getByRole('heading', {name:'标题 101'}).click();
        }
        await page.waitForURL('**/link/101');
        assert.equal(await page.getByText('正文末段 101').isVisible(), true);
        assert.equal(await page.locator('#xhr-preview').count(), 0);
    }
    assert.deepEqual(errors, []);
});


test('搜索结果只排三张缩略图，原站查看器从点击位置继续翻到后面的图片', async t => {
    const page = await testPage(t);
    const search = site + '/app/search/list?q=pokecatch';
    await page.route(search, route => route.fulfill({contentType:'text/html; charset=utf-8',
        body:'<div id="app"><div id="page-bbs-list"><div class="bbs-content__imgs-wrapper">' +
            [1, 2, 3].map(i => '<div class="bbs-content__image"><span>图' + i + '</span></div>').join('') +
            '<div class="bbs-content__image-cnt">共4张</div></div></div></div>'}));
    await page.goto(search);
    const urls = [1, 2, 3, 4].map(i => 'https://imgheybox1.max-c.com/bbs/' + i + '.jpg');
    await page.evaluate(imgs => {
        const app = document.querySelector('#app');
        const gallery = app.querySelector('.bbs-content__imgs-wrapper');
        const tiles = imgs.slice(0, 3).map(src => ({src}));
        const parent = {props:{link:{imgs}}};
        const children = [...gallery.querySelectorAll('.bbs-content__image')].map((el, index) => {
            const props = {index, imgs:tiles, useViewer:true};
            el.onclick = () => {
                window.opened = {index:props.index, urls:props.imgs.map(item => item.src ?? item)};
            };
            return {el, component:{parent, props}};
        });
        app._vnode = {el:app, component:{subTree:{el:gallery, children}}};
    }, urls);
    for (const index of [2, 0, 2]) {
        await page.getByText('图' + (index + 1)).click();
        assert.deepEqual(await page.evaluate(() => window.opened), {index, urls});
    }
    assert.equal(await page.locator('.bbs-content__image').count(), 3);
    await page.evaluate(() => { document.querySelector('#app')._vnode = null; });
    await page.getByText('图2').click();
    assert.deepEqual(await page.evaluate(() => window.opened), {index:1, urls:urls.slice(0, 3)});
});

function boardNavigation(page) {
    return page.getByRole('navigation', {name:'社区板块'});
}

async function chooseBoard(page, name) {
    const nav = boardNavigation(page);
    const toggle = nav.getByRole('button', {name:'选择板块'});
    if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
    const links = nav.locator('a').and(nav.getByText(name, {exact:true}));
    await links.first().waitFor({state:'attached'});
    const visibleLink = nav.getByRole('link', {name, exact:true}).first();
    if (!(await visibleLink.isVisible())) {
        const group = links.first().locator('xpath=ancestor::details[1]');
        await group.locator(':scope > summary').click();
    }
    await visibleLink.click();
}

test('左栏切换板块、刷新保留板块并更新内容、回顶支持内层及文档滚动', async t => {
    const page = await testPage(t);
    await mockCommunity(page);
    const nav = boardNavigation(page);
    const pageTools = page.getByRole('group', {name:'页面工具'});
    for (const width of [1400, 390]) {
        await page.setViewportSize({width, height:720});
        await page.goto(home);
        await nav.waitFor();
        const homeCard = page.locator('.bbs-home__content-item').first();
        const sideBox = await nav.boundingBox();
        const postBox = await homeCard.boundingBox();
        if (width === 1400) assert.ok(sideBox.x + sideBox.width <= postBox.x + 1, '桌面板块应位于帖子左侧');
        else assert.ok(postBox.width > width / 2, '窄屏应留出看帖宽度');
        assert.equal(await nav.getByRole('button', {name:/回到顶部|刷新/}).count(), 0);
        const tools = await pageTools.boundingBox();
        if (width === 1400) assert.ok(tools.x >= postBox.x + postBox.width, '工具在帖子列外');
        else assert.ok(tools.y + tools.height <= postBox.y, '工具在导航栏内');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '首页不应横向溢出');
        await chooseBoard(page, 'Steam');
        await page.waitForURL('**' + boardPath);
        await page.getByText('标题 301', {exact:true}).waitFor();
        await assertLikeBesideComments(page.locator('.topic-link__item').first());
        const active = nav.locator('[aria-current="page"]');
        assert.match(await active.textContent(), /Steam/);
        const scroller = width === 1400 ? '.topic-link__list' : 'html';
        if (width === 1400) {
            await page.locator(scroller).evaluate(el => Object.assign(el.style, {height:'500px', overflowY:'auto'}));
        }
        const scrollNode = page.locator(scroller);
        const offset = await scrollNode.evaluate(el => { el.scrollTop = 380; return el.scrollTop; });
        assert.ok(offset > 0);
        await pageTools.getByRole('button', {name:'回到顶部'}).click();
        await page.waitForFunction(selector => document.querySelector(selector).scrollTop <= 1, scroller);
        await page.evaluate(() => { document.documentElement.dataset.testStale = '1'; });
        await Promise.all([page.waitForEvent('domcontentloaded'), pageTools.getByRole('button', {name:'刷新', exact:true}).click()]);
        assert.equal(new URL(page.url()).pathname, boardPath);
        assert.equal(await page.locator('html').getAttribute('data-test-stale'), null);
        await page.getByText('标题 301', {exact:true}).waitFor();
        await chooseBoard(page, '数码硬件');
        await page.waitForURL('**/app/topic/link/18745');
        await page.getByText('标题 501', {exact:true}).waitFor();
        assert.equal(await page.getByText('标题 301', {exact:true}).count(), 0);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '板块不应横向溢出');
        await chooseBoard(page, '推荐首页');
        await page.waitForURL(home);
        t.diagnostic(width + 'px：切换两板、刷新当前板块及从 ' + scroller + ' 回顶通过');
    }
});

test('目录不可用时保留首页已有板块入口和板块页的返回入口', async t => {
    const page = await testPage(t);
    await mockCommunity(page);
    await page.route(directoryUrl + '**', route => route.abort());
    await page.goto(home);
    await boardNavigation(page).getByText('板块目录暂未载入').waitFor();
    await page.locator('.bbs-home__topic-item').first().waitFor();
    await page.goto(site + boardPath);
    await chooseBoard(page, '推荐首页');
    await page.waitForURL(home);
});

test('首次加载、主动刷新及普通链接回退时保留原站加载层并去掉黑底', async t => {
    const page = await testPage(t);
    await mockCommunity(page, {loading:true});
    await page.addInitScript(() => {
        // Sample before the test GM_addStyle shim flushes any styles deferred to DOMContentLoaded.
        window.addEventListener('DOMContentLoaded', () => {
            const loader = document.querySelector('.website-loading');
            if (loader) loader.dataset.startupColor = getComputedStyle(loader).backgroundColor;
        }, {capture:true, once:true});
    });
    async function finishLoading() {
        const loader = page.locator('.website-loading');
        const background = await loader.evaluate(el => {
            if (document.elementFromPoint(innerWidth / 2, innerHeight / 2) !== el) return null;
            return getComputedStyle(el).backgroundColor;
        });
        const rgb = background?.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
        assert.ok(rgb?.slice(1).every(component => Number(component) > 210), '应保留可阻挡点击的浅色不透明加载层，实际为 ' + background);
        assert.equal(await loader.getAttribute('data-startup-color'), background, '启动底色不能等页面加载完成再修正');
        // Simulate the site completing its own load before operating the page underneath.
        await loader.evaluate(el => el.remove());
    }
    await page.goto(home);
    await finishLoading();
    await chooseBoard(page, 'Steam');
    await page.waitForURL(site + boardPath);
    await finishLoading();
    await Promise.all([page.waitForEvent('domcontentloaded'),
        page.getByRole('group', {name:'页面工具'}).getByRole('button', {name:'刷新', exact:true}).click()]);
    await finishLoading();
    await page.goto(site + '/unrelated');
    assert.equal(await page.locator('.website-loading').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(0, 0, 0)');
});

test('快速点选只接受当前路由的硬跳兜底，保留修饰键与原站临时板块入口', async t => {
    const page = await testPage(t);
    await mockCommunity(page);
    await page.goto(home);
    const nav = boardNavigation(page);
    const steam = nav.locator('.xhr-home-boards').getByRole('link', {name:'Steam', exact:true});
    await steam.waitFor();
    await page.evaluate(() => {
        window.routeAttempts = [];
        document.querySelector('#app').__vue_app__ = {config:{globalProperties:{$router:{
            resolve: path => ({href:path, fullPath:path, path, matched:[{path:'/app/topic/link/:id'}]}),
            push: path => new Promise((resolve, reject) => window.routeAttempts.push({path, resolve, reject})),
        }}}};
    });
    // Observe whether the script left the browser's default action available, then cancel it in this test.
    const modified = await steam.evaluate(link => ['ctrl', 'middle'].map(mode => {
        let handled;
        const type = mode === 'middle' ? 'auxclick' : 'click';
        window.addEventListener(type, event => {
            handled = event.defaultPrevented;
            event.preventDefault();
        }, {once:true});
        link.dispatchEvent(new MouseEvent(type, {bubbles:true, cancelable:true, ctrlKey:mode === 'ctrl', button:mode === 'middle' ? 1 : 0}));
        return handled;
    }));
    assert.deepEqual(modified, [false, false]);
    assert.equal(await steam.getAttribute('href'), boardPath);
    assert.equal(await page.evaluate(() => window.routeAttempts.length), 0);
    await steam.click();
    await chooseBoard(page, '数码硬件');
    assert.deepEqual(await page.evaluate(() => window.routeAttempts.map(call => call.path)), [boardPath, '/app/topic/link/18745']);
    // A delayed exception from a superseded click and a guard result must not trigger a full-page navigation.
    await page.evaluate(() => {
        window.routeAttempts[1].resolve({type:4});
        window.routeAttempts[0].reject(Error('superseded'));
    });
    assert.equal(page.url(), home);
    await chooseBoard(page, 'Steam');
    await page.evaluate(() => window.routeAttempts.at(-1).reject(Error('router failed')));
    await page.waitForURL(site + boardPath);
    await page.getByText('标题 301', {exact:true}).waitFor();
    await page.goto(home);
    await nav.getByRole('button', {name:'临时板块', exact:true}).click();
    await page.waitForURL(site + '/app/topic/link/7792');
    await page.getByText('标题 501', {exact:true}).waitFor();
});

test('可设置常用板块，刷新后保留，目录失败时仍可取消', async t => {
    const page = await testPage(t);
    await mockCommunity(page);
    await page.goto(home);
    const nav = boardNavigation(page);
    const settings = nav.getByRole('button', {name:'设置常用板块'});
    const star = nav.getByRole('checkbox', {name:'Steam', exact:true});
    const saved = nav.locator('.xhr-pins-links').getByRole('link', {name:'Steam', exact:true});
    await settings.click();
    await nav.getByRole('searchbox', {name:'查找板块'}).fill('Steam');
    await star.check();
    await nav.getByRole('button', {name:'完成设置'}).click();
    await saved.waitFor();
    assert.equal(await saved.getAttribute('href'), boardPath);
    await page.evaluate(() => sessionStorage.clear());
    await page.route(directoryUrl + '**', route => route.abort());
    await page.reload();
    await saved.waitFor();
    await settings.click();
    await star.uncheck();
    await nav.getByRole('button', {name:'完成设置'}).click();
    await saved.waitFor({state:'detached'});
});

test('带评论锚点的旧网址保留定位，转换后的正文链接走站内路由', async t => {
    const page = await testPage(t);
    await mockCommunity(page);
    await page.goto(site + '/app/bbs/link/101#xhr-comments');
    await page.evaluate(() => {
        const app = document.querySelector('#app');
        const router = {
            resolve: path => ({path, href:path, fullPath:path, matched:[{path:'/app/bbs/link/:id'}]}),
            async push(path) {
                const next = new DOMParser().parseFromString(await (await fetch(path)).text(), 'text/html');
                history.pushState({}, '', path);
                app.querySelector('#page-bbs-community, #page-bbs-link').replaceWith(next.querySelector('#page-bbs-link'));
                window.dispatchEvent(new Event('urlchange'));
            },
        };
        app.__vue_app__ = {config:{globalProperties:{$router:router}}};
        document.documentElement.dataset.navigationMarker = 'original';
    });
    await page.waitForFunction(() => document.querySelector('.link-comment')?.getBoundingClientRect().top < innerHeight);
    assert.equal(await page.locator('html').getAttribute('data-navigation-marker'), 'original');
    await page.locator('.post__content').evaluate(article => {
        const link = document.createElement('a');
        link.setAttribute('href', 'heybox://' + encodeURIComponent(JSON.stringify({linkid:102})));
        link.textContent = '相关原帖';
        article.prepend(link);
    });
    await page.getByRole('link', {name:'相关原帖'}).and(page.locator('a[data-xhr-web-link]')).click();
    await page.waitForURL(site + '/app/bbs/link/102');
    await page.getByText('完整正文 102', {exact:true}).waitFor();
    assert.equal(await page.locator('html').getAttribute('data-navigation-marker'), 'original');
});

test('公开站精简顶栏释放页面高度，三种页宽下登录、页面工具与原站控件互不遮挡', {skip:!process.env.XHR_LIVE}, async t => {
    const page = await testPage(t);
    const cases = [
        [home, '.bbs-community__search-module', '.search-input-wrap input', '.bbs-home__content-item'],
        [site + boardPath, '.topic-link__filter-row', '.topic-link__sorter', '.topic-link__item'],
        [site + '/app/bbs/link/198037382', '.hb-bbs-link__header', '[data-xhr-jump]', '#page-bbs-link > .content > .list'],
    ];
    const toggle = () => changeSetting(page, 'switch', '精简顶栏');
    for (const [url, row, neighbor, content] of cases) {
        await page.goto(url, {waitUntil:'domcontentloaded'});
        const post = row === '.hb-bbs-link__header';
        const first = page.locator(content).first();
        await first.waitFor();
        const actionRow = page.locator(row);
        const neighborSelector = row + ' ' + neighbor;
        await page.locator(neighborSelector).first().waitFor();
        for (const width of [390, 900, 1400]) {
            await page.setViewportSize({width, height:850});
            await page.waitForFunction(w => innerWidth === w, width);
            const normal = await first.boundingBox();
            const normalRow = await actionRow.boundingBox();
            const oldHeader = await page.locator('#app > .nav').boundingBox();
            await toggle();
            const compact = await first.boundingBox();
            const compactRow = await actionRow.boundingBox();
            const gained = normal.y - compact.y;
            assert.ok(gained >= oldHeader.height - 1, width + 'px ' + content + ' 只上移 ' + gained + 'px');
            if (post) {
                assert.ok(compact.height >= normal.height + gained - 2, '帖子内容上移后还应增加可用高度');
            }
            for (const offset of post ? [0] : [0, 500]) {
                await page.evaluate(y => scrollTo({top:y, behavior:'instant'}), offset);
                await page.waitForFunction(y => Math.abs(scrollY - y) <= 1, offset);
                const hits = await page.evaluate(selectors => selectors.map(selector => {
                    const el = document.querySelector(selector);
                    const rect = el.getBoundingClientRect();
                    const front = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
                    return el.contains(front) ? '命中' : front?.id || front?.className || '超出视口';
                }), ['.nav-icon', '.login-btn', '#xhr-page-tools button:last-child', neighborSelector]);
                if (post && hits.includes('t_mask')) {
                    t.diagnostic(width + 'px 匿名原帖显示验证层，此时仅核对布局尺寸');
                } else {
                    assert.deepEqual(hits, Array(4).fill('命中'), row + ' ' + width + 'px scroll=' + offset);
                }
                if (url === home && offset) {
                    await page.locator(neighborSelector).first().click({position:{x:5, y:10}});
                    const panel = actionRow.locator('.search__pull-list');
                    await panel.waitFor();
                    assert.ok(await panel.evaluate(el => {
                        const box = el.getBoundingClientRect();
                        return el.contains(document.elementFromPoint(box.left + 12, box.top + 24));
                    }), '精简模式下搜索建议左侧也应能收到点击');
                    await page.mouse.click(2, 840);
                    await panel.waitFor({state:'hidden'});
                }
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '横向溢出');
            }
            t.diagnostic(width + 'px ' + content + ' 顶部 ' + Math.round(normal.y) + '→' + Math.round(compact.y) +
                '，操作行 ' + Math.round(normalRow.y) + '→' + Math.round(compactRow.y) +
                (post ? '，阅读区高度 ' + Math.round(normal.height) + '→' + Math.round(compact.height) : ''));
            await page.evaluate(() => scrollTo({top:0, behavior:'instant'}));
            await toggle();
            assert.ok(Math.abs((await first.boundingBox()).y - normal.y) <= 1, '完整模式应恢复原位置');
        }
    }
});

test('首页搜索覆盖侧栏，关闭后可继续选择板块', {skip:!process.env.XHR_LIVE}, async t => {
    const page = await testPage(t);
    const nav = boardNavigation(page);
    const search = page.locator('#page-bbs-community .bbs-community__search-module');
    const input = search.getByRole('textbox');
    const panel = search.locator('.search__pull-list');
    await page.goto(home, {waitUntil:'domcontentloaded'});
    await nav.waitFor();
    for (const width of [390, 900, 1440]) {
        await page.setViewportSize({width, height:850});
        await page.waitForFunction(() => document.querySelector('.bbs-home__content-item') &&
            document.scrollingElement.scrollHeight - innerHeight >= 500);
        for (const offset of [0, 500]) {
            await page.evaluate(y => window.scrollTo(0, y), offset);
            await page.waitForFunction(y => Math.abs(scrollY - y) <= 1, offset);
            const [field, sidebar] = await Promise.all([input.boundingBox(), nav.boundingBox()]);
            assert.ok(sidebar.y >= field.y + field.height, '首页目录应停在原站搜索框下方');
            // The left edge previously hit the sticky board menu after scrolling.
            await input.click({position:{x:8, y:12}});
            await panel.locator('.search-pull__found-item, .hot-rank__list-item').first().waitFor();
            assert.ok(await panel.evaluate(el => {
                const rect = el.getBoundingClientRect();
                return el.contains(document.elementFromPoint(rect.left + 24, rect.top + 36));
            }), '搜索下拉的左半边应能收到点击');
            await page.mouse.click(2, 140);
            await panel.waitFor({state:'hidden'});
        }
        if (width === 390) await nav.getByRole('button', {name:'选择板块'}).click();
        await nav.getByRole('button', {name:'设置常用板块'}).click();
        await nav.getByRole('button', {name:'完成设置'}).click();
        if (width === 390) await nav.getByRole('button', {name:'选择板块'}).click();
    }
    await input.fill('Steam');
    const suggestion = panel.locator('button.suggestion__item').first();
    await suggestion.click({position:{x:16, y:12}});
    await page.waitForURL(url => url.pathname === '/app/search/list' && !!url.searchParams.get('q'));
    await page.goBack();
    await input.fill('Steam');
    await input.press('Enter');
    await page.waitForURL(url => url.pathname === '/app/search/list' && url.searchParams.get('q') === 'Steam');
});

test('公开首页三档布局、板块同文档导航与历史、刷新及回顶', {skip:!process.env.XHR_LIVE}, async t => {
    const page = await testPage(t);
    const nav = boardNavigation(page);
    const pageTools = page.getByRole('group', {name:'页面工具'});
    let documents = 0;
    page.on('request', request => {
        if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents++;
    });
    await page.goto(home, {waitUntil:'domcontentloaded'});
    const firstCard = page.locator('.bbs-home__content-item').filter({has:page.locator('.bbs-new-style-bottom__like')})
        .filter({has:page.locator('.xhr-comment-count:not(:empty)')}).first();
    await firstCard.locator('.xhr-comment-count').waitFor({timeout:45000});
    await firstCard.locator('.xhr-comment-count').click();
    assert.equal(page.url(), home);
    await nav.locator('a').filter({hasText:'Steam'}).first().waitFor({state:'attached', timeout:30000});
    const side = page.locator('#page-bbs-community .cpt-right-side');
    assert.equal(await side.isVisible(), false);
    assert.equal(await page.locator('[data-xhr-action="preview"], #xhr-preview').count(), 0);
    for (const width of [390, 900, 1400]) {
        await page.setViewportSize({width, height:900});
        await assertLikeBesideComments(firstCard);
        const box = await firstCard.boundingBox();
        const listTabs = await nav.boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= width + 1);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '实站不应横向溢出');
        if (width === 1400) assert.ok(listTabs.x + listTabs.width <= box.x + 1);
        t.diagnostic('首页 ' + width + 'px：板块导航宽 ' + Math.round(listTabs.width) + 'px、帖子宽 ' + Math.round(box.width) + 'px');
    }
    const initialLoads = documents;
    await nav.getByRole('button', {name:'设置常用板块'}).click();
    await nav.getByRole('searchbox', {name:'查找板块'}).fill('数码硬件');
    await nav.getByRole('checkbox', {name:'数码硬件', exact:true}).check();
    await nav.getByRole('button', {name:'完成设置'}).click();
    await page.evaluate(() => { document.documentElement.dataset.navigationMarker = 'original'; });
    await chooseBoard(page, 'Steam');
    await page.waitForURL('**' + boardPath, {waitUntil:'commit'});
    const feed = page.locator('#page-topic-link .topic-link__list');
    const firstPost = feed.locator('.topic-link__item > a.hb-cpt__bbs-list-content').first();
    await firstPost.waitFor({timeout:45000});
    assert.equal(documents, initialLoads, '从首页切到板块不应重新请求主文档');
    assert.equal(await page.locator('html').getAttribute('data-navigation-marker'), 'original');
    const boardCard = feed.locator('.topic-link__item').filter({has:page.locator('.bbs-new-style-bottom__like')})
        .filter({has:page.locator('.xhr-comment-count:not(:empty)')}).first();
    await boardCard.locator('.xhr-comment-count').click();
    assert.equal(page.url(), site + boardPath);
    for (const width of [390, 1400]) {
        await page.setViewportSize({width, height:900});
        const box = await boardCard.boundingBox();
        assert.ok(box.x >= 0 && box.x + box.width <= width + 1, '实站板块帖子应在视口内');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '实站板块不应横向溢出');
        await assertLikeBesideComments(boardCard);
        if (width === 390) assert.ok(await nav.getByRole('button', {name:'选择板块'}).isVisible());
        t.diagnostic('Steam ' + width + 'px：帖子宽 ' + Math.round(box.width) + 'px');
    }
    assert.match(await firstPost.getAttribute('href'), /\/bbs\/link\/\d+/);
    assert.equal(await page.locator('#page-topic-link .topic-link__right').isVisible(), false);
    const scrolled = await page.evaluate(() => { document.scrollingElement.scrollTop = 500; return document.scrollingElement.scrollTop; });
    assert.ok(scrolled > 0);
    const nativeTop = page.locator('#page-topic-link .scroll-list__top-btn');
    await nativeTop.waitFor({state:'attached'});
    assert.equal(await nativeTop.isVisible(), false);
    assert.equal(await page.getByRole('button', {name:'回到顶部'}).count(), 1);
    await pageTools.getByRole('button', {name:'回到顶部'}).click();
    await page.waitForFunction(() => document.scrollingElement.scrollTop <= 1);
    const steamPosts = await feed.locator('.topic-link__item > a[href]').evaluateAll(links => links.map(link => link.href));
    const pinned = nav.locator('.xhr-pins-links').getByRole('link', {name:'数码硬件', exact:true});
    const hardwarePath = await pinned.getAttribute('href');
    await pinned.click();
    await page.waitForURL(site + hardwarePath, {waitUntil:'commit'});
    await page.waitForFunction(previous => [...document.querySelectorAll('#page-topic-link .topic-link__item > a[href]')]
        .some(link => !previous.includes(link.href)), steamPosts, {timeout:45000});
    await page.goBack({waitUntil:'commit'});
    await page.waitForURL(site + boardPath, {waitUntil:'commit'});
    await nav.locator('a[aria-current="page"]').filter({hasText:'Steam'}).first().waitFor();
    await firstPost.waitFor({timeout:45000});
    await chooseBoard(page, '推荐首页');
    await page.waitForURL(home, {waitUntil:'commit'});
    await firstCard.waitFor({timeout:45000});
    await page.goBack({waitUntil:'commit'});
    await page.waitForURL(site + boardPath, {waitUntil:'commit'});
    await firstPost.waitFor({timeout:45000});
    assert.equal(documents, initialLoads, '固定板块、切板和前后历史应沿用同一文档');
    assert.equal(await page.locator('html').getAttribute('data-navigation-marker'), 'original');
    await Promise.all([page.waitForEvent('domcontentloaded'), pageTools.getByRole('button', {name:'刷新',exact:true}).click()]);
    await firstPost.waitFor({timeout:45000});
    assert.equal(new URL(page.url()).pathname, boardPath);
    assert.equal(documents, initialLoads + 1, '主动刷新只重载一次原站主文档');
    assert.equal(await page.locator('html').getAttribute('data-navigation-marker'), null);
    t.diagnostic('切板、回首页和浏览器后退共新增 0 次主文档请求；主动刷新新增 1 次，Steam 有原站帖子 ' +
        await feed.locator('.topic-link__item > a.hb-cpt__bbs-list-content').count() + ' 篇');
});

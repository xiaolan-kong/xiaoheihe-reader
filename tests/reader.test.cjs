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


const boardPath = '/app/topic/link/425422';
const directoryUrl = 'https://api.xiaoheihe.cn/bbs/app/topic/categories';
const directory = [{name:'游戏', children:[{topic_id:425422, name:'Steam', valid:1}]},
    {name:'盒友之家', children:[{topic_id:18745, name:'数码硬件', valid:1}]}];

async function mockCommunity(page) {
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
                '<div class="bbs-home__topic-list-wrapper"><button class="bbs-home__topic-item"><p class="bbs-home__topic-name">Steam</p></button></div>' +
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
        const header = '<nav class="nav"><div class="nav-content"><a>小黑盒</a><div class="nav-actions"><button>个人中心</button></div></div></nav>';
        return route.fulfill({ contentType:'text/html; charset=utf-8', body:'<!doctype html>' + style + '<div id="app">' + header + content + '</div>' });
    });
}

async function assertLikeBesideComments(card) {
    const comments = await card.getByRole('button', {name:/^评论/}).boundingBox();
    const like = await card.locator('.bbs-new-style-bottom__like').boundingBox();
    const gap = like.x - comments.x - comments.width;
    assert.ok(gap >= 0 && gap <= 16, '点赞与评论的横向间距 ' + gap);
    assert.ok(Math.abs(like.y + like.height / 2 - comments.y - comments.height / 2) <= 2, '点赞与评论同排');
}

test('卡片点击缩略图及标题直接进入原帖，保留动态评论和点赞排版', async t => {
    const page = await testPage(t);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await mockCommunity(page);
    for (const width of [1400, 390]) {
        await page.setViewportSize({width, height:720});
        await page.goto(home);
        const firstCard = page.locator('.bbs-home__content-item').first();
        await firstCard.getByRole('button', {name:'评论 12'}).waitFor();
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
        await page.evaluate(() => window.toggleReaderSidebar());
        await page.reload();
        assert.equal(await page.locator('.cpt-right-side').isVisible(), true);
        await page.evaluate(() => window.toggleReaderSidebar());
        const listing = page.locator('.bbs-home__content-list');
        await listing.evaluate((el, html) => el.insertAdjacentHTML('beforeend', html), card(202));
        const appended = listing.locator('.bbs-home__content-item').last();
        await appended.locator('.bbs-new-style-bottom__comment').evaluate(el => { el.firstChild.data = '18'; });
        await appended.getByRole('button', {name:'评论 18'}).waitFor();
        await appended.getByRole('button', {name:'评论 18'}).click();
        await page.waitForURL('**/link/202#xhr-comments');
        await page.waitForFunction(() => document.querySelector('.link-comment')?.getBoundingClientRect().top < innerHeight);
        assert.equal(await page.locator('.cpt-right-side').isVisible(), false);
        const jump = await page.getByRole('button', {name:'看评论'}).boundingBox();
        const share = await page.getByRole('button', {name:'分享'}).boundingBox();
        assert.ok(Math.abs(jump.y + jump.height / 2 - share.y - share.height / 2) <= 2);
        await page.evaluate(() => window.scrollTo(0, 250));
        assert.ok(await page.evaluate(() => scrollY > 0));
        await page.getByRole('group', {name:'页面工具'}).getByRole('button', {name:'回到顶部'}).click();
        await page.waitForFunction(() => scrollY === 0);
        await page.goto(home);
        await firstCard.getByRole('button', {name:'评论 12'}).waitFor();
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
    await page.locator('.bbs-home__topic-item').waitFor();
    await page.goto(site + boardPath);
    await chooseBoard(page, '推荐首页');
    await page.waitForURL(home);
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
test('公开首页三档布局与实际 Steam 版块的帖子、刷新及回顶', {skip:!process.env.XHR_LIVE}, async t => {
    const page = await testPage(t);
    const nav = boardNavigation(page);
    const pageTools = page.getByRole('group', {name:'页面工具'});
    await page.goto(home, {waitUntil:'domcontentloaded'});
    const firstCard = page.locator('.bbs-home__content-item').filter({has:page.locator('.bbs-new-style-bottom__like')}).first();
    await firstCard.getByRole('button', {name:/^评论/}).waitFor({timeout:45000});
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
    await chooseBoard(page, 'Steam');
    await page.waitForURL('**' + boardPath);
    const feed = page.locator('#page-topic-link .topic-link__list');
    const firstPost = feed.locator('.topic-link__item > a.hb-cpt__bbs-list-content').first();
    await firstPost.waitFor({timeout:45000});
    const boardCard = feed.locator('.topic-link__item').filter({has:page.locator('.bbs-new-style-bottom__like')}).first();
    await boardCard.getByRole('button', {name:/^评论/}).waitFor();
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
    await Promise.all([page.waitForEvent('domcontentloaded'), pageTools.getByRole('button', {name:'刷新',exact:true}).click()]);
    await firstPost.waitFor({timeout:45000});
    assert.equal(new URL(page.url()).pathname, boardPath);
    t.diagnostic('Steam 有原站帖子 ' + await feed.locator('.topic-link__item > a.hb-cpt__bbs-list-content').count() + ' 篇，刷新保留板块，回顶后文档偏移为零');
});

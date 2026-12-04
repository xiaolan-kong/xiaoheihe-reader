const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright-core');

test('浏览器和页面按钮刷新都回顶，保留首次评论定位、历史位置及主动阅读', async t => {
    const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chrome')});
    t.after(() => browser.close());
    const page = await browser.newPage({viewport:{width:1440, height:900}});
    const script = fs.readFileSync(path.join(__dirname, '..', 'xiaoheihe-reader.user.js'), 'utf8');
    const url = 'https://www.xiaoheihe.cn/app/bbs/link/101#xhr-comments';
    await page.route('https://www.xiaoheihe.cn/**', route => route.fulfill({contentType:'text/html; charset=utf-8', body:`
        <!doctype html><style>body{height:2500px;margin:0}#panel{height:360px;overflow:auto}.post__content{height:1500px}</style>
        <div id="app"><div class="nav"><div class="nav-content"></div></div>
        <section id="page-bbs-link"><main id="panel"><article class="post__content">正文</article>
        <section class="link-comment">评论</section></main></section></div>`}));
    await page.addInitScript({content:`
        window.GM_getValue=(_, fallback)=>fallback;
        window.GM_registerMenuCommand=()=>{};
        window.GM_addStyle=css=>{const add=()=>{const el=document.createElement('style');el.textContent=css;
            (document.head||document.documentElement).append(el);};
            if(document.documentElement)add();else document.addEventListener('DOMContentLoaded',add,{once:true});};
        ${script}`});
    const offsets = () => page.evaluate(() => [window.scrollY, document.querySelector('#panel').scrollTop]);
    async function restoreOldPosition() {
        await page.evaluate(async () => {
            window.scrollTo(0, 480);
            document.querySelector('#panel').scrollTop = 720;
            await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        });
    }
    await page.goto(url);
    assert.ok((await offsets())[1] > 0, '首次访问旧评论链接仍应定位评论');
    await restoreOldPosition();
    assert.deepEqual(await offsets(), [480, 720]);
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', {name:'刷新', exact:true}).click()]);
    assert.equal(page.url(), url);
    assert.equal(await page.evaluate(() => performance.getEntriesByType('navigation')[0].type), 'reload');
    assert.deepEqual(await offsets(), [0, 0], '刷新应从正文顶端开始');
    await restoreOldPosition();
    assert.deepEqual(await offsets(), [0, 0], '延迟恢复也不应把首帖滚出视口');
    await page.keyboard.press('ArrowDown');
    await restoreOldPosition();
    const [pageTop, panelTop] = await offsets();
    assert.ok(pageTop >= 480 && panelTop === 720, '用户开始浏览后可以正常滚动');
    await page.reload();
    assert.equal(await page.evaluate(() => performance.getEntriesByType('navigation')[0].type), 'reload');
    assert.deepEqual(await offsets(), [0, 0], '浏览器刷新含评论锚点的帖子也须从顶部开始');
    await restoreOldPosition();
    assert.deepEqual(await offsets(), [0, 0], '原生刷新应抵消网页随后还原的外层和内层位置');

    await Promise.all([page.waitForEvent('load'), page.getByRole('button', {name:'刷新', exact:true}).click()]);
    await page.waitForTimeout(1250);
    await restoreOldPosition();
    assert.deepEqual(await offsets(), [480, 720], '首屏稳定后，即便没有键鼠事件也须允许程序性阅读滚动');

    await Promise.all([page.waitForEvent('load'), page.getByRole('button', {name:'刷新', exact:true}).click()]);
    await page.evaluate(() => {
        const article = document.querySelector('article');
        article.style.height = '1500px';
        article.className = '';
        document.querySelector('.link-comment').remove();
    });
    await page.waitForTimeout(1250);
    await page.evaluate(() => {
        const old = document.querySelector('article'), loaded = old.cloneNode();
        loaded.className = 'post__content';
        old.replaceWith(loaded);
        window.scrollTo(0, 480);
        document.querySelector('#panel').scrollTop = 720;
    });
    await page.waitForFunction(() => !window.scrollY && !document.querySelector('#panel').scrollTop);
    await restoreOldPosition();
    assert.deepEqual(await offsets(), [480, 720], '迟到的正文只应触发一次复位');

    for (const [pathname, root, item] of [
        ['/app/bbs/home', 'page-bbs-community', 'bbs-home__content-item'],
        ['/app/topic/link/425422', 'page-topic-link', 'topic-link__item'],
    ]) {
        const address = new URL(pathname, url).href;
        await page.route(address, route => route.fulfill({contentType:'text/html; charset=utf-8', body:`
            <!doctype html><style>body{height:2500px;margin:0}#panel{height:360px;overflow:auto}</style>
            <section id="${root}"><main id="panel"><article class="${item}" style="height:1500px">首帖</article></main></section>`}));
        await page.goto(address);
        await restoreOldPosition();
        assert.deepEqual(await offsets(), [480, 720]);
        await page.reload();
        await restoreOldPosition();
        assert.deepEqual(await offsets(), [0, 0], pathname + ' 原生刷新应同时抵消文档和帖子区域滚动');
        await page.keyboard.press('Escape');
        await restoreOldPosition();
    }

    const search = new URL('/app/search', url).href;
    await page.goto(search);
    await page.goBack();
    assert.equal((await offsets())[0], 480, '后退至刚刚重载过的板块仍应还原阅读位置');
    await page.goForward();
    assert.equal(page.url(), search);
    await page.reload();
    await restoreOldPosition();
    assert.deepEqual(await offsets(), [480, 720], '非阅读页面的刷新不应接管滚动');
});

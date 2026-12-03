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
            window.GM_getValue = (key, fallback) => JSON.parse(localStorage.getItem(key)) ?? fallback;
            window.GM_setValue = (key, value) => localStorage.setItem(key, JSON.stringify(value));
            window.GM_registerMenuCommand = (name, callback) => { window.toggleReaderSidebar = callback; };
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

function card(id) {
    const pictures = [1, 2, 3, 4].map(n =>
        `<div class="bbs-content__image"><img src="/image-${n}.svg"></div>`).join('');
    return `<div class="bbs-home__content-item"><a class="hb-cpt__bbs-list-content" href="/app/bbs/link/${id}">
        <h2 class="bbs-content__title">标题 ${id}</h2><p class="bbs-content__content">摘要 ${id}</p>
        <div class="bbs-content__imgs-wrapper">${pictures}<span class="bbs-content__image-cnt">共4张</span></div>
        <span class="content-list__comment">12</span></a></div>`;
}

test('推荐栏开关、动态卡片、正文与图片预览、评论入口', async t => {
    const page = await testPage(t);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route(site + '/**', route => {
        const pathname = new URL(route.request().url()).pathname;
        if (pathname.endsWith('.svg')) return route.fulfill({ contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>' });
        const id = pathname.split('/').pop();
        const content = id === '303' ? '<iframe title="安全验证" src="about:blank"></iframe>' :
            pathname === '/app/bbs/home' ?
            `<div id="page-bbs-community"><div class="content"><main class="list">${card(101)}</main>
             <aside class="cpt-right-side">热门社区</aside></div></div>` :
            `<div id="page-bbs-link" class="layout-normal"><div class="content"><div class="list">
             <header class="page-header--right"></header><article class="post__content" style="min-height:1300px">
             完整正文 ${id}</article><div class="link-comment">全部评论</div></div>
             <aside class="cpt-right-side">相似内容</aside></div></div>`;
        return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html>' + content });
    });
    await page.goto(home);
    const side = page.locator('.cpt-right-side');
    const preview = page.locator('[data-xhr-action="preview"]');
    await preview.first().waitFor();
    assert.equal(await side.isVisible(), false);
    await page.evaluate(() => window.toggleReaderSidebar());
    await page.reload();
    assert.equal(await side.isVisible(), true);
    await page.evaluate(() => window.toggleReaderSidebar());
    await page.locator('main').evaluate((el, html) => el.insertAdjacentHTML('beforeend', html), card(202));
    await preview.nth(1).waitFor();
    assert.equal(await preview.count(), 2);
    await page.locator('.content-list__comment').nth(1).evaluate(el => { el.firstChild.data = '18'; });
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
        assert.equal((await article.innerText()).trim(), '完整正文 ' + id);
        await page.getByRole('button', { name: '关闭预览' }).click();
        await page.locator('dialog').waitFor({ state: 'detached' });
        assert.equal(await preview.nth(index).evaluate(el => el === document.activeElement), true);
    }
    await page.locator('main').evaluate((el, html) => el.insertAdjacentHTML('beforeend', html), card(303));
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

test('公开小黑盒首页、原帖预览和进入评论', { skip: !process.env.XHR_LIVE }, async t => {
    const page = await testPage(t);
    await page.goto(home, { waitUntil: 'domcontentloaded' });
    const preview = page.locator('[data-xhr-action="preview"]').first();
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

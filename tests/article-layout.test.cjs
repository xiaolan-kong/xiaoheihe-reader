const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright-core');

test('详情正文按桌面列宽排版，内联尺寸长图等比缩放并保留原图点击', async t => {
    const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chrome')});
    t.after(() => browser.close());
    const page = await browser.newPage();
    const photo = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="1200"><rect width="400" height="1200" fill="teal"/></svg>');
    await page.route('https://www.xiaoheihe.cn/app/bbs/link/123', route => route.fulfill({contentType:'text/html; charset=utf-8', body:`<!DOCTYPE html>
        <style>
            * { box-sizing:border-box; } body { margin:0; } #page-bbs-link { margin:auto; }
            .hb-bbs-post .post__content .text { margin-top:12px; font-size:16px; line-height:25px; }
            .post__header-image { position:relative; width:100%; padding-bottom:53.18%; }
            .post_header-image-item { position:absolute; width:100%; height:100%; }
        </style>
        <section id="page-bbs-link" class="layout-normal"><div class="hb-bbs-post">
            <div class="post__header-image"><img class="post_header-image-item" src="${photo}"></div>
            <article class="post__container"><h1 class="link-section-title">桌面阅读</h1>
                <div class="post__content"><div class="hb-article">
                    <h2 class="main-title">正文小节</h2><p class="text">图文说明<img width="16" height="16" src="${photo}" alt="表情"></p>
                    <div class="com-game-card"><img src="${photo}" width="100" height="64" alt="游戏封面"></div>
                    <div class="img" onclick="this.dataset.opened='yes'"><div class="img-media" style="width:100%;height:1800px">
                    <img class="img-item" src="${photo}" style="width:100%;height:1800px"></div><p class="img-desc">图注</p></div>
                </div></div></article>
            <div class="link-comment"><p class="comment-item__content">评论</p></div>
        </div></section>`}));
    await page.goto('https://www.xiaoheihe.cn/app/bbs/link/123');
    await page.evaluate(() => Object.assign(window, {
        GM_getValue:(_, fallback) => fallback, GM_registerMenuCommand() {},
        GM_addStyle:css => { const style = document.createElement('style'); style.textContent = css; document.head.append(style); },
    }));
    await page.addScriptTag({path:path.join(__dirname, '..', 'xiaoheihe-reader.user.js')});
    const pixels = selector => page.locator(selector).evaluate(el => getComputedStyle(el).fontSize);
    for (const width of [1400, 390]) {
        await page.setViewportSize({width, height:800});
        const media = await page.locator('.img-media').boundingBox();
        const image = await page.locator('.img-item').boundingBox();
        assert.ok(await page.locator('.post__content').evaluate(el => el.clientWidth <= 704));
        assert.equal(await pixels('.text'), '15px');
        assert.equal(await pixels('h1'), '20px');
        assert.equal(await pixels('h2'), '17px');
        assert.equal(await pixels('.img-desc'), '12px');
        assert.equal(await pixels('.comment-item__content'), '14px');
        assert.equal((await page.getByAltText('表情').boundingBox()).width, 16);
        assert.equal((await page.getByAltText('游戏封面').boundingBox()).width, 100);
        assert.ok(media.height <= 440 && Math.abs(media.height - image.height) <= 1);
        assert.ok(Math.abs(image.height / image.width - 3) < 0.01);
        assert.ok((await page.locator('.post__header-image').boundingBox()).height <= 260);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
        await page.locator('.img-item').click();
        assert.equal(await page.locator('.img').getAttribute('data-opened'), 'yes');
    }
});

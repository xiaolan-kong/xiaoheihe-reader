const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { changeSetting } = require('./settings-controls.cjs');

const scriptPath = path.join(__dirname, '..', 'xiaoheihe-reader.user.js');
const browserChannel = process.env.BROWSER_CHANNEL || (process.platform === 'win32' ? 'msedge' : 'chrome');

async function installReader(page, script = scriptPath) {
    await page.evaluate(() => Object.assign(window, {
        readerMenus:{}, GM_getValue:(_, fallback) => fallback, GM_setValue() {},
        GM_registerMenuCommand(name, callback) { window.readerMenus[name] = callback; },
        GM_addStyle:css => { const style = document.createElement('style'); style.textContent = css; document.head.append(style); },
    }));
    await page.addScriptTag({path:script});
}

test('详情正文按桌面列宽排版，内联尺寸长图等比缩放并保留原图点击', async t => {
    const browser = await chromium.launch({channel:browserChannel});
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
    await installReader(page);
    const pixels = selector => page.locator(selector).evaluate(el => getComputedStyle(el).fontSize);
    for (const width of [1400, 390]) {
        await page.setViewportSize({width, height:800});
        const media = await page.locator('.img-media').boundingBox();
        const image = await page.locator('.img-item').boundingBox();
        const prose = await page.locator('.post__content').boundingBox();
        assert.ok(prose.width <= Math.min(width, 960) && (width < 800 || prose.width >= 880));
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

const paragraphs = [
    '这篇笔记整理了几个日常打理头发的方法。为了能看清每个步骤，多张配图可以对照着看，长文也可以从头连续读下来。',
    '1. 洗头与日常护理\n夏天和冬天可以根据活动量选择不同的频率。决定洗头以后，先把头发充分打湿，再做后续护理。',
    '洗完用毛巾轻轻按干水分，再用吹风机。整理发尾时，可以先试一小束，看看干透后的形状和自己喜欢的有什么区别。',
    '2. 使用直发板\n先把头发分区夹起来，留出要整理的一层。把头发拉直以后再定型，方向不同，出来的弧度也不一样。',
    '第一次尝试时先从小幅度开始，观察卷的朝向。头发长度、力度和放下头发的角度都会影响发尾，可以对照左边的配图。',
    '3. 用梳子分区\n分发之前先用梳子理顺，再根据头发本身的分界调整。发旋附近一般需要单独照顾，然后继续往发尾梳。',
    '4. 固定发束\n图一和图二展示了两种方向。可以用夹子把一小束头发别在耳后，等形状固定好再取下来。',
    '5. 根据头型调整\n可以从额角、耳后和脑后逐一看起，先找到适合自己的分区。每次只改一处，再看整体效果。',
    '6. 分层处理发尾\n外层和内层可以留出一点长度差。先放下最里面一层，对着镜子看它自然垂落的位置，再逐层处理。',
    '7. 最后定型\n想保留自然的线条，可以等头发凉下来再轻轻整理。多试几次，记住自己觉得最顺手的做法。',
    '以上是这次的记录，下一次尝试新的方法也可以继续沿用这些步骤。',
];
const imageText = paragraphs.join('\n\n\n');

function imagePostFixture({pageMasks = false} = {}) {
    const photos = ['#506e76', '#b08771'].map((color, index) => 'data:image/svg+xml,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500" viewBox="0 0 400 500">' +
        '<rect width="400" height="500" fill="' + color + '"/><circle cx="285" cy="135" r="68" fill="#ebdabe"/>' +
        '<path d="M0 305L110 199l136 140 64-68 90 83v146H0z" fill="#263f46"/>' +
        '<path d="M0 400l133-83 162 88 105-36v131H0z" fill="#92afb0"/>' +
        '<text x="30" y="60" fill="white" font-family="sans-serif" font-size="20">0' + (index + 1) + ' / 02</text></svg>'));
    return `<!DOCTYPE html><meta charset="utf-8"><style>
      *{box-sizing:border-box} body{margin:0;background:#f7f8f9;color:#19232a;font:15px system-ui}
      #page-bbs-link{margin:16px auto;width:calc(100% - 24px);max-width:1032px;background:white;border-radius:8px}
      #page-bbs-link > .content{display:flex;gap:16px}.content > .list{flex:1}.cpt-right-side{width:32%}
      .hb-bbs-link{height:calc(100dvh - 32px);display:flex;flex-direction:column}
      .hb-bbs-link__header,.hb-bbs-link__reply-target{flex:none;display:flex;justify-content:space-between;align-items:center;padding:0 20px;height:48px;background:white}
      .hb-bbs-link__reply-target{padding-inline:16px}
      .hb-bbs-link__container{overflow:auto;min-height:0;flex:1;padding:0 16px;scrollbar-width:none}
      @media(max-width:460px){.hb-bbs-link__container{padding:0}}
      .header-image__container{height:50vh;overflow:hidden;background:#f5f7f8}
      .swiper-wrapper,.swiper-slide,.header-image__item-image{height:100%}.header-image__item-image img{width:100%;height:100%;object-fit:contain}
      .header-image__container{position:relative}.header-image__right-btn{position:absolute;right:8px;top:48%}
      .header-image-pagination{text-align:center;color:#71818c;font-size:12px}
      .image-text__container{padding:16px 12px}.link-section-user{display:flex;align-items:center;gap:8px;font-size:13px;color:#65727a}
      .author-avatar{width:32px;height:32px;background:rgb(87,143,179)}.link-section-user button{margin-left:auto}
      .image-text__content{white-space:break-spaces;margin-top:12px;font-size:16px;line-height:25px}
      .link-section-title{margin:10px 0}
      .comment__comment-header{font-size:15px;padding-left:12px}
      .link-comment__comment-item{width:100%;padding:16px 16px 16px 0;border-block:1px solid #f0f2f4}
      .comment-item__content-container{padding-left:56px}.comment-children-item{background:#f7f8fa;padding:4px 10px;border-radius:6px}
      .link-reply{display:flex;align-items:center;gap:12px;width:100%}.link-reply input{flex:1;min-width:0;border:none;background:#f5f7f8;padding:8px}
      .hb-bbs-link__reply-target{border-top:1px solid #eceff1;font-size:13px;color:#717d85}
      button{cursor:pointer}
      @media(max-width:460px){.link-reply{position:fixed;left:0;bottom:0;width:100%}}
      ${pageMasks ? `
        #app > .nav{height:64px;position:sticky;top:0;background:white}
        .hb-bbs-link{height:auto}.hb-bbs-link__container{overflow:visible}
        .hb-bbs-link__header{position:sticky;top:80px;z-index:501;height:52px}
        .hb-bbs-link__reply-target{position:sticky;bottom:0}
        .link-comment{min-height:110vh}
      ` : ''}
      </style><div id="app">${pageMasks ? '<nav class="nav"><div class="nav-content"></div></nav>' : ''}
      <section id="page-bbs-link" class="layout-normal"><div class="content"><div class="list"><div class="hb-bbs-link">
      <header class="hb-bbs-link__header${pageMasks ? ' hb-cpt-page-header' : ''}">‹　返回<div class="page-header--right"></div></header>
      <main class="hb-bbs-link__container${pageMasks ? ' hb-cpt__scroll-list' : ''}"><div class="hb-bbs-link__content">
      <article class="hb-bbs-image-text"><div class="image-text__header-image"><div class="header-image__container">
      <div class="swiper-wrapper">${photos.map((photo, i) => `<div class="header-image__item swiper-slide" ${i ? 'hidden' : ''}>
      <div class="header-image__item-image"><img src="${photo}" alt="第${i + 1}张图"></div></div>`).join('')}</div>
      <button class="header-image__right-btn" aria-label="下一张">›</button></div><div class="header-image-pagination">● ·</div></div>
      <div class="image-text__container"><div class="link-section-user"><span class="author-avatar"></span>阅读排版样例<button>关注</button></div><h1 class="link-section-title">日常头发打理笔记</h1>
      <div class="image-text__content"></div></div></article><section class="link-comment"><h2 class="comment__comment-header">全部评论</h2>
      <div class="link-comment__comment-item"><div class="comment-item__content-container"><strong>盒友甲</strong><p class="comment-item__content">图里的步骤在桌面上看得更清楚了。</p>
      <div class="comment-children-item"><p class="children-item__comment-content">盒友乙 回复 盒友甲：我也试了第二步。</p></div></div></div></section></div></main>
      <footer class="hb-bbs-link__reply-target"><div class="link-reply"><input aria-label="写评论" placeholder="评论"><button>收藏</button></div></footer></div></div>
      <aside class="cpt-right-side">推荐</aside></div></section></div>
      <dialog aria-label="原图"><img alt="查看配图" height="240"><button>关闭</button></dialog>
      <script>
      document.querySelector('.image-text__content').textContent=${JSON.stringify(pageMasks ? [imageText, imageText, imageText].join('\n\n') : imageText)};
      const slides=[...document.querySelectorAll('.swiper-slide')], viewer=document.querySelector('dialog');
      document.querySelector('.header-image__right-btn').onclick=()=>slides.forEach(slide=>slide.hidden=!slide.hidden);
      for(const slide of slides) slide.onclick=()=>{viewer.querySelector('img').src=slide.querySelector('img').src;viewer.showModal()};
      viewer.querySelector('button').onclick=()=>viewer.close();
      </script>`;
}

async function readingMetrics(page) {
    return page.evaluate(() => {
        const gallery = document.querySelector('.image-text__header-image').getBoundingClientRect();
        const body = document.querySelector('.image-text__content');
        const prose = body.getBoundingClientRect();
        const article = document.querySelector('.hb-bbs-image-text').getBoundingClientRect();
        const bottom = document.querySelector('.hb-bbs-link__reply-target').getBoundingClientRect().top;
        const lines = new Set(), walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
            if (!walker.currentNode.textContent.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(walker.currentNode);
            for (const rect of range.getClientRects())
                if (rect.width > 0 && rect.bottom <= bottom) lines.add(Math.round(rect.top));
        }
        return {panel:Math.round(document.querySelector('#page-bbs-link').getBoundingClientRect().width),
            prose:Math.round(prose.width), textTop:Math.round(prose.top), bodyHeight:Math.round(prose.height),
            articleHeight:Math.round(article.height), visibleLines:lines.size,
            beside:gallery.right <= prose.left && prose.top < gallery.bottom,
            stacked:prose.top >= gallery.bottom};
    });
}

test('原站顶部装饰不盖住头像和配图，文档滚动后相册停在帖头下方', async t => {
    const browser = await chromium.launch({channel:browserChannel});
    t.after(() => browser.close());
    const page = await browser.newPage({viewport:{width:1440,height:850}});
    const url = 'https://www.xiaoheihe.cn/app/bbs/link/123';
    await page.route(url, route => route.fulfill({contentType:'text/html; charset=utf-8', body:imagePostFixture({pageMasks:true})}));
    await page.goto(url);
    await installReader(page);
    // The site inserts these fixed, non-interactive paint layers after mounting the post.
    await page.evaluate(() => {
        const frame = document.createElement('div');
        frame.dataset.maskFrame = '';
        for (const [name, y, height, background, z] of [
            ['top-bg','top:0',88,'#f7f8f9',20], ['top-edge','top:80px',8,'white',21],
            ['bottom-edge','bottom:8px',8,'white',21], ['bottom-bg','bottom:0',8,'#f7f8f9',20],
        ]) {
            const mask = document.createElement('div');
            mask.dataset.mask = name;
            mask.style.cssText = 'position:fixed;pointer-events:none;left:120px;width:1200px;' +
                y + ';height:' + height + 'px;background:' + background + ';z-index:' + z;
            frame.append(mask);
        }
        document.querySelector('#page-bbs-link').append(frame);
    });
    const toggle = () => changeSetting(page, 'switch', '精简顶栏');
    const shotDir = process.env.XHR_DETAIL_SHOT_DIR;
    for (const compact of [true, false]) {
        await toggle();
        await page.evaluate(() => scrollTo(0, 0));
        const author = await page.locator('.author-avatar').boundingBox();
        const gallery = await page.locator('.header-image__container').boundingBox();
        const png = await page.screenshot();
        const samples = await page.evaluate(async ({png, points}) => {
            const img = new Image();
            img.src = 'data:image/png;base64,' + png;
            await img.decode();
            const ctx = document.createElement('canvas').getContext('2d');
            return points.map(([x, y]) => {
                ctx.drawImage(img, Math.floor(x), Math.floor(y), 1, 1, 0, 0, 1, 1);
                return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).join(',');
            });
        }, {png:png.toString('base64'), points:[[author.x + 5, author.y + 2], [gallery.x + 12, gallery.y + 8]]});
        assert.equal(samples[0], '87,143,179', '作者头像上缘的实际像素，精简=' + compact);
        assert.ok(['80,110,118','245,247,248'].includes(samples[1]), '首图上缘的实际像素 ' + samples[1]);
        await page.getByRole('button', {name:'关注'}).click({trial:true});
        if (shotDir && compact) await page.screenshot({path:path.join(shotDir, 'post-header-replay-055.png')});
        await page.evaluate(() => scrollTo(0, 220));
        assert.equal(await page.evaluate(() => scrollY), 220);
        const header = await page.locator('.hb-bbs-link__header').boundingBox();
        const pinned = await page.locator('.header-image__container').boundingBox();
        assert.ok(pinned.y >= header.y + header.height, '滚动后相册 ' + pinned.y + ' 应在帖头下缘 ' + (header.y + header.height) + ' 之后');
        await page.getByRole('button', {name:'看评论'}).click();
        const comments = await page.getByRole('heading', {name:'全部评论'}).boundingBox();
        assert.ok(comments.y >= header.y + header.height - 1 && comments.y < 850,
            '看评论后标题 y=' + comments.y + '，帖头下缘=' + (header.y + header.height) + '，精简=' + compact);
    }
    assert.ok(await page.locator('[data-mask="top-bg"]').isVisible(), '恢复完整模式的原生装饰');
    assert.ok(await page.locator('[data-mask="bottom-bg"]').isVisible(), '保留底部装饰');
});

test('全部评论、楼中楼与输入栏跟随帖子主栏，在窄窗和恢复推荐栏后仍可阅读', async t => {
    const browser = await chromium.launch({channel:browserChannel});
    t.after(() => browser.close());
    const page = await browser.newPage();
    const url = 'https://www.xiaoheihe.cn/app/bbs/link/123';
    await page.route(url, route => route.fulfill({contentType:'text/html; charset=utf-8', body:imagePostFixture()}));
    await page.goto(url);
    await installReader(page);
    for (const [width, sidebar] of [[1440,false], [390,false], [1440,true]]) {
        await page.setViewportSize({width, height:900});
        if (sidebar) await changeSetting(page, 'switch', '显示推荐右栏');
        assert.equal(await page.locator('.cpt-right-side').isVisible(), sidebar);
        const box = selector => page.locator(selector).boundingBox();
        const column = await box('.content > .list');
        if (width === 1440 && !sidebar) assert.equal(column.width, 1200);
        const content = await box('.hb-bbs-link__content');
        for (const selector of ['.link-comment', '.link-comment__comment-item', '.link-reply', '.hb-bbs-link__reply-target']) {
            const rect = await box(selector);
            const target = selector === '.hb-bbs-link__reply-target' ? column : content;
            assert.ok(Math.abs(rect.x - target.x) <= 1 && Math.abs(rect.width - target.width) <= 1,
                selector + ' 实宽 ' + rect.width + '，可用宽度 ' + target.width);
        }
        const nested = await box('.comment-children-item');
        assert.equal(nested.x - content.x, 56, '楼中楼保留头像缩进');
        assert.equal(nested.x + nested.width, content.x + content.width - 16);
        await page.getByRole('button', {name:'看评论'}).click();
        if (process.env.XHR_DETAIL_SHOT_DIR && width === 1440 && !sidebar) {
            const section = await box('.link-comment');
            const footer = await box('.hb-bbs-link__reply-target');
            await page.screenshot({path:path.join(process.env.XHR_DETAIL_SHOT_DIR, 'post-comments-replay-055.png'),
                clip:{x:column.x, y:section.y, width:column.width, height:footer.y + footer.height - section.y}});
        }
        await page.getByRole('textbox', {name:'写评论'}).fill('输入测试');
        assert.equal(await page.getByRole('textbox', {name:'写评论'}).inputValue(), '输入测试');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
});

test('短帖的输入栏贴近主栏底部，迟到的评论仍能滚动读到最后一条', async t => {
    const browser = await chromium.launch({channel:browserChannel});
    t.after(() => browser.close());
    const page = await browser.newPage();
    const url = 'https://www.xiaoheihe.cn/app/bbs/link/123';
    // Native document layout: the list has the viewport minimum; the reply target is sticky inside the post.
    await page.route(url, route => route.fulfill({contentType:'text/html; charset=utf-8', body:`<!DOCTYPE html>
        <style>
          *{box-sizing:border-box}body{margin:0}.nav{height:64px}
          .layout-normal{max-width:1032px;margin:0 auto;padding:16px 0}
          .layout-normal .content{display:flex;gap:16px}
          .layout-normal .content .list{flex:1;width:0;min-height:calc(100vh - 96px)}
          .hb-bbs-link__header{height:52px;position:sticky;top:80px}
          .comment__comment-header{margin:0;padding:12px}.hb-empty{padding:32px 0;text-align:center}.hb-bbs-link__container{padding:0 16px}
          #page-bbs-link .hb-bbs-link__reply-target{position:sticky;bottom:16px;padding:0 16px}
          #page-bbs-link .link-comment__reply{position:relative;bottom:auto;padding:8px 0}
        </style><div id="app"><nav class="nav"><div class="nav-content"></div></nav>
        <section id="page-bbs-link" class="layout-normal"><div class="content"><div class="list"><div class="hb-bbs-link">
          <header class="hb-bbs-link__header hb-cpt-page-header">返回</header>
          <main class="hb-cpt__scroll-list hb-bbs-link__container"><div class="hb-bbs-link__content"><article>短帖正文</article>
            <section class="link-comment"><h3 class="comment__comment-header">全部评论 1</h3></section>
          </div><div class="hb-empty">暂无内容</div></main><footer class="hb-bbs-link__reply-target"><div class="link-reply link-comment__reply">
            <textarea aria-label="写评论" rows="1"></textarea></div></footer>
        </div></div></div></section></div>`}));
    const editor = page.getByRole('textbox', {name:'写评论'});
    const footer = page.locator('.hb-bbs-link__reply-target');
    for (const width of [1440, 390]) {
        await page.setViewportSize({width,height:814});
        await page.goto(url);
        await installReader(page);
        for (const compact of [false, true]) {
            if (compact) await changeSetting(page, 'switch', '精简顶栏');
            await editor.evaluate((el, rows) => { el.rows = rows; }, compact ? 4 : 1);
            const column = await page.locator('.content > .list').boundingBox();
            const bar = await footer.boundingBox();
            const gap = column.y + column.height - bar.y - bar.height;
            assert.ok(Math.abs(gap) <= 1, `${width}px 精简=${compact}，短帖栏底距输入栏底 ${gap}px`);
            assert.ok(Math.abs(814 - bar.y - bar.height - 16) <= 1, '输入栏可见且保留底部 16px 页边距');
            const header = await page.locator('.comment__comment-header').boundingBox();
            const empty = await page.getByText('暂无内容', {exact:true}).boundingBox();
            assert.ok(Math.abs((empty.y + empty.height / 2) - (header.y + header.height + bar.y) / 2) <= 8,
                '空提示在评论标题与输入栏之间居中');
            await editor.click({trial:true});
        }
        await page.locator('.hb-empty').evaluate(el => {
            const comments = Array.from({length:45}, (_, i) => {
                const row = document.createElement('p');
                row.className = 'comment-item__content';
                row.textContent = '异步评论 ' + (i + 1);
                return row;
            });
            el.remove();
            document.querySelector('.link-comment').append(...comments);
        });
        await page.evaluate(() => window.scrollTo(0, 250));
        const sticky = await footer.boundingBox();
        assert.ok(Math.abs(814 - sticky.y - sticky.height - 16) <= 1, '阅读长评论时输入栏仍贴底');
        await page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
        const last = await page.getByText('异步评论 45', {exact:true}).boundingBox();
        const bar = await footer.boundingBox();
        assert.ok(last.y >= 0 && last.y + last.height <= bar.y, '评论加载后，滚到底能看到完整末条');
        assert.ok(Math.abs(814 - bar.y - bar.height - 16) <= 1);
    }
});

test('图文帖保留原生轮播和完整正文，在宽栏并排、窄栏单列并可读到最后一段', async t => {
    const browser = await chromium.launch({channel:browserChannel});
    t.after(() => browser.close());
    const url = 'https://www.xiaoheihe.cn/app/bbs/link/123';
    async function open(script) {
        const page = await browser.newPage({viewport:{width:1440,height:900}});
        await page.route(url, route => route.fulfill({contentType:'text/html; charset=utf-8', body:imagePostFixture()}));
        await page.goto(url);
        await installReader(page, script);
        return page;
    }
    const page = await open(scriptPath);
    const desktop = await readingMetrics(page);
    assert.ok(desktop.beside && desktop.prose >= 720 && desktop.visibleLines >= 16, JSON.stringify(desktop));
    assert.equal(await page.locator('.image-text__content').textContent(), imageText);
    const shotDir = process.env.XHR_ARTICLE_SHOT_DIR;
    if (shotDir) await page.screenshot({path:path.join(shotDir, 'article-desktop-053.png')});
    if (process.env.XHR_ARTICLE_BASELINE) {
        const before = await open(process.env.XHR_ARTICLE_BASELINE);
        t.diagnostic(JSON.stringify({before:await readingMetrics(before), after:desktop}));
        if (shotDir) await before.screenshot({path:path.join(shotDir, 'article-desktop-baseline-052.png')});
        await before.close();
    }
    for (const width of [1440, 390]) {
        await page.setViewportSize({width,height:900});
        const scroller = page.locator('.hb-bbs-link__container');
        await scroller.evaluate(el => el.scrollTop = 0);
        if (width === 390) {
            assert.ok((await readingMetrics(page)).stacked);
            if (shotDir) await page.screenshot({path:path.join(shotDir, 'article-mobile-053.png')});
        }
        const first = page.getByAltText('第1张图');
        await page.getByRole('button', {name:'下一张'}).click();
        assert.equal(await first.isVisible(), false);
        await page.getByAltText('第2张图').click();
        assert.ok(await page.getByRole('dialog', {name:'原图'}).isVisible());
        await page.getByRole('button', {name:'关闭'}).click();
        await page.getByRole('button', {name:'下一张'}).click();
        assert.ok(await first.isVisible());
        await scroller.evaluate(el => el.scrollTop = el.scrollHeight);
        const text = await page.locator('.image-text__content').boundingBox();
        const footer = await page.locator('.hb-bbs-link__reply-target').boundingBox();
        assert.ok(text.y + text.height <= footer.y + 1);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.setViewportSize({width:1440,height:900});
    await page.locator('.hb-bbs-link__content').evaluate(el => el.style.width = '648px');
    assert.ok((await readingMetrics(page)).stacked);
    // The site's hb-content directive assigns innerHTML again when the post changes.
    const content = page.locator('.image-text__content');
    await content.evaluate(el => { el.innerHTML = '另一篇的第一段\n\n\n新正文<a href="#出处">出处</a>'; });
    await content.locator('.xhr-paragraph-gap').waitFor({state:'attached'});
    assert.equal(await content.textContent(), '另一篇的第一段\n\n\n新正文出处');
    assert.equal(await content.locator('.xhr-paragraph-gap').count(), 1);
    assert.equal(await content.locator('a').getAttribute('href'), '#出处');
});

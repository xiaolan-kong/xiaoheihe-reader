async function openSettings(page) {
    await page.evaluate(() => window.readerMenus['阅读设置']());
    return page.getByRole('dialog', {name:'阅读设置', exact:true});
}

async function changeSetting(page, role, name) {
    const settings = await openSettings(page);
    await settings.getByRole(role, {name, exact:true}).click();
    await settings.getByRole('button', {name:'关闭', exact:true}).click();
}

module.exports = {openSettings, changeSetting};

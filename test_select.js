const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.connectOverCDP('http://localhost:9222');
  const contexts = browser.contexts();
  const pages = contexts[0].pages();
  const page = pages.find(p => p.url().includes('proteantech.in')) || pages[0];
  console.log('Current URL:', page.url());
  const selects = await page.$$('select');
  for (let s of selects) {
    console.log(await s.evaluate(el => ({ name: el.name, id: el.id, html: el.outerHTML })));
  }
})();

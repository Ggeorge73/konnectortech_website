import { test, expect, type Page } from '@playwright/test';

// Use the deployed code path without ever sending a request to Pages or a live inbox.
const origin = 'https://qa-walk.pages.dev';
test.beforeEach(async ({ context, baseURL }) => {
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const response = await route.fetch({ url: baseURL + url.pathname + url.search });
    await route.fulfill({ response });
  });
});

async function jump(page: Page, section: string) {
  const menu = page.locator('#menuBtn');
  if (await menu.isVisible()) await menu.click();
  await page.locator('#nav [data-go="' + section + '"]').click();
  await expect(page).toHaveURL(origin + '/#' + section);
  await expect(page.locator('#nav [aria-current="true"]')).toHaveAttribute('data-go', section);
}

test('cold load and reload never show 3D while the current entrance is loading', async ({ page, request }) => {
  for (const reload of [false, true]) {
    let release!: () => void;
    const hold = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/01-top*.jpg*', async route => {
      const image = await request.get(new URL(route.request().url()).pathname);
      await hold;
      await route.fulfill({ response: image });
    }, { times: 1 });
    if (reload) await page.reload({ waitUntil: 'domcontentloaded' });
    else await page.goto(origin, { waitUntil: 'domcontentloaded' });
    try {
      await expect(page.locator('#top h1')).toBeVisible();
      await expect(page.locator('#stage')).toHaveCSS('visibility', 'hidden');
      await expect(page.locator('#film .reel.on')).toHaveCount(0);
    } finally { release(); }
    await expect(page.locator('#film .reel.on[data-s=top] img')).toBeVisible();
    await expect(page.locator('#stage')).toHaveCSS('visibility', 'hidden');
  }
  await page.route('**/01-top*.jpg*', route => route.abort());
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/show-3d/);
  await expect(page.locator('#top h1')).toBeVisible();
});

test('skip, copied URL, history, reload and contact', async ({ page, context }) => {
  await page.goto(origin);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.locator('#gap')).toBeFocused();
  await jump(page, 'promise');
  const copy = await context.newPage();
  await copy.goto(page.url());
  await expect(copy.locator('[data-go="promise"]')).toHaveAttribute('aria-current', 'true');
  await copy.close();
  await page.goBack();
  await expect(page.locator('[data-go="gap"]').first()).toHaveAttribute('aria-current', 'true');
  await page.goForward();
  await page.reload();
  await expect(page.locator('[data-go="promise"]')).toHaveAttribute('aria-current', 'true');
  for (const section of ['discover', 'serve', 'mark', 'contact']) await jump(page, section);
  await expect(page.locator('#planDlg')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#planDlg')).toBeHidden();
  await expect(page.locator('[data-go="mark"]')).toHaveAttribute('aria-current', 'true');
  await page.locator('.brand').click();
  await expect(page).toHaveURL(origin + '/#top');
});

test('service changes preserve writing, clear errors and deliver one correctly categorised enquiry', async ({ page, request }) => {
  await page.goto(origin);
  const need = page.locator('#pNeed');
  const send = page.locator('#planForm [type=submit]');
  const service = page.locator('#pService');
  await jump(page, 'promise');
  await page.locator('.idx [data-svc="6"]').click();
  await page.locator('#svcNext').click();
  await expect(page.locator('#svcE')).toContainText('01 / 06');
  await page.locator('#svcPrev').click();
  await page.locator('#svcGo').click();
  await expect(service).toHaveValue('Specialist staffing and teaming');
  await expect(need).toHaveValue('');
  await page.keyboard.press('Escape');
  await page.locator('[data-service="1"]').click();
  await expect(service).toHaveValue('Technology Integration Specialist');
  await send.click();
  await expect(page.locator('[aria-invalid=true]')).toHaveCount(4);
  await page.locator('#pMail').fill('qa@example.org');
  await need.fill('123456789');
  await expect(page.locator('#pMailE')).toBeEmpty();
  await expect(page.locator('#pMail')).not.toHaveAttribute('aria-invalid', 'true');
  await expect(need).toHaveAttribute('aria-invalid', 'true');
  await page.keyboard.press('Escape');
  await jump(page, 'promise');
  await page.locator('.idx [data-svc="2"]').click();
  await page.locator('#svcGo').click();
  await expect(service).toHaveValue('Technology sales and sourcing');
  await expect(need).toHaveValue('123456789');
  await expect(page.locator('[aria-invalid=true]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.locator('.idx [data-svc="1"]').click();
  await page.locator('#svcGo').click();
  await page.locator('#pName').fill('QA Sample');
  await page.locator('#pOrg').fill('QA ' + test.info().project.name);
  await page.locator('[value="Private sector"]').check();
  await page.locator('#pWhen').fill('Test only');
  for (const input of ['', 'Integration assessment: ', '123456789']) {
    await need.fill(input);
    await send.click();
    await expect(need).toHaveAttribute('aria-invalid', 'true');
  }
  await need.fill('1234567890');
  await expect(need).toHaveAttribute('aria-describedby', 'pNeedH');
  for (const status of [400, 403, 429, 503, 502, 0]) {
    await page.route('**/api/contact', r => status ? r.fulfill({ status, json: { fields: { email: 'Review your email' } } }) : r.abort(), { times:1 });
    await send.click();
    await expect(page.locator(status === 400 ? '#pMailE' : '#pMsg')).not.toBeEmpty();
    await expect(send).toBeEnabled();
    await expect(need).toHaveValue('1234567890');
  }
  await send.click();
  await expect(page.locator('#doneT')).toHaveText('Thanks, QA.');
  const leads = (await (await request.get('/__enquiries')).json()).map(([, data]) => JSON.parse(data));
  expect(leads.filter(lead => lead.organization === 'QA ' + test.info().project.name)).toEqual([
    expect.objectContaining({ service:'Technology Integration Specialist', message:'1234567890', email:'qa@example.org', sector:'Private sector', deadline:'Test only' })
  ]);
  await page.locator('#planDone [data-close]').click();
  await page.locator('.head-cta').click();
  await expect(need).toHaveValue('');
  await expect(service).toHaveValue('');
});

test('signed-off delivery labels fit at the reported size and with enlarged type', async ({ page }) => {
  await page.setViewportSize({width:1363, height:936});
  await page.goto(origin + '/#serve');
  await expect(page.locator('#record li.done')).toHaveCount(5);
  for (const size of [null, '22px', '28px']) {
    if (size) await page.addStyleTag({content:'#record li strong{font-size:' + size + '!important}'});
    const dimensions = await page.locator('#record li strong').evaluateAll(labels => labels.map(label => ({
      name: label.textContent, width: label.clientWidth, height: label.clientHeight,
      contentWidth: label.scrollWidth, contentHeight: label.scrollHeight,
    })));
    for (const label of dimensions) {
      const detail = JSON.stringify({ size, ...label });
      expect(label.width, detail).toBeGreaterThan(0);
      expect(label.contentWidth, detail).toBeLessThanOrEqual(label.width + 1);
      expect(label.contentHeight, detail).toBeLessThanOrEqual(label.height + 1);
    }
  }
});

test('all six cards and seven stage actions retain their service and keyboard return', async ({ page }) => {
  await page.goto(origin + '/#promise');
  const actions = page.locator('.card button.sv');
  await expect(actions).toHaveCount(13);
  for (const [i, n] of [1,2,3,4,5,6,4,3,1,2,6,5,5].entries()) {
    const button = actions.nth(i);
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#svcE')).toContainText('0' + n + ' / 06');
    await page.locator('#svcDlg .acts [data-close]').click();
    await expect(button).toBeFocused();
  }
});

test.describe('compact screens', () => {
  test.use({hasTouch:true});
  test('introductions, service discovery, delivery progress and contact remain accessible', async ({ page }) => {
    await page.goto(origin);
    for (const [width, height] of [[320,568],[360,740],[375,667],[390,844],[412,915],[760,900],[768,1024],[844,390],[360,360]]) {
      await page.setViewportSize({width,height});
      for (const selector of ['#top .lede','#serve .lede','#mark .lede','.idx','#build .svc','#record']) {
        await expect(page.locator(selector), width + ' ' + selector).toBeVisible();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await page.locator('#menuBtn').tap();
    await page.locator('#nav [data-go=promise]').tap();
    await page.locator('.idx [data-svc="1"]').tap();
    await expect(page.locator('#svcB')).toBeVisible();
    await page.locator('#svcGo').tap();
    await expect(page.locator('#pService')).toHaveValue('Technology Integration Specialist');
    await page.locator('#planForm [type=submit]').tap();
    await expect(page.locator('[aria-invalid=true]')).toHaveCount(4);
    await expect(page.locator('#pName')).toBeFocused();
    await expect(page.locator('.palt a').first()).toHaveText('Request a 30-minute call');
    await expect(page.locator('footer')).not.toContainText('Prototype');
    expect(await page.locator('#planDlg .dlg').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
});

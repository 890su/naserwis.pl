import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route(/googletagmanager|google-analytics|clarity|tawk|fonts\.google/, route => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem('naserwis_consent_v1', JSON.stringify({ version: 1, analytics: false, marketing: false, support: false }));
  });
});

for (const locale of ['pl', 'ru', 'uk', 'en']) {
  const prefix = locale === 'pl' ? '' : locale + '/';
  for (const width of [320, 390, 1440]) {
    test(`gallery and review actions fit ${locale} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(value => localStorage.setItem('preferredLanguage', value), locale);
      await page.goto('/' + prefix + 'naprawa-wifi/');
      const thumbnails = page.locator('[data-photo-gallery] img');
      await expect(thumbnails).toHaveCount(3);
      const sizes = await thumbnails.evaluateAll(images => images.map(image => {
        const bounds = image.getBoundingClientRect();
        return { width: bounds.width, height: bounds.height };
      }));
      for (const size of sizes) expect(size.width / size.height).toBeCloseTo(4 / 3, 2);
      await page.locator('[data-photo-gallery] a').first().click();
      const lightbox = page.locator('.photo-lightbox');
      await expect(lightbox).toBeVisible();
      await expect(page.locator('.photo-lightbox-count')).toHaveText('1 / 3');
      await page.keyboard.press('ArrowRight');
      await expect(page.locator('.photo-lightbox-count')).toHaveText('2 / 3');
      await expect(page.locator('.photo-lightbox-image')).toHaveCSS('object-fit', 'contain');
      await page.keyboard.press('Escape');
      await expect(lightbox).toBeHidden();
      await expect(page.locator('[data-photo-gallery] a').first()).toBeFocused();

      await page.locator('.star-btn[data-rating="1"]').click();
      const link = page.locator('#review-form .review-google-link');
      await expect(link).toBeVisible();
      await expect(link).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(link).toHaveAttribute('target', '_blank');
      const row = await page.locator('#review-form .modal-actions').evaluate(element => {
        const bounds = element.getBoundingClientRect();
        const children = [...element.children].map(child => {
          const box = child.getBoundingClientRect();
          return { left: box.left, right: box.right, center: box.top + box.height / 2 };
        });
        return { left: bounds.left, right: bounds.right, children };
      });
      expect(row.children[0].left).toBeCloseTo(row.left, 0);
      expect(row.children[0].right).toBeLessThanOrEqual(row.children[1].left);
      expect(row.children[2].right).toBeLessThanOrEqual(row.right + 1);
      for (const child of row.children) expect(child.center).toBeCloseTo(row.children[0].center, 0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    });
  }
}

test('gallery buttons wrap, backdrop closes and a failed photo has a fallback', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('preferredLanguage', 'pl'));
  await page.goto('/naprawa-wifi/');
  await page.locator('[data-photo-gallery] a').first().click();
  await page.locator('.photo-lightbox-previous').click();
  await expect(page.locator('.photo-lightbox-count')).toHaveText('3 / 3');
  await page.locator('.photo-lightbox-next').click();
  await expect(page.locator('.photo-lightbox-count')).toHaveText('1 / 3');
  await page.mouse.click(2, 2);
  await expect(page.locator('.photo-lightbox')).toBeHidden();
  await page.route('**/konfiguracja-punktow-dostepowych-unifi-przed-montazem.webp', route => route.abort());
  await page.locator('[data-photo-gallery] a').nth(1).click();
  await expect(page.locator('.photo-lightbox-error')).toBeVisible();
  await expect(page.locator('.photo-lightbox-error a')).toHaveAttribute('href', /\.webp$/);
  await page.locator('.photo-lightbox-close').click();
  await expect(page.locator('.photo-lightbox')).toBeHidden();
});

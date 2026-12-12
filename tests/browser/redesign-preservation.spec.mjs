import { test, expect } from '@playwright/test';

for (const route of ['/', '/naprawa-wifi/']) {
  test(`every star opens the private form and Google stays a new tab ${route}`, async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('preferredLanguage','pl');
      localStorage.setItem('naserwis_consent_v1',JSON.stringify({version:1,analytics:false,marketing:false,support:false}));
    });
    await page.route('**/api/contact',route=>route.abort());
    await page.goto(route);
    const link = page.locator('#review-form .review-google-link');
    for (const rating of [1, 2, 3, 4, 5]) {
      await page.locator(`.star-btn[data-rating="${rating}"]`).click();
      await expect(page.locator('#review-modal')).toBeVisible();
      await expect(page.locator('#modal-rating')).toHaveValue(String(rating));
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', 'https://g.page/r/CQRLc1zoW4ZaEBM/review');
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', /noopener/);
      await expect(link).toHaveAttribute('rel', /noreferrer/);
      await page.keyboard.press('Escape');
      await expect(page.locator('#review-modal')).toBeHidden();
    }
    await page.locator('.star-btn[data-rating="4"]').click();
    await page.locator('#review-text').fill('QA: keep this draft');
    await link.evaluate(element => element.addEventListener('click', event => event.preventDefault(), { capture: true }));
    await link.click();
    await expect(page.locator('#review-modal')).toBeVisible();
    await expect(page.locator('#modal-rating')).toHaveValue('4');
    await expect(page.locator('#review-text')).toHaveValue('QA: keep this draft');
    await expect.poll(() => page.evaluate(() => (window.dataLayer || []).filter(entry => entry.event === 'naserwis_review_google_click').length)).toBe(1);
  });
}

for(const reducedMotion of ['no-preference','reduce']) {
  test(`visible service choices and billing stay readable / ${reducedMotion}`,async({page})=>{
    await page.emulateMedia({reducedMotion});
    await page.addInitScript(()=>{
      localStorage.setItem('preferredLanguage','pl');
      localStorage.setItem('naserwis_consent_v1',JSON.stringify({version:1,analytics:false,marketing:false,support:false}));
    });
    await page.goto('/');
    await expect(page.locator('.why-us,.home-services-details')).toHaveCount(0);
    const headings = page.locator('.preview-task-heading h2');
    await expect(headings).toHaveCount(2);
    for(const heading of await headings.all()) {
      await heading.scrollIntoViewIfNeeded();
      await expect(heading).toBeVisible();
      await expect(heading).toHaveCSS('opacity','1');
      await expect(heading).toHaveCSS('color','rgb(24, 33, 44)');
    }
    const notes = page.locator('.home-pricing-notes p');
    await expect(notes).toHaveCount(4);
    for(const note of await notes.all()) {
      await note.scrollIntoViewIfNeeded();
      await expect(note).toBeVisible();
      await expect(note).toHaveCSS('opacity','1');
      const colour = await note.evaluate(el => el.classList.contains('billing-condition') ? 'rgb(24, 33, 44)' : 'rgb(72, 84, 98)');
      await expect(note).toHaveCSS('color',colour);
    }
  });
}

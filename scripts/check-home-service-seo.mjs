import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { copy } from './home-service-copy.mjs';

const decode = value => value.replaceAll('&amp;', '&').replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>');
const routes = ['', 'naprawa-wifi/', 'naprawa-sieci/', 'montaz-sieci/'];
const sitemap = await readFile('public/sitemap.xml', 'utf8');
const forbidden = /\bSLA\b|\bRACK\b|dojazd 2h|w ciągu 2 godzin|zewnętrzny dział IT|dla małych firm|для малых фирм|для малих фірм|small businesses/i;
for (const locale of ['pl', 'ru', 'uk', 'en']) {
  const prefix = locale === 'pl' ? '' : `${locale}/`;
  for (const route of routes) {
    const file = `public/${prefix}${route}index.html`;
    const html = await readFile(file, 'utf8');
    const canonical = `https://naserwis.pl/${prefix}${route}`;
    assert.ok(html.includes(`<link rel="canonical" href="${canonical}">`), file);
    assert.ok(sitemap.includes(`<loc>${canonical}</loc>`), file);
    for (const language of ['pl', 'ru', 'uk', 'en', 'x-default']) {
      const translatedPrefix = ['pl', 'x-default'].includes(language) ? '' : `${language}/`;
      assert.ok(html.includes(`<link rel="alternate" hreflang="${language}" href="https://naserwis.pl/${translatedPrefix}${route}">`), file);
    }
    assert.equal((html.match(/<h1\b/g) || []).length, 1, file);
    const prose = html.replace(/<figcaption[\s\S]*?<\/figcaption>/g, '').replace(/\salt="[^"]*"/g, '').replace(/\/img\/realizacje\/[^"\s]+/g, '');
    assert.ok(!forbidden.test(prose), `${file}: prohibited B2B sale or response promise`);
    assert.ok(!html.includes('class="segment-price"'), `${file}: per-service fee returned`);
    assert.ok(!html.includes('class="package-name"'), `${file}: business subscriptions returned`);
    for (const className of ['billing-rule', 'billing-condition', 'billing-project', 'price-disclaimer']) {
      assert.equal(html.split(`class="${className}"`).length - 1, 1, `${file}: ${className}`);
    }
    const priceValues = [...html.matchAll(/<(?:strong|div)[^>]*(?:class="price-value"[^>]*)?>((?:od|от|від|from) \d+ (?:zł|PLN))<\/(?:strong|div)>/g)].map(m => m[1].match(/\d+/)[0]);
    // The preview repeats the first two existing rates beside its quick form.
    // Keep rejecting any new rate and verify the compact summary separately.
    assert.deepEqual([...new Set(priceValues)], ['200', '250', '150'], `${file}: short job, standard visit and additional hourly rate`);
    assert.ok(html.includes(copy[locale].shortNote), `${file}: nearby short-job condition`);
    const billingRows = route ? [...html.matchAll(/<div class="price-item"><span>([^<]+)<\/span><strong>[^<]*?(\d+) (?:zł|PLN)<\/strong><\/div>/g)].map(m => [m[1], m[2]]) : [...html.matchAll(/<p class="preview-rate"><strong>[^<]*?(\d+) (?:zł|PLN)<\/strong><span>([^<]+)<\/span><\/p>/g)].map(m => [m[2], m[1]]);
    assert.deepEqual(billingRows, [[copy[locale].short, '200'], [copy[locale].visit, '250'], [copy[locale].next, '150']], `${file}: ordered price labels and amounts`);
    if (!route) {
      const summary = html.match(/<div class="preview-prices">([\s\S]*?)<\/a><\/div>/)?.[1];
      if (summary) assert.deepEqual([...summary.matchAll(/<strong>[^<]*?(\d+) (?:zł|PLN)<\/strong>/g)].map(m=>m[1]), ['200','250'], `${file}: summary must repeat the published rates`);
    }
    for (const match of html.matchAll(/<a\b[^>]*href="(\/[^"?#]*)(?:[?#][^"]*)?"/g)) {
      const path = match[1];
      if (path.startsWith('//') || /\.[a-z]+$/.test(path)) continue;
      await access(`public${path.replace(/\/$/, '')}/index.html`);
    }
    if (!route) {
      const home = copy[locale].home;
      assert.ok(html.includes(`<title>${home.title}</title>`), `${file}: current homepage title`);
      for (const [attribute, key, value] of [
        ['name', 'title', home.title], ['name', 'description', home.description],
        ['property', 'og:title', home.title], ['property', 'og:description', home.description],
        ['property', 'twitter:title', home.title], ['property', 'twitter:description', home.description]
      ]) assert.ok(html.includes(`<meta ${attribute}="${key}" content="${value}">`), `${file}: consistent ${key}`);
      assert.ok(!html.includes('class="trust-signals"'), `${file}: removed generic trust section`);
      assert.ok(html.includes('id="available-services"'), `${file}: established service anchor`);
      assert.equal((html.match(/class="preview-task-link"/g) || []).length, 6, `${file}: six task links`);
      assert.ok(!html.includes('class="home-disclosure'), `${file}: important content must be visible`);
      assert.ok(html.includes('class="home-pricing-notes"'), `${file}: visible rate conditions`);
      for (const serviceRoute of ['naprawa-wifi/', 'naprawa-sieci/', 'montaz-sieci/', 'serwis-monitoringu/']) {
        assert.ok(html.includes(`href="/${prefix}${serviceRoute}"`), `${file}: primary service ${serviceRoute}`);
      }
      continue;
    }
    const faq = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1])).find(s => s['@type'] === 'FAQPage');
    const visible = [...html.matchAll(/<h3 class="faq-question">([\s\S]*?)<\/h3><p class="faq-answer">([\s\S]*?)<\/p>/g)].map(m => [decode(m[1]), decode(m[2])]);
    const type = route === 'naprawa-wifi/' ? 'wifi' : route === 'naprawa-sieci/' ? 'repair' : 'install';
    const expectedFaq = copy[locale][type].questions.length;
    assert.equal(visible.length, expectedFaq, `${file}: approved FAQ count`);
    assert.deepEqual(faq.mainEntity.map(q => [q.name, q.acceptedAnswer.text]), visible, `${file}: visible FAQ must equal schema`);
    const service = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1])).find(s => s['@type'] === 'Service');
    assert.ok(!/priceSpecification|"price"/.test(JSON.stringify(service)), `${file}: rates and conditions belong in the visible price list`);
  }
}
// Every published project photo must belong to the shared lightbox gallery.
for (const prefix of ['', 'ru/', 'uk/', 'en/']) {
  for (const [route, count] of [['', 3], ['naprawa-wifi/', 3], ['naprawa-sieci/', 3], ['montaz-sieci/', 3], ['serwis-monitoringu/', 4]]) {
    const file = 'public/' + prefix + route + 'index.html';
    const html = await readFile(file, 'utf8');
    assert.equal((html.match(/data-photo-gallery/g) || []).length, 1, file + ': one shared gallery');
    assert.equal((html.match(/<figure class="realizacja">/g) || []).length, count, file + ': no duplicate legacy photos');
    assert.ok(!html.includes('class="week1-examples"'), file + ': legacy fault block removed');
  }
}
const redirects = await readFile('public/_redirects', 'utf8');
for (const line of redirects.trim().split(/\r?\n/)) {
  const [from, to, status] = line.split(/\s+/);
  assert.equal(status, '301');
  assert.ok(to.endsWith('/'), `${from}: redirect directly to canonical URL`);
}
console.log('Home SEO checked: 16 commercial locales, billing, FAQ/schema, scope, links, hreflang and legacy redirects.');

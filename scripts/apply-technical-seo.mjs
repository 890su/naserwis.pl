// Targeted technical fixes; content, prices, canonical URLs and hreflang stay in source HTML.
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { transform } from 'esbuild';
import { PurgeCSS } from 'purgecss';
import { assetManifest, expandAssetBundles } from './site-assets.mjs';
import { applyRedesign } from './apply-redesign.mjs';
import { localizeRuntime } from './localize-runtime.mjs';
import { splitReviewModal } from './review-modal-runtime.mjs';
import { applyBranding, brandSocialPath } from './apply-branding.mjs';
import { applyServiceEvidence, applyReviewActions } from './service-evidence.mjs';
import { copy } from './home-service-copy.mjs';

// Both passes write shared HTML, so finish tool relocation before rebuilding headers.
await import('./apply-tool-navigation.mjs');
await import('./apply-header-navigation.mjs');
await import('./sync-home-metadata.mjs');
await import('./sync-google-reviews.mjs');
await applyRedesign();
await applyBranding();

const previousManifest = await assetManifest();
const manifest = {};
const output = 'public/assets';
await mkdir(output, { recursive: true });
const digest = value => createHash('sha256').update(value).digest('hex').slice(0, 16);
const systemFont = 'system-ui, -apple-system, "Segoe UI", Arial, sans-serif';
const skipText = { pl: 'Przejdź do treści', ru: 'Перейти к содержимому', uk: 'Перейти до вмісту', en: 'Skip to content' };
// Render the existing runtime notice before first paint, so forms do not grow after JS loads.
const privacyNotice = {
  pl: 'Dane służą do odpowiedzi na zapytanie. Administrator: Ihar Shestsiuk.',
  ru: 'Данные нужны для ответа на запрос. Администратор: Ihar Shestsiuk.',
  uk: 'Дані потрібні для відповіді на запит. Адміністратор: Ihar Shestsiuk.',
  en: 'We use the data to answer your enquiry. Controller: Ihar Shestsiuk.'
};
const privacyLabel = { pl: 'Prywatność', ru: 'Конфиденциальность', uk: 'Конфіденційність', en: 'Privacy' };

const overrides = `
/* Technical accessibility fixes; keep the established brand palette. */
.site-skip-link{position:fixed;left:16px;top:8px;z-index:20000;padding:12px 18px;background:#fff;color:#0a2540;border:2px solid #0a2540;border-radius:6px;transform:translateY(-150%)}
.site-skip-link:focus{transform:translateY(0)}
.footer-section h3{font-size:18px;margin-bottom:15px}
#services .price-value[role="cell"]{color:#087860}
#hero-form .form-privacy-notice,#final-form .form-privacy-notice,#quick-form .form-privacy-notice{color:var(--enquiry-muted,#516572)}
#consent-dialog .consent-policy-links a{display:inline-flex;align-items:center;min-height:24px;padding-block:6px}
#consent-dialog:not(.consent-overlay-settings) .consent-summary>p:first-child{color:#425b6c}
.nw-section-heading>p{color:#087a65}
.nw-explain .nw-kicker{color:#087860}
.nw-forecast-card time,.nw-forecast-card span{color:#536674}
`;
const sourceCache = new Map();
// Union all translated home markup and runtime-created states. Other page
// bundles retain their existing CSS; generators can still expand every bundle.
const homeContent = await Promise.all(['', 'ru/', 'uk/', 'en/'].map(async prefix => ({ raw: await readFile(`public/${prefix}index.html`, 'utf8'), extension: 'html' })));
homeContent.push(...await Promise.all(['site-config.js', 'consent.js', 'script.js', 'contact-ui.js', 'home-photo.js'].map(async file => ({ raw: await readFile('public/' + file, 'utf8'), extension: 'js' }))));
const bundleCache = new Map();
async function source(url) {
  const path = 'public' + url.split('?')[0];
  if (!sourceCache.has(path)) sourceCache.set(path, await readFile(path, 'utf8'));
  return sourceCache.get(path);
}
async function bundle(tags, type, homepage = false, context = {}) {
  if (!tags.length) return '';
  const cacheKey = JSON.stringify([type, homepage, tags, type==='js' ? context : null]);
  if (bundleCache.has(cacheKey)) return bundleCache.get(cacheKey);
  const sources = tags.map(tag => tag.match(/(?:href|src)="([^"]+)"/)[1]);
  const parts = await Promise.all(sources.map(async url => {
    let code = await source(url);
    if(type==='js') {
      code=localizeRuntime(code,context.locale || 'pl',context);
      if(url.split('?')[0]==='/script.js' && context.hasReviews) {
        const split=splitReviewModal(code,context.locale);
        const compiled=await transform(split.deferred,{loader:'js',minify:true,charset:'utf8',target:['chrome109','firefox115','safari16'],legalComments:'none'});
        const lazyUrl=`/assets/review-editor-${digest(compiled.code)}.js`;
        await writeFile('public'+lazyUrl,compiled.code);
        manifest[lazyUrl]={type:'lazy-js',sources:[url],tags:[],locale:context.locale};
        code=split.initial.replace('__REVIEW_MODAL_URL__',lazyUrl);
      }
    }
    // The approved self-hosted display face and @font-face descriptors must
    // survive the legacy system-font fallback used by the incumbent CSS.
    if (type === 'css' && !url.startsWith('/redesign.css')) code=code.replace(/font-family\s*:[^;}]+/gi, `font-family:${systemFont}`)
      .replace(/(['"])(?:IBM Plex Sans|Poppins|Roboto)\1\s*,\s*sans-serif/g, systemFont);
    // This stylesheet owns dynamically constructed consent/dialog states.
    // Preserve it whole; optimize the static page/layout styles around it.
    if (type === 'css' && url.startsWith('/contact-ui.css')) code = `/* purgecss start ignore */\n${code}\n/* purgecss end ignore */`;
    return code;
  }));
  let code = parts.join(type === 'js' ? '\n;\n' : '\n');
  if (type === 'css') {
    code = code.replace(/#718096/gi, '#566575').replace(/#888\b/gi, '#666');
    code += overrides;
    if (homepage) {
      const [result] = await new PurgeCSS().purge({
        content: homeContent, css: [{ raw: code }],
        dynamicAttributes: ['aria-hidden', 'aria-expanded', 'aria-modal', 'aria-invalid', 'data-suppressed', 'data-search-intent', 'href'],
        // Runtime IDs, accessible expanded/focus states and consent/modal UI
        // must survive even when they are absent from the initial visible DOM.
        safelist: {
          standard: [/^consent-/, /^fab-/, /^contact-/, /^quick-/, /^mobile-/, /-error$/, /^(active|open|scrolled|error-message|success-message)$/],
          greedy: [/\[aria-/, /\[data-/, /:focus/, /\[inert\]/]
        },
        fontFace: false, keyframes: false, variables: false
      });
      code = result.css;
    }
  }
  const compiled = await transform(code, { loader: type, minify: true, charset: 'utf8', target: ['chrome109', 'firefox115', 'safari16'], legalComments: 'none' });
  const url = `/assets/site-${digest(compiled.code)}.${type}`;
  await writeFile('public' + url, compiled.code);
  manifest[url] = { type, sources, tags };
  const tag = type === 'css' ? `<link rel="stylesheet" href="${url}">` : `<script defer src="${url}"></script>`;
  bundleCache.set(cacheKey, tag);
  return tag;
}

async function processDirectory(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = `${directory}/${entry.name}`;
    if (entry.isDirectory()) { if (entry.name !== 'assets') await processDirectory(file); continue; }
    if (!entry.name.endsWith('.html')) continue;
    let html = expandAssetBundles((await readFile(file, 'utf8')).replace(/\r\n/g, '\n'), previousManifest);
    // HTML lang and reciprocal hreflang already identify each locale. Legacy
    // language-name meta tags ("Polish", etc.) conflict with ISO-code checkers.
    html = html.replace(/^[ \t]*<meta\b(?=[^>]*\bname="language")[^>]*>[^\S\n]*\n?/gmi, '');
    // Review authors label individual cards; they are not page subsections.
    html = html.replace(/<h3\b([^>]*\bclass="review-author"[^>]*)>([\s\S]*?)<\/h3>/g, '<p$1>$2</p>');
    html = html.replace(/\s*<link\b[^>]*href="https:\/\/fonts\.(?:googleapis|gstatic)\.com[^>]*>/g, '');
    html = html.replace(/\s*<script\b[^>]*src="https:\/\/www\.googletagmanager\.com\/gtag\/js[^>]*><\/script>/g, '');
    html = html.replace(/\s*<script>\s*gtag\('js',[\s\S]*?<\/script>/g, '');
    html = html.replace(/<!-- Consent Mode v2 must be initialised before Google tags\. -->/g, '<!-- Optional Google tags are loaded by consent.js after permission. -->');
    html = html.replace(/(<div class="(?:fab-container|legal-document-nav)")\s+(aria-label=)/g, '$1 role="group" $2');
    html = html.replace(/(<footer\b[\s\S]*?<\/footer>)/g, block => block.replace(/<h4\b/g, '<h3').replace(/<\/h4>/g, '</h3>'));
    html = html.replace(/<a([^>]*?) href="mailto:([^"<>]+)" itemprop="email"([^>]*)>/g, '<meta itemprop="email" content="$2"><a$1 href="mailto:$2"$3>');
    const locale = html.match(/<html[^>]*lang="([a-z]+)/)?.[1] || 'pl';
    html = applyServiceEvidence(html, file);
    html = applyReviewActions(html, locale);
    html = html.replace(/(<form\b[^>]*>)([\s\S]*?)(<\/form>)/g, (form, start, body, end) => {
      if (!body.includes('name="phone"') || body.includes('class="form-privacy-notice"')) return form;
      const prefix = locale === 'pl' ? '' : '/' + locale;
      const notice = `<p class="form-privacy-notice">${privacyNotice[locale]} <a href="${prefix}/privacy/">${privacyLabel[locale]}</a>.</p>`;
      const alert = body.match(/<[^>]+\brole="alert"[^>]*>/)?.[0];
      return start + (alert ? body.replace(alert, notice + alert) : body + notice) + end;
    });
    html = html.replace(/<main\b[^>]*id="(?:main-content|legal-main)"[^>]*>/g, tag => tag.includes('tabindex=') ? tag : tag.replace('>', ' tabindex="-1">'));
    if (!/href="#(?:main-content|legal-main)"/.test(html)) {
      if (html.includes('id="main-content"')) html = html.replace(/(<body\b[^>]*>)/, `$1\n<a class="site-skip-link" href="#main-content">${skipText[locale] || skipText.pl}</a>`);
    }
    const identity = file === 'public/index.html' || /^public\/(?:ru|uk|en)\/index\.html$/.test(file);
    // Keep content and contacts readable if the external CSS fails to load.
    html = html.replace(/<style id="layout-fallback">[\s\S]*?<\/style>\s*/g, '');
    html = html.replace('</head>', '<style id="layout-fallback">img,svg{max-width:100%}img{height:auto}input,textarea,select{max-width:100%;box-sizing:border-box}</style>\n</head>');
    html = html.replace(/(<script[^>]*type="application\/ld\+json"[^>]*>)([\s\S]*?)(<\/script>)/g, (tag, start, json, end) => {
      const data = JSON.parse(json);
      function visit(item) {
        if (!item || typeof item !== 'object') return;
        if (item['@type'] === 'LocalBusiness') {
          delete item.inLanguage;
          item.image = `https://naserwis.pl${brandSocialPath}`;
          item.description = copy[locale].home.intro;
        }
        for (const value of Object.values(item)) if (Array.isArray(value)) value.forEach(visit); else visit(value);
      }
      visit(data);
      return start + '\n' + JSON.stringify(data, null, 2).replaceAll('<', '\\u003c') + '\n' + end;
    });
    if (identity && !html.includes('"@type": "WebSite"')) {
      const data = { '@context': 'https://schema.org', '@type': 'WebSite', '@id': 'https://naserwis.pl/#website', url: 'https://naserwis.pl/', name: 'NaSerwis.pl', alternateName: 'NaSerwis', inLanguage: ['pl', 'ru', 'uk', 'en'] };
      html = html.replace('</head>', `<script type="application/ld+json">\n${JSON.stringify(data, null, 2)}\n</script>\n</head>`);
    }
    if (!html.includes('rel="icon"')) html = html.replace('</head>', '<link rel="icon" type="image/png" sizes="256x256" href="/favicon.png">\n</head>');
    if (!html.includes('property="og:image"')) html = html.replace('</head>', '<meta property="og:image" content="https://naserwis.pl/assets/naserwis-social.png">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="NaSerwis">\n<meta name="twitter:image" content="https://naserwis.pl/assets/naserwis-social.png">\n<meta name="twitter:image:alt" content="NaSerwis">\n</head>');
    const styles = [...html.matchAll(/<link\b(?=[^>]*rel="stylesheet")(?=[^>]*href="\/)[^>]*>/g)].map(match => match[0]);
    const scripts = [...html.matchAll(/<script\b[^>]*src="\/(?!\/)[^"]+"[^>]*><\/script>/g)].map(match => match[0]);
    for (const tag of styles.concat(scripts)) html = html.replace(tag, '');
    // Stable dependency order regardless of whether the original template placed JS in head or body.
    const priority = ['/site-config.js', '/consent.js', '/script.js', '/contact-ui.js'];
    scripts.sort((a, b) => {
      const rank = tag => { const i = priority.findIndex(url => tag.includes(`"${url}`)); return i < 0 ? priority.length : i; };
      return rank(a) - rank(b);
    });
    const stylesheet = await bundle(styles, 'css', identity);
    const service=file.includes('/dla-firm/') ? '' : file.includes('/naprawa-wifi/') ? 'wifi_repair' : file.includes('/montaz-sieci/') ? 'lan_install' : /\/(?:naprawa-sieci|serwis-monitoringu)\//.test(file) ? 'lan_cctv_repair' : '';
    const javascript = await bundle(scripts, 'js', false, {locale,service,hasReviews:html.includes('class="reviews-track"')});
    if (stylesheet) html = html.replace('</head>', stylesheet + '\n</head>');
    if (javascript) html = html.replace('</body>', javascript + '\n</body>');
    html = html.replace(/(<head>)([\s\S]*?)(<\/head>)/, (_, start, head, end) => start + head.replace(/^[ \t]+$/gm, '').replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, '\n\n') + end);
    html = html.replace(/(?:\n[ \t]*)+(?=<script defer src="\/assets\/site-)/g, '\n');
    html = html.replace(/(?:\n[ \t]*)+(?=<\/body>)/g, '\n');
    // Removing generated sections must not accumulate empty section boundaries.
    html = html.replace(/\n[ \t]*\n(?:[ \t]*\n)+(?=[ \t]*(?:<!--|<\/?(?:section|main|aside)\b))/g, '\n\n');
    await writeFile(file, html);
  }
}
await processDirectory('public');
await writeFile(`${output}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');

// Only the pages with the revised service copy and evidence receive this date.
// Asset rebuilds keep the same content revision date.
const sitemapPath = 'public/sitemap.xml';
const sitemap = await readFile(sitemapPath, 'utf8');
const serviceUrl = /^https:\/\/naserwis\.pl\/(?:(?:ru|uk|en)\/)?(?:(?:naprawa-wifi|naprawa-sieci|montaz-sieci|serwis-monitoringu)\/)?$/;
await writeFile(sitemapPath, sitemap.replace(/<url>[\s\S]*?<\/url>/g, entry => {
  const url = entry.match(/<loc>([^<]+)<\/loc>/)?.[1];
  const date = /^https:\/\/naserwis\.pl\/(?:(?:ru|uk|en)\/)?(?:naprawa-sieci|montaz-sieci)\/$/.test(url || '') ? '2026-12-15' : '2026-12-12';
  return serviceUrl.test(url || '') ? entry.replace(/<lastmod>[^<]+<\/lastmod>/, '<lastmod>' + date + '</lastmod>') : entry;
}));
console.log('Technical SEO prepared: self-hosted fonts, CSS/deferred JS bundles, consent-gated tags, accessible markup, schema and social assets; recorded sitemap dates preserved.');

import { copy } from './home-service-copy.mjs';

const photos = [
  ['montaz-punktu-dostepowego-omada-warszawa', 600, 450],
  ['konfiguracja-punktow-dostepowych-unifi-przed-montazem', 450, 600],
  ['konfiguracja-sieci-unifi-punkty-dostepowe-switch', 450, 600],
  ['szafa-rack-patch-panel-cat6-fortiswitch-fortigate', 450, 600],
  ['szafa-rack-pod-sufitem-zasilacze-ups', 450, 600],
  ['montaz-swiatlowodu-transmisja-wydarzenia', 450, 600],
  ['wymiana-uszkodzonych-dyskow-w-rejestratorach-monitoringu', 450, 600],
  ['rejestrator-bcs-switch-poe-edimax', 600, 450],
  ['kamera-kopulkowa-hikvision-na-suficie', 450, 600],
  ['kamera-hikvision-colorvu-na-elewacji', 450, 600],
  ['z-czym-sie-spotykamy-uszkodzone-kable-skretka', 450, 600],
  ['z-czym-sie-spotykamy-szafa-rack-nieuporzadkowana', 450, 600],
  ['z-czym-sie-spotykamy-balagan-w-szafie-rack', 450, 600],
];
const pagePhotos = {
  '': [0, 3, 8],
  'naprawa-wifi/': [0, 1, 2],
  'montaz-sieci/': [4, 3, 5],
  'naprawa-sieci/': [10, 11, 12],
  'serwis-monitoringu/': [6, 7, 8, 9],
};
const escape = text => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

// Remove the previous hand-authored sections before rendering their shared source.
function removeSection(html, start) {
  const tags = /<\/?section\b[^>]*>/g;
  tags.lastIndex = start;
  let depth = 0;
  for (let match; (match = tags.exec(html));) {
    depth += match[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return html.slice(0, start) + html.slice(tags.lastIndex);
  }
  throw new Error('Unclosed evidence section');
}

export function applyServiceEvidence(html, file) {
  const routeMatch = file.match(/^public\/(?:(ru|uk|en)\/)?(naprawa-wifi\/|naprawa-sieci\/|montaz-sieci\/|serwis-monitoringu\/)?index\.html$/);
  if (!routeMatch) return html;
  const locale = routeMatch[1] || 'pl';
  const route = routeMatch[2] || '';
  const c = copy[locale];
  const e = c.evidence;
  const legacy = /<section\b[^>]*class="week1-(?:trust|steps|guarantee|area|realizacje|quotes|examples)\b[^>]*>/;
  for (let match; (match = legacy.exec(html));) html = removeSection(html, match.index);
  html = html.replace(/<div class="week1-feature-photo">[\s\S]*?<\/figure><\/div>/g, '');
  html = html.replace(/\s*<!-- SERVICE EVIDENCE START -->[\s\S]*?<!-- SERVICE EVIDENCE END -->\s*/g, '\n');
  const heading = route === 'naprawa-sieci/' ? e.faults : e.gallery;
  const figures = pagePhotos[route].map(index => {
    const [name, width, height] = photos[index];
    const path = '/img/realizacje/' + name;
    const caption = escape(e.photos[index]);
    return `<figure class="realizacja"><a href="${path}.webp"><img src="${path}-600.webp" width="${width}" height="${height}" loading="lazy" decoding="async" alt="${caption}"></a><figcaption>${caption}</figcaption></figure>`;
  }).join('\n');
  const gallery = `<section class="service-gallery" id="nasze-realizacje" aria-labelledby="nasze-realizacje-title"><div class="container"><h2 id="nasze-realizacje-title">${escape(heading)}</h2><div class="realizacje-grid" data-photo-gallery data-gallery-label="${escape(e.galleryLabel)}" data-close-label="${escape(e.close)}" data-previous-label="${escape(e.previous)}" data-next-label="${escape(e.next)}" data-error-label="${escape(e.error)}" data-original-label="${escape(e.original)}">${figures}</div></div></section>`;
  const guarantee = `<section class="service-guarantee" aria-labelledby="guarantee-title"><div class="container"><h2 id="guarantee-title">${escape(e.guaranteeTitle)}</h2><p>${escape(e.guarantee)}</p><p>${escape(e.conditions)}</p><p class="service-experience">${escape(e.experience)}</p></div></section>`;
  const content = `\n<!-- SERVICE EVIDENCE START -->\n${gallery}\n${guarantee}\n<!-- SERVICE EVIDENCE END -->\n`;
  const anchor = route ? /<section class="faq-section"/ : /<section class="reviews"/;
  if (!anchor.test(html)) throw new Error('Missing evidence insertion point: ' + file);
  html = html.replace(anchor, match => content + match);
  if (!html.includes('src="/realizacje.js"')) html = html.replace('</body>', '<script defer src="/realizacje.js"></script>\n</body>');

  if (route) {
    html = html.replace(/<script[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g, block => {
      const data = JSON.parse(block.match(/>([\s\S]*)<\/script>/)[1]);
      return data['@type'] === 'BreadcrumbList' ? '' : block;
    });
    const prefix = locale === 'pl' ? '' : locale + '/';
    const name = html.match(/<h1\b[^>]*>([^<]+)/)?.[1];
    const breadcrumb = {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: e.home, item: 'https://naserwis.pl/' + prefix },
        { '@type': 'ListItem', position: 2, name, item: 'https://naserwis.pl/' + prefix + route },
      ],
    };
    html = html.replace('</head>', '<script type="application/ld+json">\n' + JSON.stringify(breadcrumb, null, 2) + '\n</script>\n</head>');
  }
  return html;
}

export function applyReviewActions(html, locale) {
  const e = copy[locale].evidence;
  html = html.replace(/aria-label="(?:Formularz bezpłatnej konsultacji|Форма бесплатной консультации|Форма безкоштовної консультації|Free consultation form)"/g, 'aria-label="' + e.form + '"');
  return html.replace(/<form id="review-form"[^>]*>[\s\S]*?<\/form>/g, form => {
    form = form.replace(/\s*<p class="review-google">[\s\S]*?<\/p>/g, '');
    form = form.replace(/\s*<a class="review-google-link"[^>]*>[\s\S]*?<\/a>/g, '');
    const link = `<a class="review-google-link" href="https://g.page/r/CQRLc1zoW4ZaEBM/review" target="_blank" rel="noopener noreferrer">${e.review}</a>`;
    return form.replace('<div class="modal-actions">', '<div class="modal-actions">\n' + link);
  });
}

(() => {
    'use strict';

    const gallery = document.querySelector('[data-photo-gallery]');
    if (!gallery || typeof HTMLDialogElement === 'undefined') return;
    const links = Array.from(gallery.querySelectorAll('figure > a'));
    if (!links.length) return;

    const dialog = document.createElement('dialog');
    dialog.className = 'photo-lightbox';
    dialog.setAttribute('aria-label', gallery.dataset.galleryLabel);
    const frame = document.createElement('div');
    frame.className = 'photo-lightbox-frame';

    function button(className, label, symbol) {
        const element = document.createElement('button');
        element.type = 'button';
        element.className = className;
        element.setAttribute('aria-label', label);
        element.textContent = symbol;
        return element;
    }

    const close = button('photo-lightbox-close', gallery.dataset.closeLabel, '×');
    const previous = button('photo-lightbox-previous', gallery.dataset.previousLabel, '←');
    const next = button('photo-lightbox-next', gallery.dataset.nextLabel, '→');
    const image = document.createElement('img');
    image.className = 'photo-lightbox-image';
    image.draggable = false;
    const stage = document.createElement('div');
    stage.className = 'photo-lightbox-stage';
    stage.append(image, previous, next);
    const caption = document.createElement('p');
    caption.className = 'photo-lightbox-caption';
    caption.setAttribute('aria-live', 'polite');
    const description = document.createElement('span');
    const count = document.createElement('span');
    count.className = 'photo-lightbox-count';
    caption.append(description, count);
    const error = document.createElement('p');
    error.className = 'photo-lightbox-error';
    error.setAttribute('role', 'status');
    error.hidden = true;
    const original = document.createElement('a');
    original.textContent = gallery.dataset.originalLabel;
    original.target = '_blank';
    original.rel = 'noopener noreferrer';
    error.append(gallery.dataset.errorLabel + ' ', original);
    frame.append(close, stage, caption, error);
    dialog.append(frame);
    document.body.append(dialog);

    let activeIndex = 0;
    let opener;
    let previousOverflow = '';
    let touchStart;

    function show(index) {
        activeIndex = (index + links.length) % links.length;
        const link = links[activeIndex];
        const thumbnail = link.querySelector('img');
        description.textContent = link.closest('figure').querySelector('figcaption')?.textContent || thumbnail.alt;
        count.textContent = (activeIndex + 1) + ' / ' + links.length;
        image.alt = thumbnail.alt;
        error.hidden = true;
        image.hidden = false;
        original.href = link.href;
        image.src = link.href;
        previous.hidden = links.length < 2;
        next.hidden = links.length < 2;
    }

    gallery.addEventListener('click', event => {
        const link = event.target.closest('figure > a');
        const index = links.indexOf(link);
        if (index < 0 || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        opener = link;
        previousOverflow = document.body.style.overflow;
        show(index);
        dialog.showModal();
        document.body.style.overflow = 'hidden';
    });
    close.addEventListener('click', () => dialog.close());
    previous.addEventListener('click', () => show(activeIndex - 1));
    next.addEventListener('click', () => show(activeIndex + 1));
    dialog.addEventListener('click', event => {
        if (event.target === dialog) dialog.close();
    });
    dialog.addEventListener('keydown', event => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            show(activeIndex + (event.key === 'ArrowLeft' ? -1 : 1));
        }
    });
    dialog.addEventListener('close', () => {
        document.body.style.overflow = previousOverflow;
        touchStart = undefined;
        if (opener?.isConnected) opener.focus({ preventScroll: true });
    });
    image.addEventListener('error', () => {
        image.hidden = true;
        error.hidden = false;
    });
    image.addEventListener('pointerdown', event => {
        if (event.pointerType === 'touch') touchStart = { x: event.clientX, y: event.clientY };
    });
    image.addEventListener('pointerup', event => {
        if (!touchStart) return;
        const dx = event.clientX - touchStart.x;
        const dy = event.clientY - touchStart.y;
        touchStart = undefined;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) show(activeIndex + (dx < 0 ? 1 : -1));
    });
    image.addEventListener('pointercancel', () => { touchStart = undefined; });
})();

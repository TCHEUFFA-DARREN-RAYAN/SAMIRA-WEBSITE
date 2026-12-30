// Shared by every page: header, phone menu, scroll reveals, opening hours, reviews.
(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  // Header turns solid once the page moves
  const header = $('.site-header');
  const paintHeader = () => header.classList.toggle('is-solid', scrollY > 24);
  addEventListener('scroll', paintHeader, { passive: true });
  paintHeader();

  // Phone menu
  const menu = $('#menu');
  const menuBtn = $('.menu-btn');
  const setMenu = open => {
    menu.classList.toggle('is-open', open);
    menu.inert = !open;
    menuBtn.setAttribute('aria-expanded', open);
    menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    document.documentElement.style.overflow = open ? 'hidden' : '';
    $('main').inert = open;
  };
  menuBtn.addEventListener('click', () => setMenu(!menu.classList.contains('is-open')));
  menu.addEventListener('click', event => { if (event.target.closest('a')) setMenu(false); });
  addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.classList.contains('is-open')) { setMenu(false); menuBtn.focus(); }
  });
  matchMedia('(min-width: 900px)').addEventListener('change', event => { if (event.matches) setMenu(false); });
  menu.inert = true;

  // Reveals and mirrors switching on
  const seen = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-in');
      seen.unobserve(entry.target);
    }
  }, { threshold: .12, rootMargin: '0px 0px -6% 0px' });
  $$('[data-reveal], .mirror').forEach(element => seen.observe(element));

  // Today's hours, on Moncton time. Open Monday to Saturday, 10 AM to 7 PM.
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Moncton' }));
  const sunday = now.getDay() === 0;
  const hour = now.getHours();
  const status = sunday ? 'Closed today. Open Monday at 10 AM'
    : hour < 10 ? 'Open today from 10 AM to 7 PM'
    : hour < 19 ? 'Open now, until 7 PM'
    : now.getDay() === 6 ? 'Closed now. Open Monday at 10 AM' : 'Closed now. Open tomorrow at 10 AM';
  $$('[data-hours]').forEach(element => { element.textContent = status; });
  $$('[data-year]').forEach(element => { element.textContent = now.getFullYear(); });

  // Dialogs: a click on the backdrop or on [data-close] closes them
  $$('dialog').forEach(dialog => dialog.addEventListener('click', event => {
    if (event.target === dialog && !dialog.matches('.sheet') || event.target.closest('[data-close]')) dialog.close();
  }));

  // Reviews
  const track = $('.reviews-track');
  if (!track) return;
  // The server stores reviews HTML-escaped; this turns them back into plain text, never into HTML.
  const plain = text => { const box = document.createElement('textarea'); box.innerHTML = text; return box.value; };
  const icon = (name, off) => `<svg class="icon${off ? ' off' : ''}" aria-hidden="true"><use href="images/icons.svg#${name}"/></svg>`;
  const card = ({ name, review, rating, date }) => {
    const figure = document.createElement('figure');
    const stars = Math.min(5, Math.max(1, Number(rating) || 5));
    figure.className = 'review';
    figure.innerHTML = `<blockquote></blockquote><figcaption><div class="stars" role="img" aria-label="${stars} out of 5">${
      [1, 2, 3, 4, 5].map(n => icon('star', n > stars)).join('')}</div><b></b><time></time></figcaption>`;
    $('blockquote', figure).textContent = plain(review);
    $('b', figure).textContent = plain(name);
    $('time', figure).textContent = new Date(date).toLocaleDateString('en-CA', { month: 'long', year: 'numeric' });
    return figure;
  };
  const [prev, next] = $$('.arrows button');
  const paintArrows = () => {
    prev.disabled = track.scrollLeft < 8;
    next.disabled = track.scrollLeft > track.scrollWidth - track.clientWidth - 8;
    $('.arrows').hidden = prev.disabled && next.disabled;
  };
  const step = direction => track.scrollBy({ left: direction * (track.firstElementChild?.offsetWidth + 32), behavior: 'smooth' });
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  track.addEventListener('scroll', paintArrows, { passive: true });
  addEventListener('resize', paintArrows);

  fetch('review.php')
    .then(response => { if (!response.ok) throw new Error(response.status); return response.json(); })
    .then(reviews => {
      if (reviews.length) track.replaceChildren(...reviews.map(card));
      else track.innerHTML = '<p class="lede">No reviews here yet. Yours could be the first.</p>';
    })
    .catch(() => { track.innerHTML = '<p class="lede">Reviews could not be loaded. You can read them on <a href="https://www.fresha.com/a/samira-moncton-16-waterloo-street-w3x3i9ch">Fresha</a>.</p>'; })
    .finally(paintArrows);

  const dialog = $('#review-dialog');
  const form = $('form', dialog);
  const note = $('.form-note', dialog);
  const send = $('[type="submit"]', form);
  $('[data-review]').addEventListener('click', () => { note.textContent = ''; dialog.showModal(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    if (!data.name.trim() || !data.review.trim()) { note.textContent = 'Please add your name and a few words.'; return; }
    send.disabled = true;
    note.textContent = 'Sending your review.';
    try {
      const response = await fetch('review.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: data.name.trim(), review: data.review.trim(), rating: Number(data.rating) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.errors?.join('. ') || 'Your review was not saved. Please try again.');
      track.querySelector('p')?.remove();
      track.prepend(card(result.review));
      track.scrollTo({ left: 0 });
      paintArrows();
      form.reset();
      dialog.close();
    } catch (error) {
      note.textContent = error instanceof SyntaxError || error instanceof TypeError
        ? 'Your review was not saved. Check your connection and try again.' : error.message;
    } finally {
      send.disabled = false;
    }
  });
})();

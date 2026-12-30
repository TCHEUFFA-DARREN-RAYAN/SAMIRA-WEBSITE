// Home page, wide screens: the mirror beside the service list shows the service you point at.
(() => {
  const stage = document.querySelector('.menu-stage');
  const rows = [...document.querySelectorAll('.menu-rows a')];
  let photos = null;
  const show = index => {
    rows.forEach((row, i) => row.classList.toggle('is-on', i === index));
    photos.forEach((photo, i) => photo.classList.toggle('is-on', i === index));
  };
  const wide = matchMedia('(min-width: 900px)');
  const start = () => {
    if (!wide.matches || photos) return;
    photos = rows.map(row => {
      const photo = new Image();
      photo.src = row.querySelector('img').getAttribute('src').replace('-s.webp', '.webp');
      photo.alt = '';
      return photo;
    });
    stage.append(...photos);
    rows.forEach((row, i) => ['pointerenter', 'focus'].forEach(type => row.addEventListener(type, () => show(i))));
    show(0);
  };
  wide.addEventListener('change', start);
  // Large photos are fetched only when the list comes near
  new IntersectionObserver((entries, observer) => {
    if (entries.some(entry => entry.isIntersecting)) { observer.disconnect(); start(); }
  }, { rootMargin: '600px' }).observe(document.querySelector('.menu-list'));
})();

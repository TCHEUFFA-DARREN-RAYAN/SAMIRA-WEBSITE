// Services page: marks the category in view and keeps it visible in the sticky bar.
(() => {
  const bar = document.querySelector('.cats ul');
  const links = new Map([...bar.querySelectorAll('a')].map(link => [link.hash.slice(1), link]));
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  // A thin line across the screen, 40% down: the section touching it is the one being read.
  const seen = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      const link = links.get(target.id);
      if (isIntersecting) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
    const link = bar.querySelector('[aria-current]');
    bar.scrollTo({
      left: link ? link.offsetLeft - (bar.clientWidth - link.offsetWidth) / 2 : 0,
      behavior: calm.matches ? 'auto' : 'smooth',
    });
  }, { rootMargin: '-40% 0px -59.9% 0px' });
  links.forEach((link, id) => seen.observe(document.getElementById(id)));
})();

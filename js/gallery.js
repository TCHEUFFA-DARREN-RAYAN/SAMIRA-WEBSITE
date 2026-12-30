// Gallery page: the photo mosaic, the filters and the full-screen viewer.
(() => {
  const wall = document.querySelector('.wall');
  const root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const looks = [...wall.children].map(item => {
    const link = item.firstElementChild;
    const img = link.firstElementChild;
    const width = Number(img.getAttribute('width'));
    return {
      item, link, img, width,
      ratio: width / Number(img.getAttribute('height')),
      caption: link.lastElementChild.textContent,
      kind: item.dataset.kind,
      service: item.dataset.service,
      lead: 'lead' in item.dataset,   // may be shown large
      minor: 'small' in item.dataset, // kept small
      whole: 'whole' in item.dataset, // several pictures in one: never cropped or tiny
    };
  });
  let shown = looks;

  /* The mosaic
     The wall is a stack of bands, each as wide as the screen. A band is a row of columns, and a column stacks single
     photos or pairs. Any such band can be sized so that every edge meets, using the photos' own proportions, so there
     are never holes. The photos keep their order; the code tries every way to cut the list into bands and keeps the
     best-looking one. It works for any number of photos, any filter and any width. */
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const makeBands = (shapes, maxColumns, maxPhotos) => {
    const bands = [];
    const grow = (columns, count) => {
      if (columns.length) bands.push({ columns, count, key: String(columns.map(shape => shape.join('+'))) });
      if (columns.length === maxColumns) return;
      for (const shape of shapes) {
        const total = count + shape.reduce((sum, n) => sum + n, 0);
        if (total <= maxPhotos) grow([...columns, shape], total);
      }
    };
    grow([], 0);
    return bands;
  };
  const single = [1], two = [1, 1], three = [1, 1, 1];
  const phone = makeBands([single, two, three, [1, 1, 1, 1]], 2, 7);
  const tablet = makeBands([single, two, three, [1, 2], [2, 1]], 3, 7);
  const desktop = makeBands([single, two, three, [1, 2], [2, 1]], 5, 7);

  // Sizes one band exactly. Height is a straight line in width (h = a * w + b) for a photo, a stack and a row alike.
  const fit = ({ columns }, photos, width, gap, small) => {
    const alone = columns.length === 1;
    let next = 0;
    const parts = columns.map(shape => {
      const rows = shape.map(count => {
        const cells = photos.slice(next, next += count).map(look =>
          ({ look, ratio: small && !alone ? clamp(look.ratio, .66, 1.12) : clamp(look.ratio, .62, 2) }));
        const sum = cells.reduce((total, cell) => total + cell.ratio, 0);
        return { cells, a: 1 / sum, b: -(count - 1) * gap / sum };
      });
      return { rows, a: rows.reduce((t, r) => t + r.a, 0), b: rows.reduce((t, r) => t + r.b, 0) + (rows.length - 1) * gap };
    });
    const flex = parts.reduce((total, part) => total + 1 / part.a, 0);
    const height = (width - (parts.length - 1) * gap + parts.reduce((total, part) => total + part.b / part.a, 0)) / flex;
    const boxes = [], edges = [], seams = [];
    let x = 0;
    for (const part of parts) {
      const partWidth = (height - part.b) / part.a;
      const breaks = [];
      let y = 0;
      for (const row of part.rows) {
        if (y) breaks.push(y);
        const rowHeight = row.a * partWidth + row.b;
        let cellX = x;
        for (const { look, ratio } of row.cells) {
          boxes.push({ look, x: cellX, y, w: rowHeight * ratio, h: rowHeight });
          cellX += rowHeight * ratio + gap;
        }
        y += rowHeight + gap;
      }
      seams.push(breaks);
      x += partWidth + gap;
      edges.push(x);
    }
    edges.pop();
    return { boxes, edges, seams, height };
  };

  // How far a band is from what we want: lower is better
  const judge = (band, geometry, width, small, total) => {
    const { boxes, edges, seams, height } = geometry;
    if (boxes.some(box => box.w < 40 || box.h < 40)) return Infinity;
    const count = boxes.length;
    const areas = boxes.map(box => box.w * box.h);
    const average = width * height / count;
    let cost = 0;
    if (small) {
      if (count === 1) {
        const [{ look }] = boxes;
        cost += look.ratio < 1.2 ? 9 : look.whole ? -3 : look.lead ? -1.6 : look.minor ? 4 : 1.6;
      } else {
        if (band.columns.length === 1) return Infinity;
        cost += Math.max(0, Math.abs(edges[0] / width - .5) - .07) * 60;
        cost += boxes.filter(box => box.look.whole).length * 14;
        cost += count < 4 ? 2.2 : 0;
      }
    } else {
      const least = Math.max(150, width * .125);
      const target = Math.max((width / clamp(width / 330, 2.4, 5.2)) ** 2, width * Math.min(width * .6, 780) / total); // a short list gets larger photos
      if (band.columns.length === 1) cost += 12;
      else if (seams.every(breaks => !breaks.length)) cost += 3.5; // a plain row
      cost += 1.6 * count * Math.log(average / target) ** 2;
      cost += Math.max(0, height / Math.min(width * .66, 860) - 1) * 14;
      const spread = Math.log(Math.max(...areas) / Math.min(...areas)); // the largest photo should be 4 or 5 times the smallest
      cost += 1.1 * Math.abs(spread - 1.5) + 4 * Math.max(0, spread - 2.1);
      boxes.forEach((box, i) => {
        cost += Math.max(0, least / box.w - 1) * 12 + Math.max(0, least * .8 / box.h - 1) * 12;
        if (box.look.lead) cost -= 1.7 * clamp(Math.log(areas[i] / average), -1, 1);
        if (box.look.minor) cost += 2.5 * Math.max(0, Math.log(areas[i] / average) + .2);
        if (box.look.whole) cost += Math.max(0, least * 2.1 / box.w - 1) * 10;
      });
    }
    boxes.forEach(box => { cost += Math.max(0, box.w / box.look.width - 1.02) * 30; });
    // Neighbouring columns should not break at the same height
    for (let i = 1; i < seams.length; i++)
      for (const a of seams[i - 1]) for (const b of seams[i]) if (Math.abs(a - b) < height * .06) cost += small ? 4 : 1.5;
    return cost;
  };

  const arrange = (photos, width, gap) => {
    const small = width < 640;
    const bands = small ? phone : width < 1000 ? tablet : desktop;
    const best = photos.map(() => []);
    best.push([]);
    best[0].push({ cost: 0 });
    photos.forEach((_, start) => {
      const from = best[start].sort((a, b) => a.cost - b.cost).slice(0, 8);
      if (!from.length) return;
      for (const band of bands) {
        const end = start + band.count;
        if (end > photos.length) continue;
        const geometry = fit(band, photos.slice(start, end), width, gap, small);
        const own = judge(band, geometry, width, small, photos.length);
        if (own === Infinity) continue;
        for (const before of from) {
          let cost = before.cost + own;
          if (before.band) { // Avoid repeating a band, and gutters that run on from one band to the next
            if (before.band.key === band.key) cost += 3;
            if (small && before.band.count === 1 && band.count === 1) cost += 5;
            for (const a of before.geometry.edges) for (const b of geometry.edges) if (Math.abs(a - b) < width * .03) cost += 1.2;
          }
          best[end].push({ cost, before, band, geometry });
        }
      }
    });
    const path = [];
    for (let step = best[photos.length].sort((a, b) => a.cost - b.cost)[0]; step?.band; step = step.before) path.unshift(step.geometry);
    return path;
  };

  const layOut = () => {
    const width = wall.clientWidth;
    const gap = parseFloat(getComputedStyle(wall).getPropertyValue('--gap'));
    let top = 0;
    for (const { boxes, height } of arrange(shown, width, gap)) {
      for (const { look, x, y, w, h } of boxes) {
        look.item.style.cssText = `left:${x}px;top:${top + y}px;width:${w}px;height:${h}px;--d:${(x / width * .22).toFixed(2)}s`;
        if (look.img.srcset) look.img.sizes = `${Math.ceil(w)}px`;
      }
      top += height + gap;
    }
    wall.style.height = `${top - gap}px`;
    wall.classList.add('is-set');
  };
  layOut();
  let lastWidth = wall.clientWidth;
  new ResizeObserver(() => {
    if (wall.clientWidth === lastWidth) return;
    lastWidth = wall.clientWidth;
    layOut();
  }).observe(wall);

  /* Filters */
  const bar = document.querySelector('.filters');
  const buttons = [...bar.querySelectorAll('button')];
  const status = document.querySelector('#wall-status');
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  let filter = 'all';
  let moving = null;

  const paintButtons = () => {
    for (const button of buttons) {
      const on = button.dataset.filter === filter;
      button.setAttribute('aria-pressed', on);
      if (on) bar.scrollTo({ left: button.offsetLeft - (bar.clientWidth - button.offsetWidth) / 2, behavior: calm.matches ? 'auto' : 'smooth' });
    }
  };
  const applyFilter = () => {
    shown = looks.filter(look => filter === 'all' || look.kind === filter);
    looks.forEach(look => { look.item.hidden = !shown.includes(look); });
    layOut();
    // Further down than the first photo: go back up to it
    const start = bar.parentElement.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(bar).top);
    if (scrollY > start) scrollTo({ top: start, behavior: 'instant' });
  };
  // Only photos on or near the screen are worth moving one by one
  const nameVisible = () => looks.forEach((look, i) => {
    const box = look.item.getBoundingClientRect();
    look.item.style.viewTransitionName = box.height && box.bottom > -200 && box.top < innerHeight + 200 ? `look-${i}` : '';
  });

  const show = async (kind, animate = true) => {
    if (kind === filter) return;
    filter = kind;
    paintButtons();
    const coming = looks.filter(look => kind === 'all' || look.kind === kind);
    status.textContent = `${coming.length} photos: ${buttons.find(button => button.dataset.filter === kind).textContent}`;
    looks.forEach(look => look.item.classList.add('is-in'));
    if (!animate || calm.matches) return applyFilter();

    // Give the first photos a moment to load, so nothing glides in empty
    const first = coming.slice(0, 8).map(({ img }) => { img.loading = 'eager'; return img.decode().catch(() => {}); });
    await Promise.race([Promise.all(first), wait(400)]);
    if (filter !== kind) return;

    if (!document.startViewTransition) {
      wall.classList.add('is-away');
      await wait(200);
      if (filter !== kind) return;
      applyFilter();
      wall.classList.remove('is-away');
      return;
    }
    moving?.skipTransition();
    root.classList.add('is-filtering');
    nameVisible();
    const transition = moving = document.startViewTransition(() => { applyFilter(); nameVisible(); });
    transition.finished.finally(() => {
      if (moving !== transition) return;
      moving = null;
      root.classList.remove('is-filtering');
      looks.forEach(look => { look.item.style.viewTransitionName = ''; });
    });
  };

  const fromAddress = () => {
    const kind = location.hash.slice(1);
    return buttons.some(button => button.dataset.filter === kind) ? kind : 'all';
  };
  bar.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const kind = button.dataset.filter;
    history.replaceState(history.state, '', kind === 'all' ? location.pathname + location.search : `#${kind}`);
    show(kind);
  });
  // While photos are gliding the browser sends every click to the root element: pass a filter click on to its button
  addEventListener('click', event => {
    if (event.target !== root || !moving) return;
    const transition = moving;
    transition.skipTransition();
    transition.finished.then(() => requestAnimationFrame(() =>
      document.elementFromPoint(event.clientX, event.clientY)?.closest('.filters button')?.click()));
  });
  addEventListener('hashchange', () => show(fromAddress()));
  show(fromAddress(), false);

  /* Full-screen viewer
     js/site.js already closes any dialog when the click lands on the dialog itself or on [data-close]. The photo strip
     covers the dialog, so the black around a photo is handled here; closing twice does nothing. */
  const viewer = document.querySelector('.viewer');
  const track = viewer.querySelector('.viewer-track');
  const [heading, prices, count] = ['h2', '.viewer-bar .link', '.viewer-count'].map(selector => viewer.querySelector(selector));
  const steps = [...viewer.querySelectorAll('[data-step]')];
  const priceText = {
    hair: 'See hair prices', treatments: 'See hair treatment prices', eyebrows: 'See brow and lash prices', facial: 'See facial prices',
    nails: 'See nail prices', waxing: 'See waxing prices', henna: 'See henna and piercing prices', tattoo: 'See tattoo prices', packages: 'See the bridal package',
  };
  let set = [];      // the photos being stepped through
  let slides = [];
  let at = 0;        // the photo on screen
  let goal = 0;      // the photo we are moving to
  let opener = null;
  let settle = 0;

  const paint = index => {
    at = index;
    const look = set[at];
    heading.textContent = look.caption;
    prices.href = `services.html#${look.service}`;
    prices.firstElementChild.textContent = priceText[look.service];
    count.textContent = `${at + 1} of ${set.length}`;
    steps.forEach(button => button.setAttribute('aria-disabled', !set[at + Number(button.dataset.step)]));
    slides.forEach((slide, i) => {
      slide.ariaHidden = i === at ? null : 'true';
      const img = slide.querySelector('img');
      if (Math.abs(i - at) < 2 && !img.src) img.src = set[i].link.href; // this photo and the ones beside it
    });
  };
  const slideTo = (index, behavior) => {
    goal = clamp(index, 0, set.length - 1);
    track.scrollTo({ left: goal * track.clientWidth, behavior: calm.matches ? 'instant' : behavior });
  };

  const open = look => {
    set = shown;
    opener = look.link;
    slides = set.map(({ img, width, ratio }) => {
      const slide = document.createElement('div');
      slide.className = 'viewer-slide';
      slide.innerHTML = '<div><img draggable="false"></div>';
      const photo = slide.querySelector('img');
      photo.alt = img.alt;
      photo.style.cssText = `--ratio:${ratio};--width:${width}px;object-position:${img.style.objectPosition}`;
      if (img.complete && img.currentSrc) photo.style.backgroundImage = `url("${img.currentSrc}")`; // shows until the large file is in
      return slide;
    });
    track.replaceChildren(...slides);
    paint(set.indexOf(look));
    const showIt = () => {
      root.classList.add('is-viewing');
      viewer.showModal();
      slideTo(at, 'instant');
    };
    if (!document.startViewTransition || calm.matches) return showIt();
    moving?.skipTransition();
    root.classList.add('is-opening');
    look.img.style.viewTransitionName = 'look';
    const large = slides[at].querySelector('img');
    const transition = document.startViewTransition(() => {
      look.img.style.viewTransitionName = '';
      showIt();
      large.style.viewTransitionName = 'look';
    });
    transition.finished.finally(() => {
      root.classList.remove('is-opening');
      large.style.viewTransitionName = '';
    });
  };

  wall.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return; // new tab still works
    event.preventDefault();
    open(looks.find(look => look.link === link));
  });
  steps.forEach(button => button.addEventListener('click', () => slideTo(goal + Number(button.dataset.step), 'smooth')));
  viewer.addEventListener('keydown', event => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    slideTo(goal + step, 'smooth');
  });
  track.addEventListener('scroll', () => {
    if (!viewer.open) return;
    const index = clamp(Math.round(track.scrollLeft / track.clientWidth), 0, set.length - 1);
    if (index !== at) paint(index);
    clearTimeout(settle);
    settle = setTimeout(() => { goal = at; }, 140);
  }, { passive: true });
  track.addEventListener('click', event => { if (!event.target.closest('img')) viewer.close(); });
  viewer.addEventListener('close', () => {
    root.classList.remove('is-viewing');
    opener.focus({ preventScroll: true });
  });
  // Turning the phone keeps the same photo in view
  new ResizeObserver(() => { if (viewer.open) slideTo(goal, 'instant'); }).observe(track);
})();

const shelf = document.querySelector('.shelf');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let current = null;

// the placeholder book already in index.html
setupBook(document.getElementById('book'), { title: 'Book title', author: 'Author', year: 'Year', rating: '★★★★☆', review: 'Review text goes here.' });

// Clicking a book on the shelf pulls it out and shows its data in the panel.
function setupBook(book, data) {
  book.querySelector('.spine').textContent = data.title;
  book.addEventListener('click', () => openBook(book, data));
}

function openBook(book, data) {
  if (current) return;
  // size comes from the book's own --t/--h/--d
  const T = parseFloat(book.style.getPropertyValue('--t'));
  const H = parseFloat(book.style.getPropertyValue('--h'));
  const D = parseFloat(book.style.getPropertyValue('--d'));
  const r = book.getBoundingClientRect();
  const vw = innerWidth, vh = innerHeight;

  // where the cover ends up, and how big
  const Hb = Math.min(380, vh * .6), s = Hb / H, Tb = T * s, Db = D * s;
  const panelW = Math.min(320, vw - Db - 60);
  const cx = (vw - (Db + panelW - 16)) / 2 + Db / 2, cy = vh / 2;

  const stage = document.createElement('div');
  stage.className = 'stage';
  stage.innerHTML = `
    <div class="backdrop"></div>
    <div class="pclip"><div class="panel"><button>close</button></div></div>
    <div class="fly"></div>`;
  const fly = stage.querySelector('.fly'), clip = stage.querySelector('.pclip'), panel = stage.querySelector('.panel');

  // panel text (textContent, since search results come from outside)
  const lines = [
    ['strong', data.title],
    ['p', [data.author, data.year].filter(Boolean).join(' · ')],
    ['p', data.rating],
    ['p', data.review]
  ];
  for (const [tag, text] of lines) {
    if (!text) continue;
    const el = document.createElement(tag);
    el.textContent = text;
    panel.append(el);
  }

  // flying copy: same box as the shelf book, built at full size
  const box = book.querySelector('.box').cloneNode(true);
  box.style.cssText = `--t:${Tb}px;--h:${Hb}px;--d:${Db}px`;
  // scale the spine text with the box so it matches the shelf book at the start of the animation
  box.querySelector('.spine').style.fontSize = `${12 * s}px`;
  fly.append(box);

  // copy is built at full size, then scaled down to sit exactly where the shelf book is
  Object.assign(fly.style, { left: `${cx - Tb / 2}px`, top: `${cy - Hb / 2}px`, width: `${Tb}px`, height: `${Hb}px`, transformOrigin: `50% 50% ${-Db / 2}px` });
  const w = Db / 2 - 16 + panelW;
  Object.assign(clip.style, { left: `${cx}px`, top: `${cy - Hb / 2 + 10}px`, width: `${w}px`, height: `${Hb - 20}px` });
  panel.style.width = `${panelW}px`;
  panel.style.setProperty('--hide', `${w + 4}px`);

  const sx = r.left + r.width / 2, sy = r.top + r.height / 2, z0 = Db / 2 - D / 2;
  const frames = [
    { offset: 0,  transform: `translate3d(${sx - cx}px, ${sy - cy - 10}px, ${z0 + 40}px) rotateY(0deg) scale(${1 / s})`, easing: 'cubic-bezier(.3,.6,.35,1)' }, // hover position
    { offset: .3, transform: `translate3d(${sx - cx}px, ${sy - cy - 20}px, ${z0 + 190}px) rotateY(0deg) scale(${1 / s})`, easing: 'cubic-bezier(.55,0,.2,1)' }, // slide straight out
    { offset: 1,  transform: `translate3d(0px, 0px, ${Db / 2 - Tb / 2}px) rotateY(-90deg) scale(1)` },                                                     // turn to show cover
  ];

  document.body.append(stage);
  book.classList.add('out');
  const anim = fly.animate(frames, { duration: reduce ? 1 : 1100, fill: 'both' });
  requestAnimationFrame(() => stage.classList.add('on'));
  const t = setTimeout(() => stage.classList.add('show'), reduce ? 0 : 800);

  const close = async () => {
    if (current.closing) return;
    current.closing = true;
    clearTimeout(t);
    stage.classList.remove('show');
    await new Promise(res => setTimeout(res, reduce ? 0 : 350));
    stage.classList.remove('on');
    anim.reverse();
    await anim.finished;
    stage.remove();
    book.classList.remove('out');
    current = null;
  };
  current = { close, closing: false };
  stage.querySelector('.backdrop').onclick = close;
  panel.querySelector('button').onclick = close;
}

addEventListener('keydown', e => { if (e.key === 'Escape' && current) current.close(); });
addEventListener('resize', () => { if (current) current.close(); });


// ---- search (Open Library) ----

const form = document.getElementById('search');
const input = form.querySelector('input');
const results = document.getElementById('results');
const added = new Set();   // ids already on the shelf

form.addEventListener('submit', async e => {
  e.preventDefault();
  const q = input.value.trim();
  if (!q) return;
  results.textContent = 'Searching...';
  try {
    const url = 'https://openlibrary.org/search.json?limit=10&fields=key,title,author_name,first_publish_year,number_of_pages_median&q=' + encodeURIComponent(q);
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status);
    const { docs } = await res.json();
    results.replaceChildren(...docs.map(resultItem));
    if (!docs.length) results.textContent = 'No results.';
  } catch {
    results.textContent = 'Search failed.';
  }
});

// one result: "Title · Author · Year [Add]"
function resultItem(doc) {
  const data = {
    id: doc.key,
    title: doc.title,
    author: doc.author_name ? doc.author_name[0] : '',
    year: doc.first_publish_year,
    pages: doc.number_of_pages_median
  };
  const li = document.createElement('li');
  li.textContent = [data.title, data.author, data.year].filter(Boolean).join(' · ') + ' ';
  const btn = document.createElement('button');
  btn.textContent = added.has(data.id) ? 'Added' : 'Add';
  btn.disabled = added.has(data.id);
  btn.onclick = () => {
    added.add(data.id);
    addBook(data);
    btn.textContent = 'Added';
    btn.disabled = true;
  };
  li.append(btn);
  return li;
}

// Puts a new book on the shelf, built like the one in index.html.
// More pages = thicker spine (18px to 64px).
function addBook(data) {
  const pages = Number(data.pages);
  const t = pages > 0 ? Math.round(Math.min(64, Math.max(18, 14 + pages * 0.06))) : 44;
  const book = document.createElement('button');
  book.className = 'book';
  book.setAttribute('aria-label', data.title);
  book.style.cssText = `--t:${t}px;--h:220px;--d:150px`;
  book.innerHTML = `
    <div class="box">
      <div class="face spine"></div>
      <div class="face cover"></div>
      <div class="face back"></div>
      <div class="face top"></div>
    </div>`;
  book.querySelector('.cover').textContent = data.title;
  shelf.append(book);
  setupBook(book, data);
}

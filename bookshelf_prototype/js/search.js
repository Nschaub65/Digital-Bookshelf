// Search page: queries Open Library and lets the user add a result to the shelf.
//
// Hand-off to the shelf: when "Add to shelf" is clicked this fires a
// "shelf:add" event on document with the book in event.detail.
// js/shelf.js listens for it, saves the book with addBook() (js/data.js)
// and redraws the shelf.

(function () {
    const API = 'https://openlibrary.org/search.json';
    const FIELDS = 'key,title,author_name,first_publish_year,cover_i,number_of_pages_median';

    const page = document.getElementById('page-search');
    const input = document.getElementById('search-input');
    const status = page.querySelector('.search-status');
    const list = page.querySelector('.results');
    const template = document.getElementById('result-template');

    const added = new Set();      // ids of books already on the shelf
    let timer = null;

    // start with the books already on the shelf so they show "On shelf"
    // (getBooks() comes from js/data.js, which loads before this file)
    getBooks().then((books) => books.forEach((b) => added.add(b.id))).catch(() => {});
    let controller = null;        // lets a newer search cancel an older one

    // ---- input handling ----

    // no reload on Enter, and Enter searches right away
    page.querySelector('.search-form').addEventListener('submit', (e) => {
        e.preventDefault();
        clearTimeout(timer);
        search(input.value);
    });

    // wait for a pause in typing so we don't send a request per keystroke
    input.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => search(input.value), 400);
    });

    // focus the box when the search page opens
    window.addEventListener('hashchange', () => {
        if (location.hash === '#search') input.focus();
    });
    if (location.hash === '#search') input.focus();

    // ---- searching ----

    async function search(raw) {
        const query = raw.trim();
        if (controller) controller.abort();

        if (query.length < 2) {
            list.replaceChildren();
            status.textContent = '';
            return;
        }

        controller = new AbortController();
        status.textContent = 'Searching…';

        try {
            const url = `${API}?q=${encodeURIComponent(query)}&limit=20&fields=${FIELDS}`;
            const res = await fetch(url, { signal: controller.signal });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();

            const books = data.docs.map(toBook);
            render(books);
            status.textContent = books.length ? '' : `No books found for "${query}"`;
        } catch (err) {
            if (err.name === 'AbortError') return;   // replaced by a newer search
            list.replaceChildren();
            status.textContent = "Couldn't reach the book search. Try again in a moment.";
        }
    }

    // Open Library result -> the shape the shelf uses
    function toBook(doc) {
        return {
            id: doc.key,                                   // e.g. "/works/OL893415W"
            title: doc.title,
            author: doc.author_name ? doc.author_name[0] : '',
            year: doc.first_publish_year || null,
            pages: doc.number_of_pages_median || null,
            coverId: doc.cover_i || null,
            coverColor: colorFor(doc.key),
            rating: null,
            dateRead: null,
            review: ''
        };
    }

    // same book always gets the same light spine color (book text is dark)
    function colorFor(id) {
        let h = 0;
        for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
        return `hsl(${Math.abs(h) % 360}, 35%, 80%)`;
    }

    // ---- drawing results ----

    function render(books) {
        const items = books.map((book) => {
            const li = template.content.firstElementChild.cloneNode(true);

            li.querySelector('[data-field="title"]').textContent = book.title;
            li.querySelector('[data-field="byline"]').textContent =
                [book.author || 'Unknown author', book.year].filter(Boolean).join(' · ');

            const img = li.querySelector('img.result-cover');
            const blank = li.querySelector('.empty-cover');
            if (book.coverId) {
                img.src = `https://covers.openlibrary.org/b/id/${book.coverId}-S.jpg`;
                img.onerror = () => { img.hidden = true; blank.hidden = false; };
                blank.hidden = true;
            } else {
                img.remove();
            }

            const btn = li.querySelector('.add-btn');
            if (added.has(book.id)) markAdded(btn);
            btn.addEventListener('click', () => {
                added.add(book.id);
                markAdded(btn);
                document.dispatchEvent(new CustomEvent('shelf:add', { detail: book }));
            });
            return li;
        });
        list.replaceChildren(...items);
    }

    function markAdded(btn) {
        btn.textContent = 'On shelf';
        btn.disabled = true;
    }
})();
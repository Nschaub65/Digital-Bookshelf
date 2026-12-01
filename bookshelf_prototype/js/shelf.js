/* =====================================================================
   BOOKSHELF PROTOTYPE: js/shelf.js

   Everything else: formatting, template filling, shelf building,
   navigation, and startup. All markup lives in index.html and all
   styling lives in style.css.

   How it connects:
     - Loaded last, so js/data.js and js/pullout.js have already run.
     - Calls getBooks() from js/data.js to get the books.
     - Each book's click handler calls openBook() from js/pullout.js,
       and showRoute() uses `current` from js/pullout.js to close an
       open book before switching pages.
     - js/pullout.js in turn uses this file's bookSize, formatBook,
       fill, setBookVars and template.

   How a book gets onto the shelf:
     1. init() runs when the page loads.
     2. getBooks() (js/data.js) returns the user's logged books as plain data.
     3. renderShelf() loops through that list.
     4. createBookEl() makes one book per entry: it copies the blueprint
        in index.html (<template id="book-template">), fills in the text,
        sets the size and color, and adds a click handler.
     5. Clicking a book runs openBook() (js/pullout.js), which plays the
        pull-out animation and fills the details panel with that book's data.

   Sections (numbering matches the original single file):
     2. FORMATTING     raw data -> sizes and display text
     3. TEMPLATE       helpers that fill the HTML blueprint
     4. SHELF          builds the books and puts them on the shelf
     6. NAVIGATION     switches between the shelf and the other pages
     7. STARTUP        kicks everything off
   ===================================================================== */


/* =====================================================================
   2. FORMATTING
   Turns raw book data into what the page actually shows: sizes in
   pixels and ready-to-display text. These functions never touch the
   page; they just take data in and give data back.

   Convention: a value of null means "hide this on the page".
   ===================================================================== */

// Book dimensions in pixels. Every shelf book shares the same height (H)
// and depth (D). Only thickness (T) changes, based on page count.
const BOOK_H = 220, BOOK_D = 150;
const DEFAULT_T = 36;               // thickness to use when page count is unknown

// Works out a book's size. More pages = thicker spine, kept between
// 18px and 64px so very short or very long books still look reasonable.
function bookSize(book) {
    const pages = Number(book.pages);
    const t = pages > 0 ? Math.min(64, Math.max(18, 14 + pages * 0.06)) : DEFAULT_T;
    return { t: Math.round(t), h: BOOK_H, d: BOOK_D };
}

// Converts one raw book into display-ready values. The keys returned here
// are the names used by data-field="..." in index.html, e.g.
// data-field="byline" shows the byline value from this object.
function formatBook(book) {
    const title = String(book.title ?? '').trim() || 'Untitled';
    const author = String(book.author ?? '').trim() || null;
    const pages = Number(book.pages);
    // "Author · Year", skipping whichever part is missing
    const byline = [author, book.year].filter(v => v != null && v !== '').join(' · ');
    return {
        title,
        author,
        label: author ? `${title} by ${author}` : title,   // read aloud by screen readers
        byline: byline || null,
        pages: pages > 0 ? `${pages} pages` : null,
        rating: book.rating != null && book.rating !== '' ? stars(book.rating) : null,
        dateRead: formatDate(book.dateRead),
        review: String(book.review ?? '').trim() || null
    };
}

// Turns a number into a 5-star string, e.g. 4 -> "★★★★☆".
// Rounds to the nearest whole star and clamps to the 0-5 range.
function stars(rating) {
    const n = Math.round(Math.min(5, Math.max(0, Number(rating) || 0)));
    return '★'.repeat(n) + '☆'.repeat(5 - n);
}

// Turns '2024-03-02' into "Read Mar 2024". Returns null (hidden) if the
// date is missing or invalid.
function formatDate(value) {
    if (!value) return null;
    const date = new Date(value);
    if (isNaN(date)) return null;
    // Use UTC so a date-only value like '2024-03-01' doesn't show up as
    // the previous day for users west of Greenwich.
    return 'Read ' + date.toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' });
}


/* =====================================================================
   3. TEMPLATE FILLING
   Helpers that take the HTML blueprint and put a book's data into it.
   ===================================================================== */

// Fills in every element marked with data-field inside `root`
// (including root itself), using values from `data`.
//
//   data-field="title"            sets the element's text to data.title
//   data-field="aria-label:label" sets the aria-label attribute to data.label
//
// If a value is null or missing, the element is hidden (or the attribute
// is removed), which is how missing reviews, ratings, etc. disappear.
function fill(root, data) {
    const els = [...root.querySelectorAll('[data-field]')];
    if (root.matches?.('[data-field]')) els.unshift(root);
    for (const el of els) {
        const field = el.dataset.field, i = field.indexOf(':');
        if (i === -1) {
            // text field
            const value = data[field];
            el.hidden = value == null;
            el.textContent = value ?? '';
        } else {
            // attribute field: "attribute:key"
            const attr = field.slice(0, i), value = data[field.slice(i + 1)];
            if (value == null) el.removeAttribute(attr);
            else el.setAttribute(attr, value);
        }
    }
}

// Passes a book's size (and optional cover color) to the CSS as
// variables. style.css uses --t, --h and --d to build the 3D box, and
// --cover to color its faces.
function setBookVars(el, { t, h, d }, coverColor) {
    el.style.setProperty('--t', `${t}px`);
    el.style.setProperty('--h', `${h}px`);
    el.style.setProperty('--d', `${d}px`);
    if (coverColor) el.style.setProperty('--cover', coverColor);
}


/* =====================================================================
   4. SHELF
   Builds one book element per logged book and puts it on the shelf.
   ===================================================================== */

// Elements from index.html that this section uses
const template = document.getElementById('book-template');  // the book blueprint
const shelf = document.querySelector('.shelf');
const stack = shelf.querySelector('.stack');                // nav books; shelf books go before it
const emptyMsg = shelf.querySelector('.empty');             // "Log your first book"
const errorMsg = shelf.querySelector('.load-error');        // "Couldn't load your books"

// Draws the whole shelf from a list of books. Safe to call again at any
// time (e.g. after the user logs a new book): it removes the old books
// first, then rebuilds.
function renderShelf(books) {
    shelf.querySelectorAll('.book').forEach(el => el.remove());
    errorMsg.hidden = true;
    emptyMsg.hidden = books.length > 0;
    for (const book of books) stack.before(createBookEl(book));
}

// Creates one shelf book from one book's data.
function createBookEl(book) {
    // copy the blueprint (cloneNode(true) copies all the faces inside it too)
    const el = template.content.firstElementChild.cloneNode(true);
    // keep the database id on the element, useful later for editing or deleting
    if (book.id != null) el.dataset.id = book.id;
    fill(el, formatBook(book));                    // text on the spine and cover
    setBookVars(el, bookSize(book), book.coverColor);  // size and color
    el.addEventListener('click', () => openBook(el, book));
    return el;
}


/* =====================================================================
   6. NAVIGATION
   The part of the URL after # decides what's shown:
     (nothing)   -> the shelf
     #search     -> <section id="page-search">
     #friends    -> <section id="page-friends">
     ...and so on.
   The nav books and "Back to shelf" links are ordinary links that
   change the #, so the browser's Back button works too.
   ===================================================================== */

const shelfView = document.getElementById('shelf-view');
const pages = [...document.querySelectorAll('.page')];

// Shows whichever view matches the current URL and hides the rest.
function showRoute() {
    const name = location.hash.slice(1);   // '#search' -> 'search'
    const page = pages.find(p => p.id === `page-${name}`) ?? null;
    current?.teardown();   // close any open book before switching
    shelfView.hidden = page !== null;
    for (const p of pages) p.hidden = p !== page;
}

addEventListener('hashchange', showRoute);


// The Search page (js/search.js) announces a chosen book with a "shelf:add"
// event. Save it with addBook() (js/data.js), then redraw the shelf.
document.addEventListener('shelf:add', async (e) => {
    try {
        await addBook(e.detail);
        renderShelf(await getBooks());
    } catch (err) {
        console.error(err);
    }
});


/* =====================================================================
   7. STARTUP
   Runs once when the page loads.
   ===================================================================== */

async function init() {
    showRoute();   // show the right view for the current URL
    try {
        const books = await getBooks();
        // guard against bad data: anything that isn't a list counts as empty
        renderShelf(Array.isArray(books) ? books : []);
    } catch (err) {
        // loading failed (e.g. the server is down): show the error message
        console.error(err);
        emptyMsg.hidden = true;
        errorMsg.hidden = false;
    }
}

init();
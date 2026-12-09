/* =====================================================================
   BETTERREADS: js/shelf.js

   Builds the 3D books and puts them on shelves. Also holds the small
   helpers every other file uses to show a book: formatBook(), fill()
   and setBookVars().

   How it connects:
     - Loaded second, after js/data.js.
     - refreshShelves() asks js/data.js for the user's books and settings
       and redraws the Read and To Be Read shelves. js/pages.js calls it
       after anything changes (a new review, a removed book, a new sort
       order...). js/main.js calls it once at startup.
     - renderShelf() is also used by the Friends page (js/pages.js) to
       draw a friend's shelf in read-only mode.
     - Clicking a book calls openBook() in js/pullout.js. That's fine even
       though pullout.js loads later, because clicks only happen after
       every script has loaded.

   How a book gets onto a shelf:
     1. refreshShelves() gets { read: [...], tbr: [...] } from getShelves().
     2. renderShelf() sorts one list and loops through it.
     3. createBookEl() copies the blueprint in index.html
        (<template id="book-template">), fills in the text with fill(),
        sets size and color with setBookVars(), and adds a click handler.
   ===================================================================== */


/* =====================================================================
   1. FORMATTING
   Turns raw book data into what the page shows: sizes in pixels and
   ready-to-display text. These functions don't touch the page.
   Convention: a value of null means "hide this on the page".
   ===================================================================== */

// Book dimensions in pixels. Every shelf book shares the same height (H)
// and depth (D). Only thickness (T) changes, based on page count.
const BOOK_H = 220, BOOK_D = 150;
const DEFAULT_T = 36;               // thickness when the page count is unknown

// Works out a book's size. More pages = thicker spine, kept between
// 18px and 64px so very short or very long books still look reasonable.
function bookSize(book) {
    const pages = Number(book.pages);
    const t = pages > 0 ? Math.min(64, Math.max(18, 14 + pages * 0.06)) : DEFAULT_T;
    return { t: Math.round(t), h: BOOK_H, d: BOOK_D };
}

// Picks a hue (0–359) for a book's color from its title and author, so
// the same book is always the same color. The saturation and lightness
// come from the theme in style.css (--book-s, --book-l), so books stay
// muted and readable in both light and dark mode.
function bookHue(book) {
    const text = book.openLibraryKey || `${book.title}|${book.author}`;
    let h = 0;
    for (const c of text) h = (h * 31 + c.charCodeAt(0)) | 0;
    return Math.abs(h) % 360;
}

// Turns a rating into stars, with a half star when needed:
// 4 -> "★★★★☆", 3.5 -> "★★★½☆". Clamps to 0–5.
function stars(rating) {
    const n = Math.round(Math.min(5, Math.max(0, Number(rating) || 0)) * 2) / 2;
    const full = Math.floor(n), half = n % 1 ? 1 : 0;
    return '★'.repeat(full) + (half ? '½' : '') + '☆'.repeat(5 - full - half);
}

// Turns '2026-03-02' into "2 Mar 2026" (in the reader's own language
// format). Returns null if the date is missing or invalid.
function formatDate(value) {
    if (!value) return null;
    const date = new Date(value);
    if (isNaN(date)) return null;
    // A date-only string is read as midnight UTC; showing it in UTC too
    // stops it from turning into the previous day west of Greenwich.
    return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

// Converts one book into display-ready values. The keys returned here
// are the names used by data-field="..." in index.html.
//   options.ownerName: set when showing someone else's book (Friends page),
//                      e.g. "Maya Okafor"
function formatBook(book, options = {}) {
    const title = String(book.title ?? '').trim() || 'Untitled';
    const author = String(book.author ?? '').trim() || null;
    const pages = Number(book.pages);
    const isRead = book.shelf !== 'tbr';
    const hasRating = isRead && book.rating != null && book.rating !== '';
    // "Author · Year", skipping whichever part is missing
    const byline = [author, book.year].filter(v => v != null && v !== '').join(' · ');
    let shelfLabel = isRead ? 'On your Read shelf' : 'On your To Be Read shelf';
    if (options.ownerName) shelfLabel = `From ${options.ownerName}'s shelf`;
    return {
        title,
        author,
        label: author ? `${title} by ${author}` : title,   // read aloud by screen readers
        byline: byline || null,
        shelfLabel,
        pages: pages > 0 ? `${pages} pages` : null,
        rating: hasRating ? stars(book.rating) : null,
        ratingLabel: hasRating ? `Rated ${Number(book.rating)} out of 5 stars` : null,
        liked: isRead && book.liked ? '♥ Liked' : null,
        dateRead: isRead && formatDate(book.dateRead) ? `Read ${formatDate(book.dateRead)}` : null,
        dateAdded: !isRead && formatDate(book.dateAdded) ? `Added ${formatDate(book.dateAdded)}` : null,
        review: isRead ? String(book.review ?? '').trim() || null : null
    };
}

// Returns a sorted copy of a list of books.
//   sort: 'dateRead' (newest first), 'title' (A–Z), 'author' (by last
//         name, A–Z) or 'rating' (highest first).
// To Be Read books have no date read, so "date" uses the date added.
function sortBooks(books, sort) {
    const date = b => b.dateRead || b.dateAdded || '';
    const byDate = (a, b) => date(b).localeCompare(date(a));
    const noArticle = s => String(s ?? '').replace(/^(the|a|an)\s+/i, '');
    // last name, keeping little words that belong to it:
    // "Ursula K. Le Guin" -> "Le Guin", "Ludwig van Beethoven" -> "van Beethoven"
    const lastName = s => {
        const words = String(s ?? '').trim().split(/\s+/);
        let i = words.length - 1;
        while (i > 1 && /^(le|la|de|du|des|da|di|del|van|von|der|den|ter|st\.?)$/i.test(words[i - 1])) i--;
        return words.slice(i).join(' ');
    };
    const compare = {
        dateRead: byDate,
        title: (a, b) => noArticle(a.title).localeCompare(noArticle(b.title)),
        author: (a, b) => lastName(a.author).localeCompare(lastName(b.author)) || byDate(a, b),
        // books without a rating go last
        rating: (a, b) => (b.rating ?? -1) - (a.rating ?? -1) || byDate(a, b)
    }[sort] || byDate;
    return [...books].sort(compare);
}


/* =====================================================================
   2. TEMPLATE FILLING
   Helpers that put a book's data into the HTML blueprints. Text always
   goes in with textContent, so titles from Open Library or reviews
   typed by users can never be run as HTML.
   ===================================================================== */

// Fills in every element marked with data-field inside `root`
// (including root itself), using values from `data`.
//
//   data-field="title"              sets the element's text to data.title
//   data-field="aria-label:label"   sets the aria-label attribute to data.label
//   data-field="rating aria-label:ratingLabel"   does both (space-separated)
//
// If a text value is null or missing the element is hidden; if an
// attribute value is missing the attribute is removed. That's how
// missing reviews, ratings, etc. disappear.
function fill(root, data) {
    const els = [...root.querySelectorAll('[data-field]')];
    if (root.matches?.('[data-field]')) els.unshift(root);
    for (const el of els) {
        for (const field of el.dataset.field.split(/\s+/)) {
            const i = field.indexOf(':');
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
}

// Passes a book's size (and color) to the CSS as variables. style.css
// uses --t, --h and --d to build the 3D box, and --cover to color its
// faces. `hue` is optional (nav books keep their own color).
function setBookVars(el, { t, h, d }, hue) {
    el.style.setProperty('--t', `${t}px`);
    el.style.setProperty('--h', `${h}px`);
    el.style.setProperty('--d', `${d}px`);
    if (hue != null) el.style.setProperty('--cover', `hsl(${hue} var(--book-s) var(--book-l))`);
}


/* =====================================================================
   3. SHELVES
   ===================================================================== */

const bookTemplate = document.getElementById('book-template');   // the book blueprint

// The user's two shelves on the home view (see index.html).
const readShelf = document.querySelector('.shelf[data-shelf="read"]');
const tbrShelf = document.querySelector('.shelf[data-shelf="tbr"]');

// Draws one shelf from a list of books. Safe to call again at any time:
// it removes the old books first, then rebuilds.
//   shelfEl  the .shelf element to fill
//   books    list of Book objects
//   options  { sort, readOnly, ownerName }  (readOnly/ownerName for a friend's shelf)
function renderShelf(shelfEl, books, options = {}) {
    shelfEl.querySelectorAll('.book').forEach(el => el.remove());
    shelfEl.querySelector('.load-error').hidden = true;
    shelfEl.querySelector('.empty').hidden = books.length > 0;
    // Books go before the nav stack if this shelf has one, otherwise at the end.
    const navStack = shelfEl.querySelector('.stack');
    for (const book of sortBooks(books, options.sort)) {
        const el = createBookEl(book, options);
        if (navStack) navStack.before(el);
        else shelfEl.append(el);
    }
}

// Shows the "Couldn't load" message on a shelf instead of books.
function showShelfError(shelfEl) {
    shelfEl.querySelectorAll('.book').forEach(el => el.remove());
    shelfEl.querySelector('.empty').hidden = true;
    shelfEl.querySelector('.load-error').hidden = false;
}

// Creates one 3D book element from one book's data.
function createBookEl(book, options = {}) {
    // copy the blueprint (cloneNode(true) copies all the faces inside it too)
    const el = bookTemplate.content.firstElementChild.cloneNode(true);
    el.dataset.id = book.id;
    fill(el, formatBook(book, options));                 // text on the spine and cover
    setBookVars(el, bookSize(book), bookHue(book));       // size and color
    el.addEventListener('click', () => openBook(el, book, options));   // js/pullout.js
    return el;
}

// Reloads the user's books and settings and redraws both home shelves.
// Call this after any change to the books or the sort order.
async function refreshShelves() {
    try {
        const [shelves, settings] = await Promise.all([getShelves(), getSettings()]);
        renderShelf(readShelf, shelves.read, { sort: settings.sort });
        renderShelf(tbrShelf, shelves.tbr, { sort: settings.sort });
    } catch (err) {
        // loading failed (e.g. the server is down): show the error message
        console.error(err);
        showShelfError(readShelf);
        showShelfError(tbrShelf);
    }
}

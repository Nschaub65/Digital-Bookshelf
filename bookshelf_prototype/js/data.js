/* =====================================================================
   BOOKSHELF PROTOTYPE: js/data.js

   Where the books come from. Holds getBooks() and the sample books.
   This is the only file that needs to change when we connect a database.

   How it connects:
     - Loaded first (index.html loads data.js, pullout.js, shelf.js in
       that order, as plain scripts that share one global scope).
     - js/shelf.js calls getBooks() at startup and builds the shelf
       from the list it returns.
     - js/pullout.js never calls this file directly; it receives each
       book's data from shelf.js when a book is clicked.
   ===================================================================== */


/* =====================================================================
   1. DATA
   getBooks() is the ONLY function that needs to change when we connect
   a database. Everything else just expects it to return a list of books
   in the shape described below.
   ===================================================================== */

// Returns a list (array) of the user's logged books.
// It's "async" so that swapping in a real network request later doesn't
// change how the rest of the code calls it.
async function getBooks() {
    // ---- When the database is ready ----
    // The browser can't talk to the database directly. Our server will
    // have a route (e.g. /api/books) that looks up the signed-in user's
    // books and sends them back as JSON. Replace the sample list with:
    //
    //   const res = await fetch('/api/books');
    //   if (!res.ok) throw new Error(`Loading books failed: ${res.status}`);
    //   return res.json();
    //
    // If the database uses different field names (e.g. date_read instead
    // of dateRead), translate them here so the rest of the file never
    // needs to know.
    //
    // ---- Shape of one book ----
    //   id          unique id from the database
    //   title       string
    //   author      string
    //   year        year published
    //   pages       page count (sets the spine thickness)
    //   rating      number from 0 to 5
    //   review      the user's review text
    //   dateRead    'YYYY-MM-DD'
    //   coverColor  optional CSS color, e.g. '#b5c4b1'
    // Any field can be missing. The code below hides whatever isn't there.

    // ---- Sample data (temporary) ----
    // Some entries are deliberately missing fields so we can check that
    // the page handles incomplete data.
    const samples = [
        {
            id: 1, title: 'The Left Hand of Darkness', author: 'Ursula K. Le Guin', year: 1969,
            pages: 304, rating: 5, dateRead: '2024-01-14', coverColor: '#b5c4b1',
            review: 'Slow start, then it completely rearranged how I think about the cold.'
        },
        {
            id: 2, title: 'Middlemarch', author: 'George Eliot', year: 1871,
            pages: 880, rating: 4, dateRead: '2023-08-30', coverColor: '#d8c3a5',
            review: "Long, but every character feels like someone I've met."
        },
        {
            id: 3, title: 'The Remains of the Day', author: 'Kazuo Ishiguro', year: 1989,
            pages: 245, rating: 5, dateRead: '2024-03-02', coverColor: '#a7b8c8',
            review: 'Quietly devastating. Stevens will stay with me.'
        },
        {
            id: 4, title: 'Piranesi', author: 'Susanna Clarke', year: 2020,
            pages: 272, rating: 4, dateRead: '2024-05-19', coverColor: '#c9a9a6'
            // test case: no review
        },
        {
            id: 5, title: 'A Wizard of Earthsea', author: 'Ursula K. Le Guin', year: 1968,
            pages: 183, rating: 4, dateRead: '2023-11-05',
            review: 'Short and sharp. Read it in two evenings.'
            // test case: no coverColor (falls back to the default in style.css)
        },
        {
            id: 6, title: 'The Name of the Rose', author: 'Umberto Eco', year: 1980,
            pages: 512, rating: 3, dateRead: '2022-12-11', coverColor: '#c8c2b4',
            review: 'The mystery is great; I skimmed the theology chapters.'
        },
        {
            id: 7, title: 'Mrs Dalloway', author: 'Virginia Woolf', year: 1925,
            pages: 194, dateRead: '2024-07-21', coverColor: '#b9b4c7'
            // test case: no rating and no review
        },
        {
            id: 8, title: 'Station Eleven', author: 'Emily St. John Mandel', year: 2014,
            rating: 4, dateRead: '2024-09-08', coverColor: '#b5c4b1',
            review: "Hopeful in a way I didn't expect."
            // test case: no page count (uses DEFAULT_T thickness)
        }
    ];
    // sample books first, then anything the user added through Search
    return [...samples, ...loadSaved()];
}

// Books added from the Search page. For now they live in this browser's
// localStorage so they survive a refresh. When the database is ready, replace
// the body of addBook() with a POST to the server, e.g.
//   const res = await fetch('/api/books', { method: 'POST',
//       headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(book) });
//   if (!res.ok) throw new Error(`Adding book failed: ${res.status}`);
// and getBooks() will return it along with the rest.
const SAVED_KEY = 'bookshelf-saved-books';

function loadSaved() {
    try {
        const list = JSON.parse(localStorage.getItem(SAVED_KEY));
        return Array.isArray(list) ? list : [];
    } catch {
        return [];   // missing or corrupted storage counts as empty
    }
}

// Saves one book (same shape as getBooks() returns). Adding the same id twice does nothing.
async function addBook(book) {
    const saved = loadSaved();
    if (saved.some(b => b.id === book.id)) return;
    saved.push(book);
    localStorage.setItem(SAVED_KEY, JSON.stringify(saved));
}
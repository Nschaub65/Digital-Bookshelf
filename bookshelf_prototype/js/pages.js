/* =====================================================================
   BOOKSHELF PROTOTYPE: js/pages.js

   Everything that isn't the shelf itself or the pull-out animation:
     1. ROUTING   which page is showing, based on the URL hash
     2. SEARCH    the Search page (Open Library)

   How it connects:
     - Loaded fourth, after data.js, shelf.js and pullout.js.
     - Reads and saves data only through the functions in js/data.js.
     - Calls refreshShelves() (js/shelf.js) after changing books, and
       closeBook() (js/pullout.js) before switching pages.
     - js/main.js calls showRoute() once at startup.
   ===================================================================== */


/* =====================================================================
   1. ROUTING
   The part of the URL after # decides what's shown:
     (nothing)   -> the shelves
     #search     -> <section id="page-search">
     #friends    -> <section id="page-friends">
     ...and so on.
   The nav books and "Back to shelf" links are ordinary links that
   change the #, so the browser's Back button works too.
   ===================================================================== */

const shelfView = document.getElementById('shelf-view');
const pageSections = [...document.querySelectorAll('.page')];

// Shows whichever view matches the current URL and hides the rest.
function showRoute() {
    const name = location.hash.slice(1);   // '#search' -> 'search'
    const page = pageSections.find(p => p.id === `page-${name}`) ?? null;
    closeBook({ instant: true });          // close any open book before switching
    shelfView.hidden = page !== null;
    for (const p of pageSections) p.hidden = p !== page;
}

addEventListener('hashchange', showRoute);


/* =====================================================================
   2. SEARCH
   Searches Open Library as the user types and lists the results.
   ===================================================================== */

const searchPage = document.getElementById('page-search');
const searchInput = document.getElementById('search-input');
const searchStatus = searchPage.querySelector('.search-status');
const resultList = searchPage.querySelector('.results');
const resultTemplate = document.getElementById('result-template');

let searchTimer = null;        // waits for a pause in typing
let searchController = null;   // lets a newer search cancel an older one

// Enter searches right away (and doesn't reload the page).
searchPage.querySelector('.search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(searchTimer);
    runSearch(searchInput.value);
});

// Wait for a pause in typing so we don't send a request per keystroke.
searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => runSearch(searchInput.value), 400);
});

// Runs one search and shows the results (or a message).
async function runSearch(raw) {
    const query = raw.trim();
    searchController?.abort();
    if (query.length < 2) {
        resultList.replaceChildren();
        searchStatus.textContent = '';
        return;
    }
    searchController = new AbortController();
    searchStatus.textContent = 'Searching…';
    try {
        const results = await searchBooks(query, { signal: searchController.signal });
        await renderResults(results);
        searchStatus.textContent = results.length ? `${results.length} results` : `No books found for “${query}”.`;
    } catch (err) {
        if (err.name === 'AbortError') return;   // replaced by a newer search
        resultList.replaceChildren();
        searchStatus.textContent = "Couldn't reach the book search. Try again in a moment.";
    }
}

// Draws the list of search results from the <template id="result-template">.
async function renderResults(results) {
    const items = [];
    for (const result of results) {
        const li = resultTemplate.content.firstElementChild.cloneNode(true);
        fill(li, {
            title: result.title,
            byline: [result.author || 'Unknown author', result.year].filter(Boolean).join(' · ')
        });
        // a plain colored block in the book's shelf color stands in for a cover image
        li.querySelector('.result-cover').style.background = `hsl(${bookHue(result)} var(--book-s) var(--book-l))`;
        const btn = li.querySelector('.add-btn');
        if (await findBook(result)) markAdded(btn);
        btn.addEventListener('click', async () => {
            try {
                await addBook({ ...result, shelf: 'tbr' });
                markAdded(btn);
                await refreshShelves();
            } catch (err) {
                searchStatus.textContent = err.message;
            }
        });
        items.push(li);
    }
    resultList.replaceChildren(...items);
}

function markAdded(btn) {
    btn.textContent = 'On shelf';
    btn.disabled = true;
}

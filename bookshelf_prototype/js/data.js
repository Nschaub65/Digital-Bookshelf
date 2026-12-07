/* =====================================================================
   BOOKSHELF PROTOTYPE: js/data.js

   ALL reading and writing of data happens in this file. Nothing else
   touches localStorage or the network (except the book search, which
   is also in here). The other files only call the functions in
   section 4, "PUBLIC FUNCTIONS".

   HOW TO SWAP IN A REAL DATABASE
   ------------------------------
   Every public function is `async` and returns plain objects, so the
   rest of the site already waits for answers the way it would wait for
   a server. To switch to a database:
     1. Build server routes (for example /api/books, /api/profile,
        /api/settings, /api/friends) that read and write the database
        for the signed-in user.
     2. Rewrite the BODY of each public function below to call those
        routes with fetch(), e.g. for getShelves():
            const res = await fetch('/api/books');
            if (!res.ok) throw new Error(`Loading books failed: ${res.status}`);
            return groupByShelf(await res.json());
     3. Keep the function names, the arguments and the shape of what
        they return (see "DATA SHAPES" below). If the database uses
        different field names (date_read instead of dateRead), translate
        them in this file so no other file has to change.
     4. Delete the localStorage helpers (section 2) and the sample data
        (section 3) once nothing uses them.
   Errors: throw an Error with a human-readable message. The pages show
   err.message on screen.

   DATA SHAPES
   -----------
   Book (one entry on one of the user's shelves):
     id              string, unique
     openLibraryKey  string like '/works/OL59800W', or null
     title           string
     author          string ('' if unknown)
     year            number or null (first published)
     pages           number or null (sets the spine thickness)
     shelf           'read' or 'tbr' (To Be Read)
     rating          number 0–5 in steps of 0.5, or null (no rating)
     review          string ('' if none)
     liked           true / false (the heart)
     dateRead        'YYYY-MM-DD', or null (To Be Read books)
     dateAdded       'YYYY-MM-DD', when it was put on a shelf
   Profile:   { name, bio }
   Settings:  { theme: 'light'|'dark',
                reduceMotion: true|false|null   (null = follow the system),
                sort: 'dateRead'|'title'|'author'|'rating' }
   Friend:    { id, name, bio, following, books: [Book, ...] }
   Activity:  { friendId, friendName, book }

   How it connects:
     - Loaded first. Every other file may call these functions.
   ===================================================================== */


/* =====================================================================
   1. SMALL HELPERS
   ===================================================================== */

// Name of the single localStorage entry that holds everything.
const STORAGE_KEY = 'bookshelf-v1';

// Adds a leading zero: 7 -> "07".
function pad2(n) {
    return String(n).padStart(2, '0');
}

// Turns a Date into 'YYYY-MM-DD' in the user's own time zone.
function toDateString(date) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

// Today's date as 'YYYY-MM-DD'. Used for "date read" defaults and checks.
function todayString() {
    return toDateString(new Date());
}

// The date `n` days ago as 'YYYY-MM-DD'. Keeps the sample data recent.
function daysAgo(n) {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return toDateString(d);
}

// A new unique id for a book, e.g. "b-lq2x9k-4f7a1".
function newId() {
    return `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

// Deep copy, so code outside this file can't change our stored objects
// by accident (it has to call updateBook() etc. instead).
function copy(value) {
    return JSON.parse(JSON.stringify(value));
}

// Lowercases and strips punctuation and a leading "the", so that
// "The Name of the Rose" and "name of the rose" count as the same title.
function simplify(text) {
    return String(text ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9 ]/g, '')
        .replace(/^(the|a|an) /, '')
        .trim();
}

// True if two book objects are the same book. Compares Open Library
// keys when both have one, otherwise compares title and author.
function sameBook(a, b) {
    if (a.openLibraryKey && b.openLibraryKey) return a.openLibraryKey === b.openLibraryKey;
    return simplify(a.title) === simplify(b.title) && simplify(a.author) === simplify(b.author);
}

// Checks the parts of a review that have rules. Returns an object with
// one message per problem field, e.g. { dateRead: 'Date can't be in the
// future.' }. An empty object means everything is fine. The review form
// (js/pages.js) shows these messages next to the fields, and addBook()
// and updateBook() refuse to save if there are any.
function checkReview({ rating, dateRead, review }) {
    const problems = {};
    if (rating != null && rating !== '') {
        const n = Number(rating);
        if (!Number.isFinite(n) || n < 0 || n > 5) problems.rating = 'Rating must be between 0 and 5 stars.';
        else if (n * 2 !== Math.round(n * 2)) problems.rating = 'Rating must be a whole or half star.';
    }
    if (!dateRead) {
        problems.dateRead = 'Enter the date you finished it.';
    } else if (!/^\d{4}-\d{2}-\d{2}$/.test(dateRead) || isNaN(new Date(dateRead))) {
        problems.dateRead = 'Enter a real date.';
    } else if (dateRead > todayString()) {
        // 'YYYY-MM-DD' strings sort the same way as the dates they stand for
        problems.dateRead = "The date read can't be in the future.";
    }
    if (String(review ?? '').length > 5000) problems.review = 'Keep the review under 5,000 characters.';
    return problems;
}

// Cleans up one book so it always has every field with the right type.
// Protects the page from old or hand-edited data in localStorage.
function cleanBook(raw) {
    const shelf = raw.shelf === 'tbr' ? 'tbr' : 'read';
    const rating = raw.rating == null || raw.rating === '' ? null : Number(raw.rating);
    return {
        id: String(raw.id ?? newId()),
        openLibraryKey: raw.openLibraryKey ? String(raw.openLibraryKey) : null,
        title: String(raw.title ?? '').trim() || 'Untitled',
        author: String(raw.author ?? '').trim(),
        year: Number(raw.year) || null,
        pages: Number(raw.pages) || null,
        shelf,
        rating: shelf === 'read' && Number.isFinite(rating) ? Math.min(5, Math.max(0, rating)) : null,
        review: shelf === 'read' ? String(raw.review ?? '') : '',
        liked: shelf === 'read' && Boolean(raw.liked),
        dateRead: shelf === 'read' && raw.dateRead ? String(raw.dateRead) : null,
        dateAdded: raw.dateAdded ? String(raw.dateAdded) : todayString()
    };
}


/* =====================================================================
   2. STORAGE (localStorage, wrapped so the site still works without it)
   Everything is saved as one JSON object under STORAGE_KEY:
     { books: [...], profile: {...}, settings: {...}, follows: [...] }
   If localStorage is blocked (private mode, strict browser settings,
   some file:// setups), we keep the data in memory instead: the site
   works normally, it just forgets everything on reload.
   ===================================================================== */

const DEFAULT_PROFILE = { name: 'Reader', bio: '' };
const DEFAULT_SETTINGS = { theme: 'light', reduceMotion: null, sort: 'dateRead' };

// The data currently in use. Filled by load() the first time it runs.
let store = null;

// Returns the whole saved object, reading localStorage only the first time.
function load() {
    if (store) return store;
    let saved = null;
    try {
        saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    } catch (err) {
        console.warn('Could not read saved data; starting fresh.', err);
    }
    // Nothing saved yet means a new user: start them with the sample books.
    store = saved && typeof saved === 'object' ? normalize(saved) : starterData();
    if (!saved) save();
    return store;
}

// Writes the current data back to localStorage (if it's available).
function save() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch (err) {
        console.warn('Could not save to localStorage; changes last until reload.', err);
    }
}

// Fills in anything missing from saved data, and drops anything broken.
function normalize(saved) {
    return {
        books: Array.isArray(saved.books) ? saved.books.filter(b => b && typeof b === 'object').map(cleanBook) : [],
        profile: { ...DEFAULT_PROFILE, ...(saved.profile || {}) },
        settings: { ...DEFAULT_SETTINGS, ...(saved.settings || {}) },
        follows: Array.isArray(saved.follows) ? saved.follows.map(String) : []
    };
}


/* =====================================================================
   3. SAMPLE DATA (temporary, until there's a database)
   ===================================================================== */

// What a brand-new user starts with, so the page isn't empty.
// Some books leave fields out on purpose (no review, no rating, no page
// count) so we can see that the page copes with incomplete data.
function starterData() {
    const book = (fields) => cleanBook({ id: newId(), liked: false, review: '', ...fields });
    return {
        books: [
            book({ openLibraryKey: '/works/OL59800W', title: 'The Left Hand of Darkness', author: 'Ursula K. Le Guin', year: 1969, pages: 304,
                shelf: 'read', rating: 5, liked: true, dateRead: daysAgo(12), dateAdded: daysAgo(12),
                review: 'Slow start, then it completely rearranged how I think about the cold.' }),
            book({ openLibraryKey: '/works/OL20867W', title: 'Middlemarch', author: 'George Eliot', year: 1871, pages: 880,
                shelf: 'read', rating: 4, dateRead: daysAgo(70), dateAdded: daysAgo(70),
                review: "Long, but every character feels like someone I've met." }),
            book({ openLibraryKey: '/works/OL59048W', title: 'The Remains of the Day', author: 'Kazuo Ishiguro', year: 1989, pages: 245,
                shelf: 'read', rating: 4.5, liked: true, dateRead: daysAgo(130), dateAdded: daysAgo(130),
                review: 'Quietly devastating. Stevens will stay with me.' }),
            book({ openLibraryKey: '/works/OL20893680W', title: 'Piranesi', author: 'Susanna Clarke', year: 2020, pages: 272,
                shelf: 'read', rating: 4, dateRead: daysAgo(200), dateAdded: daysAgo(200) }),          // no review
            book({ openLibraryKey: '/works/OL59798W', title: 'A Wizard of Earthsea', author: 'Ursula K. Le Guin', year: 1968, pages: 183,
                shelf: 'read', rating: 3.5, dateRead: daysAgo(400), dateAdded: daysAgo(400),
                review: 'Short and sharp. Read it in two evenings.' }),
            book({ openLibraryKey: '/works/OL39349W', title: 'Mrs Dalloway', author: 'Virginia Woolf', year: 1925, pages: 194,
                shelf: 'read', rating: null, dateRead: daysAgo(520), dateAdded: daysAgo(520) }),         // no rating, no review
            book({ openLibraryKey: '/works/OL17202418W', title: 'Station Eleven', author: 'Emily St. John Mandel', year: 2014,
                shelf: 'read', rating: 4, dateRead: daysAgo(35), dateAdded: daysAgo(35),
                review: "Hopeful in a way I didn't expect." }),                                         // no page count
            book({ openLibraryKey: '/works/OL50548W', title: 'Beloved', author: 'Toni Morrison', year: 1987, pages: 321,
                shelf: 'tbr', dateAdded: daysAgo(5) }),
            book({ openLibraryKey: '/works/OL59863W', title: 'The Dispossessed', author: 'Ursula K. Le Guin', year: 1974, pages: 356,
                shelf: 'tbr', dateAdded: daysAgo(20) }),
            book({ openLibraryKey: '/works/OL35616W', title: 'Kindred', author: 'Octavia E. Butler', year: 1979, pages: 287,
                shelf: 'tbr', dateAdded: daysAgo(44) })
        ],
        profile: { ...DEFAULT_PROFILE },
        settings: { ...DEFAULT_SETTINGS },
        follows: ['u1', 'u3']
    };
}

// Sample people for the Friends page. Read-only: in the real site these
// would come from other users' accounts in the database.
// f() builds one of their books; `ago` is how many days ago they read it.
const SAMPLE_USERS = (() => {
    let n = 0;
    const f = (title, author, year, pages, rating, ago, review = '', liked = false) => cleanBook({
        id: `friend-book-${++n}`, title, author, year, pages, shelf: 'read',
        rating, review, liked, dateRead: daysAgo(ago), dateAdded: daysAgo(ago)
    });
    return [
        { id: 'u1', name: 'Maya Okafor', bio: 'Mostly science fiction, occasionally poetry.', books: [
            f('Parable of the Sower', 'Octavia E. Butler', 1993, 345, 5, 2, 'Terrifyingly plausible. Lauren is one of the great narrators.', true),
            f('The Fifth Season', 'N. K. Jemisin', 2015, 468, 4.5, 19, 'The second-person chapters clicked about a third of the way in.'),
            f('Klara and the Sun', 'Kazuo Ishiguro', 2021, 303, 3.5, 47, 'Gentle and sad. Wanted a little more from the ending.'),
            f('Exhalation', 'Ted Chiang', 2019, 350, 5, 90, '', true)
        ] },
        { id: 'u2', name: 'Theo Lindqvist', bio: 'Long Russian novels and short naps.', books: [
            f('Anna Karenina', 'Leo Tolstoy', 1878, 864, 5, 6, 'Levin mowing the field is the best chapter of anything.', true),
            f('The Master and Margarita', 'Mikhail Bulgakov', 1967, 412, 4, 33, 'The cat steals every scene.'),
            f('Crime and Punishment', 'Fyodor Dostoevsky', 1866, 545, 4, 120)
        ] },
        { id: 'u3', name: 'Priya Raman', bio: 'Mysteries on the train to work.', books: [
            f('The Thursday Murder Club', 'Richard Osman', 2020, 382, 3.5, 4, 'Cosy and funny. Perfect commute book.'),
            f('Gaudy Night', 'Dorothy L. Sayers', 1935, 501, 4.5, 28, 'More about Oxford than murder, and better for it.', true),
            f('The Daughter of Time', 'Josephine Tey', 1951, 206, 4, 61),
            f('In the Woods', 'Tana French', 2007, 429, 3, 150, 'Great atmosphere, frustrating ending.')
        ] },
        { id: 'u4', name: 'Sam Delgado', bio: 'Re-reading everything I loved at fifteen.', books: [
            f('The Hobbit', 'J. R. R. Tolkien', 1937, 310, 4.5, 9, 'Still cozy. Still want to live in Bag End.', true),
            f('A Wrinkle in Time', "Madeleine L'Engle", 1962, 211, 3.5, 40),
            f('Watership Down', 'Richard Adams', 1972, 413, 5, 75, 'Did not remember it being this sad.')
        ] },
        { id: 'u5', name: 'Jun Park', bio: 'Graphic novels and essays.', books: [
            f('Persepolis', 'Marjane Satrapi', 2000, 153, 5, 14, 'Funny and furious in the same panel.', true),
            f('Maus', 'Art Spiegelman', 1986, 296, 5, 55),
            f('Pulphead', 'John Jeremiah Sullivan', 2011, 369, 4, 100, 'The Axl Rose essay alone is worth it.')
        ] }
    ];
})();


/* =====================================================================
   4. PUBLIC FUNCTIONS
   The rest of the site uses only these. All are async (return a
   Promise), so call them with `await`.
   ===================================================================== */

// ---------- Shelves and books ----------

// Returns the user's books split by shelf: { read: [Book], tbr: [Book] }.
// Order isn't guaranteed; js/shelf.js sorts them for display.
async function getShelves() {
    const books = copy(load().books);
    return {
        read: books.filter(b => b.shelf === 'read'),
        tbr: books.filter(b => b.shelf === 'tbr')
    };
}

// Finds the user's entry for a book (matched by Open Library key, or by
// title + author). Returns the Book, or null if it isn't on any shelf.
async function findBook(candidate) {
    const found = load().books.find(b => sameBook(b, candidate));
    return found ? copy(found) : null;
}

// Puts a new book on a shelf. `fields` needs at least a title and a
// shelf; anything else from the Book shape is optional. Returns the
// saved Book. Throws an Error if the book is already on a shelf or the
// review doesn't pass checkReview().
async function addBook(fields) {
    const data = load();
    const existing = data.books.find(b => sameBook(b, fields));
    if (existing) {
        const where = existing.shelf === 'read' ? 'Read' : 'To Be Read';
        throw new Error(`"${existing.title}" is already on your ${where} shelf.`);
    }
    if (fields.shelf === 'read') {
        const problems = checkReview(fields);
        if (Object.keys(problems).length) throw new Error(Object.values(problems)[0]);
    }
    const book = cleanBook({ ...fields, id: newId(), dateAdded: todayString() });
    data.books.push(book);
    save();
    return copy(book);
}

// Changes some fields of an existing book, e.g.
//   updateBook(id, { rating: 4, review: 'Loved it' })
//   updateBook(id, { shelf: 'read', rating: 3, dateRead: '2026-12-01' })   (mark as read)
// Returns the updated Book. Throws if the id doesn't exist or the review
// doesn't pass checkReview().
async function updateBook(id, changes) {
    const data = load();
    const i = data.books.findIndex(b => b.id === id);
    if (i === -1) throw new Error("That book isn't on your shelves any more.");
    const merged = { ...data.books[i], ...changes, id };   // the id can't change
    if (merged.shelf === 'read') {
        const problems = checkReview(merged);
        if (Object.keys(problems).length) throw new Error(Object.values(problems)[0]);
    }
    data.books[i] = cleanBook(merged);
    save();
    return copy(data.books[i]);
}

// Takes a book off whichever shelf it's on. Does nothing if it's already gone.
async function removeBook(id) {
    const data = load();
    data.books = data.books.filter(b => b.id !== id);
    save();
}

// ---------- Profile ----------

// Returns { name, bio }.
async function getProfile() {
    return copy(load().profile);
}

// Saves the profile. Throws if the name is empty or anything is too long.
async function saveProfile({ name, bio }) {
    name = String(name ?? '').trim();
    bio = String(bio ?? '').trim();
    if (!name) throw new Error('Display name is required.');
    if (name.length > 40) throw new Error('Display name must be 40 characters or fewer.');
    if (bio.length > 160) throw new Error('Bio must be 160 characters or fewer.');
    load().profile = { name, bio };
    save();
    return { name, bio };
}

// ---------- Settings ----------

// Returns { theme, reduceMotion, sort } (see DATA SHAPES at the top).
async function getSettings() {
    return copy(load().settings);
}

// Saves some or all settings, e.g. saveSettings({ theme: 'dark' }).
// Unknown values are ignored. Returns the full settings after saving.
async function saveSettings(changes) {
    const s = load().settings;
    if (['light', 'dark'].includes(changes.theme)) s.theme = changes.theme;
    if ([true, false, null].includes(changes.reduceMotion)) s.reduceMotion = changes.reduceMotion;
    if (['dateRead', 'title', 'author', 'rating'].includes(changes.sort)) s.sort = changes.sort;
    save();
    return copy(s);
}

// ---------- Friends ----------

// Returns every sample user as a Friend, with `following` true or false.
async function getFriends() {
    const follows = load().follows;
    return SAMPLE_USERS.map(u => ({ ...copy(u), following: follows.includes(u.id) }));
}

// Returns one Friend by id, or null if there's no such user.
async function getFriend(id) {
    return (await getFriends()).find(u => u.id === id) ?? null;
}

// Starts / stops following a user. Unknown ids are ignored.
async function follow(id) {
    const data = load();
    if (SAMPLE_USERS.some(u => u.id === id) && !data.follows.includes(id)) {
        data.follows.push(id);
        save();
    }
}

async function unfollow(id) {
    const data = load();
    data.follows = data.follows.filter(f => f !== id);
    save();
}

// The latest books logged by people the user follows, newest first.
// Returns up to `limit` Activity items: { friendId, friendName, book }.
async function getActivity(limit = 8) {
    const friends = (await getFriends()).filter(u => u.following);
    return friends
        .flatMap(u => u.books.map(book => ({ friendId: u.id, friendName: u.name, book })))
        .sort((a, b) => String(b.book.dateRead).localeCompare(String(a.book.dateRead)))
        .slice(0, limit);
}

// ---------- Everything ----------

// Deletes all of the user's data: books, review, profile, follows and
// settings. Afterwards the shelves are empty (no sample books).
async function clearAllData() {
    store = { books: [], profile: { ...DEFAULT_PROFILE }, settings: { ...DEFAULT_SETTINGS }, follows: [] };
    save();
}

// ---------- Book search (Open Library) ----------

// Searches Open Library for books by title or author. Returns up to 20
// results shaped like a Book without the user's fields:
//   { openLibraryKey, title, author, year, pages }
// Pass an AbortSignal as `signal` to cancel an older search when the
// user keeps typing. Throws if Open Library can't be reached.
async function searchBooks(query, { signal } = {}) {
    const fields = 'key,title,author_name,first_publish_year,number_of_pages_median';
    const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=20&fields=${fields}`;
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`Search failed: ${res.status}`);
    const json = await res.json();
    return (json.docs || []).map(doc => ({
        openLibraryKey: doc.key || null,                       // e.g. "/works/OL893415W"
        title: doc.title || 'Untitled',
        author: doc.author_name ? doc.author_name[0] : '',
        year: doc.first_publish_year || null,
        pages: doc.number_of_pages_median || null
    }));
}

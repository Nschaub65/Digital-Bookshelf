/* =====================================================================
   BETTERREADS: js/pages.js

   Everything that isn't the shelf itself or the pull-out animation:
     1. ROUTING       which page is showing, based on the URL hash
     2. SEARCH        the Search page (Open Library)
     3. REVIEW FORM   log as read / edit review / mark as read
     4. BOOK ACTIONS  the buttons in the pull-out panel, and messages
     5. ACCOUNT       profile (name, bio, avatar) and reading stats
     6. FRIENDS       sample readers, follow / unfollow, activity, their shelves
     7. SETTINGS      theme, reduce motion, shelf order, clear all data

   How it connects:
     - Loaded fourth, after data.js, shelf.js and pullout.js.
     - Reads and saves data only through the functions in js/data.js.
     - Calls refreshShelves() (js/shelf.js) after changing books, and
       closeBook() (js/pullout.js) before switching pages.
     - js/main.js calls applySettings() and showRoute() once at startup.
   ===================================================================== */


/* =====================================================================
   1. ROUTING
   The part of the URL after # decides what's shown:
     (nothing)      -> the shelves (<main id="shelf-view">)
     #search        -> <section id="page-search">
     #friends       -> <section id="page-friends">
     #friends/u2    -> <section id="page-friend">, showing user u2's shelf
     #account       -> <section id="page-account">
     #settings      -> <section id="page-settings">
     anything else  -> the shelves
   The nav books and "Back to shelf" links are ordinary links that
   change the #, so the browser's Back button works too.
   ===================================================================== */

const shelfView = document.getElementById('shelf-view');
const pageSections = [...document.querySelectorAll('.page')];

// Splits the hash into a page name and an optional extra part:
//   '#friends/u2' -> { name: 'friend', param: 'u2' }
//   '#search'     -> { name: 'search', param: null }
function readHash() {
    let hash = location.hash.slice(1);
    try {
        hash = decodeURIComponent(hash);
    } catch {
        // a broken %-code in the URL: use it as typed (it will show the shelves)
    }
    const [name = '', param = ''] = hash.split('/');
    if (name === 'friends' && param) return { name: 'friend', param };
    return { name, param: null };
}

// What to run each time a page is shown, to fill it with fresh data.
// Each function is defined further down, in that page's own section.
function pageOpener(name) {
    return {
        search: openSearchPage,
        account: openAccountPage,
        friends: openFriendsPage,
        friend: openFriendPage,
        settings: openSettingsPage
    }[name] ?? null;
}

// Shows whichever view matches the current URL and hides the rest.
//   moveFocus: true when the user navigated (not on first load). Moves
//   keyboard / screen-reader focus to the new page's heading, so they
//   hear that the page changed.
function showRoute({ moveFocus = false } = {}) {
    const { name, param } = readHash();
    const page = pageSections.find(p => p.id === `page-${name}`) ?? null;
    closeBook({ instant: true });          // close any open book before switching
    closeReviewForm();                      // and any open review form
    shelfView.hidden = page !== null;
    for (const p of pageSections) p.hidden = p !== page;
    if (page) pageOpener(name)?.(param);
    if (moveFocus) {
        scrollTo(0, 0);
        const target = name === 'search' ? searchInput : (page ?? shelfView).querySelector('h1');
        target.focus({ preventScroll: true });
    }
}

addEventListener('hashchange', () => showRoute({ moveFocus: true }));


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
let searchResults = [];        // the results on screen right now

// Runs each time the Search page is shown. The shelves may have changed
// since the last visit, so redraw the results to update their buttons.
function openSearchPage() {
    if (searchResults.length) renderResults(searchResults);
}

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
        searchResults = [];
        resultList.replaceChildren();
        searchStatus.textContent = '';
        return;
    }
    searchController = new AbortController();
    searchStatus.textContent = 'Searching…';
    try {
        const results = await searchBooks(query, { signal: searchController.signal });
        searchResults = results;
        await renderResults(results);
        searchStatus.textContent = results.length ? `${results.length} results` : `No books found for “${query}”.`;
    } catch (err) {
        if (err.name === 'AbortError') return;   // replaced by a newer search
        searchResults = [];
        resultList.replaceChildren();
        searchStatus.textContent = "Couldn't reach the book search. Try again in a moment.";
    }
}

// Draws the list of search results from the <template id="result-template">.
// Each result gets two buttons, depending on where the book already is:
//   not on a shelf       -> "Log as read" and "Want to read" both work
//   on To Be Read        -> "Log as read" works (moves it to Read)
//   on Read              -> both are turned off
async function renderResults(results) {
    const items = [];
    for (const result of results) {
        const li = resultTemplate.content.firstElementChild.cloneNode(true);
        const existing = await findBook(result);   // the user's entry for this book, or null
        fill(li, {
            title: result.title,
            byline: [result.author || 'Unknown author', result.year].filter(Boolean).join(' · '),
            onShelf: existing ? (existing.shelf === 'read' ? 'On your Read shelf' : 'On your To Be Read shelf') : null,
            logLabel: `Log ${result.title} as read`,
            wantLabel: `Want to read ${result.title}`
        });
        // a plain colored block in the book's shelf color stands in for a cover image
        li.querySelector('.result-cover').style.background = `hsl(${bookHue(result)} var(--book-s) var(--book-l))`;

        const logBtn = li.querySelector('[data-action="log"]');
        const wantBtn = li.querySelector('[data-action="want"]');
        logBtn.disabled = existing?.shelf === 'read';
        wantBtn.disabled = Boolean(existing);

        logBtn.addEventListener('click', () => {
            // already on To Be Read: same entry, moved to Read when saved
            const mode = existing ? 'mark-read' : 'new';
            openReviewForm(existing ?? result, mode, (saved) => {
                searchStatus.textContent = `Logged “${saved.title}” on your Read shelf.`;
                renderResults(searchResults);
            });
        });
        wantBtn.addEventListener('click', async () => {
            try {
                const saved = await addBook({ ...result, shelf: 'tbr' });
                searchStatus.textContent = `Added “${saved.title}” to your To Be Read shelf.`;
                await refreshShelves();
                await renderResults(searchResults);
            } catch (err) {
                searchStatus.textContent = err.message;
            }
        });
        items.push(li);
    }
    // keep keyboard focus on the same row after a redraw
    const focusedIndex = [...resultList.children].findIndex(li => li.contains(document.activeElement));
    resultList.replaceChildren(...items);
    if (focusedIndex !== -1) items[focusedIndex]?.querySelector('button:not(:disabled)')?.focus();
}


/* =====================================================================
   3. REVIEW FORM
   One form (the <dialog id="review-dialog"> in index.html) used three ways:
     'new'        log a book from Search straight onto the Read shelf
     'edit'       change the review of a book already on the Read shelf
     'mark-read'  move a To Be Read book to the Read shelf with a review
   The rules (rating 0–5 in half stars, date not in the future) live in
   checkReview() in js/data.js, so the form and the data layer agree.
   ===================================================================== */

const reviewDialog = document.getElementById('review-dialog');
const reviewForm = document.getElementById('review-form');
const ratingInput = document.getElementById('review-rating');
const ratingOutput = document.getElementById('review-rating-out');
const reviewText = document.getElementById('review-text');
const dateInput = document.getElementById('review-date');
const likedButton = document.getElementById('review-liked');
const formError = reviewForm.querySelector('.form-error');

// Which field each checkReview() problem belongs to.
const reviewFields = { rating: ratingInput, review: reviewText, dateRead: dateInput };

// What the form is working on right now: { book, mode, onSaved }
let reviewTarget = null;

// Opens the form.
//   book     a Book (edit / mark-read) or a search result (new)
//   mode     'new', 'edit' or 'mark-read'
//   onSaved  optional function, called with the saved Book
function openReviewForm(book, mode, onSaved) {
    reviewTarget = { book, mode, onSaved };
    document.getElementById('review-heading').textContent =
        { new: 'Log as read', edit: 'Edit review', 'mark-read': 'Mark as read' }[mode];
    fill(reviewForm, formatBook(book));          // fills "Title by Author"
    ratingInput.value = book.rating ?? 0;
    reviewText.value = book.review ?? '';
    dateInput.value = book.dateRead || todayString();
    dateInput.max = todayString();               // the date picker won't offer future days
    setLiked(Boolean(book.liked));
    showReviewProblems({});
    formError.hidden = true;
    updateRatingOutput();
    reviewDialog.showModal();
    ratingInput.focus();
}

// Closes the form without saving. Safe to call when it isn't open.
function closeReviewForm() {
    if (reviewDialog.open) reviewDialog.close();
}

// Shows the slider's value as stars next to it, and tells screen
// readers the value in words ("3.5 stars").
function updateRatingOutput() {
    const n = Number(ratingInput.value);
    ratingOutput.textContent = stars(n);
    ratingInput.setAttribute('aria-valuetext', `${n} ${n === 1 ? 'star' : 'stars'}`);
}

// Turns the heart on or off.
function setLiked(on) {
    likedButton.setAttribute('aria-pressed', String(on));
    likedButton.querySelector('.heart-icon').textContent = on ? '♥' : '♡';
}

// Shows each problem under its field (and clears fields without one).
// `problems` is what checkReview() returns, e.g. { dateRead: '...' }.
function showReviewProblems(problems) {
    for (const [name, input] of Object.entries(reviewFields)) {
        const message = document.getElementById(input.getAttribute('aria-describedby'));
        message.textContent = problems[name] ?? '';
        message.hidden = !problems[name];
        input.toggleAttribute('aria-invalid', Boolean(problems[name]));
    }
}

ratingInput.addEventListener('input', updateRatingOutput);
likedButton.addEventListener('click', () => setLiked(likedButton.getAttribute('aria-pressed') !== 'true'));
reviewForm.querySelector('[data-action="cancel"]').addEventListener('click', closeReviewForm);

// Save: check the fields, then add or update the book.
reviewForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!reviewTarget) return;
    const fields = {
        rating: Number(ratingInput.value),
        review: reviewText.value.trim(),
        dateRead: dateInput.value,               // '' if the date typed isn't a real date
        liked: likedButton.getAttribute('aria-pressed') === 'true'
    };
    const problems = checkReview(fields);
    showReviewProblems(problems);
    formError.hidden = true;
    const firstProblem = Object.keys(problems)[0];
    if (firstProblem) {
        reviewFields[firstProblem].focus();
        return;
    }

    const { book, mode, onSaved } = reviewTarget;
    const saveButton = reviewForm.querySelector('[type="submit"]');
    saveButton.disabled = true;                  // no double saves
    try {
        const saved = mode === 'new'
            ? await addBook({ ...book, ...fields, shelf: 'read' })
            : await updateBook(book.id, { ...fields, shelf: 'read' });
        reviewDialog.close();
        updateOpenBook(saved);                   // if the book is pulled out, show the new review
        await refreshShelvesSoon();
        onSaved?.(saved);
    } catch (err) {
        // e.g. the book was added in another tab: show it on the form
        formError.textContent = err.message;
        formError.hidden = false;
    } finally {
        saveButton.disabled = false;
    }
});

reviewDialog.addEventListener('close', () => { reviewTarget = null; });


/* =====================================================================
   4. BOOK ACTIONS AND MESSAGES
   The buttons at the bottom of the pull-out panel, and the small
   message ("toast") at the bottom of the screen.
   ===================================================================== */

const toast = document.querySelector('.toast');
let toastTimer = null;

// Shows a short message for a few seconds (and reads it to screen readers).
function showToast(message) {
    clearTimeout(toastTimer);
    toast.textContent = message;
    toastTimer = setTimeout(() => { toast.textContent = ''; }, 4000);
}

// While a book is pulled out, redrawing the shelf would pull the shelf
// book out from under the animation. So if a book is open, we wait for
// the "book:closed" event (fired by js/pullout.js) and redraw then.
let shelvesOutOfDate = false;

async function refreshShelvesSoon() {
    if (current) shelvesOutOfDate = true;
    else await refreshShelves();
}

document.addEventListener('book:closed', async (e) => {
    if (!shelvesOutOfDate) return;
    shelvesOutOfDate = false;
    const hadFocus = document.activeElement?.dataset?.id === e.detail.id;
    await refreshShelves();
    // the redraw replaced the book element: put focus on the new one
    if (hadFocus) document.querySelector(`.book[data-id="${CSS.escape(e.detail.id)}"]`)?.focus({ preventScroll: true });
});

// One listener for every action button in the panel.
panel.addEventListener('click', (e) => {
    const button = e.target.closest('button[data-action]');
    if (!button || !current || current.closing) return;
    const book = current.book;
    if (button.dataset.action === 'edit') openReviewForm(book, 'edit');
    if (button.dataset.action === 'mark-read') {
        openReviewForm(book, 'mark-read', saved => showToast(`Moved “${saved.title}” to your Read shelf.`));
    }
    if (button.dataset.action === 'remove') removeFromShelf(book);
});

// Puts the book back (animated), then takes it off the shelf.
async function removeFromShelf(book) {
    await closeBook();
    try {
        await removeBook(book.id);
        await refreshShelves();
        showToast(`Removed “${book.title}” from your shelf.`);
    } catch (err) {
        showToast(err.message);
    }
    // the book's element is gone, so put focus somewhere sensible
    document.querySelector('.shelf-title').focus({ preventScroll: true });
}


/* =====================================================================
   5. ACCOUNT
   Shows the profile and reading stats; "Edit profile" swaps the profile
   for a small form. The avatar is a circle with the name's first letter.
   ===================================================================== */

const accountPage = document.getElementById('page-account');
const profileView = accountPage.querySelector('.profile');
const profileForm = document.getElementById('profile-form');
const profileNameInput = document.getElementById('profile-name');
const profileBioInput = document.getElementById('profile-bio');
const profileNameError = document.getElementById('profile-name-error');

// First letter of a name, for the avatar circle. Array.from() keeps
// emoji and accented letters in one piece.
function initialOf(name) {
    return (Array.from(String(name ?? '').trim())[0] || '?').toUpperCase();
}

// Works out the four numbers on the Account page from the shelves.
function readingStats({ read, tbr }) {
    const rated = read.filter(b => b.rating != null);
    const average = rated.length ? rated.reduce((sum, b) => sum + b.rating, 0) / rated.length : null;
    const year = String(new Date().getFullYear());
    return {
        readCount: String(read.length),
        tbrCount: String(tbr.length),
        averageRating: average == null ? '—' : `${average.toFixed(1)} / 5`,
        readThisYear: String(read.filter(b => String(b.dateRead).startsWith(year)).length)
    };
}

// Runs each time the Account page is shown: loads fresh data.
async function openAccountPage() {
    showProfileForm(false);
    try {
        const [profile, shelves] = await Promise.all([getProfile(), getShelves()]);
        fill(profileView, { initial: initialOf(profile.name), name: profile.name, bio: profile.bio || null });
        fill(accountPage.querySelector('.stats'), readingStats(shelves));
    } catch (err) {
        showToast(err.message);
    }
}

// Swaps between the profile and the edit form.
async function showProfileForm(show) {
    profileForm.hidden = !show;
    profileView.hidden = show;
    if (!show) return;
    const profile = await getProfile();
    profileNameInput.value = profile.name;
    profileBioInput.value = profile.bio;
    profileNameError.hidden = true;
    profileNameInput.removeAttribute('aria-invalid');
    profileForm.querySelector('.form-error').hidden = true;
    profileNameInput.focus();
}

document.getElementById('edit-profile').addEventListener('click', () => showProfileForm(true));

// Cancel (button or Escape): back to the profile, focus on "Edit profile".
function cancelProfileEdit() {
    showProfileForm(false);
    document.getElementById('edit-profile').focus();
}
profileForm.querySelector('[data-action="cancel"]').addEventListener('click', cancelProfileEdit);
profileForm.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancelProfileEdit();
});

profileForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = profileNameInput.value.trim();
    // the name is the only required field: say so right under it
    profileNameError.hidden = Boolean(name);
    profileNameError.textContent = name ? '' : 'Enter a display name.';
    profileNameInput.toggleAttribute('aria-invalid', !name);
    if (!name) {
        profileNameInput.focus();
        return;
    }
    try {
        await saveProfile({ name, bio: profileBioInput.value });
        await openAccountPage();
        document.getElementById('edit-profile').focus();
        showToast('Profile saved.');
    } catch (err) {
        const message = profileForm.querySelector('.form-error');
        message.textContent = err.message;
        message.hidden = false;
    }
});


/* =====================================================================
   6. FRIENDS
   There's no backend yet, so the people come from the sample users in
   js/data.js. Following is saved like everything else.
     #friends      -> lists: recent activity, following, other readers
     #friends/u2   -> that person's Read shelf, read-only (same 3D books
                      and pull-out, but no edit buttons)
   ===================================================================== */

const friendsPage = document.getElementById('page-friends');
const friendPage = document.getElementById('page-friend');
const friendShelf = friendPage.querySelector('.shelf');
const friendTemplate = document.getElementById('friend-template');
const activityTemplate = document.getElementById('activity-template');

// Text for a follow button, e.g. "Unfollow" + "Unfollow Maya Okafor".
function followTexts(person) {
    return {
        followText: person.following ? 'Unfollow' : 'Follow',
        followLabel: `${person.following ? 'Unfollow' : 'Follow'} ${person.name}`
    };
}

// Follows or unfollows, then runs `after` to redraw whatever is showing.
async function toggleFollow(person, after) {
    try {
        if (person.following) await unfollow(person.id);
        else await follow(person.id);
        await after();
        showToast(person.following ? `Unfollowed ${person.name}.` : `Following ${person.name}.`);
    } catch (err) {
        showToast(err.message);
    }
}

// Runs each time the Friends page is shown: draws all three lists.
async function openFriendsPage() {
    try {
        const [people, activity] = await Promise.all([getFriends(), getActivity()]);
        renderPeople('following', people.filter(p => p.following));
        renderPeople('others', people.filter(p => !p.following));
        renderActivity(activity);
    } catch (err) {
        showToast(err.message);
    }
}

// Fills one of the two people lists ('following' or 'others').
function renderPeople(listName, people) {
    const list = friendsPage.querySelector(`[data-list="${listName}"]`);
    friendsPage.querySelector(`[data-empty="${listName}"]`).hidden = people.length > 0;
    list.replaceChildren(...people.map(person => {
        const li = friendTemplate.content.firstElementChild.cloneNode(true);
        li.dataset.person = person.id;
        fill(li, {
            initial: initialOf(person.name),
            name: person.name,
            link: `#friends/${person.id}`,
            bio: person.bio || null,
            count: `${person.books.length} ${person.books.length === 1 ? 'book' : 'books'} read`,
            ...followTexts(person)
        });
        li.querySelector('[data-action="follow"]').addEventListener('click', () => toggleFollow(person, async () => {
            await openFriendsPage();
            // the person moved to the other list: keep focus on their button
            friendsPage.querySelector(`[data-person="${person.id}"] [data-action="follow"]`)?.focus();
        }));
        return li;
    }));
}

// Fills the "Recent activity" list: newest books logged by people you follow.
function renderActivity(items) {
    const list = friendsPage.querySelector('.activity');
    friendsPage.querySelector('[data-empty="activity"]').hidden = items.length > 0;
    list.replaceChildren(...items.map(({ friendId, friendName, book }) => {
        const li = activityTemplate.content.firstElementChild.cloneNode(true);
        const view = formatBook(book);
        fill(li, {
            initial: initialOf(friendName),
            friendName,
            link: `#friends/${friendId}`,
            title: view.title,
            rating: view.rating,
            ratingLabel: view.ratingLabel,
            liked: book.liked ? '♥' : null,
            date: formatDate(book.dateRead),
            dateRead: book.dateRead
        });
        return li;
    }));
}

// Runs when #friends/<id> is shown: that person's profile and shelf.
async function openFriendPage(id) {
    const profile = friendPage.querySelector('.friend-profile');
    try {
        const person = await getFriend(id);
        friendPage.querySelector('[data-empty="friend"]').hidden = Boolean(person);
        profile.hidden = !person;
        friendPage.querySelector('.bookcase').hidden = !person;
        if (!person) return;
        fill(profile, { initial: initialOf(person.name), name: person.name, bio: person.bio || null, ...followTexts(person) });
        friendPage.querySelector('.plaque').textContent = `${person.name}'s books`;
        // readOnly: the pull-out shows their review but no edit buttons
        renderShelf(friendShelf, person.books, { sort: 'dateRead', readOnly: true, ownerName: person.name });
        friendPage.dataset.person = person.id;
    } catch (err) {
        console.error(err);
        showShelfError(friendShelf);
    }
}

// The follow button on a friend's own page.
friendPage.querySelector('[data-action="follow"]').addEventListener('click', async (e) => {
    const person = await getFriend(friendPage.dataset.person);
    if (person) toggleFollow(person, async () => {
        await openFriendPage(person.id);
        e.target.focus();
    });
});


/* =====================================================================
   7. SETTINGS
   Each control saves as soon as it changes. applySettings() makes the
   page match the settings:
     theme        -> <html data-theme="dark">, which switches the color
                     variables at the top of style.css
     reduceMotion -> <html class="reduce-motion">, which style.css and
                     js/pullout.js use to shorten the animations
                     (null = follow the device's own setting)
     sort         -> the order js/shelf.js puts books in
   ===================================================================== */

const settingsPage = document.getElementById('page-settings');
const settingsForm = document.getElementById('settings-form');
const clearButton = document.getElementById('clear-data');
const clearConfirm = document.getElementById('clear-confirm');
// the device's "reduce motion" accessibility setting (true/false in .matches)
const deviceReducesMotion = matchMedia('(prefers-reduced-motion: reduce)');

// The settings the page is currently showing (kept for the listener below).
let appliedSettings = null;

// Makes the page match a settings object (see the list above).
function applySettings(settings) {
    appliedSettings = settings;
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.classList.toggle('reduce-motion', settings.reduceMotion ?? deviceReducesMotion.matches);
}

// If the device setting changes while the page is open, follow it
// (only matters when Reduce motion is "Use my device's setting").
deviceReducesMotion.addEventListener('change', () => {
    if (appliedSettings) applySettings(appliedSettings);
    if (!settingsPage.hidden) openSettingsPage();
});

// Runs each time the Settings page is shown: sets the controls to the saved values.
async function openSettingsPage() {
    const settings = await getSettings();
    settingsForm.elements.theme.value = settings.theme;
    settingsForm.elements.reduceMotion.value =
        settings.reduceMotion === null ? 'system' : settings.reduceMotion ? 'on' : 'off';
    settingsForm.elements.sort.value = settings.sort;
    fill(settingsForm, { systemMotion: `(currently ${deviceReducesMotion.matches ? 'on' : 'off'})` });
    showClearConfirm(false);
}

// Any control changed: save all three values, apply them, redraw shelves.
settingsForm.addEventListener('change', async () => {
    const motion = settingsForm.elements.reduceMotion.value;
    try {
        const saved = await saveSettings({
            theme: settingsForm.elements.theme.value,
            reduceMotion: motion === 'system' ? null : motion === 'on',
            sort: settingsForm.elements.sort.value
        });
        applySettings(saved);
        await refreshShelves();      // in case the shelf order changed
        showToast('Settings saved.');
    } catch (err) {
        showToast(err.message);
    }
});

// "Clear all my data" -> shows the confirm step instead of the button.
function showClearConfirm(show) {
    clearConfirm.hidden = !show;
    clearButton.hidden = show;
}

clearButton.addEventListener('click', () => {
    showClearConfirm(true);
    // focus the safe choice, so pressing Enter by accident deletes nothing
    clearConfirm.querySelector('[data-action="cancel-clear"]').focus();
});

function cancelClear() {
    showClearConfirm(false);
    clearButton.focus();
}
clearConfirm.querySelector('[data-action="cancel-clear"]').addEventListener('click', cancelClear);
clearConfirm.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancelClear();
});

clearConfirm.querySelector('[data-action="confirm-clear"]').addEventListener('click', async () => {
    try {
        await clearAllData();
        applySettings(await getSettings());     // back to the default settings
        await refreshShelves();
        searchResults = [];                      // forget old "On your shelf" labels
        resultList.replaceChildren();
        searchStatus.textContent = '';
        await openSettingsPage();
        settingsPage.querySelector('h1').focus();
        showToast('All your data was deleted.');
    } catch (err) {
        showToast(err.message);
    }
});

//Section 8, picks a random book from the to be read shelf

document.getElementById('pick-next').addEventListener('click', () => {
    if (current) return;                                    // a book is already out
    const books = [...tbrShelf.querySelectorAll('.book')];
    if (!books.length) {
        showToast('Your To Be Read shelf is empty. Use Search to add some books.');
        return;
    }
    const book = books[Math.floor(Math.random() * books.length)];
    // the shelf scrolls sideways: bring the book into view first, so it
    // flies out from where it really is
    book.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    book.click();                                           // opens it (js/pullout.js)
});

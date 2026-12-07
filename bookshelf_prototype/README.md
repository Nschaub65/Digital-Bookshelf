# BetterReads

A Letterboxd-style site for books. Every book you log is a 3D book on a
bookshelf: hover over one and it slides forward, click it and it flies
out, turns to show its cover, and a details panel slides out with your
rating and review.

This is a class prototype: plain HTML, CSS and JavaScript, no framework,
no build step, and no database yet (everything is saved in the browser).

## What it does

- **Two shelves.** *Read* (books you've finished and logged) and *To Be
  Read* (books you want to read). Both use the same 3D books, hover and
  pull-out. Each shows a message when it's empty and scrolls sideways
  when it's full.
- **Search.** Searches [Open Library](https://openlibrary.org) by title or
  author. Each result has **Log as read** and **Want to read**.
- **Logging and reviews.** *Log as read* opens a form: star rating (0–5,
  half stars allowed), optional written review, date read (defaults to
  today, can't be in the future) and a "liked" heart. Problems are shown
  on the form, never in pop-ups. The same book can't be on your shelves
  twice; logging a To Be Read book moves it to Read.
- **The pull-out panel.** Read books show rating, heart, date and review,
  with **Edit review** and **Remove from shelf**. To Be Read books show
  **Mark as read** (opens the form, then moves the book) and **Remove**.
- **Navigation.** The stack of books lying flat at the end of the Read
  shelf: Search, Friends, Account, Settings. Pages use the URL hash
  (`#search`, `#friends`, `#friends/u2`, `#account`, `#settings`; empty =
  shelves), so the browser's Back button works. Every page has a
  "Back to shelf" link.
- **Friends** (sample data for now). Five sample readers with their own
  shelves. Follow / unfollow, a list of who you follow, a "Recent
  activity" feed, and each friend's shelf, read-only, with the same 3D
  books and pull-out.
- **Account.** Display name, short bio and an initial-letter avatar
  (editable), plus stats: books read, books to read, average rating,
  books read this year.
- **Settings.** Light / dark theme, reduce motion (defaults to your
  device's setting), shelf order (date read, title, author or rating),
  and "Clear all my data" with a confirm step.
- **Accessible.** Real buttons and links, labels on every field, Escape
  closes the pull-out and forms, keyboard focus moves sensibly between
  pages, and it works on a phone-width screen.

## How to run it

Open `index.html` in a browser. That's it.

Double-clicking the file works. If your browser blocks something when
the page is opened as a file, serve the folder instead:

```sh
cd bookshelf_prototype
python3 -m http.server 8000
# then open http://localhost:8000
```

Search needs an internet connection (it calls Open Library). Everything
else works offline.

To start over with the sample books, use **Settings → Clear all my data**
(this leaves the shelves empty), or delete the `bookshelf-v1` entry
from your browser's local storage (DevTools → Application → Local
Storage) and reload to get the sample books back.

## File structure

```
bookshelf_prototype/
├── index.html      all markup, including <template> blueprints for
│                   repeated things (book, search result, friend, activity line)
├── style.css       all styling; colors and fonts are CSS variables at the top
└── js/
    ├── data.js     ALL data reading and writing (localStorage + Open Library)
    ├── shelf.js    formatting helpers, building 3D books and shelves
    ├── pullout.js  the click/pull-out animation and the details panel
    ├── pages.js    routing, search, review form, account, friends, settings
    └── main.js     startup
```

The scripts are plain `<script>` tags loaded in that order (data →
shelf → pullout → pages → main). They share one global scope, so each
file can use functions from the files above it. Every file starts with
a comment explaining what it does and how it connects to the others.

A few rules the code follows:

- **No HTML strings in JavaScript.** Repeated pieces are copied from
  `<template>` elements in `index.html` and filled with `fill()`
  (`js/shelf.js`), which only ever sets `textContent` or attributes. Text
  from Open Library or typed by users is never treated as HTML.
- **No hard-coded colors in rules.** Change the look in the variables at
  the top of `style.css`. The dark theme is the same variables under
  `:root[data-theme="dark"]`.
- **Only `js/data.js` touches storage or the network.**

## How the data layer works

Everything goes through the functions in section 4 of `js/data.js`. They
are all `async` (they return Promises), even though localStorage is
instant, so that the rest of the code already waits for answers the way
it will when they come from a server.

| Function | What it does |
| --- | --- |
| `getShelves()` | `{ read: [Book], tbr: [Book] }` |
| `findBook(candidate)` | the user's entry for a book (by Open Library key, or title + author), or `null` |
| `addBook(fields)` | puts a new book on a shelf; throws if it's already on one |
| `updateBook(id, changes)` | edits a book, e.g. a new review, or `shelf: 'read'` to mark as read |
| `removeBook(id)` | takes a book off its shelf |
| `checkReview(fields)` | the review rules; returns `{ field: message }` for each problem |
| `getProfile()` / `saveProfile({ name, bio })` | the profile |
| `getSettings()` / `saveSettings(changes)` | `{ theme, reduceMotion, sort }` |
| `getFriends()` / `getFriend(id)` | sample users, each with `following` and `books` |
| `follow(id)` / `unfollow(id)` | follow / unfollow a user |
| `getActivity(limit)` | latest books logged by people you follow |
| `clearAllData()` | deletes everything |
| `searchBooks(query, { signal })` | Open Library search |

Errors are thrown as `Error`s with a readable message; the pages show
`err.message` on screen.

**One book entry:**

```js
{
  id: 'b-lq2x9k-4f7a1',              // unique id
  openLibraryKey: '/works/OL59800W', // or null
  title: 'The Left Hand of Darkness',
  author: 'Ursula K. Le Guin',
  year: 1969,                        // or null
  pages: 304,                        // or null (sets the spine thickness)
  shelf: 'read',                     // 'read' or 'tbr'
  rating: 4.5,                       // 0–5 in half steps, or null
  review: 'Slow start, then…',       // '' if none
  liked: true,
  dateRead: '2026-11-25',            // 'YYYY-MM-DD', or null on To Be Read
  dateAdded: '2026-11-25'
}
```

**Storage today:** one localStorage entry, `bookshelf-v1`, holding
`{ books, profile, settings, follows }`. Reads and writes go through
`load()` and `save()` (section 2), which are wrapped in `try/catch`. If
localStorage is blocked (private browsing, strict settings), the site
keeps working from memory and just forgets everything on reload. New
users start with sample books on both shelves (`starterData()`,
section 3).

## Adding a real database: exactly what to change

Only `js/data.js` changes. No other file reads or writes data, so if the
functions keep their names, arguments and return shapes, the rest of
the site keeps working.

1. **Build server routes** that read and write the database for the
   signed-in user. For example:

   | Route | Replaces |
   | --- | --- |
   | `GET /api/books` | `getShelves()`, `findBook()` |
   | `POST /api/books` | `addBook()` |
   | `PATCH /api/books/:id` | `updateBook()` |
   | `DELETE /api/books/:id` | `removeBook()` |
   | `GET` / `PUT /api/profile` | `getProfile()`, `saveProfile()` |
   | `GET` / `PUT /api/settings` | `getSettings()`, `saveSettings()` |
   | `GET /api/users`, `GET /api/users/:id` | `getFriends()`, `getFriend()` |
   | `POST` / `DELETE /api/follows/:id` | `follow()`, `unfollow()` |
   | `GET /api/activity` | `getActivity()` |
   | `DELETE /api/me/data` | `clearAllData()` |

   The server should also enforce the rules the prototype checks in the
   browser: no duplicate books per user, rating 0–5 in half steps, date
   read not in the future (the same rules as `checkReview()`).

2. **Rewrite the body of each public function** (section 4 of
   `js/data.js`) to call its route with `fetch()`. For example:

   ```js
   async function getShelves() {
       const res = await fetch('/api/books');
       if (!res.ok) throw new Error(`Loading books failed: ${res.status}`);
       const books = await res.json();
       return {
           read: books.filter(b => b.shelf === 'read'),
           tbr: books.filter(b => b.shelf === 'tbr')
       };
   }

   async function addBook(fields) {
       const res = await fetch('/api/books', {
           method: 'POST',
           headers: { 'Content-Type': 'application/json' },
           body: JSON.stringify(fields)
       });
       if (!res.ok) throw new Error((await res.json()).message || 'Saving failed.');
       return res.json();
   }
   ```

   If the database uses different field names (`date_read` instead of
   `dateRead`), translate them in these functions so nothing else has
   to know.

3. **Keep `checkReview()`** so the form can show messages before
   sending anything, and keep `searchBooks()` as it is (or move the
   Open Library call to the server if you want to cache results).

4. **Delete the prototype-only parts** once nothing uses them:
   `load()`, `save()`, `normalize()`, `STORAGE_KEY` (section 2), and
   `starterData()` and `SAMPLE_USERS` (section 3).

5. **Sign-in.** Today there's one user per browser. With a database
   you'll need sign-in, and the routes above act on whoever is signed
   in. That's new pages (sign in / sign up) and, probably, a
   `getCurrentUser()` function in `js/data.js`; the existing pages
   don't need to change.

## Testing checklist

After a change, check in a browser:

- Both shelves load; hovering a book lifts it; clicking it pulls it out
  and the panel slides out; closing (button, background, Escape) puts
  it back. Do this several times in a row.
- Log a book from Search, edit its review, mark a To Be Read book as
  read, remove a book; reload and check everything stayed.
- Try a future date and an empty date in the review form.
- Each nav book opens its page, "Back to shelf" and the browser's Back
  button return.
- Dark theme, reduce motion and each shelf order in Settings.
- A phone-width window (DevTools device toolbar, ~375px wide).
- The browser console shows no errors.

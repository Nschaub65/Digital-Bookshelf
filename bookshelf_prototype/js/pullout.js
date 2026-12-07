/* =====================================================================
   BETTERREADS: js/pullout.js

   The pull-out view: openBook() plays the click animation and fills the
   details panel; close() and teardown() put the book back. Also holds
   the event listeners that close it (background click, close button,
   Escape, window resize).

   How it connects:
     - Loaded third, after js/data.js and js/shelf.js.
     - Every 3D book's click handler (js/shelf.js) calls openBook().
     - js/pages.js calls closeBook() before switching pages, adds click
       handlers to the panel's action buttons (Edit review, Remove,
       Mark as read), and calls updateOpenBook() after a review is saved.
     - When a book has finished closing, a "book:closed" event is fired
       on document (js/pages.js uses it to redraw the shelves).
     - Uses helpers from js/shelf.js: bookSize, bookHue, formatBook,
       fill, setBookVars, bookTemplate.

   What happens when a book is clicked:
     - a full-size copy of it is placed in .fly (in index.html)
     - the copy starts shrunk down exactly on top of the shelf book
     - it slides straight out toward the viewer, then turns to show its
       cover while moving to the middle of the screen
     - the details panel slides out from behind the cover
   Closing plays the same thing in reverse.
   All sizes come from the clicked book, so this works for any book.
   ===================================================================== */

const stage = document.querySelector('.stage');   // the hidden overlay in index.html
const fly = stage.querySelector('.fly'),           // holds the flying copy of the book
    clip = stage.querySelector('.pclip'),          // hides the panel until it slides out
    panel = stage.querySelector('.panel');         // the details panel
const wait = ms => new Promise(res => setTimeout(res, ms));

// The book that's open right now, if any:
//   { book, options, close(), teardown(), closing }
let current = null;

// True when animations should be skipped. js/pages.js sets the
// "reduce-motion" class on <html> from the Settings page (or from the
// computer's own accessibility setting).
function motionReduced() {
    return document.documentElement.classList.contains('reduce-motion');
}

// While the pull-out is open, everything behind it is made "inert":
// it can't be clicked, tabbed to, or read by screen readers. That keeps
// keyboard focus inside the panel.
function setBackgroundInert(on) {
    for (const child of document.body.children) {
        if (child !== stage && child.tagName !== 'SCRIPT' && child.tagName !== 'TEMPLATE' && child.tagName !== 'DIALOG') {
            child.inert = on;
        }
    }
}

// Opens a book.
//   el       the shelf book element that was clicked
//   book     its Book data (see js/data.js)
//   options  { readOnly, ownerName } from renderShelf() (Friends page)
function openBook(el, book, options = {}) {
    if (current) return;   // only one book open at a time
    const reduce = motionReduced();
    const { t: T, h: H, d: D } = bookSize(book);
    const view = formatBook(book, options);
    const r = el.getBoundingClientRect();   // where the book sits on screen right now
    const vw = innerWidth, vh = innerHeight;

    // ---- Work out the final layout ----
    // Hb: how tall the book is once pulled out
    // s:  how much bigger that is than the shelf book
    // Tb, Db: thickness and depth at the pulled-out size
    // cx, cy: screen position where the cover's center ends up, chosen so
    //         the cover plus the panel are centered together
    let Hb = Math.min(380, vh * .6), s = Hb / H, Tb = T * s, Db = D * s;
    const panelW = Math.min(320, vw - Db - 60);
    let cx = (vw - (Db + panelW - 16)) / 2 + Db / 2, cy = vh / 2;

    // Phones: if the panel would be too narrow beside the cover, stack
    // them instead: a smaller cover near the top, the panel below it.
    // (Wider screens never get here, so their layout is unchanged.)
    const stacked = panelW < 240;
    if (stacked) {
        Hb = Math.min(230, vh * .34); s = Hb / H; Tb = T * s; Db = D * s;
        cx = vw / 2; cy = 20 + Hb / 2;
    }

    // ---- Fill in the panel and build the flying copy ----
    fill(panel, view);
    showPanelActions(book, options);
    panel.scrollTop = 0;
    const box = bookTemplate.content.querySelector('.box').cloneNode(true);
    fill(box, view);
    setBookVars(box, { t: Tb, h: Hb, d: Db }, bookHue(book));
    fly.append(box);

    // The copy is built at its FINAL (large) size so its text stays sharp,
    // then the animation's first frame scales it down to sit exactly on the
    // shelf book. transformOrigin is set to the middle of the book (not the
    // front of the spine) so it turns around its own center.
    Object.assign(fly.style, {
        left: `${cx - Tb / 2}px`,
        top: `${cy - Hb / 2}px`,
        width: `${Tb}px`,
        height: `${Hb}px`,
        transformOrigin: `50% 50% ${-Db / 2}px`
    });

    stage.classList.toggle('stacked', stacked);
    if (!stacked) {
        // Position the panel's clipping box so it starts at the cover's center.
        // The panel starts pushed fully left (hidden by the clip) and slides
        // right, so it looks like it comes out from behind the book.
        const w = Db / 2 - 16 + panelW;
        Object.assign(clip.style, { left: `${cx}px`, top: `${cy - Hb / 2 + 10}px`, width: `${w}px`, height: `${Hb - 20}px` });
        panel.style.width = `${panelW}px`;
        panel.style.setProperty('--hide', `${w + 4}px`);
    } else {
        // Stacked: the clip starts just under the cover and fills the rest
        // of the screen; the panel starts pushed up (hidden) and slides down,
        // so it comes out from behind the bottom of the book.
        const top = cy + Hb / 2 - 12;
        Object.assign(clip.style, { left: '12px', top: `${top}px`, width: `${vw - 24}px`, height: `${vh - top - 12}px` });
        panel.style.width = '';
        panel.style.setProperty('--hide', `${vh - top}px`);
    }

    // ---- The animation: three key moments ----
    // sx, sy: center of the shelf book on screen
    // z0: depth correction so the scaled-down copy lines up with the shelf
    const sx = r.left + r.width / 2, sy = r.top + r.height / 2, z0 = Db / 2 - D / 2;
    const frames = [
        {
            // 0%: exactly where the hovered shelf book is
            offset: 0,
            transform: `translate3d(${sx - cx}px, ${sy - cy - 10}px, ${z0 + 40}px) rotateY(0deg) scale(${1 / s})`,
            easing: 'cubic-bezier(.3,.6,.35,1)'
        },
        {
            // 30%: slid straight out toward the viewer, not turned yet
            offset: .3,
            transform: `translate3d(${sx - cx}px, ${sy - cy - 20}px, ${z0 + 190}px) rotateY(0deg) scale(${1 / s})`,
            easing: 'cubic-bezier(.55,0,.2,1)'
        },
        // 100%: centered, full size, turned 90° so the cover faces the viewer
        { offset: 1, transform: `translate3d(0px, 0px, ${Db / 2 - Tb / 2}px) rotateY(-90deg) scale(1)` },
    ];

    // ---- Start it ----
    stage.hidden = false;
    setBackgroundInert(true);
    el.classList.add('out');   // hide the shelf book, leaving an empty gap
    const anim = fly.animate(frames, { duration: reduce ? 1 : 1100, fill: 'both' });
    requestAnimationFrame(() => stage.classList.add('on'));   // fade in the backdrop
    // slide the panel out near the end of the book's movement
    const showTimer = setTimeout(() => stage.classList.add('show'), reduce ? 0 : 800);
    // move keyboard focus into the panel so Tab and screen readers start there
    panel.querySelector('.close').focus({ preventScroll: true });

    // Instantly resets everything with no animation. Used at the end of
    // close(), and when switching pages while a book is open.
    const teardown = () => {
        if (current !== session) return;
        clearTimeout(showTimer);
        anim.cancel();
        stage.hidden = true;
        stage.classList.remove('on', 'show');
        box.remove();
        el.classList.remove('out');   // the shelf book reappears in its spot
        setBackgroundInert(false);
        current = null;
        // give focus back to the book that was opened (if it's still on the page)
        if (el.isConnected) el.focus({ preventScroll: true });
        document.dispatchEvent(new CustomEvent('book:closed', { detail: { id: session.book.id } }));
    };

    // Animated close: the panel slides back first, then the book flies
    // back to the shelf (the same animation played in reverse).
    // Returns a Promise that finishes when the book is back.
    const close = async () => {
        if (session.closing) return;   // ignore extra clicks while closing
        session.closing = true;
        clearTimeout(showTimer);
        stage.classList.remove('show');
        await wait(reduce ? 0 : 350);
        if (current !== session) return;   // a teardown already happened
        stage.classList.remove('on');
        anim.reverse();
        try {
            await anim.finished;
        } catch {
            return; // the animation was cancelled by teardown
        }
        teardown();
    };

    const session = { book, options, close, teardown, closing: false };
    current = session;
}

// Closes whatever book is open. Pass { instant: true } to skip the
// animation (used when switching pages). Safe to call when nothing is open.
async function closeBook({ instant = false } = {}) {
    if (!current) return;
    if (instant) current.teardown();
    else await current.close();
}

// Refreshes the open panel with new data for the same book, e.g. after
// "Edit review" or "Mark as read" is saved. Does nothing if no book is open.
function updateOpenBook(book) {
    if (!current) return;
    current.book = book;
    fill(panel, formatBook(book, current.options));
    showPanelActions(book, current.options);
}

// Shows the right buttons at the bottom of the panel:
//   Read shelf book          -> "Edit review", "Remove from shelf"
//   To Be Read book          -> "Mark as read", "Remove"
//   someone else's book      -> no buttons (read-only)
function showPanelActions(book, options) {
    for (const group of panel.querySelectorAll('[data-actions]')) {
        group.hidden = options.readOnly || group.dataset.actions !== book.shelf;
    }
}

// Ways to close the pull-out view: click the background, click the close
// button, or press Escape. Resizing the window also closes it, because
// the positions above were calculated for the old window size.
stage.querySelector('.backdrop').addEventListener('click', () => current?.close());
panel.querySelector('.close').addEventListener('click', () => current?.close());

addEventListener('keydown', e => {
    // an open form dialog handles its own Escape first
    if (e.key === 'Escape' && current && !document.querySelector('dialog[open]')) current.close();
});
addEventListener('resize', () => {
    if (current) current.close();
});

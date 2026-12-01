/* =====================================================================
   BOOKSHELF PROTOTYPE: js/pullout.js

   The pull-out view: openBook() plays the click animation and fills the
   details panel; close() and teardown() put the book back. Also holds
   the event listeners that close it (background click, close button,
   Escape, window resize).

   How it connects:
     - Loaded second, after js/data.js and before js/shelf.js.
     - js/shelf.js calls openBook() when a shelf book is clicked, and
       calls current?.teardown() when switching pages.
     - openBook() uses helpers defined in js/shelf.js (bookSize,
       formatBook, fill, setBookVars, template). That's fine because it
       only runs on a click, after every script has loaded.
   ===================================================================== */


/* =====================================================================
   5. PULL-OUT VIEW
   When a book is clicked:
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
// respect the user's "reduce motion" accessibility setting
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = ms => new Promise(res => setTimeout(res, ms));
let current = null;   // the book that's open right now, if any: { close(), teardown() }

function openBook(el, book) {
    if (current) return;   // only one book open at a time
    const { t: T, h: H, d: D } = bookSize(book);
    const view = formatBook(book);
    const r = el.getBoundingClientRect();   // where the book sits on screen right now
    const vw = innerWidth, vh = innerHeight;

    // ---- Work out the final layout ----
    // Hb: how tall the book is once pulled out
    // s:  how much bigger that is than the shelf book
    // Tb, Db: thickness and depth at the pulled-out size
    // cx, cy: screen position where the cover's center ends up, chosen so
    //         the cover plus the panel are centered together
    const Hb = Math.min(380, vh * .6), s = Hb / H, Tb = T * s, Db = D * s;
    const panelW = Math.min(320, vw - Db - 60);
    const cx = (vw - (Db + panelW - 16)) / 2 + Db / 2, cy = vh / 2;

    // ---- Fill in the panel and build the flying copy ----
    fill(panel, view);
    panel.scrollTop = 0;
    const box = template.content.querySelector('.box').cloneNode(true);
    fill(box, view);
    setBookVars(box, { t: Tb, h: Hb, d: Db }, book.coverColor);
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

    // Position the panel's clipping box so it starts at the cover's center.
    // The panel starts pushed fully left (hidden by the clip) and slides
    // right, so it looks like it comes out from behind the book.
    const w = Db / 2 - 16 + panelW;
    Object.assign(clip.style, { left: `${cx}px`, top: `${cy - Hb / 2 + 10}px`, width: `${w}px`, height: `${Hb - 20}px` });
    panel.style.width = `${panelW}px`;
    panel.style.setProperty('--hide', `${w + 4}px`);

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
    el.classList.add('out');   // hide the shelf book, leaving an empty gap
    const anim = fly.animate(frames, { duration: reduce ? 1 : 1100, fill: 'both' });
    requestAnimationFrame(() => stage.classList.add('on'));   // fade in the backdrop
    // slide the panel out near the end of the book's movement
    const showTimer = setTimeout(() => stage.classList.add('show'), reduce ? 0 : 800);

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
        current = null;
    };

    // Animated close: the panel slides back first, then the book flies
    // back to the shelf (the same animation played in reverse).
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

    const session = { close, teardown, closing: false };
    current = session;
}

// Ways to close the pull-out view: click the background, click the close
// button, or press Escape. Resizing the window also closes it, because
// the positions above were calculated for the old window size.
stage.querySelector('.backdrop').addEventListener('click', () => current?.close());
panel.querySelector('button').addEventListener('click', () => current?.close());

addEventListener('keydown', e => {
    if (e.key === 'Escape' && current) current.close();
});
addEventListener('resize', () => {
    if (current) current.close();
});

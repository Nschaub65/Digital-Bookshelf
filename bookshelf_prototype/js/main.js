/* =====================================================================
   BOOKSHELF PROTOTYPE: js/main.js

   Startup. Loaded last, so every function from the other files exists.
   Runs once when the page loads.
   ===================================================================== */

async function start() {
    // follow the computer's "reduce motion" accessibility setting
    document.documentElement.classList.toggle('reduce-motion', matchMedia('(prefers-reduced-motion: reduce)').matches);
    showRoute();             // show the right page for the current URL (js/pages.js)
    await refreshShelves();  // draw both shelves (js/shelf.js)
}

start();

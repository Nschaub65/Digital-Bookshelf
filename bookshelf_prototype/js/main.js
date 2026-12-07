/* =====================================================================
   BETTERREADS: js/main.js

   Startup. Loaded last, so every function from the other files exists.
   Runs once when the page loads.
   ===================================================================== */

async function start() {
    // theme and reduce-motion first, so the page never flashes the wrong look
    try {
        applySettings(await getSettings());   // js/pages.js, section 7
    } catch (err) {
        console.error(err);                    // keep going with the default look
    }
    showRoute();             // show the right page for the current URL (js/pages.js)
    await refreshShelves();  // draw both shelves (js/shelf.js)
}

start();

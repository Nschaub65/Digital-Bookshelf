/* =====================================================================
   BETTERREADS: js/quotes.js

   The quote in the footer. Each time the page loads (or is refreshed)
   it picks a random quote from QUOTES and puts it in #footer-quote.
   It never shows the same quote twice in a row: the last one shown is
   remembered in sessionStorage and skipped.

   To add a quote, add a line to QUOTES. Nothing else needs to change.
   ===================================================================== */

const QUOTES = [
    { text: "It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.", author: "Jane Austen", book: "Pride and Prejudice" },
    { text: "So we beat on, boats against the current, borne back ceaselessly into the past.", author: "F. Scott Fitzgerald", book: "The Great Gatsby" },
    { text: "All that is gold does not glitter, not all those who wander are lost.", author: "J.R.R. Tolkien", book: "The Fellowship of the Ring" },
    { text: "It was the best of times, it was the worst of times.", author: "Charles Dickens", book: "A Tale of Two Cities" },
    { text: "You never really understand a person until you consider things from his point of view… until you climb into his skin and walk around in it.", author: "Harper Lee", book: "To Kill a Mockingbird" },
    { text: "All happy families are alike; each unhappy family is unhappy in its own way.", author: "Leo Tolstoy", book: "Anna Karenina" },
    { text: "It does not do to dwell on dreams and forget to live.", author: "J.K. Rowling", book: "Harry Potter and the Sorcerer's Stone" },
    { text: "Whatever our souls are made of, his and mine are the same.", author: "Emily Brontë", book: "Wuthering Heights" },
    { text: "I am no bird; and no net ensnares me: I am a free human being with an independent will.", author: "Charlotte Brontë", book: "Jane Eyre" },
    { text: "It is only with the heart that one can see rightly; what is essential is invisible to the eye.", author: "Antoine de Saint-Exupéry", book: "The Little Prince" },
    { text: "All animals are equal, but some animals are more equal than others.", author: "George Orwell", book: "Animal Farm" },
    { text: "Who controls the past controls the future. Who controls the present controls the past.", author: "George Orwell", book: "1984" },
    { text: "There is no greater agony than bearing an untold story inside you.", author: "Maya Angelou", book: "I Know Why the Caged Bird Sings" },
    { text: "Beware; for I am fearless, and therefore powerful.", author: "Mary Shelley", book: "Frankenstein" },
    { text: "It's the possibility of having a dream come true that makes life interesting.", author: "Paulo Coelho", book: "The Alchemist" },
    { text: "Call me Ishmael.", author: "Herman Melville", book: "Moby-Dick" },
    { text: "The only way out of the labyrinth of suffering is to forgive.", author: "John Green", book: "Looking for Alaska" },
    { text: "That's the thing about pain. It demands to be felt.", author: "John Green", book: "The Fault in Our Stars" },
    { text: "We accept the love we think we deserve.", author: "Stephen Chbosky", book: "The Perks of Being a Wallflower" },
    { text: "Happiness can be found, even in the darkest of times, if one only remembers to turn on the light.", author: "J.K. Rowling", book: "Harry Potter and the Prisoner of Azkaban" },
    { text: "There is some good in this world, and it's worth fighting for.", author: "J.R.R. Tolkien", book: "The Two Towers" },
    { text: "Real courage is when you know you're licked before you begin, but you begin anyway and see it through no matter what.", author: "Harper Lee", book: "To Kill a Mockingbird" },
    { text: "Life is to be lived, not controlled; and humanity is won by continuing to play in face of certain defeat.", author: "Ralph Ellison", book: "Invisible Man" },
    { text: "It matters not what someone is born, but what they grow to be.", author: "J.K. Rowling", book: "Harry Potter and the Goblet of Fire" },
    { text: "I took a deep breath and listened to the old brag of my heart. I am, I am, I am.", author: "Sylvia Plath", book: "The Bell Jar" },
    { text: "Tomorrow is always fresh, with no mistakes in it yet.", author: "L.M. Montgomery", book: "Anne of Green Gables" },
    { text: "After all, tomorrow is another day!", author: "Margaret Mitchell", book: "Gone with the Wind" },
    { text: "The world breaks everyone, and afterward, some are strong at the broken places.", author: "Ernest Hemingway", book: "A Farewell to Arms" },
    { text: "Memories warm you up from the inside. But they also tear you apart.", author: "Haruki Murakami", book: "Kafka on the Shore" },
    { text: "Anything worth dying for is certainly worth living for.", author: "Joseph Heller", book: "Catch-22" },
    { text: "I wanted you to see what real courage is, instead of getting the idea that courage is a man with a gun in his hand.", author: "Harper Lee", book: "To Kill a Mockingbird" },
    { text: "Even the darkest night will end and the sun will rise.", author: "Victor Hugo", book: "Les Misérables" },
    { text: "One must always be careful of books, and what is inside them, for words have the power to change us.", author: "Cassandra Clare", book: "Clockwork Angel" },
];

function showRandomQuote() {
    const box = document.getElementById('footer-quote');
    if (!box) return;

    // pick a random quote, but not the one shown last time
    let last = -1;
    try { last = Number(sessionStorage.getItem('lastQuote') ?? -1); } catch { /* storage blocked: fine */ }
    let i = Math.floor(Math.random() * QUOTES.length);
    if (i === last) i = (i + 1) % QUOTES.length;
    try { sessionStorage.setItem('lastQuote', String(i)); } catch { /* storage blocked: fine */ }

    const quote = QUOTES[i];
    box.querySelector('[data-field="text"]').textContent = `“${quote.text}”`;
    box.querySelector('[data-field="author"]').textContent = quote.author;
    box.querySelector('[data-field="book"]').textContent = quote.book;
}

showRandomQuote();

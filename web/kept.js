// What a browser remembers of the office is kept under "hotdesk.…". What one remembered under
// "office.…" is carried over here, before anything reads it, so that nobody's place, look,
// names or desks are forgotten.
try {
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith("office.")) continue;
    const now = `hotdesk.${key.slice("office.".length)}`;
    if (localStorage.getItem(now) === null) localStorage.setItem(now, localStorage.getItem(key));
    localStorage.removeItem(key);
  }
} catch { /* a private window: nothing is kept there */ }

// The words that depend on where the office is: what people say over their heads, a toast or
// two, what a colleague on another machine is called. They come from the place the office is
// in (its `phrases`, see web/places/<id>/phrases.js) and change when the office travels. A
// phrase a place does not have is said in plain English, from the list below.
//
// The page's own words (buttons, the roster, the card) are not here: they are the same everywhere.

import { PLAIN as OFFICE } from "../office/words.js";

// The plain words are the office's own (web/office/words.js), so that a bubble and a board say
// the same; the two below are said by the page only.
const PLAIN = {
  ...OFFICE,
  /** After a note has been left for someone whose turn has not ended. */
  noteLeft: (name) => `Note left for ${name}. They get it when their turn ends.`,
  /** Where a shell stands that has no desk to stand on. */
  closet: "Server closet",
};

let phrases = {};

/** The place has changed: from now on its phrases are the ones said. */
export function setWords(given) {
  phrases = given && typeof given === "object" ? given : {};
}

/** The phrase `key`, the place's own or the plain one. A phrase that takes something (a name) is given `args`. */
export function say(key, ...args) {
  for (const from of [phrases, PLAIN]) {
    const phrase = from[key];
    try {
      const text = typeof phrase === "function" ? phrase(...args) : phrase;
      if (typeof text === "string") return text;
    } catch { /* a place's phrase that fails is no reason to say nothing: the plain one is next */ }
  }
  return "";
}

/** What the bubble of someone waiting starts with, for a question of this kind; nothing for a kind nobody has words for. */
export function asks(kind) {
  const own = phrases.ask?.[kind];
  return typeof own === "string" ? own : PLAIN.ask[kind] ?? "";
}

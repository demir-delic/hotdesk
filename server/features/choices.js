// Answer from the bubble: every agent that is waiting on a dialog with choices carries them
// (`choices: [{ key, label, selected }]`), so the page can put the buttons on the bubble without
// opening anyone. POST /api/answer in main.js reads the screen again before it presses a key.
// Which dialogs are understood, and what a `key` is, is in ../prompt.js.
//
// The screen is read when someone becomes blocked and a few times shortly after, never on an
// endless timer and never with history (notes/herdr.md, `terminal.read`). The repeats are there because
// the dialog is drawn a moment after the status changes: the first read can find nothing, or a
// numbered list in the conversation that only looks like choices until the dialog covers it.
import { choices } from "../prompt.js";

const READS = [0, 200, 600, 1500, 3500, 7000]; // ms after becoming blocked
const SETTLED = 2; // reads in a row that found the same choices: stop early

export default function install(ctx) {
  const waiting = new Map(); // id -> { mark, list, same, timers }

  const forget = (id) => {
    const entry = waiting.get(id);
    if (!entry) return;
    for (const timer of entry.timers) clearTimeout(timer);
    waiting.delete(id);
  };

  async function read(id, entry) {
    let list = [];
    try {
      list = choices(await ctx.screen(id));
    } catch { /* the terminal went away; the next list drops it */ }
    if (waiting.get(id) !== entry) return; // answered or gone while the screen was read
    const same = JSON.stringify(list) === JSON.stringify(entry.list);
    entry.same = same ? entry.same + 1 : 1;
    if (!same) {
      entry.list = list;
      ctx.changed();
    }
    if (list.length && entry.same >= SETTLED) {
      for (const timer of entry.timers) clearTimeout(timer);
      entry.timers = [];
    }
  }

  function watchScreen(id, mark, list = []) {
    forget(id);
    const entry = { mark, list, same: 0, timers: [] };
    waiting.set(id, entry);
    entry.timers = READS.map((ms) => setTimeout(() => read(id, entry), ms));
  }

  ctx.enrich((agent) => ({ choices: agent.state === "blocked" ? waiting.get(agent.id)?.list ?? [] : [] }));

  ctx.watch((agents) => {
    const blocked = new Set();
    for (const a of agents) {
      if (a.state !== "blocked") continue;
      blocked.add(a.id);
      // A new question can follow an answer without the state ever leaving "blocked".
      const mark = `${a.since}|${a.kind}|${a.msg}|${a.turn}`;
      if (waiting.get(a.id)?.mark !== mark) watchScreen(a.id, mark);
    }
    for (const id of [...waiting.keys()]) if (!blocked.has(id)) forget(id);
  });

  // main.js can ask for someone's screen to be looked at again (`core.emit("look", id)`): after
  // a key was pressed for them the next question may follow under the same status, which no event
  // announces, and after an answer was refused the screen is not what the buttons say.
  ctx.core.on("look", (id) => {
    const entry = waiting.get(id);
    if (entry) watchScreen(id, entry.mark, entry.list); // what is shown stays until the screen says otherwise
  });
}

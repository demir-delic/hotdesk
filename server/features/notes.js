// Leave a note on a desk: a prompt for someone who is busy, delivered when their turn ends.
//
// Hotdesk stores nothing itself. A waiting note lives on the terminal as the label
// `office.note` (herdr-core labels are free text; a megabyte went in and came back intact), so
// it survives a restart of this server and ends with the terminal. Every agent carries it as
// `note` (string or null).
//
// More than one Hotdesk can be looking at the same herdr-core (a second copy on another port),
// and each of them sees the note and the end of the turn. So that only one delivers, each first
// writes its own mark into a second label, waits a moment and looks again: labels are
// last-writer-wins, so exactly one Hotdesk still finds its own mark there, and that one takes the
// note off the desk and sends it.
import { randomBytes } from "node:crypto";

// HOTDESK_NOTE_LABEL gives a Hotdesk notes of its own, apart from another Hotdesk's on the same core.
const LABEL = process.env.HOTDESK_NOTE_LABEL || "office.note";
const CLAIM = `${LABEL}.claim`;
const SETTLE = 150; // ms; a label write takes about 6
const LIMIT = 2000; // a note, not a document: every label change travels to every Herdr client

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export default function install(ctx) {
  const noteOf = (record) => (ctx.DEMO ? record.note : record.labels?.[LABEL]) || null;
  const label = (id, labels) => ctx.core.request("terminal.label", { terminal: id, labels });
  const keep = (id, text) => (ctx.DEMO ? ctx.core.note(id, text) : label(id, { [LABEL]: text }));

  /** Takes the note off the desk; false when another Hotdesk got there first or the note has changed. */
  async function take(id, text) {
    if (ctx.DEMO) {
      ctx.core.note(id, "");
      return true;
    }
    const mark = randomBytes(8).toString("hex");
    await label(id, { [CLAIM]: mark });
    await sleep(SETTLE);
    const now = (await ctx.core.request("terminal.get", { terminal: id })).labels ?? {};
    const mine = now[CLAIM] === mark;
    if (mine && now[LABEL] === text) {
      await label(id, { [LABEL]: "", [CLAIM]: "" });
      return true;
    }
    if (mine) await label(id, { [CLAIM]: "" }); // the note went or changed meanwhile: leave no mark behind
    return false;
  }
  // herdr-core waits for a person who is typing in that terminal, hence the long timeout.
  const send = (id, text) => (ctx.DEMO ? ctx.core.send(id, text) : ctx.core.request("terminal.send", { terminal: id, text }, 90_000));

  const busy = (state) => state === "working" || state === "blocked";
  // A turn that ended in an error (a usage limit, say) would only swallow the note: it waits for the next one.
  const free = (state) => !busy(state) && state !== "error";

  const delivering = new Set(); // ids whose note is on its way: two changes in a row must not send it twice
  const failed = new Map(); // id -> the moment a delivery failed in; tried again once they have moved on

  const moment = (a) => `${a.state}|${a.turn}|${a.since}`;

  async function deliver(agent, text) {
    const id = agent.id;
    delivering.add(id);
    try {
      // Off the desk first, then sent: a crash in between loses the note instead of sending it twice.
      if (!(await take(id, text))) return;
      try {
        await send(id, text);
        failed.delete(id);
      } catch (err) {
        console.error(`note for ${id} was not delivered: ${err.message}`);
        failed.set(id, moment(agent));
        if (ctx.known(id) && !ctx.agentOf(id).note) await keep(id, text); // back on the desk, unless a newer one is there
      }
    } catch (err) {
      console.error(`note for ${id}: ${err.message}`);
      failed.set(id, moment(agent)); // not again until they have moved on, or it would be tried without end
    } finally {
      delivering.delete(id);
      ctx.changed();
    }
  }

  ctx.enrich((agent, record) => ({ note: noteOf(record) }));

  ctx.watch((agents) => {
    for (const a of agents) {
      if (!a.note || delivering.has(a.id) || !free(a.state)) continue;
      if (failed.get(a.id) === moment(a)) continue;
      deliver(a, a.note);
    }
    for (const id of [...failed.keys()]) if (!ctx.known(id)) failed.delete(id);
  });

  ctx.route("POST /api/note", async (req, res) => {
    const { id, text } = await ctx.readBody(req);
    const agent = ctx.agentOf(id);
    if (!agent) return ctx.json(res, 404, { error: "no such terminal" });
    if (typeof text !== "string") return ctx.json(res, 400, { error: "Nothing to leave." });
    if (text.length > LIMIT) return ctx.json(res, 400, { error: `A note can be up to ${LIMIT} characters.` });

    if (!text.trim()) {
      await keep(id, ""); // whatever the list last said: a note left a moment ago may not be in it yet
      return ctx.json(res, 200, { ok: true, sent: false });
    }
    if (!busy(agent.state)) {
      await send(id, text);
      return ctx.json(res, 200, { ok: true, sent: true });
    }
    // One note per desk: a new one takes the place of the one that was waiting.
    failed.delete(id);
    await keep(id, text);
    return ctx.json(res, 200, { ok: true, sent: false });
  });
}

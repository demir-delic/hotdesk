// Rename: a tab or a space is named from the office as it is in Herdr (`tab.rename` and
// `space.rename` there, F2 and Shift+F2 by default), and an empty name takes the name
// back: the tab goes by its number again, the space is called after where its first terminal is.
//
// The names are the Herdr window's. It keeps them in its layout and writes "space / tab" into
// the `where` label of every terminal in it, which is where Hotdesk reads them (core.js,
// toAgent). So Hotdesk asks the window (`herdr-app do`, as hiring does), and the new name
// comes back through the feed like any other change, to the window and Hotdesk alike.
// With no window open there is nobody who keeps names, and the route says so.
//
//   POST /api/rename {id, what, name}   -> {ok, what, name}
//     id    a terminal: its tab, or its space, is the one that is named
//     what  "tab" or "space"
//     name  one line of up to 80 characters; "" takes the name back
//
// In the window both commands act on whatever has the focus when they are given no id, and ask
// the person when they are given no name. Neither may happen from here: this route sends an id
// and a name every time, and refuses a terminal that carries no id for its tab or space.
import { herdr } from "./hire.js";

const LONGEST = 80; // characters, as for a tab named at hire
const KINDS = {
  tab: { command: "tab.rename", id: "tabId", back: "its number" },
  space: { command: "space.rename", id: "spaceId", back: "Herdr's own name for it" },
};
const refuse = (status, message) => Object.assign(new Error(message), { status });
// A line break, a tab, an escape, a line or paragraph separator: by number, so that none of them stands in this file.
const control = (ch) => {
  const code = ch.codePointAt(0);
  return code < 0x20 || code === 0x7f || code === 0x2028 || code === 0x2029;
};

/** A name as it will be kept: trimmed, as the window trims it. Throws in words what a name cannot be. */
export function nameOf(value, what = "tab") {
  if (typeof value !== "string") throw refuse(400, `The name has to be text ("" gives the ${what} ${KINDS[what]?.back ?? "its own name"} again).`);
  const letters = [...value.trim()];
  if (letters.some(control)) throw refuse(400, "A name is one line, without tabs or other control characters.");
  if (letters.length > LONGEST) throw refuse(400, `That name is too long: ${LONGEST} characters at most.`);
  const name = letters.join("");
  // Herdr writes a terminal's place as "space / tab", and that is how everybody reads it back.
  if (name.includes(" / ")) throw refuse(400, 'A name cannot have " / " in it: that is what stands between a space and its tab.');
  return name;
}

export default function install(ctx) {
  ctx.route("POST /api/rename", async (req, res) => {
    const { id, what, name } = await ctx.readBody(req);
    const agent = ctx.agentOf(id);
    if (!agent) return ctx.json(res, 404, { error: "no such terminal" });
    const kind = typeof what === "string" && Object.hasOwn(KINDS, what) ? KINDS[what] : null;
    if (!kind) return ctx.json(res, 400, { error: 'Name what: "tab" or "space"?' });
    const wanted = nameOf(name, what);
    const target = agent[kind.id];
    // Without an id the window would rename whatever the person has in front of them there.
    if (typeof target !== "string" || !target) {
      return ctx.json(res, 409, { error: `This terminal is in no ${what} of the Herdr window (it was started outside it), so there is nothing to name.` });
    }
    if (ctx.DEMO) ctx.core.rename(id, what, wanted);
    else {
      const asked = await herdr(kind.command, { id: target, name: wanted }).catch((err) => { throw refuse(502, err.message); });
      if (asked.missing) return ctx.json(res, 503, { error: "The Herdr window is not open, and it is what keeps the names of tabs and spaces." });
    }
    return ctx.json(res, 200, { ok: true, what, name: wanted });
  });
}

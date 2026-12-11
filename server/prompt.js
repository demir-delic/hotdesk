// Finds the choices of a dialog on a terminal screen, the way Claude Code draws them. Most are
// numbered, and answered by pressing the number:
//
//   Do you want to make this edit to build.gradle.kts?
//   ❯ 1. Yes
//     2. Yes, allow all edits during this session
//     3. No, and tell Claude what to do differently (esc)
//
// The dialog that asks whether a folder is trusted has no numbers: the cursor is moved with
// the arrow keys and Enter confirms.
//
//   ❯ No, exit
//     Yes, I trust this folder
//
//   Enter to confirm · Esc to cancel
//
// The office only offers an answer it has found on the screen like this, and the server looks
// again before pressing a key, so nothing is ever answered blind.

const CHOICE = /^[\s│|]*(?:([❯>›])\s*)?(\d)\.\s+(.+?)\s*[│|]?\s*$/;
const FRAME = /^[\s│|╭╮╰╯─]*$/;
const CURSOR = /^([\s│|]*[❯›]\s+)(\S.*?)\s*[│|]?\s*$/;
const PLAIN = /^([\s│|]*\s)(\S.*?)\s*[│|]?\s*$/;
const CONFIRM = /\benter to confirm\b/i;
const ARROWS = /^(?:↵|↑+|↓+)$/;

/** The choices at the bottom of `text`, as [{ key, label, selected }]; empty when there are none. */
export function choices(text) {
  const lines = String(text ?? "").split("\n").slice(-60);
  const found = [];
  let below = []; // text between two choices belongs to the upper one (a wrapped label)
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    const m = CHOICE.exec(line);
    if (m) {
      const more = found.length ? below : []; // what is under the last choice is not part of it
      found.unshift({ key: m[2], label: [m[3], ...more].join(" "), selected: Boolean(m[1]) });
      below = [];
      if (m[2] === "1") break;
    } else if (!FRAME.test(line)) {
      below.unshift(line.replace(/^[\s│|]+|[\s│|]+$/g, ""));
      if (below.length > 3) break; // too much text for a wrapped label: not a list of choices
    }
  }
  const ok = found.length >= 2 && found.every((c, k) => c.key === String(k + 1));
  return ok ? found : unnumbered(lines);
}

/**
 * A list without numbers: one line with the cursor, the lines right above and below it that
 * start in the same column, and under the list the line that says Enter confirms. Without that
 * line it is not taken for a list: a draft of two lines in Claude Code's own input box looks
 * the same otherwise.
 *
 * The key of such a choice says what the office presses: "↵" is Enter on the selected one, "↓"
 * and "↑" (one for each line) move the cursor there first.
 */
function unnumbered(lines) {
  const hint = lines.findLastIndex((line) => CONFIRM.test(line));
  if (hint < 0) return [];
  let at = hint - 1;
  while (at >= 0 && hint - at <= 3 && FRAME.test(lines[at])) at--; // a blank line or two between the list and the hint
  if (at < 0 || FRAME.test(lines[at])) return [];
  // `at` is the last line of the list; the list reaches up to the next blank line.
  const block = [];
  for (let i = at; i >= 0 && !FRAME.test(lines[i]) && block.length < 10; i--) block.unshift(lines[i]);
  const selected = block.findIndex((line) => CURSOR.test(line));
  if (selected < 0 || block.length < 2 || block.length > 9) return [];
  const column = CURSOR.exec(block[selected])[1].length;
  const labels = block.map((line, k) => {
    const m = (k === selected ? CURSOR : PLAIN).exec(line);
    return m && m[1].length === column ? m[2] : null;
  });
  if (labels.includes(null) || new Set(labels).size !== labels.length) return [];
  if (labels.some((label) => /^\d\.\s/.test(label))) return []; // numbered after all, and not in a way the office knows
  return labels.map((label, k) => ({
    key: k === selected ? "↵" : (k > selected ? "↓" : "↑").repeat(Math.abs(k - selected)),
    label,
    selected: k === selected,
  }));
}

/**
 * What has to be pressed to give the answer with this key, as herdr-core names keys:
 * `{ move, confirm }`. `move` puts the cursor on the choice and is empty for a numbered one;
 * `confirm` is the number, or Enter. Null when it is no key the office offers.
 */
export function presses(key) {
  if (typeof key !== "string") return null;
  if (/^\d$/.test(key)) return { move: [], confirm: key };
  if (!ARROWS.test(key)) return null;
  return { move: key === "↵" ? [] : Array(key.length).fill(key[0] === "↓" ? "down" : "up"), confirm: "enter" };
}

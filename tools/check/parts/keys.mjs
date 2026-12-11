// The page's part of the smoke check for the keys that put a card away, end a session and
// show every key (web/ui/keymap.js, web/ui/keysheet.js). Nobody is sent home: the question
// is asked and answered with "keep".
export default async function keys({ check, sleep, page: at, key }) {
  const CMD = 4, SHIFT = 8;
  const now = () => at(`({ selected: hotdesk.hud.selected, typing: hotdesk.hud.typing, sheet: document.getElementById("keysheet").open, confirm: document.getElementById("confirm").open })`);
  const who = await at(`hotdesk.listing().find((s) => s.kind === "person" && !s.agent.sub && !s.agent.machine)?.id ?? null`);
  const question = () => key("?", "Slash", 191, "?", SHIFT);

  await at(`hotdesk.select(null)`);
  const sheet = await at(`import("/ui/keysheet.js").then(async (m) => {
    const k = await import("/ui/keymap.js");
    const shown = new Set([...document.querySelectorAll("#keysheet kbd")].map((n) => n.textContent));
    const all = [...new Set([...Object.keys(k.TYPING_KEYS).flatMap(k.typingLabels), ...Object.keys(k.HOTDESK_KEYS).flatMap(k.plainLabels)])];
    return { unnamed: m.unnamed(), missing: all.filter((label) => !shown.has(label)), keys: all.length };
  })`);
  check("the sheet of keys has words for every action and shows every key of both tables", sheet.unnamed.length === 0 && sheet.missing.length === 0 && sheet.keys > 30, JSON.stringify(sheet));

  await question();
  await sleep(300);
  const asked = await now();
  await question();
  await sleep(300);
  const again = await now();
  check("? shows every key while Hotdesk has the keyboard, and takes the sheet away again", asked.sheet && !again.sheet, JSON.stringify({ asked, again }));

  await at(`hotdesk.select(${JSON.stringify(who)})`);
  await sleep(1500);
  const typing = await now();
  await key("/", "Slash", 191, undefined, CMD);
  await sleep(300);
  const help = await now();
  await key("Escape", "Escape", 27);
  await sleep(300);
  const back = await now();
  check("the sheet's key works while typing, and Esc gives the keyboard back to the terminal", typing.typing && help.sheet && !back.sheet && back.typing && back.selected === who, JSON.stringify({ typing, help, back }));

  await key("e", "KeyE", 69, undefined, CMD | SHIFT);
  await sleep(400);
  const ending = await now();
  const label = await at(`document.querySelector("#confirm-yes kbd")?.textContent ?? ""`);
  await key("Escape", "Escape", 27);
  await sleep(300);
  const kept = await now();
  check("the key that ends a session asks first, names itself on the yes, and Esc keeps them with the keyboard in their terminal",
    ending.confirm && label.length > 0 && !kept.confirm && kept.selected === who && kept.typing, JSON.stringify({ ending, label, kept }));

  await key("e", "KeyE", 69, undefined, CMD);
  await sleep(400);
  const away = await now();
  check("one key puts the card away while a terminal has the keyboard", away.selected === null && !away.typing, JSON.stringify(away));
}

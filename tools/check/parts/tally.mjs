// A part of `npm run check` (tools/check/run.mjs says what a part is handed): what the office
// counts about the work, the days since anybody pushed with force and how long people waited
// today for an answer. The rule for a push with force is tried on commands; the demo's feed is
// asked for its count; and in every place the page's feed is closed and the people are told a
// count of this file's own: what the office was told is asked of it (`hotdesk.tallyShown()`).
// What is on a poster or a board is not read, and how they look is not judged.
import { forces } from "../../../server/features/tally.js";

const FORCED = ["git push --force", "git push -f origin main", "cd repo && git push --force-with-lease", "git -C /tmp/r push origin +main", "CI=1 git push -uf origin x", "git push --force-with-lease=main:abc origin"];
const NOT_FORCED = ["git push", "git push origin main", "git commit -m \"git push --force\"", "echo git push -f", "git log --follow -f", "git push origin feature/f", "grep -f list && git push", "git pushx -f"];
const TOLD = { forcePush: { days: 7, record: 3, last: 1, since: 0 }, waits: { count: 14, median: 125_000.4, longest: 1_860_000 } };

const IN_THE_PAGE = `(async () => {
  hotdesk.feed.close();
  const frames = async (n) => { for (let i = 0; i < n; i++) await new Promise((done) => requestAnimationFrame(done)); };
  const held = () => {
    const seen = new Set();
    hotdesk.office.group.traverse((node) => {
      if (node.geometry) seen.add("geometry " + node.geometry.uuid);
      for (const material of [].concat(node.material ?? [])) {
        seen.add("material " + material.uuid);
        for (const value of Object.values(material)) if (value?.isTexture) seen.add("texture " + value.uuid);
      }
    });
    return seen;
  };
  const o = hotdesk.office, people = hotdesk.people, result = {};
  people.setTally(null);
  // (The office is told with the next pass over its scenery, which a slow machine is longer in coming to.)
  for (let i = 0; i < 300 && o.tallyShown().tally !== null; i++) await frames(1);
  await frames(3);
  const before = held();
  result.quiet = o.tallyShown();
  people.setTally(${JSON.stringify(TOLD)});
  await frames(3);
  result.told = o.tallyShown();
  people.setTally(${JSON.stringify(TOLD)});
  await frames(3);
  result.again = o.tallyShown();
  result.hung = result.told.posters.every((art) => o.posters.includes(art));
  result.anew = [...held()].filter((key) => !before.has(key));
  result.words = [hotdesk.office.phrases.score.line("2 min", 14, "31 min"), hotdesk.office.phrases.score.none];
  return result;
})()`;

export default async ({ check, q, page, open, places, problems }) => {
  const wrong = [...FORCED.filter((command) => !forces(command)).map((command) => `missed: ${command}`), ...NOT_FORCED.filter((command) => forces(command)).map((command) => `taken for one: ${command}`)];
  check("tally: a push with force is known by its flag or its refspec, and nothing else is taken for one", wrong.length === 0, q(wrong));

  if (!(await open(""))) return check("tally: Hotdesk opens", false, problems.join(" | "));
  const said = await page(`fetch("/api/state").then((r) => r.json()).then((state) => state.tally ?? null)`);
  check("the feed says how many days it is since a push with force, the most there have been, and how long people waited today",
    Number.isInteger(said?.forcePush?.days) && said.forcePush.days >= 0 && said.forcePush.record >= said.forcePush.days && Number.isInteger(said?.waits?.count)
      && (said.waits.count === 0 ? said.waits.median === null && said.waits.longest === null : said.waits.longest >= said.waits.median), q(said));

  for (const place of places) {
    if (!(await open(`&place=${place}`))) { check(`tally: ${place} opens`, false, problems.join(" | ")); continue; }
    const quiet = problems.length;
    const r = await page(IN_THE_PAGE);
    check(`in ${place}, the office is told what is counted: the days as whole numbers, the record never under the run that is under way, the waits`,
      r.quiet?.tally === null && q(r.told?.tally) === q({ forcePush: { days: 7, record: 7 }, waits: { count: 14, median: 125_000, longest: 1_860_000 } }), q([r.quiet, r.told]));
    check("whichever of its posters count hang on its walls, and they and the boards are drawn again once for a change and not for the same again",
      r.hung && r.told.drawings === r.quiet.drawings + 1 && r.again.drawings === r.told.drawings, q({ posters: r.told?.posters, quiet: r.quiet?.drawings, told: r.told?.drawings, again: r.again?.drawings }));
    check("it has words for the line under the boards", r.words.every((line) => typeof line === "string" && line.length > 8) && r.words[0].includes("2 min") && r.words[0].includes("14"), q(r.words));
    check("no texture, material or geometry of the office is made anew when the count changes", r.anew.length === 0, q(r.anew));
    check(`nothing of this threw or was logged as an error in ${place}`, problems.length === quiet, [...new Set(problems.slice(quiet))].join(" | "));
  }
};

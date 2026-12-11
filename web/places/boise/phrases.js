// Every word the office says in Boise that another place would say differently: the place's
// `phrases`. The keys are the ones web/office/words.js lists; the page's own words
// (buttons, the roster, the card) are English everywhere and are not here.
export default {
  // --- over people's heads (web/ui/hud.js) -----------------------------------------------------
  /** What a waiting person's bubble starts with, by the kind of question (`kind` in the feed). */
  ask: { permission: "May I? ", question: "Quick question: ", auth: "Badge! " },
  /** Someone who has finished a turn. */
  done: "Done ✓",
  /** Someone on the way to the lift for good. */
  leaving: "Heading out!",
  /** Someone in error whose agent gives no message. */
  error: "Error",
  /** Said at the coffee machine and at table around midday (web/people/sim.js). */
  lunch: "Lunch!",
  /** Two with nothing to do set off for the table in the Rapids: whoever asks, and whoever was asked (web/people/sim.js). */
  game: { ask: "Ping pong?", yes: "You're on!" },
  /** Said by whoever sits near somebody whose long turn has just ended (web/people/sim.js). */
  cheer: "Heck yeah!",
  /** What is said at the Eddy when they are told to gossip (web/people/sim.js, `rumours`): the plain lines, but for a day with nothing in it. */
  gossip: { nothing: [() => "Quiet on the river today. Too quiet."] },

  // --- toasts (web/ui/hire.js) -----------------------------------------------------------------
  /** After an agent has been sent home. */
  sentHome: (name) => `${name} has headed out.`,

  // --- the roster, of somebody out of sight, or at the table (web/people/sim.js) -------------------
  away: { wc: "Restroom", home: "gone home", lift: "in the elevator", game: "playing ping pong" },

  // --- people on another machine (web/main.js, web/people/sim.js, the call screen) --------------
  /** Where they are: "Remote · studio". Also the heading of the call on the screen. */
  remote: "Remote",
  /** Beside that heading: how many have dialled in. */
  joined: (count) => `${count} on the call`,

  // --- the team boards (web/office/signs.js, textures.js) -----------------------------------------
  /** The four columns, by the state whose people they hold. */
  board: { idle: "Free", working: "Doing", blocked: "May I?", done: "Done" },
  /** The same board before anybody has been heard of, left to right. */
  boardAtFirst: ["To do", "Doing", "May I?", "Done"],

  // --- a meeting room's screen (web/office/signs.js) ---------------------------------------------
  /**
   * The heading and the small print; then, where the screen lists who sits in the room, what is
   * said of a helper who is between two tools, and of those it has no row left for.
   */
  slide: {
    item: "Item 1", kind: "Sync", minutes: "Notes: whoever gets here last", page: "Slide 1 of 47",
    thinking: "thinking", more: (count) => `and ${count} more`,
  },

  // --- under the team boards: how long people waited today (web/office/signs.js) ----------------
  score: {
    line: (median, count, longest) => `Wait for the boss: ${median} · ${count} ${count === 1 ? "ask" : "asks"} today · longest ${longest}`,
    none: "Nobody's had to wait on the boss today",
  },

  // --- the employee of the month (web/office/signs.js) ------------------------------------------
  employee: {
    title: ["Employee", "of the Month"],
    months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    turns: (count) => `${count} ${count === 1 ? "turn finished" : "turns finished"}`,
    prize: "A huckleberry pie is on its way.",
    /** While nobody has finished a turn: the name, the line under it, the small print. */
    nobody: "TBD",
    vacant: "Position currently open",
    apply: "Apply by prompt.",
  },
};

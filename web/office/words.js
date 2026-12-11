// What the office says. Each place has words of its own (`phrases` in its folder: the bubbles,
// the boards, the screens, the certificate); these are the plain ones for whatever a place
// leaves out, so that nothing that speaks ever has to ask whether there is a word for it.
// `office.phrases` is the two together.

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const PLAIN = {
  // over people's heads
  ask: { permission: "May I? ", question: "Question: ", auth: "Sign in! " },
  done: "Done ✓",
  leaving: "Heading home!",
  error: "Error",
  lunch: null, // nothing is said at midday unless the place has a word for it
  // on the way to a game for two: whoever asks, and whoever was asked. Nothing unless the place has words for it
  game: { ask: null, yes: null },
  // when somebody's long turn has ended and whoever sits near them cheers. Nothing unless the place has a word for it
  cheer: null,
  // where somebody can be sent ("Go to…"), in a place that does not name its own (GO in its layout.js)
  go: { coffee: "The coffee machine", window: "A window", printer: "The printer", rest: "Somewhere to sit", game: "The game" },
  // What is said over a cup when they are told to gossip: only what is true of the day's work
  // (sim.js, `rumours`, says what each is handed), but said as it is said over a cup. A line is
  // one way of saying it or a list of ways, of which one is picked; a place may leave a line
  // out by naming it null. `react` is what somebody answers to a line of that name, `replies`
  // what is answered to any, and `caught` what somebody says who stands there and hears
  // themselves talked about. Besides the work there is who sits on what with whom, who is
  // new, who is never here, the weather and the hour, and `small` talk for when all is told.
  gossip: {
    forcePush: [
      (name, days) => (days ? `Has anybody talked to ${name} about that push with force ${days === 1 ? "yesterday" : `${days} days ago`}?` : `Psst. ${name} pushed with force today. With force!`),
      (name, days) => (days ? `${name} pushed with force ${days === 1 ? "yesterday" : `${days} days ago`} and acts as if nothing happened.` : `${name}. Dash dash force. Today. I saw the terminal.`),
    ],
    asks: [
      (name, count) => `${name} has run to the boss ${count} times today. Can't decide a thing alone.`,
      (name, count) => `${count} questions to the boss from ${name}, and it is not even evening.`,
    ],
    again: [
      (name, what, times, minutes) => `${name} ran “${what}” ${times} times in ${minutes} min. As if it would change its mind.`,
      (name, what, times) => `“${what}”, ${times} times. ${name} calls that a strategy.`,
    ],
    waiting: [
      (name, minutes) => `The boss has left ${name} hanging for ${minutes} min. Poor thing.`,
      (name, minutes) => `${name} has been waiting for an answer for ${minutes} min. I would have gone home.`,
    ],
    long: [
      (name, minutes) => `${name} has been at the same thing for ${minutes} min. Genius or lost, nobody knows.`,
      (name, minutes) => `${minutes} min on one thing, ${name}. I'm not saying anything.`,
    ],
    paper: [
      (name, percent) => `${name}'s context is ${percent}% full. Ask them what they did this morning, go on.`,
      (name, percent) => `${percent}% full, ${name}'s context. One more file and it all goes.`,
    ],
    helpers: [(name, count) => `${name} has ${count} helpers in. Must be nice.`, (name, count) => `${count} helpers for ${name}. And who does the work? The helpers.`],
    limit: [(name) => `${name} is out of usage and just sits there now.`],
    error: [(name) => `${name} is stuck on an error and pretends not to be.`],
    idle: [
      (name, minutes) => `${name} has had nothing to do for ${minutes} min and still manages to look busy.`,
      (name, minutes) => `${minutes} min without a thing to do, ${name}. Some people have it good.`,
    ],
    cost: [
      (name, money) => `${name} has cost ${money} today. I'm only saying.`,
      (name, money) => `${money}! In one day! That is ${name} for you.`,
    ],
    turns: [(name, count) => `${name} has finished ${count} turns already. Show-off.`, (name, count) => `${count} turns done, and ${name} lets everybody know.`],
    same: [
      (name, other, project) => `${name} and ${other} are both on ${project}. Guess which one does the work.`,
      (name, other, project) => `Two of them on ${project}, ${name} and ${other}. And it is still not done.`,
    ],
    task: [
      (name, title, minutes) => `${name} says it's “${title}”. For ${minutes} min now.`,
      (name, title) => `“${title}”. That's what ${name} calls it, anyway.`,
    ],
    tool: [(name, tool) => `${name} is in ${tool} again. Always ${tool}.`, (name, tool) => `Have you seen ${name}? ${tool}, ${tool}, ${tool}.`],
    remote: [(name, machine) => `${name} is on ${machine} today. In pyjamas, I bet.`, (name, machine) => `${name} never comes in. “${machine}”, they say.`],
    note: [(name) => `The boss left ${name} a note. A note! On the desk!`, (name) => `There is a note on ${name}'s desk. From the boss. I didn't read it. Much.`],
    fresh: [(name, minutes) => `${name} is new. ${minutes} min here and already has opinions.`, (name, minutes) => `Have you met ${name}? Started ${minutes} min ago.`],
    veteran: [(name, hours) => `${name} has been here for ${hours} hours. Does ${name} ever go home?`, (name, hours) => `${hours} hours, ${name}. Same session. I'd have lost the thread.`],
    cheap: [(name, money) => `${name} has cost ${money} all day. What do they do over there?`, (name, money) => `${money}. That is all ${name} has spent. Suspicious.`],
    absent: [(name) => `Notice who is not here? ${name}. Working. As always.`, (name) => `${name} never comes for coffee. Too good for us.`],
    total: [(money) => `${money} we have cost today, all of us. Worth every cent.`, (money) => `${money} today. Wait till the boss sees that.`],
    crowd: [(idle, working) => `${idle} of us with nothing to do and ${working} at work. Don't tell the boss.`, (idle, working) => `${working} working, ${idle} not. I like these odds.`],
    boss: [(minutes) => `The boss took ${minutes} min to answer somebody today. ${minutes}!`, (minutes) => `${minutes} min for one answer. And we are supposed to be the slow ones.`],
    streak: [(days) => `${days} ${days === 1 ? "day" : "days"} without a push with force. Somebody is due.`, (days) => `${days} ${days === 1 ? "day" : "days"} on the poster. I give it till Friday.`],
    rain: [() => "Raining again. At least we are indoors.", () => "Have you looked outside? Pouring."],
    snow: [() => "It's snowing! Has anybody looked?", () => "Snow. The boss will be late tomorrow."],
    fog: [() => "You can't see a thing out there for fog.", () => "Fog out there. Fits the roadmap."],
    late: [() => "Still here at this hour. All of us. Says a lot.", () => "It's dark out and nobody has gone home."],
    lunch: [() => "Is it lunch yet?", () => "What's for lunch today, does anybody know?"],
    // nothing of the work: said when everything else has been
    small: ["This coffee gets worse every week.", "Who took my mug?", "Nobody refills the beans but me.", "Anyway.", "So. Back to it, I suppose.", "Is the milk still good?", "I should get back. In a minute."],
    nothing: [() => "Quiet day. Suspiciously quiet.", () => "Nothing to tell. Somebody push something."],
    react: {
      forcePush: ["With FORCE?", "And nobody said a word!", "On a branch other people use?"],
      asks: ["The boss must love that.", "I ask once. At most."],
      again: ["And did it pass in the end?", "Hope is a strategy too."],
      waiting: ["The boss is at lunch. As always.", "I'd have left a note."],
      long: ["Should somebody look in?", "I give it ten more."],
      paper: ["That explains the look.", "Compaction is coming."],
      helpers: ["I never get helpers.", "Delegating. It's called delegating."],
      cost: ["Out of whose budget?", "I am a bargain next to that."],
      turns: ["Quantity, yes.", "Some of us think first."],
      idle: ["Shh. Or they give us something to do."],
      same: ["I have a guess.", "Neither, is my guess."],
      remote: ["Must be nice.", "And we stand here like fools."],
      absent: ["Somebody has to.", "Makes the rest of us look bad."],
      total: ["It's only money.", "Not mine, most of it."],
      boss: ["Busy. Supposedly.", "And then it's “yes” anyway."],
      streak: ["Don't look at me.", "My money is on Thursday."],
      lunch: ["It's always the same anyway.", "Ten more minutes."],
      veteran: ["Dedication. Or nobody said stop.", "Somebody should open a window over there."],
    },
    replies: ["No!", "I knew it.", "Typical.", "You didn't hear that from me.", "Really?", "Not so loud.", "Mm-hm.", "Again?", "Go on.", "Well, well.", "I'm saying nothing.", "Who told you?", "Ha!", "It was only a matter of time.", "And then?", "Don't."],
    caught: ["I'm standing right here.", "That is taken out of context.", "I can hear you, you know.", "There were reasons."],
  },
  // under the picture on a postcard (ui/postcard.js)
  postcard: (title) => `Greetings from ${title}`,
  // the roster, of somebody who is out of sight, or at a game
  away: { wc: "WC", home: "gone home", lift: "in the lift", game: "playing" },
  // toasts
  sentHome: (name) => `${name} has gone home.`,
  // people on another machine
  remote: "Remote",
  joined: (count) => `${count} joined`,
  // the team boards
  board: { idle: "Free", working: "Doing", blocked: "Waiting", done: "Done" },
  boardAtFirst: ["To do", "Doing", "Waiting", "Done"],
  // a meeting room's screen: its heading, its small print, what is said of a helper who is between
  // two tools, and of the helpers the screen has no row left for
  slide: { item: "Item 1", kind: "Meeting", minutes: "", page: "", thinking: "thinking", more: (count) => `and ${count} more` },
  // under the team boards: how long people waited today for an answer (the times come as they are written)
  score: {
    line: (median, count, longest) => `You answer in ${median} · ${count} ${count === 1 ? "answer" : "answers"} today · longest wait ${longest}`,
    none: "Nobody has had to wait for you today",
  },
  // the employee of the month
  employee: {
    title: ["Employee", "of the month"],
    months: MONTHS,
    turns: (count) => `${count} ${count === 1 ? "turn finished" : "turns finished"}`,
    prize: "",
    nobody: "N. N.",
    vacant: "Position vacant",
    apply: "",
  },
};

/** A place's phrases over the plain ones: every key of PLAIN is there, the groups key by key. */
export function wordsOf(place) {
  const own = place?.phrases ?? {};
  const words = { ...PLAIN, ...own };
  for (const group of ["ask", "game", "away", "board", "slide", "score", "employee", "go", "gossip"]) words[group] = { ...PLAIN[group], ...own[group] };
  return words;
}

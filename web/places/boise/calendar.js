// What is on in Boise on a given day: the year of an office in Idaho. The furniture of this
// place (builders.js), its grounds (surroundings.js) and what lies on its desks read the answer;
// nothing outside this folder knows what a spud drop is.
import { plus, within } from "../../office/seasons.js";

/** The `n`th `weekday` (0 = Sunday) of a month. */
const nth = (year, month, weekday, n) => {
  const first = new Date(year, month, 1);
  return plus(first, ((weekday - first.getDay() + 7) % 7) + (n - 1) * 7);
};

/** What is on at `date`. `month` (0 to 11) is the one thing every place's calendar says. */
export default function calendar(date) {
  const year = date.getFullYear(), month = date.getMonth(), day = date.getDate();
  const thanksgiving = nth(year, 10, 4, 4); // the fourth Thursday of November
  return {
    month,
    // --- winter ---
    festive: month === 11 || (month === 0 && day <= 6), // lights in the cottonwoods, a wreath on the trailhead
    tree: (month === 10 && date > thanksgiving) || month === 11, // the tree goes up the day after Thanksgiving
    presents: month === 11 && day <= 25, // the gift exchange waits under it
    candy: month === 11 && day <= 25, // a candy cane on every desk somebody has
    // A giant potato hangs in the lobby for the week that ends the year, and comes down at midnight.
    spud: (month === 11 && day >= 26) || (month === 0 && day === 1),
    skis: month === 11 || month <= 2, // the hill above town is open: skis by the coat rack
    snowline: month === 11 || month <= 1 ? 1 : month === 2 || month === 10 ? 0.5 : 0, // how white the foothills are
    // --- spring and summer ---
    green: month >= 2 && month <= 4, // the one season in which the foothills are green
    bikes: month >= 3 && month <= 9, // more of them on the path, and in the lobby
    deck: month >= 3 && month <= 9, // the chairs are out on the deck; in winter it is the heater
    fourth: within(date, new Date(year, 5, 30), new Date(year, 6, 6)), // pennants and pie for the Fourth of July
    // The river is floated from late June, when the water has dropped, to the end of August.
    float: (month === 5 && day >= 24) || month === 6 || month === 7,
    heat: month === 6 || month === 7, // a cooler of something cold by the kitchen counter
    // --- autumn ---
    leaves: month === 9 || (month === 10 && day <= 20), // the cottonwoods turn gold
    halloween: month === 9 && day >= 18, // jack-o'-lanterns
    thanksgiving: within(date, plus(thanksgiving, -4), thanksgiving), // pie on the high table, that week
  };
}

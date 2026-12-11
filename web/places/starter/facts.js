// What is true of this place wherever it is needed. Plain data: the server reads it too (for
// the place's clock and its invented weather), so this file may import nothing, and the server
// has to be started again when it changes.
export default {
  /** The folder's name. It is also what `?place=` in the address and the line in web/places/index.js call it. */
  id: "starter",
  /** As the top bar and the list of places say it. */
  title: "Starter",
  /** Building and floor, as the top bar says it. */
  where: "Somewhere · 1st floor",
  /** To two decimals: this is all a weather service would ever be told. */
  latitude: 51.48,
  longitude: 0,
  /** The place's clock: the sky, the lamps and when people go to lunch follow it. */
  zone: "Europe/London",
  // What the invented weather is made from (server/features/weather.js says how each line is
  // used). One value per month, January first. These are a mild, damp place in the north;
  // web/places/bangkok/facts.js has the tropics.
  climate: {
    mean: [5, 5.5, 7.5, 10, 13, 16, 18, 18, 15.5, 12, 8, 5.5], // °C over day and night
    swing: [3, 3.5, 4, 5, 5, 5, 5, 5, 4.5, 4, 3, 3], // °C from the mean to the afternoon's high
    cloud: [0.7, 0.68, 0.62, 0.58, 0.55, 0.52, 0.5, 0.52, 0.56, 0.64, 0.7, 0.72], // how much of the sky is covered on an ordinary day
    wet: [0.72, 0.75, 0.76, 0.78, 0.78, 0.8, 0.8, 0.79, 0.77, 0.73, 0.72, 0.71], // rain falls when the wave is above this
    showers: [0.2, 0.2, 0.3, 0.4, 0.5, 0.6, 0.6, 0.6, 0.4, 0.3, 0.2, 0.2], // 0 steady rain, 1 short heavy showers late in the day
    fog: [0.2, 0.15, 0.1, 0.05, 0, 0, 0, 0, 0.05, 0.15, 0.2, 0.2], // how many calm mornings start in fog, 0 to 1
  },
};

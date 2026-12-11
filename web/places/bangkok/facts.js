// What is true of this place wherever it is needed. Plain data: the server reads it too.
// The office is drawn after photographs published of one in Ploenchit Tower (layout.js says
// which); its plan is invented.
export default {
  id: "bangkok",
  title: "Bangkok",
  /** Building and floor, as the top bar says it. */
  where: "Ploenchit · 7th floor",
  /** To two decimals: this is all a weather service would ever be told. */
  latitude: 13.74,
  longitude: 100.55,
  zone: "Asia/Bangkok",
  // What the invented weather is made from (server/features/weather.js says how each line is
  // used). One value per month, January first. The tropics, written from what is generally
  // known and not from anybody's records: hot the whole year and hottest in April; dry and
  // clear from November to February; from May to October cloud most days and a downpour late
  // in the afternoon; never snow, never fog.
  climate: {
    dice: 2, // which run of the dice the place has: its showers are its own
    mean: [27, 28.5, 29.5, 30.5, 30, 29.5, 29, 29, 28.5, 28.5, 28, 26.5], // °C over day and night
    swing: [5.5, 5.5, 5, 5, 4.5, 4, 4, 4, 3.5, 4, 4.5, 5.5], // °C from the mean to the afternoon's high
    cloud: [0.2, 0.24, 0.3, 0.4, 0.62, 0.7, 0.72, 0.74, 0.78, 0.66, 0.38, 0.22], // how much of the sky is covered on an ordinary day
    wet: [0.95, 0.93, 0.9, 0.84, 0.72, 0.71, 0.7, 0.69, 0.64, 0.68, 0.86, 0.95], // rain falls when the wave is above this
    showers: [1, 1, 1, 1, 0.9, 0.9, 0.9, 0.9, 0.8, 0.8, 1, 1], // 0 steady rain, 1 short heavy showers late in the day
    fog: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // how many calm mornings start in fog
    lingers: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
};

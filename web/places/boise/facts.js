// What is true of this place wherever it is needed. Plain data: the server reads it too.
// The office itself is invented: nobody's real building stands behind it.
export default {
  id: "boise",
  title: "Boise",
  /** Building and floor, as the top bar says it. */
  where: "Greenbelt · 2nd floor",
  /** To two decimals: this is all a weather service would ever be told. */
  latitude: 43.61,
  longitude: -116.21,
  zone: "America/Boise",
  // What the invented weather is made from (server/features/weather.js says how each line is
  // used). One value per month, January first; a day in between gets a share of both
  // neighbours. High desert at 820 m, written from what is generally known of it and not from
  // anybody's records, so the numbers are rough: hot, dry summers under a clear sky with cool
  // nights; what little rain there is between November and May; winters around freezing with
  // some snow, and in December and January fog and low cloud that sit under an inversion for days.
  climate: {
    dice: 1, // which run of the dice the place has: its lows and showers are its own, not another place's eight hours later
    mean: [-0.5, 2.5, 7, 10.5, 15, 20.5, 25.5, 24.5, 18.5, 11.5, 4.5, -0.5], // °C over day and night
    swing: [5, 6, 7, 8, 8.5, 9, 9.5, 9.5, 9, 8, 6, 5], // °C from the mean to the afternoon's high
    cloud: [0.72, 0.66, 0.6, 0.56, 0.48, 0.3, 0.08, 0.1, 0.22, 0.42, 0.64, 0.72], // how much of the sky is covered on an ordinary day
    wet: [0.76, 0.77, 0.78, 0.79, 0.8, 0.85, 0.92, 0.92, 0.88, 0.82, 0.77, 0.76], // rain or snow falls when the wave is above this
    showers: [0.1, 0.1, 0.3, 0.5, 0.7, 0.9, 1, 1, 0.7, 0.3, 0.1, 0.1], // 0 steady rain, 1 short heavy showers late in the day
    fog: [0.3, 0.14, 0.02, 0, 0, 0, 0, 0, 0, 0.03, 0.14, 0.3], // how many calm mornings start in fog
    lingers: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], // 1: in this month some foggy days never clear; 0: fog is gone by late morning
  },
};

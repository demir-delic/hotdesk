// A still of one spot of the office, looked at from where you say:
//
//   node tools/check/page.mjs tools/check/look.mjs <out.png> <place> <planX> <planY> [distance m] [azimuth°] [polar°] [style] [query]
//
// planX and planY are in the place's plan (its layout.js); azimuth 0 looks from the south, polar
// 0 straight down. `style` is lit, plain or comic; `query` is the rest of the address, by default
// "time=11:00&weather=clear" (the time is the computer's, not the place's). "" for <place> is
// the place Hotdesk opens in.
//
//   HOTDESK_PORT   the demo server to look at (default 4478)
//   CLIP          '{"x":…,"y":…,"width":…,"height":…}' in CSS pixels, to cut the still down to what matters
//   KEEP=1        do not load the page again if it is already on this address
//   WAIT          ms to let the picture settle (default 1500)
//   HEIGHT        metres above the floor to aim at (default 0): for a lamp, a coat rack, a picture on a wall
//
// The office does not let the camera nearer than 6 m: a smaller distance is taken as 6.
//
// The window is 1440 x 900 at two pixels to the point, as on a laptop's screen.
export default async (page, [out, place = "", x = "0", y = "0", distance = "20", azimuth = "20", polar = "45", art = "lit", query = "time=11:00&weather=clear"]) => {
  if (!out) throw new Error("usage: look.mjs <out.png> <place> <planX> <planY> [distance] [azimuth] [polar] [style] [query]");
  await page.size(1440, 900, false, 2);
  const url = `http://127.0.0.1:${process.env.HOTDESK_PORT ?? 4478}/?place=${place}&${query}&art=${art}`;
  if (process.env.KEEP !== "1" || (await page.eval("location.href")) !== url) await page.nav(url, 4000);
  await page.lookAt(+x, +y, +distance, +azimuth, +polar);
  const up = Number(process.env.HEIGHT ?? 0);
  if (up) await page.eval(`(() => { const o = hotdesk; o.controls.target.y += ${up}; o.camera.position.y += ${up}; o.controls.update(); })()`);
  await page.wait(+(process.env.WAIT ?? 1500));
  return { out: await page.shot(out, process.env.CLIP ? JSON.parse(process.env.CLIP) : undefined), logs: page.logs };
};

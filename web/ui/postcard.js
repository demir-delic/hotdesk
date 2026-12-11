// A postcard: the picture of the office as it is on the screen, with the name tags and the
// bubbles on it, a white border round it and a line under it, as a JPEG of a size to send round. main.js makes one when
// everybody has come together for a group photo, or at once when nobody has the time.
//
// The picture is the office's own canvas, copied in the frame in which it was drawn. The tags
// are the page's (`#labels`, ui/hud.js) and are drawn here from where they are and how they
// look: a rounded plate, a dot, and the words in their own fonts and colours. Whatever else of
// the page lies over the office (the top bar, the roster, a card) is not on the card.

const EDGE = 0.035; // the white border, as a share of the picture's shorter side
const FOOT = 2.6; // and the strip under the picture, in borders
const LONG = 2400, QUALITY = 0.88; // the longer side of the picture that is kept, in pixels, and how much of it the JPEG keeps

/** A rounded rectangle as a path. */
function plate(ctx, x, y, w, h, r) {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

const shown = (node) => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== "hidden";
const clear = (colour) => !colour || colour === "transparent" || /,\s*0\)$/.test(colour);

/** Draws an element's own plate (its background and border, with its rounding) where it is on the screen. */
function box(ctx, node) {
  const r = node.getBoundingClientRect(), cs = getComputedStyle(node);
  if (!r.width || !r.height) return;
  plate(ctx, r.left, r.top, r.width, r.height, parseFloat(cs.borderTopLeftRadius) || 0);
  if (!clear(cs.backgroundColor)) {
    ctx.fillStyle = cs.backgroundColor;
    ctx.fill();
  }
  if (parseFloat(cs.borderTopWidth) > 0 && !clear(cs.borderTopColor)) {
    ctx.strokeStyle = cs.borderTopColor;
    ctx.lineWidth = parseFloat(cs.borderTopWidth);
    ctx.stroke();
  }
}

/** Draws the words of an element that holds nothing but words, line by line as the page has broken them, cut off where the element ends. */
function words(ctx, node) {
  const text = node.firstChild;
  if (!text || text.nodeType !== 3 || !node.textContent.trim()) return;
  const cs = getComputedStyle(node), within = node.getBoundingClientRect();
  ctx.save();
  ctx.beginPath();
  ctx.rect(within.left - 1, within.top - 2, within.width + 2, within.height + 4);
  ctx.clip();
  ctx.globalAlpha = Number(cs.opacity) || 1;
  ctx.fillStyle = cs.color;
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  ctx.textBaseline = "middle";
  // one run of letters for each line: a range grows letter by letter, and a new line begins where its rectangle jumps down
  const range = document.createRange(), all = text.data;
  let from = 0, line = null;
  const put = (to) => {
    if (line && to > from) ctx.fillText(all.slice(from, to).trim(), line.left, line.top + line.height / 2);
  };
  for (let i = 0; i < all.length; i++) {
    range.setStart(text, i);
    range.setEnd(text, i + 1);
    const r = range.getClientRects()[0];
    if (!r || !r.width) continue;
    if (line && r.top > line.top + line.height * 0.5) {
      put(i);
      from = i;
      line = null;
    }
    line ??= { left: r.left, top: r.top, height: r.height };
  }
  put(all.length);
  ctx.restore();
}

/** Draws an element and what is in it: plates, dots and words. */
function draw(ctx, node) {
  if (!shown(node)) return;
  box(ctx, node);
  if (!node.children.length) return words(ctx, node);
  for (const child of node.children) draw(ctx, child);
}

/**
 * @param picture the office's canvas, in the frame it has just been drawn in
 * @param labels the element the name tags hang in
 * @param line `{ left, right }`: what stands under the picture
 * @returns a canvas with the postcard on it
 */
export function postcard(picture, labels, line) {
  const scale = picture.width / picture.clientWidth; // the canvas's pixels to one of the page's
  const edge = Math.round(Math.min(picture.width, picture.height) * EDGE), foot = Math.round(edge * FOOT);
  const card = document.createElement("canvas");
  card.width = picture.width + 2 * edge;
  card.height = picture.height + edge + foot;
  const ctx = card.getContext("2d");
  ctx.fillStyle = "#fbfaf6";
  ctx.fillRect(0, 0, card.width, card.height);
  ctx.drawImage(picture, edge, edge);
  // the tags, in the page's own measure, and only where the picture is
  ctx.save();
  ctx.beginPath();
  ctx.rect(edge, edge, picture.width, picture.height);
  ctx.clip();
  const at = picture.getBoundingClientRect();
  ctx.setTransform(scale, 0, 0, scale, edge - at.left * scale, edge - at.top * scale);
  for (const tag of labels?.children ?? []) {
    try {
      draw(ctx, tag);
    } catch { /* a tag that cannot be drawn is left off the card */ }
  }
  ctx.restore();
  ctx.fillStyle = "#2b2d33";
  ctx.textBaseline = "middle";
  const y = picture.height + edge + foot / 2, family = getComputedStyle(document.body).fontFamily;
  ctx.font = `600 ${Math.round(foot * 0.42)}px ${family}`;
  ctx.fillText(line.left ?? "", edge, y);
  ctx.font = `400 ${Math.round(foot * 0.3)}px ${family}`;
  ctx.textAlign = "right";
  ctx.globalAlpha = 0.7;
  ctx.fillText(line.right ?? "", card.width - edge, y);
  return card;
}

/**
 * Hands a canvas to the browser as a picture to keep, under `name`: a JPEG no longer than LONG
 * pixels. (As it is on a screen with two pixels to the point, and as a PNG, a card was more
 * than eight megabytes: nothing to send round.)
 */
export function keep(card, name) {
  let out = card;
  const k = LONG / Math.max(card.width, card.height);
  if (k < 1) {
    out = document.createElement("canvas");
    out.width = Math.round(card.width * k);
    out.height = Math.round(card.height * k);
    const ctx = out.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(card, 0, 0, out.width, out.height);
  }
  out.toBlob((blob) => {
    if (!blob) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  }, "image/jpeg", QUALITY);
}

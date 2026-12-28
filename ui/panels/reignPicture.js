// Draws the page of the whole reign as a picture (D-259). It is made on the player's own device and goes nowhere
// by itself. What stands on it: ../reignCard.js.

import { fit, reignCard, wrap } from "../reignCard.js";
import { armsPicture } from "../parts/arms.js";
import { pictureOf } from "../parts/pictures.js";

const W = 1080, H = 1350, EDGE = 78, LEADING = 1.32;

/** @typedef {{file: File, url: string, alt: string}} Shot */

const load = (src) => new Promise((done, failed) => { const img = new Image(); img.onload = () => done(img); img.onerror = () => failed(new Error(`Can't load ${src.slice(0, 60)}`)); img.src = src; });

/** The page's own colours and letters (ui/theme.css). */
function look() {
  const css = getComputedStyle(document.documentElement), of = (name) => css.getPropertyValue(`--${name}`).trim();
  return { paper: of("parchment-light"), deep: of("parchment-deep"), ink: of("ink"), soft: of("ink-soft"), seal: of("seal"), gold: of("gold"), bronze: of("bronze"), font: of("font-head") };
}

/** Parchment with a double frame. */
function page(g, c) {
  const light = g.createRadialGradient(W / 2, H / 2, 200, W / 2, H / 2, 900);
  light.addColorStop(0, c.paper);
  light.addColorStop(1, c.deep);
  g.fillStyle = light;
  g.fillRect(0, 0, W, H);
  for (const [inset, width, color] of [[26, 8, c.seal], [40, 4, c.gold]]) { g.lineWidth = width; g.strokeStyle = color; g.strokeRect(inset, inset, W - 2 * inset, H - 2 * inset); }
}

/** A line of text in the middle that shrinks rather than runs over. */
function centred(g, c, text, y, size, color, width = W - 2 * EDGE, x = W / 2) {
  g.textAlign = "center";
  g.fillStyle = color;
  const { size: fits } = fit((s) => { g.font = `${s}px ${c.font}`; return g.measureText(text).width > width ? ["", ""] : [text]; }, { most: size, least: 20, height: size * 1.5, leading: 1 });
  g.font = `${fits}px ${c.font}`;
  g.fillText(text, x, y, width);
}

/** The painting, cut to its place with a gold frame. */
function scene(g, c, img, y, height) {
  const w = Math.min(W - 2 * EDGE, height * img.width / img.height), h = w * img.height / img.width, x = (W - w) / 2, top = y + (height - h) / 2;
  g.drawImage(img, x, top, w, h);
  g.lineWidth = 6;
  g.strokeStyle = c.gold;
  g.strokeRect(x, top, w, h);
}

/** The story, with a painted first letter over three lines. */
function story(g, c, text, y, height) {
  const width = W - 2 * EDGE, first = text.slice(0, 1), drop = (s) => s * LEADING * 3 - 4;
  g.textAlign = "left";
  const { size, lines } = fit((s) => { g.font = `${s}px ${c.font}`; return wrap(text.slice(1), (t) => g.measureText(t).width, (n) => width - (n < 3 ? drop(s) : 0)); }, { most: 38, least: 20, height, leading: LEADING });
  const box = drop(size) - 12;
  g.fillStyle = c.seal;
  g.fillRect(EDGE, y + 4, box, box);
  g.lineWidth = 4;
  g.strokeStyle = c.gold;
  g.strokeRect(EDGE, y + 4, box, box);
  g.fillStyle = c.paper;
  g.textAlign = "center";
  g.font = `${box * 0.86}px ${c.font}`;
  g.fillText(first, EDGE + box / 2, y + 4 + box * 0.78);
  g.textAlign = "left";
  g.fillStyle = c.ink;
  g.font = `${size}px ${c.font}`;
  lines.forEach((l, n) => g.fillText(l, EDGE + (n < 3 ? drop(size) : 0), y + size + n * size * LEADING));
}

function facts(g, c, list, y) {
  g.lineWidth = 2;
  g.strokeStyle = c.bronze;
  g.beginPath();
  g.moveTo(EDGE, y);
  g.lineTo(W - EDGE, y);
  g.stroke();
  const room = (W - 2 * EDGE) / list.length;
  list.forEach(([n, what], i) => {
    const x = EDGE + room * (i + 0.5);
    centred(g, c, n, y + 62, 58, c.seal, room - 20, x);
    centred(g, c, what, y + 100, 30, c.soft, room - 20, x);
  });
}

/** @param {import("../chronicle.js").Ctx} ctx @returns {Promise<Shot>} */
export async function drawReign(ctx) {
  const card = reignCard(ctx), c = look(), all = `${card.title}${card.lead}${card.text}`;
  const [arms, painting] = await Promise.all([load(armsPicture(card.realmId, card.color)), load(pictureOf(card.scene)), document.fonts.load(`40px ${c.font}`, all)]);
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H }), g = canvas.getContext("2d");
  page(g, c);
  g.drawImage(arms, (W - 118) / 2, 62, 118, 136);
  centred(g, c, card.title, 262, 66, c.ink);
  centred(g, c, card.lead, 310, 34, c.soft);
  scene(g, c, painting, 336, 420);
  story(g, c, card.text, 784, 350);
  facts(g, c, card.facts, 1150);
  centred(g, c, "Restless Crowns", 1292, 28, c.bronze);
  const blob = await new Promise((done, failed) => canvas.toBlob((b) => (b ? done(b) : failed(new Error("No picture"))), "image/png"));
  const file = new File([blob], card.file, { type: "image/png" });
  return { file, url: URL.createObjectURL(file), alt: `${card.title}. ${card.lead} ${card.text}` };
}

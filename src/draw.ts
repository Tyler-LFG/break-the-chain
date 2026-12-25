import { FINAL, isFinal } from "./chain.ts";
import type { Copy } from "./copy.ts";
import { BLOCK_WIDTH, coinPlace, type Game } from "./game.ts";
import { GAP, HEIGHT, type Body } from "./physics.ts";

const FONT = `"Archivo Variable", "PingFang SC", "Microsoft YaHei", sans-serif`;
type Rgb = [number, number, number];
const PAPER: Rgb = [244, 247, 245];
const MID: Rgb = [126, 178, 168];
const DEEP: Rgb = [5, 56, 50];
const STAGE: Rgb = [11, 110, 99];
const INK = "#12211f";
const ORANGE: Rgb = [255, 138, 87];
const YOURS = "#ffe27a";
/** How much the second branch fades into the background. */
const FADE = 0.45;
/** Width of the bar that shows how close a link is to breaking. */
const BAR = 92;

const mix = (a: Rgb, b: Rgb, t: number): Rgb => a.map((v, i) => v + (b[i]! - v) * t) as Rgb;
const css = (c: Rgb) => `rgb(${c.map(Math.round).join(" ")})`;
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Blocks start out as light as paper, and set like concrete as others pile up on them. */
function tone(depth: number, final: boolean): Rgb {
  const t = final ? 1 : clamp((depth - 1) / (FINAL - 1)) * 0.86;
  return t < 0.5 ? mix(PAPER, MID, t * 2) : mix(MID, DEEP, t * 2 - 1);
}

export function draw(ctx: CanvasRenderingContext2D, game: Game, copy: Copy, hovered: Body | null) {
  const { world, chain } = game;
  const held = world.grab?.body ?? null;
  const attached = [...world.rival, ...world.chain];
  const pulled = new Set(held && attached.includes(held) ? world.above(held) : []);

  for (const strand of world.loose) {
    strand.forEach((body, i) => {
      if (i) link(ctx, strand[i - 1]!.bottom, body.top, 4, css(PAPER));
    });
    for (const body of strand) block(ctx, body, "", PAPER, INK);
  }

  const above = (body: Body) => {
    const branch = world.rival.includes(body) ? world.rival : world.chain;
    return (branch[branch.indexOf(body) - 1] ?? (branch === world.rival ? world.parent : null))?.bottom ?? world.anchor;
  };
  for (const body of attached) {
    const depth = game.depth(body);
    const final = isFinal(chain, body.id);
    const strain = pulled.has(body) && !final ? clamp(body.tension / body.strength) : 0;
    const colour = final ? DEEP : mix(PAPER, DEEP, clamp((depth - 1) / FINAL) * 0.75);
    // Under strain a link gets thinner and turns orange.
    const width = (final ? 11 : 3.5 + depth) * (1 - strain * 0.35);
    const shown = world.rival.includes(body) ? mix(colour, STAGE, FADE) : colour;
    link(ctx, above(body), body.top, width, css(mix(shown, ORANGE, clamp(strain * 1.4 - 0.2))));
  }

  for (const body of attached) {
    const onRival = world.rival.includes(body);
    const found = (onRival ? chain.rival : chain.blocks).find((b) => b.id === body.id);
    const height = found?.height;
    const solid = tone(game.depth(body), isFinal(chain, body.id));
    const fill = onRival ? mix(solid, STAGE, FADE) : solid;
    const dark = fill[0] + fill[1] + fill[2] < 330;
    block(ctx, body, height ? height.toLocaleString("en-US") : "", fill, dark ? "#d9e6e2" : INK);
    // The same payments are on the chain or waiting, and only count there. Here they are outlines.
    if (onRival) found?.payments.forEach((p, i) => outline(ctx, coinPlace(body, i, found.payments.length), p.amount));
  }

  for (const payment of [...chain.blocks.flatMap((b) => b.payments), ...chain.waiting]) {
    const c = game.coins.get(payment.id);
    if (c) coin(ctx, c.x, c.y, payment.amount, payment.yours);
  }

  ctx.fillStyle = "#cfe3de";
  ctx.font = `500 15px ${FONT}`;
  ctx.textAlign = "center";
  if (chain.waiting.length && world.end.x + 40 < game.pool.x) ctx.fillText(copy.waiting, game.pool.x, game.pool.y + 44);

  const named = held ?? hovered;
  if (named && attached.includes(named)) label(ctx, game, copy, named, held === named);
}

function link(ctx: CanvasRenderingContext2D, a: { x: number; y: number }, b: { x: number; y: number }, width: number, colour: string) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const reach = 11; // the ring goes through a hole just inside each block
  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
  ctx.beginPath();
  const half = 9 * clamp(1 - (length - GAP) / 160) + 1;
  ctx.roundRect(-reach, -half, length + reach * 2, half * 2, half);
  ctx.strokeStyle = colour;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

function block(ctx: CanvasRenderingContext2D, body: Body, name: string, fill: Rgb, ink: string) {
  const { top, bottom } = body;
  ctx.save();
  ctx.translate((top.x + bottom.x) / 2, (top.y + bottom.y) / 2);
  ctx.rotate(Math.atan2(bottom.y - top.y, bottom.x - top.x) - Math.PI / 2);

  ctx.fillStyle = "rgb(3 40 36 / 0.28)";
  ctx.beginPath();
  ctx.roundRect(-BLOCK_WIDTH / 2 + 4, -HEIGHT / 2 + 6, BLOCK_WIDTH, HEIGHT, 9);
  ctx.fill();

  // Two holes for the links. Filling with "evenodd" leaves them open, so the ring shows through.
  ctx.fillStyle = css(fill);
  ctx.beginPath();
  ctx.roundRect(-BLOCK_WIDTH / 2, -HEIGHT / 2, BLOCK_WIDTH, HEIGHT, 9);
  for (const y of [-HEIGHT / 2 + 9, HEIGHT / 2 - 9]) {
    ctx.moveTo(8, y);
    ctx.roundRect(-8, y - 4.5, 16, 9, 4.5);
  }
  ctx.fill("evenodd");

  ctx.fillStyle = ink;
  ctx.font = `750 27px ${FONT}`;
  ctx.fontStretch = "condensed";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(name, -BLOCK_WIDTH / 2 + 14, 2);
  ctx.restore();
}

function coin(ctx: CanvasRenderingContext2D, x: number, y: number, amount: number, yours: boolean) {
  ctx.beginPath();
  ctx.arc(x, y, 15, 0, Math.PI * 2);
  ctx.fillStyle = yours ? YOURS : css(ORANGE);
  ctx.fill();
  if (yours) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.fillStyle = "#2b1007";
  ctx.font = `700 15px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`$${amount}`, x, y + 1);
}

function outline(ctx: CanvasRenderingContext2D, at: { x: number; y: number }, amount: number) {
  ctx.beginPath();
  ctx.arc(at.x, at.y, 14, 0, Math.PI * 2);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = `600 15px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`$${amount}`, at.x, at.y + 1);
}

function label(ctx: CanvasRenderingContext2D, game: Game, copy: Copy, body: Body, held: boolean) {
  const { world } = game;
  const { confirmations: depth, final, amount } = game.strain(body);
  const onRival = world.rival.includes(body);
  const words = onRival ? copy.notCounted : final ? copy.final : copy.confirmations(depth);
  const bar = held && !final;
  ctx.font = `650 17px ${FONT}`;
  const width = Math.max(ctx.measureText(words).width, bar ? BAR : 0);

  // Next to the block, on the side where the other branch isn't. Above it if the screen is too narrow for that.
  const forked = onRival || (world.parent !== null && world.chain.indexOf(body) > world.chain.indexOf(world.parent));
  const right = forked && (onRival ? world.side : -world.side) > 0;
  const x = right
    ? Math.max(body.top.x, body.bottom.x) + BLOCK_WIDTH / 2 + 18
    : Math.min(body.top.x, body.bottom.x) - BLOCK_WIDTH / 2 - 18;
  const roomy = (!forked && x > 150) || (right ? x + width < world.end.x + game.room.right : x - width > world.end.x - game.room.left);
  const above = { x: forked ? body.top.x : world.end.x, y: Math.max(26, body.top.y - 44) };
  const at = roomy ? { x, y: (body.top.y + body.bottom.y) / 2 } : above;
  ctx.textAlign = !roomy ? "center" : right ? "left" : "right";
  ctx.textBaseline = "middle";
  if (!roomy) {
    // Here the words lie on top of another block, so they need a background of their own.
    ctx.fillStyle = css(DEEP);
    ctx.beginPath();
    ctx.roundRect(at.x - width / 2 - 10, at.y - (bar ? 23 : 15), width + 20, bar ? 45 : 30, 6);
    ctx.fill();
  }
  ctx.fillStyle = "#f4f7f5";
  ctx.fillText(words, at.x, at.y - (bar ? 9 : 0));
  if (!bar) return;
  const left = !roomy ? at.x - BAR / 2 : right ? at.x : at.x - BAR;
  ctx.fillStyle = "rgb(3 40 36 / 0.45)";
  ctx.fillRect(left, at.y + 9, BAR, 6);
  ctx.fillStyle = css(ORANGE);
  ctx.fillRect(left, at.y + 9, BAR * clamp(amount), 6);
}

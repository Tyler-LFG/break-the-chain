import { useEffect, useRef } from "react";
import type { Copy } from "./copy.ts";
import { draw } from "./draw.ts";
import type { Game } from "./game.ts";
import type { Body } from "./physics.ts";

/** Two branches need this much room. Narrower screens show everything a little smaller. */
const ROOM = 460;

/** The canvas: it feeds pointer movements and time to the game, and draws the result. */
export function Stage({ game, copy }: { game: Game; copy: Copy }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const words = useRef(copy);
  words.current = copy;

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    let frame = 0;
    let zoom = 1;
    let last = performance.now();
    let hovered: Body | null = null;

    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const setCalm = () => (game.world.sway = !calm.matches);
    setCalm();
    calm.addEventListener("change", setCalm);

    const resize = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = canvas;
      const scale = Math.min(devicePixelRatio, 2);
      canvas.width = w * scale;
      canvas.height = h * scale;
      zoom = Math.min(1, w / ROOM);
      ctx.setTransform(scale * zoom, 0, 0, scale * zoom, 0, 0);
      game.layout(w / zoom, h / zoom);
    });
    resize.observe(canvas);

    const paint = (now: number) => {
      game.advance((now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, canvas.clientWidth / zoom, canvas.clientHeight / zoom);
      if (hovered && ![...game.world.chain, ...game.world.rival].includes(hovered)) hovered = null;
      draw(ctx, game, words.current, hovered);
      frame = requestAnimationFrame(paint);
    };
    frame = requestAnimationFrame(paint);

    const at = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      return { x: (e.clientX - box.left) / zoom, y: (e.clientY - box.top) / zoom };
    };
    const down = (e: PointerEvent) => {
      const { x, y } = at(e);
      if (!e.isPrimary || !game.grab(x, y, e.pointerType === "mouse" ? 6 : 16)) return;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = "grabbing";
    };
    const move = (e: PointerEvent) => {
      const { x, y } = at(e);
      if (game.world.grab) return game.drag(x, y);
      hovered = e.pointerType === "mouse" ? (game.world.bodyAt(x, y, 98, 6)?.body ?? null) : null;
      canvas.style.cursor = hovered ? "grab" : "";
    };
    const up = () => {
      game.release();
      canvas.style.cursor = "";
    };
    const leave = () => (hovered = null);
    // Swiping over the canvas scrolls the page, unless the finger is on a block.
    const touch = (e: TouchEvent) => {
      if (game.world.grab) e.preventDefault();
    };
    canvas.addEventListener("touchstart", touch, { passive: false });
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("pointerleave", leave);

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      calm.removeEventListener("change", setCalm);
      canvas.removeEventListener("touchstart", touch);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("pointerleave", leave);
    };
  }, [game]);

  return <canvas ref={ref} aria-hidden="true" />;
}

"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Weather } from "../api/types";
import { prefersReducedMotion } from "../lib/motion";
import { advance, drawScene, sceneFor, type SceneMotion } from "../lib/weatherScene";

interface Props {
  weather: Weather;
  night: boolean;
  facing: "east" | "west";
  /** Moves while the trip is playing; still when paused, or when the viewer prefers less motion. */
  playing: boolean;
}

/** An animated picture of the weather around the truck. The text beside it says the same. */
export function WeatherScene({ weather, night, facing, playing }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const motionRef = useRef<SceneMotion>({ wind: 0, fall: 0, road: 0 });
  const scene = useMemo(() => sceneFor(weather, night), [weather, night]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const motion = motionRef.current;
    const draw = () => drawScene(ctx, canvas.clientWidth, canvas.clientHeight, scene, motion, facing);

    // Reports the size once at the start too, which makes the first drawing.
    const observer = new ResizeObserver(() => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(canvas.clientWidth * ratio);
      canvas.height = Math.round(canvas.clientHeight * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      draw();
    });
    observer.observe(canvas);

    let frame = 0;
    if (playing && !prefersReducedMotion()) {
      let last = performance.now();
      const tick = (now: number) => {
        // After a background tab, carry on from where the picture was.
        advance(motion, scene, Math.min(0.05, Math.max(0, now - last) / 1000), true);
        last = now;
        draw();
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [scene, facing, playing]);

  return <canvas ref={canvasRef} aria-hidden className="block h-32 w-full bg-neutral-200" />;
}

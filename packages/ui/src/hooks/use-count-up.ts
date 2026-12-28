"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * Rolls the displayed number from its current value to `target` with an
 * ease-out curve. Used by the dashboard chart cards so headline figures
 * animate when the dataset or the hovered point changes.
 */
export function useCountUp(target: number, duration = 320) {
  const reducedMotion = Boolean(useReducedMotion());
  const [display, setDisplay] = useState(target);
  const fromRef = useRef(target);

  useEffect(() => {
    const from = fromRef.current;
    if (from === target) return;
    if (reducedMotion) {
      fromRef.current = target;
      return;
    }
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      // The first frame's timestamp can precede `start`, read mid-frame in
      // this effect; below 0 the ease would overshoot away from the target.
      const t = Math.min(1, Math.max(0, (now - start) / duration));
      const value = Math.round(from + (target - from) * easeOutCubic(t));
      fromRef.current = value;
      setDisplay(value);
      if (t < 1) raf = requestAnimationFrame(tick);
      else fromRef.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, reducedMotion]);

  return reducedMotion ? target : display;
}

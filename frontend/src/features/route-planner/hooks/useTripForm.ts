"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PlanResponse } from "../api/types";
import { isCompactLayout } from "../lib/layout";
import { scrollBehavior } from "../lib/motion";

/**
 * The trip form is open until there is a plan, then folded into the trip summary. This owns
 * whether it is open, and where focus goes when it opens and folds.
 */
export function useTripForm(plan: PlanResponse | null) {
  // Stored with the plan being edited, so a new plan folds the form away.
  const [editedPlan, setEditedPlan] = useState<PlanResponse | null>(null);
  const editing = plan !== null && editedPlan === plan;
  const setEditing = (next: boolean) => setEditedPlan(next ? plan : null);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const formRef = useRef<HTMLDivElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const originInput = useRef<HTMLInputElement | null>(null);
  const destinationInput = useRef<HTMLInputElement | null>(null);
  const originRef = useCallback((el: HTMLInputElement | null) => {
    originInput.current = el;
  }, []);
  const destinationRef = useCallback((el: HTMLInputElement | null) => {
    destinationInput.current = el;
  }, []);

  const editPlace = (place: "origin" | "destination") => {
    setEditing(true);
    // The form may only become visible with the next render.
    requestAnimationFrame(() => {
      const input = (place === "origin" ? originInput : destinationInput).current;
      input?.focus();
      input?.select();
    });
  };

  // A new plan folds the form away, and with it the button that was just pressed. Bring the
  // results into view, and move focus to them unless the viewer has moved on to something else.
  useEffect(() => {
    if (!plan) return;
    if (isCompactLayout()) panelRef.current?.scrollIntoView({ block: "start", behavior: scrollBehavior() });
    const focused = document.activeElement;
    if (!focused || focused === document.body || formRef.current?.contains(focused)) {
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [plan]);

  return { open: !plan || editing, editing, setEditing, editPlace, panelRef, formRef, headingRef, originRef, destinationRef };
}

"use client";
import { useLayoutEffect, useRef } from "react";

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** Hands over what was typed or chosen before the page came alive. React would put its own, older value back at the next change. */
export function useTyped<T extends Control>(value: string, take: (typed: string) => void) {
  const field = useRef<T>(null);
  useLayoutEffect(() => {
    if (field.current && field.current.value !== value) take(field.current.value);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, before the first change
  }, []);
  return field;
}

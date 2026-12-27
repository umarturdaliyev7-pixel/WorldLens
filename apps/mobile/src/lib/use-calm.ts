import { useEffect, useState } from "react";
import { AccessibilityInfo } from "react-native";

/** true when the phone is set to show less movement. undefined until that is known. */
export function useCalm(): boolean | undefined {
  const [calm, setCalm] = useState<boolean>();
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then(
      (on) => live && setCalm(on),
      () => live && setCalm(false),
    );
    const listener = AccessibilityInfo.addEventListener("reduceMotionChanged", setCalm);
    return () => {
      live = false;
      listener?.remove();
    };
  }, []);
  return calm;
}

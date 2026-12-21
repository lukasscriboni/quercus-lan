"use client";

import { useEffect } from "react";

export function DisableNumberWheel() {
  useEffect(() => {
    function disableWheelChange(event: WheelEvent) {
      const target = event.target;
      if (target instanceof HTMLInputElement && target.type === "number") {
        target.blur();
      }
    }

    document.addEventListener("wheel", disableWheelChange, { capture: true, passive: true });
    return () => document.removeEventListener("wheel", disableWheelChange, { capture: true });
  }, []);

  return null;
}

"use client";
import { useCallback, useEffect, useRef } from "react";

// Cancels reads on scope change/unmount. Writes deliberately have no abort signal.
export function useScopedFetch(scope: string) {
  const current = useRef({ scope, controller: new AbortController() });
  useEffect(() => {
    const controller = new AbortController();
    current.current = { scope, controller };
    return () => controller.abort();
  }, [scope]);
  return useCallback(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      if ((init?.method ?? "GET").toUpperCase() !== "GET")
        return fetch(input, init);
      const { controller, scope: activeScope } = current.current;
      if (activeScope !== scope || controller.signal.aborted)
        throw new DOMException("Read cancelled", "AbortError");
      const response = await fetch(input, {
        ...init,
        signal: controller.signal,
      });
      if (controller.signal.aborted)
        throw new DOMException("Read cancelled", "AbortError");
      return response;
    },
    [scope],
  );
}

import { useCallback, useRef, useState } from "react";

export function useSubmissionLock() {
  const lockRef = useRef(false);
  const [locked, setLocked] = useState(false);

  const run = useCallback(async <T,>(action: () => Promise<T>): Promise<T | undefined> => {
    if (lockRef.current) return undefined;
    lockRef.current = true;
    setLocked(true);
    try {
      return await action();
    } finally {
      lockRef.current = false;
      setLocked(false);
    }
  }, []);

  return { locked, run };
}

export function createIdempotencyKey(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

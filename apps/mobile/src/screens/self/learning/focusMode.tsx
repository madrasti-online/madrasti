import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const FocusContext = createContext<{ focus: boolean; enter: () => () => void }>({
  focus: false,
  enter: () => () => undefined,
});

export function FocusModeProvider({ children }: { children: React.ReactNode }) {
  const [count, setCount] = useState(0);
  const enter = useCallback(() => {
    setCount((n) => n + 1);
    return () => setCount((n) => Math.max(0, n - 1));
  }, []);
  const value = useMemo(() => ({ focus: count > 0, enter }), [count, enter]);
  return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>;
}

/** Hide the app header and tab bar while a lesson or Quran player is open. */
export function usePlayerFocus(active: boolean) {
  const { enter } = useContext(FocusContext);
  useEffect(() => {
    if (!active) return;
    return enter();
  }, [active, enter]);
}

export function useFocusMode() {
  return useContext(FocusContext).focus;
}

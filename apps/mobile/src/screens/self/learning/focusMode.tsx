import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const FocusContext = createContext<{
  hosted: boolean;
  focus: boolean;
  dock: React.ReactNode;
  setDock: (node: React.ReactNode) => void;
  enter: () => () => void;
}>({
  hosted: false,
  focus: false,
  dock: null,
  setDock: () => undefined,
  enter: () => () => undefined,
});

export function FocusModeProvider({ children }: { children: React.ReactNode }) {
  const [count, setCount] = useState(0);
  const [dock, setDock] = useState<React.ReactNode>(null);
  const enter = useCallback(() => {
    setCount((n) => n + 1);
    return () => setCount((n) => Math.max(0, n - 1));
  }, []);
  const value = useMemo(() => ({ hosted: true, focus: count > 0, dock, setDock, enter }), [count, dock, enter]);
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

export function useFocusDock() {
  return useContext(FocusContext).dock;
}

/** True when a lesson screen can pin its menu to the app shell. */
export function useHasFocusDock() {
  return useContext(FocusContext).hosted;
}

export function useSetFocusDock() {
  return useContext(FocusContext).setDock;
}

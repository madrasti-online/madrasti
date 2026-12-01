// Demo-only sign-in for the parent app preview (no real accounts yet).
const KEY = "madrasti-parent-demo";
export const isSignedIn = () => typeof window !== "undefined" && sessionStorage.getItem(KEY) === "1";
export const signIn = () => sessionStorage.setItem(KEY, "1");
export const signOut = () => sessionStorage.removeItem(KEY);

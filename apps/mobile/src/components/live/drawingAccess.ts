/**
 * Update only `drawing`, the same participant attribute observed by the web
 * whiteboard. LiveKit validates the roomAdmin grant in the issued room token.
 * The app's bearer token and LiveKit API secret are never used here.
 */
export async function setDrawingAccess(
  credentials: { url: string; token: string },
  room: string,
  identity: string,
  allowed: boolean,
) {
  const endpoint = new URL(credentials.url);
  if (!["ws:", "wss:", "http:", "https:"].includes(endpoint.protocol))
    throw new Error("Classroom service unavailable.");
  endpoint.protocol = ["wss:", "https:"].includes(endpoint.protocol)
    ? "https:"
    : "http:";
  endpoint.pathname = `${endpoint.pathname.replace(/\/$/, "")}/twirp/livekit.RoomService/UpdateParticipant`;
  endpoint.search = "";
  endpoint.hash = "";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(endpoint.toString(), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credentials.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        room,
        identity,
        attributes: { drawing: String(allowed) },
      }),
      signal: controller.signal,
      redirect: "error",
    });
    if (!response.ok) throw new Error("Could not change drawing permission.");
  } finally {
    clearTimeout(timer);
  }
}

import { createServerFn } from "@tanstack/react-start";

type Input = { room: string; name: string; role: "admin" | "student"; adminCode?: string };

export const getClassToken = createServerFn({ method: "POST" })
  .inputValidator((d: Input) => {
    const room = String(d.room ?? "")
      .trim()
      .slice(0, 64);
    const name = String(d.name ?? "")
      .trim()
      .slice(0, 48);
    if (!room || !name)
      throw new Error("الاسم ورمز الفصل مطلوبان / Name and class code are required");
    return {
      room,
      name,
      role: d.role === "admin" ? "admin" : "student",
      adminCode: d.adminCode ? String(d.adminCode) : "",
    } as Input;
  })
  .handler(async ({ data }) => {
    const url = process.env["LIVEKIT_URL"];
    const key = process.env["LIVEKIT_API_KEY"];
    const secret = process.env["LIVEKIT_API_SECRET"];
    if (!url || !key || !secret) {
      return {
        ok: false as const,
        error: "LiveKit غير مُعد بعد — LiveKit keys are not configured yet.",
      };
    }
    if (data.role === "admin") {
      const code = process.env["CLASSROOM_ADMIN_CODE"];
      if (!code || data.adminCode !== code)
        return { ok: false as const, error: "رمز المعلم غير صحيح / Wrong teacher code" };
    }
    const { AccessToken } = await import("livekit-server-sdk");
    const identity = `${data.role}-${data.name}-${crypto.randomUUID().slice(0, 6)}`;
    const at = new AccessToken(key, secret, {
      identity,
      name: data.name,
      metadata: JSON.stringify({ role: data.role }),
      ttl: "4h",
    });
    at.addGrant({
      room: data.room,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
      roomAdmin: data.role === "admin",
    });
    return { ok: true as const, token: await at.toJwt(), url, identity };
  });

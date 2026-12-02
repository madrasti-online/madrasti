import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  canModerate,
  parseState,
  publishSources,
  isTeacher,
  drawingAllowed,
} from "@/components/classroom/policy";

const input = z.object({
  token: z.string().min(1),
  room: z.string().min(1).max(64),
  action: z.enum([
    "init",
    "state",
    "sync-student",
    "mute-all",
    "cameras-off",
    "microphones",
    "cameras",
    "screen-share",
    "allow-talk",
    "mute",
    "camera-off",
    "invite-camera",
    "student-controls",
    "remove",
    "end",
    "record-start",
    "record-stop",
  ]),
  identity: z.string().optional(),
  enabled: z.boolean().optional(),
  template: z.enum(["english", "arabic", "quran"]).optional(),
  lang: z.enum(["en", "ar"]).optional(),
  allowDraw: z.boolean().optional(),
  allowDownload: z.boolean().optional(),
  microphone: z.boolean().optional(),
  camera: z.boolean().optional(),
  drawing: z.boolean().optional(),
});
export const controlClass = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => input.parse(data))
  .handler(async ({ data }) => {
    const url = process.env["LIVEKIT_URL"];
    const key = process.env["LIVEKIT_API_KEY"];
    const secret = process.env["LIVEKIT_API_SECRET"];
    if (!url || !key || !secret) throw new Error("LiveKit is not configured.");
    const sdk = await import("livekit-server-sdk");
    let claims;
    try {
      claims = await new sdk.TokenVerifier(key, secret).verify(data.token);
    } catch {
      throw new Error("Class session expired. Please rejoin.");
    }
    const roomName = claims.video?.room || data.room;
    if (!canModerate(claims, roomName))
      throw new Error("Only the teacher can control this class.");
    const host = url.replace(/^wss:/, "https:").replace(/^ws:/, "http:");
    const service = new sdk.RoomServiceClient(host, key, secret);
    // Confirm the teacher is still present: removed participants cannot keep moderating with an old token.
    // getParticipant is the source of truth that the class is live — listRooms can lag right after join
    // and used to throw a misleading "Class has ended." while the session was still connected.
    let teacher;
    try {
      teacher = await service.getParticipant(roomName, claims.sub ?? "");
    } catch {
      if (data.action === "end") return { ok: true, state: parseState("") };
      throw new Error("You are no longer in this class. Please rejoin.");
    }
    if (!isTeacher(teacher.metadata)) throw new Error("Teacher access required.");
    const rooms = await service.listRooms([roomName]);
    let current = rooms[0];
    if (!current) {
      const all = await service.listRooms();
      current = all.find((r) => r.name === roomName);
    }
    const state = parseState(current?.metadata);
    if (!state.startedAt) {
      state.startedAt = current?.creationTime
        ? Number(current.creationTime) * 1000
        : Date.now();
    }
    const targets = (await service.listParticipants(roomName)).filter(
      (p) => !isTeacher(p.metadata) && (!data.identity || p.identity === data.identity),
    );
    const permissions = async (
      p: typeof teacher,
      mic: boolean,
      cam: boolean,
      screen: boolean,
      drawing: boolean,
    ) => {
      await service.updateParticipant(roomName, p.identity, {
        permission: {
          canPublish: true,
          canSubscribe: true,
          canPublishData: true,
          canUpdateMetadata: false,
          canPublishSources: publishSources(mic, cam, screen),
        },
        attributes: {
          microphones: String(mic),
          cameras: String(cam),
          screenShare: String(screen),
          drawing: String(drawing),
        },
      });
    };
    const recording = async (start: boolean) => {
      const egress = new sdk.EgressClient(host, key, secret);
      const active = await egress.listEgress({ roomName: roomName, active: true });
      if (!start) {
        for (const rec of active) await egress.stopEgress(rec.egressId);
        return;
      }
      if (active.length) return;
      const bucket = process.env["RECORDING_S3_BUCKET"];
      const disk = process.env["RECORDING_PREFIX"];
      if (!bucket && !disk) {
        // Storage not configured — keep the header "Not recording" state, no error banner.
        state.recordingWanted = false;
        delete state.recordingError;
        return;
      }
      const filepath = `${disk || "classes"}/${encodeURIComponent(roomName)}-${Date.now()}.mp4`;
      const output = new sdk.EncodedFileOutput({ fileType: sdk.EncodedFileType.MP4, filepath });
      if (bucket) {
        const accessKey = process.env["RECORDING_S3_ACCESS_KEY"];
        const storageSecret = process.env["RECORDING_S3_SECRET"];
        if (!accessKey || !storageSecret) {
          state.recordingWanted = false;
          delete state.recordingError;
          return;
        }
        output.output = {
          case: "s3",
          value: new sdk.S3Upload({
            bucket,
            accessKey,
            secret: storageSecret,
            region: process.env["RECORDING_S3_REGION"] || "us-east-1",
            endpoint: process.env["RECORDING_S3_ENDPOINT"] || "",
            forcePathStyle: true,
          }),
        };
      }
      await egress.startRoomCompositeEgress(roomName, output, { layout: "grid" });
      delete state.recordingError;
    };
    try {
      switch (data.action) {
        case "init":
          if (state.recordingWanted) await recording(true);
          break;
        case "state":
          if (data.template) state.template = data.template;
          if (data.lang) state.lang = data.lang;
          if (data.allowDownload !== undefined) state.allowDownload = data.allowDownload;
          if (data.allowDraw !== undefined) {
            state.allowDraw = data.allowDraw;
            for (const p of targets)
              await permissions(
                p,
                p.attributes["microphones"] !== "false",
                p.attributes["cameras"] !== "false",
                p.attributes["screenShare"] !== "false",
                state.allowDraw,
              );
          }
          break;
        case "sync-student": {
          const p = targets[0];
          if (p)
            await permissions(
              p,
              state.microphones,
              state.cameras,
              state.screenShare,
              state.allowDraw,
            );
          break;
        }
        case "mute-all":
        case "microphones": {
          state.microphones = data.action === "mute-all" ? false : Boolean(data.enabled);
          for (const p of targets) {
            await permissions(
              p,
              state.microphones,
              state.cameras,
              state.screenShare,
              drawingAllowed(p.attributes, state.allowDraw),
            );
            if (!state.microphones)
              for (const track of p.tracks)
                if (track.source === sdk.TrackSource.MICROPHONE)
                  await service.mutePublishedTrack(roomName, p.identity, track.sid, true);
          }
          break;
        }
        case "cameras-off":
        case "cameras": {
          state.cameras = data.action === "cameras-off" ? false : Boolean(data.enabled);
          for (const p of targets) {
            await permissions(
              p,
              state.microphones,
              state.cameras,
              state.screenShare,
              drawingAllowed(p.attributes, state.allowDraw),
            );
            if (!state.cameras)
              for (const pTrack of p.tracks)
                if (pTrack.source === sdk.TrackSource.CAMERA)
                  await service.mutePublishedTrack(roomName, p.identity, pTrack.sid, true);
          }
          break;
        }
        case "screen-share": {
          state.screenShare = Boolean(data.enabled);
          for (const p of targets) {
            await permissions(
              p,
              state.microphones,
              state.cameras,
              state.screenShare,
              drawingAllowed(p.attributes, state.allowDraw),
            );
            if (!state.screenShare)
              for (const track of p.tracks)
                if (
                  track.source === sdk.TrackSource.SCREEN_SHARE ||
                  track.source === sdk.TrackSource.SCREEN_SHARE_AUDIO
                )
                  await service.mutePublishedTrack(roomName, p.identity, track.sid, true);
          }
          break;
        }
        case "allow-talk":
        case "mute":
        case "camera-off":
        case "invite-camera": {
          if (!data.identity) throw new Error("Choose a participant.");
          const p = targets[0];
          if (!p) throw new Error("Student is no longer in the class.");
          const mic =
            data.action === "allow-talk"
              ? true
              : data.action === "mute"
                ? false
                : p.attributes["microphones"] !== "false";
          const cam =
            data.action === "invite-camera"
              ? true
              : data.action === "camera-off"
                ? false
                : p.attributes["cameras"] !== "false";
          await permissions(
            p,
            mic,
            cam,
            p.attributes["screenShare"] !== "false",
            drawingAllowed(p.attributes, state.allowDraw),
          );
          for (const track of p.tracks)
            if (
              (data.action === "mute" && track.source === sdk.TrackSource.MICROPHONE) ||
              (data.action === "camera-off" && track.source === sdk.TrackSource.CAMERA)
            )
              await service.mutePublishedTrack(roomName, p.identity, track.sid, true);
          break;
        }
        case "student-controls": {
          if (!data.identity) throw new Error("Choose a participant.");
          const p = targets[0];
          if (!p) throw new Error("Student is no longer in the class.");
          const mic = data.microphone ?? p.attributes["microphones"] !== "false";
          const cam = data.camera ?? p.attributes["cameras"] !== "false";
          const draw = data.drawing ?? drawingAllowed(p.attributes, state.allowDraw);
          await permissions(p, mic, cam, p.attributes["screenShare"] !== "false", draw);
          for (const track of p.tracks)
            if (
              (!mic && track.source === sdk.TrackSource.MICROPHONE) ||
              (!cam && track.source === sdk.TrackSource.CAMERA)
            )
              await service.mutePublishedTrack(roomName, p.identity, track.sid, true);
          break;
        }
        case "remove":
          if (!data.identity || !targets.length) throw new Error("Choose a student.");
          await service.removeParticipant(roomName, data.identity, {
            revokeTokenTs: BigInt(Math.floor(Date.now() / 1000)),
          });
          break;
        case "record-start":
          state.recordingWanted = true;
          await recording(true);
          break;
        case "record-stop":
          state.recordingWanted = false;
          await recording(false);
          delete state.recordingError;
          break;
        case "end":
          await recording(false);
          await service.deleteRoom(roomName);
          return { ok: true, state };
      }
    } catch (error) {
      if (data.action === "init" || data.action === "record-start") {
        state.recordingWanted = false;
        delete state.recordingError;
      } else throw new Error("Room action failed. Please retry.");
    }
    try {
      await service.updateRoomMetadata(roomName, JSON.stringify(state));
    } catch {
      // Room is live (teacher present) but metadata write can race right after join — don't scare the teacher.
      if (data.action !== "init") throw new Error("Room action failed. Please retry.");
    }
    return { ok: true, state };
  });

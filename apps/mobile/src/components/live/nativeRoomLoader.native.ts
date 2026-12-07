import { NativeModules } from "react-native";
import { lazyMediaRoom } from "./mediaBootstrap";

/* eslint-disable @typescript-eslint/no-require-imports -- both imports must wait until the native WebRTC check passes */
export const loadMediaRoom = lazyMediaRoom(
  // Expo Go and stale installed binaries lack this module. Importing the SDK
  // itself touches WebRTC; only do so on explicit join and after this guard.
  () => Boolean(NativeModules.LKRNWebRTCModule),
  () => {
    const sdk =
      require("@livekit/react-native") as typeof import("@livekit/react-native");
    sdk.registerGlobals();
  },
  () =>
    (require("./ClassroomMediaRoom") as typeof import("./ClassroomMediaRoom"))
      .ClassroomMediaRoom,
);

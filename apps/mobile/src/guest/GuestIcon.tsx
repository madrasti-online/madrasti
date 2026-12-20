import React, { memo, useMemo } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { SvgXml } from "react-native-svg";

import { ICON_DATA } from "../components/icons/iconData";

/** Inner SVG from zip4 `madrasti-guest.js` IC, plus the shared book / money / user paths. */
const GUEST_ICON = {
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  gspark: '<path d="M10 3l1.8 5.2L17 10l-5.2 1.8L10 17l-1.8-5.2L3 10l5.2-1.8z"/><path d="M18 14v5M15.5 16.5h5"/>',
  pin: '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.800 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>',
  qr: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2"/>',
  lang: '<path d="M4 6h9M8.500 4v2M6 6c.5 3 2.500 5.500 5.500 7M11 6c-.5 3-3 6-6.500 7.500"/><path d="m12 20 4-9 4 9M13.500 17h5"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  filter: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  school: '<path d="M3 21V10l9-6 9 6v11"/><path d="M9 21v-6h6v6M3 21h18"/>',
  book: ICON_DATA.book,
  money: ICON_DATA.money,
  user: ICON_DATA.user,
} as const;

export type GuestIconName = keyof typeof GUEST_ICON;

type Props = {
  name: GuestIconName;
  size?: number;
  color: string;
  strokeWidth?: number;
  flip?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Zip guest icons: stroke currentColor, fill none, round caps (guest CSS). */
export const GuestIcon = memo(function GuestIcon({
  name,
  size = 18,
  color,
  strokeWidth = 1.9,
  flip = false,
  style,
}: Props) {
  const xml = useMemo(
    () =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${GUEST_ICON[name]}</svg>`,
    [name, size, color, strokeWidth],
  );
  return <SvgXml xml={xml} width={size} height={size} style={[flip && { transform: [{ scaleX: -1 }] }, style]} />;
});

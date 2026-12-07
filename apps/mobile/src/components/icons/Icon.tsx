import React, { memo, useMemo } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { SvgXml } from "react-native-svg";

import { ICON_DATA, type IconName } from "./iconData";

export type { IconName };

type Props = {
  name: IconName;
  /** CSS size of the svg box (the design uses 15, 16, 18, 20, 24, 27...). */
  size?: number;
  color: string;
  /** stroke-width; the design uses 1.8, 1.9 or 2 depending on the component. */
  strokeWidth?: number;
  /** Onboarding icons use round caps/joins. */
  round?: boolean;
  /** Mirror horizontally (prev/next icons in RTL). */
  flip?: boolean;
  style?: StyleProp<ViewStyle>;
};

/**
 * The design's own icon set (copied from the zip's madrasti.js), drawn with the same
 * `stroke: currentColor; fill: none; stroke-width: 1.9` rules as its CSS.
 */
export const Icon = memo(function Icon({
  name,
  size = 18,
  color,
  strokeWidth = 1.9,
  round = false,
  flip = false,
  style,
}: Props) {
  const xml = useMemo(
    () =>
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="${strokeWidth}"${
        round ? ' stroke-linecap="round" stroke-linejoin="round"' : ""
      }>${ICON_DATA[name]}</svg>`,
    [name, size, color, strokeWidth, round],
  );
  return <SvgXml xml={xml} width={size} height={size} style={[flip && { transform: [{ scaleX: -1 }] }, style]} />;
});

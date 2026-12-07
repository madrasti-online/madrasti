import React, { useId, useState } from "react";
import { I18nManager, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Svg, {
  Circle,
  Defs,
  LinearGradient as SvgLinear,
  Mask,
  Pattern,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";

import { heroGradient, type AppRole } from "../theme/colors";
import { useTheme } from "../theme/ThemeContext";

type Props = {
  role: AppRole;
  privateTutor?: boolean;
  /** Override with a flat colour (student "clean" style etc.). */
  flat?: string;
  rtl?: boolean;
  /** No dotted pattern / ring (used for small swatches such as the role dot). */
  plain?: boolean;
};

/**
 * Exact port of the design's `.hero` backdrop:
 *   background: radial-gradient(120% 140% at 100% 0%, glow 0%, transparent 55%),
 *               linear-gradient(140deg, from, to);
 *   :before  dotted pattern (14px, white 14%) masked by linear-gradient(120deg, transparent 40%, black)
 *   :after   180px ring, 28px border, white 7%, right -70 / bottom -90
 */
export function HeroBackdrop({ role, privateTutor = false, flat, rtl, plain = false }: Props) {
  const { resolved } = useTheme();
  // Unique SVG ids per instance: several heroes/headers on one page would otherwise share gradients.
  const uid = `hb${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [size, setSize] = useState({ w: 0, h: 0 });
  const g = heroGradient(role, privateTutor, resolved);
  const isRtl = rtl ?? I18nManager.isRTL;

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== size.w || height !== size.h) setSize({ w: width, h: height });
  };

  const { w, h } = size;
  // CSS linear-gradient angle -> gradient line through the centre, length |w sin a| + |h cos a|.
  const line = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    const dx = Math.sin(a);
    const dy = -Math.cos(a);
    const len = Math.abs(w * dx) + Math.abs(h * dy);
    const cx = w / 2;
    const cy = h / 2;
    return {
      x1: cx - (dx * len) / 2,
      y1: cy - (dy * len) / 2,
      x2: cx + (dx * len) / 2,
      y2: cy + (dy * len) / 2,
    };
  };
  const base = line(140);
  const maskLine = line(120);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={onLayout}>
      {w > 0 ? (
        <Svg width={w} height={h}>
          <Defs>
            <SvgLinear id={`${uid}-hbase`} gradientUnits="userSpaceOnUse" {...base}>
              <Stop offset="0" stopColor={flat ?? g.from} />
              <Stop offset="1" stopColor={flat ?? g.to} />
            </SvgLinear>
            <RadialGradient
              id={`${uid}-hglow`}
              gradientUnits="userSpaceOnUse"
              cx={isRtl ? 0 : w}
              cy={0}
              rx={w * 1.2}
              ry={h * 1.4}
            >
              <Stop offset="0" stopColor={g.glow} stopOpacity={1} />
              <Stop offset={g.glowEnd / 100} stopColor={g.glow} stopOpacity={0} />
            </RadialGradient>
            <SvgLinear id={`${uid}-hmaskg`} gradientUnits="userSpaceOnUse" {...maskLine}>
              <Stop offset="0.4" stopColor="#000" />
              <Stop offset="1" stopColor="#fff" />
            </SvgLinear>
            <Mask id={`${uid}-hmask`} x="0" y="0" width={w} height={h}>
              <Rect x="0" y="0" width={w} height={h} fill={`url(#${uid}-hmaskg)`} />
            </Mask>
            <Pattern id={`${uid}-hdots`} width="14" height="14" patternUnits="userSpaceOnUse">
              <Circle cx="0.7" cy="0.7" r="0.7" fill="#fff" fillOpacity={0.14} />
            </Pattern>
          </Defs>
          <Rect x="0" y="0" width={w} height={h} fill={`url(#${uid}-hbase)`} />
          {flat ? null : <Rect x="0" y="0" width={w} height={h} fill={`url(#${uid}-hglow)`} />}
          {plain ? null : <Rect x="0" y="0" width={w} height={h} fill={`url(#${uid}-hdots)`} mask={`url(#${uid}-hmask)`} />}
          {plain ? null : (
            <Circle
              cx={isRtl ? -70 + 90 : w + 70 - 90}
              cy={h}
              r={76}
              stroke="#fff"
              strokeOpacity={0.07}
              strokeWidth={28}
              fill="none"
            />
          )}
        </Svg>
      ) : null}
    </View>
  );
}

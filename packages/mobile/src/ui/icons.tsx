import { View, type StyleProp, type ViewStyle } from 'react-native';
import { colors } from '@/theme';

type IconProps = {
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
};

/** Minimal vector-free icons so we don't depend on @expo/vector-icons being linked. */
export function IconAlbums({ size = 22, color = colors.muted, style }: IconProps) {
  const cell = Math.round(size * 0.36);
  const gap = Math.max(2, Math.round(size * 0.12));
  const positions = [
    { top: 0, left: 0 },
    { top: 0, left: cell + gap },
    { top: cell + gap, left: 0 },
    { top: cell + gap, left: cell + gap },
  ];
  return (
    <View style={[{ width: size, height: size }, style]}>
      {positions.map((pos, i) => (
        <View
          key={i}
          style={{
            position: 'absolute',
            ...pos,
            width: cell,
            height: cell,
            borderRadius: 2,
            backgroundColor: color,
          }}
        />
      ))}
    </View>
  );
}

export function IconUpload({ size = 22, color = colors.muted, style }: IconProps) {
  const stemW = Math.max(2, Math.round(size * 0.12));
  const arrow = size * 0.32;
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }, style]}>
      <View
        style={{
          width: 0,
          height: 0,
          borderLeftWidth: arrow * 0.7,
          borderRightWidth: arrow * 0.7,
          borderBottomWidth: arrow,
          borderLeftColor: 'transparent',
          borderRightColor: 'transparent',
          borderBottomColor: color,
          marginBottom: -1,
        }}
      />
      <View style={{ width: stemW, height: size * 0.42, backgroundColor: color, borderRadius: 1 }} />
      <View
        style={{
          width: size * 0.72,
          height: stemW,
          backgroundColor: color,
          borderRadius: 1,
          marginTop: size * 0.08,
        }}
      />
    </View>
  );
}

export function IconSettings({ size = 22, color = colors.muted, style }: IconProps) {
  const outer = size * 0.86;
  const inner = size * 0.34;
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <View
        style={{
          width: outer,
          height: outer,
          borderRadius: outer / 2,
          borderWidth: Math.max(2, Math.round(size * 0.12)),
          borderColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View
          style={{
            width: inner,
            height: inner,
            borderRadius: inner / 2,
            backgroundColor: color,
          }}
        />
      </View>
    </View>
  );
}

export function IconInfo({ size = 22, color = colors.text, style }: IconProps) {
  const r = size * 0.86;
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <View
        style={{
          width: r,
          height: r,
          borderRadius: r / 2,
          borderWidth: Math.max(2, Math.round(size * 0.1)),
          borderColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View style={{ width: Math.max(2, size * 0.1), height: size * 0.12, backgroundColor: color, marginBottom: 2 }} />
        <View style={{ width: Math.max(2, size * 0.1), height: size * 0.28, backgroundColor: color }} />
      </View>
    </View>
  );
}

export function IconPause({ size = 22, color = colors.text, style }: IconProps) {
  const barW = Math.max(2, Math.round(size * 0.18));
  const barH = size * 0.55;
  const gap = Math.max(2, Math.round(size * 0.14));
  return (
    <View
      style={[
        { width: size, height: size, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap },
        style,
      ]}
    >
      <View style={{ width: barW, height: barH, borderRadius: 1, backgroundColor: color }} />
      <View style={{ width: barW, height: barH, borderRadius: 1, backgroundColor: color }} />
    </View>
  );
}

export function IconPlay({ size = 22, color = colors.text, style }: IconProps) {
  const w = size * 0.42;
  const h = size * 0.5;
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <View
        style={{
          width: 0,
          height: 0,
          marginLeft: size * 0.06,
          borderTopWidth: h / 2,
          borderBottomWidth: h / 2,
          borderLeftWidth: w,
          borderTopColor: 'transparent',
          borderBottomColor: 'transparent',
          borderLeftColor: color,
        }}
      />
    </View>
  );
}

export function IconRetry({ size = 22, color = colors.text, style }: IconProps) {
  const r = size * 0.72;
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <View
        style={{
          width: r,
          height: r,
          borderRadius: r / 2,
          borderWidth: Math.max(2, Math.round(size * 0.1)),
          borderColor: color,
          borderTopColor: 'transparent',
          transform: [{ rotate: '-45deg' }],
        }}
      />
      <View
        style={{
          position: 'absolute',
          top: size * 0.12,
          right: size * 0.18,
          width: 0,
          height: 0,
          borderLeftWidth: size * 0.14,
          borderRightWidth: size * 0.14,
          borderBottomWidth: size * 0.18,
          borderLeftColor: 'transparent',
          borderRightColor: 'transparent',
          borderBottomColor: color,
          transform: [{ rotate: '35deg' }],
        }}
      />
    </View>
  );
}

export function IconClose({ size = 22, color = colors.text, style }: IconProps) {
  const thickness = Math.max(2, Math.round(size * 0.1));
  const len = size * 0.55;
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <View
        style={{
          position: 'absolute',
          width: len,
          height: thickness,
          backgroundColor: color,
          borderRadius: 1,
          transform: [{ rotate: '45deg' }],
        }}
      />
      <View
        style={{
          position: 'absolute',
          width: len,
          height: thickness,
          backgroundColor: color,
          borderRadius: 1,
          transform: [{ rotate: '-45deg' }],
        }}
      />
    </View>
  );
}

export function IconCheck({ size = 22, color = colors.success, style }: IconProps) {
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <View
        style={{
          width: size * 0.42,
          height: size * 0.22,
          borderLeftWidth: Math.max(2, Math.round(size * 0.1)),
          borderBottomWidth: Math.max(2, Math.round(size * 0.1)),
          borderColor: color,
          transform: [{ rotate: '-45deg' }, { translateY: -size * 0.04 }],
        }}
      />
    </View>
  );
}

/** Portrait device outline; filled bar means orientation is locked. */
export function IconOrientationLock({
  size = 22,
  color = colors.text,
  locked = false,
  style,
}: IconProps & { locked?: boolean }) {
  const w = size * 0.42;
  const h = size * 0.68;
  const r = Math.max(2, Math.round(size * 0.08));
  return (
    <View style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <View
        style={{
          width: w,
          height: h,
          borderRadius: r,
          borderWidth: Math.max(2, Math.round(size * 0.09)),
          borderColor: color,
          alignItems: 'center',
          justifyContent: 'flex-end',
          paddingBottom: size * 0.08,
          backgroundColor: locked ? 'rgba(255,255,255,0.12)' : 'transparent',
        }}
      >
        <View
          style={{
            width: size * 0.12,
            height: size * 0.12,
            borderRadius: size * 0.06,
            backgroundColor: color,
          }}
        />
      </View>
      {locked ? (
        <View
          style={{
            position: 'absolute',
            top: size * 0.08,
            right: size * 0.14,
            width: size * 0.28,
            height: size * 0.22,
            borderTopLeftRadius: size * 0.1,
            borderTopRightRadius: size * 0.1,
            borderWidth: Math.max(2, Math.round(size * 0.08)),
            borderBottomWidth: 0,
            borderColor: color,
          }}
        />
      ) : null}
    </View>
  );
}

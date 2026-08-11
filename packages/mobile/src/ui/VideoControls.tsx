import { useEffect, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  clamp,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { IconPause, IconPlay } from '@/ui/icons';
import { colors } from '@/theme';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

type ScrubberProps = {
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
  /** Compact landscape bar without the play row. */
  compact?: boolean;
};

/** Draggable progress track with current / duration labels. */
export function VideoScrubber({ currentTime, duration, onSeek, compact }: ScrubberProps) {
  const [trackW, setTrackW] = useState(0);
  const [scrubLabel, setScrubLabel] = useState<number | null>(null);
  const scrubbing = useSharedValue(0);
  const scrubRatio = useSharedValue(0);
  const liveRatioSV = useSharedValue(0);
  const widthSV = useSharedValue(0);

  useEffect(() => {
    liveRatioSV.value = duration > 0 ? clamp(currentTime / duration, 0, 1) : 0;
  }, [currentTime, duration, liveRatioSV]);

  const shownTime = scrubLabel ?? currentTime;

  const commitSeek = (ratio: number) => {
    if (duration <= 0) return;
    onSeek(ratio * duration);
    setScrubLabel(null);
  };

  const updateScrubLabel = (ratio: number) => {
    if (duration <= 0) return;
    setScrubLabel(ratio * duration);
  };

  const clearScrubLabel = () => setScrubLabel(null);

  const pan = Gesture.Pan()
    .enabled(duration > 0 && trackW > 0)
    .minDistance(3)
    .onBegin((e) => {
      const w = widthSV.value;
      if (w <= 0) return;
      scrubbing.value = 1;
      const ratio = clamp(e.x / w, 0, 1);
      scrubRatio.value = ratio;
      runOnJS(updateScrubLabel)(ratio);
    })
    .onUpdate((e) => {
      const w = widthSV.value;
      if (w <= 0) return;
      const ratio = clamp(e.x / w, 0, 1);
      scrubRatio.value = ratio;
      runOnJS(updateScrubLabel)(ratio);
    })
    .onFinalize(() => {
      if (scrubbing.value === 0) return;
      const ratio = scrubRatio.value;
      scrubbing.value = 0;
      runOnJS(commitSeek)(ratio);
    });

  const tap = Gesture.Tap()
    .enabled(duration > 0 && trackW > 0)
    .onEnd((e, success) => {
      if (!success) return;
      const w = widthSV.value;
      if (w <= 0) return;
      const ratio = clamp(e.x / w, 0, 1);
      runOnJS(commitSeek)(ratio);
      runOnJS(clearScrubLabel)();
    });

  const composed = Gesture.Exclusive(pan, tap);

  const fillStyle = useAnimatedStyle(() => {
    const ratio = scrubbing.value ? scrubRatio.value : liveRatioSV.value;
    return { width: ratio * widthSV.value };
  });

  const thumbStyle = useAnimatedStyle(() => {
    const ratio = scrubbing.value ? scrubRatio.value : liveRatioSV.value;
    return {
      transform: [{ translateX: Math.max(0, ratio * widthSV.value - 7) }],
    };
  });

  const onTrackLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    setTrackW(w);
    widthSV.value = w;
  };

  return (
    <View style={[styles.scrubberRow, compact && styles.scrubberRowCompact]}>
      <Text style={styles.time}>{formatTime(shownTime)}</Text>
      <GestureDetector gesture={composed}>
        <View style={styles.trackHit} onLayout={onTrackLayout}>
          <View style={styles.track}>
            <Animated.View style={[styles.fill, fillStyle]} />
            <Animated.View style={[styles.thumb, thumbStyle]} />
          </View>
        </View>
      </GestureDetector>
      <Text style={styles.time}>{formatTime(duration)}</Text>
    </View>
  );
}

type BottomBarProps = {
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
  /** Portrait: show play row. Landscape: scrubber only. */
  showPlayRow: boolean;
  playing: boolean;
  onTogglePlay: () => void;
  bottomInset: number;
};

export function VideoBottomBar({
  currentTime,
  duration,
  onSeek,
  showPlayRow,
  playing,
  onTogglePlay,
  bottomInset,
}: BottomBarProps) {
  return (
    <View style={[styles.bottomWrap, { paddingBottom: Math.max(bottomInset, 10) }]}>
      <View style={styles.bottomPanel}>
        <VideoScrubber
          currentTime={currentTime}
          duration={duration}
          onSeek={onSeek}
          compact={!showPlayRow}
        />
        {showPlayRow ? (
          <View style={styles.playRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={playing ? '暂停' : '播放'}
              onPress={onTogglePlay}
              hitSlop={8}
              style={({ pressed }) => [styles.playBtn, pressed && styles.pressed]}
            >
              {playing ? <IconPause size={28} color="#fff" /> : <IconPlay size={28} color="#fff" />}
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Center floating play — only before the user has started loading/playing. */
export function VideoCenterPlayButton({
  onPress,
  onPressIn,
  interactive = true,
}: {
  onPress: () => void;
  onPressIn?: () => void;
  /** Inactive neighbor pages show the icon but don't capture touches. */
  interactive?: boolean;
}) {
  return (
    <View pointerEvents={interactive ? 'box-none' : 'none'} style={styles.centerWrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="播放"
        onPressIn={onPressIn}
        onPress={onPress}
        style={({ pressed }) => [styles.centerPlay, pressed && styles.pressed]}
      >
        <IconPlay size={36} color="#fff" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  scrubberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 4,
    paddingTop: 4,
    paddingBottom: 2,
  },
  scrubberRowCompact: {
    paddingTop: 8,
    paddingBottom: 8,
  },
  time: {
    color: colors.muted,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    minWidth: 36,
    textAlign: 'center',
  },
  trackHit: {
    flex: 1,
    height: 28,
    justifyContent: 'center',
  },
  track: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    overflow: 'visible',
    justifyContent: 'center',
  },
  fill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 2,
    backgroundColor: colors.accent,
  },
  thumb: {
    position: 'absolute',
    top: -5.5,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#fff',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.25)',
  },
  bottomWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 12,
  },
  bottomPanel: {
    borderRadius: 16,
    backgroundColor: 'rgba(11,28,44,0.92)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 10,
    paddingBottom: 4,
  },
  playRow: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 4,
    paddingTop: 2,
  },
  playBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerWrap: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerPlay: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11,28,44,0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.18)',
    paddingLeft: 4,
  },
  pressed: {
    opacity: 0.75,
  },
});

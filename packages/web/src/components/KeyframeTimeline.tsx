import { Box, Typography } from '@mui/material';

export interface KeyframeTimelineKeyframe {
  timestamp: number;
  thumbnailUrl: string;
}

interface KeyframeTimelineProps {
  keyframes: KeyframeTimelineKeyframe[];
  onSeek: (time: number) => void;
}

const THUMB_WIDTH = 120;
const THUMB_HEIGHT = 68;

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSeconds = Math.floor(seconds);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function KeyframeTimeline({
  keyframes,
  onSeek,
}: KeyframeTimelineProps): React.JSX.Element {
  if (keyframes.length === 0) {
    return (
      // <Typography variant="body2" color="text.secondary" sx={{ mt: 1, textAlign: 'center' }}>
      //   暂无关键帧
      // </Typography>
      <></>
    );
  }

  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 1.5,
        py: 0.5,
      }}
    >
      {keyframes.map((keyframe) => (
        <Box
          key={keyframe.timestamp}
          component="button"
          type="button"
          onClick={() => onSeek(keyframe.timestamp)}
          aria-label={`跳转到 ${formatTime(keyframe.timestamp)}`}
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 0.5,
            p: 0,
            m: 0,
            border: 0,
            background: 'none',
            cursor: 'pointer',
            color: 'inherit',
            '&:hover img': {
              opacity: 0.85,
            },
            '&:focus-visible': {
              outline: 2,
              outlineStyle: 'solid',
              outlineColor: 'primary.main',
              outlineOffset: 2,
              borderRadius: 0.5,
            },
          }}
        >
          <Box
            component="img"
            src={keyframe.thumbnailUrl}
            loading="lazy"
            alt={`Keyframe at ${formatTime(keyframe.timestamp)}`}
            sx={{
              width: THUMB_WIDTH,
              height: THUMB_HEIGHT,
              objectFit: 'cover',
              borderRadius: 0.5,
              bgcolor: 'grey.300',
              display: 'block',
              transition: 'opacity 0.15s ease',
            }}
          />
          <Typography
            variant="caption"
            sx={{ color: 'text.secondary', whiteSpace: 'nowrap', fontSize: '0.75rem' }}
          >
            {formatTime(keyframe.timestamp)}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

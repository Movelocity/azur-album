import { useRef } from 'react';
import { Box, Typography } from '@mui/material';

export interface KeyframeTimelineKeyframe {
  timestamp: number;
  thumbnailUrl: string;
}

interface KeyframeTimelineProps {
  keyframes: KeyframeTimelineKeyframe[];
  duration: number;
  currentTime: number;
  onSeek: (time: number) => void;
}

const PX_PER_SECOND = 5;
const THUMB_WIDTH = 80;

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
  duration,
  currentTime,
  onSeek,
}: KeyframeTimelineProps): React.JSX.Element {
  const trackRef = useRef<HTMLDivElement>(null);

  const handleTrackClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!trackRef.current || duration <= 0) return;
    const rect = trackRef.current.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, x / rect.width));
    onSeek(ratio * duration);
  };

  const trackMinWidth = Math.max(100, duration * PX_PER_SECOND + THUMB_WIDTH);

  return (
    <Box sx={{ width: '100%' }}>
      <Box
        sx={{
          width: '100%',
          overflowX: 'auto',
          py: 1,
          px: 0.5,
        }}
      >
        <Box
          ref={trackRef}
          onClick={handleTrackClick}
          sx={{
            position: 'relative',
            height: 88,
            minWidth: trackMinWidth,
            bgcolor: 'background.paper',
            borderRadius: 1,
            cursor: 'pointer',
            border: 1,
            borderColor: 'divider',
          }}
        >
          {keyframes.map((keyframe) => {
            const left = duration > 0 ? (keyframe.timestamp / duration) * 100 : 0;
            return (
              <Box
                key={keyframe.timestamp}
                onClick={(event) => {
                  event.stopPropagation();
                  onSeek(keyframe.timestamp);
                }}
                sx={{
                  position: 'absolute',
                  top: 8,
                  left: `${left}%`,
                  transform: 'translateX(-50%)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 0.5,
                  zIndex: 1,
                }}
              >
                <Box
                  component="img"
                  src={keyframe.thumbnailUrl}
                  loading="lazy"
                  alt={`Keyframe at ${formatTime(keyframe.timestamp)}`}
                  sx={{
                    width: THUMB_WIDTH,
                    height: 45,
                    objectFit: 'cover',
                    borderRadius: 0.5,
                    bgcolor: 'grey.300',
                  }}
                />
                <Typography
                  variant="caption"
                  sx={{ color: 'text.secondary', whiteSpace: 'nowrap', fontSize: '0.7rem' }}
                >
                  {formatTime(keyframe.timestamp)}
                </Typography>
              </Box>
            );
          })}

          {duration > 0 && (
            <Box
              sx={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: `${Math.min(100, (currentTime / duration) * 100)}%`,
                width: '2px',
                bgcolor: 'primary.main',
                transform: 'translateX(-50%)',
                zIndex: 2,
                pointerEvents: 'none',
                boxShadow: '0 0 4px rgba(0,0,0,0.4)',
              }}
            />
          )}
        </Box>
      </Box>

      {keyframes.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1, textAlign: 'center' }}>
          {duration > 0 ? '关键帧生成中…' : '暂无关键帧'}
        </Typography>
      )}
    </Box>
  );
}

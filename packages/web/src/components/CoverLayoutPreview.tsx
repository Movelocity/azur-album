import { Box, Typography } from '@mui/material';
import type { CoverSlot } from '@/services/api';

const SLOT_COLORS = [
  '#5b8def',
  '#48a89d',
  '#d4a017',
  '#c45c6a',
  '#7b6bb0',
  '#3d8b6e',
  '#c47a3a',
  '#5a7a9a',
];

export function CoverLayoutPreview({
  gridSize,
  slots,
  size = 160,
  selectedIndex = null,
  onSelectSlot,
}: {
  gridSize: number;
  slots: CoverSlot[];
  size?: number;
  selectedIndex?: number | null;
  onSelectSlot?: (index: number) => void;
}): React.JSX.Element {
  const cell = 100 / gridSize;

  return (
    <Box
      sx={{
        width: size,
        height: size,
        position: 'relative',
        bgcolor: 'action.hover',
        border: 1,
        borderColor: 'divider',
        borderRadius: 1,
        overflow: 'hidden',
        flexShrink: 0,
      }}
    >
      {Array.from({ length: gridSize * gridSize }).map((_, i) => {
        const x = i % gridSize;
        const y = Math.floor(i / gridSize);
        return (
          <Box
            key={`g-${i}`}
            sx={{
              position: 'absolute',
              left: `${x * cell}%`,
              top: `${y * cell}%`,
              width: `${cell}%`,
              height: `${cell}%`,
              borderRight: '1px solid',
              borderBottom: '1px solid',
              borderColor: 'divider',
              boxSizing: 'border-box',
              opacity: 0.5,
            }}
          />
        );
      })}
      {slots.map((slot, index) => (
        <Box
          key={`s-${index}`}
          onClick={onSelectSlot ? () => onSelectSlot(index) : undefined}
          sx={{
            position: 'absolute',
            left: `${slot.x * cell}%`,
            top: `${slot.y * cell}%`,
            width: `${slot.w * cell}%`,
            height: `${slot.h * cell}%`,
            bgcolor: SLOT_COLORS[index % SLOT_COLORS.length],
            opacity: selectedIndex === index ? 1 : 0.85,
            outline: selectedIndex === index ? '2px solid #111' : '1px solid rgba(0,0,0,0.2)',
            outlineOffset: -1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: onSelectSlot ? 'pointer' : 'default',
            zIndex: 1,
          }}
        >
          <Typography variant="caption" sx={{ color: '#fff', fontWeight: 700, fontSize: size < 120 ? 10 : 13 }}>
            {index + 1}
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

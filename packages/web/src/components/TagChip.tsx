import { Chip } from '@mui/material';
import type { Tag } from '@/services/api';

interface TagChipProps {
  tag: Tag;
  size?: 'small' | 'medium';
  onClick?: () => void;
  onDelete?: () => void;
  onEdit?: () => void;
}

export function TagChip({
  tag,
  size = 'small',
  onClick,
  onDelete,
}: TagChipProps): React.JSX.Element {
  const isDark = Boolean(tag.color);

  return (
    <Chip
      label={tag.name}
      size={size}
      onClick={onClick}
      onDelete={onDelete}
      sx={{
        bgcolor: tag.color ?? 'rgba(255, 255, 255, 0.2)',
        color: isDark ? '#fff' : 'inherit',
        fontWeight: 500,
        '& .MuiChip-deleteIcon': {
          color: isDark ? 'rgba(255,255,255,0.8)' : undefined,
          '&:hover': {
            color: isDark ? '#fff' : undefined,
          },
        },
      }}
    />
  );
}

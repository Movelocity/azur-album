import {
  DarkMode as DarkModeIcon,
  LightMode as LightModeIcon,
} from '@mui/icons-material';
import { Button, IconButton } from '@mui/material';
import { useColorMode } from '@/contexts/ColorModeContext';

interface ColorModeToggleProps {
  variant?: 'icon' | 'drawer';
  onSelect?: () => void;
}

export function ColorModeToggle({
  variant = 'icon',
  onSelect,
}: ColorModeToggleProps): React.JSX.Element {
  const { mode, toggleMode } = useColorMode();
  const isDark = mode === 'dark';
  const label = isDark ? '切换到浅色模式' : '切换到深色模式';
  const icon = isDark ? <LightModeIcon /> : <DarkModeIcon />;

  const handleClick = () => {
    toggleMode();
    onSelect?.();
  };

  if (variant === 'drawer') {
    return (
      <Button
        fullWidth
        onClick={handleClick}
        startIcon={icon}
        sx={{
          justifyContent: 'flex-start',
          px: 2,
          py: 1.5,
          borderRadius: 0,
          color: 'text.primary',
        }}
      >
        {label}
      </Button>
    );
  }

  return (
    <IconButton aria-label={label} onClick={handleClick} color="inherit">
      {icon}
    </IconButton>
  );
}

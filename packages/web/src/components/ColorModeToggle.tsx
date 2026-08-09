import {
  DarkMode as DarkModeIcon,
  LightMode as LightModeIcon,
} from '@mui/icons-material';
import { IconButton } from '@mui/material';
import { useColorMode } from '@/contexts/ColorModeContext';

export function ColorModeToggle(): React.JSX.Element {
  const { mode, toggleMode } = useColorMode();
  const isDark = mode === 'dark';
  const label = isDark ? '切换到浅色模式' : '切换到深色模式';
  const icon = isDark ? <LightModeIcon /> : <DarkModeIcon />;

  return (
    <IconButton aria-label={label} onClick={toggleMode} color="inherit">
      {icon}
    </IconButton>
  );
}

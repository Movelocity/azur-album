import {
  Brightness4 as SystemIcon,
  DarkMode as DarkModeIcon,
  LightMode as LightModeIcon,
} from '@mui/icons-material';
import { Button, ListItemIcon, ListItemText, MenuItem } from '@mui/material';
import {
  useColorMode,
  type ColorModePreference,
} from '@/contexts/ColorModeContext';

const MODE_OPTIONS: Array<{
  value: ColorModePreference;
  label: string;
  icon: React.ReactNode;
}> = [
  { value: 'light', label: '浅色模式', icon: <LightModeIcon fontSize="small" /> },
  { value: 'dark', label: '深色模式', icon: <DarkModeIcon fontSize="small" /> },
  { value: 'system', label: '跟随系统', icon: <SystemIcon fontSize="small" /> },
];

interface ColorModeMenuItemsProps {
  onSelect?: () => void;
}

export function ColorModeMenuItems({ onSelect }: ColorModeMenuItemsProps): React.JSX.Element {
  const { preference, setPreference } = useColorMode();

  return (
    <>
      {MODE_OPTIONS.map((option) => (
        <MenuItem
          key={option.value}
          selected={preference === option.value}
          onClick={() => {
            setPreference(option.value);
            onSelect?.();
          }}
        >
          <ListItemIcon>{option.icon}</ListItemIcon>
          <ListItemText>{option.label}</ListItemText>
        </MenuItem>
      ))}
    </>
  );
}

interface ColorModeDrawerItemsProps {
  onSelect?: () => void;
}

export function ColorModeDrawerItems({ onSelect }: ColorModeDrawerItemsProps): React.JSX.Element {
  const { preference, setPreference } = useColorMode();

  return (
    <>
      {MODE_OPTIONS.map((option) => (
        <Button
          key={option.value}
          fullWidth
          onClick={() => {
            setPreference(option.value);
            onSelect?.();
          }}
          startIcon={option.icon}
          sx={{
            justifyContent: 'flex-start',
            px: 2,
            py: 1.25,
            borderRadius: 0,
            color: preference === option.value ? 'primary.main' : 'text.primary',
            bgcolor: preference === option.value ? 'action.selected' : 'transparent',
          }}
        >
          {option.label}
        </Button>
      ))}
    </>
  );
}

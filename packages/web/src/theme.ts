import {
  alpha,
  createTheme,
  responsiveFontSizes,
  type Theme,
  type ThemeOptions,
} from '@mui/material/styles';

export type ResolvedColorMode = 'light' | 'dark';

const sharedOptions: ThemeOptions = {
  shape: {
    borderRadius: 8,
  },
  typography: {
    fontFamily: '"Roboto", "Helvetica", "Arial", sans-serif',
    h4: {
      fontWeight: 700,
    },
    h5: {
      fontWeight: 700,
    },
    h6: {
      fontWeight: 600,
    },
    button: {
      textTransform: 'none',
      fontWeight: 600,
    },
  },
  spacing: 8,
};

function getPalette(mode: ResolvedColorMode): ThemeOptions['palette'] {
  return {
    mode,
    primary: {
      main: mode === 'light' ? '#1565C0' : '#64B5F6',
      contrastText: '#fff',
    },
    secondary: {
      main: mode === 'light' ? '#00897B' : '#4DB6AC',
      contrastText: '#fff',
    },
    background: {
      default: mode === 'light' ? '#ffffff' : '#121212',
      paper: mode === 'light' ? '#f9f9f9' : '#111010',
    },
    text: {
      primary: mode === 'light' ? '#1a1a1a' : '#e8e8e8',
      secondary: mode === 'light' ? '#616161' : '#a0a0a0',
    },
    divider: mode === 'light' ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.12)',
  };
}

function getComponents(mode: ResolvedColorMode): ThemeOptions['components'] {
  const cardShadow =
    mode === 'light' ? '0 2px 8px rgba(0,0,0,0.06)' : '0 2px 12px rgba(0,0,0,0.35)';
  const fabShadow =
    mode === 'light' ? '0 4px 12px rgba(0,0,0,0.2)' : '0 4px 16px rgba(0,0,0,0.45)';

  return {
    MuiCssBaseline: {
      styleOverrides: {
        html: {
          WebkitTapHighlightColor: 'transparent',
        },
        body: {
          overscrollBehaviorY: 'none',
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          boxShadow: cardShadow,
          transition: 'box-shadow 0.2s ease, transform 0.2s ease',
        },
      },
    },
    MuiFab: {
      styleOverrides: {
        root: {
          boxShadow: fabShadow,
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 8,
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          '@media (pointer: coarse)': {
            minWidth: 44,
            minHeight: 44,
          },
        },
      },
    },
    MuiBottomNavigationAction: {
      styleOverrides: {
        root: {
          minWidth: 64,
          paddingTop: 6,
          '@media (pointer: coarse)': {
            minHeight: 48,
          },
        },
        label: {
          fontSize: '0.7rem',
          '&.Mui-selected': {
            fontSize: '0.7rem',
          },
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 8,
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: 8,
          '@media (pointer: coarse)': {
            margin: 16,
            width: 'calc(100% - 32px)',
            maxWidth: 'calc(100% - 32px) !important',
          },
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          borderRadius: 6,
        },
      },
    },
    MuiDrawer: {
      defaultProps: {
        ModalProps: {
          keepMounted: true,
        },
      },
    },
    MuiAppBar: {
      defaultProps: {
        elevation: 0,
        color: 'transparent',
      },
      styleOverrides: {
        root: {
          backgroundImage: 'none',
          boxShadow: 'none',
        },
      },
    },
  };
}

export function createAppTheme(mode: ResolvedColorMode): Theme {
  let theme = createTheme({
    ...sharedOptions,
    palette: getPalette(mode),
    components: getComponents(mode),
  });

  theme = responsiveFontSizes(theme);
  return theme;
}

export function glassSurfaceSx(theme: Theme): Record<string, unknown> {
  const isLight = theme.palette.mode === 'light';

  return {
    color: 'text.primary',
    backgroundColor: alpha(theme.palette.background.paper, isLight ? 0.72 : 0.78),
    backdropFilter: 'blur(20px) saturate(180%)',
    WebkitBackdropFilter: 'blur(20px) saturate(180%)',
    boxShadow: 'none',
    '@media (prefers-reduced-transparency: reduce)': {
      backgroundColor: 'background.paper',
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
    },
  };
}

/** AppBar / BottomNavigation 毛玻璃容器：背景 + 分隔线 */
export function glassShellSx(
  theme: Theme,
  edge: 'top' | 'bottom',
): Record<string, unknown> {
  const isLight = theme.palette.mode === 'light';
  const separator = isLight
    ? alpha(theme.palette.common.black, 0.06)
    : alpha(theme.palette.common.black, 0.45);

  return {
    ...glassSurfaceSx(theme),
    ...(edge === 'top'
      ? { borderBottom: `1px solid ${separator}` }
      : { borderTop: `1px solid ${separator}` }),
  };
}

/** @deprecated Use createAppTheme via ColorModeProvider */
const legacyTheme = createAppTheme('light');
export default legacyTheme;

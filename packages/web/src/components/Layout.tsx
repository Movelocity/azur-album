import { useState } from 'react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AppBar,
  Avatar,
  BottomNavigation,
  BottomNavigationAction,
  Box,
  Button,
  Drawer,
  IconButton,
  Menu,
  MenuItem,
  Toolbar,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  Home as HomeIcon,
  PhotoLibrary as AlbumIcon,
  LocalOffer as TagIcon,
  Search as SearchIcon,
  Menu as MenuIcon,
  AccountCircle as AccountIcon,
  Logout as LogoutIcon,
  Login as LoginIcon,
  PersonAdd as RegisterIcon,
  ManageAccounts as AdminIcon,
} from '@mui/icons-material';
import { useAuth } from '@/contexts/AuthContext';
import { ColorModeToggle } from '@/components/ColorModeToggle';
import { glassShellSx } from '@/theme';

const DRAWER_WIDTH = 260;

const safeAreaTop = 'env(safe-area-inset-top, 0px)';
const safeAreaBottom = 'env(safe-area-inset-bottom, 0px)';

function isFullWidthRoute(pathname: string): boolean {
  return pathname === '/albums' || /^\/albums\/[^/]+$/.test(pathname);
}

function isNavItemActive(pathname: string, itemPath: string): boolean {
  return itemPath === '/admin' ? pathname.startsWith('/admin') : pathname === itemPath;
}

export function Layout({ children }: { children: React.ReactNode }): React.JSX.Element {
  const theme = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isAuthenticated, logout } = useAuth();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);

  const handleLogout = async () => {
    setAnchorEl(null);
    setDrawerOpen(false);
    await logout();
    navigate('/', { replace: true });
  };

  const navItems = isAuthenticated
    ? [
        { label: '首页', path: '/', icon: <HomeIcon /> },
        { label: '相册', path: '/albums', icon: <AlbumIcon /> },
        { label: '标签', path: '/tags', icon: <TagIcon /> },
        { label: '搜索', path: '/search', icon: <SearchIcon /> },
        ...(user?.role === 'admin'
          ? [{ label: '管理', path: '/admin', icon: <AdminIcon /> }]
          : []),
      ]
    : [{ label: 'Home', path: '/', icon: <HomeIcon /> }];

  const fullWidth = isFullWidthRoute(location.pathname);

  const bottomNavValue = navItems.findIndex((item) => isNavItemActive(location.pathname, item.path));

  const userMenu = (
    <Menu
      anchorEl={anchorEl}
      open={Boolean(anchorEl)}
      onClose={() => setAnchorEl(null)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      slotProps={{ paper: { sx: { borderRadius: 1, minWidth: 180 } } }}
    >
      <MenuItem disabled sx={{ opacity: 0.8 }}>
        <AccountIcon fontSize="small" sx={{ mr: 1 }} />
        {user?.username ?? 'User'}
      </MenuItem>
      <MenuItem onClick={handleLogout}>
        <LogoutIcon fontSize="small" sx={{ mr: 1 }} />
        退出登录
      </MenuItem>
    </Menu>
  );

  const drawerContent = (
    <Box
      sx={{
        width: DRAWER_WIDTH,
        pt: `calc(${theme.spacing(2)} + ${safeAreaTop})`,
        pb: safeAreaBottom,
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100%',
      }}
      role="navigation"
      aria-label="mobile navigation"
    >
      <Typography variant="h6" sx={{ px: 2, pb: 2, fontWeight: 700 }}>
        Azur Album
      </Typography>
      {navItems.map((item) => {
        const active = isNavItemActive(location.pathname, item.path);
        return (
          <Button
            key={item.path}
            component={RouterLink}
            to={item.path}
            onClick={() => setDrawerOpen(false)}
            startIcon={item.icon}
            fullWidth
            sx={{
              justifyContent: 'flex-start',
              px: 2,
              py: 1.5,
              borderRadius: 0,
              color: active ? 'primary.main' : 'text.primary',
              bgcolor: active ? 'action.selected' : 'transparent',
            }}
          >
            {item.label}
          </Button>
        );
      })}
      <Box sx={{ borderTop: 1, borderColor: 'divider', mt: 2, pt: 1 }}>
        {isAuthenticated ? (
          <Button
            fullWidth
            onClick={handleLogout}
            startIcon={<LogoutIcon />}
            sx={{ justifyContent: 'flex-start', px: 2, py: 1.5, borderRadius: 0 }}
          >
            退出登录
          </Button>
        ) : (
          <>
            <Button
              component={RouterLink}
              to="/login"
              onClick={() => setDrawerOpen(false)}
              startIcon={<LoginIcon />}
              fullWidth
              sx={{ justifyContent: 'flex-start', px: 2, py: 1.5, borderRadius: 0 }}
            >
              登录
            </Button>
            <Button
              component={RouterLink}
              to="/register"
              onClick={() => setDrawerOpen(false)}
              startIcon={<RegisterIcon />}
              fullWidth
              sx={{ justifyContent: 'flex-start', px: 2, py: 1.5, borderRadius: 0 }}
            >
              注册
            </Button>
          </>
        )}
      </Box>
    </Box>
  );

  const bottomNavGlassSx = {
    ...glassShellSx(theme, 'bottom'),
    boxShadow: theme.palette.mode === 'light' ? '0 -2px 8px rgba(0,0,0,0.06)' : '0 -2px 12px rgba(0,0,0,0.35)',
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100dvh' }}>
      <AppBar
        position="sticky"
        color="transparent"
        sx={{
          ...glassShellSx(theme, 'top'),
          pt: safeAreaTop,
        }}
      >
        <Toolbar
          variant="dense"
          sx={{
            minHeight: { xs: 44, sm: 48 },
            '&.MuiToolbar-root': {
              minHeight: { xs: 44, sm: 48 },
            },
            px: { xs: 2, sm: 3 },
            bgcolor: 'transparent',
            backgroundImage: 'none',
            boxShadow: 'none',
          }}
        >
          {isMobile && (
            <IconButton
              edge="start"
              color="inherit"
              aria-label="open menu"
              onClick={() => setDrawerOpen(true)}
              sx={{ mr: 1 }}
            >
              <MenuIcon />
            </IconButton>
          )}
          <Typography
            variant="h6"
            component={RouterLink}
            to="/"
            sx={{
              color: 'inherit',
              textDecoration: 'none',
              fontWeight: 700,
              fontSize: '1.05rem',
              lineHeight: 1.2,
              width: 'fit-content',
              flexShrink: 0,
            }}
          >
            Azur Album
          </Typography>

          {!isMobile && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, ml: 2 }}>
              {navItems.map((item) => {
                const active = isNavItemActive(location.pathname, item.path);
                return (
                  <Button
                    key={item.path}
                    component={RouterLink}
                    to={item.path}
                    color="inherit"
                    disableRipple
                    sx={{
                      minWidth: 0,
                      px: 1.25,
                      py: 0.5,
                      fontWeight: active ? 700 : 500,
                      color: active ? 'primary.main' : 'text.primary',
                      bgcolor: 'transparent',
                      '&:hover': {
                        bgcolor: 'transparent',
                        color: 'primary.main',
                      },
                    }}
                  >
                    {item.label}
                  </Button>
                );
              })}
            </Box>
          )}

          <Box sx={{ flexGrow: 1 }} />

          {isMobile && <ColorModeToggle />}

          {!isMobile && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <ColorModeToggle />
              {isAuthenticated && user ? (
                <IconButton
                  aria-label="user menu"
                  onClick={(e) => setAnchorEl(e.currentTarget)}
                  sx={{ p: 0.5 }}
                >
                  <Avatar sx={{ width: 28, height: 28, bgcolor: 'primary.main', fontSize: 13 }}>
                    {user.username.charAt(0).toUpperCase()}
                  </Avatar>
                </IconButton>
              ) : (
                <>
                  <Button component={RouterLink} to="/login" color="inherit">
                    登录
                  </Button>
                  <Button component={RouterLink} to="/register" variant="contained" size="small" sx={{ ml: 1 }}>
                    注册
                  </Button>
                </>
              )}
            </Box>
          )}
        </Toolbar>
      </AppBar>

      <Drawer
        anchor="left"
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        PaperProps={{
          sx: {
            width: DRAWER_WIDTH,
            bgcolor: 'background.paper',
          },
        }}
      >
        {drawerContent}
      </Drawer>

      {userMenu}

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          pt: fullWidth ? { xs: 2, md: 3 } : { xs: 1, md: 2 },
          px: fullWidth ? { xs: 2, sm: 3, md: 5 } : { xs: 2, sm: 3, md: 4 },
          width: '100%',
          maxWidth: fullWidth ? '100%' : { xs: '100%', md: 1200 },
          mx: fullWidth ? 0 : 'auto',
          pb:
            isMobile && isAuthenticated && location.pathname !== '/'
              ? `calc(30vh + ${safeAreaBottom})`
              : fullWidth
                ? { xs: 2, md: 3 }
                : { xs: 1, md: 2 },
        }}
      >
        {children}
      </Box>

      {isMobile && isAuthenticated && (
        <BottomNavigation
          showLabels
          value={bottomNavValue >= 0 ? bottomNavValue : 0}
          onChange={(_, newValue) => {
            navigate(navItems[newValue].path);
          }}
          sx={{
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: theme.zIndex.appBar,
            pb: safeAreaBottom,
            ...bottomNavGlassSx,
          }}
        >
          {navItems.map((item) => (
            <BottomNavigationAction
              key={item.path}
              label={item.label}
              icon={item.icon}
              sx={{
                '&.Mui-selected': { color: 'primary.main' },
              }}
            />
          ))}
        </BottomNavigation>
      )}
    </Box>
  );
}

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

const DRAWER_WIDTH = 260;

function isFullWidthRoute(pathname: string): boolean {
  return pathname === '/albums' || /^\/albums\/[^/]+$/.test(pathname);
}

const glassAppBarSx = {
  color: 'text.primary',
  backgroundColor: 'rgba(255, 255, 255, 0.72)',
  backdropFilter: 'blur(20px) saturate(180%)',
  WebkitBackdropFilter: 'blur(20px) saturate(180%)',
  borderBottom: '1px solid rgba(0, 0, 0, 0.06)',
  boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.6)',
  '@media (prefers-reduced-transparency: reduce)': {
    backgroundColor: 'background.paper',
    backdropFilter: 'none',
    WebkitBackdropFilter: 'none',
  },
};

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
        { label: 'Home', path: '/', icon: <HomeIcon /> },
        { label: 'Albums', path: '/albums', icon: <AlbumIcon /> },
        { label: 'Tags', path: '/tags', icon: <TagIcon /> },
        { label: 'Search', path: '/search', icon: <SearchIcon /> },
        ...(user?.role === 'admin'
          ? [{ label: '系统管理', path: '/admin', icon: <AdminIcon /> }]
          : []),
      ]
    : [{ label: 'Home', path: '/', icon: <HomeIcon /> }];

  const fullWidth = isFullWidthRoute(location.pathname);

  const bottomNavValue = navItems.findIndex((item) =>
    item.path === '/admin'
      ? location.pathname.startsWith('/admin')
      : item.path === location.pathname
  );

  const userMenu = (
    <Menu
      anchorEl={anchorEl}
      open={Boolean(anchorEl)}
      onClose={() => setAnchorEl(null)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      slotProps={{ paper: { sx: { borderRadius: 1, minWidth: 160 } } }}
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
    <Box sx={{ width: DRAWER_WIDTH, pt: 2 }} role="navigation" aria-label="mobile navigation">
      <Typography variant="h6" sx={{ px: 2, pb: 2, fontWeight: 700 }}>
        Azur Album
      </Typography>
      {navItems.map((item) => (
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
            color: item.path === '/admin'
              ? location.pathname.startsWith('/admin')
                ? 'primary.main'
                : 'text.primary'
              : location.pathname === item.path
                ? 'primary.main'
                : 'text.primary',
            bgcolor:
              item.path === '/admin'
                ? location.pathname.startsWith('/admin')
                  ? 'action.selected'
                  : 'transparent'
                : location.pathname === item.path
                  ? 'action.selected'
                  : 'transparent',
          }}
        >
          {item.label}
        </Button>
      ))}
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

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <AppBar position="sticky" elevation={0} sx={glassAppBarSx}>
        <Toolbar>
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
            sx={{ color: 'inherit', textDecoration: 'none', flexGrow: 1, fontWeight: 700 }}
          >
            Azur Album
          </Typography>

          {!isMobile && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              {navItems.map((item) => (
                <Button
                  key={item.path}
                  component={RouterLink}
                  to={item.path}
                  color="inherit"
                  sx={{
                    fontWeight:
                      item.path === '/admin'
                        ? location.pathname.startsWith('/admin')
                          ? 700
                          : 500
                        : location.pathname === item.path
                          ? 700
                          : 500,
                    color:
                      item.path === '/admin'
                        ? location.pathname.startsWith('/admin')
                          ? 'primary.main'
                          : undefined
                        : location.pathname === item.path
                          ? 'primary.main'
                          : undefined,
                  }}
                >
                  {item.label}
                </Button>
              ))}
            </Box>
          )}

          {!isMobile && (
            <Box sx={{ ml: 2 }}>
              {isAuthenticated && user ? (
                <IconButton
                  aria-label="user menu"
                  onClick={(e) => setAnchorEl(e.currentTarget)}
                  sx={{ p: 0.5 }}
                >
                  <Avatar sx={{ width: 34, height: 34, bgcolor: 'primary.main', fontSize: 14 }}>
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

      <Drawer anchor="left" open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        {drawerContent}
      </Drawer>

      {userMenu}

      <Box
        component="main"
        sx={{
          flexGrow: 1,
          py: fullWidth ? { xs: 2, md: 3 } : { xs: 1, md: 2 },
          px: fullWidth ? { xs: 3, sm: 4, md: 5 } : { xs: 2, sm: 3, md: 4 },
          width: '100%',
          maxWidth: fullWidth ? '100%' : { xs: '100%', md: 1200 },
          mx: fullWidth ? 0 : 'auto',
          pb: isMobile && isAuthenticated ? 9 : undefined,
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
            boxShadow: '0 -2px 8px rgba(0,0,0,0.06)',
          }}
        >
          {navItems.map((item) => (
            <BottomNavigationAction
              key={item.path}
              label={item.label}
              icon={item.icon}
              sx={{
                minWidth: 64,
                '&.Mui-selected': { color: 'primary.main' },
              }}
            />
          ))}
        </BottomNavigation>
      )}
    </Box>
  );
}

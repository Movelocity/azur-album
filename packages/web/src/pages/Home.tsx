import { Box, Button, Stack, Typography, useTheme } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import heroIllustration from '@/assets/landing-hero-illustration_1672x942.webp';

const fullViewportBleed = {
  width: '100vw',
  maxWidth: '100vw',
  position: 'relative',
  left: '50%',
  right: '50%',
  marginLeft: '-50vw',
  marginRight: '-50vw',
  mt: { xs: -2, md: -4 },
};

export function Home(): React.JSX.Element {
  const { isAuthenticated, isLoading } = useAuth();
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  // White frosted backdrop in both modes so the hero title stays legible on the illustration.
  const mobileGradient = isDark
    ? 'linear-gradient(180deg, rgba(255, 255, 255, 0.55) 0%, rgba(255, 255, 255, 0.88) 45%, rgba(255, 255, 255, 0.97) 100%)'
    : 'linear-gradient(180deg, rgba(245, 250, 248, 0.62) 0%, rgba(245, 250, 248, 0.9) 45%, rgba(255, 255, 255, 0.97) 100%)';

  const desktopGradient = isDark
    ? 'radial-gradient(ellipse 70% 60% at 50% 44%, rgba(255, 255, 255, 0.92) 0%, rgba(255, 255, 255, 0.55) 55%, rgba(255, 255, 255, 0.12) 100%)'
    : 'radial-gradient(ellipse 70% 60% at 50% 44%, rgba(245, 250, 248, 0.92) 0%, rgba(245, 250, 248, 0.55) 55%, rgba(245, 250, 248, 0.12) 100%)';

  if (isLoading) {
    return (
      <Box
        aria-busy="true"
        aria-live="polite"
        sx={{ minHeight: 'calc(100dvh - 64px)' }}
      />
    );
  }

  return (
    <Box
      component="section"
      aria-labelledby="home-hero-heading"
      sx={{
        ...fullViewportBleed,
        position: 'relative',
        overflow: 'hidden',
        minHeight: { xs: 'calc(100dvh - 64px)', md: 'min(100dvh - 64px, 720px)' },
      }}
    >
      <Box
        component="img"
        src={heroIllustration}
        alt=""
        aria-hidden
        loading="eager"
        fetchPriority="high"
        sx={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          objectPosition: 'center 40%',
          display: 'block',
        }}
      />

      <Box
        aria-hidden
        sx={{
          position: 'absolute',
          inset: 0,
          background: {
            xs: mobileGradient,
            md: desktopGradient,
          },
          pointerEvents: 'none',
        }}
      />

      <Box
        sx={{
          position: 'relative',
          zIndex: 1,
          minHeight: 'inherit',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          px: { xs: 2.5, sm: 4 },
          py: { xs: 8, md: 10 },
        }}
      >
        <Stack
          spacing={3}
          alignItems="center"
          sx={{
            width: '100%',
            maxWidth: 420,
            textAlign: 'center',
            '@media (prefers-reduced-motion: no-preference)': {
              animation: 'homeFadeIn 0.6s cubic-bezier(0.16, 1, 0.3, 1) both',
            },
            '@keyframes homeFadeIn': {
              from: { opacity: 0, transform: 'translateY(12px)' },
              to: { opacity: 1, transform: 'translateY(0)' },
            },
          }}
        >
          <Stack spacing={1.5} alignItems="center">
            <Typography
              id="home-hero-heading"
              component="h1"
              sx={{
                fontWeight: 700,
                fontSize: { xs: '1.75rem', sm: '2rem' },
                letterSpacing: '-0.02em',
                // White backdrop in dark mode needs dark ink for contrast.
                color: isDark ? 'rgba(0, 0, 0, 0.87)' : 'text.primary',
              }}
            >
              Azur Album
            </Typography>
            <Typography
              variant="body1"
              sx={{
                lineHeight: 1.7,
                maxWidth: '28ch',
                color: isDark ? 'rgba(0, 0, 0, 0.6)' : 'text.secondary',
              }}
            >
              照片和视频，存在你的服务器里。
            </Typography>
          </Stack>

          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1.5}
            alignItems="center"
            justifyContent="center"
            sx={{ width: '100%' }}
          >
            {isAuthenticated ? (
              <Button
                variant="contained"
                size="large"
                component={RouterLink}
                to="/albums"
                color="secondary"
                sx={{
                  px: 3.5,
                  py: 1.25,
                  fontSize: '1rem',
                  minWidth: { xs: '100%', sm: 128 },
                  whiteSpace: 'nowrap',
                  '@media (prefers-reduced-motion: no-preference)': {
                    '&:active': { transform: 'scale(0.98)' },
                  },
                }}
              >
                进入相册
              </Button>
            ) : (
              <>
                <Button
                  variant="contained"
                  size="large"
                  component={RouterLink}
                  to="/register"
                  color="secondary"
                  sx={{
                    px: 3.5,
                    py: 1.25,
                    fontSize: '1rem',
                    minWidth: { xs: '100%', sm: 128 },
                    whiteSpace: 'nowrap',
                    '@media (prefers-reduced-motion: no-preference)': {
                      '&:active': { transform: 'scale(0.98)' },
                    },
                  }}
                >
                  开始使用
                </Button>
                <Button
                  variant="text"
                  size="large"
                  component={RouterLink}
                  to="/login"
                  sx={{
                    px: 3,
                    py: 1.25,
                    fontSize: '1rem',
                    minWidth: { xs: '100%', sm: 96 },
                    whiteSpace: 'nowrap',
                    color: isDark ? 'rgba(0, 0, 0, 0.6)' : 'text.secondary',
                    '@media (prefers-reduced-motion: no-preference)': {
                      '&:hover': { color: 'secondary.main', bgcolor: 'transparent' },
                      '&:active': { transform: 'scale(0.98)' },
                    },
                  }}
                >
                  登录
                </Button>
              </>
            )}
          </Stack>
        </Stack>
      </Box>
    </Box>
  );
}

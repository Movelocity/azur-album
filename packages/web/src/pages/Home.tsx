import { Box, Button, Container, Grid, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { Folder, Cloud, VideoLibrary } from '@mui/icons-material';
import { useAuth } from '@/contexts/AuthContext';

const features = [
  {
    icon: <Cloud sx={{ fontSize: 48, color: 'primary.main' }} />,
    title: '文件系统掌控',
    description: '数据以真实目录结构保存在你的服务器上，随时可直接访问、备份或迁移。',
  },
  {
    icon: <Folder sx={{ fontSize: 48, color: 'secondary.main' }} />,
    title: '多级相册管理',
    description: '通过 用户名/相册/子相册 的层级目录自由组织照片与视频。',
  },
  {
    icon: <VideoLibrary sx={{ fontSize: 48, color: 'warning.main' }} />,
    title: '视频关键帧',
    description: '自动生成视频缩略图与关键帧，让视频素材也能像图片一样快速预览。',
  },
];

export function Home(): React.JSX.Element {
  const { isAuthenticated, user } = useAuth();

  return (
    <Box>
      <Box
        sx={{
          position: 'relative',
          overflow: 'hidden',
          borderRadius: { xs: 2, md: 4 },
          background: 'linear-gradient(135deg, #1565C0 0%, #00897B 100%)',
          color: '#fff',
          py: { xs: 6, md: 10 },
          px: { xs: 2, md: 6 },
          textAlign: 'center',
          mb: { xs: 4, md: 6 },
          boxShadow: '0 8px 32px rgba(21, 101, 192, 0.25)',
        }}
      >
        <Container maxWidth="md">
          <Typography
            variant="h2"
            component="h1"
            sx={{
              fontWeight: 800,
              fontSize: { xs: '2.25rem', sm: '3rem', md: '3.75rem' },
              mb: 2,
            }}
          >
            Azur Album
          </Typography>
          <Typography
            variant="h5"
            component="p"
            sx={{
              fontWeight: 400,
              opacity: 0.95,
              mb: 3,
              fontSize: { xs: '1.125rem', sm: '1.5rem', md: '1.75rem' },
            }}
          >
            个人自托管媒体相册管理
          </Typography>
          <Typography
            variant="body1"
            sx={{
              maxWidth: 640,
              mx: 'auto',
              mb: 4,
              opacity: 0.85,
              fontSize: { xs: '0.95rem', md: '1.1rem' },
            }}
          >
            在文件系统层面保留完全掌控，以真实目录结构组织和管理你的照片与视频。
          </Typography>
          <Box
            sx={{
              display: 'flex',
              flexDirection: { xs: 'column', sm: 'row' },
              gap: 2,
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            {isAuthenticated && user ? (
              <Button
                variant="contained"
                size="large"
                component={RouterLink}
                to="/albums"
                sx={{
                  bgcolor: '#fff',
                  color: 'primary.main',
                  '&:hover': { bgcolor: 'rgba(255,255,255,0.9)' },
                  px: 4,
                  py: 1.2,
                }}
              >
                开始使用
              </Button>
            ) : (
              <>
                <Button
                  variant="contained"
                  size="large"
                  component={RouterLink}
                  to="/login"
                  sx={{
                    bgcolor: '#fff',
                    color: 'primary.main',
                    '&:hover': { bgcolor: 'rgba(255,255,255,0.9)' },
                    px: 4,
                    py: 1.2,
                  }}
                >
                  登录
                </Button>
                <Button
                  variant="outlined"
                  size="large"
                  component={RouterLink}
                  to="/register"
                  sx={{
                    borderColor: 'rgba(255,255,255,0.8)',
                    color: '#fff',
                    '&:hover': { borderColor: '#fff', bgcolor: 'rgba(255,255,255,0.1)' },
                    px: 4,
                    py: 1.2,
                  }}
                >
                  注册
                </Button>
              </>
            )}
          </Box>
        </Container>
      </Box>

      <Container maxWidth="lg">
        <Typography variant="h4" component="h2" textAlign="center" gutterBottom>
          核心特性
        </Typography>
        <Typography variant="body1" color="text.secondary" textAlign="center" sx={{ mb: { xs: 3, md: 5 } }}>
          简洁、可控、可扩展的个人媒体管理方案
        </Typography>
        <Grid container spacing={3}>
          {features.map((feature) => (
            <Grid key={feature.title} item xs={12} md={4}>
              <Box
                sx={{
                  p: { xs: 3, md: 4 },
                  height: '100%',
                  bgcolor: 'background.paper',
                  borderRadius: 3,
                  textAlign: 'center',
                  transition: 'transform 0.2s ease, box-shadow 0.2s ease',
                  '&:hover': {
                    transform: 'translateY(-4px)',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.08)',
                  },
                }}
              >
                <Box sx={{ mb: 2 }}>{feature.icon}</Box>
                <Typography variant="h6" gutterBottom>
                  {feature.title}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {feature.description}
                </Typography>
              </Box>
            </Grid>
          ))}
        </Grid>
      </Container>
    </Box>
  );
}

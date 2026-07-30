import { Box, Button, Container, Grid, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { Folder, Storage, VideoLibrary } from '@mui/icons-material';
const features = [
  {
    icon: <Storage sx={{ fontSize: 40, color: 'primary.main' }} />,
    title: '本地存储',
    description: '文件保存在你的服务器目录中，随时可访问。',
  },
  {
    icon: <Folder sx={{ fontSize: 40, color: 'secondary.main' }} />,
    title: '相册管理',
    description: '按目录结构组织照片和视频，支持多级嵌套。',
  },
  {
    icon: <VideoLibrary sx={{ fontSize: 40, color: 'warning.main' }} />,
    title: '视频预览',
    description: '自动提取视频关键帧，快速预览内容。',
  },
];

export function Home(): React.JSX.Element {
  return (
    <Box>
      <Box
        sx={{
          background: 'linear-gradient(135deg, #e3f2fd 0%, #ffffff 100%)',
          color: '#1a1a1a',
          py: 6,
          px: { xs: 2, md: 6 },
          textAlign: 'center',
          mb: 4,
        }}
      >
        <Container maxWidth="md">
          <Typography variant="h4" component="h1" sx={{ fontWeight: 700, mb: 1 }}>
            Azur Album
          </Typography>
          <Typography variant="h6" component="p" sx={{ fontWeight: 400, color: 'text.secondary', mb: 2 }}>
            自托管个人媒体相册
          </Typography>
          <Typography variant="body1" color="text.secondary" sx={{ maxWidth: 560, mx: 'auto', mb: 3 }}>
            在你的服务器上搭建私有相册，文件存储在本地目录，完全掌控。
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
            <Button
              variant="contained"
              size="large"
              component={RouterLink}
              to="/albums"
              sx={{ px: 4, py: 1.2 }}
            >
              开始使用
            </Button>
            <Button
              variant="outlined"
              size="large"
              component={RouterLink}
              to="/login"
              sx={{ px: 4, py: 1.2 }}
            >
              登录
            </Button>
          </Box>
        </Container>
      </Box>

      <Container maxWidth="lg">
        <Grid container spacing={3}>
          {features.map((feature) => (
            <Grid key={feature.title} item xs={12} md={4}>
              <Box
                sx={{
                  p: 3,
                  height: '100%',
                  bgcolor: 'background.paper',
                  borderRadius: 1,
                  textAlign: 'center',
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

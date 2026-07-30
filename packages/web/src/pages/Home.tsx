import { Box, Button, Container, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';

export function Home(): React.JSX.Element {
  const { isAuthenticated, user } = useAuth();

  return (
    <Container maxWidth="sm" sx={{ textAlign: 'center', mt: 8 }}>
      <Typography variant="h2" component="h1" gutterBottom>
        Azur Album
      </Typography>
      <Typography variant="h5" color="text.secondary" paragraph>
        个人自托管媒体相册
      </Typography>
      <Typography variant="body1" paragraph>
        在文件系统层面保留完全掌控，以真实目录结构组织和管理你的照片与视频。
      </Typography>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, alignItems: 'center', mt: 4 }}>
        {isAuthenticated && user ? (
          <>
            <Typography variant="h6">欢迎回来，{user.username}</Typography>
            <Button variant="contained" component={RouterLink} to="/albums">
              Go to Albums
            </Button>
          </>
        ) : (
          <Box sx={{ display: 'flex', gap: 2 }}>
            <Button variant="contained" component={RouterLink} to="/login">
              Login
            </Button>
            <Button variant="outlined" component={RouterLink} to="/register">
              Register
            </Button>
          </Box>
        )}
      </Box>
    </Container>
  );
}

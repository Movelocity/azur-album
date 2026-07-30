import { Box, Button, Container, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';

export function Home(): React.JSX.Element {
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
      <Box sx={{ display: 'flex', gap: 2, justifyContent: 'center', mt: 4 }}>
        <Button variant="contained" component={RouterLink} to="/login">
          Login
        </Button>
        <Button variant="outlined" component={RouterLink} to="/register">
          Register
        </Button>
      </Box>
    </Container>
  );
}

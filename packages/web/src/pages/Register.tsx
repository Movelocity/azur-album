import { FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Link,
  TextField,
  Typography,
} from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError } from '@/services/api';

export function Register(): React.JSX.Element {
  const navigate = useNavigate();
  const { register } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [isActiveAccount, setIsActiveAccount] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(false);
    setIsActiveAccount(false);
    setIsSubmitting(true);

    try {
      const data = await register({
        username,
        password,
        email: email || undefined,
      });
      setSuccess(true);
      setIsActiveAccount(data.user.status === 'active');
      setTimeout(() => {
        if (data.user.status === 'active') {
          navigate('/albums', { replace: true });
        } else {
          navigate('/login', { replace: true });
        }
      }, 2000);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('注册失败，请稍后重试。');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '70vh',
        px: { xs: 0, sm: 2 },
      }}
    >
      <Card
        elevation={3}
        sx={{
          width: '100%',
          maxWidth: 420,
          borderRadius: 1,
        }}
      >
        <CardContent sx={{ p: { xs: 3, md: 4 } }}>
          <Typography
            variant="h4"
            component="h1"
            textAlign="center"
            gutterBottom
            sx={{ fontWeight: 700, color: 'primary.main' }}
          >
            注册
          </Typography>
          <Typography variant="body2" color="text.secondary" textAlign="center" sx={{ mb: 3 }}>
            创建你的 Azur Album 账号
          </Typography>

          {error && (
            <Alert severity="error" sx={{ mb: 3 }}>
              {error}
            </Alert>
          )}
          {success && (
            <Alert severity="success" sx={{ mb: 3 }}>
              {isActiveAccount
                ? '注册成功，正在进入系统…'
                : '注册成功，等待管理员审批。正在跳转到登录页…'}
            </Alert>
          )}

          <Box component="form" onSubmit={handleSubmit} sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
            <TextField
              label="用户名"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoFocus
              fullWidth
              autoComplete="username"
            />
            <TextField
              label="密码"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              fullWidth
              autoComplete="new-password"
            />
            <TextField
              label="邮箱（可选）"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              fullWidth
              autoComplete="email"
            />
            <Button
              type="submit"
              variant="contained"
              size="large"
              disabled={isSubmitting || success}
              fullWidth
              sx={{ mt: 1 }}
            >
              {isSubmitting ? '注册中…' : '注册'}
            </Button>
            <Typography variant="body2" textAlign="center" sx={{ mt: 1 }}>
              已有账号？{' '}
              <Link component={RouterLink} to="/login">
                返回登录
              </Link>
            </Typography>
          </Box>
        </CardContent>
      </Card>
    </Box>
  );
}

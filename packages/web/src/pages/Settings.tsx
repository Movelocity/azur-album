import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Divider,
  Grid,
  LinearProgress,
  List,
  ListItem,
  ListItemText,
  Paper,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import {
  Storage as StorageIcon,
  Image as ImageIcon,
  VideoLibrary as VideoIcon,
  CloudUpload as UploadIcon,
  Person as PersonIcon,
} from '@mui/icons-material';
import { useAuth } from '@/contexts/AuthContext';
import { ApiError, getCurrentUserStats, type UserStats } from '@/services/api';
import { formatBytes } from '@/utils/formatBytes';

export function Settings(): React.JSX.Element {
  const { user } = useAuth();
  const [stats, setStats] = useState<UserStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStats = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getCurrentUserStats();
      setStats(data);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('加载统计失败，请稍后重试。');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadStats();
  }, []);

  const quotaPercent = useMemo(() => {
    if (!stats || stats.storageQuota <= 0) return 0;
    return Math.min(100, Math.round((stats.totalSize / stats.storageQuota) * 100));
  }, [stats]);

  const topAlbums = useMemo(() => {
    if (!stats) return [];
    return [...stats.byAlbum].sort((a, b) => b.totalSize - a.totalSize).slice(0, 10);
  }, [stats]);

  const maxAlbumSize = useMemo(() => {
    if (topAlbums.length === 0) return 0;
    return Math.max(...topAlbums.map((a) => a.totalSize));
  }, [topAlbums]);

  return (
    <Box>
      <Typography variant="h4" component="h1" sx={{ mb: 3, fontWeight: 700 }}>
        个人设置
      </Typography>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }} action={<Button onClick={loadStats}>重试</Button>}>
          {error}
        </Alert>
      )}

      <Card sx={{ mb: 4, borderRadius: 1 }}>
        <CardContent sx={{ p: 2.5 }}>
          <Typography variant="h6" component="h2" sx={{ mb: 2, fontWeight: 700 }}>
            账户信息
          </Typography>
          <List disablePadding>
            <ListItem disableGutters>
              <PersonIcon sx={{ color: 'primary.main', mr: 1.5 }} />
              <ListItemText primary="用户名" secondary={user?.username ?? '-'} />
            </ListItem>
            <ListItem disableGutters>
              <StorageIcon sx={{ color: 'primary.main', mr: 1.5 }} />
              <ListItemText primary="角色" secondary={user?.role === 'admin' ? '管理员' : '普通用户'} />
            </ListItem>
          </List>
        </CardContent>
      </Card>

      <Typography variant="h5" component="h2" sx={{ mb: 2, fontWeight: 700 }}>
        我的存储统计
      </Typography>

      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', borderRadius: 1 }}>
            <CardContent sx={{ p: 2.5 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                <StorageIcon sx={{ color: 'primary.main', mr: 1 }} />
                <Typography variant="body2" color="text.secondary">
                  已用空间
                </Typography>
              </Box>
              {isLoading || !stats ? (
                <Skeleton variant="text" width="60%" height={40} />
              ) : (
                <Typography variant="h5" component="div" sx={{ fontWeight: 700 }}>
                  {formatBytes(stats.totalSize)}
                </Typography>
              )}
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', borderRadius: 1 }}>
            <CardContent sx={{ p: 2.5 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                <ImageIcon sx={{ color: 'primary.main', mr: 1 }} />
                <Typography variant="body2" color="text.secondary">
                  图片
                </Typography>
              </Box>
              {isLoading || !stats ? (
                <Skeleton variant="text" width="60%" height={40} />
              ) : (
                <Typography variant="h5" component="div" sx={{ fontWeight: 700 }}>
                  {stats.imageCount.toLocaleString()}
                </Typography>
              )}
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', borderRadius: 1 }}>
            <CardContent sx={{ p: 2.5 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                <VideoIcon sx={{ color: 'primary.main', mr: 1 }} />
                <Typography variant="body2" color="text.secondary">
                  视频
                </Typography>
              </Box>
              {isLoading || !stats ? (
                <Skeleton variant="text" width="60%" height={40} />
              ) : (
                <Typography variant="h5" component="div" sx={{ fontWeight: 700 }}>
                  {stats.videoCount.toLocaleString()}
                </Typography>
              )}
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', borderRadius: 1 }}>
            <CardContent sx={{ p: 2.5 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                <UploadIcon sx={{ color: 'primary.main', mr: 1 }} />
                <Typography variant="body2" color="text.secondary">
                  资源总数
                </Typography>
              </Box>
              {isLoading || !stats ? (
                <Skeleton variant="text" width="60%" height={40} />
              ) : (
                <Typography variant="h5" component="div" sx={{ fontWeight: 700 }}>
                  {stats.assetCount.toLocaleString()}
                </Typography>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {!isLoading && stats && stats.storageQuota > 0 && (
        <Card sx={{ mb: 4, borderRadius: 1 }}>
          <CardContent sx={{ p: 2.5 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
              <Typography variant="body2" color="text.secondary">
                配额使用
              </Typography>
              <Typography variant="body2" fontWeight={700}>
                {quotaPercent}%
              </Typography>
            </Box>
            <LinearProgress
              variant="determinate"
              value={quotaPercent}
              sx={{ height: 10, borderRadius: 1 }}
              aria-label="配额使用"
            />
            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
              {formatBytes(stats.totalSize)} / {formatBytes(stats.storageQuota)}
            </Typography>
          </CardContent>
        </Card>
      )}

      <Typography variant="h6" component="h3" sx={{ mb: 2, fontWeight: 700 }}>
        相册占用 Top 10
      </Typography>

      {isLoading ? (
        <Skeleton variant="rectangular" height={240} sx={{ borderRadius: 1, mb: 4 }} />
      ) : topAlbums.length === 0 ? (
        <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 1, mb: 4 }}>
          <Typography color="text.secondary">暂无相册数据。</Typography>
        </Paper>
      ) : (
        <TableContainer component={Paper} sx={{ borderRadius: 1, mb: 4 }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>相册路径</TableCell>
                <TableCell align="right">资源数</TableCell>
                <TableCell>存储占用</TableCell>
                <TableCell align="right">占用大小</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {topAlbums.map((album) => {
                const percent = maxAlbumSize > 0 ? Math.round((album.totalSize / maxAlbumSize) * 100) : 0;
                return (
                  <TableRow key={album.albumId}>
                    <TableCell sx={{ fontWeight: 500 }}>{album.relativePath}</TableCell>
                    <TableCell align="right">{album.assetCount.toLocaleString()}</TableCell>
                    <TableCell sx={{ width: '45%', minWidth: 180 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <LinearProgress
                          variant="determinate"
                          value={percent}
                          sx={{ flexGrow: 1, height: 8, borderRadius: 1 }}
                          aria-label={`${album.relativePath} 存储占比`}
                        />
                        <Typography variant="caption" color="text.secondary" sx={{ minWidth: 40 }}>
                          {percent}%
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 500 }}>
                      {formatBytes(album.totalSize)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Typography variant="h6" component="h3" sx={{ mb: 2, fontWeight: 700 }}>
        近 30 天上传趋势
      </Typography>

      {isLoading ? (
        <Skeleton variant="rectangular" height={200} sx={{ borderRadius: 1 }} />
      ) : !stats || stats.uploadTrend.length === 0 ? (
        <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 1 }}>
          <Typography color="text.secondary">近 30 天暂无上传数据。</Typography>
        </Paper>
      ) : (
        <TableContainer component={Paper} sx={{ borderRadius: 1 }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>日期</TableCell>
                <TableCell align="right">上传数量</TableCell>
                <TableCell align="right">上传大小</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {stats.uploadTrend.map((point) => (
                <TableRow key={point.date}>
                  <TableCell>{point.date}</TableCell>
                  <TableCell align="right">{point.count.toLocaleString()}</TableCell>
                  <TableCell align="right">{formatBytes(point.size)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Divider sx={{ my: 4 }} />

      <Typography variant="body2" color="text.secondary">
        更多账户设置将在后续版本开放。
      </Typography>
    </Box>
  );
}

import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Grid,
  LinearProgress,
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
  People as PeopleIcon,
  CloudUpload as UploadIcon,
  AccountBalance as CapacityIcon,
} from '@mui/icons-material';
import { ApiError, getStorageStats, type StorageStats } from '@/services/api';
import { formatBytes } from '@/utils/formatBytes';

interface StatCardProps {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  subValue?: React.ReactNode;
  isLoading?: boolean;
}

function StatCard({ icon, label, value, subValue, isLoading }: StatCardProps): React.JSX.Element {
  return (
    <Card sx={{ height: '100%', borderRadius: 1 }}>
      <CardContent sx={{ p: 2.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', mb: 1.5 }}>
          <Box sx={{ color: 'primary.main', mr: 1.5 }}>{icon}</Box>
          <Typography variant="body2" color="text.secondary">
            {label}
          </Typography>
        </Box>
        {isLoading ? (
          <Skeleton variant="text" width="60%" height={40} />
        ) : (
          <>
            <Typography variant="h5" component="div" sx={{ fontWeight: 700 }}>
              {value}
            </Typography>
            {subValue && (
              <Typography variant="caption" color="text.secondary">
                {subValue}
              </Typography>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function Stats(): React.JSX.Element {
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStats = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getStorageStats();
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

  const topUsers = useMemo(() => {
    if (!stats) return [];
    return [...stats.byUser]
      .sort((a, b) => b.totalSize - a.totalSize)
      .slice(0, 10);
  }, [stats]);

  const maxUserSize = useMemo(() => {
    if (topUsers.length === 0) return 0;
    return Math.max(...topUsers.map((u) => u.totalSize));
  }, [topUsers]);

  const usagePercent = useMemo(() => {
    if (!stats || stats.totalCapacity === 0) return 0;
    return Math.min(100, Math.round((stats.usedSpace / stats.totalCapacity) * 100));
  }, [stats]);

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h4" component="h1" sx={{ fontWeight: 700 }}>
          存储统计
        </Typography>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }} action={<Button onClick={loadStats}>重试</Button>}>
          {error}
        </Alert>
      )}

      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} sm={6} md={4}>
          <StatCard
            icon={<StorageIcon />}
            label="已用存储"
            value={isLoading || !stats ? '' : formatBytes(stats.usedSpace)}
            subValue={
              stats && stats.totalCapacity > 0
                ? `共 ${formatBytes(stats.totalCapacity)}，剩余 ${formatBytes(stats.freeSpace)}`
                : undefined
            }
            isLoading={isLoading}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <StatCard
            icon={<ImageIcon />}
            label="图片"
            value={isLoading || !stats ? '' : stats.imageCount.toLocaleString()}
            isLoading={isLoading}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <StatCard
            icon={<VideoIcon />}
            label="视频"
            value={isLoading || !stats ? '' : stats.videoCount.toLocaleString()}
            isLoading={isLoading}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <StatCard
            icon={<UploadIcon />}
            label="资源总数"
            value={isLoading || !stats ? '' : stats.assetCount.toLocaleString()}
            isLoading={isLoading}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <StatCard
            icon={<PeopleIcon />}
            label="用户数"
            value={isLoading || !stats ? '' : stats.userCount.toLocaleString()}
            isLoading={isLoading}
          />
        </Grid>
      </Grid>

      {!isLoading && stats && stats.totalCapacity > 0 && (
        <Card sx={{ mb: 4, borderRadius: 1 }}>
          <CardContent sx={{ p: 2.5 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <CapacityIcon sx={{ color: 'primary.main', mr: 1.5 }} />
                <Typography variant="body2" color="text.secondary">
                  存储使用率
                </Typography>
              </Box>
              <Typography variant="body2" fontWeight={700}>
                {usagePercent}%
              </Typography>
            </Box>
            <LinearProgress
              variant="determinate"
              value={usagePercent}
              sx={{ height: 10, borderRadius: 1 }}
              aria-label="存储使用率"
            />
            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
              {formatBytes(stats.usedSpace)} / {formatBytes(stats.totalCapacity)}
            </Typography>
          </CardContent>
        </Card>
      )}

      <Typography variant="h5" component="h2" sx={{ mb: 2, fontWeight: 700 }}>
        用户存储 Top 10
      </Typography>

      {isLoading ? (
        <Skeleton variant="rectangular" height={320} sx={{ borderRadius: 1 }} />
      ) : topUsers.length === 0 ? (
        <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 1 }}>
          <Typography color="text.secondary">暂无用户存储数据。</Typography>
        </Paper>
      ) : (
        <TableContainer component={Paper} sx={{ borderRadius: 1, mb: 4 }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>用户</TableCell>
                <TableCell align="right">资源数</TableCell>
                <TableCell>存储占用</TableCell>
                <TableCell align="right">占用大小</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {topUsers.map((user) => {
                const percent = maxUserSize > 0 ? Math.round((user.totalSize / maxUserSize) * 100) : 0;
                return (
                  <TableRow key={user.userId}>
                    <TableCell sx={{ fontWeight: 500 }}>{user.username}</TableCell>
                    <TableCell align="right">{user.assetCount.toLocaleString()}</TableCell>
                    <TableCell sx={{ width: '50%', minWidth: 200 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <LinearProgress
                          variant="determinate"
                          value={percent}
                          sx={{ flexGrow: 1, height: 8, borderRadius: 1 }}
                          aria-label={`${user.username} 存储占比`}
                        />
                        <Typography variant="caption" color="text.secondary" sx={{ minWidth: 40 }}>
                          {percent}%
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 500 }}>
                      {formatBytes(user.totalSize)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Typography variant="h5" component="h2" sx={{ mb: 2, fontWeight: 700 }}>
        近 30 天上传趋势
      </Typography>

      {isLoading ? (
        <Skeleton variant="rectangular" height={240} sx={{ borderRadius: 1 }} />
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
    </Box>
  );
}

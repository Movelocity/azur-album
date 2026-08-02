import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  FormControl,
  InputLabel,
  LinearProgress,
  MenuItem,
  Select,
  Typography,
} from '@mui/material';
import { Folder as FolderIcon, Sync as SyncIcon } from '@mui/icons-material';
import {
  ApiError,
  getAdminSystemInfo,
  getScanJob,
  getUsers,
  triggerScan,
  type ScanJobStatus,
  type User,
} from '@/services/api';

const SCAN_STATE_LABELS: Record<string, string> = {
  waiting: '排队中',
  active: '扫描中',
  completed: '已完成',
  failed: '失败',
  delayed: '延迟中',
  paused: '已暂停',
};

export function AdminStorageSection(): React.JSX.Element {
  const [dataDir, setDataDir] = useState<string | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanJob, setScanJob] = useState<ScanJobStatus | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const pollScanJob = useCallback(
    (jobId: string) => {
      stopPolling();
      pollTimerRef.current = setInterval(() => {
        void (async () => {
          try {
            const job = await getScanJob(jobId);
            setScanJob(job);
            if (job.state === 'completed' || job.state === 'failed') {
              stopPolling();
              setIsScanning(false);
            }
          } catch (err) {
            stopPolling();
            setIsScanning(false);
            setError(err instanceof ApiError ? err.message : '获取扫描进度失败');
          }
        })();
      }, 2000);
    },
    [stopPolling]
  );

  const loadData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [systemInfo, userList] = await Promise.all([getAdminSystemInfo(), getUsers()]);
      setDataDir(systemInfo.dataDir);
      setUsers(userList);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('加载存储信息失败，请稍后重试。');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    return stopPolling;
  }, [stopPolling]);

  const handleScan = async () => {
    setIsScanning(true);
    setError(null);
    setScanJob(null);
    try {
      const { jobId } = await triggerScan(selectedUserId || undefined);
      const job = await getScanJob(jobId);
      setScanJob(job);
      if (job.state !== 'completed' && job.state !== 'failed') {
        pollScanJob(jobId);
      } else {
        setIsScanning(false);
      }
    } catch (err) {
      setIsScanning(false);
      setError(err instanceof ApiError ? err.message : '触发扫描失败');
    }
  };

  const scanResult = scanJob?.result as
    | { scannedUsers?: number; stats?: { added: number; updated: number; removed: number; skipped: number } }
    | undefined;

  return (
    <Box>
      {error && (
        <Alert severity="error" sx={{ mb: 3 }} action={<Button onClick={loadData}>重试</Button>}>
          {error}
        </Alert>
      )}

      <Card sx={{ mb: 3, borderRadius: 1 }}>
        <CardContent sx={{ p: 2.5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', mb: 1.5 }}>
            <FolderIcon sx={{ color: 'primary.main', mr: 1.5 }} />
            <Typography variant="h6" component="h2" sx={{ fontWeight: 700 }}>
              存储根目录
            </Typography>
          </Box>
          <Typography
            variant="body2"
            sx={{
              fontFamily: 'monospace',
              bgcolor: 'action.hover',
              px: 1.5,
              py: 1,
              borderRadius: 1,
              wordBreak: 'break-all',
            }}
          >
            {isLoading ? '加载中…' : (dataDir ?? '-')}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
            媒体文件位于 <code>{dataDir ? `${dataDir}/users/` : '…'}</code>
            {'{用户名}/{相册路径}/'} 下。Azur 索引磁盘上已有的目录结构；修改{' '}
            <code>DATA_DIR</code> 即切换所管理的根目录，在 <code>.env</code> 中配置后重启服务，再执行扫描重建索引。
          </Typography>
        </CardContent>
      </Card>

      <Card sx={{ borderRadius: 1 }}>
        <CardContent sx={{ p: 2.5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', mb: 1.5 }}>
            <SyncIcon sx={{ color: 'primary.main', mr: 1.5 }} />
            <Typography variant="h6" component="h2" sx={{ fontWeight: 700 }}>
              重建索引
            </Typography>
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            扫描磁盘上的媒体文件，与数据库索引同步。适用于手动添加/删除文件后刷新相册。
          </Typography>

          <FormControl fullWidth size="small" sx={{ mb: 2, maxWidth: 360, mr: 2 }}>
            <InputLabel id="scan-user-label">扫描范围</InputLabel>
            <Select
              labelId="scan-user-label"
              label="扫描范围"
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              disabled={isScanning}
            >
              <MenuItem value="">全部用户</MenuItem>
              {users.map((user) => (
                <MenuItem key={user.id} value={user.id}>
                  {user.username}
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          <Button
            variant="contained"
            startIcon={<SyncIcon />}
            onClick={() => void handleScan()}
            disabled={isScanning || isLoading}
          >
            {isScanning ? '扫描中…' : '开始扫描'}
          </Button>

          {isScanning && !scanJob && <LinearProgress sx={{ mt: 2, borderRadius: 1 }} />}

          {scanJob && (
            <Box sx={{ mt: 2 }}>
              <Typography variant="body2" color="text.secondary">
                状态：{SCAN_STATE_LABELS[scanJob.state] ?? scanJob.state}
              </Typography>
              {scanJob.state === 'active' && (
                <LinearProgress sx={{ mt: 1, borderRadius: 1 }} />
              )}
              {scanJob.state === 'failed' && scanJob.failedReason && (
                <Alert severity="error" sx={{ mt: 1 }}>
                  {scanJob.failedReason}
                </Alert>
              )}
              {scanJob.state === 'completed' && scanResult?.stats && (
                <Alert severity="success" sx={{ mt: 1 }}>
                  扫描 {scanResult.scannedUsers ?? 0} 个用户：新增 {scanResult.stats.added}、更新{' '}
                  {scanResult.stats.updated}、移除 {scanResult.stats.removed}、跳过{' '}
                  {scanResult.stats.skipped}
                </Alert>
              )}
            </Box>
          )}
        </CardContent>
      </Card>
    </Box>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  FormControl,
  FormControlLabel,
  InputLabel,
  LinearProgress,
  MenuItem,
  Select,
  Switch,
  Typography,
} from '@mui/material';
import {
  Folder as FolderIcon,
  Movie as MovieIcon,
  Sync as SyncIcon,
} from '@mui/icons-material';
import {
  ApiError,
  getAdminSystemInfo,
  getScanJob,
  getUsers,
  triggerKeyframeRescan,
  triggerScan,
  updateAdminSettings,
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
  const [keyframesEnabled, setKeyframesEnabled] = useState(false);
  const [scanCleanupEmptyAlbums, setScanCleanupEmptyAlbums] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [users, setUsers] = useState<User[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [keyframeUserId, setKeyframeUserId] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanJob, setScanJob] = useState<ScanJobStatus | null>(null);
  const [isRescanningKeyframes, setIsRescanningKeyframes] = useState(false);
  const [keyframeRescanResult, setKeyframeRescanResult] = useState<string | null>(null);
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
      setKeyframesEnabled(systemInfo.keyframesEnabled);
      setScanCleanupEmptyAlbums(systemInfo.scanCleanupEmptyAlbums);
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

  const handleKeyframesToggle = async (enabled: boolean) => {
    setIsSavingSettings(true);
    setError(null);
    try {
      const settings = await updateAdminSettings({ keyframesEnabled: enabled });
      setKeyframesEnabled(settings.keyframesEnabled);
      setScanCleanupEmptyAlbums(settings.scanCleanupEmptyAlbums);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '保存关键帧设置失败');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleScanCleanupToggle = async (enabled: boolean) => {
    setIsSavingSettings(true);
    setError(null);
    try {
      const settings = await updateAdminSettings({ scanCleanupEmptyAlbums: enabled });
      setKeyframesEnabled(settings.keyframesEnabled);
      setScanCleanupEmptyAlbums(settings.scanCleanupEmptyAlbums);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '保存扫描设置失败');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleKeyframeRescan = async () => {
    setIsRescanningKeyframes(true);
    setError(null);
    setKeyframeRescanResult(null);
    try {
      const result = await triggerKeyframeRescan(keyframeUserId || undefined);
      const scope =
        result.userId != null
          ? users.find((user) => user.id === result.userId)?.username ?? '所选用户'
          : '全部用户';
      setKeyframeRescanResult(
        `已为 ${scope} 的 ${result.enqueued} 个视频加入关键帧生成队列（共扫描 ${result.scannedUsers} 个用户）`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '触发关键帧重新扫描失败');
    } finally {
      setIsRescanningKeyframes(false);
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

      <Card sx={{ mb: 3, borderRadius: 1 }}>
        <CardContent sx={{ p: 2.5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', mb: 1.5 }}>
            <MovieIcon sx={{ color: 'primary.main', mr: 1.5 }} />
            <Typography variant="h6" component="h2" sx={{ fontWeight: 700 }}>
              视频关键帧
            </Typography>
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            关键帧用于视频详情页的时间轴预览，需要 ffmpeg。默认关闭，未安装 ffmpeg 也可正常使用；开启后新视频会自动生成，也可随时手动为已有视频重新生成。
          </Typography>

          <FormControlLabel
            control={
              <Switch
                checked={keyframesEnabled}
                onChange={(e) => void handleKeyframesToggle(e.target.checked)}
                disabled={isLoading || isSavingSettings}
              />
            }
            label="自动为新视频生成关键帧"
            sx={{ mb: 2, display: 'block' }}
          />

          <FormControl fullWidth size="small" sx={{ mb: 2, maxWidth: 360 }}>
            <InputLabel id="keyframe-user-label">重新扫描范围</InputLabel>
            <Select
              labelId="keyframe-user-label"
              label="重新扫描范围"
              value={keyframeUserId}
              onChange={(e) => setKeyframeUserId(e.target.value)}
              disabled={isRescanningKeyframes}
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
            variant="outlined"
            startIcon={<MovieIcon />}
            onClick={() => void handleKeyframeRescan()}
            disabled={isRescanningKeyframes || isLoading}
          >
            {isRescanningKeyframes ? '加入队列中…' : '重新扫描已有视频'}
          </Button>

          {keyframeRescanResult && (
            <Alert severity="success" sx={{ mt: 2 }}>
              {keyframeRescanResult}
            </Alert>
          )}
        </CardContent>
      </Card>

      <Card sx={{ mb: 3, borderRadius: 1 }}>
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

          <FormControlLabel
            control={
              <Switch
                checked={scanCleanupEmptyAlbums}
                onChange={(e) => void handleScanCleanupToggle(e.target.checked)}
                disabled={isLoading || isSavingSettings}
              />
            }
            label="扫描后自动清理空相册"
            sx={{ mb: 1, display: 'block' }}
          />
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            仅删除本次扫描新建且仍为空的相册目录；默认关闭。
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

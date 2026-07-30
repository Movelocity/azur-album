import { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Typography,
} from '@mui/material';
import {
  CheckCircle as CheckIcon,
  Close as CloseIcon,
  Error as ErrorIcon,
  HourglassEmpty as WaitingIcon,
  Refresh as RefreshIcon,
} from '@mui/icons-material';
import { apiRequest } from '@/services/api';

interface QueueJob {
  id: string;
  filename: string;
  status: string;
  progress: number;
  failedReason?: string;
}

interface QueueCounts {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
}

interface QueueStatus {
  counts: QueueCounts;
  paused: boolean;
  jobs: QueueJob[];
}

interface KeyframeQueueDialogProps {
  open: boolean;
  onClose: () => void;
}

export function KeyframeQueueDialog({ open, onClose }: KeyframeQueueDialogProps): React.JSX.Element {
  const [status, setStatus] = useState<QueueStatus | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const fetchStatus = useCallback(async () => {
    if (!open) return;
    setIsLoading(true);
    try {
      const data = await apiRequest<QueueStatus>('GET', '/admin/queue/keyframes');
      setStatus(data);
    } catch {
      // Leave previous status on error to avoid blanking the dialog.
    } finally {
      setIsLoading(false);
    }
  }, [open]);

  useEffect(() => {
    void fetchStatus();
    const interval = setInterval(() => void fetchStatus(), 5000);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  const handlePause = async () => {
    await apiRequest('POST', '/admin/queue/keyframes/pause');
    void fetchStatus();
  };

  const handleResume = async () => {
    await apiRequest('POST', '/admin/queue/keyframes/resume');
    void fetchStatus();
  };

  const handleRetry = async (jobId: string) => {
    await apiRequest('POST', `/admin/queue/keyframes/${jobId}/retry`);
    void fetchStatus();
  };

  const counts = status?.counts ?? { waiting: 0, active: 0, completed: 0, failed: 0 };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ pr: 6 }}>
        关键帧处理队列
        <IconButton
          aria-label="close"
          onClick={onClose}
          sx={{ position: 'absolute', right: 12, top: 12 }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <Box sx={{ mb: 2, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography variant="body2" color="text.secondary">
            {counts.waiting} 待处理, {counts.active} 处理中, {counts.completed} 已完成, {counts.failed} 失败
          </Typography>
          {isLoading && <CircularProgress size={16} thickness={4} />}
        </Box>
        <List dense>
          {status?.jobs.map((job) => (
            <ListItem
              key={job.id}
              secondaryAction={
                job.status === 'failed' ? (
                  <Button
                    size="small"
                    startIcon={<RefreshIcon />}
                    onClick={() => void handleRetry(job.id)}
                  >
                    重试
                  </Button>
                ) : null
              }
            >
              <ListItemIcon>
                {job.status === 'active' && <CircularProgress size={20} thickness={4} />}
                {job.status === 'completed' && <CheckIcon color="success" />}
                {job.status === 'failed' && <ErrorIcon color="error" />}
                {job.status === 'waiting' && <WaitingIcon color="disabled" />}
              </ListItemIcon>
              <ListItemText
                primary={job.filename}
                secondary={
                  job.status === 'failed'
                    ? job.failedReason ?? '处理失败'
                    : job.status === 'active'
                      ? `${Math.round(job.progress ?? 0)}%`
                      : job.status === 'completed'
                        ? '已完成'
                        : '等待中'
                }
              />
            </ListItem>
          ))}
          {(status?.jobs.length ?? 0) === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>
              队列中没有关键帧任务
            </Typography>
          )}
        </List>
      </DialogContent>
      <DialogActions>
        <Button onClick={status?.paused ? handleResume : handlePause} variant="contained">
          {status?.paused ? '恢复队列' : '暂停队列'}
        </Button>
        <Button onClick={onClose}>关闭</Button>
      </DialogActions>
    </Dialog>
  );
}

import { useEffect, useRef, useState } from 'react';
import {
  Box,
  IconButton,
  Paper,
  Typography,
} from '@mui/material';
import {
  CheckCircle as CheckIcon,
  Close as CloseIcon,
  ExpandLess as ExpandLessIcon,
  ExpandMore as ExpandMoreIcon,
  Image as ImageIcon,
  Pause as PauseIcon,
  PlayArrow as PlayIcon,
} from '@mui/icons-material';
import { alpha } from '@mui/material/styles';
import type { UploadItem } from '@/hooks/useUploadQueue';

function formatSpeed(bytesPerSecond: number): string {
  if (bytesPerSecond <= 0) return '0KB/S';
  if (bytesPerSecond < 1024) return `${bytesPerSecond.toFixed(0)}B/S`;
  if (bytesPerSecond < 1024 * 1024) return `${(bytesPerSecond / 1024).toFixed(0)}KB/S`;
  return `${(bytesPerSecond / (1024 * 1024)).toFixed(1)}MB/S`;
}

function formatCompactBytes(bytes: number): string {
  if (bytes === 0) return '0B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const value = bytes / k ** i;
  return `${i === 0 ? value : value.toFixed(0)}${sizes[i]}`;
}

interface UploadProgressPanelProps {
  uploads: UploadItem[];
  globalPaused: boolean;
  onPauseAll: () => void;
  onResumeAll: () => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onClose: () => void;
  allFinished: boolean;
}

const AUTO_COLLAPSE_DELAY_MS = 5000;

export function UploadProgressPanel({
  uploads,
  globalPaused,
  onPauseAll,
  onResumeAll,
  onPause,
  onResume,
  onCancel,
  onClose,
  allFinished,
}: UploadProgressPanelProps): React.JSX.Element | null {
  const [expanded, setExpanded] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  const prevUploadsLengthRef = useRef(0);
  const collapseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearCollapseTimer = () => {
    if (collapseTimerRef.current) {
      clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (uploads.length > prevUploadsLengthRef.current) {
      setDismissed(false);
      setExpanded(true);
    }
    prevUploadsLengthRef.current = uploads.length;
  }, [uploads.length]);

  useEffect(() => {
    if (!allFinished || uploads.length === 0) {
      clearCollapseTimer();
      return;
    }

    clearCollapseTimer();
    collapseTimerRef.current = setTimeout(() => {
      setExpanded(false);
    }, AUTO_COLLAPSE_DELAY_MS);

    return clearCollapseTimer;
  }, [allFinished, uploads.length]);

  if (uploads.length === 0 || dismissed) {
    return null;
  }

  const completedCount = uploads.filter((u) => u.status === 'success').length;
  const hasActive = uploads.some((u) => u.status === 'uploading' || u.status === 'pending' || u.status === 'paused');

  const headerTitle = allFinished
    ? `上传完成 (${completedCount}/${uploads.length})`
    : `正在上传 (${completedCount}/${uploads.length})`;

  const handleClose = () => {
    if (hasActive) {
      setExpanded(false);
      return;
    }
    onClose();
    setDismissed(true);
  };

  return (
    <Paper
      elevation={8}
      sx={{
        position: 'fixed',
        bottom: { xs: 'calc(88px + env(safe-area-inset-bottom, 0px))', md: 24 },
        right: { xs: 16, md: 24 },
        width: { xs: 'calc(100% - 32px)', sm: 420 },
        maxWidth: 420,
        zIndex: (theme) => theme.zIndex.snackbar,
        borderRadius: 2,
        overflow: 'hidden',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          px: 2,
          py: 1.25,
          borderBottom: expanded ? 1 : 0,
          borderColor: 'divider',
          gap: 1,
        }}
      >
        <Typography variant="subtitle2" sx={{ fontWeight: 600, flex: 1 }} noWrap>
          {headerTitle}
        </Typography>
        {hasActive && expanded && (
          <Typography
            component="button"
            variant="body2"
            onClick={globalPaused ? onResumeAll : onPauseAll}
            sx={{
              border: 'none',
              background: 'none',
              cursor: 'pointer',
              color: 'primary.main',
              fontWeight: 500,
              p: 0,
              '&:hover': { textDecoration: 'underline' },
            }}
          >
            {globalPaused ? '全部继续' : '全部暂停'}
          </Typography>
        )}
        <IconButton size="small" onClick={() => setExpanded((prev) => !prev)} aria-label={expanded ? '折叠' : '展开'}>
          {expanded ? <ExpandMoreIcon fontSize="small" /> : <ExpandLessIcon fontSize="small" />}
        </IconButton>
        <IconButton size="small" onClick={handleClose} aria-label="关闭">
          <CloseIcon fontSize="small" />
        </IconButton>
      </Box>

      {expanded && (
        <>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: '1fr 64px 1fr auto',
              gap: 1,
              px: 2,
              py: 0.75,
              bgcolor: 'grey.50',
            }}
          >
            <Typography variant="caption" color="text.secondary">
              文件名
            </Typography>
            <Typography variant="caption" color="text.secondary">
              大小
            </Typography>
            <Typography variant="caption" color="text.secondary">
              状态
            </Typography>
            <Box sx={{ width: 56 }} />
          </Box>

          <Box sx={{ maxHeight: 280, overflowY: 'auto', p: 1.5, display: 'flex', flexDirection: 'column', gap: 1 }}>
            {uploads.map((item) => (
              <UploadRow
                key={item.id}
                item={item}
                onPause={onPause}
                onResume={onResume}
                onCancel={onCancel}
              />
            ))}
          </Box>
        </>
      )}
    </Paper>
  );
}

interface UploadRowProps {
  item: UploadItem;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
}

function UploadRow({ item, onPause, onResume, onCancel }: UploadRowProps): React.JSX.Element {
  const isActive = item.status === 'uploading' || item.status === 'pending' || item.status === 'paused';

  let statusText = '';
  if (item.status === 'success') {
    statusText = '上传完成';
  } else if (item.status === 'error') {
    statusText = item.error ?? '上传失败';
  } else if (item.status === 'paused') {
    statusText = `已暂停 ${Math.round(item.progress)}%`;
  } else if (item.status === 'pending') {
    statusText = '等待中';
  } else {
    statusText = `${Math.round(item.progress)}%(${formatSpeed(item.speed)})`;
  }

  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateColumns: 'auto 1fr 64px 1fr auto',
        gap: 1,
        alignItems: 'center',
        bgcolor: (theme) => alpha(theme.palette.primary.main, 0.08),
        borderRadius: 1.5,
        px: 1.25,
        py: 1,
      }}
    >
      <Box
        sx={{
          width: 36,
          height: 36,
          borderRadius: 1,
          bgcolor: 'primary.main',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <ImageIcon sx={{ color: 'common.white', fontSize: 20 }} />
      </Box>

      <Typography variant="body2" noWrap title={item.file.name}>
        {item.file.name}
      </Typography>

      <Typography variant="caption" color="text.secondary" noWrap>
        {formatCompactBytes(item.bytesTotal)}
      </Typography>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
        {item.status === 'success' && <CheckIcon color="primary" sx={{ fontSize: 18, flexShrink: 0 }} />}
        <Typography
          variant="caption"
          color={item.status === 'error' ? 'error' : 'text.secondary'}
          noWrap
          title={statusText}
        >
          {statusText}
        </Typography>
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, width: 56, justifyContent: 'flex-end' }}>
        {isActive && item.status !== 'pending' && (
          <IconButton
            size="small"
            onClick={() => (item.status === 'paused' ? onResume(item.id) : onPause(item.id))}
            aria-label={item.status === 'paused' ? '继续' : '暂停'}
            sx={{ p: 0.5 }}
          >
            {item.status === 'paused' ? <PlayIcon fontSize="small" /> : <PauseIcon fontSize="small" />}
          </IconButton>
        )}
        {isActive && (
          <IconButton size="small" onClick={() => onCancel(item.id)} aria-label="取消" sx={{ p: 0.5 }}>
            <CloseIcon fontSize="small" />
          </IconButton>
        )}
      </Box>
    </Box>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  Radio,
  RadioGroup,
  Slider,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  ApiError,
  commitKeyframesFromSamples,
  createKeyframeSamples,
  deleteKeyframeSamples,
  generateKeyframes,
  getKeyframeJobStatus,
  getKeyframeSampleImageUrl,
  type KeyframeSampleMeta,
} from '@/services/api';

const SELECT_MIN = 6;
const SELECT_MAX = 12;
const SAMPLE_COUNT_MAX = 48;

type Mode = 'auto' | 'manual';
type Phase = 'choose' | 'auto-running' | 'manual-pick';

interface KeyframeGenerateDialogProps {
  open: boolean;
  assetId: string;
  duration: number;
  onClose: () => void;
  onCompleted: () => void;
  /** Called once an auto-generate job has been enqueued (for background refresh). */
  onQueued?: () => void;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSeconds = Math.floor(seconds);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function defaultIntervalSeconds(duration: number): number {
  if (!(duration > 0)) return 5;
  // Aim for ~18 candidates within [6, 48].
  const target = 18;
  const raw = duration / target;
  return Math.max(0.5, Math.round(raw * 10) / 10);
}

function estimateSampleCount(duration: number, intervalSeconds: number): number {
  if (!(duration > 0) || !(intervalSeconds > 0)) return 0;
  return Math.max(1, Math.floor(duration / intervalSeconds));
}

function sampleImageSrc(assetId: string, index: number): string {
  return getKeyframeSampleImageUrl(assetId, index);
}

export function KeyframeGenerateDialog({
  open,
  assetId,
  duration,
  onClose,
  onCompleted,
  onQueued,
}: KeyframeGenerateDialogProps): React.JSX.Element {
  const [mode, setMode] = useState<Mode>('auto');
  const [phase, setPhase] = useState<Phase>('choose');
  const [intervalSeconds, setIntervalSeconds] = useState(() => defaultIntervalSeconds(duration));
  const [intervalInput, setIntervalInput] = useState(() => String(defaultIntervalSeconds(duration)));
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [samples, setSamples] = useState<KeyframeSampleMeta | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [autoStatus, setAutoStatus] = useState<string | null>(null);
  const pollAbortRef = useRef<AbortController | null>(null);

  const estimatedCount = useMemo(
    () => estimateSampleCount(duration, intervalSeconds),
    [duration, intervalSeconds],
  );

  const intervalValid =
    estimatedCount >= SELECT_MIN && estimatedCount <= SAMPLE_COUNT_MAX;

  const resetState = useCallback(() => {
    const nextInterval = defaultIntervalSeconds(duration);
    setMode('auto');
    setPhase('choose');
    setIntervalSeconds(nextInterval);
    setIntervalInput(String(nextInterval));
    setSelected(new Set());
    setSamples(null);
    setBusy(false);
    setError(null);
    setAutoStatus(null);
  }, [duration]);

  useEffect(() => {
    if (open) {
      resetState();
    }
    return () => {
      pollAbortRef.current?.abort();
    };
  }, [open, resetState]);

  const applyInterval = useCallback((value: number) => {
    if (!Number.isFinite(value) || value <= 0) return;
    const rounded = Math.round(value * 10) / 10;
    setIntervalSeconds(rounded);
    setIntervalInput(String(rounded));
  }, []);

  const handleClose = useCallback(() => {
    if (busy && phase !== 'auto-running') return;
    if (samples && phase === 'manual-pick') {
      void deleteKeyframeSamples(assetId).catch(() => undefined);
    }
    onClose();
  }, [assetId, busy, onClose, phase, samples]);

  const pollJob = useCallback(
    async (jobId: string, signal: AbortSignal) => {
      for (let attempt = 0; attempt < 180; attempt++) {
        if (signal.aborted) return;
        const status = await getKeyframeJobStatus(assetId, jobId);
        if (signal.aborted) return;
        if (status.status === 'completed') {
          setAutoStatus('关键帧已生成');
          onCompleted();
          onClose();
          return;
        }
        if (status.status === 'failed') {
          throw new ApiError('KEYFRAME_FAILED', status.failedReason ?? '关键帧生成失败');
        }
        if (status.status === 'paused') {
          setAutoStatus('队列已暂停，等待恢复…');
        } else if (status.status === 'active') {
          setAutoStatus(`正在提取关键帧… ${Math.round(status.progress ?? 0)}%`);
        } else {
          setAutoStatus('已加入队列，等待处理…');
        }
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      throw new ApiError('KEYFRAME_TIMEOUT', '等待关键帧任务超时，请稍后刷新页面查看');
    },
    [assetId, onClose, onCompleted],
  );

  const handleStartAuto = useCallback(async () => {
    setBusy(true);
    setError(null);
    setPhase('auto-running');
    setAutoStatus('正在提交任务…');
    pollAbortRef.current?.abort();
    const abort = new AbortController();
    pollAbortRef.current = abort;
    try {
      const { jobId } = await generateKeyframes(assetId);
      onQueued?.();
      await pollJob(jobId, abort.signal);
    } catch (err) {
      if (abort.signal.aborted) return;
      setPhase('choose');
      setError(err instanceof ApiError ? err.message : '提交关键帧任务失败');
    } finally {
      if (!abort.signal.aborted) {
        setBusy(false);
      }
    }
  }, [assetId, onQueued, pollJob]);

  const handleExtractSamples = useCallback(async () => {
    if (!intervalValid) return;
    setBusy(true);
    setError(null);
    try {
      const meta = await createKeyframeSamples(assetId, intervalSeconds);
      setSamples(meta);
      setSelected(new Set());
      setPhase('manual-pick');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '截取候选帧失败');
    } finally {
      setBusy(false);
    }
  }, [assetId, intervalSeconds, intervalValid]);

  const toggleSample = useCallback((index: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(index)) {
        next.delete(index);
      } else if (next.size < SELECT_MAX) {
        next.add(index);
      }
      return next;
    });
  }, []);

  const handleCommit = useCallback(async () => {
    if (selected.size < SELECT_MIN || selected.size > SELECT_MAX) return;
    setBusy(true);
    setError(null);
    try {
      await commitKeyframesFromSamples(assetId, [...selected]);
      setSamples(null);
      onCompleted();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '保存关键帧失败');
    } finally {
      setBusy(false);
    }
  }, [assetId, onClose, onCompleted, selected]);

  const handleBackToChoose = useCallback(() => {
    if (busy) return;
    if (samples) {
      void deleteKeyframeSamples(assetId).catch(() => undefined);
    }
    setSamples(null);
    setSelected(new Set());
    setPhase('choose');
    setError(null);
  }, [assetId, busy, samples]);

  const minInterval = duration > 0 ? Math.max(0.5, Math.ceil((duration / SAMPLE_COUNT_MAX) * 10) / 10) : 0.5;
  const maxInterval = duration > 0 ? Math.max(minInterval, Math.floor((duration / SELECT_MIN) * 10) / 10) : 60;

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth={phase === 'manual-pick' ? 'md' : 'sm'}>
      <DialogTitle>生成关键帧</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 0.5 }}>
          {error && <Alert severity="error">{error}</Alert>}

          {phase === 'choose' && (
            <>
              <FormControl>
                <RadioGroup
                  value={mode}
                  onChange={(event) => setMode(event.target.value as Mode)}
                >
                  <FormControlLabel
                    value="auto"
                    control={<Radio />}
                    label="自动提取（聚类算法，后台队列异步处理）"
                  />
                  <FormControlLabel
                    value="manual"
                    control={<Radio />}
                    label="按间隔截取候选帧，手动选择关键帧"
                  />
                </RadioGroup>
              </FormControl>

              {mode === 'manual' && (
                <Box>
                  <Typography variant="body2" color="text.secondary" gutterBottom>
                    截取间隔（秒）。预计约 {estimatedCount} 帧
                    {!intervalValid && '（需在 6–48 之间）'}
                  </Typography>
                  <Stack direction="row" spacing={2} alignItems="center">
                    <Slider
                      value={Math.min(maxInterval, Math.max(minInterval, intervalSeconds))}
                      min={minInterval}
                      max={maxInterval}
                      step={0.5}
                      onChange={(_, value) => applyInterval(value as number)}
                      valueLabelDisplay="auto"
                      sx={{ flex: 1 }}
                    />
                    <TextField
                      size="small"
                      label="间隔"
                      value={intervalInput}
                      onChange={(event) => {
                        setIntervalInput(event.target.value);
                        const parsed = Number(event.target.value);
                        if (Number.isFinite(parsed) && parsed > 0) {
                          setIntervalSeconds(parsed);
                        }
                      }}
                      onBlur={() => applyInterval(Number(intervalInput))}
                      sx={{ width: 96 }}
                      inputProps={{ inputMode: 'decimal' }}
                    />
                  </Stack>
                  {duration > 0 && (
                    <Typography variant="caption" color="text.secondary">
                      视频时长 {formatTime(duration)}，可选间隔约 {minInterval}s – {maxInterval}s
                    </Typography>
                  )}
                </Box>
              )}

              <Typography variant="body2" color="text.secondary">
                即使未开启自动关键帧队列，本次手动请求仍会处理。手动选择需选满 {SELECT_MIN}–{SELECT_MAX} 帧。
              </Typography>
            </>
          )}

          {phase === 'auto-running' && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 2 }}>
              <CircularProgress size={28} />
              <Typography variant="body2">{autoStatus ?? '处理中…'}</Typography>
            </Box>
          )}

          {phase === 'manual-pick' && samples && (
            <>
              <Typography variant="body2" color="text.secondary">
                已选 {selected.size} / {SELECT_MIN}–{SELECT_MAX}（共 {samples.count} 候选帧）
              </Typography>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
                  gap: 1.5,
                  maxHeight: '50vh',
                  overflowY: 'auto',
                  pr: 0.5,
                }}
              >
                {Array.from({ length: samples.count }, (_, index) => {
                  const checked = selected.has(index);
                  const disabled = !checked && selected.size >= SELECT_MAX;
                  return (
                    <Box
                      key={index}
                      component="button"
                      type="button"
                      onClick={() => toggleSample(index)}
                      disabled={disabled && !checked}
                      sx={{
                        position: 'relative',
                        border: 2,
                        borderColor: checked ? 'primary.main' : 'divider',
                        borderRadius: 1,
                        p: 0,
                        bgcolor: 'background.paper',
                        cursor: disabled && !checked ? 'not-allowed' : 'pointer',
                        opacity: disabled && !checked ? 0.45 : 1,
                        overflow: 'hidden',
                        textAlign: 'left',
                      }}
                    >
                      <Box
                        component="img"
                        src={sampleImageSrc(assetId, index)}
                        alt={`Sample at ${formatTime(samples.timestamps[index] ?? 0)}`}
                        loading="lazy"
                        sx={{ width: '100%', aspectRatio: '16 / 9', objectFit: 'cover', display: 'block' }}
                      />
                      <Box
                        sx={{
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          bottom: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          px: 0.5,
                          py: 0.25,
                          bgcolor: 'transparent',
                          backgroundImage:
                            'linear-gradient(to top, rgba(0,0,0,0.35), rgba(0,0,0,0))',
                          pointerEvents: 'none',
                        }}
                      >
                        <Typography
                          variant="caption"
                          sx={{
                            color: 'common.white',
                            textShadow: '0 1px 2px rgba(0,0,0,0.7)',
                            fontWeight: 500,
                          }}
                        >
                          {formatTime(samples.timestamps[index] ?? 0)}
                        </Typography>
                        <Checkbox
                          size="small"
                          checked={checked}
                          tabIndex={-1}
                          disableRipple
                          sx={{
                            pointerEvents: 'none',
                            color: 'common.white',
                            p: 0.25,
                            '&.Mui-checked': { color: 'primary.light' },
                          }}
                        />
                      </Box>
                    </Box>
                  );
                })}
              </Box>
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        {phase === 'manual-pick' ? (
          <>
            <Button onClick={handleBackToChoose} disabled={busy}>
              返回
            </Button>
            <Button
              variant="contained"
              onClick={() => void handleCommit()}
              disabled={busy || selected.size < SELECT_MIN || selected.size > SELECT_MAX}
            >
              {busy ? '保存中…' : '确认关键帧'}
            </Button>
          </>
        ) : phase === 'auto-running' ? (
          <Button onClick={handleClose}>
            后台继续
          </Button>
        ) : (
          <>
            <Button onClick={handleClose} disabled={busy}>
              取消
            </Button>
            {mode === 'auto' ? (
              <Button variant="contained" onClick={() => void handleStartAuto()} disabled={busy}>
                提交任务
              </Button>
            ) : (
              <Button
                variant="contained"
                onClick={() => void handleExtractSamples()}
                disabled={busy || !intervalValid}
              >
                {busy ? '截取中…' : '截取候选帧'}
              </Button>
            )}
          </>
        )}
      </DialogActions>
    </Dialog>
  );
}

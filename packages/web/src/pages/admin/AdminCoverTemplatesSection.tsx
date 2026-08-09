import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  Add as AddIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  DashboardCustomize as TemplateIcon,
} from '@mui/icons-material';
import { CoverLayoutPreview } from '@/components/CoverLayoutPreview';
import {
  ApiError,
  createCoverTemplate,
  deleteCoverTemplate,
  listCoverTemplates,
  updateCoverTemplate,
  type CoverSlot,
  type CoverTemplate,
} from '@/services/api';

const PRESETS: { label: string; gridSize: number; slots: CoverSlot[] }[] = [
  {
    label: '四宫格',
    gridSize: 2,
    slots: [
      { x: 0, y: 0, w: 1, h: 1 },
      { x: 1, y: 0, w: 1, h: 1 },
      { x: 0, y: 1, w: 1, h: 1 },
      { x: 1, y: 1, w: 1, h: 1 },
    ],
  },
  {
    label: '左大右二',
    gridSize: 2,
    slots: [
      { x: 0, y: 0, w: 1, h: 2 },
      { x: 1, y: 0, w: 1, h: 1 },
      { x: 1, y: 1, w: 1, h: 1 },
    ],
  },
  {
    label: '上一下二',
    gridSize: 2,
    slots: [
      { x: 0, y: 0, w: 2, h: 1 },
      { x: 0, y: 1, w: 1, h: 1 },
      { x: 1, y: 1, w: 1, h: 1 },
    ],
  },
  {
    label: '横三',
    gridSize: 3,
    slots: [
      { x: 0, y: 0, w: 1, h: 3 },
      { x: 1, y: 0, w: 1, h: 3 },
      { x: 2, y: 0, w: 1, h: 3 },
    ],
  },
  {
    label: '六宫格',
    gridSize: 3,
    slots: [
      { x: 0, y: 0, w: 1, h: 1 },
      { x: 1, y: 0, w: 1, h: 1 },
      { x: 2, y: 0, w: 1, h: 1 },
      { x: 0, y: 1, w: 1, h: 1 },
      { x: 1, y: 1, w: 1, h: 1 },
      { x: 2, y: 1, w: 1, h: 1 },
    ],
  },
];

const SLOT_COLORS = [
  '#5b8def',
  '#48a89d',
  '#d4a017',
  '#c45c6a',
  '#7b6bb0',
  '#3d8b6e',
  '#c47a3a',
  '#5a7a9a',
];

function cellOccupied(slots: CoverSlot[], x: number, y: number, ignoreIndex = -1): boolean {
  return slots.some((slot, i) => {
    if (i === ignoreIndex) return false;
    return x >= slot.x && x < slot.x + slot.w && y >= slot.y && y < slot.y + slot.h;
  });
}

function normalizeRect(a: { x: number; y: number }, b: { x: number; y: number }): CoverSlot {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.abs(a.x - b.x) + 1,
    h: Math.abs(a.y - b.y) + 1,
  };
}

function rectOverlaps(slots: CoverSlot[], rect: CoverSlot): boolean {
  return slots.some((slot) => {
    const overlapX = rect.x < slot.x + slot.w && rect.x + rect.w > slot.x;
    const overlapY = rect.y < slot.y + slot.h && rect.y + rect.h > slot.y;
    return overlapX && overlapY;
  });
}

type EditorState = {
  id?: string;
  name: string;
  gridSize: number;
  slots: CoverSlot[];
};

export function AdminCoverTemplatesSection(): React.JSX.Element {
  const [templates, setTemplates] = useState<CoverTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragCurrent, setDragCurrent] = useState<{ x: number; y: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchTemplates = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await listCoverTemplates();
      setTemplates(rows);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '加载封面模版失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchTemplates();
  }, [fetchTemplates]);

  const openCreate = () => {
    setEditor({ name: '', gridSize: 6, slots: [] });
    setSelectedSlot(null);
    setDragStart(null);
    setDragCurrent(null);
    setEditorOpen(true);
  };

  const openEdit = (tpl: CoverTemplate) => {
    setEditor({
      id: tpl.id,
      name: tpl.name,
      gridSize: tpl.gridSize,
      slots: tpl.slots.map((s) => ({ ...s })),
    });
    setSelectedSlot(null);
    setDragStart(null);
    setDragCurrent(null);
    setEditorOpen(true);
  };

  const draftSlot = useMemo(() => {
    if (!dragStart || !dragCurrent) return null;
    return normalizeRect(dragStart, dragCurrent);
  }, [dragStart, dragCurrent]);

  const handleCellPointerDown = (x: number, y: number) => {
    if (!editor) return;
    if (cellOccupied(editor.slots, x, y)) {
      const idx = editor.slots.findIndex(
        (slot) => x >= slot.x && x < slot.x + slot.w && y >= slot.y && y < slot.y + slot.h
      );
      setSelectedSlot(idx >= 0 ? idx : null);
      return;
    }
    setSelectedSlot(null);
    setDragStart({ x, y });
    setDragCurrent({ x, y });
  };

  const handleCellPointerEnter = (x: number, y: number) => {
    if (!dragStart) return;
    setDragCurrent({ x, y });
  };

  const finishDrag = () => {
    if (!editor || !dragStart || !dragCurrent) {
      setDragStart(null);
      setDragCurrent(null);
      return;
    }
    const rect = normalizeRect(dragStart, dragCurrent);
    setDragStart(null);
    setDragCurrent(null);
    if (rectOverlaps(editor.slots, rect)) {
      setError('方块不能与已有区域重叠');
      return;
    }
    setEditor({ ...editor, slots: [...editor.slots, rect] });
    setSelectedSlot(editor.slots.length);
    setError(null);
  };

  const removeSelectedSlot = () => {
    if (!editor || selectedSlot === null) return;
    setEditor({
      ...editor,
      slots: editor.slots.filter((_, i) => i !== selectedSlot),
    });
    setSelectedSlot(null);
  };

  const applyPreset = (preset: (typeof PRESETS)[number]) => {
    if (!editor) return;
    setEditor({
      ...editor,
      gridSize: preset.gridSize,
      slots: preset.slots.map((s) => ({ ...s })),
      name: editor.name || preset.label,
    });
    setSelectedSlot(null);
  };

  const handleSave = async () => {
    if (!editor) return;
    if (!editor.name.trim()) {
      setError('请填写模版名称');
      return;
    }
    if (editor.slots.length === 0) {
      setError('请至少添加一个方块');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editor.id) {
        await updateCoverTemplate(editor.id, {
          name: editor.name.trim(),
          gridSize: editor.gridSize,
          slots: editor.slots,
        });
      } else {
        await createCoverTemplate({
          name: editor.name.trim(),
          gridSize: editor.gridSize,
          slots: editor.slots,
        });
      }
      setEditorOpen(false);
      await fetchTemplates();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '保存模版失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      await deleteCoverTemplate(deleteId);
      setDeleteId(null);
      await fetchTemplates();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '删除模版失败');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Box>
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            封面模版
          </Typography>
          <Typography variant="body2" color="text.secondary">
            在标准封面格子中编排方块，用户设置相册封面时可选用模版拼图。
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
          新建模版
        </Button>
      </Stack>

      {error && !editorOpen && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {loading ? (
        <Typography color="text.secondary">加载中…</Typography>
      ) : templates.length === 0 ? (
        <Card variant="outlined">
          <CardContent sx={{ textAlign: 'center', py: 6 }}>
            <TemplateIcon sx={{ fontSize: 48, color: 'action.disabled', mb: 1 }} />
            <Typography color="text.secondary">还没有封面模版，先创建一个吧。</Typography>
          </CardContent>
        </Card>
      ) : (
        <Stack spacing={1.5}>
          {templates.map((tpl) => (
            <Card key={tpl.id} variant="outlined">
              <CardContent sx={{ display: 'flex', gap: 2, alignItems: 'center', py: 1.5, '&:last-child': { pb: 1.5 } }}>
                <CoverLayoutPreview gridSize={tpl.gridSize} slots={tpl.slots} size={88} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="subtitle1" fontWeight={700} noWrap>
                    {tpl.name}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {tpl.slots.length} 张图 · {tpl.gridSize}×{tpl.gridSize} 网格
                  </Typography>
                </Box>
                <IconButton aria-label="编辑" onClick={() => openEdit(tpl)}>
                  <EditIcon />
                </IconButton>
                <IconButton aria-label="删除" color="error" onClick={() => setDeleteId(tpl.id)}>
                  <DeleteIcon />
                </IconButton>
              </CardContent>
            </Card>
          ))}
        </Stack>
      )}

      <Dialog open={editorOpen} onClose={() => !saving && setEditorOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>{editor?.id ? '编辑封面模版' : '新建封面模版'}</DialogTitle>
        <DialogContent>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
              {error}
            </Alert>
          )}
          {editor && (
            <Stack spacing={2} sx={{ mt: 1 }}>
              <TextField
                label="模版名称"
                value={editor.name}
                onChange={(e) => setEditor({ ...editor, name: e.target.value })}
                fullWidth
                autoFocus
              />

              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="flex-start">
                <FormControl size="small" sx={{ minWidth: 120 }}>
                  <InputLabel id="grid-size-label">网格</InputLabel>
                  <Select
                    labelId="grid-size-label"
                    label="网格"
                    value={editor.gridSize}
                    onChange={(e) => {
                      const gridSize = Number(e.target.value);
                      setEditor({ ...editor, gridSize, slots: [] });
                      setSelectedSlot(null);
                    }}
                  >
                    {[2, 3, 4, 6, 8, 12].map((n) => (
                      <MenuItem key={n} value={n}>
                        {n}×{n}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                  {PRESETS.map((preset) => (
                    <Button key={preset.label} size="small" variant="outlined" onClick={() => applyPreset(preset)}>
                      {preset.label}
                    </Button>
                  ))}
                </Stack>
              </Stack>

              <Typography variant="body2" color="text.secondary">
                在空白格子上拖拽框选添加方块；点击已有方块可选中后删除。顺序即拼图时的选图顺序。
              </Typography>

              <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} alignItems="flex-start">
                <Box
                  onPointerUp={finishDrag}
                  onPointerLeave={() => {
                    if (dragStart) finishDrag();
                  }}
                  sx={{
                    width: 320,
                    height: 320,
                    position: 'relative',
                    bgcolor: 'action.hover',
                    border: 1,
                    borderColor: 'divider',
                    borderRadius: 1,
                    overflow: 'hidden',
                    userSelect: 'none',
                    touchAction: 'none',
                  }}
                >
                  {Array.from({ length: editor.gridSize * editor.gridSize }).map((_, i) => {
                    const x = i % editor.gridSize;
                    const y = Math.floor(i / editor.gridSize);
                    const cell = 100 / editor.gridSize;
                    return (
                      <Box
                        key={i}
                        onPointerDown={() => handleCellPointerDown(x, y)}
                        onPointerEnter={() => handleCellPointerEnter(x, y)}
                        sx={{
                          position: 'absolute',
                          left: `${x * cell}%`,
                          top: `${y * cell}%`,
                          width: `${cell}%`,
                          height: `${cell}%`,
                          borderRight: '1px solid',
                          borderBottom: '1px solid',
                          borderColor: 'divider',
                          boxSizing: 'border-box',
                          cursor: 'crosshair',
                        }}
                      />
                    );
                  })}
                  <Box sx={{ pointerEvents: 'none', position: 'absolute', inset: 0, zIndex: 1 }}>
                    {editor.slots.map((slot, index) => {
                      const cellPct = 100 / editor.gridSize;
                      return (
                        <Box
                          key={index}
                          sx={{
                            position: 'absolute',
                            left: `${slot.x * cellPct}%`,
                            top: `${slot.y * cellPct}%`,
                            width: `${slot.w * cellPct}%`,
                            height: `${slot.h * cellPct}%`,
                            bgcolor: SLOT_COLORS[index % SLOT_COLORS.length],
                            opacity: selectedSlot === index ? 1 : 0.85,
                            outline: selectedSlot === index ? '2px solid #111' : '1px solid rgba(0,0,0,0.2)',
                            outlineOffset: -1,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Typography variant="caption" sx={{ color: '#fff', fontWeight: 700 }}>
                            {index + 1}
                          </Typography>
                        </Box>
                      );
                    })}
                  </Box>
                  {draftSlot && (
                    <Box
                      sx={{
                        position: 'absolute',
                        left: `${(draftSlot.x * 100) / editor.gridSize}%`,
                        top: `${(draftSlot.y * 100) / editor.gridSize}%`,
                        width: `${(draftSlot.w * 100) / editor.gridSize}%`,
                        height: `${(draftSlot.h * 100) / editor.gridSize}%`,
                        bgcolor: 'primary.main',
                        opacity: 0.35,
                        outline: '2px dashed',
                        outlineColor: 'primary.main',
                        pointerEvents: 'none',
                        zIndex: 2,
                      }}
                    />
                  )}
                </Box>

                <Box sx={{ flex: 1 }}>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    方块列表（{editor.slots.length}）
                  </Typography>
                  {editor.slots.length === 0 ? (
                    <Typography variant="body2" color="text.secondary">
                      暂无方块
                    </Typography>
                  ) : (
                    <Stack spacing={1}>
                      {editor.slots.map((slot, index) => (
                        <Box
                          key={index}
                          onClick={() => setSelectedSlot(index)}
                          sx={{
                            px: 1.5,
                            py: 1,
                            borderRadius: 1,
                            border: 1,
                            borderColor: selectedSlot === index ? 'primary.main' : 'divider',
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <Typography variant="body2">
                            #{index + 1} · ({slot.x},{slot.y}) {slot.w}×{slot.h}
                          </Typography>
                          {selectedSlot === index && (
                            <Button size="small" color="error" onClick={removeSelectedSlot}>
                              删除
                            </Button>
                          )}
                        </Box>
                      ))}
                    </Stack>
                  )}
                  {selectedSlot !== null && (
                    <Button sx={{ mt: 1 }} color="error" startIcon={<DeleteIcon />} onClick={removeSelectedSlot}>
                      删除选中方块
                    </Button>
                  )}
                </Box>
              </Stack>
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditorOpen(false)} disabled={saving}>
            取消
          </Button>
          <Button variant="contained" onClick={() => void handleSave()} disabled={saving}>
            保存
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(deleteId)} onClose={() => !deleting && setDeleteId(null)}>
        <DialogTitle>删除模版？</DialogTitle>
        <DialogContent>
          <Typography>删除后不影响已生成的相册封面，但用户将无法再选用此模版。</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteId(null)} disabled={deleting}>
            取消
          </Button>
          <Button color="error" variant="contained" onClick={() => void handleDelete()} disabled={deleting}>
            删除
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

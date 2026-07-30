import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  createTag,
  deleteTag,
  getAssetsByTag,
  getTags,
  updateTag,
  type Tag,
} from '@/services/api';
import { MediaCard } from '@/components/MediaCard';
import { MediaLightbox } from '@/components/MediaLightbox';
import type { Asset } from './AlbumDetail';

const PRESET_COLORS = [
  '#ef4444',
  '#f97316',
  '#f59e0b',
  '#84cc16',
  '#10b981',
  '#06b6d4',
  '#3b82f6',
  '#6366f1',
  '#8b5cf6',
  '#d946ef',
  '#f43f5e',
  '#64748b',
];

function EditIcon(props: React.SVGProps<SVGSVGElement>): React.JSX.Element {
  return (
    <svg {...props} viewBox="0 0 24 24" fill="currentColor">
      <path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z" />
    </svg>
  );
}

function DeleteIcon(props: React.SVGProps<SVGSVGElement>): React.JSX.Element {
  return (
    <svg {...props} viewBox="0 0 24 24" fill="currentColor">
      <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
    </svg>
  );
}

export function Tags(): React.JSX.Element {
  const [tags, setTags] = useState<Tag[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTag, setEditingTag] = useState<Tag | null>(null);
  const [formName, setFormName] = useState('');
  const [formColor, setFormColor] = useState(PRESET_COLORS[0]);
  const [isSaving, setIsSaving] = useState(false);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [tagToDelete, setTagToDelete] = useState<Tag | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [detailTag, setDetailTag] = useState<Tag | null>(null);
  const [detailAssets, setDetailAssets] = useState<Asset[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailLightboxIndex, setDetailLightboxIndex] = useState<number | null>(null);

  const loadTags = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getTags(true);
      setTags(data);
    } catch (err) {
      setError('Failed to load tags');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadTags();
  }, []);

  const openCreateDialog = () => {
    setEditingTag(null);
    setFormName('');
    setFormColor(PRESET_COLORS[0]);
    setDialogOpen(true);
  };

  const openEditDialog = (tag: Tag) => {
    setEditingTag(tag);
    setFormName(tag.name);
    setFormColor(tag.color ?? PRESET_COLORS[0]);
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditingTag(null);
  };

  const handleSave = async () => {
    const name = formName.trim();
    if (!name) return;

    setIsSaving(true);
    try {
      if (editingTag) {
        await updateTag(editingTag.id, { name, color: formColor });
      } else {
        await createTag({ name, color: formColor });
      }
      setDialogOpen(false);
      await loadTags();
    } catch (err) {
      setError('Failed to save tag');
    } finally {
      setIsSaving(false);
    }
  };

  const confirmDelete = (tag: Tag) => {
    setTagToDelete(tag);
    setDeleteDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!tagToDelete) return;
    setIsDeleting(true);
    try {
      await deleteTag(tagToDelete.id);
      setDeleteDialogOpen(false);
      setTagToDelete(null);
      await loadTags();
    } catch (err) {
      setError('Failed to delete tag');
    } finally {
      setIsDeleting(false);
    }
  };

  const openDetail = async (tag: Tag) => {
    setDetailTag(tag);
    setDetailAssets([]);
    setDetailLightboxIndex(null);
    setDetailLoading(true);
    try {
      const result = await getAssetsByTag(tag.id);
      setDetailAssets(result.items as Asset[]);
    } catch (err) {
      setError('Failed to load tagged assets');
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetail = () => {
    setDetailTag(null);
    setDetailAssets([]);
    setDetailLightboxIndex(null);
  };

  if (isLoading) {
    return (
      <Grid container justifyContent="center" sx={{ mt: 4 }}>
        <CircularProgress />
      </Grid>
    );
  }

  return (
    <Box>
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          mb: 3,
        }}
      >
        <Typography variant="h4" component="h1">
          Tags
        </Typography>
        <Button variant="contained" onClick={openCreateDialog}>
          Create tag
        </Button>
      </Box>

      {error && (
        <Typography color="error" sx={{ mb: 2 }}>
          {error}
        </Typography>
      )}

      {tags.length === 0 ? (
        <Typography color="text.secondary">No tags yet.</Typography>
      ) : (
        <Grid container spacing={3}>
          {tags.map((tag) => (
            <Grid key={tag.id} xs={12} sm={6} md={4} lg={3}>
              <Card sx={{ position: 'relative' }}>
                <CardActionArea onClick={() => void openDetail(tag)}>
                  <CardContent>
                    <Stack direction="row" spacing={2} alignItems="center">
                      <Box
                        sx={{
                          width: 40,
                          height: 40,
                          borderRadius: '50%',
                          bgcolor: tag.color ?? 'grey.400',
                          flexShrink: 0,
                        }}
                      />
                      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                        <Typography variant="h6" noWrap>
                          {tag.name}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {tag.assetCount ?? 0} assets
                        </Typography>
                      </Box>
                    </Stack>
                  </CardContent>
                </CardActionArea>
                <Stack
                  direction="row"
                  spacing={1}
                  sx={{ position: 'absolute', top: 8, right: 8 }}
                >
                  <IconButton
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      openEditDialog(tag);
                    }}
                  >
                    <EditIcon style={{ width: 18, height: 18 }} />
                  </IconButton>
                  <IconButton
                    size="small"
                    color="error"
                    onClick={(e) => {
                      e.stopPropagation();
                      confirmDelete(tag);
                    }}
                  >
                    <DeleteIcon style={{ width: 18, height: 18 }} />
                  </IconButton>
                </Stack>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      <Dialog open={dialogOpen} onClose={closeDialog} fullWidth maxWidth="sm">
        <DialogTitle>{editingTag ? 'Edit tag' : 'Create tag'}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            margin="dense"
            label="Tag name"
            fullWidth
            value={formName}
            onChange={(e) => setFormName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                void handleSave();
              }
            }}
          />
          <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>
            Color
          </Typography>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            {PRESET_COLORS.map((color) => (
              <Box
                key={color}
                onClick={() => setFormColor(color)}
                sx={{
                  width: 32,
                  height: 32,
                  borderRadius: '50%',
                  bgcolor: color,
                  cursor: 'pointer',
                  outline: formColor === color ? '3px solid' : 'none',
                  outlineColor: 'text.primary',
                  outlineOffset: 2,
                }}
              />
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog} disabled={isSaving}>
            Cancel
          </Button>
          <Button
            onClick={() => void handleSave()}
            variant="contained"
            disabled={isSaving || !formName.trim()}
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Delete tag?</DialogTitle>
        <DialogContent>
          <Typography>
            Are you sure you want to delete “{tagToDelete?.name}”? This will
            remove the tag from all assets.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setDeleteDialogOpen(false)}
            disabled={isDeleting}
          >
            Cancel
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={() => void handleDelete()}
            disabled={isDeleting}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={detailTag !== null}
        onClose={closeDetail}
        fullWidth
        maxWidth="lg"
      >
        <DialogTitle>
          Assets tagged with “{detailTag?.name}”
          <Chip
            size="small"
            label={`${detailAssets.length} assets`}
            sx={{ ml: 1 }}
          />
        </DialogTitle>
        <DialogContent>
          {detailLoading ? (
            <Grid container justifyContent="center" sx={{ py: 4 }}>
              <CircularProgress />
            </Grid>
          ) : detailAssets.length === 0 ? (
            <Typography color="text.secondary">No assets found.</Typography>
          ) : (
            <Grid container spacing={2}>
              {detailAssets.map((asset, index) => (
                <Grid key={asset.id} xs={12} sm={6} md={4} lg={3}>
                  <MediaCard
                    asset={asset}
                    onClick={() => setDetailLightboxIndex(index)}
                  />
                </Grid>
              ))}
            </Grid>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDetail}>Close</Button>
        </DialogActions>
      </Dialog>

      {detailLightboxIndex !== null && (
        <MediaLightbox
          assets={detailAssets}
          currentIndex={detailLightboxIndex}
          onClose={() => setDetailLightboxIndex(null)}
          onChangeIndex={setDetailLightboxIndex}
        />
      )}
    </Box>
  );
}

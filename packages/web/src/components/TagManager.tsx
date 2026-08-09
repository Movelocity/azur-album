import { useEffect, useState } from 'react';
import { Autocomplete, Box, CircularProgress, TextField, Typography } from '@mui/material';
import {
  createTag,
  getTags,
  updateAssetTags,
  type Tag,
} from '@/services/api';
import { TagChip } from './TagChip';

interface TagManagerProps {
  assetId: string;
  tags: Tag[];
  onChange: (tags: Tag[]) => void;
  /** 是否显示区块标题，默认 true */
  showTitle?: boolean;
}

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

function pickDefaultColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % PRESET_COLORS.length;
  return PRESET_COLORS[index];
}

export function TagManager({
  assetId,
  tags,
  onChange,
  showTitle = true,
}: TagManagerProps): React.JSX.Element {
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTags = async () => {
    try {
      setIsLoading(true);
      const data = await getTags();
      setAllTags(data);
    } catch {
      setError('加载标签失败');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadTags();
  }, []);

  const handleAdd = async (value: Tag | string | null) => {
    if (!value) return;

    const normalizedName =
      typeof value === 'string' ? value.trim() : value.name.trim();
    if (!normalizedName) return;

    const alreadyAttached = tags.some(
      (tag) => tag.name.toLowerCase() === normalizedName.toLowerCase()
    );
    if (alreadyAttached) {
      setInputValue('');
      return;
    }

    try {
      setError(null);
      setIsSaving(true);
      let tag: Tag;
      const existing = allTags.find(
        (t) => t.name.toLowerCase() === normalizedName.toLowerCase()
      );

      if (existing) {
        tag = existing;
      } else {
        tag = await createTag({
          name: normalizedName,
          color: pickDefaultColor(normalizedName),
        });
        setAllTags((prev) => [...prev, tag]);
      }

      await updateAssetTags(assetId, { add: [tag.id] });
      onChange([...tags, tag]);
      setInputValue('');
    } catch {
      setError('添加标签失败');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemove = async (tagId: string) => {
    try {
      setError(null);
      setIsSaving(true);
      await updateAssetTags(assetId, { remove: [tagId] });
      onChange(tags.filter((tag) => tag.id !== tagId));
    } catch {
      setError('移除标签失败');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Box>
      {showTitle && (
        <Typography variant="subtitle2" gutterBottom>
          标签
        </Typography>
      )}

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mb: 1.5 }}>
        {tags.map((tag) => (
          <TagChip key={tag.id} tag={tag} onDelete={() => void handleRemove(tag.id)} />
        ))}
        {tags.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            暂无标签
          </Typography>
        )}
      </Box>

      <Autocomplete<Tag, false, false, true>
        freeSolo
        size="small"
        options={allTags}
        getOptionLabel={(option) => (typeof option === 'string' ? option : option.name)}
        value={null}
        inputValue={inputValue}
        onInputChange={(_, value) => setInputValue(value)}
        onChange={(_, newValue) => {
          void handleAdd(newValue);
        }}
        disabled={isSaving}
        clearOnBlur
        clearOnEscape
        renderInput={(params) => (
          <TextField
            {...params}
            placeholder="添加或创建标签"
            InputProps={{
              ...params.InputProps,
              endAdornment: (
                <>
                  {(isLoading || isSaving) && <CircularProgress color="inherit" size={16} />}
                  {params.InputProps.endAdornment}
                </>
              ),
            }}
          />
        )}
      />

      {error && (
        <Typography variant="caption" color="error" display="block" sx={{ mt: 1 }}>
          {error}
        </Typography>
      )}
    </Box>
  );
}

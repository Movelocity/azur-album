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

export function TagManager({ assetId, tags, onChange }: TagManagerProps): React.JSX.Element {
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTags = async () => {
    try {
      setIsLoading(true);
      const data = await getTags();
      setAllTags(data);
    } catch (err) {
      setError('Failed to load tags');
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
    } catch (err) {
      setError('Failed to add tag');
    }
  };

  const handleRemove = async (tagId: string) => {
    try {
      await updateAssetTags(assetId, { remove: [tagId] });
      onChange(tags.filter((tag) => tag.id !== tagId));
    } catch (err) {
      setError('Failed to remove tag');
    }
  };

  return (
    <Box>
      <Typography variant="caption" color="rgba(255,255,255,0.6)" display="block" gutterBottom>
        Tags
      </Typography>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mb: 1 }}>
        {tags.map((tag) => (
          <TagChip key={tag.id} tag={tag} onDelete={() => void handleRemove(tag.id)} />
        ))}
        {tags.length === 0 && (
          <Typography variant="body2" color="rgba(255,255,255,0.5)">
            No tags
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
        clearOnBlur
        clearOnEscape
        renderInput={(params) => (
          <TextField
            {...params}
            placeholder="Add tag"
            sx={{
              '& .MuiInputBase-root': {
                bgcolor: 'rgba(255,255,255,0.1)',
                color: '#fff',
              },
              '& .MuiInputBase-input::placeholder': {
                color: 'rgba(255,255,255,0.5)',
                opacity: 1,
              },
            }}
          />
        )}
      />

      {isLoading && <CircularProgress size={16} sx={{ mt: 1, color: '#fff' }} />}
      {error && (
        <Typography variant="caption" color="error" display="block" sx={{ mt: 1 }}>
          {error}
        </Typography>
      )}
    </Box>
  );
}

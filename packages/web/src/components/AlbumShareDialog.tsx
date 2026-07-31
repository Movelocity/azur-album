import { useCallback, useEffect, useState } from 'react';
import {
  Button,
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
  Typography,
} from '@mui/material';
import { Delete as DeleteIcon } from '@mui/icons-material';
import {
  addAlbumShare,
  getAlbumShares,
  getUsers,
  removeAlbumShare,
  type AlbumShare,
  type User,
} from '@/services/api';

interface AlbumShareDialogProps {
  albumId: string;
  open: boolean;
  onClose: () => void;
}

export function AlbumShareDialog({ albumId, open, onClose }: AlbumShareDialogProps): React.JSX.Element {
  const [shares, setShares] = useState<AlbumShare[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [role, setRole] = useState<'readonly' | 'editor'>('readonly');
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sharesData, usersData] = await Promise.all([
        getAlbumShares(albumId),
        getUsers(),
      ]);
      setShares(sharesData);
      setUsers(usersData.filter((u) => !sharesData.some((s) => s.userId === u.id)));
    } finally {
      setLoading(false);
    }
  }, [albumId]);

  useEffect(() => {
    if (open) {
      void loadData();
    }
  }, [open, loadData]);

  const handleAdd = async () => {
    if (!selectedUserId) return;
    await addAlbumShare(albumId, { userId: selectedUserId, role });
    setSelectedUserId('');
    void loadData();
  };

  const handleRemove = async (userId: string) => {
    await removeAlbumShare(albumId, userId);
    void loadData();
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>相册共享</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <FormControl fullWidth size="small">
              <InputLabel>用户</InputLabel>
              <Select
                value={selectedUserId}
                label="用户"
                onChange={(e) => setSelectedUserId(e.target.value)}
                disabled={loading}
              >
                {users.map((u) => (
                  <MenuItem key={u.id} value={u.id}>
                    {u.username}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 120 }}>
              <InputLabel>权限</InputLabel>
              <Select
                value={role}
                label="权限"
                onChange={(e) => setRole(e.target.value as 'readonly' | 'editor')}
                disabled={loading}
              >
                <MenuItem value="readonly">只读</MenuItem>
                <MenuItem value="editor">可编辑</MenuItem>
              </Select>
            </FormControl>
            <Button variant="contained" onClick={() => void handleAdd()} disabled={!selectedUserId || loading}>
              添加
            </Button>
          </Stack>

          {shares.length === 0 ? (
            <Typography color="text.secondary">尚未共享给其他用户</Typography>
          ) : (
            <Stack spacing={1}>
              {shares.map((share) => (
                <Stack key={share.userId} direction="row" alignItems="center" justifyContent="space-between">
                  <Typography>
                    {share.username} · {share.role === 'readonly' ? '只读' : '可编辑'}
                  </Typography>
                  <IconButton size="small" onClick={() => void handleRemove(share.userId)} disabled={loading}>
                    <DeleteIcon />
                  </IconButton>
                </Stack>
              ))}
            </Stack>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>关闭</Button>
      </DialogActions>
    </Dialog>
  );
}

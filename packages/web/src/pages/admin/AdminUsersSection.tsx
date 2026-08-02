import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Paper,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import {
  CheckCircle as ApproveIcon,
  Block as DisableIcon,
  CheckCircleOutline as EnableIcon,
  Delete as DeleteIcon,
} from '@mui/icons-material';
import {
  ApiError,
  approveUser,
  deleteUser,
  disableUser,
  enableUser,
  getStorageStats,
  getUsers,
  type StorageStats,
  type User,
} from '@/services/api';
import { formatBytes } from '@/utils/formatBytes';

const ROLE_LABELS: Record<User['role'], string> = {
  admin: '管理员',
  user: '普通用户',
};

const STATUS_LABELS: Record<User['status'], string> = {
  active: '正常',
  pending: '待审批',
  disabled: '已禁用',
};

const STATUS_COLORS: Record<User['status'], 'success' | 'warning' | 'error'> = {
  active: 'success',
  pending: 'warning',
  disabled: 'error',
};

export function AdminUsersSection(): React.JSX.Element {
  const [users, setUsers] = useState<User[]>([]);
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const userStatsMap = useMemo(() => {
    const map = new Map<string, { totalSize: number; assetCount: number }>();
    for (const item of stats?.byUser ?? []) {
      map.set(item.userId, { totalSize: item.totalSize, assetCount: item.assetCount });
    }
    return map;
  }, [stats]);

  const pendingCount = useMemo(
    () => users.filter((user) => user.status === 'pending').length,
    [users]
  );

  const loadData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [userList, storageStats] = await Promise.all([getUsers(), getStorageStats()]);
      setUsers(userList);
      setStats(storageStats);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('加载用户列表失败，请稍后重试。');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleApprove = async (user: User) => {
    try {
      await approveUser(user.id);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '审批用户失败');
    }
  };

  const handleDisable = async (user: User) => {
    try {
      await disableUser(user.id);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '禁用用户失败');
    }
  };

  const handleEnable = async (user: User) => {
    try {
      await enableUser(user.id);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '启用用户失败');
    }
  };

  const confirmDelete = (user: User) => {
    setUserToDelete(user);
    setDeleteDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!userToDelete) return;
    setIsDeleting(true);
    try {
      await deleteUser(userToDelete.id);
      setDeleteDialogOpen(false);
      setUserToDelete(null);
      setUsers((prev) => prev.filter((u) => u.id !== userToDelete.id));
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('删除用户失败，请稍后重试。');
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const formatDate = (iso: string): string => {
    return new Date(iso).toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  return (
    <Box>
      {pendingCount > 0 && (
        <Alert severity="warning" sx={{ mb: 3 }}>
          有 {pendingCount} 个用户待审批。
        </Alert>
      )}

      {error && (
        <Alert severity="error" sx={{ mb: 3 }} action={<Button onClick={loadData}>重试</Button>}>
          {error}
        </Alert>
      )}

      {isLoading ? (
        <Skeleton variant="rectangular" height={320} sx={{ borderRadius: 1 }} />
      ) : users.length === 0 ? (
        <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 1 }}>
          <Typography color="text.secondary">暂无用户。</Typography>
        </Paper>
      ) : (
        <TableContainer component={Paper} sx={{ borderRadius: 1 }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>用户名</TableCell>
                <TableCell>角色</TableCell>
                <TableCell>状态</TableCell>
                <TableCell>注册时间</TableCell>
                <TableCell align="right">资源数</TableCell>
                <TableCell align="right">存储占用</TableCell>
                <TableCell align="right">操作</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {users.map((user) => {
                const usage = userStatsMap.get(user.id);
                return (
                  <TableRow key={user.id}>
                    <TableCell sx={{ fontWeight: 500 }}>{user.username}</TableCell>
                    <TableCell>{ROLE_LABELS[user.role]}</TableCell>
                    <TableCell>
                      <Chip
                        label={STATUS_LABELS[user.status]}
                        color={STATUS_COLORS[user.status]}
                        size="small"
                      />
                    </TableCell>
                    <TableCell>{formatDate(user.createdAt)}</TableCell>
                    <TableCell align="right">{usage?.assetCount ?? 0}</TableCell>
                    <TableCell align="right">{formatBytes(usage?.totalSize ?? 0)}</TableCell>
                    <TableCell align="right">
                      <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 0.5 }}>
                        {user.status === 'pending' && (
                          <IconButton
                            size="small"
                            color="success"
                            aria-label={`批准 ${user.username}`}
                            onClick={() => void handleApprove(user)}
                          >
                            <ApproveIcon fontSize="small" />
                          </IconButton>
                        )}
                        {user.status === 'active' && (
                          <IconButton
                            size="small"
                            color="warning"
                            aria-label={`禁用 ${user.username}`}
                            onClick={() => void handleDisable(user)}
                          >
                            <DisableIcon fontSize="small" />
                          </IconButton>
                        )}
                        {user.status === 'disabled' && (
                          <IconButton
                            size="small"
                            color="success"
                            aria-label={`启用 ${user.username}`}
                            onClick={() => void handleEnable(user)}
                          >
                            <EnableIcon fontSize="small" />
                          </IconButton>
                        )}
                        <IconButton
                          size="small"
                          color="error"
                          aria-label={`删除 ${user.username}`}
                          onClick={() => confirmDelete(user)}
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Box>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog open={deleteDialogOpen} onClose={() => setDeleteDialogOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle>确认删除用户</DialogTitle>
        <DialogContent>
          <DialogContentText>
            确定要删除用户 <strong>{userToDelete?.username}</strong> 吗？该操作将物理删除该用户的所有相册和资源，无法撤销。
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteDialogOpen(false)} disabled={isDeleting}>
            取消
          </Button>
          <Button color="error" variant="contained" onClick={() => void handleDelete()} disabled={isDeleting}>
            删除
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

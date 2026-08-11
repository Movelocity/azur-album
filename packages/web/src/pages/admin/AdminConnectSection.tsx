import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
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
import { QrCode2 as QrCodeIcon, Lan as LanIcon } from '@mui/icons-material';
import QRCode from 'qrcode';
import { ApiError, getAdminServerInfo, type AdminServerInfo } from '@/services/api';

export function AdminConnectSection(): React.JSX.Element {
  const [info, setInfo] = useState<AdminServerInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const loadInfo = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await getAdminServerInfo();
      setInfo(data);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('加载连接信息失败，请稍后重试。');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadInfo();
  }, []);

  const qrPayload = useMemo(() => {
    if (!info || info.urls.length === 0) return null;
    return JSON.stringify({
      type: 'azur-album-server',
      version: 1,
      urls: info.urls,
    });
  }, [info]);

  useEffect(() => {
    if (!qrPayload || !canvasRef.current) return;
    void QRCode.toCanvas(canvasRef.current, qrPayload, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
    });
  }, [qrPayload]);

  return (
    <Box>
      {error && (
        <Alert severity="error" sx={{ mb: 3 }} action={<Button onClick={loadInfo}>重试</Button>}>
          {error}
        </Alert>
      )}

      <Card sx={{ mb: 4, borderRadius: 1 }}>
        <CardContent sx={{ p: 2.5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', mb: 1.5 }}>
            <Box sx={{ color: 'primary.main', mr: 1.5 }}>
              <QrCodeIcon />
            </Box>
            <Typography variant="h6" component="h2" sx={{ fontWeight: 700 }}>
              扫码连接
            </Typography>
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            在手机 App 的服务器配置页选择「扫码连接」，对准下方二维码即可自动填入服务器地址。
            二维码内容为本机所有局域网地址，App 会自动探测可用实例。
          </Typography>
          {isLoading ? (
            <Skeleton variant="rectangular" width={280} height={280} sx={{ borderRadius: 1 }} />
          ) : qrPayload ? (
            <Box
              sx={{
                display: 'inline-block',
                p: 2,
                bgcolor: '#fff',
                borderRadius: 1,
                border: 1,
                borderColor: 'divider',
              }}
            >
              <canvas ref={canvasRef} />
            </Box>
          ) : (
            !error && (
              <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 1 }}>
                <Typography color="text.secondary">
                  未检测到局域网地址，请检查服务器网络连接。
                </Typography>
              </Paper>
            )
          )}
        </CardContent>
      </Card>

      <Typography variant="h6" component="h2" sx={{ mb: 2, fontWeight: 700 }}>
        <Box sx={{ display: 'flex', alignItems: 'center' }}>
          <LanIcon sx={{ color: 'primary.main', mr: 1 }} />
          局域网地址
        </Box>
      </Typography>

      {isLoading ? (
        <Skeleton variant="rectangular" height={160} sx={{ borderRadius: 1 }} />
      ) : !info || info.lanAddresses.length === 0 ? (
        <Paper sx={{ p: 4, textAlign: 'center', borderRadius: 1 }}>
          <Typography color="text.secondary">暂无局域网地址。</Typography>
        </Paper>
      ) : (
        <TableContainer component={Paper} sx={{ borderRadius: 1 }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>网卡</TableCell>
                <TableCell>IP 地址</TableCell>
                <TableCell>访问地址</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {info.lanAddresses.map((item, index) => (
                <TableRow key={`${item.interfaceName}-${item.address}`}>
                  <TableCell sx={{ fontWeight: 500 }}>{item.interfaceName}</TableCell>
                  <TableCell>{item.address}</TableCell>
                  <TableCell sx={{ fontFamily: 'monospace' }}>{info.urls[index]}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  );
}

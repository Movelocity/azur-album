import {
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
} from '@mui/material';
import { Close as CloseIcon } from '@mui/icons-material';
import { FileUpload } from './FileUpload';
import type { Asset } from '@/services/api';

interface UploadDialogProps {
  open: boolean;
  onClose: () => void;
  albumId?: string;
  onComplete?: () => void;
  onAssetCreated?: (asset: Asset) => void;
}

export function UploadDialog({ open, onClose, albumId, onComplete, onAssetCreated }: UploadDialogProps): React.JSX.Element {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle sx={{ pr: 6 }}>
        上传文件
        <IconButton
          aria-label="close"
          onClick={onClose}
          sx={{ position: 'absolute', right: 12, top: 12 }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <FileUpload preSelectedAlbumId={albumId} onComplete={onComplete} onAssetCreated={onAssetCreated} />
      </DialogContent>
    </Dialog>
  );
}

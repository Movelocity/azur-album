import {
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
} from '@mui/material';
import { FileUpload } from './FileUpload';

interface UploadDialogProps {
  open: boolean;
  onClose: () => void;
  albumId?: string;
  onComplete?: () => void;
}

export function UploadDialog({ open, onClose, albumId, onComplete }: UploadDialogProps): React.JSX.Element {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md">
      <DialogTitle>
        Upload Files
        <Button
          aria-label="close"
          onClick={onClose}
          sx={{ position: 'absolute', right: 8, top: 8 }}
        >
          Close
        </Button>
      </DialogTitle>
      <DialogContent>
        <FileUpload preSelectedAlbumId={albumId} onComplete={onComplete} />
      </DialogContent>
    </Dialog>
  );
}

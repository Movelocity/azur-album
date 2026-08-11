import { File, FileMode } from 'expo-file-system';
import { ExpoFileSource } from '@/upload/tusFileSource';

/** RN / Expo picker-style file object passed to tus.Upload. */
export type TusRnFile = {
  uri: string;
  name?: string;
  type?: string;
  size?: number;
};

/**
 * Custom tus FileReader: read upload bytes in chunks via FileHandle.readBytes.
 */
export class ExpoTusFileReader {
  async openFile(input: TusRnFile, _chunkSize: number): Promise<ExpoFileSource> {
    if (!input?.uri) {
      throw new Error('tus: missing file.uri');
    }
    const file = new File(input.uri);
    if (!file.exists) {
      throw new Error(`tus: file not found: ${input.uri}`);
    }
    const size = typeof file.size === 'number' ? file.size : input.size;
    if (typeof size !== 'number' || Number.isNaN(size) || size < 0) {
      throw new Error(`tus: cannot determine size for ${input.uri}`);
    }
    return new ExpoFileSource(file.open(FileMode.ReadOnly), size);
  }
}

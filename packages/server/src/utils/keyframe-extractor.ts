import path from 'path';
import fs from 'fs/promises';
import os from 'os';
import { spawn } from 'child_process';
import sharp from 'sharp';
import { config } from '@/config.js';

export interface KeyframeConfig {
  targetKeyframes: number;
  maxSampleFrames: number;
}

export interface KeyframeResult {
  intervalIndex: number;
  selectedFrameTime: number;
  outputPath: string;
}

/** Manual keyframe selection must pick this many frames. */
export const KEYFRAME_SELECT_MIN = 6;
export const KEYFRAME_SELECT_MAX = 12;
/** Cap on temporary interval samples to keep ffmpeg load bounded. */
export const SAMPLE_COUNT_MAX = 48;

export interface IntervalSampleMeta {
  intervalSeconds: number;
  count: number;
  duration: number;
  timestamps: number[];
}

export function resolveKeyframeConfig(durationSeconds: number): KeyframeConfig {
  if (durationSeconds < 30) {
    return { targetKeyframes: 6, maxSampleFrames: 60 };
  }
  if (durationSeconds < 5 * 60) {
    return { targetKeyframes: 8, maxSampleFrames: 120 };
  }
  if (durationSeconds < 30 * 60) {
    return { targetKeyframes: 10, maxSampleFrames: 180 };
  }
  return { targetKeyframes: 12, maxSampleFrames: 240 };
}

interface RunCommandOptions {
  timeoutMs?: number;
}

function runCommand(command: string, args: string[], options: RunCommandOptions = {}): Promise<string> {
  const timeoutMs = options.timeoutMs ?? config.MEDIA_TIMEOUT_MS ?? 60_000;
  return new Promise((resolve, reject) => {
    const proc = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let killed = false;

    const timer = setTimeout(() => {
      killed = true;
      proc.kill('SIGTERM');
      setTimeout(() => {
        if (!proc.killed) {
          proc.kill('SIGKILL');
        }
      }, 5000);
      reject(new Error(`${command} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    proc.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (killed) {
        return;
      }
      if (code !== 0) {
        reject(new Error(`${command} exited with ${code}: ${stderr || stdout}`.trim()));
      } else {
        resolve(stdout.trim());
      }
    });
  });
}

export async function getVideoDuration(videoPath: string): Promise<number> {
  const output = await runCommand('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'csv=p=0',
    videoPath,
  ]);
  const duration = parseFloat(output);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error(`Invalid video duration: ${output}`);
  }
  return duration;
}

async function extractCandidateFrames(
  videoPath: string,
  tempDir: string,
  duration: number,
  maxSamples: number
): Promise<string[]> {
  const fps = maxSamples / duration;
  await runCommand('ffmpeg', [
    '-y',
    '-i',
    videoPath,
    '-vf',
    `fps=${fps},scale=320:-2:flags=lanczos,format=yuv420p`,
    '-frames:v',
    String(maxSamples),
    '-q:v',
    '80',
    path.join(tempDir, '%03d.png'),
  ]);

  const files = await fs.readdir(tempDir);
  return files
    .filter((f) => f.endsWith('.png'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((f) => path.join(tempDir, f));
}

async function extractFeatureVector(imagePath: string): Promise<number[]> {
  const { data, info } = await sharp(imagePath)
    .resize(8, 8, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const channels = info.channels;
  const vector: number[] = [];
  for (let i = 0; i < data.length; i += channels) {
    vector.push(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255);
  }
  return vector;
}

function euclideanSquared(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return sum;
}

function kMeansPlusPlusInit(points: number[][], k: number): number[][] {
  const centers: number[][] = [];
  const firstIndex = Math.floor(Math.random() * points.length);
  centers.push(points[firstIndex]);

  while (centers.length < k) {
    const distances = points.map((p) => {
      let min = Infinity;
      for (const c of centers) {
        const d = euclideanSquared(p, c);
        if (d < min) min = d;
      }
      return min;
    });

    const total = distances.reduce((sum, d) => sum + d, 0);
    if (total === 0) {
      centers.push(points[centers.length % points.length]);
      continue;
    }

    let threshold = Math.random() * total;
    let chosenIndex = 0;
    for (let i = 0; i < distances.length; i++) {
      threshold -= distances[i];
      if (threshold <= 0) {
        chosenIndex = i;
        break;
      }
    }
    centers.push(points[chosenIndex]);
  }

  return centers;
}

function kMeans(points: number[][], k: number, maxIterations = 50): { centers: number[][]; assignments: number[] } {
  let centers = kMeansPlusPlusInit(points, k);
  let assignments = new Array(points.length).fill(0);

  for (let iter = 0; iter < maxIterations; iter++) {
    // Assignment step
    let changed = false;
    for (let i = 0; i < points.length; i++) {
      let bestCluster = 0;
      let bestDistance = Infinity;
      for (let c = 0; c < centers.length; c++) {
        const d = euclideanSquared(points[i], centers[c]);
        if (d < bestDistance) {
          bestDistance = d;
          bestCluster = c;
        }
      }
      if (assignments[i] !== bestCluster) {
        assignments[i] = bestCluster;
        changed = true;
      }
    }

    if (!changed) break;

    // Update step
    const sums: number[][] = Array.from({ length: k }, () => new Array(points[0].length).fill(0));
    const counts = new Array(k).fill(0);
    for (let i = 0; i < points.length; i++) {
      const cluster = assignments[i];
      counts[cluster]++;
      for (let j = 0; j < points[i].length; j++) {
        sums[cluster][j] += points[i][j];
      }
    }
    for (let c = 0; c < k; c++) {
      if (counts[c] === 0) {
        // Reinitialize empty cluster with a random point
        centers[c] = points[Math.floor(Math.random() * points.length)];
      } else {
        centers[c] = sums[c].map((v) => v / counts[c]);
      }
    }
  }

  return { centers, assignments };
}

export async function extractKeyframes(
  videoPath: string,
  outputDir: string,
  options?: Partial<KeyframeConfig>
): Promise<KeyframeResult[]> {
  const duration = await getVideoDuration(videoPath);
  const resolved = options?.targetKeyframes
    ? (options as KeyframeConfig)
    : resolveKeyframeConfig(duration);

  let { targetKeyframes: k, maxSampleFrames: m } = resolved;
  if (m > Math.ceil(duration * 2)) {
    // Avoid over-sampling very short clips
    m = Math.max(k, Math.ceil(duration * 2));
  }

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'azur-keyframes-'));
  try {
    const candidateFiles = await extractCandidateFrames(videoPath, tempDir, duration, m);
    if (candidateFiles.length === 0) {
      throw new Error('No candidate frames could be extracted');
    }

    const features: number[][] = [];
    for (const file of candidateFiles) {
      const vector = await extractFeatureVector(file);
      features.push(vector);
    }

    const actualK = Math.min(k, candidateFiles.length);
    const { centers } = kMeans(features, actualK);

    // Select the frame closest to each cluster center
    const selected = new Map<number, { index: number; time: number; distance: number; sourcePath: string }>();
    for (let c = 0; c < actualK; c++) {
      let bestIndex = -1;
      let bestDistance = Infinity;
      for (let i = 0; i < features.length; i++) {
        const d = euclideanSquared(features[i], centers[c]);
        if (d < bestDistance) {
          bestDistance = d;
          bestIndex = i;
        }
      }
      if (bestIndex >= 0) {
        const time = (bestIndex * duration) / candidateFiles.length;
        selected.set(c, {
          index: bestIndex,
          time,
          distance: bestDistance,
          sourcePath: candidateFiles[bestIndex],
        });
      }
    }

    await fs.mkdir(outputDir, { recursive: true });

    const results: KeyframeResult[] = [];
    let intervalIndex = 0;
    const sorted = Array.from(selected.values()).sort((a, b) => a.time - b.time);
    for (const item of sorted) {
      const outputPath = path.join(outputDir, `${intervalIndex}.webp`);
      await sharp(item.sourcePath)
        .resize(320, 320, { fit: sharp.fit.inside, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toFile(outputPath);
      results.push({
        intervalIndex,
        selectedFrameTime: item.time,
        outputPath,
      });
      intervalIndex++;
    }

    return results;
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

/**
 * Extract evenly spaced temporary preview frames for manual keyframe selection.
 * Writes WebP files as `0.webp` … `{n-1}.webp` plus `meta.json` into outputDir.
 */
export async function extractIntervalSamples(
  videoPath: string,
  outputDir: string,
  intervalSeconds: number
): Promise<IntervalSampleMeta> {
  if (!Number.isFinite(intervalSeconds) || intervalSeconds <= 0) {
    throw new Error('intervalSeconds must be a positive number');
  }

  const duration = await getVideoDuration(videoPath);
  const estimatedCount = Math.max(1, Math.floor(duration / intervalSeconds));
  if (estimatedCount < KEYFRAME_SELECT_MIN) {
    throw new Error(
      `Interval too large: would produce ${estimatedCount} frames, need at least ${KEYFRAME_SELECT_MIN}`
    );
  }
  if (estimatedCount > SAMPLE_COUNT_MAX) {
    throw new Error(
      `Interval too small: would produce ${estimatedCount} frames, max is ${SAMPLE_COUNT_MAX}`
    );
  }

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'azur-kf-samples-'));
  try {
    const fps = 1 / intervalSeconds;
    await runCommand('ffmpeg', [
      '-y',
      '-i',
      videoPath,
      '-vf',
      `fps=${fps},scale=320:-2:flags=lanczos,format=yuv420p`,
      '-frames:v',
      String(SAMPLE_COUNT_MAX),
      '-q:v',
      '80',
      path.join(tempDir, '%03d.png'),
    ]);

    const files = (await fs.readdir(tempDir))
      .filter((f) => f.endsWith('.png'))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    if (files.length < KEYFRAME_SELECT_MIN) {
      throw new Error(
        `Only extracted ${files.length} frames, need at least ${KEYFRAME_SELECT_MIN}`
      );
    }

    await fs.rm(outputDir, { recursive: true, force: true });
    await fs.mkdir(outputDir, { recursive: true });

    const timestamps: number[] = [];
    const count = Math.min(files.length, SAMPLE_COUNT_MAX);
    for (let i = 0; i < count; i++) {
      const timestamp = Math.min(duration, (i + 0.5) * intervalSeconds);
      timestamps.push(timestamp);
      const outputPath = path.join(outputDir, `${i}.webp`);
      await sharp(path.join(tempDir, files[i]))
        .resize(320, 320, { fit: sharp.fit.inside, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toFile(outputPath);
    }

    const meta: IntervalSampleMeta = {
      intervalSeconds,
      count,
      duration,
      timestamps,
    };
    await fs.writeFile(path.join(outputDir, 'meta.json'), JSON.stringify(meta), 'utf8');
    return meta;
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

export async function readIntervalSampleMeta(
  sampleDir: string
): Promise<IntervalSampleMeta | null> {
  try {
    const raw = await fs.readFile(path.join(sampleDir, 'meta.json'), 'utf8');
    const parsed = JSON.parse(raw) as IntervalSampleMeta;
    if (
      typeof parsed.intervalSeconds !== 'number' ||
      typeof parsed.count !== 'number' ||
      typeof parsed.duration !== 'number' ||
      !Array.isArray(parsed.timestamps)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

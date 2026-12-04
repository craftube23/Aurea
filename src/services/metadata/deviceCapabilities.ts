export type VideoContainerFormat = 'mp4' | 'webm';

export type VideoExportFallbackStrategy =
  'native_mp4' | 'native_webm' | 'ffmpeg_wasm_lazy_fallback';

export type DeviceMemoryTier = 'constrained' | 'balanced' | 'high_capacity';

export interface MediaRecorderProbeLike {
  isTypeSupported?: (mimeType: string) => boolean;
}

export interface NavigatorHardwareProbeLike {
  readonly deviceMemory?: number;
  readonly hardwareConcurrency?: number;
}

export interface DeviceCapabilityProbeEnv {
  readonly mediaRecorder?: MediaRecorderProbeLike | null;
  readonly navigator?: NavigatorHardwareProbeLike | null;
  readonly hasWebWorker?: boolean;
  readonly hasSubtleCrypto?: boolean;
}

export interface VideoRecordingCapabilities {
  readonly mediaRecorderAvailable: boolean;
  readonly supportsMp4: boolean;
  readonly supportsWebm: boolean;
  readonly preferredMimeType: string | null;
  readonly preferredContainer: VideoContainerFormat | null;
  readonly supportedMimeTypes: readonly string[];
  readonly exportStrategy: VideoExportFallbackStrategy;
}

export interface IncrementalHashConfig {
  readonly chunkSizeBytes: number;
  readonly maxParallelFileHashes: number;
  readonly useWebWorker: boolean;
  readonly subtleCryptoAvailable: boolean;
  readonly memoryTier: DeviceMemoryTier;
}

export interface DeviceCapabilitiesSnapshot {
  readonly deviceMemoryGb: number | null;
  readonly hardwareConcurrency: number;
  readonly memoryTier: DeviceMemoryTier;
  readonly videoRecording: VideoRecordingCapabilities;
  readonly incrementalHashing: IncrementalHashConfig;
}

export const MP4_CANDIDATE_MIME_TYPES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1',
  'video/mp4',
] as const;

export const WEBM_CANDIDATE_MIME_TYPES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
] as const;

const MIB_BYTES = 1024 * 1024;

function resolveDefaultEnv(): DeviceCapabilityProbeEnv {
  const globalRef = globalThis as unknown as {
    MediaRecorder?: MediaRecorderProbeLike;
    navigator?: NavigatorHardwareProbeLike;
    Worker?: unknown;
    crypto?: { subtle?: unknown };
  };

  return {
    mediaRecorder: globalRef.MediaRecorder ?? null,
    navigator: globalRef.navigator ?? null,
    hasWebWorker: typeof globalRef.Worker === 'function',
    hasSubtleCrypto: Boolean(globalRef.crypto?.subtle),
  };
}

function safeIsMimeSupported(
  recorder: MediaRecorderProbeLike | null | undefined,
  mimeType: string,
): boolean {
  if (!recorder || typeof recorder.isTypeSupported !== 'function') {
    return false;
  }
  try {
    return Boolean(recorder.isTypeSupported(mimeType));
  } catch {
    return false;
  }
}

export function detectVideoRecordingCapabilities(
  mediaRecorderInput?: MediaRecorderProbeLike | null,
): VideoRecordingCapabilities {
  const recorder =
    mediaRecorderInput === undefined ? resolveDefaultEnv().mediaRecorder : mediaRecorderInput;

  if (!recorder || typeof recorder.isTypeSupported !== 'function') {
    return {
      mediaRecorderAvailable: false,
      supportsMp4: false,
      supportsWebm: false,
      preferredMimeType: null,
      preferredContainer: null,
      supportedMimeTypes: [],
      exportStrategy: 'ffmpeg_wasm_lazy_fallback',
    };
  }

  const supportedMp4 = MP4_CANDIDATE_MIME_TYPES.filter((mime) =>
    safeIsMimeSupported(recorder, mime),
  );
  const supportedWebm = WEBM_CANDIDATE_MIME_TYPES.filter((mime) =>
    safeIsMimeSupported(recorder, mime),
  );

  const supportsMp4 = supportedMp4.length > 0;
  const supportsWebm = supportedWebm.length > 0;
  const supportedMimeTypes = [...supportedMp4, ...supportedWebm];

  if (supportsMp4) {
    return {
      mediaRecorderAvailable: true,
      supportsMp4: true,
      supportsWebm,
      preferredMimeType: supportedMp4[0] ?? null,
      preferredContainer: 'mp4',
      supportedMimeTypes,
      exportStrategy: 'native_mp4',
    };
  }

  if (supportsWebm) {
    return {
      mediaRecorderAvailable: true,
      supportsMp4: false,
      supportsWebm: true,
      preferredMimeType: supportedWebm[0] ?? null,
      preferredContainer: 'webm',
      supportedMimeTypes,
      exportStrategy: 'native_webm',
    };
  }

  return {
    mediaRecorderAvailable: true,
    supportsMp4: false,
    supportsWebm: false,
    preferredMimeType: null,
    preferredContainer: null,
    supportedMimeTypes: [],
    exportStrategy: 'ffmpeg_wasm_lazy_fallback',
  };
}

export function classifyDeviceMemoryTier(
  deviceMemoryGb: number | null,
  hardwareConcurrency: number,
): DeviceMemoryTier {
  if (deviceMemoryGb !== null) {
    if (deviceMemoryGb <= 2 || hardwareConcurrency <= 2) {
      return 'constrained';
    }
    if (deviceMemoryGb >= 8 && hardwareConcurrency >= 6) {
      return 'high_capacity';
    }
    return 'balanced';
  }

  if (hardwareConcurrency <= 2) {
    return 'constrained';
  }
  if (hardwareConcurrency >= 8) {
    return 'high_capacity';
  }
  return 'balanced';
}

export function computeIncrementalHashConfig(
  deviceMemoryGb: number | null,
  hardwareConcurrency: number,
  hasWebWorker: boolean,
  subtleCryptoAvailable: boolean,
): IncrementalHashConfig {
  const memoryTier = classifyDeviceMemoryTier(deviceMemoryGb, hardwareConcurrency);

  if (memoryTier === 'constrained') {
    return {
      chunkSizeBytes: 2 * MIB_BYTES,
      maxParallelFileHashes: 1,
      useWebWorker: hasWebWorker,
      subtleCryptoAvailable,
      memoryTier,
    };
  }

  if (memoryTier === 'high_capacity') {
    return {
      chunkSizeBytes: 16 * MIB_BYTES,
      maxParallelFileHashes: 2,
      useWebWorker: hasWebWorker,
      subtleCryptoAvailable,
      memoryTier,
    };
  }

  return {
    chunkSizeBytes: 8 * MIB_BYTES,
    maxParallelFileHashes: 1,
    useWebWorker: hasWebWorker,
    subtleCryptoAvailable,
    memoryTier,
  };
}

/**
 * Sondea capacidades reales del dispositivo actual (o entorno inyectado en tests)
 * para grabación/exportación de video (`MediaRecorder.isTypeSupported`) y hashing SHA-256 por chunks.
 */
export function detectDeviceCapabilities(
  customEnv?: DeviceCapabilityProbeEnv,
): DeviceCapabilitiesSnapshot {
  const defaults = resolveDefaultEnv();
  const env: DeviceCapabilityProbeEnv = {
    mediaRecorder:
      customEnv && 'mediaRecorder' in customEnv ? customEnv.mediaRecorder : defaults.mediaRecorder,
    navigator: customEnv && 'navigator' in customEnv ? customEnv.navigator : defaults.navigator,
    hasWebWorker: customEnv?.hasWebWorker ?? defaults.hasWebWorker ?? false,
    hasSubtleCrypto: customEnv?.hasSubtleCrypto ?? defaults.hasSubtleCrypto ?? false,
  };

  const rawMemory = env.navigator?.deviceMemory;
  const deviceMemoryGb =
    typeof rawMemory === 'number' && Number.isFinite(rawMemory) && rawMemory > 0 ? rawMemory : null;

  const rawCores = env.navigator?.hardwareConcurrency;
  const hardwareConcurrency =
    typeof rawCores === 'number' && Number.isFinite(rawCores) && rawCores >= 1
      ? Math.floor(rawCores)
      : 2;

  const memoryTier = classifyDeviceMemoryTier(deviceMemoryGb, hardwareConcurrency);
  const videoRecording = detectVideoRecordingCapabilities(env.mediaRecorder);
  const incrementalHashing = computeIncrementalHashConfig(
    deviceMemoryGb,
    hardwareConcurrency,
    Boolean(env.hasWebWorker),
    Boolean(env.hasSubtleCrypto),
  );

  return {
    deviceMemoryGb,
    hardwareConcurrency,
    memoryTier,
    videoRecording,
    incrementalHashing,
  };
}

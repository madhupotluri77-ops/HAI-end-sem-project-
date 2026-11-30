export const MPEG_AUDIO_EXTENSIONS = new Set(['mp3', 'mpeg', 'mpg', 'mpga']);

export const ACCEPTED_AUDIO_EXTENSIONS = new Set([
  'mp3',
  'mpeg',
  'mpg',
  'mpga',
  'wav',
  'm4a',
  'aac',
  'webm',
  'ogg',
  'opus',
  'flac',
]);

export const EXTENSION_TO_MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  mpeg: 'audio/mpeg',
  mpg: 'audio/mpeg',
  mpga: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  flac: 'audio/flac',
};

export const AUDIO_FILE_ACCEPT_ATTR =
  'audio/*,.mp3,.mpeg,.mpg,.mpga,.wav,.m4a,.aac,.webm,.ogg,.opus,.flac';

export function getFileExtension(fileName?: string): string | null {
  if (!fileName) return null;
  const trimmed = fileName.trim();
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return null;
  }
  return trimmed.slice(lastDot + 1).toLowerCase();
}

/**
 * Validates an uploaded audio file:
 * - Accepts audio/* MIME types
 * - Accepts .mpeg, .mpg, .mpga, .mp3 (as audio/mpeg) and .wav, .m4a, .aac, .webm, .ogg, .opus, .flac
 * - Accepts files by extension when the browser reports an empty or video/* MIME type
 */
export function isAcceptedAudioUpload(file: { name: string; type: string }): boolean {
  const rawType = (file.type || '').split(';')[0].trim().toLowerCase();
  const ext = getFileExtension(file.name);
  const hasAcceptedExt = ext !== null && ACCEPTED_AUDIO_EXTENSIONS.has(ext);

  if (rawType.startsWith('audio/')) {
    return true;
  }

  if (rawType === '' || rawType.startsWith('video/') || rawType === 'application/ogg') {
    return hasAcceptedExt;
  }

  return false;
}

/**
 * Resolves the canonical MIME type before sending to Gemini:
 * - Maps .mpeg, .mpg, .mpga, and .mp3 (and legacy MPEG/MP3 MIME aliases) to 'audio/mpeg'
 * - Resolves empty or video/* MIME types via the accepted file extension
 */
export function resolveGeminiAudioMimeType(
  rawMimeType?: string,
  fileName?: string
): string {
  const cleanMime = (rawMimeType || '').split(';')[0].trim().toLowerCase();
  const ext = getFileExtension(fileName);

  if (ext && MPEG_AUDIO_EXTENSIONS.has(ext)) {
    return 'audio/mpeg';
  }

  if (
    cleanMime === 'audio/mp3' ||
    cleanMime === 'audio/x-mp3' ||
    cleanMime === 'audio/mpeg3' ||
    cleanMime === 'audio/x-mpeg-3' ||
    cleanMime === 'audio/x-mpeg' ||
    cleanMime === 'video/mpeg'
  ) {
    return 'audio/mpeg';
  }

  if (cleanMime === '' || cleanMime.startsWith('video/') || cleanMime === 'application/ogg') {
    if (ext && EXTENSION_TO_MIME[ext]) {
      return EXTENSION_TO_MIME[ext];
    }
  }

  if (cleanMime.startsWith('audio/')) {
    return cleanMime;
  }

  if (ext && EXTENSION_TO_MIME[ext]) {
    return EXTENSION_TO_MIME[ext];
  }

  return cleanMime || 'audio/webm';
}

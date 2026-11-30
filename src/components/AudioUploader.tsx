import React, { useState, useRef } from 'react';
import { Upload, FileAudio, AlertCircle, X, CheckCircle2 } from 'lucide-react';

interface AudioUploaderProps {
  isOpen: boolean;
  onClose: () => void;
  onAudioSelected: (file: File) => void;
}

const ACCEPTED_EXTENSIONS = [
  'mp3',
  'mpeg',
  'mpg',
  'mpga',
  'wav',
  'm4a',
  'aac',
  'webm',
  'ogg',
  'oga',
  'opus',
  'flac',
];

const ACCEPTED_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mpg',
  'audio/mpga',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/m4a',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/webm',
  'audio/ogg',
  'audio/vorbis',
  'audio/oga',
  'audio/opus',
  'audio/flac',
  'audio/x-flac',
  'video/mpeg',
]);

export const AudioUploader: React.FC<AudioUploaderProps> = ({
  isOpen,
  onClose,
  onAudioSelected,
}) => {
  const [dragOver, setDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const handleFile = (file: File) => {
    setError(null);
    if (file.size === 0) {
      setError('No audio detected in this file (0 bytes)');
      return;
    }

    const ext = file.name.match(/\.([a-zA-Z0-9]+)$/)?.[1]?.toLowerCase() || '';
    const mime = (file.type || '').split(';')[0].trim().toLowerCase();

    const isExtensionValid = ACCEPTED_EXTENSIONS.includes(ext);
    const isMimeValid =
      ACCEPTED_MIME_TYPES.has(mime) ||
      (mime.startsWith('audio/') && mime !== 'audio/');

    if (!isExtensionValid && !isMimeValid) {
      setError(
        'Unsupported file format. Please upload an audio file (.mp3, .mpeg, .mpg, .mpga, .wav, .m4a, .aac, .webm, .ogg, .oga, .opus, or .flac).'
      );
      return;
    }

    // Limit to 45MB
    if (file.size > 45 * 1024 * 1024) {
      setError('File exceeds maximum allowed size (45MB). Please upload a smaller or compressed recording.');
      return;
    }

    setSelectedFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  const handleConfirm = () => {
    if (selectedFile) {
      let finalFile: File = selectedFile;
      const ext = selectedFile.name.match(/\.([a-zA-Z0-9]+)$/)?.[1]?.toLowerCase() || '';
      if (ext === 'mpeg' || ext === 'mpg' || ext === 'mpga' || selectedFile.type === 'video/mpeg') {
        try {
          finalFile = new File([selectedFile], selectedFile.name, {
            type: 'audio/mpeg',
            lastModified: selectedFile.lastModified,
          });
        } catch {
          // Keep original file if constructor fails
        }
      }
      onAudioSelected(finalFile);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full p-6 border border-stone-200 dark:border-stone-800 shadow-xl relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-2">
          <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <Upload className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
              Upload Audio File
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Upload a rehearsal recording for verbatim transcription & metrics
            </p>
          </div>
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`mt-4 border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
            dragOver
              ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30'
              : 'border-stone-300 dark:border-stone-700 hover:border-stone-400 bg-stone-50/50 dark:bg-stone-950/40'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.mpeg,.mpg,.mpga,.wav,.m4a,.aac,.webm,.ogg,.oga,.opus,.flac"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                handleFile(e.target.files[0]);
              }
            }}
          />

          <FileAudio className="w-10 h-10 mx-auto text-indigo-500/80 mb-3" />
          <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
            Click to browse or drag & drop audio here
          </p>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
            Supports .mp3, .mpeg, .mpg, .mpga, .wav, .m4a, .aac, .webm, .ogg, .oga, .opus, .flac (up to 45MB)
          </p>
        </div>

        {/* Selected file preview */}
        {selectedFile && (
          <div className="mt-4 p-3.5 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <div className="overflow-hidden text-left">
                <p className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                  {selectedFile.name}
                </p>
                <p className="text-[11px] text-stone-500">
                  {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedFile(null);
              }}
              className="text-xs text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 px-2 py-1"
            >
              Change
            </button>
          </div>
        )}

        {/* Error message */}
        {error && (
          <div className="mt-3 flex items-center gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs border border-rose-200 dark:border-rose-900">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Action buttons */}
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-full text-xs font-semibold text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!selectedFile}
            onClick={handleConfirm}
            className="px-5 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold shadow-sm transition-transform active:scale-95"
          >
            Analyse Recording
          </button>
        </div>
      </div>
    </div>
  );
};

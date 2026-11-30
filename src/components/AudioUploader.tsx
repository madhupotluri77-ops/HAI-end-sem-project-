import React, { useState, useRef } from 'react';
import { Upload, FileAudio, AlertCircle, X, CheckCircle2 } from 'lucide-react';
import {
  AUDIO_FILE_ACCEPT_ATTR,
  isAcceptedAudioUpload,
  resolveGeminiAudioMimeType,
} from '../utils/audioMime';

interface AudioUploaderProps {
  isOpen: boolean;
  onClose: () => void;
  onAudioSelected: (file: File) => void;
}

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
    if (!isAcceptedAudioUpload(file)) {
      setError(
        'Please select a valid audio file (MP3, MPEG, MPG, MPGA, WAV, M4A, AAC, WEBM, OGG, OPUS, or FLAC).'
      );
      return;
    }
    // Limit to 45MB
    if (file.size > 45 * 1024 * 1024) {
      setError('File size exceeds 45MB. Please upload a shorter audio clip.');
      return;
    }
    const resolvedMime = resolveGeminiAudioMimeType(file.type, file.name);
    const normalizedFile =
      file.type === resolvedMime
        ? file
        : new File([file], file.name, {
            type: resolvedMime,
            lastModified: file.lastModified,
          });
    setSelectedFile(normalizedFile);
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
      onAudioSelected(selectedFile);
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/75 backdrop-blur-sm">
      <div className="ds-card max-w-lg w-full p-6 relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 w-12 h-12 rounded-full bg-[#1E1E28] hover:bg-[#282836] border border-white/[0.08] text-[#F4F4F8] flex items-center justify-center transition-colors cursor-pointer"
          aria-label="Close upload dialog"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-3 mb-2 pr-14">
          <div className="w-12 h-12 rounded-[16px] bg-[#6366F1]/15 border border-[#6366F1]/30 text-[#22D3EE] flex items-center justify-center shrink-0">
            <Upload className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-[20px] font-bold text-[#F4F4F8]">
              Upload Audio File
            </h3>
            <p className="text-[14px] text-[#A1A1B5]">
              Upload a rehearsal recording for verbatim transcription &amp; metrics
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
          className={`mt-6 border border-dashed rounded-[16px] p-8 text-center cursor-pointer transition-colors ${
            dragOver
              ? 'border-[#6366F1] bg-[#6366F1]/10'
              : 'border-white/10 bg-[#1E1E28] hover:border-white/20 hover:bg-[#282836]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={AUDIO_FILE_ACCEPT_ATTR}
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                handleFile(e.target.files[0]);
              }
            }}
          />

          <FileAudio className="w-10 h-10 mx-auto text-[#22D3EE] mb-3" />
          <p className="text-[16px] font-bold text-[#F4F4F8]">
            Click to browse or drag &amp; drop audio here
          </p>
          <p className="text-[14px] text-[#A1A1B5] mt-1">
            Supports MP3, MPEG, MPG, MPGA, WAV, M4A, AAC, WEBM, OGG, OPUS, and FLAC (up to 45MB)
          </p>
        </div>

        {/* Selected file preview */}
        {selectedFile && (
          <div className="mt-4 p-4 rounded-[16px] bg-[#34D399]/10 border border-[#34D399]/30 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 overflow-hidden">
              <CheckCircle2 className="w-5 h-5 text-[#34D399] shrink-0" />
              <div className="overflow-hidden text-left">
                <p className="text-[14px] font-bold text-[#F4F4F8] truncate">
                  {selectedFile.name}
                </p>
                <p className="text-[14px] text-[#34D399] tabular-nums">
                  {(selectedFile.size / (1024 * 1024)).toFixed(2)} MB — Ready
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedFile(null);
              }}
              className="ds-btn-secondary px-4 text-[14px]"
            >
              Change
            </button>
          </div>
        )}

        {/* Error message */}
        {error && (
          <div className="mt-4 flex items-center gap-2 p-4 rounded-[16px] bg-[#FB7185]/10 text-[#FB7185] text-[14px] font-medium border border-[#FB7185]/30">
            <AlertCircle className="w-4 h-4 shrink-0 text-[#FB7185]" />
            <span>{error}</span>
          </div>
        )}

        {/* Action buttons */}
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="ds-btn-secondary px-5 text-[14px]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!selectedFile}
            onClick={handleConfirm}
            className="ds-btn-primary px-6 text-[14px]"
          >
            Analyse Recording
          </button>
        </div>
      </div>
    </div>
  );
};

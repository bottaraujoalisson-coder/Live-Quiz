import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildVideoConstraints,
  classifyCameraError,
  pickNextVideoDeviceId,
  shouldDefaultMirror,
  toggleFacingMode,
  type CameraFacingMode,
  type CameraSplitPreset,
} from '../utils/cameraHelpers';

export type LiveCameraStatus = 'idle' | 'requesting' | 'active' | 'error';

export interface LiveCameraController {
  enabled: boolean;
  status: LiveCameraStatus;
  stream: MediaStream | null;
  error: string | null;
  facingMode: CameraFacingMode;
  mirrored: boolean;
  splitPreset: CameraSplitPreset;
  canSwitchCamera: boolean;
  devicesCount: number;
  enableCamera: () => Promise<void>;
  disableCamera: () => void;
  toggleCamera: () => Promise<void>;
  retryCamera: () => Promise<void>;
  switchCamera: () => Promise<void>;
  toggleMirror: () => void;
  setMirrored: (mirrored: boolean) => void;
  setSplitPreset: (preset: CameraSplitPreset) => void;
}

function stopMediaStream(stream: MediaStream | null) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore already stopped track
    }
  }
}

export function useLiveCamera(): LiveCameraController {
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState<LiveCameraStatus>('idle');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<CameraFacingMode>('user');
  const [mirrored, setMirrored] = useState<boolean>(true);
  const [splitPreset, setSplitPreset] = useState<CameraSplitPreset>('standard');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const requestSeqRef = useRef(0);

  const refreshVideoDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return [];
    }
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = all.filter((d) => d.kind === 'videoinput');
      setDevices(videoInputs);
      return videoInputs;
    } catch {
      return [];
    }
  }, []);

  const startCapture = useCallback(
    async (targetFacing: CameraFacingMode, targetDeviceId: string | null) => {
      const seq = ++requestSeqRef.current;
      setStatus('requesting');
      setError(null);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (requestSeqRef.current !== seq) return;
        setStatus('error');
        setError('Este navegador ou contexto não oferece acesso à câmera ao vivo.');
        return;
      }

      stopMediaStream(streamRef.current);
      streamRef.current = null;
      setStream(null);

      try {
        const nextStream = await navigator.mediaDevices.getUserMedia({
          video: buildVideoConstraints(targetFacing, targetDeviceId),
          audio: false,
        });

        if (requestSeqRef.current !== seq) {
          stopMediaStream(nextStream);
          return;
        }

        const activeVideoTrack = nextStream.getVideoTracks()[0];
        const trackDeviceId = activeVideoTrack?.getSettings?.().deviceId ?? null;
        if (trackDeviceId) {
          setSelectedDeviceId(trackDeviceId);
        }

        streamRef.current = nextStream;
        setStream(nextStream);
        setStatus('active');
        setError(null);

        void refreshVideoDevices();
      } catch (err) {
        if (requestSeqRef.current !== seq) return;

        // If exact deviceId failed (e.g., unplugged), fallback once to facingMode
        if (targetDeviceId) {
          try {
            const fallbackStream = await navigator.mediaDevices.getUserMedia({
              video: buildVideoConstraints(targetFacing, null),
              audio: false,
            });
            if (requestSeqRef.current !== seq) {
              stopMediaStream(fallbackStream);
              return;
            }
            streamRef.current = fallbackStream;
            setStream(fallbackStream);
            setSelectedDeviceId(null);
            setStatus('active');
            setError(null);
            void refreshVideoDevices();
            return;
          } catch (fallbackErr) {
            if (requestSeqRef.current !== seq) return;
            setStatus('error');
            setError(classifyCameraError(fallbackErr));
            return;
          }
        }

        setStatus('error');
        setError(classifyCameraError(err));
      }
    },
    [refreshVideoDevices],
  );

  const enableCamera = useCallback(async () => {
    setEnabled(true);
    await startCapture(facingMode, selectedDeviceId);
  }, [facingMode, selectedDeviceId, startCapture]);

  const disableCamera = useCallback(() => {
    requestSeqRef.current += 1;
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    setStream(null);
    setEnabled(false);
    setStatus('idle');
    setError(null);
  }, []);

  const toggleCamera = useCallback(async () => {
    if (enabled) {
      disableCamera();
    } else {
      await enableCamera();
    }
  }, [disableCamera, enableCamera, enabled]);

  const retryCamera = useCallback(async () => {
    setEnabled(true);
    await startCapture(facingMode, null);
  }, [facingMode, startCapture]);

  const switchCamera = useCallback(async () => {
    const knownDevices = devices.length > 1 ? devices : await refreshVideoDevices();
    const nextDeviceId = pickNextVideoDeviceId(knownDevices, selectedDeviceId);

    if (nextDeviceId) {
      const nextFacing = toggleFacingMode(facingMode);
      setSelectedDeviceId(nextDeviceId);
      setFacingMode(nextFacing);
      if (enabled) {
        await startCapture(nextFacing, nextDeviceId);
      }
      return;
    }

    const nextFacing = toggleFacingMode(facingMode);
    setFacingMode(nextFacing);
    setSelectedDeviceId(null);
    setMirrored(shouldDefaultMirror(nextFacing));
    if (enabled) {
      await startCapture(nextFacing, null);
    }
  }, [devices, enabled, facingMode, refreshVideoDevices, selectedDeviceId, startCapture]);

  const toggleMirror = useCallback(() => {
    setMirrored((prev) => !prev);
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.addEventListener) {
      return;
    }
    const onDeviceChange = () => {
      void refreshVideoDevices();
    };
    navigator.mediaDevices.addEventListener('devicechange', onDeviceChange);
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', onDeviceChange);
    };
  }, [refreshVideoDevices]);

  useEffect(() => {
    return () => {
      stopMediaStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  return {
    enabled,
    status,
    stream,
    error,
    facingMode,
    mirrored,
    splitPreset,
    canSwitchCamera: devices.length > 1 || facingMode === 'user' || facingMode === 'environment',
    devicesCount: devices.length,
    enableCamera,
    disableCamera,
    toggleCamera,
    retryCamera,
    switchCamera,
    toggleMirror,
    setMirrored,
    setSplitPreset,
  };
}

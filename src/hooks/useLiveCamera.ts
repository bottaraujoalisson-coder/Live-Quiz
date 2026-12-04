import { useCallback, useEffect, useRef, useState } from 'react';
import type { UserAccountSettings } from '../types/account';
import {
  DEFAULT_CAMERA_PIP_SIZE_PCT,
  buildVideoConstraints,
  classifyCameraError,
  clampCameraHeightPct,
  clampCameraSplitHeightPct,
  clampCameraWidthPct,
  pickNextVideoDeviceId,
  shouldDefaultMirror,
  toggleFacingMode,
  type CameraFacingMode,
  type CameraPosition,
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
  position: CameraPosition;
  pipSizePct: number;
  pipHeightPct: number | null;
  splitHeightPct: number | null;
  posXPct: number | null;
  posYPct: number | null;
  canSwitchCamera: boolean;
  devicesCount: number;
  enableCamera: () => Promise<void>;
  disableCamera: () => void;
  setLayoutEnabled: (nextEnabled: boolean) => void;
  setFacingModePref: (facing: CameraFacingMode) => void;
  toggleCamera: () => Promise<void>;
  retryCamera: () => Promise<void>;
  switchCamera: () => Promise<void>;
  toggleMirror: () => void;
  setMirrored: (mirrored: boolean) => void;
  setSplitPreset: (preset: CameraSplitPreset) => void;
  setPosition: (position: CameraPosition, keepCustomCoords?: boolean) => void;
  setPipSizePct: (sizePct: number) => void;
  setPipHeightPct: (heightPct: number | null) => void;
  setSplitHeightPct: (heightPct: number | null) => void;
  setFloatingCoords: (posXPct: number | null, posYPct: number | null) => void;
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

export function useLiveCamera(initial?: Partial<UserAccountSettings>): LiveCameraController {
  const [enabled, setEnabled] = useState<boolean>(() => Boolean(initial?.cameraEnabledByDefault));
  const [status, setStatus] = useState<LiveCameraStatus>('idle');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<CameraFacingMode>(() =>
    initial?.cameraFacingMode === 'environment' ? 'environment' : 'user',
  );
  const [mirrored, setMirrored] = useState<boolean>(() =>
    typeof initial?.cameraMirrored === 'boolean' ? initial.cameraMirrored : true,
  );
  const [splitPreset, setSplitPresetState] = useState<CameraSplitPreset>(() =>
    initial?.cameraSplitPreset === 'compact' ||
    initial?.cameraSplitPreset === 'standard' ||
    initial?.cameraSplitPreset === 'balanced'
      ? initial.cameraSplitPreset
      : 'standard',
  );
  const [position, setPositionState] = useState<CameraPosition>(() =>
    initial?.cameraPosition === 'top' ||
    initial?.cameraPosition === 'bottom' ||
    initial?.cameraPosition === 'pip-top-left' ||
    initial?.cameraPosition === 'pip-top-right' ||
    initial?.cameraPosition === 'pip-bottom-left' ||
    initial?.cameraPosition === 'pip-bottom-right'
      ? initial.cameraPosition
      : 'top',
  );
  const [pipSizePct, setPipSizePctState] = useState<number>(() =>
    typeof initial?.cameraPipSizePct === 'number' && Number.isFinite(initial.cameraPipSizePct)
      ? clampCameraWidthPct(initial.cameraPipSizePct)
      : DEFAULT_CAMERA_PIP_SIZE_PCT,
  );
  const [pipHeightPct, setPipHeightPctState] = useState<number | null>(() =>
    typeof initial?.cameraHeightPct === 'number' && Number.isFinite(initial.cameraHeightPct)
      ? clampCameraHeightPct(initial.cameraHeightPct)
      : null,
  );
  const [splitHeightPct, setSplitHeightPctState] = useState<number | null>(() =>
    typeof initial?.cameraSplitHeightPct === 'number' &&
    Number.isFinite(initial.cameraSplitHeightPct)
      ? clampCameraSplitHeightPct(initial.cameraSplitHeightPct)
      : null,
  );
  const [posXPct, setPosXPctState] = useState<number | null>(() =>
    typeof initial?.cameraPosXPct === 'number' && Number.isFinite(initial.cameraPosXPct)
      ? Math.max(0, Math.min(100, Math.round(initial.cameraPosXPct * 10) / 10))
      : null,
  );
  const [posYPct, setPosYPctState] = useState<number | null>(() =>
    typeof initial?.cameraPosYPct === 'number' && Number.isFinite(initial.cameraPosYPct)
      ? Math.max(0, Math.min(100, Math.round(initial.cameraPosYPct * 10) / 10))
      : null,
  );
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);

  const setSplitPreset = useCallback((preset: CameraSplitPreset) => {
    setSplitPresetState(preset);
    setSplitHeightPctState(null);
  }, []);

  const setPosition = useCallback((nextPosition: CameraPosition, keepCustomCoords = false) => {
    setPositionState(nextPosition);
    if (!keepCustomCoords) {
      setPosXPctState(null);
      setPosYPctState(null);
    }
  }, []);

  const setPipSizePct = useCallback((sizePct: number) => {
    setPipSizePctState(clampCameraWidthPct(sizePct));
  }, []);

  const setPipHeightPct = useCallback((heightPct: number | null) => {
    if (heightPct === null) {
      setPipHeightPctState(null);
    } else {
      setPipHeightPctState(clampCameraHeightPct(heightPct));
    }
  }, []);

  const setSplitHeightPct = useCallback((heightPct: number | null) => {
    if (heightPct === null) {
      setSplitHeightPctState(null);
    } else {
      setSplitHeightPctState(clampCameraSplitHeightPct(heightPct));
    }
  }, []);

  const setFloatingCoords = useCallback((nextX: number | null, nextY: number | null) => {
    setPosXPctState(
      nextX === null || !Number.isFinite(nextX)
        ? null
        : Math.max(0, Math.min(100, Math.round(nextX * 10) / 10)),
    );
    setPosYPctState(
      nextY === null || !Number.isFinite(nextY)
        ? null
        : Math.max(0, Math.min(100, Math.round(nextY * 10) / 10)),
    );
  }, []);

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

  const setLayoutEnabled = useCallback((nextEnabled: boolean) => {
    if (!nextEnabled) {
      requestSeqRef.current += 1;
      stopMediaStream(streamRef.current);
      streamRef.current = null;
      setStream(null);
      setEnabled(false);
      setStatus('idle');
      setError(null);
      return;
    }
    setEnabled(true);
  }, []);

  const setFacingModePref = useCallback((facing: CameraFacingMode) => {
    setFacingMode(facing === 'environment' ? 'environment' : 'user');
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
    position,
    pipSizePct,
    pipHeightPct,
    splitHeightPct,
    posXPct,
    posYPct,
    canSwitchCamera: devices.length > 1 || facingMode === 'user' || facingMode === 'environment',
    devicesCount: devices.length,
    enableCamera,
    disableCamera,
    setLayoutEnabled,
    setFacingModePref,
    toggleCamera,
    retryCamera,
    switchCamera,
    toggleMirror,
    setMirrored,
    setSplitPreset,
    setPosition,
    setPipSizePct,
    setPipHeightPct,
    setSplitHeightPct,
    setFloatingCoords,
  };
}

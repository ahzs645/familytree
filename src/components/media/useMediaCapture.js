/**
 * Camera and microphone for the Media page: gets a stream, shows it in the
 * <video> behind `videoRef`, records it, and lets go of the device when done,
 * cancelled or unmounted.
 *
 *   notify(message, kind)   tells the user how it went
 *   onCaptured(record)      runs after the new media record is stored
 *
 * `captureMode` is null, 'camera', 'audio' or 'video'.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { createMediaRecordFromBlob } from '../../lib/mediaFolderMatch.js';
import { canvasToBlob, stopStream } from './mediaHelpers.js';

const RECORDINGS = {
  audio: { constraints: { audio: true, video: false }, recordType: 'MediaAudio', caption: 'mediaManager.capture.audioTitle', denied: 'mediaManager.capture.micDenied', fallbackType: 'audio/webm' },
  video: { constraints: { audio: true, video: true }, recordType: 'MediaVideo', caption: 'mediaManager.capture.videoTitle', denied: 'mediaManager.capture.cameraDenied', fallbackType: 'video/webm' },
};

function extensionFor(kind, type) {
  if (type.includes('mp4') || type.includes('m4a')) return kind === 'audio' ? 'm4a' : 'mp4';
  return type.includes('mpeg') ? 'mp3' : 'webm';
}

const timeStamp = () => new Date().toISOString().replace(/[:.]/g, '-');

export function useMediaCapture({ notify, onCaptured }) {
  const { t } = useTranslation();
  const [captureMode, setCaptureMode] = useState(null);
  const [captureStream, setCaptureStream] = useState(null);
  const [recording, setRecording] = useState(false);
  const videoRef = useRef(null);
  const recorderRef = useRef(null);
  const cancelledRef = useRef(false);

  useEffect(() => {
    if ((captureMode !== 'camera' && captureMode !== 'video') || !videoRef.current || !captureStream) return;
    videoRef.current.srcObject = captureStream;
    videoRef.current.play().catch(() => {});
  }, [captureMode, captureStream]);

  useEffect(() => () => stopStream(captureStream), [captureStream]);

  // Leaving the page mid-recording throws the recording away.
  useEffect(() => () => {
    cancelledRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
  }, []);

  const close = useCallback(() => {
    setCaptureStream(null);
    setCaptureMode(null);
    setRecording(false);
  }, []);

  const onStartCamera = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      notify(t('mediaManager.capture.unavailable'), 'error');
      return;
    }
    try {
      setCaptureStream(await navigator.mediaDevices.getUserMedia({ video: true, audio: false }));
      setCaptureMode('camera');
    } catch {
      notify(t('mediaManager.capture.cameraDenied'), 'error');
    }
  }, [notify, t]);

  const onCapturePhoto = useCallback(async () => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video?.videoHeight) {
      notify(t('mediaManager.capture.notReady'));
      return;
    }
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      const record = await createMediaRecordFromBlob(await canvasToBlob(canvas, 'image/png'), {
        filename: `camera-${timeStamp()}.png`,
        caption: t('mediaManager.capture.photoTitle'),
        recordType: 'MediaPicture',
      });
      stopStream(captureStream);
      close();
      await onCaptured(record);
      notify(t('mediaManager.capture.photoSaved'), 'success');
    } catch {
      notify(t('mediaManager.capture.saveFailed'), 'error');
    }
  }, [captureStream, close, notify, onCaptured, t]);

  const startRecording = useCallback(async (kind) => {
    const { constraints, recordType, caption, denied, fallbackType } = RECORDINGS[kind];
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      notify(t('mediaManager.capture.unavailable'), 'error');
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia(constraints);
      const recorder = new MediaRecorder(stream);
      const chunks = [];
      cancelledRef.current = false;
      recorder.ondataavailable = (event) => { if (event.data?.size) chunks.push(event.data); };
      recorder.onstop = async () => {
        stopStream(stream);
        close();
        if (cancelledRef.current) return;
        try {
          const type = recorder.mimeType || fallbackType;
          const record = await createMediaRecordFromBlob(new Blob(chunks, { type }), {
            filename: `${kind === 'audio' ? 'recording' : 'video'}-${timeStamp()}.${extensionFor(kind, type)}`,
            caption: t(caption),
            recordType,
          });
          await onCaptured(record);
          notify(t('mediaManager.capture.recordingSaved'), 'success');
        } catch {
          notify(t('mediaManager.capture.saveFailed'), 'error');
        }
      };
      recorderRef.current = recorder;
      setCaptureStream(stream);
      setCaptureMode(kind);
      setRecording(true);
      recorder.start();
    } catch {
      stopStream(stream);
      close();
      notify(t(denied), 'error');
    }
  }, [close, notify, onCaptured, t]);

  const onStopRecording = useCallback(() => {
    cancelledRef.current = false;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
  }, []);

  const onCancelCapture = useCallback(() => {
    cancelledRef.current = true;
    if (recorderRef.current?.state && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
      return;
    }
    stopStream(captureStream);
    close();
  }, [captureStream, close]);

  return {
    captureMode,
    recording,
    videoRef,
    onStartCamera,
    onCapturePhoto,
    onStartAudioRecording: useCallback(() => startRecording('audio'), [startRecording]),
    onStartVideoRecording: useCallback(() => startRecording('video'), [startRecording]),
    onStopRecording,
    onCancelCapture,
  };
}

globalThis.FormaCapture = (() => {
  const native = globalThis.Capacitor?.isNativePlatform();
  const vision = native ? new URL('vendor', document.baseURI).href :
    'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32';
  const model = native ? vision + '/pose_landmarker_lite.task' :
    'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

  async function createDetector() {
    const moduleUrl = vision + (native ? '/vision.js' : '/vision_bundle.mjs');
    const { FilesetResolver, PoseLandmarker } = await import(moduleUrl);
    const files = await FilesetResolver.forVisionTasks(vision + '/wasm');
    const options = {
      baseOptions: { modelAssetPath: model, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.55,
      minPosePresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
    };
    try {
      return await PoseLandmarker.createFromOptions(files, options);
    } catch {
      options.baseOptions.delegate = 'CPU';
      return PoseLandmarker.createFromOptions(files, options);
    }
  }

  const { canRecord } = FormaVideo;

  function stopTracks(stream) {
    stream?.getTracks().forEach(track => track.stop());
  }

  class Capture {
    constructor(video, onInterrupt) {
      this.video = video;
      this.onInterrupt = onInterrupt;
      this.closed = false;
      this.lastVideoTime = -1;
      this.lastInference = -Infinity;
      this.stream = null;
      this.detector = null;
      this.recording = null;
    }

    async open(facing) {
      if ((!native && !globalThis.isSecureContext) || !navigator.mediaDevices?.getUserMedia) {
        throw new Error('Abre Norma por HTTPS o en localhost para acceder a la cámara.');
      }
      stopTracks(this.stream);
      this.stream = null;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (this.closed) {
        stopTracks(stream);
        return;
      }
      this.stream = stream;
      const track = stream.getVideoTracks()[0];
      track.onended = () => {
        if (this.stream === stream) this.onInterrupt('Se interrumpió la cámara.');
      };
      this.video.srcObject = stream;
      this.video.muted = true;
      this.mirrored = (track.getSettings?.().facingMode || facing) === 'user';
      this.video.style.transform = this.mirrored ? 'scaleX(-1)' : '';
      await this.video.play();
      if (!this.detector && !this.closed) {
        try {
          const detector = await createDetector();
          if (this.closed) detector.close();
          else this.detector = detector;
        } catch {
          throw new Error('No se pudo iniciar MediaPipe. Comprueba la conexión y que el navegador admita WebGL. Puedes probar la demo sin conexión.');
        }
      }
      this.lastVideoTime = -1;
    }

    // Una sola inferencia por fotograma, sin acumular trabajo si la cámara es más rápida.
    read(time) {
      const video = this.video;
      if (video.readyState < 2 || video.currentTime === this.lastVideoTime || time - this.lastInference < 55) return null;
      this.lastVideoTime = video.currentTime;
      this.lastInference = time;
      const result = this.detector.detectForVideo(video, time);
      return {
        width: video.videoWidth, height: video.videoHeight, timestamp: this.lastVideoTime * 1000,
        points: result.landmarks[0], world: result.worldLandmarks?.[0],
      };
    }

    startRecording(skeleton, mode) {
      if (!canRecord() || !this.video.videoWidth) return false;
      try {
        this.recording = FormaVideo.camera(this.video, skeleton, this.mirrored, mode,
          () => this.onInterrupt('Se interrumpió la grabación.'));
        return true;
      } catch {
        return false;
      }
    }

    async close() {
      this.closed = true;
      const clip = this.recording?.stop();
      this.recording = null;
      stopTracks(this.stream);
      this.stream = null;
      this.video.srcObject = null;
      this.detector?.close();
      this.detector = null;
      return clip ?? null;
    }
  }

  return { Capture, canRecord, native };
})();

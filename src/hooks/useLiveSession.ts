import { useCallback, useEffect, useRef, useState } from 'react';
import { PointedTarget } from '../types/disaster';

export interface LiveToolAction {
  id: string;
  name: string;
  args: {
    xPct?: number;
    yPct?: number;
    instruction?: string;
    finding?: string;
  };
}

interface UseLiveSessionOptions {
  onToolAction: (action: LiveToolAction) => void;
}

function pcmFloat32ToBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToFloat32Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

export function useLiveSession({ onToolAction }: UseLiveSessionOptions) {
  const [status, setStatus] = useState<'disconnected' | 'connecting' | 'connected' | 'error'>('disconnected');
  const [interactionState, setInteractionState] = useState<'idle' | 'in_progress'>('idle');
  const [inputTranscript, setInputTranscript] = useState('');
  const [outputTranscript, setOutputTranscript] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const onToolActionRef = useRef(onToolAction);
  const lastFrameSentRef = useRef<number>(0);

  onToolActionRef.current = onToolAction;

  const stopPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped
      }
    }
    activeSourcesRef.current = [];
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    }
  }, []);

  const disconnect = useCallback(() => {
    stopPlayback();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }

    setStatus('disconnected');
    setInteractionState('idle');
  }, [stopPlayback]);

  const playPcmChunk = useCallback((base64Audio: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    const float32 = base64ToFloat32Pcm(base64Audio);
    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.copyToChannel(new Float32Array(float32), 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    if (nextStartTimeRef.current < now) {
      nextStartTimeRef.current = now + 0.02;
    }

    source.start(nextStartTimeRef.current);
    nextStartTimeRef.current += buffer.duration;
    activeSourcesRef.current.push(source);
    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
    };
  }, []);

  const connect = useCallback(async () => {
    if (status === 'connected' || status === 'connecting') return;
    setErrorMessage(null);
    setStatus('connecting');
    setInputTranscript('');
    setOutputTranscript('');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        processor.onaudioprocess = (e) => {
          if (ws.readyState !== WebSocket.OPEN) return;
          const channel = e.inputBuffer.getChannelData(0);
          const base64 = pcmFloat32ToBase64(channel);
          ws.send(JSON.stringify({ type: 'audio', data: base64 }));
        };

        source.connect(processor);
        processor.connect(inputCtx.destination);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'status') {
            if (msg.state === 'connected') setStatus('connected');
            if (msg.state === 'closed') setStatus('disconnected');
          } else if (msg.type === 'audio' && msg.data) {
            playPcmChunk(msg.data);
          } else if (msg.type === 'interrupted') {
            stopPlayback();
          } else if (msg.type === 'inputTranscript' && msg.text) {
            setInputTranscript((prev) => (prev ? `${prev} ${msg.text}` : msg.text).slice(-320));
          } else if (msg.type === 'outputTranscript' && msg.text) {
            setOutputTranscript((prev) => (prev ? `${prev} ${msg.text}` : msg.text).slice(-420));
          } else if (msg.type === 'interactionStatus') {
            setInteractionState(msg.status === 'in_progress' ? 'in_progress' : 'idle');
          } else if (msg.type === 'toolCall') {
            onToolActionRef.current({
              id: msg.id,
              name: msg.name,
              args: msg.args ?? {},
            });
          } else if (msg.type === 'error') {
            setErrorMessage(msg.message || 'Live API session error.');
            setStatus('error');
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onerror = () => {
        setErrorMessage('WebSocket connection to Live API failed.');
        setStatus('error');
      };

      ws.onclose = () => {
        setStatus((prev) => (prev === 'error' ? 'error' : 'disconnected'));
      };
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Microphone permission denied or unavailable.';
      setErrorMessage(msg);
      setStatus('error');
      disconnect();
    }
  }, [disconnect, playPcmChunk, status, stopPlayback]);

  const sendPointerContext = useCallback(
    (target: PointedTarget, sceneTitle: string, instruction?: string) => {
      if (wsRef.current?.readyState !== WebSocket.OPEN) return;
      wsRef.current.send(
        JSON.stringify({
          type: 'pointer',
          xPct: target.xPct,
          yPct: target.yPct,
          lat: target.lat,
          lng: target.lng,
          sceneTitle,
          instruction,
        })
      );
    },
    []
  );

  const sendVisualFrame = useCallback(async (imageUrl: string) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    const now = Date.now();
    if (now - lastFrameSentRef.current < 1050) return; // <= 1 FPS rule
    lastFrameSentRef.current = now;

    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = imageUrl;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Frame load error'));
      });
      const canvas = document.createElement('canvas');
      const maxDim = 768;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.8);
      const base64 = jpegDataUrl.split(',')[1];
      if (wsRef.current?.readyState === WebSocket.OPEN && base64) {
        wsRef.current.send(JSON.stringify({ type: 'frame', data: base64 }));
      }
    } catch {
      // Ignore frame capture errors
    }
  }, []);

  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

  return {
    status,
    interactionState,
    inputTranscript,
    outputTranscript,
    errorMessage,
    connect,
    disconnect,
    sendPointerContext,
    sendVisualFrame,
  };
}

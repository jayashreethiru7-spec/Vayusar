import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { WebSocketServer, WebSocket } from 'ws';
import {
  Behavior,
  type FunctionDeclaration,
  FunctionResponseScheduling,
  GoogleGenAI,
  InteractionStatus,
  type LiveServerMessage,
  Modality,
  ThinkingLevel,
  Type,
} from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function loadImageAsInlinePart(imageUrlOrDataUrl: string): {
  mimeType: string;
  data: string;
} {
  if (imageUrlOrDataUrl.startsWith('data:')) {
    const match = imageUrlOrDataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (!match) {
      throw new Error('Invalid base64 image data URL.');
    }
    return { mimeType: match[1], data: match[2] };
  }

  // Safely resolve local workspace asset path (e.g. /src/assets/images/...)
  const cleaned = imageUrlOrDataUrl.replace(/^\/+/, '');
  const resolved = path.resolve(__dirname, cleaned);
  const allowedRoot = path.resolve(__dirname, 'src', 'assets');
  const allowedPublic = path.resolve(__dirname, 'public');

  if (
    !resolved.startsWith(allowedRoot) &&
    !resolved.startsWith(allowedPublic)
  ) {
    throw new Error('Image path outside allowed asset directories.');
  }

  if (!fs.existsSync(resolved)) {
    throw new Error(`Asset not found: ${cleaned}`);
  }

  const ext = path.extname(resolved).toLowerCase();
  const mimeType =
    ext === '.png'
      ? 'image/png'
      : ext === '.webp'
      ? 'image/webp'
      : 'image/jpeg';

  const buffer = fs.readFileSync(resolved);
  return {
    mimeType,
    data: buffer.toString('base64'),
  };
}

function extractApiError(err: unknown): {
  status: number;
  message: string;
  requiresPaidKey: boolean;
} {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  const isQuotaOrBilling =
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('billing') ||
    lower.includes('paid');
  const isAuth =
    lower.includes('403') ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid');

  return {
    status: isQuotaOrBilling ? 429 : isAuth ? 403 : 500,
    message: raw,
    requiresPaidKey: isQuotaOrBilling || isAuth,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // 1. Pre-Disaster Frequency, Weather & SAR Precursor Forecasting
  app.post('/api/analyze-precursor', async (req, res) => {
    try {
      const { scenarioName, region, hazardType, telemetry } = req.body;
      const ai = getAiClient();

      const prompt = `Analyze pre-disaster sensor precursors for "${scenarioName}" (${region}, primary hazard class: ${hazardType}).
Telemetry inputs:
- Seismic / P-wave frequency: ${telemetry.seismicFreqHz} Hz
- Peak Ground Acceleration: ${telemetry.peakGroundAccelG} g
- SAR ground deformation rate: ${telemetry.sarDeformationMmDay} mm/day
- Barometric pressure: ${telemetry.barometricHpa} hPa (tendency: ${telemetry.pressureDropHpaHr} hPa/hr)
- Wind velocity: ${telemetry.windSpeedKt} kt
- Rainfall rate: ${telemetry.rainfallMmHr} mm/hr
- Soil saturation: ${telemetry.soilSaturationPct}%
- River/Surge gauge: ${telemetry.riverGaugeM} m (critical crest threshold: ${telemetry.crestThresholdM} m)
- Hydro-acoustic / infrasound frequency: ${telemetry.hydroAcousticHz} Hz

Predict whether a disaster is imminent BEFORE occurrence based on frequency resonance, weather tendency, and surface saturation/strain. Identify vulnerable infrastructure and pre-emptive protective actions.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              predictedHazard: { type: Type.STRING },
              alertLevel: {
                type: Type.STRING,
                enum: ['Watch', 'Advisory', 'Warning', 'Critical'],
              },
              probabilityPct: { type: Type.NUMBER },
              estimatedLeadTimeHours: { type: Type.NUMBER },
              confidencePct: { type: Type.NUMBER },
              precursorSignals: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    sensor: { type: Type.STRING },
                    reading: { type: Type.STRING },
                    threshold: { type: Type.STRING },
                    status: {
                      type: Type.STRING,
                      enum: ['Nominal', 'Elevated', 'Critical'],
                    },
                  },
                  required: ['sensor', 'reading', 'threshold', 'status'],
                },
              },
              vulnerableAssets: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              preEmptiveActions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              summary: { type: Type.STRING },
            },
            required: [
              'predictedHazard',
              'alertLevel',
              'probabilityPct',
              'estimatedLeadTimeHours',
              'confidencePct',
              'precursorSignals',
              'vulnerableAssets',
              'preEmptiveActions',
              'summary',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const info = extractApiError(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 2. Multimodal Object & Infrastructure Damage Detection on UAV/Satellite Imagery
  app.post('/api/detect-damage', async (req, res) => {
    try {
      const { imageUrl, hazardType, scenarioName } = req.body;
      const ai = getAiClient();
      const imagePart = loadImageAsInlinePart(imageUrl);

      const prompt = `You are a remote sensing UAV and satellite computer vision analyst inspecting "${scenarioName}" (Hazard: ${hazardType}).
Detect up to 8 key objects and infrastructure damage items visible in this image (Buildings, Bridges, Roads, Vehicles, People, Utilities, Affected Areas).
Return normalized bounding boxes [ymin, xmin, ymax, xmax] on a 0 to 1000 integer scale, object class, short descriptive label, damage severity, confidence (0 to 1), and brief engineering notes.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [{ inlineData: imagePart }, { text: prompt }],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                objectClass: {
                  type: Type.STRING,
                  enum: [
                    'Building',
                    'Road',
                    'Bridge',
                    'Vehicle',
                    'Person',
                    'Utility',
                    'Affected Area',
                  ],
                },
                label: { type: Type.STRING },
                severity: {
                  type: Type.STRING,
                  enum: [
                    'Intact',
                    'Minor',
                    'Major',
                    'Destroyed',
                    'Submerged',
                    'Blocked',
                  ],
                },
                confidence: { type: Type.NUMBER },
                bbox: {
                  type: Type.ARRAY,
                  items: { type: Type.INTEGER },
                },
                notes: { type: Type.STRING },
              },
              required: [
                'objectClass',
                'label',
                'severity',
                'confidence',
                'bbox',
                'notes',
              ],
            },
          },
        },
      });

      const detections = JSON.parse((response.text ?? '[]').trim());
      res.json({ detections });
    } catch (err) {
      const info = extractApiError(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 3. Multi-Agent Decision Support & Resource Allocation Pipeline
  app.post('/api/run-agents', async (req, res) => {
    try {
      const { scenarioName, hazardType, telemetry, detections, facilities, roads, mpeMeters } = req.body;
      const ai = getAiClient();

      const prompt = `Coordinate 5 specialized Agentic AI roles for disaster emergency response:
Scenario: ${scenarioName} (${hazardType})
Telemetry: seismic=${telemetry.seismicFreqHz}Hz, pressure=${telemetry.barometricHpa}hPa (${telemetry.pressureDropHpaHr}hPa/hr), rain=${telemetry.rainfallMmHr}mm/hr, river=${telemetry.riverGaugeM}m/${telemetry.crestThresholdM}m.
Georeferencing Mean Positional Error: ${mpeMeters} m (Target <= 10.0 m).
Detections: ${JSON.stringify(detections.slice(0, 8).map((d: any) => ({ id: d.id, class: d.objectClass, label: d.label, severity: d.severity, lat: d.lat, lng: d.lng })))}
Facilities: ${JSON.stringify(facilities)}
Roads: ${JSON.stringify(roads)}

Produce structured findings for the 5 agents ('precursor', 'vision', 'georef', 'spatial', 'planner') and 3 prioritized emergency response recommendations with explainable routing and resources.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              agents: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    agentId: {
                      type: Type.STRING,
                      enum: ['precursor', 'vision', 'georef', 'spatial', 'planner'],
                    },
                    agentName: { type: Type.STRING },
                    role: { type: Type.STRING },
                    status: { type: Type.STRING, enum: ['Completed'] },
                    headline: { type: Type.STRING },
                    rationale: { type: Type.STRING },
                    keyMetrics: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                  },
                  required: [
                    'agentId',
                    'agentName',
                    'role',
                    'status',
                    'headline',
                    'rationale',
                    'keyMetrics',
                  ],
                },
              },
              recommendations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    priority: { type: Type.INTEGER },
                    sectorName: { type: Type.STRING },
                    urgency: {
                      type: Type.STRING,
                      enum: ['Immediate', 'High', 'Moderate'],
                    },
                    accessibility: {
                      type: Type.STRING,
                      enum: ['Clear Road', 'Detour Route', 'Boat / Helipad Only'],
                    },
                    assignedResources: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    recommendedRoute: { type: Type.STRING },
                    etaMinutes: { type: Type.INTEGER },
                    explainableReason: { type: Type.STRING },
                  },
                  required: [
                    'priority',
                    'sectorName',
                    'urgency',
                    'accessibility',
                    'assignedResources',
                    'recommendedRoute',
                    'etaMinutes',
                    'explainableReason',
                  ],
                },
              },
            },
            required: ['agents', 'recommendations'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const info = extractApiError(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  // 4. Nano Banana Point-at-Picture Raster Modification (`gemini-3.1-flash-lite-image`)
  app.post('/api/edit-image', async (req, res) => {
    try {
      const { imageUrl, xPct, yPct, instruction } = req.body;
      const ai = getAiClient();
      const imagePart = loadImageAsInlinePart(imageUrl);

      const editPrompt = `Edit ONLY the region around normalized image coordinates (${Number(xPct).toFixed(1)}% from left, ${Number(yPct).toFixed(1)}% from top). Keep the rest of the aerial/satellite disaster scene unchanged, realistic, and consistent in lighting and camera perspective. User requested change at that pointed location: ${instruction}`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite-image',
        contents: {
          parts: [
            { inlineData: imagePart },
            { text: editPrompt },
          ],
        },
      });

      let editedImageDataUrl: string | null = null;
      let textNotes = '';

      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType ?? 'image/png';
          editedImageDataUrl = `data:${mime};base64,${part.inlineData.data}`;
        } else if (part.text) {
          textNotes += part.text;
        }
      }

      if (!editedImageDataUrl) {
        res.status(502).json({
          error:
            textNotes ||
            'Nano Banana did not return an edited image frame for that instruction.',
          requiresPaidKey: false,
        });
        return;
      }

      res.json({
        editedImageDataUrl,
        summary: textNotes || `Applied Nano Banana edit at (${Number(xPct).toFixed(1)}%, ${Number(yPct).toFixed(1)}%).`,
      });
    } catch (err) {
      const info = extractApiError(err);
      res.status(info.status).json({
        error: info.requiresPaidKey
          ? 'Nano Banana raster image editing (gemini-3.1-flash-lite-image) requires a billing-enabled API key in Settings > Secrets.'
          : info.message,
        requiresPaidKey: info.requiresPaidKey,
      });
    }
  });

  // 5. Spatial Point-and-Annotate Inspection (`gemini-4-hydrogen` standard tier)
  app.post('/api/annotate-point', async (req, res) => {
    try {
      const { imageUrl, xPct, yPct, lat, lng, instruction } = req.body;
      const ai = getAiClient();
      const imagePart = loadImageAsInlinePart(imageUrl);

      const prompt = `The emergency operator pointed at (${Number(xPct).toFixed(1)}% from left, ${Number(yPct).toFixed(1)}% from top), georeferenced to (${lat}, ${lng}), and said: "${instruction}".
Inspect what is at that exact spot in the aerial/satellite photo and create a precision spatial overlay response describing the requested simulation, structural repair, or damage highlight at that point.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [{ inlineData: imagePart }, { text: prompt }],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              effectType: {
                type: Type.STRING,
                enum: [
                  'remediation',
                  'damage_highlight',
                  'flood_simulation',
                  'structural_repair',
                ],
              },
              headline: { type: Type.STRING },
              engineeringNote: { type: Type.STRING },
              colorHex: { type: Type.STRING },
              radiusPct: { type: Type.NUMBER },
            },
            required: [
              'effectType',
              'headline',
              'engineeringNote',
              'colorHex',
              'radiusPct',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json(parsed);
    } catch (err) {
      const info = extractApiError(err);
      res.status(info.status).json({ error: info.message });
    }
  });

  const server = http.createServer(app);

  // WebSocket Bridge for Gemini Live API (`gemini-3.8-live-extended-thinking`)
  const wss = new WebSocketServer({ server, path: '/live' });

  wss.on('connection', async (clientWs: WebSocket) => {
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let isClosed = false;

    const sendJson = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      const ai = getAiClient();

      const modifyPointedRegionTool: FunctionDeclaration = {
        name: 'modify_pointed_region',
        description:
          'Applies a visual edit or engineering modification via Nano Banana and spatial overlay at the exact coordinates where the user pointed on the disaster image.',
        behavior: Behavior.NON_BLOCKING,
        parameters: {
          type: Type.OBJECT,
          properties: {
            xPct: {
              type: Type.NUMBER,
              description: 'Normalized horizontal coordinate (0-100) of the pointed location.',
            },
            yPct: {
              type: Type.NUMBER,
              description: 'Normalized vertical coordinate (0-100) of the pointed location.',
            },
            instruction: {
              type: Type.STRING,
              description: 'Exact visual change or remediation instruction to apply at that spot.',
            },
          },
          required: ['xPct', 'yPct', 'instruction'],
        },
      };

      const inspectPointedRegionTool: FunctionDeclaration = {
        name: 'inspect_pointed_target',
        description:
          'Highlights and logs a structural inspection marker at the pointed coordinates.',
        behavior: Behavior.NON_BLOCKING,
        parameters: {
          type: Type.OBJECT,
          properties: {
            xPct: { type: Type.NUMBER },
            yPct: { type: Type.NUMBER },
            finding: { type: Type.STRING },
          },
          required: ['xPct', 'yPct', 'finding'],
        },
      };

      liveSession = await ai.live.connect({
        model: 'gemini-3.8-live-extended-thinking',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
          },
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [
            {
              functionDeclarations: [
                modifyPointedRegionTool,
                inspectPointedRegionTool,
              ],
            },
          ],
          systemInstruction:
            'You are VayuSAR Live Ops, a concise disaster assessment & spatial image-editing co-pilot. The user sees an aerial UAV or satellite disaster image and can click/point anywhere on it. When they point at coordinates (xPct, yPct) and speak an instruction to change, repair, simulate, or highlight that part of the picture, immediately call modify_pointed_region with those exact coordinates and their instruction, and give a crisp 1-2 sentence spoken confirmation.',
        },
        callbacks: {
          onopen: () => {
            sendJson({ type: 'status', state: 'connected' });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              sendJson({
                type: 'inputTranscript',
                text: content.inputTranscription.text,
              });
            }
            if (content?.outputTranscription?.text) {
              sendJson({
                type: 'outputTranscript',
                text: content.outputTranscription.text,
              });
            }
            if (content?.interrupted) {
              sendJson({ type: 'interrupted' });
            }
            if (content?.interactionStatus) {
              sendJson({
                type: 'interactionStatus',
                status:
                  content.interactionStatus === InteractionStatus.IN_PROGRESS
                    ? 'in_progress'
                    : 'idle',
              });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendJson({ type: 'audio', data: part.inlineData.data });
              }
            }

            for (const call of message.toolCall?.functionCalls ?? []) {
              sendJson({
                type: 'toolCall',
                id: call.id,
                name: call.name,
                args: call.args ?? {},
              });
              if (liveSession && !isClosed) {
                liveSession.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: {
                        result:
                          'Dispatched visual modification to Nano Banana and spatial canvas.',
                      },
                      scheduling: FunctionResponseScheduling.WHEN_IDLE,
                    },
                  ],
                });
              }
            }
          },
          onerror: (err: unknown) => {
            const info = extractApiError(err);
            sendJson({ type: 'error', message: info.message });
          },
          onclose: () => {
            sendJson({ type: 'status', state: 'closed' });
          },
        },
      });
    } catch (err) {
      const info = extractApiError(err);
      sendJson({ type: 'error', message: info.message });
      clientWs.close();
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession || isClosed) return;
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'audio' && msg.data) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'frame' && msg.data) {
          liveSession.sendRealtimeInput({
            video: { data: msg.data, mimeType: 'image/jpeg' },
          });
        } else if (msg.type === 'pointer') {
          const contextText = `Operator pointed reticle at image coordinates (${Number(
            msg.xPct
          ).toFixed(1)}%, ${Number(msg.yPct).toFixed(
            1
          )}%), georeferenced to lat ${msg.lat}, lng ${msg.lng} on scene "${
            msg.sceneTitle
          }".${
            msg.instruction
              ? ` Spoken/Typed instruction: ${msg.instruction}`
              : ' Awaiting voice instruction for this point.'
          }`;
          liveSession.sendRealtimeInput({ text: contextText });
        }
      } catch (err) {
        console.error('WebSocket message parse error:', err);
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      try {
        liveSession?.close();
      } catch {
        // Ignore close errors
      }
    });
  });

  // Vite middleware in dev, static dist in prod
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`VayuSAR server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

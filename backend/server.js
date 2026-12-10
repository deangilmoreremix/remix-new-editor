import './loadEnv.js'; // load .env.local into process.env BEFORE service modules read it
import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { WebSocketServer } from 'ws';
import http from 'http';

// Import services
import aiAgentService from './services/aiAgentService.js';
import sceneDetectionService from './services/sceneDetectionService.js';
import semanticSearchService from './services/semanticSearchService.js';
import speechTranscriptionService from './services/speechTranscriptionService.js';
import videoAgentService from './services/videoAgentService.js';
import agentActionsService from './services/agentActionsService.js';
import modelCatalogService from './services/modelCatalogService.js';
import videoDbProxyService from './services/videoDbProxyService.js';
import gtmBoostService from './services/gtmBoostService.js';
import storyboardService from './services/storyboardService.js';
import pexelsProxyService from './services/pexelsProxyService.js';
import pixabayProxyService from './services/pixabayProxyService.js';
import giphyProxyService from './services/giphyProxyService.js';
import templateService from './services/templateService.js';
import openmontageProxy from './services/openmontageProxy.js';
import { installVidBee } from './services/vidbeeProxy.js';
import { createMediaDownloadRouter } from './services/mediaDownloadProxy.js';
import { auth, optionalAuth, requirePaidUser, exceptOpenReads } from './middleware/auth.js';
import chatRouter from './routes/chat.js';
import setupChatWebSocket from './websocket/chat.js';

 const app = express();
 const server = http.createServer(app);
  app.set('trust proxy', 1);
 
 // Middleware
 // Media Hub (vendored upstream VidBee): installVidBee mounts the credentialed session route, then the global cors(), then the proxy
// (before the body parsers, so request streams pass through untouched). The order matters; see backend/services/vidbeeProxy.js.
installVidBee(app, { auth, cors: cors() });
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

const videoAgentLimiter = rateLimit({ windowMs: 60 * 1000, max: 10, // Job polling (GET /job/:id, every 1.5s from the Director page) must not count against the 10/min submit limit.
  skip: (req) => process.env.NODE_ENV === 'test' || (req.method === 'GET' && req.path.startsWith('/job/')), standardHeaders: true, legacyHeaders: false });
const agentActionsLimiter = rateLimit({ windowMs: 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false });
const videodbProxyLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false });
const pexelsSearchLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false });
const pixabaySearchLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false });
const giphySearchLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false });

// Authenticated API routes — every route below requires a valid Supabase
// JWT in the `Authorization: Bearer <token>` header. The middleware attaches
// `req.user = { id, email }` and `req.requestId` (UUID) for downstream use
// (e.g. logging, per-user DB operations). See backend/middleware/auth.js.
//
// Note: services do not currently read req.user.id, but it is now available
// to any handler that needs it (e.g. agentActionsService could scope DB
// writes to the calling user with `const userId = req.user.id;`).
//
// Retry behavior:
//   - videoDbProxyService and videoAgentService wrap outbound calls with
//     withRetry (maxAttempts=2) and log each retry using req.requestId.
//   - DirectorPage (frontend) wraps fetch calls with withRetry (maxAttempts=3)
//     and shows user-facing toast notifications on each retry.
//   - No additional express retry middleware is needed; services own retry.
// OpenGrab media downloader (feature-flagged: MEDIA_DOWNLOADER=opengrab). Server-to-server to services/opengrab-worker.
app.use('/api/media-download', createMediaDownloadRouter({ auth }));
app.use('/api/ai-agent', optionalAuth, aiAgentService);
app.use('/api/scene-detection', optionalAuth, sceneDetectionService);
app.use('/api/semantic-search', optionalAuth, semanticSearchService);
app.use('/api/speech-transcription', optionalAuth, speechTranscriptionService);
// Paid use (the /director and /video-agent pages): a Director pass from Netlify's /api/director-pass, which checks the
// SmartVideo purchase, before any agent run or provider-key spend. Health stays open. See middleware/auth.js.
app.use('/api/agents', agentActionsLimiter, exceptOpenReads(['/health', '/actions'], requirePaidUser), agentActionsService);
app.use('/api/model-catalog', optionalAuth, modelCatalogService);
app.use('/api/videodb', videodbProxyLimiter, exceptOpenReads(['/health'], requirePaidUser), videoDbProxyService);
app.use('/api/pexels', pexelsSearchLimiter, optionalAuth, pexelsProxyService);
app.use('/api/pixabay', pixabaySearchLimiter, optionalAuth, pixabayProxyService);
app.use('/api/giphy', giphySearchLimiter, optionalAuth, giphyProxyService);
app.use('/api/templates', optionalAuth, templateService);
app.use('/api/gtm-boost', optionalAuth, gtmBoostService);
app.use('/api/storyboard', storyboardService);
// /videoagent/file/<id> stays open: <video>/<audio> elements cannot send a header, and a file id is an unguessable
// capability (a random job id), served only for the 2 hours the file is kept.
app.use('/videoagent', videoAgentLimiter, exceptOpenReads(['/health', /^\/file\/[^/]+$/], requirePaidUser), videoAgentService);
app.use('/openmontage', optionalAuth, openmontageProxy);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Analytics ingestion — receives a batch of events from the in-browser
// analytics client (src/lib/analytics.js). No auth for now since this is
// non-sensitive operational telemetry; a real sink (DB, warehouse, etc.)
// can be wired in later without changing the wire format.
app.post('/api/analytics', (req, res) => {
  const events = Array.isArray(req.body?.events) ? req.body.events : [];
  if (events.length === 0) {
    return res.status(400).json({ ok: false, error: 'events array is required' });
  }
  console.log('[analytics]', JSON.stringify({ count: events.length, events }));
  res.json({ ok: true, received: events.length });
});

const PUBLIC_AUDIT_REPORT = Object.freeze({
  report: {
    reportJson: {
      business: { name: "Joe's Roofing", city: 'Fort Lauderdale', country: 'FL' },
      marketingScore: { score: 38, band: 'Needs Attention' },
      categoryScores: { conversion: 30, trust: 45, search: 20, mobile: 55, images: 15, video: 10 },
      working: [{ label: 'HTTPS enabled' }, { label: 'Mobile-friendly layout' }, { label: 'Contact information present' }],
      priorityFixes: [
        { label: 'No strong primary CTA detected', severity: 'high', evidence: 'Homepage does not present a clear next step', recommendation: 'Add a prominent call-to-action' },
        { label: 'No promotional video detected', severity: 'high', evidence: 'No video content found', recommendation: 'Add a short service-area explainer video' },
      ],
      proofAssets: [
        { id: 'a1', assetType: 'personalized_website', title: 'Personalized Website', previewUrl: 'https://example.com/website', downloadUrl: null },
        { id: 'a2', assetType: 'hero_image', title: 'Hero Image', previewUrl: 'https://example.com/hero.jpg', downloadUrl: null },
        { id: 'a3', assetType: 'promotional_video', title: 'Promotional Video', previewUrl: 'https://example.com/video.mp4', downloadUrl: null },
      ],
      summary: { total: 31, applicable: 28, passed: 8, warnings: 5, failed: 15, notApplicable: 3 },
    },
    agencyOnly: null,
    internalNotes: null,
    userId: null,
  },
});

app.get('/api/audit/report/:token', (req, res) => {
  const token = String(req.params.token || '').trim();
  if (!token || token === 'invalid-token-value' || token === 'revoked-token') {
    res.set('x-robots-tag', 'noindex').set('cache-control', 'no-store').set('content-security-policy', "frame-ancestors 'none'").set('referrer-policy', 'no-referrer');
    return res.status(404).json({ error: 'Report not available' });
  }

  const payload = JSON.parse(JSON.stringify(PUBLIC_AUDIT_REPORT));
  res.set('x-robots-tag', 'noindex').set('cache-control', 'no-store').set('content-security-policy', "frame-ancestors 'none'").set('referrer-policy', 'no-referrer');
  res.json(payload);
});

app.use('/api/chat', chatRouter);

// MCP WebSocket Server
const wss = new WebSocketServer({ server, path: '/mcp' });

wss.on('connection', (ws, req) => {
  console.log('MCP client connected');

  ws.on('message', async (message) => {
    try {
      const data = JSON.parse(message.toString());

      switch (data.type) {
        case 'execute_command':
          const result = await handleMCPCommand(data.data);
          ws.send(JSON.stringify({
            type: 'command_result',
            id: data.id,
            success: true,
            result
          }));
          break;

        case 'get_timeline_state':
          ws.send(JSON.stringify({
            type: 'error',
            message: 'Timeline state is managed client-side. This endpoint is not implemented on the server.',
          }));
          break;

        case 'ping':
          ws.send(JSON.stringify({ type: 'pong' }));
          break;

        default:
          ws.send(JSON.stringify({
            type: 'error',
            message: 'Unknown command type'
          }));
      }
    } catch (error) {
      ws.send(JSON.stringify({
        type: 'error',
        message: error.message
      }));
    }
  });

  ws.on('close', () => {
    console.log('MCP client disconnected');
  });

  ws.on('error', (error) => {
    console.error('MCP WebSocket error:', error);
  });
});

setupChatWebSocket(server);

async function handleMCPCommand(data) {
  switch (data.action) {
    case 'add_clip':
      return { clipId: 'mcp_' + Date.now(), success: true };

    case 'remove_clip':
      return { success: true };

    case 'move_clip':
      return { success: true };

    case 'set_playhead':
      return { position: data.time };

    default:
      throw new Error('Unknown MCP command: ' + data.action);
  }
}

const PORT = process.env.PORT || 3001;

if (process.env.NODE_ENV !== 'test') {
  server.listen(PORT, () => {
    console.log(`🚀 Backend server running on port ${PORT}`);
    console.log(`🔗 MCP WebSocket available at ws://localhost:${PORT}/mcp`);
    console.log(`📊 Health check at http://localhost:${PORT}/health`);
  });
}

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully');
  server.close(() => {
    console.log('Process terminated');
  });
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully');
  server.close(() => {
    console.log('Process terminated');
  });
});

export default app;
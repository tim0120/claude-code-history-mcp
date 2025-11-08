#!/usr/bin/env node
import { EnhancedDatabaseManager } from './dist/core/enhanced-database.js';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Initialize database
const db = new EnhancedDatabaseManager();

// Create simple API server
const server = http.createServer((req, res) => {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET');
  res.setHeader('Content-Type', 'application/json');

  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === '/stats') {
    const stats = db.db.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(error_count) as totalErrors,
        SUM(CASE WHEN success_indicator = 1 THEN 1 ELSE 0 END) as resolved
      FROM conversations
    `).get();

    const topTags = db.getPopularTags(5);

    res.end(JSON.stringify({
      total: stats.total,
      totalErrors: stats.totalErrors,
      resolved: stats.resolved,
      topTags
    }));

  } else if (url.pathname === '/search') {
    const query = url.searchParams.get('q') || '';
    const hasErrors = url.searchParams.get('errors') === 'true';
    const wasResolved = url.searchParams.get('resolved') === 'true';
    const limit = parseInt(url.searchParams.get('limit') || '20');

    const options = {};
    if (query) options.query = query;
    if (hasErrors) options.hasErrors = true;
    if (wasResolved) options.wasResolved = true;
    options.limit = limit;

    try {
      const results = db.searchConversations(options);
      res.end(JSON.stringify(results));
    } catch (error) {
      res.statusCode = 500;
      res.end(JSON.stringify({ error: error.message }));
    }

  } else if (url.pathname === '/') {
    // Serve the HTML viewer
    const html = fs.readFileSync(path.join(__dirname, 'viewer.html'), 'utf-8');
    res.setHeader('Content-Type', 'text/html');
    res.end(html);

  } else {
    res.statusCode = 404;
    res.end(JSON.stringify({ error: 'Not found' }));
  }
});

const PORT = 3456;
server.listen(PORT, () => {
  console.log(`
🚀 Claude Code History Viewer

📊 View your conversations at:
   http://localhost:${PORT}

📡 API endpoints:
   http://localhost:${PORT}/stats    - Get statistics
   http://localhost:${PORT}/search   - Search conversations

💡 Press Ctrl+C to stop
  `);
});
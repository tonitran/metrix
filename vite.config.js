import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import path from 'path'
import { sizeBucket, nameVariants, wikidataEmployees } from './server/companyLookup.js'

// GET/POST a JSON document stored in a file under data/. `kind` is 'array' or 'object'.
function jsonFileEndpoint(server, route, file, kind = 'array') {
  server.middlewares.use(route, (req, res) => {
    const filePath = path.resolve(process.cwd(), file);
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'GET') {
      res.end(fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : (kind === 'array' ? '[]' : '{}'));
      return;
    }
    if (req.method !== 'POST') {
      res.statusCode = 405;
      res.end('{"error":"Method Not Allowed"}');
      return;
    }
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const entries = JSON.parse(body);
        const ok = kind === 'array' ? Array.isArray(entries) : (entries && typeof entries === 'object' && !Array.isArray(entries));
        if (!ok) throw new Error(`Expected an ${kind}`);
        fs.writeFileSync(filePath, JSON.stringify(entries, null, 2), 'utf-8');
        res.end('{"ok":true}');
      } catch (e) {
        console.error(`[save ${route}]`, e);
        res.statusCode = 500;
        res.end(JSON.stringify({ error: e.message }));
      }
    });
  });
}

// ── Company size lookup ──────────────────────────────────────────────
// 1. data/companySizes.json (hand-researched table, also caches past lookups)
// 2. Wikidata "number of employees" (P1128) for companies not in the table
const SIZES_FILE = 'data/companySizes.json';

function companySizeEndpoint(server) {
  server.middlewares.use('/api/company-size', async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    const name = new URL(req.url, 'http://x').searchParams.get('name')?.trim();
    if (!name) { res.statusCode = 400; res.end('{"error":"name required"}'); return; }
    const filePath = path.resolve(process.cwd(), SIZES_FILE);
    const table = fs.existsSync(filePath) ? JSON.parse(fs.readFileSync(filePath, 'utf-8')) : {};
    const byKey = Object.fromEntries(Object.entries(table).map(([k, v]) => [k.toLowerCase().replace(/\s+/g, ' ').trim(), v]));

    for (const v of nameVariants(name)) {
      if (byKey[v]) { res.end(JSON.stringify({ ...byKey[v], matched: v })); return; }
    }
    try {
      let hit = null;
      for (const v of nameVariants(name).reverse()) { // try the cleanest name first
        hit = await wikidataEmployees(v);
        if (hit) break;
      }
      if (!hit) { res.end(JSON.stringify({ size: null, error: 'No size found' })); return; }
      const entry = {
        size: sizeBucket(hit.n),
        employees: `~${hit.n.toLocaleString('en-US')}${hit.year ? ` (${hit.year})` : ''}`,
        source: `wikidata:${hit.id} (${hit.label})`,
        checked: new Date().toLocaleDateString('en-CA'), // local YYYY-MM-DD
      };
      table[name] = entry; // cache for next time
      fs.writeFileSync(filePath, JSON.stringify(table, null, 2) + '\n', 'utf-8');
      res.end(JSON.stringify(entry));
    } catch (e) {
      console.error('[company-size]', e);
      res.statusCode = 502;
      res.end(JSON.stringify({ size: null, error: e.message }));
    }
  });
}

function saveDataPlugin() {
  return {
    name: 'save-data',
    configureServer(server) {
      companySizeEndpoint(server);
      // Leetcode/algo/system design practice log
      jsonFileEndpoint(server, '/api/practice', 'data/practice.json');
      // Behavioral question prep
      jsonFileEndpoint(server, '/api/behavioral', 'data/behavioral.json');
      // Interview project stories (STAR): [{ id, name, context, stack, pitch, situation, task, action, result, notes, status }]
      jsonFileEndpoint(server, '/api/projects', 'data/projects.json');
      // Rewards rulesets, one entry per effective week
      jsonFileEndpoint(server, '/api/rewards', 'data/rewards.json');
      // Strength workouts: [{ id, date, exercises: [{ name, raw }] }]
      jsonFileEndpoint(server, '/api/workouts', 'data/workouts.json');
      // Cardio sessions: [{ id, date, type, effort (1–3), minutes }]
      jsonFileEndpoint(server, '/api/cardio', 'data/cardio.json');
      // Strength exercise catalog + per-exercise goals: [{ id, name, kind, goal }]
      jsonFileEndpoint(server, '/api/exercises', 'data/exercises.json');
      // Rewards wallet: goal, prize catalog, points ledger
      jsonFileEndpoint(server, '/api/wallet', 'data/wallet.json', 'object');
      // System Design prep progress: { [questionId]: { status, notes } } (questions live in src/features/systemDesign/systemDesignBank.js)
      jsonFileEndpoint(server, '/api/system-design', 'data/systemDesign.json', 'object');

      // Job applications: GET /api/data reads, POST /api/save writes (same file).
      jsonFileEndpoint(server, '/api/data', 'data/data.json');
      jsonFileEndpoint(server, '/api/save', 'data/data.json');
    },
  };
}

export default defineConfig({
  plugins: [react(), saveDataPlugin()],
  server: {
    port: 5174,
    strictPort: true,
    host: '127.0.0.1',
    // Autosaved data files: don't reload the app on every save.
    watch: { ignored: ['**/data/**'] },
  },
})

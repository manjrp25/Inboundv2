// Inbound data refresher.
// Pulls each Boston team's record, standing, last result, live game, upcoming games and
// latest headlines from ESPN's public site API and writes data/live.json for the page to read.
// Run it yourself with:  node scripts/update.mjs
// These ESPN feeds are free but unofficial: they aren't documented and can change.

import { readFile, writeFile, mkdir } from 'node:fs/promises';

const BASE = 'https://site.api.espn.com/apis/site/v2/sports';
const TEAMS = {
  celtics:  { sport: 'basketball', league: 'nba', abbr: 'bos' },
  patriots: { sport: 'football',   league: 'nfl', abbr: 'ne'  },
  bruins:   { sport: 'hockey',     league: 'nhl', abbr: 'bos' },
  redsox:   { sport: 'baseball',   league: 'mlb', abbr: 'bos' },
};
const OUT = 'data/live.json';

async function getJSON(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'inbound-boston-sports (personal project)' } });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return res.json();
}

// Scores come back as a string on the scoreboard feed and as an object on the schedule feed.
function scoreOf(c) {
  const s = c?.score;
  if (s == null || s === '') return null;
  const n = typeof s === 'object' ? Number(s.value ?? s.displayValue) : Number(s);
  return Number.isFinite(n) ? n : null;
}

function toGame(ev) {
  const comp = ev?.competitions?.[0];
  if (!comp?.competitors) return null;
  const type = comp.status?.type || ev.status?.type || {};
  const side = (k) => comp.competitors.find((c) => c.homeAway === k);
  const a = side('away'), h = side('home');
  if (!a || !h) return null;
  const team = (c) => ({
    abbr: c.team?.abbreviation || '',
    name: c.team?.shortDisplayName || c.team?.name || c.team?.displayName || '',
    score: scoreOf(c),
  });
  return {
    id: ev.id,
    date: ev.date,
    week: ev.week?.number ?? null,
    state: type.state || 'pre',          // pre, in or post
    detail: type.shortDetail || type.detail || '',
    a: team(a),
    h: team(h),
    tv: comp.broadcasts?.[0]?.media?.shortName || comp.broadcasts?.[0]?.names?.[0] || '',
    venue: comp.venue?.fullName || '',
    link: (ev.links || []).find((l) => (l.rel || []).includes('summary'))?.href || '',
  };
}

async function teamData(id, cfg) {
  const root = `${BASE}/${cfg.sport}/${cfg.league}`;
  const sched = await getJSON(`${root}/teams/${cfg.abbr}/schedule`);
  let record = sched.team?.recordSummary || '';
  let standing = sched.team?.standingSummary || '';
  if (!record || !standing) {
    try {
      const info = await getJSON(`${root}/teams/${cfg.abbr}`);
      record = record || info.team?.record?.items?.[0]?.summary || '';
      standing = standing || info.team?.standingSummary || '';
    } catch (e) { console.warn(`${id}: team info failed, ${e.message}`); }
  }

  const games = (sched.events || []).map(toGame).filter(Boolean);

  // The scoreboard has the freshest score for a game in progress.
  try {
    const board = await getJSON(`${root}/scoreboard`);
    for (const g of (board.events || []).map(toGame).filter(Boolean)) {
      const ours = [g.a.abbr, g.h.abbr].map((x) => x.toLowerCase()).includes(cfg.abbr);
      if (!ours) continue;
      const i = games.findIndex((x) => x.id === g.id);
      if (i >= 0) games[i] = { ...games[i], ...g }; else games.push(g);
    }
  } catch (e) { console.warn(`${id}: scoreboard failed, ${e.message}`); }

  games.sort((x, y) => new Date(x.date) - new Date(y.date));
  const done = games.filter((g) => g.state === 'post' && g.a.score != null && g.h.score != null);
  const upcoming = games.filter((g) => g.state !== 'post').slice(0, 4);
  const isUs = (abbr) => abbr.toLowerCase() === cfg.abbr;
  const results = done.map((g) => {
    const home = isUs(g.h.abbr);
    const ot = /SO/.test(g.detail) ? 'SO' : /OT/.test(g.detail) ? 'OT' : undefined;
    return {
      date: g.date, week: g.week, opp: home ? g.a.abbr : g.h.abbr, home,
      us: home ? g.h.score : g.a.score, them: home ? g.a.score : g.h.score, ...(ot ? { ot } : {}),
    };
  });
  // Latest headlines: headline, date, byline and link only.
  let news = [];
  const teamId = sched.team?.id;
  if (teamId) {
    try {
      const feed = await getJSON(`${root}/news?team=${teamId}&limit=15`);
      news = (feed.articles || [])
        .map((a) => ({
          id: String(a.id || a.dataSourceIdentifier || ''),
          headline: a.headline || '',
          published: a.published || a.lastModified || '',
          byline: a.byline || '',
          url: a.links?.web?.href || '',
        }))
        .filter((a) => a.headline && a.url.startsWith('https://'))
        .slice(0, 8);
    } catch (e) { console.warn(`${id}: news failed, ${e.message}`); }
  }

  return { record, standing, last: done.at(-1) || null, upcoming, results, news };
}

async function main() {
  let previous = null;
  try { previous = JSON.parse(await readFile(OUT, 'utf8')); } catch {}

  const teams = {};
  for (const [id, cfg] of Object.entries(TEAMS)) {
    try {
      teams[id] = await teamData(id, cfg);
      console.log(`${id}: ${teams[id].record || 'no record'}, ${teams[id].upcoming.length} upcoming, ${teams[id].results.length} results, ${teams[id].news.length} headlines`);
    } catch (e) {
      console.warn(`${id}: failed, keeping the last good data. ${e.message}`);
      if (previous?.teams?.[id]) teams[id] = previous.teams[id];
    }
  }
  if (!Object.keys(teams).length) {
    console.error('Every team failed. Leaving data/live.json as it was.');
    process.exit(1);
  }

  // Only write when something changed, so the repo isn't flooded with identical commits.
  const same = previous && JSON.stringify(previous.teams) === JSON.stringify(teams);
  if (same) { console.log('No changes.'); return; }
  await mkdir('data', { recursive: true });
  await writeFile(OUT, JSON.stringify({ updated: new Date().toISOString(), source: 'ESPN public site API', teams }, null, 1) + '\n');
  console.log(`Wrote ${OUT}`);
}

main();

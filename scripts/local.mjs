/**
 * Runs the site against a test database on this computer, never the live one.
 *
 *   npm run local          # database and site, stop both with Ctrl+C
 *   npm run local -- --db  # database only, for scripts and checks
 *
 * The database lives in data/local-db, which git ignores: `postgres` holds the
 * server, `data` a snapshot of market prices.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const PORT = 54329;
// Fixed on purpose. This script rewrites timestamps, so it must not follow
// DATABASE_URL to another database.
const LOCAL_URL = `postgres://postgres@127.0.0.1:${PORT}/skinfast`;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const home = join(root, 'data/local-db');
const dataDir = join(home, 'data');
const logFile = join(home, 'log');
const pgCtl = join(home, 'postgres/bin/pg_ctl');

const runPgCtl = (...args) => spawnSync(pgCtl, ['-D', dataDir, ...args], { encoding: 'utf8' });

function startDatabase() {
  if (runPgCtl('status').status === 0) return false;
  const options = `-p ${PORT} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`;
  // Output is ignored because the server would inherit the pipe and keep it open.
  const { status } = spawnSync(pgCtl, ['-D', dataDir, '-l', logFile, '-o', options, '-w', 'start'], { stdio: 'ignore' });
  if (status !== 0) throw new Error(`The test database did not start. See ${logFile}`);
  return true;
}

async function prepareDatabase() {
  const sql = postgres(LOCAL_URL, { max: 1, onnotice: () => {} });
  try {
    await sql.unsafe(readFileSync(join(root, 'src/lib/schema.sql'), 'utf8'));
    // The site drops order books after a day and re-reads old prices from Steam.
    // Marking the snapshot as recent keeps every page as it was when it was taken.
    for (const table of ['prices', 'last_sold_avg', 'market_stats', 'price_history', 'order_books']) {
      await sql`UPDATE ${sql(table)} SET updated_at = NOW() WHERE updated_at < NOW() - INTERVAL '1 hour'`;
    }
  } finally {
    await sql.end();
  }
}

function untilStopped(child) {
  return new Promise((resolve) => {
    // Ctrl+C reaches the site too. Wait for it to exit before stopping the database.
    for (const signal of ['SIGINT', 'SIGTERM']) {
      process.on(signal, () => (child ? child.kill(signal) : resolve(0)));
    }
    if (child) {
      child.on('error', (error) => {
        console.error(error.message);
        resolve(1);
      });
      child.on('exit', (code) => resolve(code ?? 0));
    } else {
      setInterval(() => {}, 60_000);
    }
  });
}

async function main() {
  if (!existsSync(pgCtl) || !existsSync(dataDir)) {
    throw new Error('There is no test database in data/local-db on this computer.');
  }
  const started = startDatabase();
  let code = 1;
  try {
    await prepareDatabase();
    console.log(`Test database ready: ${LOCAL_URL}`);
    const child = process.argv.includes('--db')
      ? null
      : spawn(process.execPath, [join(root, 'node_modules/next/dist/bin/next'), 'dev'], {
          cwd: root,
          stdio: 'inherit',
          env: { ...process.env, DATABASE_URL: LOCAL_URL },
        });
    code = await untilStopped(child);
  } finally {
    // Leave it alone if another terminal started it.
    if (started) runPgCtl('-m', 'fast', '-w', 'stop');
  }
  process.exit(code);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

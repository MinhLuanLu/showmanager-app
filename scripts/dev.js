// Runs the API server (with auto-restart) and the Vite dev server together.
import { spawn } from 'node:child_process';

const opts = { stdio: 'inherit', shell: true };
const server = spawn('node --disable-warning=ExperimentalWarning --watch server/index.js', opts);
const vite = spawn('npx vite', opts);

const stop = () => { server.kill(); vite.kill(); process.exit(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

import { startHttp, startStdio } from './server.js';

if (process.argv.includes('--stdio')) await startStdio();
else await startHttp(process.env.HOST ?? '127.0.0.1', Number(process.env.PORT ?? 8790));

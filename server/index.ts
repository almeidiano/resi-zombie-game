import { fileURLToPath } from 'node:url';
import { loadMap } from './map.ts';
import { createApp } from './app.ts';

const { PORT = '8080', HOST, MAP_FILE = fileURLToPath(new URL('../condo.glb', import.meta.url)), ALLOWED_ORIGINS = '', MAX_ROOMS = '4' } = process.env;

const app = createApp({ map: await loadMap(MAP_FILE), maxRooms: Number(MAX_ROOMS), origins: ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean) });
const port = await app.listen(Number(PORT), HOST);
console.log(`Resi Game server on port ${port}, up to ${MAX_ROOMS} rooms`);

for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, async () => { await app.close(); process.exit(0); });

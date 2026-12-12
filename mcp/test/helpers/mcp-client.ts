import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { silentLogger } from '../../src/log.js';
import { createServer } from '../../src/server.js';
import { fakeFetch } from './fake-fetch.js';
import { BASE, defaultRoutes } from './deps.js';

/** A real MCP client connected in-memory to the real server over a fake DevDigest API. */
export async function connectClient(routes: Parameters<typeof fakeFetch>[0] = {}) {
  const fake = fakeFetch({ ...defaultRoutes(), ...routes });
  let t = Date.parse('2026-12-06T16:00:00.000Z');
  const { server } = createServer({
    config: { apiUrl: BASE, runWaitSeconds: 90 },
    fetch: fake.fetch,
    log: silentLogger,
    overrides: {
      now: () => t,
      sleep: async (ms) => {
        t += ms;
      },
    },
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: 'contract-test', version: '0.0.0' });
  await client.connect(clientSide);
  return { client, requests: fake.requests, close: () => client.close() };
}

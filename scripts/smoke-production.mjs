import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { PDFDocument } from 'pdf-lib';
import { io } from 'socket.io-client';

const origin = process.argv[2] ?? 'http://localhost:8080';

async function request(path, status, { token, json, ...options } = {}) {
  const headers = new Headers(options.headers);
  if (token) headers.set('authorization', `Bearer ${token}`);
  if (json) headers.set('content-type', 'application/json');
  const response = await fetch(new URL(path, origin), {
    ...options,
    headers,
    body: json ? JSON.stringify(json) : options.body,
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, status, `${options.method ?? 'GET'} ${path}`);
  return response;
}

const ready = await request('/api/ready', 200);
assert.deepEqual((await ready.json()).checks, { db: true, redis: true });
const shell = await request('/palace', 200);
const html = await shell.text();
const script = html.match(/<script[^>]+src="(\/assets\/[^"]+)"/)?.[1];
assert.ok(script, 'Gateway serves the built SPA on a deep link');
await request(script, 200);

async function signup() {
  const response = await request('/api/auth/signup', 201, {
    method: 'POST',
    json: { name: 'Smoke Test', email: `${randomUUID()}@example.com`, password: randomUUID() },
  });
  return (await response.json()).token;
}

await request('/api/auth/login', 401, {
  method: 'POST',
  json: { email: 'demo@pinpoint.app', password: 'pinpoint123' },
});
const owner = await signup();
const other = await signup();
const socket = io(origin, { auth: { token: owner }, transports: ['websocket'], reconnection: false });

try {
  await once(socket, 'connect', { signal: AbortSignal.timeout(5000) });
  const topic = await request('/api/topics', 201, {
    method: 'POST',
    token: owner,
    json: { title: 'Smoke test notes' },
  });
  const topicPath = `/api/topics/${(await topic.json()).id}`;
  const document = await PDFDocument.create();
  document.addPage().drawText('An example study page.');
  const form = new FormData();
  form.set('file', new Blob([await document.save()], { type: 'application/pdf' }), 'notes.pdf');

  let completion;
  socket.once('file:done', (event) => { completion = event; });
  const upload = await request(`${topicPath}/files`, 202, { method: 'POST', token: owner, body: form });
  const { fileId } = await upload.json();
  const deadline = Date.now() + 20_000;
  while (!completion && Date.now() < deadline) await delay(100);
  assert.equal(completion?.fileId, fileId, 'Worker completion reached the owner over WebSocket');

  const job = await request(`${topicPath}/files/${fileId}/job`, 200, { token: owner });
  assert.equal((await job.json()).stage, 'done');
  const detail = await request(topicPath, 200, { token: owner });
  const fileUrl = (await detail.json()).files[0].url;
  const file = await request(fileUrl, 200, { token: owner });
  assert.equal(file.headers.get('content-type'), 'application/pdf');
  await request(fileUrl, 401);
  await request(fileUrl, 404, { token: other });
} finally {
  socket.disconnect();
}

console.log('Production smoke test passed for gateway, PostgreSQL, Redis, worker, WebSocket, and private uploads.');

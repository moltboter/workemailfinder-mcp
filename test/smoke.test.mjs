import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';

function start() {
  const p = spawn('node', ['dist/index.js'], {
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  let buf = '';
  const pending = new Map();
  p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (line.trim()) {
        const m = JSON.parse(line);
        pending.get(m.id)?.(m);
      }
    }
  });
  let id = 0;
  const rpc = (method, params) =>
    new Promise((resolve) => {
      const n = ++id;
      pending.set(n, resolve);
      p.stdin.write(
        JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n'
      );
    });
  return { p, rpc };
}

async function session() {
  const s = start();
  await s.rpc('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'test', version: '0' },
  });
  s.p.stdin.write(
    JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) +
      '\n'
  );
  return s;
}

const call = async (s, name, args) => {
  const r = await s.rpc('tools/call', { name, arguments: args });
  return {
    ...r.result,
    data: r.result.isError ? null : JSON.parse(r.result.content[0].text),
  };
};

test('lists three tools', async () => {
  const s = await session();
  const r = await s.rpc('tools/list', {});
  assert.deepEqual(r.result.tools.map((t) => t.name).sort(), [
    'check_domain_deliverability',
    'check_emails',
    'email_permutations',
  ]);
  s.p.kill();
});

test('email_permutations works offline', async () => {
  const s = await session();
  const r = await call(s, 'email_permutations', {
    first_name: 'Jane',
    last_name: 'Doe',
    domain: 'https://www.example.com/',
  });
  assert.equal(r.data.domain, 'example.com');
  assert.match(r.data.note, /verified work emails, use the website/);
  assert.ok(r.data.candidates.some((c) => c.email === 'jane.doe@example.com'));
  const bad = await call(s, 'email_permutations', {
    first_name: '',
    domain: 'x',
  });
  assert.equal(bad.isError, true);
  s.p.kill();
});

test('check_emails flags typos, disposable and bad syntax', async () => {
  const s = await session();
  const r = await call(s, 'check_emails', {
    emails: ['jane@gmial.com', 'x@mailinator.com', 'bad@@x'],
  });
  const v = Object.fromEntries(
    r.data.results.map((x) => [x.email ?? x.input, x.verdict])
  );
  assert.equal(r.data.results[1].verdict, 'invalid');
  assert.equal(r.data.results[2].verdict, 'invalid');
  assert.notEqual(r.data.results[0].verdict, 'ok', JSON.stringify(v));
  s.p.kill();
});

test(
  'a website IP cannot override an explicit Null MX',
  { skip: process.env.OFFLINE === '1' },
  async (t) => {
    const s = await session();
    t.after(() => s.p.kill());
    const domain = await call(s, 'check_domain_deliverability', {
      domain: 'example.com',
    });
    assert.equal(domain.data.mx.hasMail, false);
    const list = await call(s, 'check_emails', {
      emails: ['demo@example.com'],
    });
    assert.equal(list.data.results[0].mx, false);
  }
);

test(
  'check_domain_deliverability reads live DNS',
  { skip: process.env.OFFLINE === '1' },
  async () => {
    const s = await session();
    const r = await call(s, 'check_domain_deliverability', {
      domain: 'google.com',
    });
    assert.equal(r.data.mx.status, 'pass', r.data.mx.summary);
    assert.equal(r.data.spf.status === 'fail', false, r.data.spf.summary);
    assert.equal(r.data.dmarc.status === 'fail', false, r.data.dmarc.summary);
    s.p.kill();
  }
);

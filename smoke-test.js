const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';

async function runSmokeTests() {
  console.log('Running GymPro End-to-End Smoke Tests against ' + BASE_URL + '...\n');
  let passed = 0;
  let failed = 0;

  async function check(name, fn) {
    try {
      await fn();
      console.log('  [PASS] ' + name);
      passed += 1;
    } catch (err) {
      console.error('  [FAIL] ' + name + ' -> ' + err.message);
      failed += 1;
    }
  }

  // 1. Public Pages
  for (const route of ['/', '/gyms', '/compare', '/match', '/login', '/register']) {
    await check('GET ' + route + ' returns 200', async () => {
      const res = await fetch(BASE_URL + route);
      if (res.status !== 200) throw new Error('Expected 200, got ' + res.status);
    });
  }

  // 2. Protected Role Routes Redirect Unauthenticated Visitors
  for (const route of ['/account', '/owner/dashboard', '/admin/dashboard']) {
    await check('RBAC Guard blocks unauthenticated GET ' + route, async () => {
      const res = await fetch(BASE_URL + route, { redirect: 'manual' });
      if (res.status !== 302) throw new Error('Expected 302 redirect, got ' + res.status);
    });
  }

  // 3. Platform-Wide AI Chatbot
  await check('POST /chat (Platform-Wide Scope) returns grounded reply', async () => {
    const res = await fetch(BASE_URL + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Best female gym in Dhanmondi?' })
    });
    const data = await res.json();
    if (res.status !== 200 || !data.reply) throw new Error('Invalid AI reply');
  });

  // 4. Single-Gym AI Chatbot
  await check('POST /chat (Single-Gym Scope, gym_id=1) returns grounded reply', async () => {
    const res = await fetch(BASE_URL + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gym_id: 1, question: 'Monthly package price koto?' })
    });
    const data = await res.json();
    if (res.status !== 200 || !data.reply) throw new Error('Invalid single-gym AI reply');
  });

  console.log('\nSummary: ' + passed + ' passed, ' + failed + ' failed.');
  if (failed > 0) process.exit(1);
}

runSmokeTests();
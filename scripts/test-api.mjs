import assert from 'node:assert/strict';

const BASE = process.env.TEST_API_BASE || 'http://127.0.0.1:3000';

async function req(method, path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

async function run() {
  console.log('Testing KOMA API at', BASE);

  const health = await req('GET', '/api/health');
  assert.equal(health.status, 200, 'health should return 200');

  const latest = await req('GET', '/api/launcher/releases/latest');
  assert.equal(latest.status, 200, 'latest release should return 200');
  assert.ok(latest.json.version, 'latest release must have version');

  const releases = await req('GET', '/api/launcher/releases');
  assert.equal(releases.status, 200);
  assert.ok(Array.isArray(releases.json) && releases.json.length >= 1);

  const news = await req('GET', '/api/news');
  assert.equal(news.status, 200);
  assert.ok(Array.isArray(news.json) && news.json.length >= 1);

  const newsOne = await req('GET', `/api/news/${news.json[0].id}`);
  assert.equal(newsOne.status, 200);

  // Unauthenticated access to admin must be 401
  const unauthAdmin = await req('GET', '/api/admin/users');
  assert.equal(unauthAdmin.status, 401, 'unauth admin must be 401');

  // Register normal user
  const suffix = Date.now().toString(36);
  const reg = await req('POST', '/api/auth/register', {
    username: `user_${suffix}`,
    email: `user_${suffix}@example.com`,
    password: 'StrongPassword123!',
    confirmPassword: 'StrongPassword123!',
  });
  assert.equal(reg.status, 201, `register failed: ${JSON.stringify(reg.json)}`);
  assert.ok(reg.json.token);
  const userToken = reg.json.token;

  // Duplicate email must fail 409
  const dup = await req('POST', '/api/auth/register', {
    username: `other_${suffix}`,
    email: `user_${suffix}@example.com`,
    password: 'StrongPassword123!',
    confirmPassword: 'StrongPassword123!',
  });
  assert.equal(dup.status, 409, 'duplicate email must return 409');

  // Login
  const login = await req('POST', '/api/auth/login', {
    identifier: `user_${suffix}@example.com`,
    password: 'StrongPassword123!',
    rememberMe: true,
  });
  assert.equal(login.status, 200);

  // /api/auth/me
  const me = await req('GET', '/api/auth/me', null, userToken);
  assert.equal(me.status, 200);
  assert.equal(me.json.user.role, 'USER');

  // Normal user forbidden on admin route (server-enforced RBAC)
  const forbiddenAdmin = await req('GET', '/api/admin/users', null, userToken);
  assert.equal(forbiddenAdmin.status, 403, 'USER must get 403 on admin endpoints');

  // Forgot password
  const forgot = await req('POST', '/api/auth/forgot-password', { email: `user_${suffix}@example.com` });
  assert.equal(forgot.status, 200);

  // Logout
  const out = await req('POST', '/api/auth/logout', null, userToken);
  assert.equal(out.status, 200);
  const afterLogout = await req('GET', '/api/auth/me', null, userToken);
  assert.equal(afterLogout.status, 401, 'logged out token must return 401');

  console.log('ALL API SMOKE TESTS PASSED');
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});

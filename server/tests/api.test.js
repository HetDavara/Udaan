import test from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.TEST_API_URL || 'http://127.0.0.1:5000/api';

async function req(path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('UDAAN API End-to-End Test Suite', async (t) => {
  let adminToken = '';
  let participantToken = '';
  let volunteerToken = '';
  let createdEventId = '';
  let createdRegId = '';
  let qrToken = '';

  await t.test('1. Health check returns ok', async () => {
    const res = await req('/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.status, 'ok');
    assert.equal(res.data.service, 'UDAAN API');
  });

  await t.test('2. Register does not leak token & blocks unverified login', async () => {
    const email = `testuser_${Date.now()}@udaan.org`;
    const reg = await req('/auth/register', {
      method: 'POST',
      body: {
        name: 'Test Participant',
        email,
        password: 'Password123!',
        phone: '9999988888',
        organization: 'NIT Trichy',
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.devVerificationToken, undefined);
    assert.equal(reg.data.devVerificationUrl, undefined);

    // Duplicate registration should fail
    const dupReg = await req('/auth/register', {
      method: 'POST',
      body: {
        name: 'Test Participant',
        email,
        password: 'Password123!',
      },
    });
    assert.equal(dupReg.status, 409);

    // Login before verification should return 403
    const preLogin = await req('/auth/login', {
      method: 'POST',
      body: { email, password: 'Password123!' },
    });
    assert.equal(preLogin.status, 403);
    assert.equal(preLogin.data.needsVerification, true);
    assert.equal(preLogin.data.message, 'Please verify your email address before logging in.');

    // Invalid verification token should return 400
    const badVerify = await req('/auth/verify-email', {
      method: 'POST',
      body: { token: 'a'.repeat(64) },
    });
    assert.equal(badVerify.status, 400);
    assert.equal(badVerify.data.code, 'TOKEN_INVALID');

    // Use existing verified demo participant for remaining API tests
    const login = await req('/auth/login', {
      method: 'POST',
      body: { email: 'participant@udaan.org', password: 'Password123!' },
    });
    assert.equal(login.status, 200);
    assert.ok(login.data.token);
    assert.equal(login.data.user.role, 'participant');
    assert.equal(login.data.user.emailVerified, true);
    participantToken = login.data.token;
  });

  await t.test('3. Seeded Admin and Volunteer login & RBAC enforcement', async () => {
    const adminLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: 'admin@udaan.org', password: 'Password123!' },
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, 'admin');
    adminToken = adminLogin.data.token;

    const volLogin = await req('/auth/login', {
      method: 'POST',
      body: { email: 'volunteer@udaan.org', password: 'Password123!' },
    });
    assert.equal(volLogin.status, 200);
    assert.equal(volLogin.data.user.role, 'volunteer');
    volunteerToken = volLogin.data.token;

    // Participant cannot access admin overview
    const forbidden = await req('/admin/overview', { token: participantToken });
    assert.equal(forbidden.status, 403);

    // Admin can access admin overview
    const allowed = await req('/admin/overview', { token: adminToken });
    assert.equal(allowed.status, 200);
    assert.ok(typeof allowed.data.stats.totalUsers === 'number');
  });

  await t.test('4. Payment routes are completely removed', async () => {
    const res = await req('/payments/my', { token: participantToken });
    assert.equal(res.status, 404);
  });

  await t.test('5. Admin creates an event and updates rounds', async () => {
    const create = await req('/events', {
      method: 'POST',
      token: adminToken,
      body: {
        title: 'UDAAN Test Robotics Challenge',
        description: 'Automated test event',
        category: 'Technical',
        venue: 'Robotics Lab',
        date: new Date(Date.now() + 86400000 * 3).toISOString(),
        registrationType: 'both',
        minTeamSize: 1,
        maxTeamSize: 3,
        maxParticipants: 50,
        rules: ['Follow safety guidelines'],
      },
    });
    assert.equal(create.status, 201);
    createdEventId = create.data.event._id;

    const rounds = await req(`/events/${createdEventId}/rounds`, {
      method: 'PUT',
      token: adminToken,
      body: {
        rounds: [{ name: 'Round 1', status: 'ongoing', scheduledAt: '10:00 AM', venue: 'Lab 1' }],
      },
    });
    assert.equal(rounds.status, 200);
    assert.equal(rounds.data.event.rounds.length, 1);
  });

  await t.test('6. Participant registers for event & receives QR pass', async () => {
    const badTeam = await req('/registrations', {
      method: 'POST',
      token: participantToken,
      body: {
        eventId: createdEventId,
        registrationType: 'team',
        teamName: 'Invalid Bots',
        teamMembers: [{ name: 'Unregistered', email: 'unregistered@udaan.org' }],
      },
    });
    assert.equal(badTeam.status, 400);

    const reg = await req('/registrations', {
      method: 'POST',
      token: participantToken,
      body: {
        eventId: createdEventId,
        registrationType: 'team',
        teamName: 'Test Bots',
        teamMembers: [{ name: 'Vikram Singh', email: 'vikram@udaan.org', phone: '9876543210' }],
      },
    });
    assert.equal(reg.status, 201);
    createdRegId = reg.data.registration._id;
    qrToken = reg.data.registration.qrToken;
    assert.ok(qrToken.startsWith('UDAAN:'));
    assert.ok(reg.data.registration.qrCodeDataUrl.startsWith('data:image/png;base64,'));

    // Duplicate registration should fail
    const dup = await req('/registrations', {
      method: 'POST',
      token: participantToken,
      body: { eventId: createdEventId, registrationType: 'individual' },
    });
    assert.equal(dup.status, 400);
  });

  await t.test('7. Volunteer scans QR pass & duplicate scan is prevented', async () => {
    const scan1 = await req('/attendance/scan', {
      method: 'POST',
      token: volunteerToken,
      body: { qrToken, eventId: createdEventId },
    });
    assert.equal(scan1.status, 200);
    assert.equal(scan1.data.registration.checkedIn, true);

    const scan2 = await req('/attendance/scan', {
      method: 'POST',
      token: volunteerToken,
      body: { qrToken, eventId: createdEventId },
    });
    assert.equal(scan2.status, 409);
    assert.equal(scan2.data.alreadyCheckedIn, true);
  });

  await t.test('8. Notifications & cleanup of test event', async () => {
    const notif = await req('/notifications', {
      method: 'POST',
      token: adminToken,
      body: {
        title: 'Test Announcement',
        message: 'Testing notification broadcast',
        targetRole: 'all',
      },
    });
    assert.equal(notif.status, 201);

    const list = await req('/notifications', { token: participantToken });
    assert.equal(list.status, 200);
    assert.ok(list.data.notifications.length >= 1);

    // Clean up test event
    const del = await req(`/events/${createdEventId}`, {
      method: 'DELETE',
      token: adminToken,
    });
    assert.equal(del.status, 200);
  });
});

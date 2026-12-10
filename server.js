import path from 'node:path';
import { stat } from 'node:fs/promises';
import express from 'express';
import helmet from 'helmet';
import { toNodeHandler, fromNodeHeaders } from 'better-auth/node';
import { auth } from './auth.js';
import { db } from './db.js';
import { readSchoolConfig, writeSchoolConfig, schoolConfigSummary, parseBellScheduleCsv, parseCalendarCsv, schoolDateKey } from './school-config.js';

const app = express();
const port = Number(process.env.PORT || 3000);
const publicDir = path.resolve('public');
const plainHttpDeployment = String(process.env.BETTER_AUTH_URL || '')
  .trim()
  .toLowerCase()
  .startsWith('http://');

app.disable('x-powered-by');
app.use((req,res,next) => helmet({
  // Internal-network deployments may intentionally use plain HTTP.
  // BETTER_AUTH_URL controls this automatically so HTTPS deployments
  // retain Helmet's normal HSTS and upgrade-insecure-requests behavior.
  ...(plainHttpDeployment ? { strictTransportSecurity: false } : {}),
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      frameSrc: ["'self'"],
      mediaSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'self'"],
      ...(plainHttpDeployment ? { upgradeInsecureRequests: null } : {})
    }
  },
  crossOriginEmbedderPolicy: false
})(req,res,next));

// Better Auth must receive the request before Express parses the body.
app.all('/api/auth/*splat', toNodeHandler(auth));

app.use(express.json({ limit: '2mb' }));
app.use('/static', (req, res, next) => {
  if (req.path.endsWith('.html')) return res.status(404).end();
  next();
}, express.static(publicDir, {
  index: false,
  maxAge: 0,
  etag: false,
  setHeaders(res) { res.setHeader('Cache-Control', 'no-store, max-age=0'); }
}));

function emptyState() {
  return {
    version: 11,
    theme: 'light',
    dayType: 'A',
    dayOverride: 'auto',
    scheduleOverride: 'auto',
    sidebarWidth: 292,
    displaySettings: { colorStyle: 'stroke', palette: 'muted' },
    attendanceReminderEnabled: true,
    activeClassId: '',
    attendanceStatus: { dismissedPeriodKey: '' },
    classes: {}
  };
}

async function sessionFor(req) {
  return auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
}

function passwordChangeRequired(id) {
  return Boolean(db.prepare('SELECT user_id FROM password_change_required WHERE user_id = ?').get(id));
}
function flagPasswordChange(id) {
  db.prepare('INSERT OR IGNORE INTO password_change_required (user_id) VALUES (?)').run(id);
}
async function requireAuth(req, res, next) {
  try {
    const session = await sessionFor(req);
    if (!session?.user) return res.status(401).json({ error: 'Authentication required.' });
    if (passwordChangeRequired(session.user.id)) return res.status(403).json({error:'Password change required.', code:'PASSWORD_CHANGE_REQUIRED'});
    req.authSession = session;
    next();
  } catch (error) {
    console.error('Authentication check failed:', error);
    res.status(500).json({ error: 'Could not verify the current session.' });
  }
}

function isAdminUser(user) {
  return String(user?.role || '').split(',').map(value => value.trim()).includes('admin');
}

async function requireAdmin(req, res, next) {
  await requireAuth(req, res, () => {
    if (!isAdminUser(req.authSession.user)) return res.status(403).json({ error: 'Administrator access required.' });
    next();
  });
}

async function requirePageAuth(req, res, next) {
  try {
    const session = await sessionFor(req);
    if (!session?.user) return res.redirect('/login');
    if (passwordChangeRequired(session.user.id)) return res.redirect('/change-password');
    req.authSession = session;
    next();
  } catch {
    res.redirect('/login');
  }
}

async function requireAdminPage(req, res, next) {
  await requirePageAuth(req, res, () => {
    if (!isAdminUser(req.authSession.user)) return res.redirect('/');
    next();
  });
}

app.get('/login', async (req, res) => {
  const session = await sessionFor(req).catch(() => null);
  if (session?.user) return res.redirect(passwordChangeRequired(session.user.id) ? '/change-password' : '/');
  res.sendFile(path.join(publicDir, 'login.html'));
});

app.get('/change-password', async (req,res) => {
  const session = await sessionFor(req).catch(() => null);
  if (!session?.user) return res.redirect('/login');
  if (!passwordChangeRequired(session.user.id)) return res.redirect('/');
  res.setHeader('Cache-Control','no-store');
  res.sendFile(path.join(publicDir,'change-password.html'));
});

const passwordAttempts = new Map();
app.post('/api/required-password-change', async (req,res) => {
  try {
    const session = await sessionFor(req);
    if (!session?.user) return res.status(401).json({error:'Sign in again.'});
    if (!passwordChangeRequired(session.user.id)) return res.status(400).json({error:'No password change required.'});
    const origin = req.get('origin');
    const configuredOrigin = new URL(process.env.BETTER_AUTH_URL || `http://localhost:${port}`).origin;
    if (origin !== configuredOrigin) return res.status(403).json({error:'Untrusted request origin.'});
    const now = Date.now();
    for (const [id,entry] of passwordAttempts) if (entry.until <= now) passwordAttempts.delete(id);
    const attempts = passwordAttempts.get(session.user.id) || {count:0,until:now+60000};
    if (attempts.count >= 5) return res.status(429).json({error:'Too many attempts. Try again in a minute.'});
    attempts.count++; passwordAttempts.set(session.user.id,attempts);
    const {currentPassword,newPassword,confirmPassword} = req.body || {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 10 || newPassword !== confirmPassword || currentPassword === newPassword) return res.status(400).json({error:'Enter your temporary password and a different matching password (10+ characters).'});
    const result = await auth.api.changePassword({body:{currentPassword,newPassword,revokeOtherSessions:true},headers:fromNodeHeaders(req.headers),asResponse:true});
    if (!result.ok) {
      const payload = await result.json().catch(() => ({}));
      return res.status(400).json({error:payload.message || 'Could not change password.'});
    }
    db.prepare('DELETE FROM password_change_required WHERE user_id = ?').run(session.user.id);
    passwordAttempts.delete(session.user.id);
    for (const cookie of result.headers.getSetCookie()) res.append('Set-Cookie',cookie);
    res.json({ok:true});
  } catch(error) {res.status(400).json({error:'Could not change password. Verify your current password and try again.'});}
});

app.get('/', requirePageAuth, (req, res) => res.sendFile(path.join(publicDir, 'index.html')));
app.get('/dashboard', (req, res) => res.sendFile(path.join(publicDir, 'dashboard.html')));

// Public classroom music: choose only the two known files in the read-only mount.
async function resolveMusicFile() {
  for (const [name, type] of [['lofi.mp3', 'audio/mpeg'], ['lofi.webm', 'audio/webm']]) {
    const filename = '/app/music/' + name;
    try {
      const info = await stat(filename);
      if (info.isFile() && info.size > 0) return { filename, type };
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
    }
  }
  return null;
}

// Express sendFile handles HEAD and byte ranges without loading the full track.
// Retain the old endpoint for cached dashboard scripts.
app.get(['/media/lofi', '/media/lofi.mp3'], async (req, res, next) => {
  try {
    const track = await resolveMusicFile();
    if (!track) return res.status(404).json({ error: 'Install lofi.mp3 or lofi.webm in the music directory.' });
    res.type(track.type);
    res.sendFile(track.filename, { acceptRanges: true, cacheControl: true, maxAge: 0 }, error => {
      if (!error) return;
      if (res.headersSent) return next(error);
      if (error.status === 404 || error.code === 'ENOENT') return res.status(404).json({ error: 'Classroom music file is not installed.' });
      next(error);
    });
  } catch (error) { next(error); }
});

app.get('/draw-chart', requirePageAuth, (req, res) => res.sendFile(path.join(publicDir, 'draw-chart', 'index.html')));
app.get('/admin', requireAdminPage, (req, res) => res.sendFile(path.join(publicDir, 'admin.html')));

app.get('/api/public/school-info', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.json({ schoolConfig: readSchoolConfig() });
});

app.get('/api/bootstrap', requireAuth, (req, res) => {
  const user = req.authSession.user;
  const row = db.prepare('SELECT state_json FROM user_state WHERE user_id = ?').get(user.id);
  let state = emptyState();
  if (row?.state_json) {
    try { state = JSON.parse(row.state_json); } catch { state = emptyState(); }
  }
  res.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role || 'user'
    },
    state,
    schoolConfig: readSchoolConfig()
  });
});

app.put('/api/state', requireAuth, (req, res) => {
  const state = req.body?.state;
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return res.status(400).json({ error: 'A state object is required.' });
  }
  const serialized = JSON.stringify(state);
  if (Buffer.byteLength(serialized, 'utf8') > 1_500_000) {
    return res.status(413).json({ error: 'Seating-chart state is unexpectedly large.' });
  }
  db.prepare(`
    INSERT INTO user_state (user_id, state_json, created_at, updated_at)
    VALUES (?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT(user_id) DO UPDATE SET
      state_json = excluded.state_json,
      updated_at = CURRENT_TIMESTAMP
  `).run(req.authSession.user.id, serialized);
  res.json({ ok: true });
});



app.get('/api/admin/school-config', requireAdmin, (req, res) => {
  res.json(schoolConfigSummary());
});

app.post('/api/admin/school-config/bell-schedule', requireAdmin, (req, res) => {
  try {
    const schedules = parseBellScheduleCsv(req.body?.csv);
    const config = readSchoolConfig();
    config.bellSchedules = schedules;
    config.bellConfigured = true;
    config.bellUpdatedAt = new Date().toISOString();
    res.json(schoolConfigSummary(writeSchoolConfig(config)));
  } catch (error) {
    res.status(400).json({ error: error?.message || 'Could not import bell schedule CSV.' });
  }
});

app.post('/api/admin/school-config/calendar', requireAdmin, (req, res) => {
  try {
    const calendar = parseCalendarCsv(req.body?.csv);
    const config = readSchoolConfig();
    config.calendar = calendar;
    config.calendarConfigured = true;
    config.calendarUpdatedAt = new Date().toISOString();
    res.json(schoolConfigSummary(writeSchoolConfig(config)));
  } catch (error) {
    res.status(400).json({ error: error?.message || 'Could not import calendar CSV.' });
  }
});

app.put('/api/admin/school-config/late-start-days', requireAdmin, (req, res) => {
  const days = Array.isArray(req.body?.days)
    ? [...new Set(req.body.days.map(Number).filter(day => Number.isInteger(day) && day >= 0 && day <= 6))]
    : null;
  if (!days) return res.status(400).json({ error: 'days must be an array of weekday numbers.' });
  const config = readSchoolConfig();
  config.lateStartDays = days;
  config.lateStartUpdatedAt = new Date().toISOString();
  res.json(schoolConfigSummary(writeSchoolConfig(config)));
});

app.put('/api/admin/school-config/special-override', requireAdmin, (req,res) => {
  const key = req.body?.key;
  const config = readSchoolConfig();
  if (!['auto','twoHour','allPeriods','allPeriodsLateStart'].includes(key)) return res.status(400).json({error:'Invalid schedule type.'});
  const date = schoolDateKey();
  if (key !== 'auto' && (!config.calendar?.[date] || config.calendar[date].status === 'closed')) return res.status(400).json({error:'Today is not a configured school day.'});
  if (key !== 'auto' && !config.bellSchedules?.[key]?.length) return res.status(400).json({error:'Upload bell times for this schedule first.'});
  config.specialScheduleOverride = key === 'auto' ? null : {date,key};
  res.json(schoolConfigSummary(writeSchoolConfig(config)));
});

app.get('/api/admin/users', requireAdmin, async (req, res) => {
  try {
    const result = await auth.api.listUsers({
      query: { limit: 100, offset: 0, sortBy: 'name', sortDirection: 'asc' },
      headers: fromNodeHeaders(req.headers)
    });
    res.json(result);
  } catch (error) {
    console.error(error);
    res.status(error?.status || 500).json({ error: error?.message || 'Could not list users.' });
  }
});

app.post('/api/admin/users', requireAdmin, async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name?.trim() || !email?.trim() || !password) return res.status(400).json({ error: 'Name, email, and password are required.' });
  try {
    const user = await auth.api.createUser({
      body: { name: name.trim(), email: email.trim().toLowerCase(), password, role: 'user' },
      headers: fromNodeHeaders(req.headers)
    });
    const createdId = user.user?.id || user.id;
    if (!createdId) throw new Error('Created account ID not returned.');
    flagPasswordChange(createdId);
    res.status(201).json(user);
  } catch (error) {
    res.status(error?.status || 400).json({ error: error?.message || 'Could not create user.' });
  }
});

app.post('/api/admin/users/:id/password', requireAdmin, async (req, res) => {
  const { password } = req.body || {};
  if (!password || password.length < 10) return res.status(400).json({ error: 'Password must be at least 10 characters.' });
  try {
    if (req.params.id === req.authSession.user.id) return res.status(400).json({error:'Cannot reset your own admin password here.'});
    flagPasswordChange(req.params.id);
    await auth.api.setUserPassword({
      body: { userId: req.params.id, newPassword: password },
      headers: fromNodeHeaders(req.headers)
    });
    await auth.api.revokeUserSessions({body:{userId:req.params.id},headers:fromNodeHeaders(req.headers)});
    res.json({ ok: true });
  } catch (error) {
    res.status(error?.status || 400).json({ error: error?.message || 'Could not reset password.' });
  }
});

app.post('/api/admin/users/:id/disabled', requireAdmin, async (req, res) => {
  if (req.params.id === req.authSession.user.id) return res.status(400).json({ error: 'You cannot disable your own admin account.' });
  const disabled = Boolean(req.body?.disabled);
  try {
    if (disabled) {
      await auth.api.banUser({
        body: { userId: req.params.id, banReason: 'Disabled by administrator' },
        headers: fromNodeHeaders(req.headers)
      });
    } else {
      await auth.api.unbanUser({
        body: { userId: req.params.id },
        headers: fromNodeHeaders(req.headers)
      });
    }
    res.json({ ok: true });
  } catch (error) {
    res.status(error?.status || 400).json({ error: error?.message || 'Could not update account status.' });
  }
});

app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
  if (req.params.id === req.authSession.user.id) return res.status(400).json({ error: 'You cannot delete your own admin account.' });
  try {
    await auth.api.removeUser({
      body: { userId: req.params.id },
      headers: fromNodeHeaders(req.headers)
    });
    db.prepare('DELETE FROM user_state WHERE user_id = ?').run(req.params.id);
    db.prepare('DELETE FROM password_change_required WHERE user_id = ?').run(req.params.id);
    res.json({ ok: true });
  } catch (error) {
    res.status(error?.status || 400).json({ error: error?.message || 'Could not delete user.' });
  }
});

app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found.' });
  res.status(404).send('Not found');
});

app.listen(port, () => {
  console.log(`CAL Seating Chart running at http://localhost:${port}`);
});

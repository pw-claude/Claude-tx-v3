'use strict';

const express    = require('express');
const https      = require('https');
const nodemailer = require('nodemailer');
const path       = require('path');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ── Helper: make an HTTPS request, return { statusCode, body } ────────────────
function httpsRequest(options, bodyStr) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        let parsed;
        try { parsed = JSON.parse(data); } catch { parsed = data; }
        resolve({ statusCode: res.statusCode, body: parsed });
      });
    });
    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

function cmAuth(apiKey) {
  return 'Basic ' + Buffer.from(apiKey + ':x').toString('base64');
}

// ── POST /api/send-classic ────────────────────────────────────────────────────
app.post('/api/send-classic', async (req, res) => {
  const { apiKey, clientId, payload } = req.body;
  if (!apiKey) return res.status(400).json({ error: 'API key is required' });

  const qs    = clientId ? '?clientID=' + encodeURIComponent(clientId) : '';
  const body  = JSON.stringify(payload);

  try {
    const result = await httpsRequest({
      hostname: 'api.createsend.com',
      path:     '/api/v3.3/transactional/classicEmail/send' + qs,
      method:   'POST',
      headers:  {
        'Authorization': cmAuth(apiKey),
        'Content-Type':  'application/json',
        'Content-Length': Buffer.byteLength(body)
      }
    }, body);
    res.status(result.statusCode).json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/list-smart-emails ───────────────────────────────────────────────
app.post('/api/list-smart-emails', async (req, res) => {
  const { apiKey, clientId } = req.body;
  if (!apiKey) return res.status(400).json({ error: 'API key is required' });

  const qs = clientId
    ? '?status=active&clientID=' + encodeURIComponent(clientId)
    : '?status=active';

  try {
    const result = await httpsRequest({
      hostname: 'api.createsend.com',
      path:     '/api/v3.3/transactional/smartEmail' + qs,
      method:   'GET',
      headers:  { 'Authorization': cmAuth(apiKey) }
    });
    res.status(result.statusCode).json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/send-smart ──────────────────────────────────────────────────────
app.post('/api/send-smart', async (req, res) => {
  const { apiKey, smartEmailId, payload } = req.body;
  if (!apiKey)       return res.status(400).json({ error: 'API key is required' });
  if (!smartEmailId) return res.status(400).json({ error: 'Smart Email ID is required' });

  const body = JSON.stringify(payload);

  try {
    const result = await httpsRequest({
      hostname: 'api.createsend.com',
      path:     '/api/v3.3/transactional/smartEmail/' + encodeURIComponent(smartEmailId) + '/send',
      method:   'POST',
      headers:  {
        'Authorization': cmAuth(apiKey),
        'Content-Type':  'application/json',
        'Content-Length': Buffer.byteLength(body)
      }
    }, body);
    res.status(result.statusCode).json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── POST /api/send-smtp ───────────────────────────────────────────────────────
app.post('/api/send-smtp', async (req, res) => {
  const { smtpToken, from, to, cc, subject, htmlBody, textBody } = req.body;
  if (!smtpToken) {
    return res.status(400).json({ error: 'SMTP token is required' });
  }

  // CM SMTP tokens are in the format "username|password"
  const [smtpUsername, ...rest] = smtpToken.split("|");
  const smtpPassword = rest.join("|");
  if (!smtpUsername || !smtpPassword) {
    return res.status(400).json({ error: 'Invalid SMTP token format. Expected: username|password' });
  }

  const transporter = nodemailer.createTransport({
    host:   'smtp.api.createsend.com',
    port:   587,
    secure: false,
    auth:   { user: smtpUsername, pass: smtpPassword },
    tls:    { rejectUnauthorized: true }
  });

  const mail = { from, to, subject };
  if (cc)       mail.cc   = cc;
  if (htmlBody) mail.html = htmlBody;
  if (textBody) mail.text = textBody;

  try {
    const info = await transporter.sendMail(mail);
    res.json({
      statusCode: 200,
      body: {
        accepted:  info.accepted,
        rejected:  info.rejected,
        messageId: info.messageId,
        response:  info.response
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Fallback → index.html ─────────────────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log('CM Email Tester running on port ' + PORT);
});

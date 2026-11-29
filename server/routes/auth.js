import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { token } from '../auth.js';

export default function auth(db) {
  const router = Router();

  router.post('/login', (req, res) => {
    const username = String(req.body.username || '').trim();
    const user = db.prepare('SELECT * FROM users WHERE username=? COLLATE NOCASE').get(username);
    if (!user || !bcrypt.compareSync(String(req.body.password || ''), user.password_hash)) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }
    res.json({ token: token(user) });
  });

  router.post('/unlock', (req, res) => {
    const username = String(req.body.username || process.env.ADMIN_USERNAME || 'admin').trim();
    const user = db.prepare('SELECT * FROM users WHERE username=? COLLATE NOCASE').get(username);
    if (!user || !bcrypt.compareSync(String(req.body.password || ''), user.password_hash)) {
      return res.status(401).json({ error: 'Invalid password' });
    }
    res.json({ token: token(user, '30m', 'unlock') });
  });

  router.post('/change-password', (req, res) => {
    const username = String(req.body.username || process.env.ADMIN_USERNAME || 'admin').trim();
    const user = db.prepare('SELECT * FROM users WHERE username=? COLLATE NOCASE').get(username);
    if (!user || !bcrypt.compareSync(String(req.body.oldPassword || ''), user.password_hash)) {
      return res.status(400).json({ error: 'Old password is incorrect' });
    }
    const newPassword = String(req.body.newPassword || '');
    if (newPassword.length < 4) {
      return res.status(400).json({ error: 'New password must contain at least 4 characters' });
    }
    if (newPassword !== String(req.body.confirmPassword || '')) {
      return res.status(400).json({ error: 'New passwords do not match' });
    }
    db.prepare('UPDATE users SET password_hash=? WHERE id=?')
      .run(bcrypt.hashSync(newPassword, 10), user.id);
    res.json({ ok: true });
  });
  return router;
}

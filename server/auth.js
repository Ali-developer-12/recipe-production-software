import jwt from 'jsonwebtoken';

const secret = () => process.env.JWT_SECRET || 'change-me-long-random-string';

export function token(user, expires = '12h', kind = 'login') {
  return jwt.sign({ uid: user.id, kind }, secret(), { expiresIn: expires });
}

export function requireLogin(req, res, next) {
  try {
    const payload = jwt.verify(
      (req.headers.authorization || '').replace(/^Bearer\s+/i, ''),
      secret()
    );
    if (payload.kind !== 'login') throw new Error();
    req.user = payload;
    next();
  } catch {
    res.status(401).json({ error: 'Login required' });
  }
}

export function requireUnlock(req, res, next) {
  try {
    const payload = jwt.verify(req.headers['x-unlock'] || '', secret());
    if (payload.kind !== 'unlock') throw new Error();
    next();
  } catch {
    res.status(401).json({ error: 'Items All password unlock required' });
  }
}

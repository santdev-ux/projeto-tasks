function limitar({ max, janelaMs, excedeu }) {
  const mapa = new Map();
  setInterval(() => {
    const t = Date.now();
    for (const [k, v] of mapa) if (v.ate < t) mapa.delete(k);
  }, janelaMs).unref();

  return (req, res, next) => {
    const t = Date.now();
    let v = mapa.get(req.ip);
    if (!v || v.ate < t) { v = { n: 0, ate: t + janelaMs }; mapa.set(req.ip, v); }
    if (++v.n > max) {
      res.set('Retry-After', String(Math.ceil((v.ate - t) / 1000)));
      if (excedeu) return excedeu(req, res);
      return res.status(429).json({ erro: 'Muitas tentativas. Aguarde alguns minutos e tente de novo.' });
    }
    next();
  };
}

module.exports = { limitar };

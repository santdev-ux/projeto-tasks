const express = require('express');
const fs = require('fs/promises');
const path = require('path');
const router = express.Router();

const ARQUIVO = path.join(__dirname, '..', 'data', 'locais.json');

async function lerLocais() {
  try {
    return JSON.parse(await fs.readFile(ARQUIVO, 'utf8'));
  } catch {
    return [];
  }
}

router.get('/', async (req, res) => {
  const locais = await lerLocais();
  res.json(locais);
});

router.put('/:id', async (req, res) => {
  if (!req.session?.usuario || req.session.usuario.papel !== 'admin') {
    return res.status(403).json({ erro: 'Apenas administradores podem editar locais.' });
  }
  const locais = await lerLocais();
  const idx = locais.findIndex((l) => l.id === req.params.id);
  if (idx === -1) return res.status(404).json({ erro: 'Local não encontrado.' });

  locais[idx] = { ...locais[idx], ...req.body, id: locais[idx].id };
  await fs.writeFile(ARQUIVO, JSON.stringify(locais, null, 2));
  res.json(locais[idx]);
});

module.exports = router;
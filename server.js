require('dotenv').config();
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const DATA_DIR = path.join(__dirname, 'data');
const PUBLIC_DIR = path.join(__dirname, 'public');
const VIEWS_DIR = path.join(__dirname, 'views');
const USERS_FILE = path.join(DATA_DIR, 'usuarios.json');
const LOCAIS_FILE = path.join(DATA_DIR, 'locais.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, '[]', 'utf8');

function lerJSON(caminho) {
  return JSON.parse(fs.readFileSync(caminho, 'utf8'));
}

function salvarJSON(caminho, dados) {
  fs.writeFileSync(caminho, JSON.stringify(dados, null, 2), 'utf8');
}

app.use(express.static(PUBLIC_DIR));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.use(session({
  secret: process.env.SESSION_SECRET || 'segredo-ifrn-sga',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 8 }
}));

function exigirLogin(req, res, next) {
  if (!req.session.usuario) return res.redirect('/login');
  next();
}

function exigirAdmin(req, res, next) {
  if (!req.session.usuario || req.session.usuario.role !== 'admin') {
    return res.status(403).json({ erro: 'Acesso restrito a administradores.' });
  }
  next();
}

function exigirProfessorOuAdmin(req, res, next) {
  const role = req.session.usuario?.role;
  if (role !== 'admin' && role !== 'professor') {
    return res.status(403).json({ erro: 'Acesso restrito a professores e administradores.' });
  }
  next();
}

// Rotas de páginas HTML dentro de /views
app.get('/', (req, res) => {
  if (req.session.usuario) return res.redirect('/mapa');
  res.redirect('/login');
});

app.get('/login', (req, res) => {
  res.sendFile(path.join(VIEWS_DIR, 'login.html'));
});

app.post('/login', (req, res) => {
  const usuarioInput = (req.body.usuario || req.body.email || '').trim().toLowerCase();
  const senha = req.body.senha || '';

  const adminUser = (process.env.ADMIN_USER || '').trim().toLowerCase();
  if (usuarioInput === adminUser && senha === process.env.ADMIN_PASS) {
    req.session.usuario = { nome: 'Administrador', usuario: process.env.ADMIN_USER, role: 'admin' };
    return res.redirect('/mapa');
  }

  const usuarios = lerJSON(USERS_FILE);
  const encontrado = usuarios.find(u => (u.usuario || '').trim().toLowerCase() === usuarioInput);

  if (!encontrado || !bcrypt.compareSync(senha, encontrado.senhaHash)) {
    return res.redirect('/login?erro=1');
  }

  req.session.usuario = {
    nome: encontrado.nome,
    usuario: encontrado.usuario,
    role: encontrado.role || 'aluno'
  };
  res.redirect('/mapa');
});

app.get('/cadastro', (req, res) => {
  res.sendFile(path.join(VIEWS_DIR, 'cadastro.html'));
});

app.post('/cadastro', (req, res) => {
  const nome = (req.body.nome || '').trim();
  const usuario = (req.body.usuario || req.body.email || '').trim().toLowerCase();
  const senha = req.body.senha || '';
  const perfil = req.body.perfil || 'aluno';
  const codigoProfessor = (req.body.codigoProfessor || '').trim();

  if (!nome || !usuario || !senha) {
    return res.redirect('/cadastro?erro=campos');
  }

  let role = 'aluno';
  if (perfil === 'professor') {
    const codigoValido = (process.env.CODIGO_PROFESSOR || 'PROF2026').trim();
    if (codigoProfessor !== codigoValido) {
      return res.redirect('/cadastro?erro=codigo');
    }
    role = 'professor';
  }

  const usuarios = lerJSON(USERS_FILE);
  const adminUser = (process.env.ADMIN_USER || '').trim().toLowerCase();
  if (usuario === adminUser || usuarios.some(u => (u.usuario || '').trim().toLowerCase() === usuario)) {
    return res.redirect('/cadastro?erro=existente');
  }

  usuarios.push({
    nome,
    usuario,
    senhaHash: bcrypt.hashSync(senha, 10),
    role
  });

  salvarJSON(USERS_FILE, usuarios);
  req.session.usuario = { nome, usuario, role };
  res.redirect('/mapa');
});

app.get('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/login'));
});

app.get('/mapa', exigirLogin, (req, res) => {
  res.sendFile(path.join(VIEWS_DIR, 'home.html'));
});

app.get('/home', exigirLogin, (req, res) => {
  res.sendFile(path.join(VIEWS_DIR, 'home.html'));
});

// API: Retorna usuário logado e locais visíveis para o home.html
app.get('/api/dados', exigirLogin, (req, res) => {
  const locais = lerJSON(LOCAIS_FILE);
  const role = req.session.usuario.role;
  const visiveis = role === 'admin' ? locais : locais.filter(l => l.ativo !== false);

  res.json({
    usuario: req.session.usuario,
    locais: visiveis
  });
});

// API: Atualizar horários (Professor ou Admin)
app.post('/api/locais/:id/horario', exigirLogin, exigirProfessorOuAdmin, (req, res) => {
  const { id } = req.params;
  const { salaId, chaveSlot, ocupado, materia, professor } = req.body;
  const locais = lerJSON(LOCAIS_FILE);
  const local = locais.find(l => l.id === id);

  if (!local) return res.status(404).json({ erro: 'Local não encontrado.' });

  let alvoGrade = null;
  if (local.tipo === 'bloco' && Array.isArray(local.salas)) {
    const sala = local.salas.find(s => s.id === salaId);
    if (!sala) return res.status(404).json({ erro: 'Sala não encontrada.' });
    if (!sala.grade) sala.grade = {};
    alvoGrade = sala.grade;
  } else if (local.tipo === 'grade_esporte') {
    if (!local.grade) local.grade = {};
    alvoGrade = local.grade;
  } else {
    return res.status(400).json({ erro: 'Este ambiente não possui grade de horários.' });
  }

  if (ocupado) {
    alvoGrade[chaveSlot] = {
      materia: (materia || '').trim() || 'Aula / Reserva',
      professor: (professor || req.session.usuario.nome).trim(),
      atualizadoPor: req.session.usuario.usuario
    };
  } else {
    delete alvoGrade[chaveSlot];
  }

  salvarJSON(LOCAIS_FILE, locais);
  res.json({ ok: true, local });
});

// API: Editar informações gerais do local (Somente Admin)
app.put('/api/locais/:id', exigirLogin, exigirAdmin, (req, res) => {
  const { id } = req.params;
  const { nome, descricao, ativo } = req.body;
  const locais = lerJSON(LOCAIS_FILE);
  const local = locais.find(l => l.id === id);

  if (!local) return res.status(404).json({ erro: 'Local não encontrado.' });

  if (nome) local.nome = nome.trim();
  if (typeof descricao === 'string') local.descricao = descricao.trim();
  if (typeof ativo === 'boolean') local.ativo = ativo;

  salvarJSON(LOCAIS_FILE, locais);
  res.json({ ok: true, local });
});

app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
});
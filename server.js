const express = require('express');
const session = require('express-session');
const path = require('path');
const { getPool } = require('./routes/banco');
const usuarios = require('./routes/usuarios');
const { limitar } = require('./routes/limite');

const app = express();
const PORT = process.env.PORT || 3000; // o Render define PORT; localmente cai em 3000

// O Render fica atrás de um proxy HTTPS; necessário para o cookie "secure" e para req.ip
app.set('trust proxy', 1);

// Sessões: com DATABASE_URL ficam no PostgreSQL (sobrevivem a reinícios do Render);
// sem ela (dev local) ficam em memória.
let store;
const pool = getPool();
if (pool) {
  const PgSession = require('connect-pg-simple')(session);
  store = new PgSession({ pool, createTableIfMissing: true });
}
usuarios.iniciar().catch((e) => console.error('[usuarios] falha ao iniciar:', e));

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(session({
  store,
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: 'auto', maxAge: 1000 * 60 * 60 * 8 }, // 8 h
}));
app.use(express.static(path.join(__dirname, 'public')));

const view = (nome) => path.join(__dirname, 'views', nome + '.html');

// Bloqueia páginas para quem não está logado
function exigirLogin(req, res, next) {
  if (req.session.usuario) {
    res.set('Cache-Control', 'no-store'); // o botão Voltar não reabre a página após sair
    return next();
  }
  res.redirect('/login');
}

// Cria uma sessão nova (evita fixação de sessão) já com o usuário dentro
function iniciarSessao(req, usuario, cb) {
  req.session.regenerate((err) => {
    if (err) return cb(err);
    req.session.usuario = usuario;
    req.session.save(cb);
  });
}

const limiteLogin = limitar({ max: 40, janelaMs: 15 * 60 * 1000, excedeu: (req, res) => res.redirect('/login?erro=2') });
const limiteCadastro = limitar({ max: 30, janelaMs: 60 * 60 * 1000 });

// ---------- API ----------
app.use('/api/locais', require('./routes/locais'));

app.get('/api/eu', (req, res) => {
  if (!req.session.usuario) return res.status(401).json({ erro: 'Faça login para continuar.' });
  const { nome, email, papel } = req.session.usuario;
  res.set('Cache-Control', 'no-store');
  res.json({ nome, email, papel });
});

// ---------- Entrada, login e cadastro ----------
app.get('/', (req, res) => res.redirect('/login'));

app.get('/login', (req, res) => {
  if (req.session.usuario) return res.redirect('/home');
  res.sendFile(view('login'));
});

app.post('/login', limiteLogin, async (req, res) => {
  const email = String(req.body.email || '').trim();
  const senha = String(req.body.senha || '');
  try {
    let usuario = null;
    const adminEmail = process.env.LOGIN_EMAIL;
    if (adminEmail && email.toLowerCase() === adminEmail.toLowerCase() && senha === process.env.LOGIN_SENHA) {
      usuario = { email: adminEmail, nome: 'Administrador', papel: 'admin' }; // conta do .env
    } else {
      const u = await usuarios.autenticar(email, senha); // contas cadastradas
      if (u) usuario = { email: u.email, nome: u.nome, papel: 'usuario' };
    }
    if (!usuario) return res.redirect('/login?erro=1');
    iniciarSessao(req, usuario, (err) => res.redirect(err ? '/login?erro=1' : '/home'));
  } catch (e) {
    console.error(e);
    res.redirect('/login?erro=1');
  }
});

app.get('/cadastro', (req, res) => {
  if (req.session.usuario) return res.redirect('/home');
  res.sendFile(view('cadastro'));
});

app.post('/cadastro', limiteCadastro, async (req, res) => {
  try {
    const dados = usuarios.validarCadastro(req.body || {});
    if (dados.email === String(process.env.LOGIN_EMAIL || '').toLowerCase()) {
      return res.status(409).json({ erro: 'Este e-mail já está cadastrado.' });
    }
    const u = await usuarios.criar(dados);
    iniciarSessao(req, { email: u.email, nome: u.nome, papel: 'usuario' }, (err) => {
      if (err) return res.status(500).json({ erro: 'Conta criada, mas não foi possível entrar. Faça login.' });
      res.status(201).json({ ok: true, destino: '/home' });
    });
  } catch (e) {
    if (!e.status) console.error(e);
    res.status(e.status || 500).json({ erro: e.status ? e.message : 'Erro ao cadastrar. Tente novamente.' });
  }
});

app.get('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/login'));
});

// ---------- Telas protegidas ----------
app.get('/mapa', (req, res) => res.redirect('/home')); // o mapa agora é a Home
for (const pagina of ['home', 'salas', 'ginasio', 'biblioteca', 'piscina']) {
  app.get('/' + pagina, exigirLogin, (req, res) => res.sendFile(view(pagina)));
}

app.use((req, res) => res.status(404).send('Página não encontrada'));

app.listen(PORT, () => console.log(`Rodando em http://localhost:${PORT}`));

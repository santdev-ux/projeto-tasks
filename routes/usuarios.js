const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const { getPool } = require('./banco');

const scrypt = promisify(crypto.scrypt);
const ARQUIVO = path.join(__dirname, '..', 'data', 'usuarios.json');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const emProducao = () => process.env.NODE_ENV === 'production' || !!process.env.RENDER;
const erro = (status, msg) => Object.assign(new Error(msg), { status });

async function gerarHash(senha) {
  const sal = crypto.randomBytes(16);
  const h = await scrypt(senha, sal, 64);
  return `scrypt$${sal.toString('hex')}$${h.toString('hex')}`;
}

async function conferir(senha, guardado) {
  const [alg, salHex, hHex] = String(guardado).split('$');
  if (alg !== 'scrypt' || !salHex || !hHex) return false;
  const esperado = Buffer.from(hHex, 'hex');
  const h = await scrypt(senha, Buffer.from(salHex, 'hex'), esperado.length);
  return crypto.timingSafeEqual(h, esperado);
}

// Hash "de mentira" para gastar o mesmo tempo quando o e-mail não existe.
let falso = null;
function hashFalso() {
  if (!falso) falso = gerarHash('senha-falsa-para-igualar-o-tempo');
  return falso;
}

function validarCadastro(corpo) {
  const nome = String(corpo.nome || '').trim().replace(/\s+/g, ' ');
  const email = String(corpo.email || '').trim().toLowerCase();
  const senha = String(corpo.senha || '');
  if (nome.length < 2 || nome.length > 80) throw erro(400, 'Informe seu nome (2 a 80 caracteres).');
  if (email.length > 254 || !EMAIL.test(email)) throw erro(400, 'Informe um e-mail válido.');
  if (senha.length < 8) throw erro(400, 'A senha deve ter pelo menos 8 caracteres.');
  if (senha.length > 128) throw erro(400, 'A senha deve ter no máximo 128 caracteres.');
  if (corpo.confirmar !== undefined && String(corpo.confirmar) !== senha) throw erro(400, 'As senhas não conferem.');
  return { nome, email, senha };
}

let iniciando = null;
function iniciar() {
  if (!iniciando) {
    iniciando = (async () => {
      const pool = getPool();
      if (!pool) {
        if (emProducao()) console.warn('[usuarios] ATENÇÃO: sem DATABASE_URL em produção; cadastro desativado.');
        return;
      }
      await pool.query(`
        CREATE TABLE IF NOT EXISTS usuarios (
          id         serial PRIMARY KEY,
          nome       text NOT NULL,
          email      text NOT NULL UNIQUE,
          senha_hash text NOT NULL,
          criado_em  timestamptz NOT NULL DEFAULT now()
        )`);
    })();
  }
  return iniciando;
}

async function lerArquivo() {
  try { return JSON.parse(await fs.readFile(ARQUIVO, 'utf8')); } catch { return []; }
}
async function gravarArquivo(lista) {
  const tmp = ARQUIVO + '.tmp';
  await fs.writeFile(tmp, JSON.stringify(lista, null, 2));
  await fs.rename(tmp, ARQUIVO);
}
let fila = Promise.resolve();

async function criar(dados) {
  await iniciar();
  const pool = getPool();
  const senhaHash = await gerarHash(dados.senha);

  if (pool) {
    try {
      const { rows } = await pool.query(
        'INSERT INTO usuarios (nome, email, senha_hash) VALUES ($1, $2, $3) RETURNING id, nome, email',
        [dados.nome, dados.email, senhaHash]
      );
      return rows[0];
    } catch (e) {
      if (e.code === '23505') throw erro(409, 'Este e-mail já está cadastrado.');
      throw e;
    }
  }

  if (emProducao()) throw erro(503, 'Cadastro indisponível: o banco de dados não está configurado no servidor.');
  const r = fila.then(async () => {
    const lista = await lerArquivo();
    if (lista.some((u) => u.email === dados.email)) throw erro(409, 'Este e-mail já está cadastrado.');
    const u = { id: lista.length + 1, nome: dados.nome, email: dados.email, senha_hash: senhaHash };
    lista.push(u);
    await gravarArquivo(lista);
    return { id: u.id, nome: u.nome, email: u.email };
  });
  fila = r.catch(() => {});
  return r;
}

async function buscar(email) {
  const pool = getPool();
  if (pool) {
    const { rows } = await pool.query('SELECT id, nome, email, senha_hash FROM usuarios WHERE email = $1', [email]);
    return rows[0] || null;
  }
  return (await lerArquivo()).find((u) => u.email === email) || null;
}

// Retorna { id, nome, email } se e-mail e senha conferem; senão null.
async function autenticar(email, senha) {
  await iniciar();
  const u = await buscar(String(email).trim().toLowerCase());
  const ok = await conferir(String(senha), u ? u.senha_hash : await hashFalso());
  return u && ok ? { id: u.id, nome: u.nome, email: u.email } : null;
}

module.exports = { iniciar, criar, autenticar, validarCadastro };

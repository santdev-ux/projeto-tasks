let locais = [];
let usuarioAtual = { nome: 'Utilizador', role: 'aluno' };
let podeEditarHorario = false;
let ehAdmin = false;

const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'];

const SLOTS_SALA = [
  // Turno Matutino
  { id: '07:00-07:45', label: '07:00 - 07:45' },
  { id: '07:45-08:30', label: '07:45 - 08:30' },
  { intervalo: 'Intervalo Matutino (08:30 - 08:50)' },
  { id: '08:50-09:35', label: '08:50 - 09:35' },
  { id: '09:35-10:20', label: '09:35 - 10:20' },
  { intervalo: 'Intervalo Matutino (10:20 - 10:30)' },
  { id: '10:30-11:15', label: '10:30 - 11:15' },
  { id: '11:15-12:00', label: '11:15 - 12:00' },
  // Almoço
  { intervalo: 'Almoço (12:00 - 13:00)' },
  // Turno Vespertino
  { id: '13:00-13:45', label: '13:00 - 13:45' },
  { id: '13:45-14:30', label: '13:45 - 14:30' },
  { intervalo: 'Intervalo Vespertino (14:30 - 14:45)' },
  { id: '14:45-15:30', label: '14:45 - 15:30' },
  { id: '15:30-16:15', label: '15:30 - 16:15' },
  { intervalo: 'Intervalo Vespertino (16:15 - 16:30)' },
  { id: '16:30-17:15', label: '16:30 - 17:15' },
  { id: '17:15-18:00', label: '17:15 - 18:00' }
];

const SLOTS_ESPORTE = [
  // Turno Matutino
  { id: '07:00-07:45', label: '07:00 - 07:45' },
  { id: '07:45-08:30', label: '07:45 - 08:30' },
  { intervalo: 'Intervalo Matutino (08:30 - 08:50)' },
  { id: '08:50-09:35', label: '08:50 - 09:35' },
  { id: '09:35-10:20', label: '09:35 - 10:20' },
  { intervalo: 'Intervalo Matutino (10:20 - 10:30)' },
  { id: '10:30-11:15', label: '10:30 - 11:15' },
  { id: '11:15-12:00', label: '11:15 - 12:00' },
  // Almoço
  { intervalo: 'Almoço (12:00 - 13:00)' },
  // Turno Vespertino
  { id: '13:00-13:45', label: '13:00 - 13:45' },
  { id: '13:45-14:30', label: '13:45 - 14:30' },
  { intervalo: 'Intervalo Vespertino (14:30 - 14:45)' },
  { id: '14:45-15:30', label: '14:45 - 15:30' },
  { id: '15:30-16:30', label: '15:30 - 16:30' }
];

const palco = document.getElementById('mapa-palco');
const viewport = document.getElementById('mapa-viewport');
const listaLocais = document.getElementById('lista-locais');
const dlg = document.getElementById('dlg-local');
const dlgTitulo = document.getElementById('dlg-titulo');
const dlgCorpo = document.getElementById('dlg-corpo');
const relogioEl = document.getElementById('relogio-campus');

let zoomAtual = 1;

function obterDataHoraRN() {
  const agora = new Date();
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Fortaleza',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(agora);

  const mapa = {};
  partes.forEach(p => { mapa[p.type] = p.value; });

  const diasMap = {
    Mon: { idx: 1, curto: 'seg', chave: 'Seg' },
    Tue: { idx: 2, curto: 'ter', chave: 'Ter' },
    Wed: { idx: 3, curto: 'qua', chave: 'Qua' },
    Thu: { idx: 4, curto: 'qui', chave: 'Qui' },
    Fri: { idx: 5, curto: 'sex', chave: 'Sex' },
    Sat: { idx: 6, curto: 'sáb', chave: null },
    Sun: { idx: 0, curto: 'dom', chave: null }
  };

  const diaInfo = diasMap[mapa.weekday] || { idx: 0, curto: 'dom', chave: null };
  const hora = parseInt(mapa.hour, 10) % 24;
  const minuto = parseInt(mapa.minute, 10);

  return {
    diaChave: diaInfo.chave,
    diaCurto: diaInfo.curto,
    hora,
    minuto,
    minsTotais: hora * 60 + minuto
  };
}

async function iniciarMapa() {
  try {
    const resp = await fetch('/api/dados', { headers: { 'Accept': 'application/json' } });
    const contentType = resp.headers.get('content-type') || '';

    if (!resp.ok || !contentType.includes('application/json')) {
      window.location.href = '/login';
      return;
    }

    const dados = await resp.json();
    locais = dados.locais || [];
    usuarioAtual = dados.usuario || usuarioAtual;
    podeEditarHorario = usuarioAtual.role === 'admin' || usuarioAtual.role === 'professor';
    ehAdmin = usuarioAtual.role === 'admin';

    const nomeEl = document.getElementById('nome-usuario');
    if (nomeEl) {
      nomeEl.textContent = usuarioAtual.role === 'professor'
        ? `${usuarioAtual.nome} (Prof.)`
        : usuarioAtual.nome;
    }

    renderizarMapa();
  } catch (err) {
    console.error('Erro ao carregar dados do mapa:', err);
  }
}

function atualizarRelogio() {
  if (!relogioEl) return;
  const { diaCurto, hora, minuto } = obterDataHoraRN();
  const hh = String(hora).padStart(2, '0');
  const mm = String(minuto).padStart(2, '0');
  relogioEl.textContent = `${diaCurto}, ${hh}:${mm}`;
}

function obterDiaESlotAtual() {
  const { diaChave, minsTotais } = obterDataHoraRN();
  if (!diaChave) return { diaNome: null, slotsAtivos: [] };

  const todosSlots = [
    // Matutino
    { id: '07:00-07:45', ini: 7 * 60, fim: 7 * 60 + 45 },
    { id: '07:45-08:30', ini: 7 * 60 + 45, fim: 8 * 60 + 30 },
    { id: '08:50-09:35', ini: 8 * 60 + 50, fim: 9 * 60 + 35 },
    { id: '09:35-10:20', ini: 9 * 60 + 35, fim: 10 * 60 + 20 },
    { id: '10:30-11:15', ini: 10 * 60 + 30, fim: 11 * 60 + 15 },
    { id: '11:15-12:00', ini: 11 * 60 + 15, fim: 12 * 60 },
    // Vespertino
    { id: '13:00-13:45', ini: 13 * 60, fim: 13 * 60 + 45 },
    { id: '13:45-14:30', ini: 13 * 60 + 45, fim: 14 * 60 + 30 },
    { id: '14:45-15:30', ini: 14 * 60 + 45, fim: 15 * 60 + 30 },
    { id: '15:30-16:15', ini: 15 * 60 + 30, fim: 16 * 60 + 15 },
    { id: '15:30-16:30', ini: 15 * 60 + 30, fim: 16 * 60 + 30 },
    { id: '16:30-17:15', ini: 16 * 60 + 30, fim: 17 * 60 + 15 },
    { id: '17:15-18:00', ini: 17 * 60 + 15, fim: 18 * 60 }
  ];

  const slotsAtivos = todosSlots
    .filter(s => minsTotais >= s.ini && minsTotais < s.fim)
    .map(s => s.id);

  return { diaNome: diaChave, slotsAtivos };
}

function buscarReservaAtiva(grade, diaNome, slotsAtivos) {
  if (!grade || !diaNome || !slotsAtivos || slotsAtivos.length === 0) return null;
  for (const slotId of slotsAtivos) {
    const reserva = grade[`${diaNome}_${slotId}`];
    if (reserva) return reserva;
  }
  return null;
}

function calcularEstadoLocal(local) {
  if (local.tipo === 'descricao') return { estado: 'sem', texto: 'Informativo' };
  const { diaNome, slotsAtivos } = obterDiaESlotAtual();
  if (!diaNome || !slotsAtivos || slotsAtivos.length === 0) {
    return { estado: 'livre', texto: 'Livre agora' };
  }

  if (local.tipo === 'grade_esporte') {
    const reserva = buscarReservaAtiva(local.grade, diaNome, slotsAtivos);
    return reserva
      ? { estado: 'ocupado', texto: `Ocupado (${reserva.materia})` }
      : { estado: 'livre', texto: 'Livre agora' };
  }

  if (local.tipo === 'bloco' && Array.isArray(local.salas)) {
    const ocupadas = local.salas.filter(s => buscarReservaAtiva(s.grade, diaNome, slotsAtivos));
    if (ocupadas.length === 0) return { estado: 'livre', texto: 'Todas as salas livres' };
    if (ocupadas.length === local.salas.length) return { estado: 'ocupado', texto: 'Bloco lotado agora' };
    const nomesOcupadas = ocupadas.map(s => s.nome).join(', ');
    return {
      estado: 'ocupado',
      texto: `${ocupadas.length}/${local.salas.length} ocupada(s): ${nomesOcupadas}`
    };
  }

  return { estado: 'sem', texto: '' };
}

function renderizarMapa() {
  if (!palco || !listaLocais) return;
  palco.querySelectorAll('.pin-local').forEach(el => el.remove());
  listaLocais.innerHTML = '';

  locais.forEach(local => {
    const status = calcularEstadoLocal(local);

    const btn = document.createElement('button');
    btn.className = 'pin-local';
    btn.style.left = `${local.x}%`;
    btn.style.top = `${local.y}%`;
    btn.dataset.estado = status.estado;
    btn.innerHTML = `
      ${local.nome}
      <span class="pin-tooltip">
        <span class="badge-status badge-${status.estado}">${status.texto}</span>
        Clique para detalhes
      </span>
    `;
    btn.addEventListener('click', () => abrirModalLocal(local.id));
    palco.appendChild(btn);

    const li = document.createElement('li');
    const itemBtn = document.createElement('button');
    itemBtn.innerHTML = `
      <span>${local.nome}${local.ativo === false ? ' <small style="color:#f87171">(Inativo)</small>' : ''}</span>
      <span class="dot" data-estado="${status.estado}"></span>
    `;
    itemBtn.addEventListener('click', () => abrirModalLocal(local.id));
    li.appendChild(itemBtn);
    listaLocais.appendChild(li);
  });
}

function abrirModalLocal(localId, salaSelecionadaId = null) {
  const local = locais.find(l => l.id === localId);
  if (!local) return;

  dlgTitulo.textContent = local.nome;
  dlgCorpo.innerHTML = '';

  if (local.tipo === 'descricao') {
    dlgCorpo.innerHTML = `<p>${local.descricao}</p>`;
    if (ehAdmin) adicionarBotaoEditarAdmin(local);
  } else if (local.tipo === 'grade_esporte') {
    dlgCorpo.innerHTML = `<p>${local.descricao}</p>`;
    if (podeEditarHorario) {
      const aviso = document.createElement('p');
      aviso.style.fontSize = '12px';
      aviso.style.color = '#4ade80';
      aviso.textContent = 'Clique em qualquer horário da tabela abaixo para marcar ou liberar.';
      dlgCorpo.appendChild(aviso);
    }
    dlgCorpo.appendChild(criarTabelaHorarios(local, null, SLOTS_ESPORTE));
    if (ehAdmin) adicionarBotaoEditarAdmin(local);
  } else if (local.tipo === 'bloco') {
    if (!salaSelecionadaId) {
      dlgCorpo.innerHTML = `<p>${local.descricao}</p><p><strong>Selecione uma sala para ver ou alterar os horários:</strong></p>`;
      const grade = document.createElement('div');
      grade.className = 'grade-salas';
      const { diaNome, slotsAtivos } = obterDiaESlotAtual();

      local.salas.forEach(sala => {
        const reservaAtual = buscarReservaAtiva(sala.grade, diaNome, slotsAtivos);
        const card = document.createElement('button');
        card.className = 'card-sala';
        card.innerHTML = `
          <strong>${sala.nome}</strong>
          <small style="color: ${reservaAtual ? '#f87171' : '#4ade80'}">
            ${reservaAtual ? `Ocupada: ${reservaAtual.materia} (${reservaAtual.professor})` : 'Livre agora'}
          </small>
        `;
        card.addEventListener('click', () => abrirModalLocal(local.id, sala.id));
        grade.appendChild(card);
      });
      dlgCorpo.appendChild(grade);
      if (ehAdmin) adicionarBotaoEditarAdmin(local);
    } else {
      const sala = local.salas.find(s => s.id === salaSelecionadaId);
      dlgTitulo.textContent = `${local.nome} — ${sala.nome}`;

      const barra = document.createElement('div');
      barra.className = 'barra-voltar';
      const btnVoltar = document.createElement('button');
      btnVoltar.className = 'btn-modal secundario';
      btnVoltar.textContent = '← Voltar às salas';
      btnVoltar.addEventListener('click', () => abrirModalLocal(local.id, null));
      barra.appendChild(btnVoltar);

      if (podeEditarHorario) {
        const dica = document.createElement('span');
        dica.style.fontSize = '12px';
        dica.style.color = '#4ade80';
        dica.textContent = 'Clique em um horário para agendar matéria';
        barra.appendChild(dica);
      }

      dlgCorpo.appendChild(barra);
      dlgCorpo.appendChild(criarTabelaHorarios(local, sala, SLOTS_SALA));
    }
  }

  if (!dlg.open) dlg.showModal();
}

function criarTabelaHorarios(local, sala, listaSlots) {
  const grade = sala ? (sala.grade || {}) : (local.grade || {});
  const wrap = document.createElement('div');
  wrap.className = 'tabela-wrap';

  const table = document.createElement('table');
  table.className = 'tabela-horarios';

  const thead = document.createElement('thead');
  thead.innerHTML = `<tr><th>Horário</th>${DIAS.map(d => `<th>${d}</th>`).join('')}</tr>`;
  table.appendChild(thead);

  const tbody = document.createElement('tbody');

  listaSlots.forEach(slot => {
    const tr = document.createElement('tr');
    if (slot.intervalo) {
      tr.className = 'linha-intervalo';
      tr.innerHTML = `<td colspan="6">${slot.intervalo}</td>`;
      tbody.appendChild(tr);
      return;
    }

    const tdHora = document.createElement('td');
    tdHora.className = 'col-hora';
    tdHora.textContent = slot.label;
    tr.appendChild(tdHora);

    DIAS.forEach(dia => {
      const td = document.createElement('td');
      const chave = `${dia}_${slot.id}`;
      const reserva = grade[chave];

      const btnSlot = document.createElement('button');
      btnSlot.type = 'button';
      btnSlot.className = `celula-slot ${reserva ? 'celula-ocupado' : 'celula-livre'} ${podeEditarHorario ? 'celula-editavel' : ''}`;

      if (reserva) {
        btnSlot.innerHTML = `<strong>${reserva.materia}</strong><br><small>${reserva.professor}</small>`;
      } else {
        btnSlot.textContent = 'Livre';
      }

      if (podeEditarHorario) {
        btnSlot.addEventListener('click', () => abrirEditorSlot(local, sala, dia, slot, reserva));
      } else {
        btnSlot.disabled = true;
      }

      td.appendChild(btnSlot);
      tr.appendChild(td);
    });

    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  wrap.appendChild(table);
  return wrap;
}

function abrirEditorSlot(local, sala, dia, slot, reservaAtual) {
  const tituloAlvo = sala ? `${local.nome} (${sala.nome})` : local.nome;
  const chaveSlot = `${dia}_${slot.id}`;

  let modalAgendar = document.getElementById('dlg-agendar');
  if (!modalAgendar) {
    modalAgendar = document.createElement('dialog');
    modalAgendar.id = 'dlg-agendar';
    document.body.appendChild(modalAgendar);
  }

  modalAgendar.innerHTML = `
    <div class="dlg-topo">
      <h2>Agendar Horário — ${tituloAlvo}</h2>
      <button type="button" id="fechar-agendar">✕</button>
    </div>
    <form id="form-editar">
      <p style="margin-bottom:10px; color:#94a3b8;"><strong>Dia:</strong> ${dia} | <strong>Horário:</strong> ${slot.label}</p>
      <label>
        Matéria / Atividade que vai utilizar o espaço
        <input type="text" id="input-materia" required placeholder="Ex: Matemática, Programação Web, Treino Futsal..." value="${reservaAtual ? reservaAtual.materia : ''}">
      </label>
      <label>
        Professor responsável
        <input type="text" id="input-professor" required value="${reservaAtual ? reservaAtual.professor : usuarioAtual.nome}">
      </label>
      <div class="botoes">
        ${reservaAtual ? '<button type="button" id="btn-liberar-slot" style="background:#dc2626; color:#fff; font-weight:600; margin-right:auto;">Liberar Horário</button>' : ''}
        <button type="button" id="btn-cancelar-slot" style="background:#334155; color:#fff;">Cancelar</button>
        <button type="submit" class="primario">Salvar Marcação</button>
      </div>
    </form>
  `;

  modalAgendar.showModal();

  document.getElementById('fechar-agendar').onclick = () => modalAgendar.close();
  document.getElementById('btn-cancelar-slot').onclick = () => modalAgendar.close();

  const btnLiberar = document.getElementById('btn-liberar-slot');
  if (btnLiberar) {
    btnLiberar.onclick = async () => {
      await salvarSlotNoServidor(local.id, sala?.id || null, chaveSlot, false, '', '');
      modalAgendar.close();
    };
  }

  document.getElementById('form-editar').onsubmit = async (e) => {
    e.preventDefault();
    const materia = document.getElementById('input-materia').value;
    const professor = document.getElementById('input-professor').value;
    await salvarSlotNoServidor(local.id, sala?.id || null, chaveSlot, true, materia, professor);
    modalAgendar.close();
  };
}

async function salvarSlotNoServidor(localId, salaId, chaveSlot, ocupado, materia, professor) {
  const resp = await fetch(`/api/locais/${localId}/horario`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ salaId, chaveSlot, ocupado, materia, professor })
  });

  if (!resp.ok) {
    alert('Não foi possível salvar o horário.');
    return;
  }

  const dados = await resp.json();
  const idx = locais.findIndex(l => l.id === localId);
  if (idx !== -1) locais[idx] = dados.local;

  renderizarMapa();
  abrirModalLocal(localId, salaId);
}

function adicionarBotaoEditarAdmin(local) {
  const acoes = document.createElement('div');
  acoes.className = 'acoes-modal';
  const btn = document.createElement('button');
  btn.className = 'btn-modal secundario';
  btn.textContent = 'Editar informações do ambiente (Admin)';
  btn.onclick = () => {
    dlgCorpo.innerHTML = `
      <form id="form-editar" style="padding:0;">
        <label>Nome do Ambiente <input type="text" id="edit-nome" value="${local.nome}"></label>
        <label>Descrição <textarea id="edit-desc" rows="3">${local.descricao}</textarea></label>
        <label><input type="checkbox" id="edit-ativo" ${local.ativo !== false ? 'checked' : ''}> Ambiente ativo no mapa</label>
        <div class="botoes">
          <button type="button" id="cancel-edit" style="background:#334155;color:#fff;">Cancelar</button>
          <button type="submit" class="primario">Salvar</button>
        </div>
      </form>
    `;
    document.getElementById('cancel-edit').onclick = () => abrirModalLocal(local.id);
    document.getElementById('form-editar').onsubmit = async (e) => {
      e.preventDefault();
      const resp = await fetch(`/api/locais/${local.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nome: document.getElementById('edit-nome').value,
          descricao: document.getElementById('edit-desc').value,
          ativo: document.getElementById('edit-ativo').checked
        })
      });
      if (resp.ok) {
        const data = await resp.json();
        const idx = locais.findIndex(l => l.id === local.id);
        if (idx !== -1) locais[idx] = data.local;
        renderizarMapa();
        abrirModalLocal(local.id);
      }
    };
  };
  acoes.appendChild(btn);
  dlgCorpo.appendChild(acoes);
}

// Controles do menu lateral, zoom e arrasto do mapa
document.getElementById('btn-toggle-menu')?.addEventListener('click', () => {
  document.getElementById('menu-flutuante').classList.toggle('recolhido');
});

document.getElementById('btn-fechar-dlg')?.addEventListener('click', () => dlg.close());

document.getElementById('zoom-in')?.addEventListener('click', () => {
  zoomAtual = Math.min(zoomAtual + 0.15, 2);
  palco.style.transform = `scale(${zoomAtual})`;
});

document.getElementById('zoom-out')?.addEventListener('click', () => {
  zoomAtual = Math.max(zoomAtual - 0.15, 0.7);
  palco.style.transform = `scale(${zoomAtual})`;
});

document.getElementById('zoom-reset')?.addEventListener('click', () => {
  zoomAtual = 1;
  palco.style.transform = 'scale(1)';
});

let arrastando = false;
let inicioX = 0, inicioY = 0, scrollIniX = 0, scrollIniY = 0;
viewport?.addEventListener('mousedown', (e) => {
  if (e.target.closest('.pin-local')) return;
  arrastando = true;
  inicioX = e.pageX - viewport.offsetLeft;
  inicioY = e.pageY - viewport.offsetTop;
  scrollIniX = viewport.scrollLeft;
  scrollIniY = viewport.scrollTop;
});
window.addEventListener('mouseup', () => { arrastando = false; });
viewport?.addEventListener('mousemove', (e) => {
  if (!arrastando) return;
  e.preventDefault();
  const x = e.pageX - viewport.offsetLeft;
  const y = e.pageY - viewport.offsetTop;
  viewport.scrollLeft = scrollIniX - (x - inicioX);
  viewport.scrollTop = scrollIniY - (y - inicioY);
});

atualizarRelogio();
setInterval(atualizarRelogio, 15000);
iniciarMapa();
setInterval(renderizarMapa, 60000);
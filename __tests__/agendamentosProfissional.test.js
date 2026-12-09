/*
  Unitarios das operacoes do profissional sobre a
  propria agenda: listar as consultas, confirmar,
  cancelar e ver detalhes (so as da propria agenda).
*/

const { test } = require("node:test");
const assert = require("node:assert");

const { patchar } = require("./stubs");

const Agendamentos =
  require("../src/models/Agendamentos");

const NotificacoesService =
  require("../src/services/notificacoesService");

const AgendamentosService =
  require("../src/services/agendamentosService");

const MEDICO = { id: 1, perfil: "PROFISSIONAL" };
const OUTRO_MEDICO = { id: 2, perfil: "PROFISSIONAL" };
const ADMIN = { id: 1, perfil: "ADMIN" };
const PACIENTE = { id: 7, perfil: "PACIENTE" };

function agendamento(sobre = {}) {
  return {
    id_agendamento: 50,
    id_paciente: 7,
    id_profissional: 1,
    id_disponibilidade: 10,
    status: "AGENDADO",
    observacao: null,
    ...sobre
  };
}

// Stubs do banco para confirmar/atualizar; devolve o que foi gravado e notificado
function stubBanco(t, atual) {
  const gravado = [];
  const notificado = [];

  const restaurar = [
    patchar(Agendamentos, "buscarAgendamentoCompleto", async () => atual),
    patchar(Agendamentos, "atualizarDados", async (id, dados) => {
      gravado.push({ id, ...dados });
      return { ...atual, ...dados };
    }),
    patchar(Agendamentos, "buscarPorId", async () => ({
      ...atual,
      status: gravado.at(-1)?.status ?? atual.status,
      profissional_nome: "Dra. Mariana",
      data_consulta: "2026-12-20",
      hora_consulta: "09:00:00"
    })),
    patchar(NotificacoesService, "notificar", async (dados) => {
      notificado.push(dados);
    })
  ];

  t.after(() => restaurar.forEach((r) => r()));

  return { gravado, notificado };
}

test("profissional lista as proprias consultas pelo id do token", async (t) => {
  let idConsultado = null;

  t.after(
    patchar(Agendamentos, "listarPorProfissional", async (id) => {
      idConsultado = id;
      return [agendamento()];
    })
  );

  const lista =
    await AgendamentosService.listarDoProfissional(MEDICO);

  assert.strictEqual(idConsultado, 1);
  assert.strictEqual(lista.length, 1);
});

test("paciente nao usa a lista do profissional -> 403", async () => {
  await assert.rejects(
    () => AgendamentosService.listarDoProfissional(PACIENTE),
    (e) => e.statusCode === 403
  );
});

test("profissional confirma consulta da propria agenda e o paciente e notificado", async (t) => {
  const { gravado, notificado } = stubBanco(t, agendamento());

  const resultado =
    await AgendamentosService.confirmar(50, MEDICO);

  assert.strictEqual(gravado[0].status, "CONFIRMADO");
  assert.strictEqual(resultado.status, "CONFIRMADO");
  assert.strictEqual(notificado[0].tipo, "AGENDAMENTO_CONFIRMADO");
  assert.strictEqual(notificado[0].id_paciente, 7);
});

test("profissional nao confirma consulta de outro medico -> 403 e nao grava", async (t) => {
  const { gravado } = stubBanco(t, agendamento());

  await assert.rejects(
    () => AgendamentosService.confirmar(50, OUTRO_MEDICO),
    (e) => e.statusCode === 403
  );

  assert.strictEqual(gravado.length, 0);
});

test("admin confirma consulta de qualquer medico", async (t) => {
  const { gravado } = stubBanco(t, agendamento({ id_profissional: 9 }));

  await AgendamentosService.confirmar(50, ADMIN);

  assert.strictEqual(gravado[0].status, "CONFIRMADO");
});

for (const status of ["CONFIRMADO", "CANCELADO", "REALIZADO"]) {
  test(`confirmar consulta ${status} -> 409 e nao grava`, async (t) => {
    const { gravado } = stubBanco(t, agendamento({ status }));

    await assert.rejects(
      () => AgendamentosService.confirmar(50, MEDICO),
      (e) => e.statusCode === 409
    );

    assert.strictEqual(gravado.length, 0);
  });
}

test("confirmar agendamento inexistente -> 404", async (t) => {
  stubBanco(t, undefined);

  await assert.rejects(
    () => AgendamentosService.confirmar(999, MEDICO),
    (e) => e.statusCode === 404
  );
});

test("confirmar com id invalido -> 400", async () => {
  await assert.rejects(
    () => AgendamentosService.confirmar("abc", MEDICO),
    (e) => e.statusCode === 400
  );
});

test("profissional nao cancela consulta de outro medico -> 403", async (t) => {
  let cancelou = false;

  t.after(patchar(Agendamentos, "buscarAgendamentoCompleto", async () => agendamento()));
  t.after(patchar(Agendamentos, "cancelar", async () => {
    cancelou = true;
    return agendamento({ status: "CANCELADO" });
  }));

  await assert.rejects(
    () => AgendamentosService.cancelar(50, OUTRO_MEDICO),
    (e) => e.statusCode === 403
  );

  assert.strictEqual(cancelou, false);
});

test("profissional ve detalhes so das consultas da propria agenda", async (t) => {
  t.after(patchar(Agendamentos, "buscarPorId", async () => agendamento()));

  const proprio =
    await AgendamentosService.buscarPorId(50, MEDICO);

  assert.strictEqual(proprio.id_agendamento, 50);

  await assert.rejects(
    () => AgendamentosService.buscarPorId(50, OUTRO_MEDICO),
    (e) => e.statusCode === 403
  );
});

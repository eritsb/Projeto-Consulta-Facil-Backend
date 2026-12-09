/*
  Unitarios do DisponibilidadesService:
  o profissional gerencia so a propria agenda;
  o administrador continua podendo tudo.
*/

const { test, afterEach } = require("node:test");
const assert = require("node:assert");

const { patchar } = require("./stubs");

const Disponibilidades =
  require("../src/models/Disponibilidades");

const DisponibilidadesService =
  require("../src/services/disponibilidadesService");

const ADMIN = { id: 1, perfil: "ADMIN" };
const MEDICO = { id: 7, perfil: "PROFISSIONAL" };
const OUTRO_MEDICO = { id: 8, perfil: "PROFISSIONAL" };

const HORARIO = {
  id_disponibilidade: 50,
  id_profissional: 7,
  data: "2026-12-10",
  hora_inicio: "08:00",
  hora_fim: "08:30",
  status: "DISPONIVEL"
};

let restaurar = [];

function stub(metodo, implementacao) {
  restaurar.push(
    patchar(Disponibilidades, metodo, implementacao)
  );
}

afterEach(() => {
  restaurar.forEach((r) => r());
  restaurar = [];
});


test("profissional cadastra na propria agenda (id vem do token)", async () => {
  let gravado;

  stub("buscarDuplicada", async () => null);
  stub("cadastrar", async (dados) => {
    gravado = dados;
    return { id_disponibilidade: 1, ...dados };
  });

  await DisponibilidadesService.cadastrar(
    { data: "2026-12-10", hora_inicio: "08:00", hora_fim: "08:30" },
    MEDICO
  );

  assert.strictEqual(gravado.id_profissional, 7);
  assert.strictEqual(gravado.status, "DISPONIVEL");
});

test("profissional nao cadastra na agenda de outro -> 403", async () => {
  stub("buscarDuplicada", async () => null);
  stub("cadastrar", async () => assert.fail("nao deveria gravar"));

  await assert.rejects(
    DisponibilidadesService.cadastrar(
      { id_profissional: 8, data: "2026-12-10", hora_inicio: "08:00", hora_fim: "08:30" },
      MEDICO
    ),
    (e) => e.statusCode === 403
  );
});

test("admin cadastra para qualquer profissional", async () => {
  let gravado;

  stub("buscarDuplicada", async () => null);
  stub("cadastrar", async (dados) => {
    gravado = dados;
    return dados;
  });

  await DisponibilidadesService.cadastrar(
    { id_profissional: 8, data: "2026-12-10", hora_inicio: "08:00", hora_fim: "08:30" },
    ADMIN
  );

  assert.strictEqual(gravado.id_profissional, 8);
});

test("fim antes do inicio -> 400", async () => {
  stub("buscarDuplicada", async () => null);

  await assert.rejects(
    DisponibilidadesService.cadastrar(
      { data: "2026-12-10", hora_inicio: "09:00", hora_fim: "08:00" },
      MEDICO
    ),
    (e) => e.statusCode === 400
  );
});

test("horario duplicado -> 400", async () => {
  stub("buscarDuplicada", async () => HORARIO);

  await assert.rejects(
    DisponibilidadesService.cadastrar(
      { data: "2026-12-10", hora_inicio: "08:00", hora_fim: "08:30" },
      MEDICO
    ),
    (e) => e.statusCode === 400
  );
});

test("profissional altera o proprio horario sem trocar dono nem status", async () => {
  let gravado;

  stub("buscarPorId", async () => ({ ...HORARIO }));
  stub("atualizar", async (id, dados) => {
    gravado = dados;
    return dados;
  });

  await DisponibilidadesService.atualizar(
    50,
    { hora_inicio: "09:00", hora_fim: "09:30", id_profissional: 8, status: "RESERVADO" },
    MEDICO
  );

  assert.strictEqual(gravado.hora_inicio, "09:00");
  assert.strictEqual(gravado.id_profissional, 7);
  assert.strictEqual(gravado.status, "DISPONIVEL");
  assert.strictEqual(gravado.data, "2026-12-10");
});

test("profissional nao altera horario de outro -> 403", async () => {
  stub("buscarPorId", async () => ({ ...HORARIO }));
  stub("atualizar", async () => assert.fail("nao deveria gravar"));

  await assert.rejects(
    DisponibilidadesService.atualizar(50, { hora_inicio: "09:00", hora_fim: "09:30" }, OUTRO_MEDICO),
    (e) => e.statusCode === 403
  );
});

test("profissional nao altera horario reservado -> 409", async () => {
  stub("buscarPorId", async () => ({ ...HORARIO, status: "RESERVADO" }));

  await assert.rejects(
    DisponibilidadesService.atualizar(50, { hora_inicio: "09:00", hora_fim: "09:30" }, MEDICO),
    (e) => e.statusCode === 409
  );
});

test("profissional exclui o proprio horario livre", async () => {
  let excluido;

  stub("buscarPorId", async () => ({ ...HORARIO }));
  stub("excluir", async (id) => {
    excluido = id;
    return { mensagem: "ok" };
  });

  await DisponibilidadesService.excluir(50, MEDICO);

  assert.strictEqual(excluido, 50);
});

test("profissional nao exclui horario de outro -> 403", async () => {
  stub("buscarPorId", async () => ({ ...HORARIO }));
  stub("excluir", async () => assert.fail("nao deveria excluir"));

  await assert.rejects(
    DisponibilidadesService.excluir(50, OUTRO_MEDICO),
    (e) => e.statusCode === 403
  );
});

test("profissional nao exclui horario reservado -> 409", async () => {
  stub("buscarPorId", async () => ({ ...HORARIO, status: "RESERVADO" }));
  stub("excluir", async () => assert.fail("nao deveria excluir"));

  await assert.rejects(
    DisponibilidadesService.excluir(50, MEDICO),
    (e) => e.statusCode === 409
  );
});

test("horario inexistente -> 404", async () => {
  stub("buscarPorId", async () => null);

  await assert.rejects(
    DisponibilidadesService.excluir(999, ADMIN),
    (e) => e.statusCode === 404
  );
});

test("horario com consulta antiga (cancelada) nao some: 409 com mensagem clara", async () => {
  stub("buscarPorId", async () => ({ ...HORARIO }));
  stub("excluir", async () => {
    const erro = new Error("viola chave estrangeira");
    erro.code = "23503";
    throw erro;
  });

  await assert.rejects(
    DisponibilidadesService.excluir(50, MEDICO),
    (e) => e.statusCode === 409 && /consultas registradas/.test(e.message)
  );
});

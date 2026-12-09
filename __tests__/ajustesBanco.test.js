/*
  Ajuste do banco aplicado na inicializacao: troca a
  unicidade total de agendamentos.id_disponibilidade
  por um indice unico parcial (ignora CANCELADO).
  O SQL foi validado num PostgreSQL real; aqui
  conferimos a sequencia e a tolerancia a falhas.
*/

const { test } = require("node:test");
const assert = require("node:assert");

require("./stubs");

const { aplicarAjustes, INDICE_ATIVO } =
  require("../src/config/ajustesBanco");

function sqlFalso(falharEm = -1) {
  const comandos = [];

  const sql = async (partes) => {
    if (comandos.length === falharEm) {
      throw new Error("banco indisponivel");
    }

    comandos.push(partes.join("").replace(/\s+/g, " ").trim());

    return [];
  };

  return { sql, comandos };
}

test("aplica os tres comandos e cria o indice parcial que ignora CANCELADO", async () => {
  const { sql, comandos } = sqlFalso();

  const ok = await aplicarAjustes(sql);

  assert.strictEqual(ok, true);
  assert.strictEqual(comandos.length, 3);
  assert.match(comandos[0], /DROP CONSTRAINT/);
  assert.match(comandos[1], /DROP INDEX/);
  assert.match(comandos[2], new RegExp(`CREATE UNIQUE INDEX IF NOT EXISTS ${INDICE_ATIVO}`));
  assert.match(comandos[2], /WHERE status <> 'CANCELADO'/);
});

test("so remove unicidade que seja apenas de id_disponibilidade", async () => {
  const { sql, comandos } = sqlFalso();

  await aplicarAjustes(sql);

  assert.match(comandos[0], /array_length\(c\.conkey, 1\) = 1/);
  assert.match(comandos[0], /a\.attname = 'id_disponibilidade'/);
  assert.match(comandos[1], /x\.indpred IS NULL/);
  assert.match(comandos[1], /NOT x\.indisprimary/);
});

test("falha no banco nao derruba a API", async (t) => {
  const original = console.error;
  console.error = () => {};
  t.after(() => { console.error = original; });

  const { sql } = sqlFalso(0);

  assert.strictEqual(await aplicarAjustes(sql), false);
});

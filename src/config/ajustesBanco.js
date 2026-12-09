/*
  Ajustes de estrutura do banco aplicados quando o
  servidor inicia. Cada ajuste é idempotente: pode
  rodar em todo deploy sem efeito extra.

  1) Um horário (disponibilidade) pode ter vários
     agendamentos ao longo do tempo, mas só um ATIVO.
     A regra antiga (id_disponibilidade único em
     agendamentos) impedia reagendar um horário
     liberado por cancelamento: a consulta cancelada
     continuava ocupando o horário. Troca a unicidade
     total por um índice único parcial que ignora as
     consultas CANCELADO; o histórico é mantido.
*/

const INDICE_ATIVO =
  "agendamentos_disponibilidade_ativa_uk";

async function aplicarAjustes(sql) {
  try {
    // Remove a restrição UNIQUE só de id_disponibilidade (o nome varia conforme o banco)
    await sql`
      DO $$
      DECLARE r record;
      BEGIN
        FOR r IN
          SELECT c.conname
          FROM pg_constraint c
          JOIN pg_class t ON t.oid = c.conrelid
          JOIN pg_attribute a
            ON a.attrelid = t.oid
           AND a.attnum = c.conkey[1]
          WHERE t.relname = 'agendamentos'
            AND c.contype = 'u'
            AND array_length(c.conkey, 1) = 1
            AND a.attname = 'id_disponibilidade'
        LOOP
          EXECUTE format(
            'ALTER TABLE agendamentos DROP CONSTRAINT %I',
            r.conname
          );
        END LOOP;
      END $$;
    `;

    // Remove índice UNIQUE total (sem filtro) criado à parte, se existir
    await sql`
      DO $$
      DECLARE r record;
      BEGIN
        FOR r IN
          SELECT i.relname AS indice
          FROM pg_index x
          JOIN pg_class i ON i.oid = x.indexrelid
          JOIN pg_class t ON t.oid = x.indrelid
          JOIN pg_attribute a
            ON a.attrelid = t.oid
           AND a.attnum = x.indkey[0]
          WHERE t.relname = 'agendamentos'
            AND x.indisunique
            AND NOT x.indisprimary
            AND x.indnatts = 1
            AND x.indpred IS NULL
            AND a.attname = 'id_disponibilidade'
        LOOP
          EXECUTE format('DROP INDEX %I', r.indice);
        END LOOP;
      END $$;
    `;

    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS
        agendamentos_disponibilidade_ativa_uk
      ON agendamentos (id_disponibilidade)
      WHERE status <> 'CANCELADO'
    `;

    console.log(
      `Ajustes do banco aplicados (${INDICE_ATIVO})`
    );

    return true;
  } catch (error) {
    // Falha aqui não derruba a API: só registra
    console.error(
      "Não foi possível aplicar os ajustes do banco:",
      error
    );

    return false;
  }
}

module.exports = {
  aplicarAjustes,
  INDICE_ATIVO
};

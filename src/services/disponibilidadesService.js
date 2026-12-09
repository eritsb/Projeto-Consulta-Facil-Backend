const Disponibilidades =
  require("../models/Disponibilidades");

class DisponibilidadesService {

  static async listarTodos() {
    return await Disponibilidades
      .listarTodos();
  }

  static async listarPorProfissional(
    idProfissional
  ) {
    return await Disponibilidades
      .listarPorProfissional(
        idProfissional
      );
  }

  static async buscarPorId(id) {
    const disponibilidade =
      await Disponibilidades
        .buscarPorId(id);

    if (!disponibilidade) {
      throw new Error(
        "Disponibilidade não encontrada"
      );
    }

    return disponibilidade;
  }

  static criarErro(mensagem, statusCode) {
    const erro = new Error(mensagem);
    erro.statusCode = statusCode;

    return erro;
  }

  static ehProfissional(usuario) {
    return Boolean(
      usuario &&
      usuario.perfil === "PROFISSIONAL"
    );
  }

  // O profissional só pode mexer nos
  // próprios horários; o administrador
  // pode mexer em qualquer um.
  static garantirDono(disponibilidade, usuario) {
    if (
      this.ehProfissional(usuario) &&
      Number(disponibilidade.id_profissional) !==
        Number(usuario.id)
    ) {
      throw this.criarErro(
        "Você só pode alterar os horários da sua própria agenda.",
        403
      );
    }
  }

  static validarHorario(hora_inicio, hora_fim) {
    if (
      String(hora_fim).slice(0, 5) <=
      String(hora_inicio).slice(0, 5)
    ) {
      throw this.criarErro(
        "O horário de fim precisa ser depois do início.",
        400
      );
    }
  }

  static async cadastrar(dados, usuario) {
    const corpo = { ...dados };

    if (this.ehProfissional(usuario)) {
      if (
        corpo.id_profissional &&
        Number(corpo.id_profissional) !==
          Number(usuario.id)
      ) {
        throw this.criarErro(
          "Você só pode cadastrar horários na sua própria agenda.",
          403
        );
      }

      corpo.id_profissional = usuario.id;
    }

    const {
      id_profissional,
      data,
      hora_inicio,
      hora_fim
    } = corpo;

    if (
      !id_profissional ||
      !data ||
      !hora_inicio ||
      !hora_fim
    ) {
      throw this.criarErro(
        "Todos os campos são obrigatórios",
        400
      );
    }

    this.validarHorario(hora_inicio, hora_fim);

    const existe =
      await Disponibilidades
        .buscarDuplicada(
          id_profissional,
          data,
          hora_inicio,
          hora_fim
        );

    if (existe) {
      throw this.criarErro(
        "Disponibilidade já cadastrada",
        400
      );
    }

    return await Disponibilidades
      .cadastrar({
        id_profissional,
        data,
        hora_inicio,
        hora_fim,
        status: "DISPONIVEL"
      });
  }

  static async atualizar(id, dados, usuario) {
    const disponibilidade =
      await Disponibilidades
        .buscarPorId(id);

    if (!disponibilidade) {
      throw this.criarErro(
        "Disponibilidade não encontrada",
        404
      );
    }

    this.garantirDono(disponibilidade, usuario);

    // Campos não enviados mantêm o valor atual
    const atualizados = {
      ...disponibilidade,
      ...dados
    };

    if (this.ehProfissional(usuario)) {
      if (disponibilidade.status === "RESERVADO") {
        throw this.criarErro(
          "Este horário já tem consulta marcada e não pode ser alterado.",
          409
        );
      }

      // O profissional não troca o dono
      // nem a situação do horário
      atualizados.id_profissional =
        disponibilidade.id_profissional;

      atualizados.status =
        disponibilidade.status;
    }

    this.validarHorario(
      atualizados.hora_inicio,
      atualizados.hora_fim
    );

    return await Disponibilidades
      .atualizar(id, atualizados);
  }

  static async excluir(id, usuario) {
    const disponibilidade =
      await Disponibilidades
        .buscarPorId(id);

    if (!disponibilidade) {
      throw this.criarErro(
        "Disponibilidade não encontrada",
        404
      );
    }

    this.garantirDono(disponibilidade, usuario);

    if (
      this.ehProfissional(usuario) &&
      disponibilidade.status === "RESERVADO"
    ) {
      throw this.criarErro(
        "Este horário já tem consulta marcada e não pode ser excluído.",
        409
      );
    }

    try {
      return await Disponibilidades
        .excluir(id);
    } catch (error) {
      // Horário referenciado por consultas antigas (ex.: canceladas): o histórico não pode sumir
      if (error && error.code === "23503") {
        throw this.criarErro(
          "Este horário já teve consultas registradas e não pode ser excluído. Ele continua disponível para novos agendamentos.",
          409
        );
      }

      throw error;
    }
  }
}

module.exports =
  DisponibilidadesService;
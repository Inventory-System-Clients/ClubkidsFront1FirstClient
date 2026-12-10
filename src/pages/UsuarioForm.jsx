import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Navbar } from "../components/Navbar";
import api from "../services/api";
import {
  CATALOGO_ABAS,
  PERMISSOES_PADRAO_POR_ROLE,
  ACESSO_TODAS_LOJAS,
  chavesFilhas,
} from "../utils/permissoes";
import { JornadaPonto } from "./usuarios/JornadaPonto";
import { JORNADA_PADRAO, calcularJornada, horaParaMinutos, minutosParaHora } from "../utils/ponto";

export function UsuarioForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = !!id;

  const [formData, setFormData] = useState({
    nome: "",
    email: "",
    senha: "",
    confirmarSenha: "",
    telefone: "",
    role: "FUNCIONARIO",
    lojasPermitidas: [],
    // false = acesso padrão do perfil; true = só o que estiver em `permissoes`
    personalizado: false,
    permissoes: [],
    // Jornada do ponto (perfil PONTO ou "Bate ponto" ligado)
    ...JORNADA_PADRAO,
  });

  const [lojas, setLojas] = useState([]);
  const [loading, setLoading] = useState(isEdit);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    carregarLojas();
    if (isEdit) {
      carregarUsuario();
    }
  }, [id]);

  const carregarLojas = async () => {
    try {
      const response = await api.get("/lojas");
      setLojas(response.data);
    } catch (error) {
      console.error("Erro ao carregar lojas:", error);
    }
  };

  const carregarUsuario = async () => {
    try {
      const response = await api.get(`/usuarios/${id}`);
      const usuario = response.data;

      setFormData({
        nome: usuario.nome,
        email: usuario.email,
        senha: "",
        confirmarSenha: "",
        telefone: usuario.telefone || "",
        role: usuario.role,
        lojasPermitidas: usuario.permissoesLojas?.map((p) => p.lojaId) || [],
        personalizado: Array.isArray(usuario.permissoes),
        permissoes: Array.isArray(usuario.permissoes) ? usuario.permissoes : [],
        almocoMinutos: usuario.almocoMinutos ?? 60,
        diasTrabalho: usuario.diasTrabalho || JORNADA_PADRAO.diasTrabalho,
        horarioEntrada: usuario.horarioEntrada || JORNADA_PADRAO.horarioEntrada,
        // Cadastro sem saída: entrada + horas por dia + almoço
        horarioSaida:
          usuario.horarioSaida ||
          minutosParaHora(
            horaParaMinutos(usuario.horarioEntrada || JORNADA_PADRAO.horarioEntrada) +
              (usuario.jornadaDiariaMinutos ?? 480) +
              (usuario.almocoMinutos ?? 60),
          ),
        batePonto: Boolean(usuario.batePonto),
        salario: usuario.salario ?? "",
      });
    } catch (error) {
      setError("Erro ao carregar usuário");
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  const handleLojaChange = (lojaId) => {
    const lojasAtuais = [...formData.lojasPermitidas];
    const index = lojasAtuais.indexOf(lojaId);

    if (index > -1) {
      lojasAtuais.splice(index, 1);
    } else {
      lojasAtuais.push(lojaId);
    }

    setFormData({ ...formData, lojasPermitidas: lojasAtuais });
  };

  const setPermissoes = (permissoes) =>
    setFormData((atual) => ({ ...atual, permissoes }));

  const handlePersonalizadoChange = (personalizado) => {
    setFormData((atual) => ({
      ...atual,
      personalizado,
      // Começa pelo acesso padrão do perfil para o admin só ajustar
      permissoes:
        personalizado && atual.permissoes.length === 0
          ? [...(PERMISSOES_PADRAO_POR_ROLE[atual.role] || [])]
          : atual.permissoes,
    }));
  };

  const handleAbaChange = (aba) => {
    const atuais = formData.permissoes;
    if (atuais.includes(aba.chave)) {
      // Desmarcar a aba remove também suas funcionalidades/seções
      const remover = [aba.chave, ...chavesFilhas(aba)];
      setPermissoes(atuais.filter((p) => !remover.includes(p)));
    } else {
      // Dashboard sem seções ficaria vazio: marca todas por padrão
      const secoes = (aba.secoes || []).map((s) => s.chave);
      setPermissoes([...new Set([...atuais, aba.chave, ...secoes])]);
    }
  };

  const handlePermissaoChange = (chave) => {
    const atuais = formData.permissoes;
    setPermissoes(
      atuais.includes(chave)
        ? atuais.filter((p) => p !== chave)
        : [...atuais, chave]
    );
  };

  const marcarTudo = () =>
    setPermissoes([
      ...CATALOGO_ABAS.flatMap((aba) => [aba.chave, ...chavesFilhas(aba)]),
      // "Marcar tudo" é das abas: não mexe no acesso às lojas
      ...(formData.permissoes.includes(ACESSO_TODAS_LOJAS) ? [ACESSO_TODAS_LOJAS] : []),
    ]);

  // Perfil PONTO só bate ponto: sem lojas nem abas
  const soPonto = formData.role === "PONTO";
  const usaPersonalizadoAgora = formData.role !== "ADMIN" && !soPonto && formData.personalizado;
  const todasLojas = formData.permissoes.includes(ACESSO_TODAS_LOJAS);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    // Validações
    if (!isEdit && (!formData.senha || formData.senha.length < 6)) {
      setError("A senha deve ter no mínimo 6 caracteres");
      return;
    }

    if (!isEdit && formData.senha !== formData.confirmarSenha) {
      setError("As senhas não coincidem");
      return;
    }

    if (
      isEdit &&
      formData.senha &&
      formData.senha !== formData.confirmarSenha
    ) {
      setError("As senhas não coincidem");
      return;
    }

    const usaPersonalizado =
      formData.role !== "ADMIN" && !soPonto && formData.personalizado;

    if (
      usaPersonalizado &&
      !CATALOGO_ABAS.some((aba) => formData.permissoes.includes(aba.chave))
    ) {
      setError("Selecione pelo menos uma aba para o usuário");
      return;
    }

    const ehPonto = soPonto || formData.batePonto;
    if (ehPonto) {
      const jornada = calcularJornada(formData.horarioEntrada, formData.horarioSaida, formData.almocoMinutos);
      if (!formData.horarioEntrada || !formData.horarioSaida) {
        setError("Informe o horário de entrada e de saída");
        return;
      }
      if (jornada < 60 || jornada > 720) {
        setError("Entre a entrada e a saída (tirando o almoço) precisa dar entre 1h e 12h");
        return;
      }
      if (!formData.diasTrabalho.length) {
        setError("Marque pelo menos um dia de trabalho");
        return;
      }
    }

    setSubmitting(true);

    try {
      const data = {
        nome: formData.nome,
        email: formData.email,
        telefone: formData.telefone,
        role: formData.role,
        lojasPermitidas:
          formData.role === "FUNCIONARIO" || usaPersonalizado ? formData.lojasPermitidas : [],
        // null = volta ao acesso padrão do perfil
        permissoes: usaPersonalizado ? formData.permissoes : null,
        batePonto: Boolean(formData.batePonto),
        ...(ehPonto
          ? {
              jornadaDiariaMinutos: calcularJornada(formData.horarioEntrada, formData.horarioSaida, formData.almocoMinutos),
              almocoMinutos: Number(formData.almocoMinutos) || 0,
              diasTrabalho: formData.diasTrabalho,
              horarioEntrada: formData.horarioEntrada,
              horarioSaida: formData.horarioSaida,
              salario: formData.salario,
            }
          : {}),
      };

      // Só incluir senha se foi preenchida
      if (formData.senha) {
        data.senha = formData.senha;
      }

      if (isEdit) {
        await api.put(`/usuarios/${id}`, data);
      } else {
        await api.post("/usuarios", data);
      }

      navigate("/usuarios");
    } catch (error) {
      setError(
        error.response?.data?.error ||
          `Erro ao ${isEdit ? "atualizar" : "criar"} usuário`
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background-light">
        <Navbar />
        <div className="flex items-center justify-center h-96">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background-light">
      <Navbar />

      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-6">
          <button
            onClick={() => navigate("/usuarios")}
            className="text-gray-600 hover:text-gray-900 flex items-center"
          >
            ← Voltar
          </button>
        </div>

        <div className="card">
          <h1 className="text-2xl font-bold text-gray-900 mb-6">
            {isEdit ? "Editar Usuário" : "Novo Usuário"}
          </h1>

          <form onSubmit={handleSubmit} className="space-y-6">
            {error && (
              <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded">
                {error}
              </div>
            )}

            {/* Dados Básicos */}
            <div>
              <h2 className="text-lg font-semibold text-gray-900 mb-4">
                Dados Básicos
              </h2>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Nome Completo *
                  </label>
                  <input
                    type="text"
                    name="nome"
                    value={formData.nome}
                    onChange={handleChange}
                    className="input-field"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Email *
                  </label>
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    className="input-field"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Telefone
                  </label>
                  <input
                    type="tel"
                    name="telefone"
                    value={formData.telefone}
                    onChange={handleChange}
                    className="input-field"
                    placeholder="(11) 99999-9999"
                  />
                </div>
              </div>
            </div>

            {/* Senha */}
            <div>
              <h2 className="text-lg font-semibold text-gray-900 mb-4">
                {isEdit ? "Alterar Senha (opcional)" : "Senha"}
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Senha {!isEdit && "*"}
                  </label>
                  <input
                    type="password"
                    name="senha"
                    value={formData.senha}
                    onChange={handleChange}
                    className="input-field"
                    placeholder="Mínimo 6 caracteres"
                    required={!isEdit}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Confirmar Senha {!isEdit && "*"}
                  </label>
                  <input
                    type="password"
                    name="confirmarSenha"
                    value={formData.confirmarSenha}
                    onChange={handleChange}
                    className="input-field"
                    required={!isEdit || formData.senha}
                  />
                </div>
              </div>
            </div>

            {/* Perfil */}
            <div>
              <h2 className="text-lg font-semibold text-gray-900 mb-4">
                Perfil de Acesso
              </h2>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Tipo de Usuário *
                </label>
                <select
                  name="role"
                  value={formData.role}
                  onChange={handleChange}
                  className="input-field"
                  required
                >
                  <option value="FUNCIONARIO">Funcionário</option>
                  <option value="FINANCEIRO">Financeiro</option>
                  <option value="ADMIN">Administrador</option>
                  <option value="PONTO">Só ponto</option>
                </select>
                <p className="mt-2 text-sm text-gray-500">
                  {formData.role === "ADMIN"
                    ? "Administradores têm acesso total ao sistema"
                    : formData.role === "FINANCEIRO"
                    ? "Financeiro tem acesso apenas à aba de gestão financeira"
                    : soPonto
                    ? "Só bate o ponto pelo celular: não vê mais nada do sistema"
                    : "Funcionários têm acesso limitado às lojas autorizadas"}
                </p>
              </div>
            </div>

            {/* Ponto: qualquer perfil pode bater (o perfil PONTO sempre bate) */}
            {!soPonto && (
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-gray-300 p-4 hover:bg-gray-50">
                <input
                  type="checkbox"
                  checked={Boolean(formData.batePonto)}
                  onChange={(e) => setFormData((atual) => ({ ...atual, batePonto: e.target.checked }))}
                  className="mt-1 h-5 w-5 rounded border-gray-300 text-primary focus:ring-primary"
                />
                <span>
                  <span className="block font-semibold text-gray-900">⏱️ Bate ponto</span>
                  <span className="block text-sm text-gray-500">
                    Ganha o botão “Bater ponto” no menu e aparece no controle de ponto. Faltas só contam a partir do dia em que
                    for ligado.
                  </span>
                </span>
              </label>
            )}
            {(soPonto || formData.batePonto) && (
              <JornadaPonto
                valor={formData}
                aoMudar={(mudancas) => setFormData((atual) => ({ ...atual, ...mudancas }))}
              />
            )}

            {/* Lojas Permitidas (funcionários e usuários personalizados) */}
            {!soPonto && (formData.role === "FUNCIONARIO" || usaPersonalizadoAgora) && (
              <div>
                <h2 className="text-lg font-semibold text-gray-900 mb-4">
                  Lojas Autorizadas
                </h2>

                {usaPersonalizadoAgora && (
                  <>
                    <label
                      className={`mb-3 flex items-start gap-3 rounded-lg border p-3 cursor-pointer ${
                        todasLojas ? "border-primary bg-primary/5" : "border-gray-300"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={todasLojas}
                        onChange={() => handlePermissaoChange(ACESSO_TODAS_LOJAS)}
                        className="mt-1 h-4 w-4"
                      />
                      <span>
                        <span className="block font-medium text-gray-900">
                          🏬 Acesso a todas as lojas
                        </span>
                        <span className="block text-sm text-gray-500">
                          Sem esta opção, o usuário vê só as lojas marcadas abaixo e as
                          manutenções delas.
                        </span>
                      </span>
                    </label>
                    {!todasLojas && formData.lojasPermitidas.length === 0 && (
                      <p className="mb-3 rounded-lg bg-amber-50 p-2 text-sm text-amber-800">
                        ⚠️ Nenhuma loja marcada: o usuário não verá lojas nem manutenções
                        (só as que forem atribuídas a ele).
                      </p>
                    )}
                  </>
                )}

                {!(usaPersonalizadoAgora && todasLojas) && (
                <div className="space-y-2 max-h-64 overflow-y-auto border border-gray-300 rounded-lg p-4">
                  {lojas.map((loja) => (
                    <label
                      key={loja.id}
                      className="flex items-center space-x-3 p-2 hover:bg-gray-50 rounded cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={formData.lojasPermitidas.includes(loja.id)}
                        onChange={() => handleLojaChange(loja.id)}
                        className="h-4 w-4 text-primary focus:ring-primary border-gray-300 rounded"
                      />
                      <span className="text-gray-900">{loja.nome}</span>
                      <span className="text-sm text-gray-500">
                        {loja.cidade && `- ${loja.cidade}`}
                      </span>
                    </label>
                  ))}
                </div>

                )}

                {!(usaPersonalizadoAgora && todasLojas) && formData.lojasPermitidas.length > 0 && (
                  <p className="mt-2 text-sm text-gray-600">
                    {formData.lojasPermitidas.length} loja(s) selecionada(s)
                  </p>
                )}
              </div>
            )}

            {/* Abas e funcionalidades (ADMIN sempre tem acesso total) */}
            {formData.role !== "ADMIN" && !soPonto && (
              <div>
                <h2 className="text-lg font-semibold text-gray-900 mb-4">
                  Abas e Funcionalidades
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
                  <label
                    className={`flex items-start gap-3 p-3 border rounded-lg cursor-pointer ${
                      !formData.personalizado
                        ? "border-primary bg-primary/5"
                        : "border-gray-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="personalizado"
                      checked={!formData.personalizado}
                      onChange={() => handlePersonalizadoChange(false)}
                      className="mt-1"
                    />
                    <span>
                      <span className="block font-medium text-gray-900">
                        Padrão do perfil
                      </span>
                      <span className="block text-sm text-gray-500">
                        Acesso definido pelo tipo de usuário
                      </span>
                    </span>
                  </label>
                  <label
                    className={`flex items-start gap-3 p-3 border rounded-lg cursor-pointer ${
                      formData.personalizado
                        ? "border-primary bg-primary/5"
                        : "border-gray-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="personalizado"
                      checked={formData.personalizado}
                      onChange={() => handlePersonalizadoChange(true)}
                      className="mt-1"
                    />
                    <span>
                      <span className="block font-medium text-gray-900">
                        Personalizado
                      </span>
                      <span className="block text-sm text-gray-500">
                        Escolher quais abas e funcionalidades o usuário vê
                      </span>
                    </span>
                  </label>
                </div>

                {formData.personalizado && (
                  <>
                    <div className="flex flex-wrap gap-2 mb-3">
                      <button
                        type="button"
                        onClick={marcarTudo}
                        className="btn-outline text-sm"
                      >
                        Marcar tudo
                      </button>
                      <button
                        type="button"
                        onClick={() => setPermissoes([])}
                        className="btn-outline text-sm"
                      >
                        Limpar
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPermissoes([
                            ...(PERMISSOES_PADRAO_POR_ROLE[formData.role] || []),
                          ])
                        }
                        className="btn-outline text-sm"
                      >
                        Restaurar padrão do perfil
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {CATALOGO_ABAS.map((aba) => {
                        const abaMarcada = formData.permissoes.includes(aba.chave);
                        const filhas = [
                          ...(aba.secoes || []),
                          ...(aba.funcionalidades || []),
                        ];

                        return (
                          <div
                            key={aba.chave}
                            className={`border rounded-lg p-3 ${
                              abaMarcada
                                ? "border-primary bg-primary/5"
                                : "border-gray-300"
                            } ${aba.chave === "dashboard" ? "md:col-span-2" : ""}`}
                          >
                            <label className="flex items-center gap-3 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={abaMarcada}
                                onChange={() => handleAbaChange(aba)}
                                className="h-4 w-4 text-primary focus:ring-primary border-gray-300 rounded"
                              />
                              <span className="font-medium text-gray-900">
                                {aba.label}
                              </span>
                            </label>

                            {filhas.length > 0 && (
                              <div
                                className={`mt-2 ml-7 space-y-1 ${
                                  aba.chave === "dashboard"
                                    ? "grid grid-cols-1 sm:grid-cols-2 gap-x-4 space-y-0"
                                    : ""
                                } ${abaMarcada ? "" : "opacity-50"}`}
                              >
                                {aba.chave === "dashboard" && (
                                  <p className="text-xs font-semibold uppercase text-gray-500 sm:col-span-2 mb-1">
                                    O que pode ver no dashboard
                                  </p>
                                )}
                                {filhas.map((item) => (
                                  <label
                                    key={item.chave}
                                    className={`flex items-start gap-2 text-sm text-gray-700 py-0.5 ${
                                      abaMarcada ? "cursor-pointer" : "cursor-not-allowed"
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={formData.permissoes.includes(item.chave)}
                                      onChange={() => handlePermissaoChange(item.chave)}
                                      disabled={!abaMarcada}
                                      className="h-4 w-4 mt-0.5 text-primary focus:ring-primary border-gray-300 rounded"
                                    />
                                    <span>{item.label}</span>
                                  </label>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <p className="mt-2 text-sm text-gray-500">
                      A aba de Usuários é sempre exclusiva do administrador.
                      As mudanças valem no próximo carregamento da página do usuário.
                    </p>
                  </>
                )}
              </div>
            )}

            {/* Botões */}
            <div className="flex justify-end space-x-4 pt-6 border-t">
              <button
                type="button"
                onClick={() => navigate("/usuarios")}
                className="btn-outline"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting
                  ? isEdit
                    ? "Salvando..."
                    : "Criando..."
                  : isEdit
                  ? "Salvar Alterações"
                  : "Criar Usuário"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

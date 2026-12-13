# 🍅 PomoTec — Desempenho & Pomodoro para Tec Concursos

![Manifest V3](https://img.shields.io/badge/Manifest-V3-4285F4?style=flat&logo=googlechrome&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-Vanilla-F7DF1E?style=flat&logo=javascript&logoColor=black)
![Licença MIT](https://img.shields.io/badge/Licen%C3%A7a-MIT-16a34a?style=flat)

Extensão leve para navegadores Chromium que adiciona um painel flutuante de desempenho e um timer Pomodoro diretamente no **Tec Concursos**.
Acompanhe suas questões por horário, meta diária, pontuação líquida e rendimento por matéria sem sair da tela de resolução.

---

## ✨ Funcionalidades

- **⏱️ Contador por faixa de horário e filtros rápidos:** captura automaticamente suas respostas (por clique ou tecla `Enter`), exibe total de questões, acertos, erros e aproveitamento dentro do intervalo escolhido, com filtros rápidos **Dia todo** (`00:00`–`23:59`) e **Última 1h** com destaque visual do filtro ativo, além do botão **Zerar dia** para limpar apenas a data selecionada.
- **🎯 Meta diária com barra de progresso:** bloco visual dedicado dentro do card de resumo com contador clicável (`X/Y ✏️`, padrão de `50` questões, ajustável entre `1` e `10.000`), badge de porcentagem e barra de progresso animada com gradiente que muda para verde (`✓ 100%` / `Meta batida! 🎉`) ao concluir a meta.
- **⚖️ Modo Questões Líquidas (estilo Cebraspe):** ative em um clique o cálculo onde 1 erro anula 1 acerto (`acertos - erros`), atualizando automaticamente a pontuação líquida e o percentual de aproveitamento geral e por disciplina.
- **📚 Resumo por matéria:** lista expansível que agrupa as questões respondidas no período por disciplina detectada na página, ordenadas por volume, com acertos/total (ou pontos líquidos) e aproveitamento individual.
- **📅 Histórico por dia:** navegue livremente entre dias anteriores (`◀` / `▶`) para revisar seu desempenho passado e clique na data para retornar instantaneamente para **Hoje**.
- **🍅 Timer Pomodoro integrado e inteligente:** modos **Foco** (`25 min`), **Pausa** (`5 min`) e **Longa** (`15 min`) personalizáveis (`1` a `180 min` clicando no tempo), contador diário de ciclos, **transição automática de ciclos** (alternando entre Foco e Pausa e ativando Pausa Longa a cada 4 focos concluídos), toggle **Auto-iniciar ciclos** (`ON`/`OFF`), **alertas ao concluir** (pulso visual no painel, toast interno visível em qualquer aba do widget, sequência sonora suave de 3 notas via Web Audio API e aviso temporário no título da aba) e **mini-badge no cabeçalho** visível na tela de desempenho.
- **🌙 Modo claro e escuro:** alternância rápida entre tema claro e escuro, com preferência salva automaticamente.
- **📌 Painel flutuante arrastável com trava de posição:** arraste o widget para qualquer canto da tela (posição salva entre sessões), trave o posicionamento (`🔓` / `🔒`) para evitar movimentos acidentais e minimize (`—` / `+`) sempre que quiser mais espaço.

---

## 📸 Prévia

<img width="280" height="429" alt="image" src="https://github.com/user-attachments/assets/4c3bdf6b-87c0-4f78-8e49-85105f617d39" />


---

## 🚀 Como instalar

Compatível com **Google Chrome**, **Microsoft Edge** e **Brave** (e outros navegadores baseados em Chromium).

1. **Baixe o projeto:**
   - Clique em **Code → Download ZIP** aqui no GitHub e extraia a pasta em um local fixo do seu computador (ou clone o repositório com `git clone`).
2. **Abra a página de extensões do navegador:**
   - **Chrome:** acesse `chrome://extensions/`
   - **Edge:** acesse `edge://extensions/`
   - **Brave:** acesse `brave://extensions/`
3. **Ative o Modo do desenvolvedor:**
   - Ligue a chave **Modo do desenvolvedor** (*Developer mode*), normalmente no canto superior direito (ou lateral esquerda no Edge).
4. **Carregue a extensão:**
   - Clique em **Carregar sem compactação** (*Load unpacked*) e selecione a pasta raiz do projeto (onde está o arquivo `manifest.json`).
5. **Fixe o ícone na barra (opcional):**
   - Clique no ícone de quebra-cabeça (🧩) na barra superior do navegador e clique no alfinete ao lado de **PomoTec - Desempenho & Pomodoro** para manter o ícone sempre visível.
6. **Pronto!** Acesse o [Tec Concursos](https://www.tecconcursos.com.br/) e o painel aparecerá automaticamente no canto inferior direito.

> **Dica:** mantenha a pasta extraída no computador; se ela for apagada ou movida, o navegador deixará de encontrar a extensão.

---

## 🔒 Privacidade e Segurança

- **100% local:** todo o histórico de questões, configurações, ciclos Pomodoro e posição do painel são armazenados exclusivamente no `localStorage` do seu navegador.
- **Zero coleta de dados:** a extensão não faz requisições externas, não utiliza analytics/telemetria e não coleta credenciais ou informações pessoais.
- **Menor privilégio (Manifest V3):** não solicita permissões extras (`permissions` ou `host_permissions` adicionais) e executa exclusivamente nas páginas HTTPS de `tecconcursos.com.br` e `www.tecconcursos.com.br`.
- **Segurança na manipulação do DOM:** o painel é construído sem `innerHTML`, com validação estrita dos dados lidos do armazenamento local e filtros nos listeners de eventos para nunca interferir em campos de texto editáveis ou formulários de senha/login.

---

## 🛠️ Tecnologias e Estrutura

### Tecnologias
- **Chrome Extensions Manifest V3** (`content_scripts` com `run_at: "document_idle"`)
- **JavaScript Vanilla (ES6+)** encapsulado em IIFE (`'use strict'`), sem dependências externas
- **CSS Variables** para estilização isolada e suporte nativo a tema claro/escuro
- **Web Audio API** para alerta sonoro sintetizado ao concluir um ciclo Pomodoro

### Estrutura de arquivos
```text
tec-contador/
├── .gitignore                   # Regras para ignorar arquivos auxiliares e de sistema
├── README.md                    # Documentação do projeto
├── content.js                   # Lógica do painel de desempenho, captura e timer Pomodoro
├── favicon-96x96.png            # Ícone da extensão (16x16 e 48x48)
├── manifest.json                # Manifesto da extensão (Manifest V3)
└── web-app-manifest-192x192.png # Ícone da extensão (128x128)
```

---

## 🤝 Contribuições e Aviso Legal

Contribuições são muito bem-vindas! Se encontrar algum bug, mudança nos seletores do site ou tiver ideias de novas funcionalidades:

1. Abra uma **Issue** descrevendo o problema ou sugestão.
2. Ou envie um **Pull Request** com a melhoria proposta.

> **Aviso Legal:** Este é um projeto independente e de código aberto desenvolvido de um concurseiro para concurseiros, **sem qualquer vínculo, afiliação ou endosso oficial do Tec Concursos**. Todos os nomes e marcas pertencem aos seus respectivos proprietários.

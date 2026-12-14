(function() {
    'use strict';

    if (!document.head || !document.body || document.getElementById('tec-widget-painel')) {
        return;
    }

    const STORAGE_KEY = 'tec_contador_horarios_v2';
    const POS_KEY = 'tec_contador_posicao_v3';
    const CONFIG_KEY = 'tec_contador_config_v4';
    const POMO_KEY = 'tec_contador_pomo_v5';

    const DEFAULT_CONFIG = Object.freeze({
        meta: 50,
        darkMode: false,
        modoLiquido: false,
        pomoFoco: 25,
        pomoCurta: 5,
        pomoLonga: 15,
        pomoAutoStart: false,
        pomoIntervaloLonga: 4
    });
    const DEFAULT_POS = Object.freeze({ left: null, top: null, travado: false });
    const STATUS_VALIDOS = new Set(['acerto', 'erro', 'indefinido']);
    const MODOS_POMO_VALIDOS = new Set(['foco', 'curta', 'longa']);
    const META_MIN = 1;
    const META_MAX = 10000;
    const POMO_MIN = 1;
    const POMO_MAX = 180;
    const POMO_INTERVALO_MIN = 1;
    const POMO_INTERVALO_MAX = 12;
    const MAX_MATERIA_LEN = 60;
    const TITULO_ALERTA_ABA = '⏰ Tempo esgotado! | PomoTec';
    const RESPOSTA_POLLING_INTERVALO_MS = 300;
    const RESPOSTA_POLLING_LIMITE_MS = 10000;

    let dataSelecionada = new Date();
    dataSelecionada.setHours(0, 0, 0, 0);

    function ehObjetoSimples(valor) {
        return valor !== null && typeof valor === 'object' && !Array.isArray(valor);
    }

    function lerStorageJSON(chave, fallback) {
        try {
            const bruto = localStorage.getItem(chave);
            if (bruto === null) return fallback;
            return JSON.parse(bruto);
        } catch (e) {
            return fallback;
        }
    }

    function salvarStorageJSON(chave, valor) {
        try {
            localStorage.setItem(chave, JSON.stringify(valor));
            return true;
        } catch (e) {
            return false;
        }
    }

    function validarInteiroNoIntervalo(valor, min, max, padrao) {
        return Number.isInteger(valor) && valor >= min && valor <= max ? valor : padrao;
    }

    function parseInteiroEstrito(texto, min, max) {
        if (typeof texto !== 'string') return null;
        const limpo = texto.trim();
        if (!/^\d+$/.test(limpo)) return null;
        const numero = Number(limpo);
        if (!Number.isSafeInteger(numero) || numero < min || numero > max) return null;
        return numero;
    }

    function sanitizarMateria(valor) {
        if (typeof valor !== 'string') return 'Não identificada';
        const limpo = valor.trim().replace(/\s+/g, ' ').slice(0, MAX_MATERIA_LEN);
        return limpo.length > 0 ? limpo : 'Não identificada';
    }

    function parseHorario(valor, hPadrao, mPadrao) {
        if (typeof valor === 'string') {
            const match = /^(\d{2}):(\d{2})$/.exec(valor.trim());
            if (match) {
                const h = Number(match[1]);
                const m = Number(match[2]);
                if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
                    return [h, m];
                }
            }
        }
        return [hPadrao, mPadrao];
    }

    function criarElemento(tag, opcoes, filhos) {
        const node = document.createElement(tag);
        if (opcoes) {
            for (const [chave, valor] of Object.entries(opcoes)) {
                if (valor === undefined || valor === null || valor === false) continue;
                if (chave === 'className') {
                    node.className = valor;
                } else if (chave === 'text') {
                    node.textContent = valor;
                } else if (chave === 'style' && typeof valor === 'object') {
                    Object.assign(node.style, valor);
                } else if (chave === 'dataset' && typeof valor === 'object') {
                    for (const [dk, dv] of Object.entries(valor)) {
                        node.dataset[dk] = dv;
                    }
                } else if (chave === 'disabled' && valor === true) {
                    node.disabled = true;
                } else if (chave === 'id' || chave === 'title' || chave === 'type' || chave === 'value') {
                    node[chave] = valor;
                } else {
                    node.setAttribute(chave, String(valor));
                }
            }
        }
        if (Array.isArray(filhos)) {
            for (const filho of filhos) {
                if (filho === null || filho === undefined) continue;
                if (typeof filho === 'string') {
                    node.appendChild(document.createTextNode(filho));
                } else {
                    node.appendChild(filho);
                }
            }
        }
        return node;
    }

    function carregarRegistros() {
        const bruto = lerStorageJSON(STORAGE_KEY, []);
        if (!Array.isArray(bruto)) return [];
        const validos = [];
        for (const item of bruto) {
            if (!ehObjetoSimples(item)) continue;
            if (typeof item.ts !== 'number' || !Number.isFinite(item.ts) || item.ts < 0) continue;
            const status = STATUS_VALIDOS.has(item.status) ? item.status : 'indefinido';
            const materia = sanitizarMateria(item.materia);
            validos.push({ ts: item.ts, status, materia });
        }
        return validos;
    }

    function carregarPosicao() {
        const bruto = lerStorageJSON(POS_KEY, null);
        if (!ehObjetoSimples(bruto)) {
            return { left: DEFAULT_POS.left, top: DEFAULT_POS.top, travado: DEFAULT_POS.travado };
        }
        const left = (typeof bruto.left === 'number' && Number.isFinite(bruto.left)) ? Math.round(bruto.left) : null;
        const top = (typeof bruto.top === 'number' && Number.isFinite(bruto.top)) ? Math.round(bruto.top) : null;
        return {
            left,
            top,
            travado: Boolean(bruto.travado)
        };
    }

    function salvarPosicao(pos) {
        if (!ehObjetoSimples(pos)) return;
        salvarStorageJSON(POS_KEY, {
            left: (typeof pos.left === 'number' && Number.isFinite(pos.left)) ? Math.round(pos.left) : null,
            top: (typeof pos.top === 'number' && Number.isFinite(pos.top)) ? Math.round(pos.top) : null,
            travado: Boolean(pos.travado)
        });
    }

    function carregarConfig() {
        const bruto = lerStorageJSON(CONFIG_KEY, null);
        if (!ehObjetoSimples(bruto)) {
            return Object.assign({}, DEFAULT_CONFIG);
        }
        return {
            meta: validarInteiroNoIntervalo(bruto.meta, META_MIN, META_MAX, DEFAULT_CONFIG.meta),
            darkMode: Boolean(bruto.darkMode),
            modoLiquido: Boolean(bruto.modoLiquido),
            pomoFoco: validarInteiroNoIntervalo(bruto.pomoFoco, POMO_MIN, POMO_MAX, DEFAULT_CONFIG.pomoFoco),
            pomoCurta: validarInteiroNoIntervalo(bruto.pomoCurta, POMO_MIN, POMO_MAX, DEFAULT_CONFIG.pomoCurta),
            pomoLonga: validarInteiroNoIntervalo(bruto.pomoLonga, POMO_MIN, POMO_MAX, DEFAULT_CONFIG.pomoLonga),
            pomoAutoStart: Boolean(bruto.pomoAutoStart),
            pomoIntervaloLonga: validarInteiroNoIntervalo(
                bruto.pomoIntervaloLonga,
                POMO_INTERVALO_MIN,
                POMO_INTERVALO_MAX,
                DEFAULT_CONFIG.pomoIntervaloLonga
            )
        };
    }

    function salvarConfig(cfg) {
        if (!ehObjetoSimples(cfg)) return;
        salvarStorageJSON(CONFIG_KEY, {
            meta: validarInteiroNoIntervalo(cfg.meta, META_MIN, META_MAX, DEFAULT_CONFIG.meta),
            darkMode: Boolean(cfg.darkMode),
            modoLiquido: Boolean(cfg.modoLiquido),
            pomoFoco: validarInteiroNoIntervalo(cfg.pomoFoco, POMO_MIN, POMO_MAX, DEFAULT_CONFIG.pomoFoco),
            pomoCurta: validarInteiroNoIntervalo(cfg.pomoCurta, POMO_MIN, POMO_MAX, DEFAULT_CONFIG.pomoCurta),
            pomoLonga: validarInteiroNoIntervalo(cfg.pomoLonga, POMO_MIN, POMO_MAX, DEFAULT_CONFIG.pomoLonga),
            pomoAutoStart: Boolean(cfg.pomoAutoStart),
            pomoIntervaloLonga: validarInteiroNoIntervalo(
                cfg.pomoIntervaloLonga,
                POMO_INTERVALO_MIN,
                POMO_INTERVALO_MAX,
                DEFAULT_CONFIG.pomoIntervaloLonga
            )
        });
    }

    function chaveHoje() {
        const d = new Date();
        return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    }

    function carregarPomoHoje() {
        const dados = lerStorageJSON(POMO_KEY, null);
        if (!ehObjetoSimples(dados)) return 0;
        const k = chaveHoje();
        const qtd = Object.prototype.hasOwnProperty.call(dados, k) ? dados[k] : 0;
        return validarInteiroNoIntervalo(qtd, 0, 10000, 0);
    }

    function incrementarPomoHoje() {
        const bruto = lerStorageJSON(POMO_KEY, null);
        const dados = Object.create(null);
        if (ehObjetoSimples(bruto)) {
            for (const [chave, val] of Object.entries(bruto)) {
                if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(chave)) {
                    dados[chave] = validarInteiroNoIntervalo(val, 0, 10000, 0);
                }
            }
        }
        const k = chaveHoje();
        const proximo = Math.min(10000, (dados[k] || 0) + 1);
        dados[k] = proximo;
        salvarStorageJSON(POMO_KEY, dados);
        return proximo;
    }

    function tocarAlertaSonoro() {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            const notas = [
                { freq: 523, inicio: 0.00, duracao: 0.24 },
                { freq: 659, inicio: 0.18, duracao: 0.24 },
                { freq: 784, inicio: 0.36, duracao: 0.38 }
            ];
            const base = ctx.currentTime;
            notas.forEach(({ freq, inicio, duracao }) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, base + inicio);
                gain.gain.setValueAtTime(0.0001, base + inicio);
                gain.gain.linearRampToValueAtTime(0.11, base + inicio + 0.025);
                gain.gain.exponentialRampToValueAtTime(0.0001, base + inicio + duracao);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start(base + inicio);
                osc.stop(base + inicio + duracao + 0.02);
            });
            setTimeout(() => {
                if (typeof ctx.close === 'function') {
                    ctx.close().catch(() => {});
                }
            }, 1000);
        } catch (e) {
            // Silencioso caso o navegador bloqueie áudio
        }
    }

    function detectarResultado() {
        const textoPagina = (document.body && document.body.innerText) ? document.body.innerText : '';
        const temAcerto = /você acertou|parabéns,\s*você acertou|acertou!/i.test(textoPagina);
        const temErro = /você errou|resposta incorreta|errou!|você marcou a alternativa/i.test(textoPagina);

        if (temAcerto && !temErro) return 'acerto';
        if (temErro && !temAcerto) return 'erro';
        return 'indefinido';
    }

    function detectarMateria() {
        const seletores = [
            '.questao-cabecalho-informacoes-materia',
            'a[href*="/materias/"]',
            '[class*="cabecalho"] [class*="materia"]',
            '.materia-nome',
            '.disciplina'
        ];

        for (const sel of seletores) {
            const el = document.querySelector(sel);
            if (!el || painel.contains(el)) continue;
            const texto = (el.innerText || el.textContent || '').trim();
            if (texto.length > 1) {
                return texto.replace(/\s+/g, ' ').slice(0, 45);
            }
        }
        return 'Não identificada';
    }

    function salvarRegistro(status, materia) {
        const registros = carregarRegistros();
        const agora = Date.now();

        if (registros.length > 0 && (agora - registros[registros.length - 1].ts) < 2000) {
            return;
        }

        const statusSeguro = STATUS_VALIDOS.has(status) ? status : 'indefinido';
        const materiaSegura = sanitizarMateria(materia);
        registros.push({ ts: agora, status: statusSeguro, materia: materiaSegura });
        salvarStorageJSON(STORAGE_KEY, registros);
        atualizarContagem();
    }

    let respostaPollingInterval = null;

    function cancelarPollingResposta() {
        if (respostaPollingInterval !== null) {
            clearInterval(respostaPollingInterval);
            respostaPollingInterval = null;
        }
    }

    function processarResposta() {
        cancelarPollingResposta();

        const materiaAtual = detectarMateria();
        const inicio = Date.now();
        let tempoDecorrido = 0;

        respostaPollingInterval = setInterval(() => {
            tempoDecorrido += RESPOSTA_POLLING_INTERVALO_MS;
            const status = detectarResultado();

            if (status === 'acerto' || status === 'erro') {
                cancelarPollingResposta();
                salvarRegistro(status, materiaAtual);
                return;
            }

            if (tempoDecorrido >= RESPOSTA_POLLING_LIMITE_MS || (Date.now() - inicio) >= RESPOSTA_POLLING_LIMITE_MS) {
                cancelarPollingResposta();
            }
        }, RESPOSTA_POLLING_INTERVALO_MS);
    }

    function formatarHoraAtual(offsetHoras = 0) {
        const d = new Date(Date.now() + offsetHoras * 3600000);
        return d.toTimeString().slice(0, 5);
    }

    function ehHoje(data) {
        const hoje = new Date();
        return data.getDate() === hoje.getDate() &&
               data.getMonth() === hoje.getMonth() &&
               data.getFullYear() === hoje.getFullYear();
    }

    function formatarDataLabel(data) {
        const dia = String(data.getDate()).padStart(2, '0');
        const mes = String(data.getMonth() + 1).padStart(2, '0');
        return ehHoje(data) ? `Hoje (${dia}/${mes})` : `${dia}/${mes}/${data.getFullYear()}`;
    }

    function formatarMMSS(segundos) {
        const seg = Number.isFinite(segundos) && segundos > 0 ? Math.floor(segundos) : 0;
        const m = String(Math.floor(seg / 60)).padStart(2, '0');
        const s = String(seg % 60).padStart(2, '0');
        return `${m}:${s}`;
    }

    // Estilos
    const style = document.createElement('style');
    style.id = 'tec-widget-style';
    style.textContent = `
        #tec-widget-painel {
            --tec-bg: #ffffff;
            --tec-card: #f8fafc;
            --tec-text: #1e293b;
            --tec-muted: #64748b;
            --tec-border: #cbd5e1;
            --tec-border-soft: #e2e8f0;
            --tec-input-bg: #f8fafc;
            --tec-accent: #005a9c;
            --tec-accent-hover: #00467a;
            --tec-btn-sec-bg: #f1f5f9;
            --tec-btn-sec-text: #475569;
            --tec-btn-sec-hover: #e2e8f0;
            --tec-acerto-bg: #dcfce7;
            --tec-acerto-text: #15803d;
            --tec-erro-bg: #fee2e2;
            --tec-erro-text: #b91c1c;
            --tec-bar-bg: #e2e8f0;
            --tec-liq-bg: #eff6ff;
            --tec-liq-border: #bfdbfe;
            --tec-meta-bg: #ffffff;
            --tec-meta-bar-fill: linear-gradient(90deg, #005a9c, #0ea5e9);
            --tec-meta-done-border: rgba(22, 163, 74, 0.32);
            --tec-filtro-ativo-bg: #005a9c;
            --tec-filtro-ativo-hover: #00467a;
            --tec-filtro-ativo-border: #005a9c;
            --tec-pausa-toast-bg: #fef3c7;
            --tec-pausa-toast-text: #92400e;
            --tec-pausa-toast-border: #fcd34d;

            position: fixed;
            bottom: 20px;
            right: 20px;
            width: 282px;
            background: var(--tec-bg);
            color: var(--tec-text);
            border-radius: 10px;
            font-family: 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            font-size: 13px;
            z-index: 99999;
            box-shadow: 0 8px 24px rgba(15, 23, 42, 0.18), 0 2px 6px rgba(15, 23, 42, 0.08);
            border: 1px solid var(--tec-border);
            overflow: hidden;
            user-select: none;
            transition: box-shadow 0.2s ease, background 0.2s ease, color 0.2s ease;
        }
        #tec-widget-painel.tec-dark {
            --tec-bg: #0f172a;
            --tec-card: #1e293b;
            --tec-text: #f1f5f9;
            --tec-muted: #94a3b8;
            --tec-border: #334155;
            --tec-border-soft: #334155;
            --tec-input-bg: #1e293b;
            --tec-accent: #38bdf8;
            --tec-accent-hover: #0ea5e9;
            --tec-btn-sec-bg: #1e293b;
            --tec-btn-sec-text: #cbd5e1;
            --tec-btn-sec-hover: #334155;
            --tec-acerto-bg: rgba(34, 197, 94, 0.16);
            --tec-acerto-text: #4ade80;
            --tec-erro-bg: rgba(239, 68, 68, 0.16);
            --tec-erro-text: #f87171;
            --tec-bar-bg: #334155;
            --tec-liq-bg: rgba(56, 189, 248, 0.12);
            --tec-liq-border: rgba(56, 189, 248, 0.35);
            --tec-meta-bg: rgba(15, 23, 42, 0.55);
            --tec-meta-bar-fill: linear-gradient(90deg, #0284c7, #38bdf8);
            --tec-meta-done-border: rgba(74, 222, 128, 0.35);
            --tec-filtro-ativo-bg: #0369a1;
            --tec-filtro-ativo-hover: #0284c7;
            --tec-filtro-ativo-border: #38bdf8;
            --tec-pausa-toast-bg: rgba(245, 158, 11, 0.16);
            --tec-pausa-toast-text: #fcd34d;
            --tec-pausa-toast-border: rgba(251, 191, 36, 0.35);
        }
        #tec-widget-painel.arrastando {
            box-shadow: 0 14px 32px rgba(0, 90, 156, 0.32);
            opacity: 0.95;
        }
        #tec-widget-header {
            background: linear-gradient(135deg, #005a9c 0%, #0073c6 100%);
            color: #ffffff;
            padding: 8px 10px;
            display: flex;
            justify-content: space-between;
            align-items: center;
            cursor: grab;
        }
        #tec-widget-painel.tec-dark #tec-widget-header {
            background: linear-gradient(135deg, #0c4a6e 0%, #0369a1 100%);
        }
        #tec-widget-header.travado { cursor: default; }
        #tec-widget-header:active:not(.travado) { cursor: grabbing; }
        .tec-header-titulo {
            font-weight: 600;
            font-size: 12.5px;
            display: flex;
            align-items: center;
            gap: 5px;
        }
        #tec-pomo-mini-badge {
            display: none;
            background: rgba(255, 255, 255, 0.22);
            padding: 1px 6px;
            border-radius: 10px;
            font-size: 11px;
            font-variant-numeric: tabular-nums;
        }
        .tec-header-acoes {
            display: flex;
            align-items: center;
            gap: 4px;
        }
        .tec-icon-btn {
            background: rgba(255, 255, 255, 0.16);
            border: none;
            color: #ffffff;
            width: 22px;
            height: 22px;
            border-radius: 5px;
            cursor: pointer;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 12px;
            transition: background 0.15s;
        }
        .tec-icon-btn:hover { background: rgba(255, 255, 255, 0.3); }
        .tec-icon-btn.ativo {
            background: #ffffff;
            color: #005a9c;
        }

        #tec-painel-corpo { padding: 11px 12px 12px; }

        /* Navegação de data */
        .tec-nav-data {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 8px;
            background: var(--tec-card);
            border: 1px solid var(--tec-border-soft);
            border-radius: 6px;
            padding: 3px 4px;
        }
        .tec-data-btn {
            background: none;
            border: none;
            color: var(--tec-muted);
            cursor: pointer;
            padding: 2px 7px;
            border-radius: 4px;
            font-size: 11px;
            font-weight: bold;
        }
        .tec-data-btn:hover:not(:disabled) {
            background: var(--tec-btn-sec-hover);
            color: var(--tec-text);
        }
        .tec-data-btn:disabled { opacity: 0.35; cursor: not-allowed; }
        #tec-data-label {
            font-size: 12px;
            font-weight: 600;
            color: var(--tec-text);
            cursor: pointer;
        }

        /* Filtro de hora */
        .tec-filtro-hora {
            display: flex;
            gap: 6px;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 9px;
            color: var(--tec-muted);
            font-size: 12px;
        }
        .tec-filtro-hora input[type="time"] {
            background: var(--tec-input-bg);
            color: var(--tec-text);
            border: 1px solid var(--tec-border);
            border-radius: 6px;
            padding: 3px 6px;
            font-size: 12px;
            font-family: inherit;
            width: 104px;
            outline: none;
        }
        .tec-filtro-hora input[type="time"]:focus { border-color: var(--tec-accent); }

        /* Card de resumo */
        .tec-resumo-card {
            background: var(--tec-card);
            border: 1px solid var(--tec-border-soft);
            border-radius: 8px;
            padding: 9px 10px;
            margin-bottom: 8px;
        }
        .tec-linha-topo {
            display: flex;
            justify-content: space-between;
            align-items: baseline;
            padding-bottom: 7px;
            margin-bottom: 7px;
            border-bottom: 1px solid var(--tec-border-soft);
        }
        .tec-label { color: var(--tec-muted); font-size: 12px; }
        .tec-valor-principal {
            font-size: 15px;
            font-weight: 700;
            color: var(--tec-accent);
        }
        /* Bloco dedicado da Meta Diária */
        .tec-meta-bloco {
            background: var(--tec-meta-bg);
            border: 1px solid var(--tec-border-soft);
            border-radius: 7px;
            padding: 7px 8px;
            margin-bottom: 8px;
        }
        .tec-meta-topo {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 6px;
            margin-bottom: 6px;
        }
        .tec-meta-titulo {
            font-size: 11.5px;
            font-weight: 600;
            color: var(--tec-text);
            white-space: nowrap;
        }
        .tec-meta-controles {
            display: flex;
            align-items: center;
            gap: 5px;
        }
        #tec-meta-editar {
            background: transparent;
            border: none;
            padding: 1px 4px;
            border-radius: 4px;
            cursor: pointer;
            color: var(--tec-accent);
            font-family: inherit;
            font-size: 11px;
            font-weight: 600;
            font-variant-numeric: tabular-nums;
            transition: background 0.15s ease;
        }
        #tec-meta-editar:hover {
            background: var(--tec-liq-bg);
        }
        .tec-meta-badge {
            display: inline-flex;
            align-items: center;
            padding: 2px 7px;
            border-radius: 999px;
            font-size: 10.5px;
            font-weight: 700;
            font-variant-numeric: tabular-nums;
            white-space: nowrap;
            background: var(--tec-liq-bg);
            color: var(--tec-accent);
            border: 1px solid var(--tec-liq-border);
            transition: background 0.25s ease, color 0.25s ease, border-color 0.25s ease;
        }
        .tec-meta-badge.concluida {
            background: var(--tec-acerto-bg);
            color: var(--tec-acerto-text);
            border-color: var(--tec-meta-done-border);
        }
        .tec-meta-barra-wrap {
            width: 100%;
            height: 8px;
            border-radius: 999px;
            background: var(--tec-bar-bg);
            overflow: hidden;
        }
        #tec-meta-barra-fill {
            height: 100%;
            width: 0%;
            border-radius: 999px;
            background: var(--tec-meta-bar-fill);
            transition: width 0.35s ease, background 0.35s ease;
        }
        #tec-meta-barra-fill.concluida {
            background: linear-gradient(90deg, #16a34a, #4ade80);
        }
        #tec-meta-status {
            display: none;
            margin-top: 4px;
            font-size: 10.5px;
            font-weight: 600;
            color: var(--tec-acerto-text);
            text-align: right;
        }
        #tec-meta-status.visivel { display: block; }
        .tec-badges { display: flex; gap: 8px; }
        .tec-badge {
            flex: 1;
            padding: 5px 8px;
            border-radius: 6px;
            font-size: 12px;
            font-weight: 600;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        .tec-badge-acerto { background: var(--tec-acerto-bg); color: var(--tec-acerto-text); }
        .tec-badge-erro { background: var(--tec-erro-bg); color: var(--tec-erro-text); }

        /* Faixa do modo líquido */
        #tec-liquido-box {
            display: none;
            margin-top: 8px;
            padding: 6px 8px;
            border-radius: 6px;
            background: var(--tec-liq-bg);
            border: 1px solid var(--tec-liq-border);
            justify-content: space-between;
            align-items: center;
            font-size: 12px;
        }
        #tec-liquido-box.visivel { display: flex; }

        /* Botão toggle modo líquido */
        .tec-liq-toggle-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 8px;
            padding: 5px 9px;
            border-radius: 7px;
            background: var(--tec-card);
            border: 1px solid var(--tec-border-soft);
            font-size: 11.5px;
            cursor: pointer;
        }
        .tec-liq-pill {
            font-size: 10.5px;
            font-weight: 700;
            padding: 2px 7px;
            border-radius: 10px;
            background: var(--tec-btn-sec-hover);
            color: var(--tec-muted);
        }
        .tec-liq-pill.on {
            background: #005a9c;
            color: #ffffff;
        }

        /* Seção por matéria */
        .tec-materias-box {
            margin-bottom: 10px;
            border: 1px solid var(--tec-border-soft);
            border-radius: 7px;
            background: var(--tec-card);
            overflow: hidden;
        }
        #tec-materias-toggle {
            width: 100%;
            background: none;
            border: none;
            color: var(--tec-text);
            padding: 6px 9px;
            font-size: 11.5px;
            font-weight: 600;
            display: flex;
            justify-content: space-between;
            align-items: center;
            cursor: pointer;
        }
        #tec-materias-lista {
            max-height: 110px;
            overflow-y: auto;
            border-top: 1px solid var(--tec-border-soft);
            padding: 4px 8px;
            font-size: 11.5px;
            display: none;
        }
        .tec-materia-item {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 4px 0;
            border-bottom: 1px dashed var(--tec-border-soft);
            gap: 6px;
        }
        .tec-materia-item:last-child { border-bottom: none; }
        .tec-materia-nome {
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            color: var(--tec-text);
        }
        .tec-materia-stats {
            white-space: nowrap;
            color: var(--tec-muted);
            font-weight: 600;
            font-size: 11px;
        }

        /* Tela Pomodoro */
        #tec-view-pomo { display: none; text-align: center; }
        .tec-pomo-modes {
            display: flex;
            gap: 4px;
            background: var(--tec-card);
            border: 1px solid var(--tec-border-soft);
            padding: 3px;
            border-radius: 7px;
            margin-bottom: 12px;
        }
        .tec-pomo-mode-btn {
            flex: 1;
            border: none;
            background: transparent;
            color: var(--tec-muted);
            font-size: 11px;
            font-weight: 600;
            padding: 5px 4px;
            border-radius: 5px;
            cursor: pointer;
            transition: background 0.15s, color 0.15s;
        }
        .tec-pomo-mode-btn.ativo {
            background: #005a9c;
            color: #ffffff;
        }
        .tec-pomo-display-card {
            background: var(--tec-card);
            border: 1px solid var(--tec-border-soft);
            border-radius: 8px;
            padding: 14px 10px;
            margin-bottom: 10px;
        }
        #tec-pomo-tempo {
            font-size: 36px;
            font-weight: 700;
            letter-spacing: 1px;
            font-variant-numeric: tabular-nums;
            color: var(--tec-accent);
            cursor: pointer;
            line-height: 1.1;
        }
        .tec-pomo-dica {
            font-size: 10.5px;
            color: var(--tec-muted);
            margin-top: 4px;
        }
        .tec-pomo-ciclos {
            font-size: 11.5px;
            color: var(--tec-muted);
            margin-bottom: 8px;
        }
        .tec-pomo-auto-row {
            text-align: left;
            margin-bottom: 10px;
        }

        /* Animações e toast de conclusão de ciclo Pomodoro */
        @keyframes tec-pulso-foco {
            0%, 100% {
                box-shadow: 0 8px 24px rgba(15, 23, 42, 0.18), 0 0 0 0 rgba(22, 163, 74, 0.55);
                border-color: #16a34a;
            }
            50% {
                box-shadow: 0 8px 28px rgba(22, 163, 74, 0.32), 0 0 0 5px rgba(34, 197, 94, 0.28);
                border-color: #22c55e;
            }
        }
        @keyframes tec-pulso-pausa {
            0%, 100% {
                box-shadow: 0 8px 24px rgba(15, 23, 42, 0.18), 0 0 0 0 rgba(217, 119, 6, 0.55);
                border-color: #d97706;
            }
            50% {
                box-shadow: 0 8px 28px rgba(245, 158, 11, 0.34), 0 0 0 5px rgba(245, 158, 11, 0.28);
                border-color: #f59e0b;
            }
        }
        @keyframes tec-card-pulso-foco {
            0%, 100% {
                border-color: #16a34a;
                box-shadow: 0 0 0 0 rgba(34, 197, 94, 0.35);
            }
            50% {
                border-color: #22c55e;
                box-shadow: 0 0 0 4px rgba(34, 197, 94, 0.22);
            }
        }
        @keyframes tec-card-pulso-pausa {
            0%, 100% {
                border-color: #d97706;
                box-shadow: 0 0 0 0 rgba(245, 158, 11, 0.35);
            }
            50% {
                border-color: #f59e0b;
                box-shadow: 0 0 0 4px rgba(245, 158, 11, 0.22);
            }
        }
        @keyframes tec-tempo-pulso {
            0%, 100% { transform: scale(1); }
            50% { transform: scale(1.05); }
        }
        @keyframes tec-toast-entrar {
            from { opacity: 0; transform: translateY(-4px); }
            to { opacity: 1; transform: translateY(0); }
        }
        #tec-widget-painel.tec-alerta-foco {
            animation: tec-pulso-foco 1s ease-in-out 3;
        }
        #tec-widget-painel.tec-alerta-pausa {
            animation: tec-pulso-pausa 1s ease-in-out 3;
        }
        .tec-pomo-display-card.tec-pomo-pulso-foco {
            animation: tec-card-pulso-foco 1s ease-in-out 3;
        }
        .tec-pomo-display-card.tec-pomo-pulso-pausa {
            animation: tec-card-pulso-pausa 1s ease-in-out 3;
        }
        .tec-pomo-display-card.tec-pomo-pulso-foco #tec-pomo-tempo,
        .tec-pomo-display-card.tec-pomo-pulso-pausa #tec-pomo-tempo {
            animation: tec-tempo-pulso 1s ease-in-out 3;
        }
        #tec-pomo-toast {
            display: none;
            padding: 6px 9px;
            border-radius: 6px;
            font-size: 11.5px;
            font-weight: 600;
            line-height: 1.3;
            margin-bottom: 8px;
            text-align: center;
            border: 1px solid transparent;
        }
        #tec-pomo-toast.visivel {
            display: block;
            animation: tec-toast-entrar 0.22s ease;
        }
        #tec-pomo-toast.tec-toast-foco {
            background: var(--tec-acerto-bg);
            color: var(--tec-acerto-text);
            border-color: var(--tec-meta-done-border);
        }
        #tec-pomo-toast.tec-toast-pausa {
            background: var(--tec-pausa-toast-bg);
            color: var(--tec-pausa-toast-text);
            border-color: var(--tec-pausa-toast-border);
        }

        /* Botões rodapé */
        .tec-filtros-rapidos {
            display: flex;
            gap: 6px;
            margin-bottom: 6px;
        }
        .tec-rodape-btns { display: flex; gap: 8px; }
        .tec-btn {
            flex: 1;
            border: none;
            border-radius: 6px;
            padding: 6px 10px;
            cursor: pointer;
            font-size: 12px;
            font-weight: 600;
            transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
        }
        .tec-btn-primario { background: #005a9c; color: #ffffff; }
        .tec-btn-primario:hover { background: #00467a; }
        .tec-btn-secundario {
            background: var(--tec-btn-sec-bg);
            color: var(--tec-btn-sec-text);
            border: 1px solid var(--tec-border);
        }
        .tec-btn-secundario:hover { background: var(--tec-btn-sec-hover); }
        .tec-btn-filtro {
            background: var(--tec-btn-sec-bg);
            color: var(--tec-btn-sec-text);
            border: 1px solid var(--tec-border);
            padding: 5px 8px;
        }
        .tec-btn-filtro:hover:not(.ativo) {
            background: var(--tec-btn-sec-hover);
            color: var(--tec-text);
        }
        .tec-btn-filtro.ativo {
            background: var(--tec-filtro-ativo-bg);
            color: #ffffff;
            border-color: var(--tec-filtro-ativo-border);
        }
        .tec-btn-filtro.ativo:hover {
            background: var(--tec-filtro-ativo-hover);
        }
    `;
    document.head.appendChild(style);

    // Painel principal (construção segura via DOM sem innerHTML)
    const painel = criarElemento('div', { id: 'tec-widget-painel' }, [
        criarElemento('div', { id: 'tec-widget-header', title: 'Arraste para mover' }, [
            criarElemento('span', { className: 'tec-header-titulo' }, [
                criarElemento('span', { id: 'tec-header-nome', text: '⏱️ Desempenho' }),
                criarElemento('span', { id: 'tec-pomo-mini-badge', text: '🍅 25:00' })
            ]),
            criarElemento('div', { className: 'tec-header-acoes' }, [
                criarElemento('button', { id: 'tec-btn-pomo-view', type: 'button', className: 'tec-icon-btn', title: 'Alternar para Pomodoro', text: '🍅' }),
                criarElemento('button', { id: 'tec-btn-tema', type: 'button', className: 'tec-icon-btn', title: 'Alternar modo claro/escuro', text: '🌙' }),
                criarElemento('button', { id: 'tec-btn-trava', type: 'button', className: 'tec-icon-btn', title: 'Fixar/Liberar posição', text: '🔓' }),
                criarElemento('button', { id: 'tec-btn-min', type: 'button', className: 'tec-icon-btn', title: 'Minimizar/Expandir', text: '—' })
            ])
        ]),
        criarElemento('div', { id: 'tec-painel-corpo' }, [
            criarElemento('div', { id: 'tec-pomo-toast', role: 'status', 'aria-live': 'polite' }),
            // TELA 1: DESEMPENHO
            criarElemento('div', { id: 'tec-view-stats' }, [
                criarElemento('div', { className: 'tec-nav-data' }, [
                    criarElemento('button', { id: 'tec-data-ant', type: 'button', className: 'tec-data-btn', title: 'Dia anterior', text: '◀' }),
                    criarElemento('span', { id: 'tec-data-label', title: 'Clique para voltar para hoje', text: 'Hoje' }),
                    criarElemento('button', { id: 'tec-data-prox', type: 'button', className: 'tec-data-btn', title: 'Próximo dia', disabled: true, text: '▶' })
                ]),
                criarElemento('div', { className: 'tec-filtro-hora' }, [
                    criarElemento('input', { type: 'time', id: 'tec-hora-ini', value: '00:00' }),
                    criarElemento('span', { text: 'até' }),
                    criarElemento('input', { type: 'time', id: 'tec-hora-fim', value: '23:59' })
                ]),
                criarElemento('div', { className: 'tec-resumo-card' }, [
                    criarElemento('div', { className: 'tec-linha-topo' }, [
                        criarElemento('div', null, [
                            criarElemento('span', { className: 'tec-label', text: 'Questões:' }),
                            criarElemento('strong', { id: 'tec-total-qtd', className: 'tec-valor-principal', style: { marginLeft: '4px' }, text: '0' })
                        ]),
                        criarElemento('div', null, [
                            criarElemento('span', { id: 'tec-perc-label', className: 'tec-label', text: 'Aprov.:' }),
                            criarElemento('strong', { id: 'tec-perc-qtd', className: 'tec-valor-principal', style: { marginLeft: '4px' }, text: '0%' })
                        ])
                    ]),
                    criarElemento('div', { className: 'tec-meta-bloco', title: 'Progresso da meta diária' }, [
                        criarElemento('div', { className: 'tec-meta-topo' }, [
                            criarElemento('span', { className: 'tec-meta-titulo', text: '🎯 Meta do dia' }),
                            criarElemento('div', { className: 'tec-meta-controles' }, [
                                criarElemento('button', { id: 'tec-meta-editar', type: 'button', title: 'Clique para alterar a meta diária', text: '0/50 ✏️' }),
                                criarElemento('span', { id: 'tec-meta-perc', className: 'tec-meta-badge', text: '0%' })
                            ])
                        ]),
                        criarElemento('div', { className: 'tec-meta-barra-wrap' }, [
                            criarElemento('div', { id: 'tec-meta-barra-fill' })
                        ]),
                        criarElemento('div', { id: 'tec-meta-status', text: 'Meta batida! 🎉' })
                    ]),
                    criarElemento('div', { className: 'tec-badges' }, [
                        criarElemento('div', { className: 'tec-badge tec-badge-acerto' }, [
                            criarElemento('span', { text: 'Acertos' }),
                            criarElemento('strong', { id: 'tec-acertos-qtd', text: '0' })
                        ]),
                        criarElemento('div', { className: 'tec-badge tec-badge-erro' }, [
                            criarElemento('span', { text: 'Erros' }),
                            criarElemento('strong', { id: 'tec-erros-qtd', text: '0' })
                        ])
                    ]),
                    criarElemento('div', { id: 'tec-liquido-box' }, [
                        criarElemento('span', { style: { color: 'var(--tec-muted)', fontWeight: '600' }, text: '⚖️ Pontos Líquidos:' }),
                        criarElemento('strong', { id: 'tec-liquido-qtd', style: { color: 'var(--tec-accent)', fontSize: '14px' }, text: '0' })
                    ])
                ]),
                criarElemento('div', { id: 'tec-btn-liquido', className: 'tec-liq-toggle-row', title: '1 erro anula 1 acerto (estilo Cebraspe)' }, [
                    criarElemento('span', { text: '⚖️ Modo Questões Líquidas' }),
                    criarElemento('span', { id: 'tec-liq-pill', className: 'tec-liq-pill', text: 'OFF' })
                ]),
                criarElemento('div', { className: 'tec-materias-box' }, [
                    criarElemento('button', { id: 'tec-materias-toggle', type: 'button' }, [
                        criarElemento('span', null, [
                            '📚 Por matéria (',
                            criarElemento('span', { id: 'tec-materias-qtd', text: '0' }),
                            ')'
                        ]),
                        criarElemento('span', { id: 'tec-materias-seta', text: '▾' })
                    ]),
                    criarElemento('div', { id: 'tec-materias-lista' })
                ]),
                criarElemento('div', { className: 'tec-filtros-rapidos' }, [
                    criarElemento('button', { id: 'tec-btn-dia-todo', type: 'button', className: 'tec-btn tec-btn-filtro ativo', title: 'Mostrar todas as questões do dia (00:00–23:59)', text: 'Dia todo' }),
                    criarElemento('button', { id: 'tec-btn-agora', type: 'button', className: 'tec-btn tec-btn-filtro', title: 'Filtrar questões da última 1 hora', text: 'Última 1h' })
                ]),
                criarElemento('div', { className: 'tec-rodape-btns' }, [
                    criarElemento('button', { id: 'tec-btn-limpar', type: 'button', className: 'tec-btn tec-btn-secundario', text: 'Zerar dia' })
                ])
            ]),
            // TELA 2: POMODORO
            criarElemento('div', { id: 'tec-view-pomo' }, [
                criarElemento('div', { className: 'tec-pomo-modes' }, [
                    criarElemento('button', { type: 'button', className: 'tec-pomo-mode-btn ativo', dataset: { modo: 'foco' }, text: 'Foco' }),
                    criarElemento('button', { type: 'button', className: 'tec-pomo-mode-btn', dataset: { modo: 'curta' }, text: 'Pausa' }),
                    criarElemento('button', { type: 'button', className: 'tec-pomo-mode-btn', dataset: { modo: 'longa' }, text: 'Longa' })
                ]),
                criarElemento('div', { className: 'tec-pomo-display-card', id: 'tec-pomo-display-card' }, [
                    criarElemento('div', { id: 'tec-pomo-tempo', title: 'Clique para editar os minutos', text: '25:00' }),
                    criarElemento('div', { className: 'tec-pomo-dica', text: 'Clique no tempo para ajustar' })
                ]),
                criarElemento('div', { className: 'tec-pomo-ciclos' }, [
                    'Pomodoros concluídos hoje: ',
                    criarElemento('strong', { id: 'tec-pomo-hoje', style: { color: 'var(--tec-accent)' }, text: '0' })
                ]),
                criarElemento('div', {
                    id: 'tec-btn-pomo-auto',
                    className: 'tec-liq-toggle-row tec-pomo-auto-row',
                    role: 'switch',
                    'aria-checked': 'false',
                    tabindex: '0',
                    title: 'Inicia automaticamente o próximo ciclo após 2 segundos'
                }, [
                    criarElemento('span', { text: '🔄 Auto-iniciar ciclos' }),
                    criarElemento('span', { id: 'tec-pomo-auto-pill', className: 'tec-liq-pill', text: 'OFF' })
                ]),
                criarElemento('div', { className: 'tec-rodape-btns' }, [
                    criarElemento('button', { id: 'tec-pomo-start', type: 'button', className: 'tec-btn tec-btn-primario', text: 'Iniciar' }),
                    criarElemento('button', { id: 'tec-pomo-reset', type: 'button', className: 'tec-btn tec-btn-secundario', text: 'Resetar' })
                ])
            ])
        ])
    ]);

    document.body.appendChild(painel);

    // Referências DOM (restritas ao painel criado)
    const header = painel.querySelector('#tec-widget-header');
    const headerNome = painel.querySelector('#tec-header-nome');
    const pomoMiniBadge = painel.querySelector('#tec-pomo-mini-badge');
    const btnPomoView = painel.querySelector('#tec-btn-pomo-view');
    const btnTema = painel.querySelector('#tec-btn-tema');
    const btnTrava = painel.querySelector('#tec-btn-trava');
    const btnMin = painel.querySelector('#tec-btn-min');
    const corpo = painel.querySelector('#tec-painel-corpo');
    const viewStats = painel.querySelector('#tec-view-stats');
    const viewPomo = painel.querySelector('#tec-view-pomo');

    const barraMeta = painel.querySelector('#tec-meta-barra-fill');
    const spanMetaEditar = painel.querySelector('#tec-meta-editar');
    const spanMetaPerc = painel.querySelector('#tec-meta-perc');
    const divMetaStatus = painel.querySelector('#tec-meta-status');
    const btnDataAnt = painel.querySelector('#tec-data-ant');
    const btnDataProx = painel.querySelector('#tec-data-prox');
    const labelData = painel.querySelector('#tec-data-label');
    const inputIni = painel.querySelector('#tec-hora-ini');
    const inputFim = painel.querySelector('#tec-hora-fim');
    const spanTotal = painel.querySelector('#tec-total-qtd');
    const spanAcertos = painel.querySelector('#tec-acertos-qtd');
    const spanErros = painel.querySelector('#tec-erros-qtd');
    const spanPerc = painel.querySelector('#tec-perc-qtd');
    const labelPerc = painel.querySelector('#tec-perc-label');
    const boxLiquido = painel.querySelector('#tec-liquido-box');
    const spanLiquido = painel.querySelector('#tec-liquido-qtd');
    const btnLiquido = painel.querySelector('#tec-btn-liquido');
    const pillLiquido = painel.querySelector('#tec-liq-pill');
    const btnMateriasToggle = painel.querySelector('#tec-materias-toggle');
    const listaMaterias = painel.querySelector('#tec-materias-lista');
    const spanMateriasQtd = painel.querySelector('#tec-materias-qtd');
    const setaMaterias = painel.querySelector('#tec-materias-seta');
    const btnDiaTodo = painel.querySelector('#tec-btn-dia-todo');
    const btnAgora = painel.querySelector('#tec-btn-agora');
    const btnLimpar = painel.querySelector('#tec-btn-limpar');

    // Referências Pomodoro
    const btnsPomoModo = Array.from(painel.querySelectorAll('.tec-pomo-mode-btn'));
    const pomoToast = painel.querySelector('#tec-pomo-toast');
    const pomoDisplayCard = painel.querySelector('#tec-pomo-display-card');
    const displayPomo = painel.querySelector('#tec-pomo-tempo');
    const spanPomoHoje = painel.querySelector('#tec-pomo-hoje');
    const btnPomoAuto = painel.querySelector('#tec-btn-pomo-auto');
    const pillPomoAuto = painel.querySelector('#tec-pomo-auto-pill');
    const btnPomoStart = painel.querySelector('#tec-pomo-start');
    const btnPomoReset = painel.querySelector('#tec-pomo-reset');

    let config = carregarConfig();
    let telaAtual = 'stats'; // 'stats' ou 'pomo'
    let filtroRapidoAtivo = 'dia'; // 'dia' | 'hora' | 'personalizado'

    function atualizarEstadoFiltrosRapidos() {
        const ehDiaTodo = inputIni.value === '00:00' && inputFim.value === '23:59';
        if (ehDiaTodo) {
            filtroRapidoAtivo = 'dia';
        } else if (filtroRapidoAtivo === 'dia') {
            filtroRapidoAtivo = 'personalizado';
        } else if (filtroRapidoAtivo === 'hora' && !ehHoje(dataSelecionada)) {
            filtroRapidoAtivo = 'personalizado';
        }

        const diaAtivo = filtroRapidoAtivo === 'dia';
        const horaAtivo = filtroRapidoAtivo === 'hora';
        btnDiaTodo.classList.toggle('ativo', diaAtivo);
        btnAgora.classList.toggle('ativo', horaAtivo);
        btnDiaTodo.setAttribute('aria-pressed', String(diaAtivo));
        btnAgora.setAttribute('aria-pressed', String(horaAtivo));
    }

    // Tema Claro/Escuro
    function aplicarTema() {
        if (config.darkMode) {
            painel.classList.add('tec-dark');
            btnTema.textContent = '☀️';
            btnTema.title = 'Mudar para modo claro';
        } else {
            painel.classList.remove('tec-dark');
            btnTema.textContent = '🌙';
            btnTema.title = 'Mudar para modo escuro';
        }
    }
    aplicarTema();

    btnTema.addEventListener('click', () => {
        config.darkMode = !config.darkMode;
        salvarConfig(config);
        aplicarTema();
    });

    // Alternar tela Desempenho <-> Pomodoro
    function alternarTela() {
        if (telaAtual === 'stats') {
            telaAtual = 'pomo';
            viewStats.style.display = 'none';
            viewPomo.style.display = 'block';
            headerNome.textContent = '🍅 Pomodoro';
            btnPomoView.classList.add('ativo');
            btnPomoView.title = 'Voltar para Desempenho';
            pomoMiniBadge.style.display = 'none';
        } else {
            telaAtual = 'stats';
            viewPomo.style.display = 'none';
            viewStats.style.display = 'block';
            headerNome.textContent = '⏱️ Desempenho';
            btnPomoView.classList.remove('ativo');
            btnPomoView.title = 'Alternar para Pomodoro';
            if (pomoRodando) pomoMiniBadge.style.display = 'inline-block';
        }
        // Garante que o corpo esteja expandido ao clicar
        if (corpo.style.display === 'none') {
            corpo.style.display = 'block';
            btnMin.textContent = '—';
        }
    }
    btnPomoView.addEventListener('click', alternarTela);

    // Lógica do Pomodoro
    let pomoModo = 'foco';
    let pomoSegundos = config.pomoFoco * 60;
    let pomoRodando = false;
    let pomoInterval = null;
    let pomoAutoStartTimeout = null;
    let pomoPulsoTimeout = null;
    let pomoToastTimeout = null;
    let tituloAlertaTimeout = null;
    let tituloOriginalAba = null;

    function aplicarPomoAutoUI() {
        pillPomoAuto.textContent = config.pomoAutoStart ? 'ON' : 'OFF';
        pillPomoAuto.classList.toggle('on', config.pomoAutoStart);
        btnPomoAuto.setAttribute('aria-checked', String(config.pomoAutoStart));
    }
    aplicarPomoAutoUI();

    function cancelarAutoStartPomo() {
        if (pomoAutoStartTimeout !== null) {
            clearTimeout(pomoAutoStartTimeout);
            pomoAutoStartTimeout = null;
        }
    }

    function alternarPomoAutoStart() {
        config.pomoAutoStart = !config.pomoAutoStart;
        if (!config.pomoAutoStart) {
            cancelarAutoStartPomo();
        }
        salvarConfig(config);
        aplicarPomoAutoUI();
    }

    btnPomoAuto.addEventListener('click', alternarPomoAutoStart);
    btnPomoAuto.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            alternarPomoAutoStart();
        }
    });

    function restaurarTituloAba() {
        if (tituloAlertaTimeout !== null) {
            clearTimeout(tituloAlertaTimeout);
            tituloAlertaTimeout = null;
        }
        window.removeEventListener('pointerdown', restaurarTituloAba, true);
        window.removeEventListener('keydown', restaurarTituloAba, true);
        window.removeEventListener('focus', restaurarTituloAba);
        document.removeEventListener('visibilitychange', aoMudarVisibilidadeAba);

        if (tituloOriginalAba !== null) {
            if (document.title === TITULO_ALERTA_ABA) {
                document.title = tituloOriginalAba;
            }
            tituloOriginalAba = null;
        }
    }

    function aoMudarVisibilidadeAba() {
        if (!document.hidden) {
            restaurarTituloAba();
        }
    }

    function alertarTituloAba() {
        if (tituloOriginalAba === null && document.title !== TITULO_ALERTA_ABA) {
            tituloOriginalAba = document.title;
        }
        if (tituloAlertaTimeout !== null) {
            clearTimeout(tituloAlertaTimeout);
            tituloAlertaTimeout = null;
        }
        document.title = TITULO_ALERTA_ABA;

        window.removeEventListener('pointerdown', restaurarTituloAba, true);
        window.removeEventListener('keydown', restaurarTituloAba, true);
        window.removeEventListener('focus', restaurarTituloAba);
        document.removeEventListener('visibilitychange', aoMudarVisibilidadeAba);

        window.addEventListener('pointerdown', restaurarTituloAba, true);
        window.addEventListener('keydown', restaurarTituloAba, true);
        window.addEventListener('focus', restaurarTituloAba);
        document.addEventListener('visibilitychange', aoMudarVisibilidadeAba);

        tituloAlertaTimeout = setTimeout(restaurarTituloAba, 5000);
    }

    function exibirToastPomo(tipo, mensagem) {
        if (pomoToastTimeout !== null) {
            clearTimeout(pomoToastTimeout);
            pomoToastTimeout = null;
        }
        pomoToast.classList.remove('visivel', 'tec-toast-foco', 'tec-toast-pausa');
        void pomoToast.offsetWidth;
        pomoToast.textContent = mensagem;
        pomoToast.classList.add('visivel', tipo === 'foco' ? 'tec-toast-foco' : 'tec-toast-pausa');

        pomoToastTimeout = setTimeout(() => {
            pomoToast.classList.remove('visivel', 'tec-toast-foco', 'tec-toast-pausa');
            pomoToastTimeout = null;
        }, 4000);
    }

    function dispararEfeitoFimCiclo(tipo, mensagem) {
        if (pomoPulsoTimeout !== null) {
            clearTimeout(pomoPulsoTimeout);
            pomoPulsoTimeout = null;
        }
        painel.classList.remove('tec-alerta-foco', 'tec-alerta-pausa');
        pomoDisplayCard.classList.remove('tec-pomo-pulso-foco', 'tec-pomo-pulso-pausa');
        void painel.offsetWidth;

        const classePainel = tipo === 'foco' ? 'tec-alerta-foco' : 'tec-alerta-pausa';
        const classeCard = tipo === 'foco' ? 'tec-pomo-pulso-foco' : 'tec-pomo-pulso-pausa';
        painel.classList.add(classePainel);
        pomoDisplayCard.classList.add(classeCard);

        pomoPulsoTimeout = setTimeout(() => {
            painel.classList.remove('tec-alerta-foco', 'tec-alerta-pausa');
            pomoDisplayCard.classList.remove('tec-pomo-pulso-foco', 'tec-pomo-pulso-pausa');
            pomoPulsoTimeout = null;
        }, 3000);

        exibirToastPomo(tipo, mensagem);
        alertarTituloAba();
    }

    function duracaoModoAtual() {
        if (pomoModo === 'foco') return config.pomoFoco * 60;
        if (pomoModo === 'curta') return config.pomoCurta * 60;
        return config.pomoLonga * 60;
    }

    function atualizarDisplayPomo() {
        const txt = formatarMMSS(pomoSegundos);
        displayPomo.textContent = txt;
        pomoMiniBadge.textContent = `🍅 ${txt}`;
        pomoMiniBadge.style.display = (pomoRodando && telaAtual === 'stats') ? 'inline-block' : 'none';
    }

    function pausarPomo() {
        cancelarAutoStartPomo();
        pomoRodando = false;
        clearInterval(pomoInterval);
        pomoInterval = null;
        btnPomoStart.textContent = 'Iniciar';
        atualizarDisplayPomo();
    }

    function selecionarModoPomo(modo) {
        if (!MODOS_POMO_VALIDOS.has(modo)) return;
        pausarPomo();
        pomoModo = modo;
        pomoSegundos = duracaoModoAtual();
        btnsPomoModo.forEach(b => b.classList.toggle('ativo', b.dataset.modo === modo));
        atualizarDisplayPomo();
    }

    function concluirCicloPomo() {
        const modoConcluido = pomoModo;
        pausarPomo();
        tocarAlertaSonoro();

        let proximoModo;
        let tipoEfeito;
        let mensagemToast;

        if (modoConcluido === 'foco') {
            const totalHoje = incrementarPomoHoje();
            spanPomoHoje.textContent = String(totalHoje);
            const intervaloLonga = config.pomoIntervaloLonga > 0 ? config.pomoIntervaloLonga : 4;
            const ehPausaLonga = totalHoje % intervaloLonga === 0;
            proximoModo = ehPausaLonga ? 'longa' : 'curta';
            tipoEfeito = 'foco';
            mensagemToast = ehPausaLonga
                ? '🎉 Foco concluído! Hora da pausa longa.'
                : '🎉 Foco concluído! Hora da pausa.';
        } else {
            proximoModo = 'foco';
            tipoEfeito = 'pausa';
            mensagemToast = '⚡ Pausa encerrada! Hora de focar.';
        }

        dispararEfeitoFimCiclo(tipoEfeito, mensagemToast);
        selecionarModoPomo(proximoModo);

        if (config.pomoAutoStart) {
            pomoAutoStartTimeout = setTimeout(() => {
                pomoAutoStartTimeout = null;
                if (config.pomoAutoStart && !pomoRodando) {
                    iniciarPomo();
                }
            }, 2000);
        }
    }

    function iniciarPomo() {
        cancelarAutoStartPomo();
        if (pomoRodando) return;
        if (pomoSegundos <= 0) {
            pomoSegundos = duracaoModoAtual();
        }
        pomoRodando = true;
        btnPomoStart.textContent = 'Pausar';
        atualizarDisplayPomo();

        pomoInterval = setInterval(() => {
            pomoSegundos--;
            atualizarDisplayPomo();

            if (pomoSegundos <= 0) {
                concluirCicloPomo();
            }
        }, 1000);
    }

    btnsPomoModo.forEach(btn => {
        btn.addEventListener('click', () => selecionarModoPomo(btn.dataset.modo));
    });

    btnPomoStart.addEventListener('click', () => {
        if (pomoRodando) {
            pausarPomo();
            return;
        }
        iniciarPomo();
    });

    btnPomoReset.addEventListener('click', () => {
        pausarPomo();
        pomoSegundos = duracaoModoAtual();
        atualizarDisplayPomo();
    });

    displayPomo.addEventListener('click', () => {
        if (pomoRodando) return;
        cancelarAutoStartPomo();
        const atualMin = Math.round(duracaoModoAtual() / 60);
        const novo = prompt(`Minutos para o modo "${pomoModo}" (${POMO_MIN} a ${POMO_MAX}):`, String(atualMin));
        if (novo === null) return;
        const val = parseInteiroEstrito(novo, POMO_MIN, POMO_MAX);
        if (val !== null) {
            if (pomoModo === 'foco') config.pomoFoco = val;
            else if (pomoModo === 'curta') config.pomoCurta = val;
            else config.pomoLonga = val;
            salvarConfig(config);
            pomoSegundos = val * 60;
            atualizarDisplayPomo();
        }
    });

    spanPomoHoje.textContent = carregarPomoHoje();
    atualizarDisplayPomo();

    // Posição e trava
    let estadoPos = carregarPosicao();

    function aplicarEstadoTrava() {
        if (estadoPos.travado) {
            header.classList.add('travado');
            btnTrava.textContent = '🔒';
            btnTrava.title = 'Posição travada (clique para liberar)';
        } else {
            header.classList.remove('travado');
            btnTrava.textContent = '🔓';
            btnTrava.title = 'Modo flutuante livre (clique para travar)';
        }
    }

    if (estadoPos.left !== null && estadoPos.top !== null) {
        const maxLeft = Math.max(0, window.innerWidth - 290);
        const maxTop = Math.max(0, window.innerHeight - 60);
        painel.style.left = Math.min(Math.max(0, estadoPos.left), maxLeft) + 'px';
        painel.style.top = Math.min(Math.max(0, estadoPos.top), maxTop) + 'px';
        painel.style.right = 'auto';
        painel.style.bottom = 'auto';
    }
    aplicarEstadoTrava();

    // Drag & Drop
    let arrastando = false;
    let offsetX = 0;
    let offsetY = 0;

    header.addEventListener('mousedown', (e) => {
        if (estadoPos.travado || !(e.target instanceof Element) || e.target.closest('button')) return;
        arrastando = true;
        painel.classList.add('arrastando');
        const rect = painel.getBoundingClientRect();
        offsetX = e.clientX - rect.left;
        offsetY = e.clientY - rect.top;
        painel.style.left = rect.left + 'px';
        painel.style.top = rect.top + 'px';
        painel.style.right = 'auto';
        painel.style.bottom = 'auto';
        e.preventDefault();
    });

    function encerrarArraste() {
        if (!arrastando) return;
        arrastando = false;
        painel.classList.remove('arrastando');
        const left = parseInt(painel.style.left, 10);
        const top = parseInt(painel.style.top, 10);
        if (Number.isFinite(left) && Number.isFinite(top)) {
            estadoPos.left = left;
            estadoPos.top = top;
            salvarPosicao(estadoPos);
        }
    }

    document.addEventListener('mousemove', (e) => {
        if (!arrastando) return;
        const maxLeft = Math.max(0, window.innerWidth - painel.offsetWidth);
        const maxTop = Math.max(0, window.innerHeight - painel.offsetHeight);
        const novoLeft = Math.min(Math.max(0, e.clientX - offsetX), maxLeft);
        const novoTop = Math.min(Math.max(0, e.clientY - offsetY), maxTop);
        painel.style.left = novoLeft + 'px';
        painel.style.top = novoTop + 'px';
    });

    document.addEventListener('mouseup', encerrarArraste);
    window.addEventListener('blur', encerrarArraste);

    btnTrava.addEventListener('click', () => {
        estadoPos.travado = !estadoPos.travado;
        aplicarEstadoTrava();
        salvarPosicao(estadoPos);
    });

    // Modo Líquido toggle
    function aplicarModoLiquidoUI() {
        pillLiquido.textContent = config.modoLiquido ? 'ON' : 'OFF';
        pillLiquido.classList.toggle('on', config.modoLiquido);
        boxLiquido.classList.toggle('visivel', config.modoLiquido);
        labelPerc.textContent = config.modoLiquido ? 'Líq.:' : 'Aprov.:';
    }
    aplicarModoLiquidoUI();

    btnLiquido.addEventListener('click', () => {
        config.modoLiquido = !config.modoLiquido;
        salvarConfig(config);
        aplicarModoLiquidoUI();
        atualizarContagem();
    });

    // Atualização principal dos dados
    function atualizarContagem() {
        const registros = carregarRegistros();
        const inicioDia = dataSelecionada.getTime();
        const fimDia = inicioDia + 86399999;

        labelData.textContent = formatarDataLabel(dataSelecionada);
        btnDataProx.disabled = ehHoje(dataSelecionada);

        // Meta diária
        const registrosDia = registros.filter(item => item.ts >= inicioDia && item.ts <= fimDia);
        const totalDia = registrosDia.length;
        const meta = config.meta > 0 ? config.meta : 50;
        const metaAtingida = totalDia >= meta;
        const percMeta = metaAtingida ? 100 : Math.min(99, Math.floor((totalDia / meta) * 100));

        spanMetaEditar.textContent = `${totalDia}/${meta} ✏️`;
        spanMetaPerc.textContent = metaAtingida ? '✓ 100%' : `${percMeta}%`;
        spanMetaPerc.title = metaAtingida ? 'Meta batida! 🎉' : `Progresso da meta diária (${percMeta}%)`;
        spanMetaPerc.classList.toggle('concluida', metaAtingida);
        barraMeta.style.width = `${percMeta}%`;
        barraMeta.classList.toggle('concluida', metaAtingida);
        divMetaStatus.classList.toggle('visivel', metaAtingida);

        atualizarEstadoFiltrosRapidos();

        // Filtro por horário
        const [hIni, mIni] = parseHorario(inputIni.value, 0, 0);
        const [hFim, mFim] = parseHorario(inputFim.value, 23, 59);

        const tsIni = inicioDia + (hIni * 3600000) + (mIni * 60000);
        const tsFim = inicioDia + (hFim * 3600000) + (mFim * 60000) + 59999;

        const filtrados = registros.filter(item => item.ts >= tsIni && item.ts <= tsFim);
        const acertos = filtrados.filter(item => item.status === 'acerto').length;
        const erros = filtrados.filter(item => item.status === 'erro').length;
        const total = filtrados.length;
        const liquidos = acertos - erros;

        const perc = total > 0
            ? Math.round(((config.modoLiquido ? liquidos : acertos) / total) * 100)
            : 0;

        spanTotal.textContent = String(total);
        spanAcertos.textContent = String(acertos);
        spanErros.textContent = String(erros);
        spanPerc.textContent = `${perc}%`;
        spanLiquido.textContent = liquidos > 0 ? `+${liquidos}` : `${liquidos}`;

        // Agrupamento por matéria (Map previne colisões com Object.prototype)
        const porMateria = new Map();
        filtrados.forEach(item => {
            const mat = sanitizarMateria(item.materia);
            let dadosMat = porMateria.get(mat);
            if (!dadosMat) {
                dadosMat = { total: 0, acertos: 0, erros: 0 };
                porMateria.set(mat, dadosMat);
            }
            dadosMat.total++;
            if (item.status === 'acerto') dadosMat.acertos++;
            if (item.status === 'erro') dadosMat.erros++;
        });

        const materiasOrdenadas = Array.from(porMateria.entries()).sort((a, b) => b[1].total - a[1].total);
        spanMateriasQtd.textContent = String(materiasOrdenadas.length);

        if (materiasOrdenadas.length === 0) {
            const vazio = criarElemento('div', {
                style: { padding: '6px 0', color: 'var(--tec-muted)', textAlign: 'center' },
                text: 'Nenhuma questão no período'
            });
            listaMaterias.replaceChildren(vazio);
        } else {
            const fragmento = document.createDocumentFragment();
            materiasOrdenadas.forEach(([nome, dados]) => {
                const liqMat = dados.acertos - dados.erros;
                const p = Math.round(((config.modoLiquido ? liqMat : dados.acertos) / dados.total) * 100);
                const resumoNum = config.modoLiquido ? `${liqMat} líq.` : `${dados.acertos}/${dados.total}`;

                const itemEl = criarElemento('div', { className: 'tec-materia-item', title: nome }, [
                    criarElemento('span', { className: 'tec-materia-nome', text: nome }),
                    criarElemento('span', { className: 'tec-materia-stats', text: `${resumoNum} (${p}%)` })
                ]);
                fragmento.appendChild(itemEl);
            });
            listaMaterias.replaceChildren(fragmento);
        }
    }

    // Navegação de data
    btnDataAnt.addEventListener('click', () => {
        dataSelecionada.setDate(dataSelecionada.getDate() - 1);
        atualizarContagem();
    });

    btnDataProx.addEventListener('click', () => {
        if (!ehHoje(dataSelecionada)) {
            dataSelecionada.setDate(dataSelecionada.getDate() + 1);
            atualizarContagem();
        }
    });

    labelData.addEventListener('click', () => {
        dataSelecionada = new Date();
        dataSelecionada.setHours(0, 0, 0, 0);
        atualizarContagem();
    });

    // Editar meta diária
    spanMetaEditar.addEventListener('click', () => {
        const novaMeta = prompt(`Qual a sua meta diária de questões? (${META_MIN} a ${META_MAX})`, String(config.meta));
        if (novaMeta === null) return;
        const valor = parseInteiroEstrito(novaMeta, META_MIN, META_MAX);
        if (valor !== null) {
            config.meta = valor;
            salvarConfig(config);
            atualizarContagem();
        }
    });

    // Expandir/recolher matérias
    btnMateriasToggle.addEventListener('click', () => {
        const aberto = listaMaterias.style.display === 'block';
        listaMaterias.style.display = aberto ? 'none' : 'block';
        setaMaterias.textContent = aberto ? '▾' : '▴';
    });

    function estaEmFormularioSensivel(el) {
        if (!(el instanceof Element)) return false;
        if (el.tagName === 'INPUT' && (el.type || '').toLowerCase() === 'password') {
            return true;
        }
        const form = el.closest('form');
        if (form && form.querySelector('input[type="password"]')) {
            return true;
        }
        return false;
    }

    function ehCampoEditavelOuTexto(el) {
        if (!(el instanceof Element)) return false;
        if (el.isContentEditable || el.closest('[contenteditable="true"], [contenteditable=""]')) {
            return true;
        }
        const tag = el.tagName;
        if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
        if (tag === 'INPUT') {
            const tipo = (el.type || 'text').toLowerCase();
            const tiposNaoTexto = new Set(['radio', 'checkbox', 'button', 'submit', 'reset']);
            return !tiposNaoTexto.has(tipo);
        }
        return false;
    }

    // Captura de resposta (clique e Enter)
    document.addEventListener('click', function(e) {
        if (!e.isTrusted || !(e.target instanceof Element)) return;
        if (painel.contains(e.target) || estaEmFormularioSensivel(e.target)) return;

        const btn = e.target.closest('button, a, input[type="button"], input[type="submit"], [role="button"], .btn');
        if (!btn || painel.contains(btn) || estaEmFormularioSensivel(btn)) return;

        const texto = (btn.innerText || btn.value || '').trim().toLowerCase();
        if (texto.includes('responder') || texto.includes('resolver')) {
            processarResposta();
        }
    }, true);

    document.addEventListener('keydown', function(e) {
        if (!e.isTrusted || e.isComposing) return;
        if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;

        const alvo = e.target instanceof Element ? e.target : document.activeElement;
        if (alvo instanceof Element) {
            if (painel.contains(alvo) || estaEmFormularioSensivel(alvo) || ehCampoEditavelOuTexto(alvo)) {
                return;
            }
        }

        const btnResponder = Array.from(document.querySelectorAll('button, [role="button"], .btn')).find(b => {
            if (painel.contains(b) || estaEmFormularioSensivel(b)) return false;
            const texto = (b.innerText || b.value || '').trim().toLowerCase();
            return (texto.includes('responder') || texto.includes('resolver')) && b.offsetParent !== null;
        });
        if (btnResponder) {
            processarResposta();
        }
    }, true);

    function aoAlterarHorarioManual() {
        filtroRapidoAtivo = (inputIni.value === '00:00' && inputFim.value === '23:59') ? 'dia' : 'personalizado';
        atualizarContagem();
    }

    inputIni.addEventListener('change', aoAlterarHorarioManual);
    inputFim.addEventListener('change', aoAlterarHorarioManual);

    btnDiaTodo.addEventListener('click', () => {
        filtroRapidoAtivo = 'dia';
        inputIni.value = '00:00';
        inputFim.value = '23:59';
        atualizarContagem();
    });

    btnAgora.addEventListener('click', () => {
        dataSelecionada = new Date();
        dataSelecionada.setHours(0, 0, 0, 0);
        filtroRapidoAtivo = 'hora';
        inputIni.value = formatarHoraAtual(-1);
        inputFim.value = formatarHoraAtual(0);
        atualizarContagem();
    });

    btnLimpar.addEventListener('click', () => {
        const label = formatarDataLabel(dataSelecionada);
        if (confirm(`Deseja apagar os registros apenas de ${label}?`)) {
            const inicioDia = dataSelecionada.getTime();
            const fimDia = inicioDia + 86399999;
            const restantes = carregarRegistros().filter(item => item.ts < inicioDia || item.ts > fimDia);
            salvarStorageJSON(STORAGE_KEY, restantes);
            atualizarContagem();
        }
    });

    btnMin.addEventListener('click', () => {
        if (corpo.style.display === 'none') {
            corpo.style.display = 'block';
            btnMin.textContent = '—';
        } else {
            corpo.style.display = 'none';
            btnMin.textContent = '+';
        }
    });

    atualizarContagem();
})();
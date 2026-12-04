import type { SandboxLanguage } from "@/lib/supabase/database.types";

export const SANDBOX_EXECUTION_TIMEOUT_MS = 4000;
export const SANDBOX_MAX_CONSOLE_MESSAGES = 60;
export const SANDBOX_MAX_CONSOLE_TEXT_LENGTH = 1000;
export const SANDBOX_MAX_OUTPUT_BYTES = 16 * 1024;

function escapeClosingTag(source: string, tagName: string): string {
  const pattern = new RegExp(`</(${tagName})`, "gi");
  return source.replace(pattern, "<\\/$1");
}

function buildConsoleBridgeScript(runId: string): string {
  const serializedRunId = JSON.stringify(runId);

  return `<script>
(function() {
  var RUN_ID = ${serializedRunId};
  var MAX_TEXT = ${SANDBOX_MAX_CONSOLE_TEXT_LENGTH};
  var MAX_COUNT = ${SANDBOX_MAX_CONSOLE_MESSAGES};
  var MAX_BYTES = ${SANDBOX_MAX_OUTPUT_BYTES};
  var sentCount = 0;
  var sentBytes = 0;
  var byteCapNotified = false;
  var readySent = false;

  function formatArg(value) {
    if (typeof value === "string") return value;
    if (value instanceof Error) return value.name + ": " + value.message;
    try {
      return JSON.stringify(value);
    } catch (_) {
      return String(value);
    }
  }

  function postToParent(payload) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(payload, "*");
      }
    } catch (_) {
      // Silencia falha de postMessage em ambientes restritos
    }
  }

  function sendLog(level, args) {
    if (sentCount >= MAX_COUNT) {
      if (sentCount === MAX_COUNT) {
        sentCount += 1;
        postToParent({
          source: "codit-sandbox",
          runId: RUN_ID,
          type: "log",
          level: "warn",
          text: "Limite de mensagens de console atingido (" + MAX_COUNT + ")."
        });
      }
      return;
    }
    sentCount += 1;
    var parts = [];
    for (var i = 0; i < args.length; i += 1) {
      parts.push(formatArg(args[i]));
    }
    var rawText = parts.join(" ");
    var truncated = rawText.length > MAX_TEXT ? rawText.slice(0, MAX_TEXT) + "..." : rawText;
    if (sentBytes + truncated.length > MAX_BYTES) {
      if (!byteCapNotified) {
        byteCapNotified = true;
        postToParent({
          source: "codit-sandbox",
          runId: RUN_ID,
          type: "log",
          level: "warn",
          text: "Saída truncada no limite de 16 KB."
        });
      }
      return;
    }
    sentBytes += truncated.length;
    postToParent({
      source: "codit-sandbox",
      runId: RUN_ID,
      type: "log",
      level: level,
      text: truncated
    });
  }

  function sendReady() {
    postToParent({
      source: "codit-sandbox",
      runId: RUN_ID,
      type: "ready"
    });
  }

  window.addEventListener("message", function(event) {
    var payload = event && event.data;
    if (
      payload &&
      payload.source === "codit-sandbox-host" &&
      payload.type === "ping" &&
      payload.runId === RUN_ID
    ) {
      sendReady();
    }
  });

  var originalConsole = window.console || {};
  ["log", "info", "warn", "error"].forEach(function(level) {
    var original = originalConsole[level];
    originalConsole[level] = function() {
      sendLog(level, arguments);
      if (typeof original === "function") {
        try {
          original.apply(originalConsole, arguments);
        } catch (_) {}
      }
    };
  });

  window.addEventListener("error", function(event) {
    var msg = event && event.message ? event.message : "Erro de execução no código.";
    sendLog("error", [msg]);
  });

  window.addEventListener("unhandledrejection", function(event) {
    var reason = event && event.reason ? formatArg(event.reason) : "Promise rejeitada sem tratamento.";
    sendLog("error", [reason]);
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", sendReady);
  } else {
    sendReady();
  }
  window.addEventListener("load", sendReady);
  setTimeout(sendReady, 40);
})();
</script>`;
}

const SANDBOX_CSP_META =
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: https: blob:; font-src data: https:;" />';

function injectHeadPayload(html: string, headPayload: string): string {
  const withoutDoctype = html.trimStart().replace(/^<!doctype[^>]*>\s*/i, "");

  if (/<(?:html|head|body)\b/i.test(withoutDoctype)) {
    return `<!doctype html>\n${headPayload}\n${withoutDoctype}`;
  }

  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    ${headPayload}
    <style>
      body {
        margin: 0;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
    </style>
  </head>
  <body>
    ${html}
  </body>
</html>`;
}

function isCompiledHtmlDocument(sourceCode: string): boolean {
  return /^\s*(?:<!doctype\s+html\b|<html[\s>])/i.test(sourceCode);
}

export function buildSandboxedPreviewDocument(
  language: SandboxLanguage,
  sourceCode: string,
  runId: string,
): string {
  const bridgeScript = buildConsoleBridgeScript(runId);
  const headPayload = `${SANDBOX_CSP_META}\n${bridgeScript}`;

  if (language === "css") {
    if (isCompiledHtmlDocument(sourceCode)) {
      return injectHeadPayload(sourceCode, headPayload);
    }
    const safeCss = sourceCode.replace(/<\/(style)/gi, "\\3c/$1");
    return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    ${headPayload}
    <style>${safeCss}</style>
  </head>
  <body style="margin:0;">
    <div class="codit-showcase">
      <article class="codit-card">
        <span style="display:inline-block;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;opacity:0.8;">Vitrine CSS3 · Codit</span>
        <h1 style="margin:8px 0 6px;">Pré-visualização de Estilo</h1>
        <p style="margin:0;line-height:1.5;opacity:0.9;">
          Use as classes <code>.codit-showcase</code>, <code>.codit-card</code> e <code>.codit-btn</code> ou seletores HTML padrão.
        </p>
        <button type="button" class="codit-btn" onclick="console.log('Botão CSS clicado!')">
          Botão de Exemplo
        </button>
      </article>
    </div>
  </body>
</html>`;
  }

  if (language === "javascript" || language === "typescript") {
    if (language === "javascript" && isCompiledHtmlDocument(sourceCode)) {
      return injectHeadPayload(sourceCode, headPayload);
    }
    const safeScript = escapeClosingTag(sourceCode, "script");
    const isTs = language === "typescript";
    const badgeLabel = isTs ? "TS" : "JS";
    const badgeStyle = isTs
      ? "background: rgba(49, 120, 198, 0.22); color: #93c5fd;"
      : "background: rgba(247, 223, 30, 0.16); color: #fde047;";
    return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    ${headPayload}
    <style>
      body {
        margin: 0;
        padding: 18px;
        min-height: 100vh;
        box-sizing: border-box;
        background: #0b0a16;
        color: #f4f2ff;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      }
      .banner {
        border: 1px solid #2c2752;
        background: #141228;
        border-radius: 12px;
        padding: 12px 14px;
        font-size: 12px;
        margin-bottom: 12px;
      }
      .badge {
        display: inline-block;
        padding: 2px 8px;
        border-radius: 999px;
        ${badgeStyle}
        font-weight: 700;
        margin-right: 8px;
      }
      #codit-js-lines {
        margin: 0;
        padding: 12px 14px;
        border-radius: 12px;
        background: #111022;
        border: 1px solid #231f42;
        font-size: 12px;
        line-height: 1.6;
        white-space: pre-wrap;
        word-break: break-word;
      }
    </style>
  </head>
  <body>
    <div class="banner">
      <span class="badge">${badgeLabel}</span>
      <span>Saída em tempo real no Sandbox Isolado Codit</span>
    </div>
    <pre id="codit-js-lines">Executando script...</pre>
    <script>
      (function() {
        var box = document.getElementById("codit-js-lines");
        var lines = [];
        var totalChars = 0;
        var maxChars = ${SANDBOX_MAX_OUTPUT_BYTES};
        var truncated = false;
        function appendLine(prefix, args) {
          if (truncated) return;
          var parts = [];
          for (var i = 0; i < args.length; i += 1) {
            var v = args[i];
            if (typeof v === "string") parts.push(v);
            else {
              try { parts.push(JSON.stringify(v)); } catch (_) { parts.push(String(v)); }
            }
          }
          var line = prefix + parts.join(" ");
          if (totalChars + line.length > maxChars) {
            truncated = true;
            lines.push("[aviso] Saída truncada no limite de 16 KB.");
          } else {
            totalChars += line.length + 1;
            lines.push(line);
          }
          if (box) box.textContent = lines.join("\\n");
        }
        var prevLog = console.log;
        var prevInfo = console.info;
        var prevWarn = console.warn;
        var prevError = console.error;
        console.log = function() { appendLine("> ", arguments); prevLog.apply(console, arguments); };
        console.info = function() { appendLine("[info] ", arguments); prevInfo.apply(console, arguments); };
        console.warn = function() { appendLine("[aviso] ", arguments); prevWarn.apply(console, arguments); };
        console.error = function() { appendLine("[erro] ", arguments); prevError.apply(console, arguments); };
        window.addEventListener("error", function(ev) {
          appendLine("[erro] ", [ev && ev.message ? ev.message : "Erro de execução"]);
        });
        window.addEventListener("unhandledrejection", function(ev) {
          appendLine("[erro] ", [ev && ev.reason ? String(ev.reason) : "Promise rejeitada"]);
        });
      })();
    </script>
    <script>
${safeScript}
    </script>
    <script>
      (function() {
        var box = document.getElementById("codit-js-lines");
        if (box && box.textContent === "Executando script...") {
          box.textContent = "Execução concluída sem saídas no console. Use console.log(...) para imprimir valores.";
        }
      })();
    </script>
  </body>
</html>`;
  }

  if (language === "react") {
    const safeScript = escapeClosingTag(sourceCode, "script");
    return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    ${headPayload}
    <style>
      body {
        margin: 0;
        padding: 20px;
        min-height: 100vh;
        box-sizing: border-box;
        background: #0f172a;
        color: #f8fafc;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      #codit-react-root section,
      #codit-react-root article,
      #codit-react-root main {
        max-width: 480px;
        margin: 0 auto;
        padding: 20px;
        border-radius: 14px;
        background: #1e293b;
        border: 1px solid #334155;
      }
      #codit-react-root button {
        margin-top: 10px;
        padding: 8px 14px;
        border: 0;
        border-radius: 8px;
        background: #0891b2;
        color: #ffffff;
        font-weight: 600;
        cursor: pointer;
      }
      #codit-react-root button:hover {
        background: #0e7490;
      }
      #codit-react-root input, #codit-react-root textarea {
        padding: 6px 10px;
        border-radius: 6px;
        border: 1px solid #475569;
        background: #0f172a;
        color: #f8fafc;
      }
    </style>
  </head>
  <body>
    <div id="codit-react-root"></div>
    <script>
      (function() {
        var Fragment = Symbol("Fragment");
        var rootEl = document.getElementById("codit-react-root");
        var rootComponent = null;
        var hooks = [];
        var hookIndex = 0;
        var pendingEffects = [];
        var cleanupFns = [];

        function createElement(type, props) {
          var children = [];
          for (var i = 2; i < arguments.length; i += 1) {
            var arg = arguments[i];
            if (Array.isArray(arg)) {
              for (var j = 0; j < arg.length; j += 1) children.push(arg[j]);
            } else {
              children.push(arg);
            }
          }
          return { type: type, props: props || {}, children: children };
        }

        function useState(initialValue) {
          var idx = hookIndex++;
          if (!(idx in hooks)) {
            hooks[idx] = typeof initialValue === "function" ? initialValue() : initialValue;
          }
          function setState(next) {
            var resolved = typeof next === "function" ? next(hooks[idx]) : next;
            if (!Object.is(resolved, hooks[idx])) {
              hooks[idx] = resolved;
              rerender();
            }
          }
          return [hooks[idx], setState];
        }

        function useRef(initialValue) {
          var idx = hookIndex++;
          if (!(idx in hooks)) {
            hooks[idx] = { current: initialValue };
          }
          return hooks[idx];
        }

        function depsChanged(prev, next) {
          if (!prev || !next || prev.length !== next.length) return true;
          for (var i = 0; i < prev.length; i += 1) {
            if (!Object.is(prev[i], next[i])) return true;
          }
          return false;
        }

        function useMemo(factory, deps) {
          var idx = hookIndex++;
          var prev = hooks[idx];
          if (!prev || depsChanged(prev.deps, deps)) {
            var value = factory();
            hooks[idx] = { value: value, deps: deps };
            return value;
          }
          return prev.value;
        }

        function useCallback(fn, deps) {
          return useMemo(function() { return fn; }, deps);
        }

        function useEffect(effect, deps) {
          var idx = hookIndex++;
          var prev = hooks[idx];
          if (!prev || !deps || depsChanged(prev.deps, deps)) {
            hooks[idx] = { deps: deps };
            pendingEffects.push({ idx: idx, effect: effect });
          }
        }

        function renderNode(vnode) {
          if (vnode === null || vnode === undefined || typeof vnode === "boolean") {
            return document.createTextNode("");
          }
          if (typeof vnode === "string" || typeof vnode === "number") {
            return document.createTextNode(String(vnode));
          }
          if (Array.isArray(vnode)) {
            var fragArr = document.createDocumentFragment();
            for (var a = 0; a < vnode.length; a += 1) {
              fragArr.appendChild(renderNode(vnode[a]));
            }
            return fragArr;
          }
          if (vnode.type === Fragment) {
            var frag = document.createDocumentFragment();
            for (var f = 0; f < vnode.children.length; f += 1) {
              frag.appendChild(renderNode(vnode.children[f]));
            }
            return frag;
          }
          if (typeof vnode.type === "function") {
            var nextProps = Object.assign({}, vnode.props, { children: vnode.children });
            return renderNode(vnode.type(nextProps));
          }
          var el = document.createElement(vnode.type);
          var props = vnode.props || {};
          Object.keys(props).forEach(function(key) {
            var val = props[key];
            if (key === "children" || key === "key" || val === null || val === undefined) return;
            if (key === "className") {
              el.setAttribute("class", String(val));
            } else if (key === "style" && typeof val === "object") {
              Object.assign(el.style, val);
            } else if (/^on[A-Z]/.test(key) && typeof val === "function") {
              el.addEventListener(key.slice(2).toLowerCase(), val);
            } else if (typeof val === "boolean") {
              if (val) el.setAttribute(key, "");
            } else {
              el.setAttribute(key, String(val));
            }
          });
          for (var c = 0; c < vnode.children.length; c += 1) {
            el.appendChild(renderNode(vnode.children[c]));
          }
          return el;
        }

        function rerender() {
          if (!rootComponent || !rootEl) return;
          hookIndex = 0;
          pendingEffects = [];
          try {
            var tree = rootComponent({});
            rootEl.innerHTML = "";
            rootEl.appendChild(renderNode(tree));
            var effects = pendingEffects.slice();
            for (var e = 0; e < effects.length; e += 1) {
              var item = effects[e];
              if (typeof cleanupFns[item.idx] === "function") {
                try { cleanupFns[item.idx](); } catch (_) {}
              }
              var res = item.effect();
              cleanupFns[item.idx] = typeof res === "function" ? res : null;
            }
          } catch (err) {
            console.error(err && err.message ? err.message : String(err));
          }
        }

        window.__CoditReact = {
          Fragment: Fragment,
          createElement: createElement,
          useState: useState,
          useEffect: useEffect,
          useMemo: useMemo,
          useCallback: useCallback,
          useRef: useRef,
          mount: function(Component) {
            rootComponent = Component;
            hooks = [];
            cleanupFns = [];
            rerender();
          }
        };
      })();
    </script>
    <script>
${safeScript}
    </script>
  </body>
</html>`;
  }

  return injectHeadPayload(sourceCode, headPayload);
}

export function buildSandboxTranspileErrorDocument(
  languageLabel: string,
  errorMessage: string,
  runId: string,
): string {
  const bridgeScript = buildConsoleBridgeScript(runId);
  const safeMsg = errorMessage
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const serializedErr = JSON.stringify(errorMessage);

  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    ${SANDBOX_CSP_META}
    ${bridgeScript}
    <style>
      body {
        margin: 0;
        padding: 18px;
        min-height: 100vh;
        box-sizing: border-box;
        background: #0b0a16;
        color: #fca5a5;
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 12px;
      }
      .err-box {
        border: 1px solid rgba(248, 113, 113, 0.4);
        background: rgba(248, 113, 113, 0.08);
        border-radius: 10px;
        padding: 12px 14px;
        white-space: pre-wrap;
        word-break: break-word;
      }
    </style>
  </head>
  <body>
    <div class="err-box">Erro ao transpilar ${languageLabel}: ${safeMsg}</div>
    <script>console.error(${serializedErr});</script>
  </body>
</html>`;
}

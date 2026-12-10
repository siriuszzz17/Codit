/**
 * Codit — Dedicated Pyodide Web Worker (RN-202)
 * Carrega Pyodide sob demanda (nunca na main thread), captura stdout/stderr
 * com limite de 16 KB e suporta modo sandbox ("exec") e asserts de lição ("run").
 */

var PYODIDE_CDN_BASE = "https://cdn.jsdelivr.net/pyodide/v0.27.4/full/";
var MAX_OUTPUT_BYTES = 16 * 1024;
var LESSON_RUNNER_SOURCE = "codit-lesson-runner";
var SANDBOX_RUNNER_SOURCE = "codit-pyodide-sandbox";

// Bloqueia acesso a CacheStorage e IndexedDB da origem antes de executar código Python.
["caches", "indexedDB"].forEach(function (apiName) {
  try {
    Object.defineProperty(self, apiName, {
      value: undefined,
      writable: false,
      configurable: false,
    });
  } catch {
    // noop
  }
});

var pyodideInstance = null;

function postProgress(runId, stage, percent, label) {
  self.postMessage({
    type: "progress",
    runId: runId,
    stage: stage,
    percent: percent,
    label: label,
  });
}

function truncateUtf8(text, maxBytes) {
  var value = typeof text === "string" ? text : "";
  if (typeof TextEncoder !== "undefined") {
    var encoder = new TextEncoder();
    var bytes = encoder.encode(value);
    if (bytes.byteLength <= maxBytes) {
      return { text: value, truncated: false };
    }
    var decoder = new TextDecoder("utf-8", { fatal: false });
    return {
      text: decoder.decode(bytes.slice(0, maxBytes)),
      truncated: true,
    };
  }
  if (value.length <= maxBytes) {
    return { text: value, truncated: false };
  }
  return { text: value.slice(0, maxBytes), truncated: true };
}

// Só aceita a cópia própria da mesma versão (build web) além do CDN fixo.
var PYODIDE_SELF_HOSTED_BASE_PATTERN = /^https?:\/\/[^/?#]+\/pyodide\/v0\.27\.4\/full\/$/;

async function loadPyodideFrom(runId, base) {
  postProgress(runId, "downloading", 25, "Baixando runtime Python (Pyodide)...");
  importScripts(base + "pyodide.js");
  postProgress(runId, "initializing", 65, "Inicializando interpretador Python (WASM)...");
  return await loadPyodide({ indexURL: base });
}

function isAllowedPyodideBase(base) {
  return (
    typeof base === "string" &&
    (base === PYODIDE_CDN_BASE || PYODIDE_SELF_HOSTED_BASE_PATTERN.test(base))
  );
}

var ASSET_TYPES = {
  "pyodide.asm.wasm": "application/wasm",
  "python_stdlib.zip": "application/zip",
  "pyodide-lock.json": "application/json",
};

/**
 * Boot a partir dos bytes que o app já baixou (e guardou no cache dele): sem
 * rede. `pyodide.js` e `pyodide.asm.js` entram por blob; wasm, stdlib e lock
 * são servidos por um `fetch` interceptado só durante o boot.
 */
async function loadPyodideFromAssets(runId, assets) {
  var base = assets.base;
  var files = assets.files;
  if (!isAllowedPyodideBase(base) || !files || typeof files !== "object") {
    throw new Error("Pacote do Pyodide inválido.");
  }
  postProgress(runId, "initializing", 65, "Inicializando interpretador Python (WASM)...");
  var blobUrls = [];
  function scriptUrl(name) {
    var url = URL.createObjectURL(new Blob([files[name]], { type: "text/javascript" }));
    blobUrls.push(url);
    return url;
  }
  var originalFetch = self.fetch;
  try {
    if (typeof loadPyodide !== "function") {
      importScripts(scriptUrl("pyodide.js"));
    }
    if (typeof _createPyodideModule !== "function") {
      importScripts(scriptUrl("pyodide.asm.js"));
    }
    self.fetch = function (input, init) {
      // O Pyodide passa um objeto URL; aceita também string e Request.
      var url =
        typeof input === "string" ? input : input && (input.url || input.href);
      if (typeof url === "string" && url.indexOf(base) === 0) {
        var name = url.slice(base.length);
        if (ASSET_TYPES[name] && files[name]) {
          return Promise.resolve(
            new Response(files[name], { status: 200, headers: { "Content-Type": ASSET_TYPES[name] } }),
          );
        }
      }
      return originalFetch.call(self, input, init);
    };
    return await loadPyodide({ indexURL: base });
  } finally {
    // Pacotes extras e o código do aluno usam o `fetch` original.
    self.fetch = originalFetch;
    blobUrls.forEach(function (url) {
      URL.revokeObjectURL(url);
    });
  }
}

async function bootPyodide(runId, requestedBase, assets) {
  if (assets && typeof assets === "object") {
    try {
      return await loadPyodideFromAssets(runId, assets);
    } catch {
      // Cai para a rede, como antes.
    }
  }
  var base = isAllowedPyodideBase(requestedBase) ? requestedBase : PYODIDE_CDN_BASE;
  try {
    return await loadPyodideFrom(runId, base);
  } catch (error) {
    if (base === PYODIDE_CDN_BASE) {
      throw error;
    }
    return await loadPyodideFrom(runId, PYODIDE_CDN_BASE);
  }
}

// Um carregamento só: o aquecimento e a primeira execução esperam o mesmo boot.
var pyodidePromise = null;

function ensurePyodide(runId, requestedBase, assets) {
  if (pyodideInstance) {
    return Promise.resolve(pyodideInstance);
  }
  if (!pyodidePromise) {
    pyodidePromise = bootPyodide(runId, requestedBase, assets).then(
      function (instance) {
        pyodideInstance = instance;
        postProgress(runId, "ready", 100, "Python pronto.");
        return instance;
      },
      function (error) {
        pyodidePromise = null;
        throw error;
      },
    );
  }
  return pyodidePromise;
}

async function handleWarmMessage(msg) {
  try {
    await ensurePyodide(msg.runId, msg.cdnBase, msg.assets);
  } catch (err) {
    postProgress(
      msg.runId,
      "error",
      0,
      err && err.message ? String(err.message) : "Falha ao preparar o Python.",
    );
  }
}

async function handleExecMessage(msg) {
  var runId = msg.runId;
  var code = typeof msg.code === "string" ? msg.code : "";
  var projectFiles =
    msg.files && typeof msg.files === "object" ? msg.files : null;
  var entryFile = typeof msg.entryFile === "string" ? msg.entryFile : "main.py";
  var startedAt = Date.now();

  try {
    var pyodide = await ensurePyodide(runId, msg.cdnBase);
    postProgress(runId, "running", 100, "Executando código Python...");

    pyodide.globals.set("__codit_exec_code", code);
    pyodide.globals.set(
      "__codit_project_files_json",
      projectFiles ? JSON.stringify(projectFiles) : "null",
    );
    pyodide.globals.set("__codit_entry_file", entryFile);
    pyodide.globals.set("__codit_max_bytes", MAX_OUTPUT_BYTES);

    var rawJson = await pyodide.runPythonAsync(`
import io, json, contextlib, traceback, os, sys, shutil, importlib

_project_root = "/codit_project"
if os.path.exists(_project_root):
    shutil.rmtree(_project_root, ignore_errors=True)
os.makedirs(_project_root, exist_ok=True)

_project_files = json.loads(__codit_project_files_json) if __codit_project_files_json != "null" else None
_entry_path = "<codit-sandbox>"

if isinstance(_project_files, dict) and len(_project_files) > 0:
    _loaded_modules = []
    for _rel_path, _content in _project_files.items():
        if not isinstance(_rel_path, str) or not isinstance(_content, str):
            continue
        if _rel_path.startswith("/") or ".." in _rel_path.split("/") or "\\\\" in _rel_path:
            continue
        _full_path = os.path.join(_project_root, _rel_path)
        _parent = os.path.dirname(_full_path)
        if _parent:
            os.makedirs(_parent, exist_ok=True)
        with open(_full_path, "w", encoding="utf-8") as _fp:
            _fp.write(_content)
        if _rel_path.endswith(".py"):
            _mod_name = _rel_path[:-3].replace("/", ".")
            _loaded_modules.append(_mod_name)
            _top = _mod_name.split(".")[0]
            if _top:
                _loaded_modules.append(_top)
    if _project_root not in sys.path:
        sys.path.insert(0, _project_root)
    for _m in set(_loaded_modules):
        sys.modules.pop(_m, None)
    importlib.invalidate_caches()
    os.chdir(_project_root)
    if __codit_entry_file in _project_files:
        _entry_path = os.path.join(_project_root, __codit_entry_file)

class _CappedIO(io.StringIO):
    def __init__(self, max_bytes):
        super().__init__()
        self._max_bytes = max_bytes
        self._bytes = 0
        self.truncated = False

    def write(self, s):
        if not isinstance(s, str):
            s = str(s)
        encoded = s.encode("utf-8", errors="replace")
        remaining = self._max_bytes - self._bytes
        if remaining <= 0:
            self.truncated = True
            return len(s)
        if len(encoded) > remaining:
            self.truncated = True
            chunk = encoded[:remaining].decode("utf-8", errors="ignore")
            self._bytes = self._max_bytes
            super().write(chunk)
            return len(s)
        self._bytes += len(encoded)
        return super().write(s)

_stdout = _CappedIO(int(__codit_max_bytes))
_stderr = _CappedIO(int(__codit_max_bytes))
_ns = {"__name__": "__main__", "__file__": _entry_path}
_runtime_error = None

try:
    with contextlib.redirect_stdout(_stdout), contextlib.redirect_stderr(_stderr):
        exec(compile(__codit_exec_code, _entry_path, "exec"), _ns)
except Exception as exc:
    _runtime_error = f"{type(exc).__name__}: {exc}"
    _stderr.write(traceback.format_exc())

json.dumps({
    "stdout": _stdout.getvalue(),
    "stderr": _stderr.getvalue(),
    "truncated": bool(_stdout.truncated or _stderr.truncated),
    "runtimeError": _runtime_error,
})
`);

    var parsed = JSON.parse(rawJson);
    var outCap = truncateUtf8(parsed.stdout || "", MAX_OUTPUT_BYTES);
    var errCap = truncateUtf8(parsed.stderr || "", MAX_OUTPUT_BYTES);

    self.postMessage({
      source: SANDBOX_RUNNER_SOURCE,
      runId: runId,
      stdout: outCap.text,
      stderr: errCap.text,
      truncated: Boolean(parsed.truncated || outCap.truncated || errCap.truncated),
      executionMs: Math.max(1, Date.now() - startedAt),
      timedOut: false,
      runtimeError: parsed.runtimeError || null,
    });
  } catch (err) {
    var message =
      err && err.message
        ? String(err.message)
        : "Falha ao executar código Python no Pyodide.";
    postProgress(runId, "error", 0, message);
    self.postMessage({
      source: SANDBOX_RUNNER_SOURCE,
      runId: runId,
      stdout: "",
      stderr: message,
      truncated: false,
      executionMs: Math.max(1, Date.now() - startedAt),
      timedOut: false,
      runtimeError: message,
    });
  }
}

async function handleLessonRunMessage(msg) {
  var runId = msg.runId;
  var userCode = typeof msg.userCode === "string" ? msg.userCode : "";
  var testCases = Array.isArray(msg.testCases) ? msg.testCases : [];
  var startedAt = Date.now();

  try {
    var pyodide = await ensurePyodide(runId, msg.cdnBase);
    postProgress(runId, "running", 100, "Executando testes em Python...");

    pyodide.globals.set("__codit_user_code", userCode);
    pyodide.globals.set("__codit_cases_json", JSON.stringify(testCases));
    pyodide.globals.set("__codit_max_bytes", MAX_OUTPUT_BYTES);

    var rawJson = await pyodide.runPythonAsync(`
import io, json, contextlib

class _CappedIO(io.StringIO):
    def __init__(self, max_bytes):
        super().__init__()
        self._max_bytes = max_bytes
        self._bytes = 0
        self.truncated = False

    def write(self, s):
        if not isinstance(s, str):
            s = str(s)
        encoded = s.encode("utf-8", errors="replace")
        remaining = self._max_bytes - self._bytes
        if remaining <= 0:
            self.truncated = True
            return len(s)
        if len(encoded) > remaining:
            self.truncated = True
            chunk = encoded[:remaining].decode("utf-8", errors="ignore")
            self._bytes = self._max_bytes
            super().write(chunk)
            return len(s)
        self._bytes += len(encoded)
        return super().write(s)

_stdout = _CappedIO(int(__codit_max_bytes))
_stderr = _CappedIO(int(__codit_max_bytes))
_ns = {}
_runtime_error = None
_results = []
_cases = json.loads(__codit_cases_json)

try:
    with contextlib.redirect_stdout(_stdout), contextlib.redirect_stderr(_stderr):
        exec(compile(__codit_user_code, "<codit-lesson>", "exec"), _ns)
except Exception as exc:
    _runtime_error = f"{type(exc).__name__}: {exc}"

for _tc in _cases:
    if _runtime_error is not None:
        _results.append({
            "id": _tc["id"],
            "label": _tc["label"],
            "expression": _tc["expression"],
            "passed": False,
            "expectedFormatted": json.dumps(_tc.get("expected")),
            "actualFormatted": "erro",
            "errorMessage": _runtime_error,
        })
        continue
    try:
        with contextlib.redirect_stdout(_stdout), contextlib.redirect_stderr(_stderr):
            _actual = eval(_tc["expression"], _ns)
        _expected = _tc.get("expected")
        if (
            isinstance(_actual, (int, float))
            and not isinstance(_actual, bool)
            and isinstance(_expected, (int, float))
            and not isinstance(_expected, bool)
        ):
            _passed = abs(float(_actual) - float(_expected)) <= 1e-9
        else:
            _passed = _actual == _expected
        _results.append({
            "id": _tc["id"],
            "label": _tc["label"],
            "expression": _tc["expression"],
            "passed": bool(_passed),
            "expectedFormatted": json.dumps(_expected),
            "actualFormatted": json.dumps(_actual, default=str),
        })
    except Exception as exc:
        _results.append({
            "id": _tc["id"],
            "label": _tc["label"],
            "expression": _tc["expression"],
            "passed": False,
            "expectedFormatted": json.dumps(_tc.get("expected")),
            "actualFormatted": "erro",
            "errorMessage": f"{type(exc).__name__}: {exc}",
        })

_combined = _stdout.getvalue() + _stderr.getvalue()
_logs = [line for line in _combined.splitlines() if line][:40]
if _stdout.truncated or _stderr.truncated:
    _logs.append("[aviso] Saída truncada no limite de 16 KB.")

json.dumps({
    "results": _results,
    "runtimeError": _runtime_error,
    "consoleLines": _logs,
})
`);

    var parsed = JSON.parse(rawJson);
    self.postMessage({
      source: LESSON_RUNNER_SOURCE,
      runId: runId,
      executionMs: Math.max(1, Date.now() - startedAt),
      timedOut: false,
      runtimeError: parsed.runtimeError || null,
      consoleLines: Array.isArray(parsed.consoleLines) ? parsed.consoleLines : [],
      results: Array.isArray(parsed.results) ? parsed.results : [],
    });
  } catch (err) {
    var message =
      err && err.message
        ? String(err.message)
        : "Falha ao executar Python no Pyodide.";
    postProgress(runId, "error", 0, message);
    self.postMessage({
      source: LESSON_RUNNER_SOURCE,
      runId: runId,
      executionMs: Math.max(1, Date.now() - startedAt),
      timedOut: false,
      runtimeError: message,
      consoleLines: [],
      results: testCases.map(function (tc) {
        return {
          id: tc.id,
          label: tc.label,
          expression: tc.expression,
          passed: false,
          expectedFormatted: JSON.stringify(tc.expected),
          actualFormatted: "erro",
          errorMessage: message,
        };
      }),
    });
  }
}

var TRACE_SOURCE = "codit-pyodide-trace";
var TRACE_MAX_STEPS = 1000;

// Execução passo a passo: sys.settrace só nos frames do código do aluno.
async function handleTraceMessage(msg) {
  var runId = msg.runId;
  var code = typeof msg.code === "string" ? msg.code : "";
  var expression = typeof msg.expression === "string" ? msg.expression : "";
  var startedAt = Date.now();

  try {
    var pyodide = await ensurePyodide(runId, msg.cdnBase);
    postProgress(runId, "running", 100, "Executando passo a passo...");

    pyodide.globals.set("__codit_trace_code", code);
    pyodide.globals.set("__codit_trace_expr", expression);
    pyodide.globals.set("__codit_trace_max", TRACE_MAX_STEPS);

    var rawJson = await pyodide.runPythonAsync(`
import io, json, sys, contextlib, reprlib, types

_FILE = "<codit-trace>"
_steps = []
_out = io.StringIO()
_limit = {"hit": False}
_repr = reprlib.Repr()
_repr.maxstring = 60
_repr.maxother = 60
_repr.maxlist = 8
_repr.maxtuple = 8
_repr.maxdict = 6
_repr.maxset = 6
_repr.maxlevel = 2

class _CoditLimit(BaseException):
    pass

def _stack(frame):
    names = []
    f = frame
    while f is not None:
        if f.f_code.co_filename == _FILE:
            names.append("global" if f.f_code.co_name == "<module>" else f.f_code.co_name)
        f = f.f_back
    names.reverse()
    if not names or names[0] != "global":
        names.insert(0, "global")
    return names

def _vars(frame):
    result = {}
    for name, value in list(frame.f_locals.items()):
        if name.startswith("_") or callable(value) or isinstance(value, types.ModuleType):
            continue
        try:
            text = _repr.repr(value)
        except Exception:
            text = "?"
        result[name] = text[:140]
        if len(result) >= 20:
            break
    return result

def _tracer(frame, event, arg):
    if frame.f_code.co_filename != _FILE:
        return None
    if event == "line":
        if len(_steps) >= int(__codit_trace_max):
            _limit["hit"] = True
            raise _CoditLimit()
        _steps.append({
            "line": frame.f_lineno,
            "stack": _stack(frame),
            "vars": _vars(frame),
            "outLength": len(_out.getvalue()),
        })
    return _tracer

_ns = {"__name__": "__main__"}
_result = None
_error = None
_error_line = None

try:
    with contextlib.redirect_stdout(_out), contextlib.redirect_stderr(_out):
        _code_obj = compile(__codit_trace_code, _FILE, "exec")
        sys.settrace(_tracer)
        try:
            exec(_code_obj, _ns)
            if __codit_trace_expr.strip():
                _value = eval(compile(__codit_trace_expr.strip(), "<codit-expr>", "eval"), _ns)
                _result = _repr.repr(_value)[:140]
        finally:
            sys.settrace(None)
except _CoditLimit:
    pass
except SyntaxError as exc:
    _error = f"SyntaxError: {exc.msg}"
    _error_line = exc.lineno
except BaseException as exc:
    _error = f"{type(exc).__name__}: {exc}"
    _tb = exc.__traceback__
    while _tb is not None:
        if _tb.tb_frame.f_code.co_filename == _FILE:
            _error_line = _tb.tb_lineno
        _tb = _tb.tb_next

json.dumps({
    "steps": _steps,
    "output": _out.getvalue()[:16000],
    "result": None if (_error or _limit["hit"]) else _result,
    "error": {"message": _error[:400], "line": _error_line} if _error else None,
    "limitReached": _limit["hit"],
})
`);

    var parsed = JSON.parse(rawJson);
    parsed.source = TRACE_SOURCE;
    parsed.runId = runId;
    parsed.executionMs = Math.max(1, Date.now() - startedAt);
    self.postMessage(parsed);
  } catch (err) {
    var message =
      err && err.message ? String(err.message) : "Falha ao executar Python passo a passo.";
    postProgress(runId, "error", 0, message);
    self.postMessage({
      source: TRACE_SOURCE,
      runId: runId,
      failure: message,
      executionMs: Math.max(1, Date.now() - startedAt),
    });
  }
}

self.onmessage = function (event) {
  var msg = event && event.data;
  if (!msg || typeof msg !== "object") {
    return;
  }
  if (msg.type === "warm") {
    void handleWarmMessage(msg);
    return;
  }
  if (msg.type === "exec") {
    void handleExecMessage(msg);
    return;
  }
  if (msg.type === "trace") {
    void handleTraceMessage(msg);
    return;
  }
  if (msg.type === "run") {
    void handleLessonRunMessage(msg);
  }
};

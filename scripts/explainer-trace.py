#!/usr/bin/env python3
"""Gera os passos da explicação animada (bloco ```codit-explainer).

Roda o código de verdade com sys.settrace e grava, a cada linha executada, a
pilha de chamadas com as variáveis e o texto impresso. Cada passo mostra o
estado DEPOIS da linha `l` rodar.

Uso: python scripts/explainer-trace.py < entrada.json > passos.json
Entrada: {"code": "..."}  Saída: {"steps": [{"l", "f", "k", "o"?, "r"?}, ...]}
As falas (`n`) de cada passo são escritas por quem monta a lição.
"""
import io
import json
import sys

FILENAME = "<codit>"
CO_NEWLOCALS = 0x2
MAX_STEPS = 80
_MISSING = object()


def serialize(value, depth=0):
    if depth > 4:
        return {"t": "str", "v": "..."}
    if value is None:
        return {"t": "none"}
    if isinstance(value, bool):
        return {"t": "bool", "v": value}
    if isinstance(value, int):
        return {"t": "int", "v": value}
    if isinstance(value, float):
        return {"t": "float", "v": round(value, 6)}
    if isinstance(value, str):
        return {"t": "str", "v": value}
    if isinstance(value, (list, tuple)):
        return {"t": "list", "v": [serialize(item, depth + 1) for item in value]}
    if isinstance(value, dict):
        return {"t": "dict", "v": [[repr(key), serialize(item, depth + 1)] for key, item in value.items()]}
    if isinstance(value, type):
        return {"t": "cls", "v": value.__name__}
    if callable(value) and hasattr(value, "__name__"):
        return {"t": "fn", "v": value.__name__}
    if hasattr(value, "__dict__"):
        return {
            "t": "obj",
            "cls": type(value).__name__,
            "v": [[key, serialize(item, depth + 1)] for key, item in vars(value).items()],
        }
    return {"t": "str", "v": repr(value)}


def is_user_frame(frame):
    return frame is not None and frame.f_code.co_filename == FILENAME


def is_hidden(code):
    # Corpo de classe: nem módulo nem função (sem CO_NEWLOCALS). Só define métodos.
    return code.co_name != "<module>" and not (code.co_flags & CO_NEWLOCALS)


def frame_vars(frame):
    items = frame.f_globals.items() if frame.f_code.co_name == "<module>" else frame.f_locals.items()
    result = []
    for name, value in items:
        if name.startswith("__"):
            continue
        result.append([name, serialize(value)])
    return result


def snapshot(frame):
    chain = []
    current = frame
    while current is not None:
        if is_user_frame(current) and not is_hidden(current.f_code):
            code = current.f_code
            name = "programa" if code.co_name == "<module>" else getattr(code, "co_qualname", code.co_name)
            chain.append({"name": name, "vars": frame_vars(current)})
        current = current.f_back
    chain.reverse()
    return chain


def main():
    spec = json.load(sys.stdin)
    source = spec["code"]
    steps = []
    pending = {}
    printed = io.StringIO()

    def emit(line, kind, frame, ret=_MISSING):
        if len(steps) >= MAX_STEPS:
            raise RuntimeError(f"mais de {MAX_STEPS} passos: encurte o exemplo")
        step = {"l": line, "f": snapshot(frame), "k": kind}
        text = printed.getvalue()
        if text:
            step["o"] = text
            printed.seek(0)
            printed.truncate(0)
        if ret is not _MISSING:
            step["r"] = serialize(ret)
        steps.append(step)

    def tracer(frame, event, arg):
        code = frame.f_code
        if code.co_filename != FILENAME or is_hidden(code):
            return None
        key = id(frame)
        if event == "call":
            if code.co_name != "<module>":
                caller = frame.f_back
                while caller is not None and (not is_user_frame(caller) or is_hidden(caller.f_code)):
                    caller = caller.f_back
                call_line = pending.get(id(caller)) if caller is not None else None
                if call_line:
                    emit(call_line, "call", frame)
            pending[key] = None
            return tracer
        if event == "line":
            previous = pending.get(key)
            if previous is not None:
                emit(previous, "line", frame)
            pending[key] = frame.f_lineno
        elif event == "return":
            previous = pending.pop(key, None)
            if previous is not None:
                if code.co_name == "<module>":
                    emit(previous, "line", frame)
                else:
                    emit(previous, "return", frame, arg)
        return tracer

    compiled = compile(source, FILENAME, "exec")
    namespace = {"__name__": "__main__"}
    real_stdout = sys.stdout
    sys.stdout = printed
    sys.settrace(tracer)
    try:
        exec(compiled, namespace)
    finally:
        sys.settrace(None)
        sys.stdout = real_stdout
    json.dump({"steps": steps}, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main()

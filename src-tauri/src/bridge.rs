//! Ponte local do desktop: pastas autorizadas, terminais (PTY) e sidecar de agentes.
//!
//! Limites de confiança: uma pasta só é autorizada pelo seletor nativo e vale
//! apenas enquanto o app está aberto. Somente a janela principal chama estes
//! comandos. O terminal é o shell do próprio usuário: a pasta define onde ele
//! começa, mas não o confina.

use std::collections::HashMap;
use std::ffi::{OsStr, OsString};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};

use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

const MAX_TERMINALS: usize = 4;
const MAX_WRITE_BYTES: usize = 64 * 1024;
const MAX_AGENT_MESSAGE_BYTES: usize = 128 * 1024;
/// Única janela autorizada a usar terminal e agentes (SEC-01). Ela só mostra
/// ferramentas locais, nunca chat, comunidade ou perfis de outras pessoas, e
/// tem uma capability própria (`capabilities/local-tools.json`).
pub const BRIDGE_WINDOW: &str = "bridge";

/// Variáveis repassadas ao sidecar. O restante do ambiente fica de fora.
const AGENT_ENV: &[&str] = &[
    "PATH",
    "PATHEXT",
    "HOME",
    "USERPROFILE",
    "USER",
    "USERNAME",
    "SYSTEMROOT",
    "SYSTEMDRIVE",
    "COMSPEC",
    "TEMP",
    "TMP",
    "TMPDIR",
    "APPDATA",
    "LOCALAPPDATA",
    "PROGRAMFILES",
    "LANG",
    "LC_ALL",
    "SHELL",
    "XDG_CONFIG_HOME",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "NO_PROXY",
    "ANTHROPIC_API_KEY",
    "CODEX_HOME",
    "CODIT_AGENT_MODULES",
];

#[derive(Default)]
pub struct BridgeState {
    folders: Mutex<HashMap<String, PathBuf>>,
    terminals: Arc<Mutex<HashMap<String, Terminal>>>,
    agent: Arc<Mutex<Option<Agent>>>,
    counter: AtomicU64,
}

struct Terminal {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn Write + Send>,
    killer: Box<dyn ChildKiller + Send + Sync>,
    pid: Option<u32>,
}

struct Agent {
    child: Child,
    stdin: ChildStdin,
    token: String,
}

#[derive(Serialize)]
pub struct Folder {
    id: String,
    path: String,
    name: String,
}

#[derive(Clone, Serialize)]
struct TerminalData {
    id: String,
    data: Vec<u8>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

fn ensure_bridge_window(window: &WebviewWindow) -> Result<(), String> {
    if window.label() == BRIDGE_WINDOW {
        Ok(())
    } else {
        Err("Comando permitido apenas na janela de ferramentas locais.".into())
    }
}

/// Remove o prefixo `\\?\` do Windows, que o cmd.exe não aceita como diretório.
fn plain_path(path: PathBuf) -> PathBuf {
    match path.to_str().and_then(|text| text.strip_prefix(r"\\?\")) {
        Some(rest) if !rest.starts_with("UNC\\") => PathBuf::from(rest),
        _ => path,
    }
}

fn canonical_project_dir(path: &Path) -> Result<PathBuf, String> {
    let real = std::fs::canonicalize(path).map_err(|_| "Pasta inacessível.".to_string())?;
    if !real.is_dir() || real.parent().is_none() {
        return Err("Escolha a pasta de um projeto, não um disco inteiro.".into());
    }
    Ok(plain_path(real))
}

/// Procura um executável no PATH ignorando entradas relativas.
fn find_in_path(name: &str, path_var: &OsStr) -> Option<PathBuf> {
    let file = if cfg!(windows) {
        format!("{name}.exe")
    } else {
        name.to_string()
    };
    std::env::split_paths(path_var)
        .filter(|dir| dir.is_absolute())
        .map(|dir| dir.join(&file))
        .find(|candidate| candidate.is_file())
}

fn filtered_env(vars: impl Iterator<Item = (OsString, OsString)>) -> Vec<(OsString, OsString)> {
    vars.filter(|(key, _)| {
        key.to_str()
            .map(|key| {
                AGENT_ENV
                    .iter()
                    .any(|allowed| key.eq_ignore_ascii_case(allowed))
            })
            .unwrap_or(false)
    })
    .collect()
}

/// Valida a mensagem vinda da interface, injeta o token e troca o identificador
/// da pasta pelo caminho autorizado. A interface nunca escolhe o `cwd`.
fn prepare_agent_message(
    message: Value,
    token: &str,
    folders: &HashMap<String, PathBuf>,
) -> Result<String, String> {
    let Value::Object(mut map) = message else {
        return Err("Mensagem inválida.".into());
    };
    let kind = map
        .get("type")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_string();
    if !["detect", "start", "send", "approve", "cancel", "close"].contains(&kind.as_str()) {
        return Err("Tipo de mensagem não permitido.".into());
    }
    map.remove("cwd");
    let folder_id = map.remove("folderId");
    if kind == "start" {
        let folder = folder_id
            .as_ref()
            .and_then(Value::as_str)
            .and_then(|id| folders.get(id))
            .ok_or("Pasta não autorizada.")?;
        map.insert("cwd".into(), json!(folder.to_string_lossy()));
    }
    map.insert("token".into(), json!(token));
    let line = Value::Object(map).to_string();
    if line.len() > MAX_AGENT_MESSAGE_BYTES {
        return Err("Mensagem grande demais.".into());
    }
    Ok(line)
}

fn shell_command() -> CommandBuilder {
    #[cfg(windows)]
    {
        let root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        let mut command = CommandBuilder::new(format!(
            r"{root}\System32\WindowsPowerShell\v1.0\powershell.exe"
        ));
        command.arg("-NoLogo");
        command
    }
    #[cfg(not(windows))]
    {
        let shell = std::env::var("SHELL")
            .ok()
            .filter(|path| Path::new(path).is_absolute())
            .unwrap_or_else(|| "/bin/sh".into());
        CommandBuilder::new(shell)
    }
}

fn pty_size(cols: u16, rows: u16) -> PtySize {
    PtySize {
        cols: cols.clamp(20, 500),
        rows: rows.clamp(5, 200),
        pixel_width: 0,
        pixel_height: 0,
    }
}

type Spawned = (
    Terminal,
    Box<dyn Read + Send>,
    Box<dyn portable_pty::Child + Send + Sync>,
);

fn spawn_shell(cwd: &Path, cols: u16, rows: u16) -> Result<Spawned, String> {
    let fail = |error: anyhow::Error| format!("Não foi possível abrir o terminal: {error}");
    let pair = native_pty_system()
        .openpty(pty_size(cols, rows))
        .map_err(fail)?;
    let mut command = shell_command();
    command.cwd(cwd);
    command.env("TERM", "xterm-256color");
    let child = pair.slave.spawn_command(command).map_err(fail)?;
    drop(pair.slave);
    let reader = pair.master.try_clone_reader().map_err(fail)?;
    let writer = pair.master.take_writer().map_err(fail)?;
    let terminal = Terminal {
        killer: child.clone_killer(),
        pid: child.process_id(),
        master: pair.master,
        writer,
    };
    Ok((terminal, reader, child))
}

/// Encerra o processo e seus descendentes.
fn kill_tree(pid: u32) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let root = std::env::var("SystemRoot").unwrap_or_else(|_| r"C:\Windows".into());
        let _ = Command::new(format!(r"{root}\System32\taskkill.exe"))
            .args(["/T", "/F", "/PID", &pid.to_string()])
            .creation_flags(0x0800_0000)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    #[cfg(not(windows))]
    {
        let _ = Command::new("/bin/kill")
            .args(["-KILL", "--", &format!("-{pid}")])
            .stderr(Stdio::null())
            .status();
    }
}

fn end_terminal(mut terminal: Terminal) {
    if let Some(pid) = terminal.pid {
        kill_tree(pid);
    }
    let _ = terminal.killer.kill();
}

fn end_agent(mut agent: Agent) {
    kill_tree(agent.child.id());
    let _ = agent.child.kill();
    let _ = agent.child.wait();
}

pub fn shutdown(state: &BridgeState) {
    let terminals: Vec<Terminal> = lock(&state.terminals).drain().map(|(_, t)| t).collect();
    terminals.into_iter().for_each(end_terminal);
    if let Some(agent) = lock(&state.agent).take() {
        end_agent(agent);
    }
}

#[tauri::command]
pub async fn bridge_pick_folder(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, BridgeState>,
) -> Result<Option<Folder>, String> {
    ensure_bridge_window(&window)?;
    let Some(picked) = app
        .dialog()
        .file()
        .set_title("Autorizar uma pasta de projeto para o Codit")
        .blocking_pick_folder()
    else {
        return Ok(None);
    };
    let path = picked
        .into_path()
        .map_err(|_| "Pasta inválida.".to_string())?;
    let path = canonical_project_dir(&path)?;
    let id = format!("folder-{}", state.counter.fetch_add(1, Ordering::Relaxed));
    let folder = Folder {
        id: id.clone(),
        path: path.to_string_lossy().into_owned(),
        name: path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default(),
    };
    lock(&state.folders).insert(id, path);
    Ok(Some(folder))
}

#[tauri::command]
pub async fn bridge_terminal_open(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, BridgeState>,
    folder_id: String,
    cols: u16,
    rows: u16,
) -> Result<String, String> {
    ensure_bridge_window(&window)?;
    let cwd = lock(&state.folders)
        .get(&folder_id)
        .cloned()
        .ok_or("Pasta não autorizada.")?;
    let id = format!("term-{}", state.counter.fetch_add(1, Ordering::Relaxed));
    let mut terminals = lock(&state.terminals);
    if terminals.len() >= MAX_TERMINALS {
        return Err(format!("Limite de {MAX_TERMINALS} terminais abertos."));
    }
    let (terminal, mut reader, mut child) = spawn_shell(&cwd, cols, rows)?;
    terminals.insert(id.clone(), terminal);
    drop(terminals);

    let (output_app, output_id) = (app.clone(), id.clone());
    std::thread::spawn(move || {
        let mut buffer = [0u8; 8192];
        while let Ok(count) = reader.read(&mut buffer) {
            if count == 0 {
                break;
            }
            let payload = TerminalData {
                id: output_id.clone(),
                data: buffer[..count].to_vec(),
            };
            if output_app
                .emit_to(BRIDGE_WINDOW, "bridge://terminal", payload)
                .is_err()
            {
                break;
            }
        }
    });
    // No ConPTY a leitura não termina sozinha: quem avisa a saída é o processo.
    let (registry, exit_id) = (state.terminals.clone(), id.clone());
    std::thread::spawn(move || {
        let _ = child.wait();
        let finished = lock(&registry).remove(&exit_id);
        drop(finished);
        let _ = app.emit_to(BRIDGE_WINDOW, "bridge://terminal-exit", exit_id);
    });
    Ok(id)
}

#[tauri::command]
pub async fn bridge_terminal_write(
    window: WebviewWindow,
    state: State<'_, BridgeState>,
    id: String,
    data: String,
) -> Result<(), String> {
    ensure_bridge_window(&window)?;
    if data.len() > MAX_WRITE_BYTES {
        return Err("Entrada grande demais.".into());
    }
    let mut terminals = lock(&state.terminals);
    let terminal = terminals.get_mut(&id).ok_or("Terminal encerrado.")?;
    terminal
        .writer
        .write_all(data.as_bytes())
        .and_then(|()| terminal.writer.flush())
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn bridge_terminal_resize(
    window: WebviewWindow,
    state: State<'_, BridgeState>,
    id: String,
    cols: u16,
    rows: u16,
) -> Result<(), String> {
    ensure_bridge_window(&window)?;
    if let Some(terminal) = lock(&state.terminals).get(&id) {
        terminal
            .master
            .resize(pty_size(cols, rows))
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn bridge_terminal_close(
    window: WebviewWindow,
    state: State<'_, BridgeState>,
    id: String,
) -> Result<(), String> {
    ensure_bridge_window(&window)?;
    let terminal = lock(&state.terminals).remove(&id);
    if let Some(terminal) = terminal {
        end_terminal(terminal);
    }
    Ok(())
}

/// Chamado no carregamento da interface: elimina processos de uma página anterior.
#[tauri::command]
pub async fn bridge_reset(
    window: WebviewWindow,
    state: State<'_, BridgeState>,
) -> Result<(), String> {
    ensure_bridge_window(&window)?;
    shutdown(&state);
    Ok(())
}

fn agent_modules_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("agents"))
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn bridge_agent_modules_dir(
    app: AppHandle,
    window: WebviewWindow,
) -> Result<String, String> {
    ensure_bridge_window(&window)?;
    Ok(agent_modules_dir(&app)?.to_string_lossy().into_owned())
}

fn sidecar_script(app: &AppHandle) -> Result<PathBuf, String> {
    let bundled = app
        .path()
        .resource_dir()
        .ok()
        .map(|dir| plain_path(dir.join("sidecar").join("src").join("main.mjs")));
    let development = cfg!(debug_assertions)
        .then(|| Path::new(env!("CARGO_MANIFEST_DIR")).join("../sidecar/src/main.mjs"));
    development
        .into_iter()
        .chain(bundled)
        .find(|path| path.is_file())
        .ok_or_else(|| "Componente de agentes não encontrado.".to_string())
}

fn start_agent(app: &AppHandle, registry: Arc<Mutex<Option<Agent>>>) -> Result<Agent, String> {
    let path_var = std::env::var_os("PATH").unwrap_or_default();
    let node =
        find_in_path("node", &path_var).ok_or("Node.js 18 ou superior não encontrado no PATH.")?;
    let script = sidecar_script(app)?;
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|error| error.to_string())?;
    let token: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();

    let mut command = Command::new(node);
    command
        .arg(&script)
        .env_clear()
        .envs(filtered_env(std::env::vars_os()))
        .env("NoDefaultCurrentDirectoryInExePath", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    if std::env::var_os("CODIT_AGENT_MODULES").is_none() {
        command.env("CODIT_AGENT_MODULES", agent_modules_dir(app)?);
    }
    if let Some(dir) = script.parent() {
        command.current_dir(dir);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    let mut child = command
        .spawn()
        .map_err(|error| format!("Não foi possível iniciar os agentes: {error}"))?;
    let mut stdin = child
        .stdin
        .take()
        .ok_or("Sem entrada no componente de agentes.")?;
    let stdout = child
        .stdout
        .take()
        .ok_or("Sem saída no componente de agentes.")?;
    writeln!(stdin, "{}", json!({ "type": "init", "token": token }))
        .map_err(|error| error.to_string())?;

    let events = app.clone();
    let own_pid = child.id();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines() {
            let Ok(line) = line else { break };
            if events.emit_to(BRIDGE_WINDOW, "bridge://agent", line).is_err() {
                break;
            }
        }
        let mut current = lock(&registry);
        if current
            .as_ref()
            .is_some_and(|agent| agent.child.id() == own_pid)
        {
            if let Some(mut agent) = current.take() {
                let _ = agent.child.wait();
            }
            let _ = events.emit_to(BRIDGE_WINDOW, "bridge://agent-exit", ());
        }
    });
    Ok(Agent {
        child,
        stdin,
        token,
    })
}

#[tauri::command]
pub async fn bridge_agent_send(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, BridgeState>,
    message: Value,
) -> Result<(), String> {
    ensure_bridge_window(&window)?;
    let folders = lock(&state.folders).clone();
    let mut slot = lock(&state.agent);
    if slot.is_none() {
        *slot = Some(start_agent(&app, state.agent.clone())?);
    }
    let agent = slot.as_mut().ok_or("Componente de agentes indisponível.")?;
    let line = prepare_agent_message(message, &agent.token, &folders)?;
    writeln!(agent.stdin, "{line}")
        .and_then(|()| agent.stdin.flush())
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;
    use std::time::{Duration, Instant};

    #[test]
    fn rejects_disk_roots_and_files() {
        let root = if cfg!(windows) { r"C:\" } else { "/" };
        assert!(canonical_project_dir(Path::new(root)).is_err());
        assert!(canonical_project_dir(Path::new(env!("CARGO_MANIFEST_DIR"))).is_ok());
        let file = Path::new(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml");
        assert!(canonical_project_dir(&file).is_err());
    }

    #[test]
    fn ignores_relative_path_entries() {
        let path = std::env::join_paths([PathBuf::from("."), PathBuf::from("relativo")]).unwrap();
        assert!(find_in_path("node", &path).is_none());
    }

    #[test]
    fn forwards_only_allowed_environment() {
        let vars = [
            "Path",
            "ANTHROPIC_API_KEY",
            "SUPABASE_SERVICE_ROLE_KEY",
            "AWS_SECRET",
        ]
        .map(|key| (OsString::from(key), OsString::from("v")));
        let kept: Vec<_> = filtered_env(vars.into_iter())
            .into_iter()
            .map(|(k, _)| k)
            .collect();
        assert_eq!(kept, ["Path", "ANTHROPIC_API_KEY"]);
    }

    #[test]
    fn interface_cannot_choose_directory_or_token() {
        let folders = HashMap::from([("folder-0".to_string(), PathBuf::from("projeto"))]);
        let line = prepare_agent_message(
            json!({ "type": "start", "folderId": "folder-0", "cwd": "/etc", "token": "x" }),
            "segredo",
            &folders,
        )
        .unwrap();
        let sent: Value = serde_json::from_str(&line).unwrap();
        assert_eq!(sent["cwd"], "projeto");
        assert_eq!(sent["token"], "segredo");
        assert!(prepare_agent_message(
            json!({ "type": "start", "folderId": "outra" }),
            "s",
            &folders
        )
        .is_err());
        assert!(prepare_agent_message(json!({ "type": "init" }), "s", &folders).is_err());
        let send =
            prepare_agent_message(json!({ "type": "send", "cwd": "/etc" }), "s", &folders).unwrap();
        assert!(!send.contains("/etc"));
    }

    #[test]
    fn shell_runs_in_a_real_pty_and_can_be_killed() {
        let cwd = canonical_project_dir(Path::new(env!("CARGO_MANIFEST_DIR"))).unwrap();
        let (mut terminal, mut reader, mut child) = spawn_shell(&cwd, 80, 24).unwrap();
        let (sender, receiver) = mpsc::channel::<Vec<u8>>();
        std::thread::spawn(move || {
            let mut buffer = [0u8; 4096];
            while let Ok(count) = reader.read(&mut buffer) {
                if count == 0 || sender.send(buffer[..count].to_vec()).is_err() {
                    break;
                }
            }
        });
        terminal
            .writer
            .write_all(b"echo codit-$(1+1)-ok\r\n")
            .unwrap();
        if cfg!(not(windows)) {
            terminal
                .writer
                .write_all(b"echo codit-$((1+1))-ok\n")
                .unwrap();
        }
        let started = Instant::now();
        let mut output = String::new();
        while !output.contains("codit-2-ok") && started.elapsed() < Duration::from_secs(30) {
            if let Ok(chunk) = receiver.recv_timeout(Duration::from_millis(200)) {
                let text = String::from_utf8_lossy(&chunk).into_owned();
                // O ConPTY pergunta a posição do cursor antes de continuar.
                if text.contains("\x1b[6n") {
                    terminal.writer.write_all(b"\x1b[1;1R").unwrap();
                }
                output.push_str(&text);
            }
        }
        assert!(output.contains("codit-2-ok"), "saída: {output}");
        end_terminal(terminal);
        assert!(child.wait().is_ok());
    }
}

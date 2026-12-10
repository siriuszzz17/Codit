//! Downloads do app desktop: grava na pasta Downloads do usuário sem
//! sobrescrever nada e só revela na pasta arquivos que este módulo gravou.

use std::collections::HashSet;
use std::fs::OpenOptions;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager, State};

const MAX_BYTES: usize = 512 * 1024 * 1024;
const MAX_NAME_CHARS: usize = 120;

#[derive(Default)]
pub struct DownloadState(Mutex<HashSet<PathBuf>>);

fn percent_decode(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' && index + 2 < bytes.len() {
            let hex = std::str::from_utf8(&bytes[index + 1..index + 3]).unwrap_or("");
            if let Ok(byte) = u8::from_str_radix(hex, 16) {
                out.push(byte);
                index += 3;
                continue;
            }
        }
        out.push(bytes[index]);
        index += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Nome seguro para qualquer sistema: sem pastas, sem caracteres proibidos
/// no Windows e sem nomes reservados (`CON`, `NUL`, `COM1`...).
fn sanitize_file_name(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| {
            if c.is_control() || r#"<>:"/\|?*"#.contains(c) {
                '_'
            } else {
                c
            }
        })
        .take(MAX_NAME_CHARS)
        .collect();
    let trimmed = cleaned.trim().trim_matches(|c| c == '.' || c == ' ');
    if trimmed.is_empty() {
        return "arquivo".into();
    }
    let stem = trimmed.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || ((stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.len() == 4
            && stem.as_bytes()[3].is_ascii_digit());
    if reserved {
        format!("arquivo-{trimmed}")
    } else {
        trimmed.to_owned()
    }
}

fn candidate(dir: &Path, name: &str, attempt: u32) -> PathBuf {
    if attempt == 0 {
        return dir.join(name);
    }
    let path = Path::new(name);
    let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or(name);
    match path.extension().and_then(|e| e.to_str()) {
        Some(ext) => dir.join(format!("{stem} ({attempt}).{ext}")),
        None => dir.join(format!("{stem} ({attempt})")),
    }
}

/// Cria o arquivo com `create_new`: se já existir, tenta "nome (1).ext".
fn write_unique(dir: &Path, name: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    for attempt in 0..1000 {
        let path = candidate(dir, name, attempt);
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                if let Err(error) = file.write_all(bytes).and_then(|_| file.flush()) {
                    let _ = std::fs::remove_file(&path);
                    return Err(error.to_string());
                }
                return Ok(path);
            }
            Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(error.to_string()),
        }
    }
    Err("Muitos arquivos com o mesmo nome.".into())
}

/// Mark of the Web: o conteúdo pode vir de outros alunos, então o Windows
/// (SmartScreen, Office em modo protegido) deve tratá-lo como baixado da internet.
#[cfg(windows)]
fn mark_from_internet(path: &std::path::Path) {
    let mut stream = path.as_os_str().to_owned();
    stream.push(":Zone.Identifier");
    let _ = std::fs::write(PathBuf::from(stream), b"[ZoneTransfer]\r\nZoneId=3\r\n");
}

#[cfg(not(windows))]
fn mark_from_internet(_path: &std::path::Path) {}

#[tauri::command]
pub async fn save_download(
    app: AppHandle,
    state: State<'_, DownloadState>,
    request: Request<'_>,
) -> Result<String, String> {
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("Conteúdo do arquivo inválido.".into());
    };
    if bytes.len() > MAX_BYTES {
        return Err("Arquivo grande demais.".into());
    }
    let name = request
        .headers()
        .get("x-file-name")
        .and_then(|value| value.to_str().ok())
        .map(percent_decode)
        .unwrap_or_default();
    let name = sanitize_file_name(&name);

    let dir = app
        .path()
        .download_dir()
        .map_err(|_| "Pasta Downloads não encontrada.".to_string())?;
    std::fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    let path = write_unique(&dir, &name, bytes)?;
    mark_from_internet(&path);

    state
        .0
        .lock()
        .map_err(|_| "Estado de downloads indisponível.".to_string())?
        .insert(path.clone());
    Ok(path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn reveal_download(state: State<'_, DownloadState>, path: String) -> Result<(), String> {
    let path = PathBuf::from(path);
    let known = state
        .0
        .lock()
        .map_err(|_| "Estado de downloads indisponível.".to_string())?
        .contains(&path);
    if !known {
        return Err("Arquivo desconhecido.".into());
    }
    tauri_plugin_opener::reveal_item_in_dir(&path).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::{candidate, percent_decode, sanitize_file_name};
    use std::path::Path;

    #[test]
    fn sanitizes_paths_and_reserved_names() {
        assert_eq!(sanitize_file_name("../../etc/passwd"), "_.._etc_passwd");
        assert_eq!(sanitize_file_name("CON.txt"), "arquivo-CON.txt");
        assert_eq!(sanitize_file_name("  ..  "), "arquivo");
        assert_eq!(sanitize_file_name("relatório.pdf"), "relatório.pdf");
    }

    #[test]
    fn decodes_names_and_numbers_duplicates() {
        assert_eq!(percent_decode("relat%C3%B3rio%20final.pdf"), "relatório final.pdf");
        assert_eq!(percent_decode("100%"), "100%");
        let dir = Path::new("d");
        assert_eq!(candidate(dir, "a.json", 2), dir.join("a (2).json"));
        assert_eq!(candidate(dir, "LEIAME", 1), dir.join("LEIAME (1)"));
    }
}

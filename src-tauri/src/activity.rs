//! Detecção do jogo em execução. A lista de processos nunca sai deste módulo:
//! a interface recebe só o nome de um jogo conhecido, ou nada.

use std::process::Command;

/// (nome do processo em minúsculas, sem `.exe`; nome exibido)
const GAMES: &[(&str, &str)] = &[
    ("among us", "Among Us"),
    ("balatro", "Balatro"),
    ("celeste", "Celeste"),
    ("cs2", "Counter-Strike 2"),
    ("cyberpunk2077", "Cyberpunk 2077"),
    ("dota2", "Dota 2"),
    ("eldenring", "Elden Ring"),
    ("factorio", "Factorio"),
    ("fortniteclient-win64-shipping", "Fortnite"),
    ("genshinimpact", "Genshin Impact"),
    ("gta5", "Grand Theft Auto V"),
    ("gta5_enhanced", "Grand Theft Auto V"),
    ("hades", "Hades"),
    ("hades2", "Hades II"),
    ("hollow_knight", "Hollow Knight"),
    ("league of legends", "League of Legends"),
    ("minecraft.windows", "Minecraft"),
    ("overwatch", "Overwatch 2"),
    ("r5apex", "Apex Legends"),
    ("r5apex_dx12", "Apex Legends"),
    ("rdr2", "Red Dead Redemption 2"),
    ("robloxplayerbeta", "Roblox"),
    ("rocketleague", "Rocket League"),
    ("stardew valley", "Stardew Valley"),
    ("terraria", "Terraria"),
    ("valorant-win64-shipping", "VALORANT"),
    ("witcher3", "The Witcher 3"),
];

fn match_game<'a>(processes: impl Iterator<Item = &'a str>) -> Option<&'static str> {
    processes
        .filter_map(|raw| {
            let name = raw.trim().to_ascii_lowercase();
            let name = name.strip_suffix(".exe").unwrap_or(&name);
            GAMES
                .iter()
                // O Linux corta o nome do processo em 15 caracteres.
                .find(|(key, _)| {
                    *key == name
                        || (cfg!(target_os = "linux") && name.len() == 15 && key.starts_with(name))
                })
                .map(|(_, title)| *title)
        })
        .next()
}

#[cfg(windows)]
fn process_names() -> Result<Vec<String>, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let output = Command::new("tasklist")
        .args(["/fo", "csv", "/nh"])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|error| error.to_string())?;
    if !output.status.success() {
        return Err("tasklist falhou".into());
    }
    Ok(String::from_utf8_lossy(&output.stdout)
        .lines()
        .filter_map(|line| line.split('"').nth(1))
        .map(str::to_owned)
        .collect())
}

#[cfg(not(windows))]
fn process_names() -> Result<Vec<String>, String> {
    // No macOS, `-c` devolve só o nome do executável em vez do caminho.
    let args: &[&str] = if cfg!(target_os = "macos") {
        &["-A", "-c", "-o", "comm="]
    } else {
        &["-A", "-o", "comm="]
    };
    let output = Command::new("ps")
        .args(args)
        .output()
        .map_err(|error| error.to_string())?;
    if !output.status.success() {
        return Err("ps falhou".into());
    }
    Ok(String::from_utf8_lossy(&output.stdout)
        .lines()
        .map(str::to_owned)
        .collect())
}

#[tauri::command]
pub async fn detect_running_game() -> Result<Option<&'static str>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        process_names().map(|names| match_game(names.iter().map(String::as_str)))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::match_game;

    #[test]
    fn matches_known_games_ignoring_case_and_extension() {
        assert_eq!(
            match_game(["explorer.exe", "CS2.exe"].into_iter()),
            Some("Counter-Strike 2")
        );
        assert_eq!(match_game(["explorer.exe", "code.exe"].into_iter()), None);
    }
}

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use std::{
    fs,
    io::{ErrorKind, Read, Write},
    path::{Component, Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    sync::Mutex,
    thread,
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};

const MAX_FILE: u64 = 5 * 1024 * 1024; // batas buka file: jaga RAM
const SKIP: [&str; 4] = [".git", "node_modules", "target", "dist"];

#[derive(Serialize)]
struct Entry {
    name: String,
    path: String,
    is_dir: bool,
}

#[derive(Serialize, Clone)]
struct Term {
    kind: &'static str,
    data: String,
}

#[derive(Default)]
struct Proc(Mutex<Option<Child>>, Mutex<Option<ChildStdin>>);

// ---------- file system ----------

#[tauri::command]
fn read_dir(path: String) -> Result<Vec<Entry>, String> {
    let mut v: Vec<Entry> = fs::read_dir(&path)
        .map_err(|e| e.to_string())?
        .filter_map(Result::ok)
        .filter(|e| e.file_name() != ".git")
        .map(|e| Entry {
            name: e.file_name().to_string_lossy().into_owned(),
            path: e.path().to_string_lossy().into_owned(),
            // metadata() mengikuti symlink, jadi symlink ke folder tetap tampil sebagai folder
            is_dir: fs::metadata(e.path()).map(|m| m.is_dir()).unwrap_or(false),
        })
        .collect();
    v.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    Ok(v)
}

#[tauri::command]
fn read_file(path: String) -> Result<String, String> {
    let meta = fs::metadata(&path).map_err(|e| e.to_string())?;
    if meta.len() > MAX_FILE {
        return Err("File lebih dari 5 MB, tidak dibuka supaya aplikasi tetap ringan".into());
    }
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    if bytes.iter().take(8000).any(|&b| b == 0) {
        return Err("Ini file biner (gambar, exe, dll), tidak bisa dibuka sebagai teks".into());
    }
    String::from_utf8(bytes).map_err(|_| "File bukan teks UTF-8".to_string())
}

#[tauri::command]
fn write_file(path: String, content: String) -> Result<(), String> {
    fs::write(&path, content).map_err(|e| e.to_string())
}

#[tauri::command]
fn search_files(root: String, query: String, limit: usize) -> Vec<String> {
    let q = query.to_lowercase();
    let mut out = Vec::new();
    let mut stack = vec![PathBuf::from(root)];
    while let Some(dir) = stack.pop() {
        let Ok(rd) = fs::read_dir(&dir) else { continue };
        for e in rd.filter_map(Result::ok) {
            let name = e.file_name().to_string_lossy().into_owned();
            if e.file_type().map(|t| t.is_dir()).unwrap_or(false) {
                if !SKIP.contains(&name.as_str()) {
                    stack.push(e.path());
                }
            } else if name.to_lowercase().contains(&q) {
                out.push(e.path().to_string_lossy().into_owned());
                if out.len() >= limit {
                    return out;
                }
            }
        }
    }
    out
}

/// Pastikan `dir` ada di dalam folder kerja `root` (setelah symlink diselesaikan).
fn inside(root: &str, dir: &Path) -> Result<PathBuf, String> {
    let root = fs::canonicalize(root).map_err(|e| format!("Folder kerja tidak valid: {e}"))?;
    let dir = fs::canonicalize(dir).map_err(|e| format!("Folder tidak valid: {e}"))?;
    if !dir.starts_with(&root) {
        return Err("Di luar folder kerja, ditolak".into());
    }
    Ok(dir)
}

fn check_name(name: &str) -> Result<&str, String> {
    let n = name.trim();
    let mut comps = Path::new(n).components();
    let ok = matches!(comps.next(), Some(Component::Normal(_))) && comps.next().is_none();
    if !ok || n.contains(['/', '\\', ':']) {
        return Err("Nama tidak valid (jangan kosong dan jangan pakai / \\ atau :)".into());
    }
    Ok(n)
}

/// Apakah dua path menunjuk ke item yang sama di disk (untuk ganti nama huruf besar/kecil saja).
fn same_item(a: &Path, b: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        match (fs::symlink_metadata(a), fs::symlink_metadata(b)) {
            (Ok(x), Ok(y)) => x.dev() == y.dev() && x.ino() == y.ino(),
            _ => false,
        }
    }
    #[cfg(not(unix))]
    {
        matches!((fs::canonicalize(a), fs::canonicalize(b)), (Ok(x), Ok(y)) if x == y)
    }
}

fn io_err(e: std::io::Error) -> String {
    match e.kind() {
        ErrorKind::AlreadyExists => "Nama itu sudah dipakai".into(),
        ErrorKind::PermissionDenied => format!("Akses ditolak (file dipakai atau read-only): {e}"),
        _ => e.to_string(),
    }
}

/// Buat file atau folder baru di dalam `dir`. Mengembalikan path lengkapnya.
#[tauri::command]
fn create_item(root: String, dir: String, name: String, is_dir: bool) -> Result<String, String> {
    let name = check_name(&name)?;
    inside(&root, Path::new(&dir))?; // cek saja; path yang dikembalikan tetap berbentuk sama dengan read_dir
    let target = Path::new(&dir).join(name);
    if is_dir {
        fs::create_dir(&target).map_err(io_err)?;
    } else {
        fs::OpenOptions::new().write(true).create_new(true).open(&target).map_err(io_err)?;
    }
    Ok(target.to_string_lossy().into_owned())
}

/// Ganti nama file/folder (tetap di folder yang sama). Mengembalikan path baru.
#[tauri::command]
fn rename_item(root: String, path: String, name: String) -> Result<String, String> {
    let from = PathBuf::from(&path);
    let parent = from.parent().ok_or("Path tidak valid")?;
    inside(&root, parent)?;
    let to = parent.join(check_name(&name)?);
    if fs::symlink_metadata(&to).is_ok() && !same_item(&from, &to) {
        return Err("Nama itu sudah dipakai".into());
    }
    fs::rename(&from, &to).map_err(io_err)?;
    Ok(to.to_string_lossy().into_owned())
}

/// Hapus file/folder secara permanen. Hanya boleh di dalam folder kerja (`root`),
/// folder kerja itu sendiri tidak bisa dihapus, dan symlink dihapus tanpa diikuti.
#[tauri::command]
fn delete_item(root: String, path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    let name = target.file_name().ok_or("Path tidak valid")?;
    let item = inside(&root, target.parent().ok_or("Path tidak valid")?)?.join(name);
    let meta = fs::symlink_metadata(&item).map_err(|e| format!("Item tidak ditemukan: {e}"))?;
    let res = if meta.file_type().is_dir() {
        fs::remove_dir_all(&item)
    } else {
        fs::remove_file(&item).or_else(|_| fs::remove_dir(&item))
    };
    res.map_err(|e| format!("Gagal menghapus: {}", io_err(e)))
}

// ---------- terminal ----------

// Baca per chunk (bukan per baris) supaya prompt tanpa newline tetap tampil.
fn pipe<R: Read + Send + 'static>(app: AppHandle, mut r: R, kind: &'static str) {
    thread::spawn(move || {
        let mut buf = [0u8; 8192];
        let mut carry: Vec<u8> = Vec::new();
        while let Ok(n) = r.read(&mut buf) {
            if n == 0 {
                break;
            }
            carry.extend_from_slice(&buf[..n]);
            let mut valid = match std::str::from_utf8(&carry) {
                Ok(s) => s.len(),
                Err(e) => e.valid_up_to(),
            };
            if valid == 0 {
                if carry.len() < 4 {
                    continue; // karakter UTF-8 belum lengkap
                }
                valid = carry.len();
            }
            let rest = carry.split_off(valid);
            let data = String::from_utf8_lossy(&carry).into_owned();
            carry = rest;
            let _ = app.emit("term", Term { kind, data });
        }
        if !carry.is_empty() {
            let data = String::from_utf8_lossy(&carry).into_owned();
            let _ = app.emit("term", Term { kind, data });
        }
    });
}

#[tauri::command]
fn run_command(app: AppHandle, state: State<'_, Proc>, cmd: String, cwd: Option<String>) -> Result<(), String> {
    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    if slot.is_some() {
        return Err("Masih ada perintah yang berjalan. Tekan Stop (atau Ctrl+C) dulu.".into());
    }
    #[cfg(windows)]
    let mut c = {
        use std::os::windows::process::CommandExt;
        let mut c = Command::new("cmd");
        // raw_arg: teks perintah dikirim apa adanya, jadi tanda kutip tidak rusak
        c.raw_arg(format!("/D /S /C \"{cmd}\"")).creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        c
    };
    #[cfg(not(windows))]
    let mut c = {
        use std::os::unix::process::CommandExt;
        let mut c = Command::new("sh");
        // group proses sendiri: Stop mematikan semua anak proses (mis. npm -> node)
        c.arg("-c").arg(&cmd).process_group(0);
        c
    };
    c.env("NO_COLOR", "1").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    if let Some(d) = cwd.filter(|d| Path::new(d).is_dir()) {
        c.current_dir(d);
    }
    let mut child = c.spawn().map_err(|e| e.to_string())?;
    if let Some(o) = child.stdout.take() {
        pipe(app.clone(), o, "out");
    }
    if let Some(e) = child.stderr.take() {
        pipe(app.clone(), e, "err");
    }
    if let Some(i) = child.stdin.take() {
        if let Ok(mut g) = state.1.lock() {
            *g = Some(i);
        }
    }
    *slot = Some(child);
    drop(slot);

    thread::spawn(move || loop {
        thread::sleep(Duration::from_millis(100));
        let st = app.state::<Proc>();
        let Ok(mut g) = st.0.lock() else { break };
        let code = match g.as_mut().map(|c| c.try_wait()) {
            Some(Ok(None)) => None,
            Some(Ok(Some(s))) => Some(s.code().unwrap_or(-1)),
            _ => Some(-1),
        };
        if let Some(code) = code {
            *g = None;
            drop(g);
            if let Ok(mut s) = st.1.lock() {
                *s = None; // tutup stdin
            }
            thread::sleep(Duration::from_millis(80)); // beri waktu output terakhir
            let _ = app.emit("term", Term { kind: "exit", data: code.to_string() });
            break;
        }
    });
    Ok(())
}

fn kill_tree(c: &mut Child) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = Command::new("taskkill")
            .args(["/PID", &c.id().to_string(), "/T", "/F"])
            .creation_flags(0x0800_0000)
            .status();
    }
    #[cfg(unix)]
    unsafe {
        // pid negatif = seluruh process group yang dibuat di run_command
        libc::kill(-(c.id() as i32), libc::SIGKILL);
    }
    let _ = c.kill();
}

#[tauri::command]
fn kill_command(state: State<'_, Proc>) -> Result<(), String> {
    if let Some(c) = state.0.lock().map_err(|e| e.to_string())?.as_mut() {
        kill_tree(c);
    }
    Ok(())
}

#[tauri::command]
fn send_input(state: State<'_, Proc>, data: String) -> Result<(), String> {
    let mut g = state.1.lock().map_err(|e| e.to_string())?;
    let i = g.as_mut().ok_or("Tidak ada proses yang berjalan")?;
    i.write_all(data.as_bytes()).map_err(|e| e.to_string())?;
    i.flush().map_err(|e| e.to_string())
}

#[tauri::command]
fn close_input(state: State<'_, Proc>) {
    if let Ok(mut g) = state.1.lock() {
        *g = None;
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(Proc::default())
        .invoke_handler(tauri::generate_handler![
            read_dir,
            read_file,
            write_file,
            search_files,
            create_item,
            rename_item,
            delete_item,
            run_command,
            kill_command,
            send_input,
            close_input
        ])
        .build(tauri::generate_context!())
        .expect("gagal menjalankan RyCode")
        .run(|app, ev| {
            // jangan tinggalkan proses yatim saat aplikasi ditutup
            if let RunEvent::Exit = ev {
                if let Ok(mut g) = app.state::<Proc>().0.lock() {
                    if let Some(c) = g.as_mut() {
                        kill_tree(c);
                    }
                }
            }
        });
}

// SlaxxPAINT – Done by IT-DUMMKOPFEN – GPL-3.0-or-later
// The Rust side is deliberately small: native file dialogs, reading/writing
// files, a few image codecs the web view lacks, and the close guard.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::Cursor;
use std::sync::Mutex;

use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

#[derive(Default)]
struct AppState {
    guard: Mutex<bool>,
    pending_files: Mutex<Vec<String>>,
}

#[derive(serde::Deserialize)]
struct Filter {
    name: String,
    extensions: Vec<String>,
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            let hex = &s[i + 1..i + 3];
            if let Ok(v) = u8::from_str_radix(hex, 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn header(request: &Request<'_>, name: &str) -> Option<String> {
    request
        .headers()
        .get(name)
        .and_then(|v| v.to_str().ok())
        .map(percent_decode)
}

fn raw_body<'a>(request: &'a Request<'_>) -> Result<&'a [u8], String> {
    match request.body() {
        InvokeBody::Raw(data) => Ok(data.as_slice()),
        _ => Err("expected binary body".into()),
    }
}

#[tauri::command]
async fn open_dialog(app: AppHandle, title: String, filters: Vec<Filter>) -> Option<String> {
    let mut b = app.dialog().file().set_title(title);
    for f in &filters {
        let ex: Vec<&str> = f.extensions.iter().map(|s| s.as_str()).collect();
        b = b.add_filter(f.name.clone(), &ex);
    }
    b.blocking_pick_file()
        .and_then(|p| p.into_path().ok())
        .map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
async fn save_dialog(
    app: AppHandle,
    title: String,
    file_name: String,
    filters: Vec<Filter>,
) -> Option<String> {
    let mut b = app.dialog().file().set_title(title).set_file_name(file_name);
    for f in &filters {
        let ex: Vec<&str> = f.extensions.iter().map(|s| s.as_str()).collect();
        b = b.add_filter(f.name.clone(), &ex);
    }
    b.blocking_save_file()
        .and_then(|p| p.into_path().ok())
        .map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
fn read_file(path: String) -> Result<Response, String> {
    std::fs::read(&path).map(Response::new).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_file(request: Request<'_>) -> Result<(), String> {
    let path = header(&request, "x-path").ok_or("missing path")?;
    let data = raw_body(&request)?;
    let tmp = format!("{}.slxtmp", path);
    std::fs::write(&tmp, data).map_err(|e| e.to_string())?;
    if std::fs::rename(&tmp, &path).is_err() {
        let _ = std::fs::remove_file(&path);
        std::fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn file_exists(path: String) -> bool {
    std::path::Path::new(&path).exists()
}

#[tauri::command]
fn delete_file(path: String) -> Result<(), String> {
    if std::path::Path::new(&path).exists() {
        std::fs::remove_file(&path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn data_dir(app: AppHandle) -> Result<String, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.to_string_lossy().to_string())
}

/// Encode RGBA pixels (body) to webp (lossless), tiff or tga.
#[tauri::command]
fn encode_image(request: Request<'_>) -> Result<Response, String> {
    let w: u32 = header(&request, "x-width").and_then(|v| v.parse().ok()).ok_or("width")?;
    let h: u32 = header(&request, "x-height").and_then(|v| v.parse().ok()).ok_or("height")?;
    let fmt = header(&request, "x-format").unwrap_or_else(|| "webp".into());
    let data = raw_body(&request)?;
    if data.len() != (w as usize) * (h as usize) * 4 {
        return Err("size mismatch".into());
    }
    let mut out: Vec<u8> = Vec::new();
    match fmt.as_str() {
        "webp" => {
            image::codecs::webp::WebPEncoder::new_lossless(&mut out)
                .encode(data, w, h, image::ExtendedColorType::Rgba8)
                .map_err(|e| e.to_string())?;
        }
        "tiff" | "tga" => {
            let img = image::RgbaImage::from_raw(w, h, data.to_vec()).ok_or("buffer")?;
            let format = if fmt == "tiff" { image::ImageFormat::Tiff } else { image::ImageFormat::Tga };
            image::DynamicImage::ImageRgba8(img)
                .write_to(&mut Cursor::new(&mut out), format)
                .map_err(|e| e.to_string())?;
        }
        _ => return Err("unknown format".into()),
    }
    Ok(Response::new(out))
}

/// Decode an image file (body) to RGBA. Result: 4 bytes width (LE), 4 bytes height (LE), pixels.
#[tauri::command]
fn decode_image(request: Request<'_>) -> Result<Response, String> {
    let data = raw_body(&request)?;
    let img = image::load_from_memory(data).map_err(|e| e.to_string())?.to_rgba8();
    let (w, h) = img.dimensions();
    let mut out = Vec::with_capacity(8 + (w * h * 4) as usize);
    out.extend_from_slice(&w.to_le_bytes());
    out.extend_from_slice(&h.to_le_bytes());
    out.extend_from_slice(img.as_raw());
    Ok(Response::new(out))
}

#[tauri::command]
fn startup_files(state: State<'_, AppState>) -> Vec<String> {
    let mut list: Vec<String> = std::env::args()
        .skip(1)
        .filter(|a| !a.starts_with('-') && std::path::Path::new(a).is_file())
        .collect();
    let mut pending = state.pending_files.lock().unwrap();
    list.extend(pending.drain(..));
    list
}

/// CI smoke test: path for the result file (env SLAXX_SMOKE)
#[tauri::command]
fn smoke_path() -> Option<String> {
    std::env::var("SLAXX_SMOKE").ok()
}

#[tauri::command]
fn set_close_guard(state: State<'_, AppState>, on: bool) {
    *state.guard.lock().unwrap() = on;
}

#[tauri::command]
fn quit_app(app: AppHandle, state: State<'_, AppState>) {
    *state.guard.lock().unwrap() = false;
    app.exit(0);
}

fn main() {
    let builder = tauri::Builder::default();
    // our own shortcuts (Cmd+Z, Cmd+C, …) must reach the web view, so no default macOS menu
    #[cfg(target_os = "macos")]
    let builder = builder.enable_macos_default_menu(false);
    let app = builder
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppState>();
                let guarded = *state.guard.lock().unwrap();
                if guarded {
                    api.prevent_close();
                    let _ = window.emit("slaxx-close-requested", ());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            open_dialog,
            save_dialog,
            read_file,
            write_file,
            file_exists,
            delete_file,
            data_dir,
            encode_image,
            decode_image,
            startup_files,
            smoke_path,
            set_close_guard,
            quit_app
        ])
        .build(tauri::generate_context!())
        .expect("error while building SlaxxPAINT");

    app.run(|_handle, _event| {
        if let tauri::RunEvent::ExitRequested { api, .. } = &_event {
            let state = _handle.state::<AppState>();
            let guarded = *state.guard.lock().unwrap();
            if guarded {
                api.prevent_exit();
                let _ = _handle.emit("slaxx-close-requested", ());
            }
        }
        #[cfg(any(target_os = "macos", target_os = "ios"))]
        if let tauri::RunEvent::Opened { urls } = &_event {
            let files: Vec<String> = urls
                .iter()
                .filter_map(|u| u.to_file_path().ok())
                .map(|p| p.to_string_lossy().to_string())
                .collect();
            if !files.is_empty() {
                let state = _handle.state::<AppState>();
                state.pending_files.lock().unwrap().extend(files.clone());
                let _ = _handle.emit("slaxx-open-files", files);
            }
        }
    });
}

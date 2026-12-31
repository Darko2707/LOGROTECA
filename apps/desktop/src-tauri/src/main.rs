// Evita ventana de consola adicional en Windows en builds de release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{Emitter, Manager, WindowEvent};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

#[tauri::command]
fn toggle_overlay(app: tauri::AppHandle) -> Result<bool, String> {
    if let Some(win) = app.get_webview_window("overlay") {
        let visible = win.is_visible().map_err(|e| e.to_string())?;
        if visible {
            win.hide().map_err(|e| e.to_string())?;
            Ok(false)
        } else {
            win.show().map_err(|e| e.to_string())?;
            let _ = win.set_focus();
            Ok(true)
        }
    } else {
        Err("Ventana overlay no encontrada".to_string())
    }
}

fn main() {
    let toggle_shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyL);
    let sync_shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyS);

    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![toggle_overlay])
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    if shortcut == &toggle_shortcut {
                        if let Some(win) = app.get_webview_window("overlay") {
                            if win.is_visible().unwrap_or(false) {
                                let _ = win.hide();
                            } else {
                                let _ = win.show();
                                let _ = win.set_focus();
                            }
                        }
                    } else if shortcut == &sync_shortcut {
                        let _ = app.emit("logroteca:quick-sync", ());
                    }
                })
                .build(),
        )
        .setup(move |app| {
            let _ = app.global_shortcut().register(toggle_shortcut);
            let _ = app.global_shortcut().register(sync_shortcut);
            Ok(())
        })
        .on_window_event(|window, event| {
            // Al cerrar con la X la ventana principal, cerrar la app por completo
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { .. } = event {
                    window.app_handle().exit(0);
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error al iniciar la aplicación de escritorio Logroteca");
}

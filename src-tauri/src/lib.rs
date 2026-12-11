use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_updater::UpdaterExt;

const OVERLAY: &str = "overlay";

/// Atalho para mostrar/ocultar o overlay: Ctrl+Shift+Espaço.
fn toggle_shortcut() -> Shortcut {
    Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::Space)
}

fn toggle_overlay(app: &AppHandle) {
    if let Some(win) = app.get_webview_window(OVERLAY) {
        if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
        } else {
            let _ = win.show();
            let _ = win.set_focus();
        }
    }
}

/// Procura uma versão nova nas Releases do GitHub; se houver, baixa, instala e reinicia.
async fn check_for_update(app: AppHandle) -> tauri_plugin_updater::Result<()> {
    let _ = app.emit("update-status", "Procurando atualizações…");
    match app.updater()?.check().await? {
        Some(update) => {
            let _ = app.emit("update-status", format!("Baixando versão {}…", update.version));
            update.download_and_install(|_, _| {}, || {}).await?;
            app.restart();
        }
        None => {
            let _ = app.emit("update-status", "Você está na versão mais recente.");
        }
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() == ShortcutState::Pressed && shortcut == &toggle_shortcut() {
                        toggle_overlay(app);
                    }
                })
                .build(),
        )
        .setup(|app| {
            app.global_shortcut().register(toggle_shortcut())?;

            let toggle = MenuItem::with_id(app, "toggle", "Mostrar/ocultar (Ctrl+Shift+Espaço)", true, None::<&str>)?;
            let update = MenuItem::with_id(app, "update", "Procurar atualizações", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Sair", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&toggle, &update, &quit])?;

            let mut tray = TrayIconBuilder::new()
                .tooltip("OverlayPOE2")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "toggle" => toggle_overlay(app),
                    "update" => {
                        let handle = app.clone();
                        tauri::async_runtime::spawn(async move {
                            if let Err(e) = check_for_update(handle.clone()).await {
                                let _ = handle.emit("update-status", format!("Erro ao atualizar: {e}"));
                            }
                        });
                    }
                    "quit" => app.exit(0),
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if let Err(e) = check_for_update(handle.clone()).await {
                    let _ = handle.emit("update-status", format!("Erro ao atualizar: {e}"));
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o OverlayPOE2");
}

use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager,
};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_updater::UpdaterExt;

const OVERLAY: &str = "overlay";
const MENU: &str = "menu";

/// Atalho para abrir/fechar o menu: Ctrl+Shift+Espaço.
fn toggle_shortcut() -> Shortcut {
    Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::Space)
}

/// Atalho do price check: Ctrl+D.
fn pricecheck_shortcut() -> Shortcut {
    Shortcut::new(Some(Modifiers::CONTROL), Code::KeyD)
}

/// Envia um único Ctrl+C para o jogo (uma tecla apertada = uma ação).
#[cfg(windows)]
fn send_copy() {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{keybd_event, KEYEVENTF_KEYUP, VK_CONTROL};
    const VK_C: u8 = 0x43;
    unsafe {
        keybd_event(VK_CONTROL as u8, 0, 0, 0);
        keybd_event(VK_C, 0, 0, 0);
        keybd_event(VK_C, 0, KEYEVENTF_KEYUP, 0);
        keybd_event(VK_CONTROL as u8, 0, KEYEVENTF_KEYUP, 0);
    }
}

#[cfg(not(windows))]
fn send_copy() {}

/// Copia o item sob o mouse, mostra o overlay e avisa a interface para ler a área de transferência.
fn price_check(app: AppHandle) {
    std::thread::spawn(move || {
        let _ = app.clipboard().write_text("");
        std::thread::sleep(std::time::Duration::from_millis(40));
        send_copy();
        std::thread::sleep(std::time::Duration::from_millis(150));
        if let Some(win) = app.get_webview_window(OVERLAY) {
            let _ = win.show();
            let _ = win.set_focus();
        }
        let _ = app.emit("price-check", ());
    });
}

fn toggle_window(app: &AppHandle, label: &str) {
    if let Some(win) = app.get_webview_window(label) {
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

/// Chamado pelo botão "Procurar atualizações" do menu.
#[tauri::command]
async fn check_updates(app: AppHandle) {
    if let Err(e) = check_for_update(app.clone()).await {
        let _ = app.emit("update-status", format!("Erro ao atualizar: {e}"));
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    if shortcut == &toggle_shortcut() {
                        toggle_window(app, MENU);
                    } else if shortcut == &pricecheck_shortcut() {
                        price_check(app.clone());
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![check_updates])
        .setup(|app| {
            app.global_shortcut().register(toggle_shortcut())?;
            app.global_shortcut().register(pricecheck_shortcut())?;

            let toggle = MenuItem::with_id(app, "toggle", "Abrir/fechar menu (Ctrl+Shift+Espaço)", true, None::<&str>)?;
            let update = MenuItem::with_id(app, "update", "Procurar atualizações", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Sair", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&toggle, &update, &quit])?;

            let mut tray = TrayIconBuilder::new()
                .tooltip("OverlayPOE2")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "toggle" => toggle_window(app, MENU),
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

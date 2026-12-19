use std::sync::Mutex;

use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager,
};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_updater::UpdaterExt;

const MENU: &str = "menu";

/// Atalhos atuais (o menu pode trocá-los em tempo de execução).
struct Shortcuts {
    price: Mutex<Shortcut>,
    menu: Mutex<Shortcut>,
}

/// Padrão do price check: Alt+E.
fn default_price() -> Shortcut {
    Shortcut::new(Some(Modifiers::ALT), Code::KeyE)
}

/// Padrão do menu: Ctrl+Shift+Espaço.
fn default_menu() -> Shortcut {
    Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::Space)
}

/// Envia um único Ctrl+Alt+C ao jogo: a cópia "avançada", que traz tier e tipo de cada mod.
/// (uma tecla apertada = uma ação)
#[cfg(windows)]
fn send_copy() {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        keybd_event, KEYEVENTF_KEYUP, VK_CONTROL, VK_MENU,
    };
    const VK_C: u8 = 0x43;
    unsafe {
        keybd_event(VK_CONTROL as u8, 0, 0, 0);
        keybd_event(VK_MENU as u8, 0, 0, 0);
        keybd_event(VK_C, 0, 0, 0);
        keybd_event(VK_C, 0, KEYEVENTF_KEYUP, 0);
        keybd_event(VK_MENU as u8, 0, KEYEVENTF_KEYUP, 0);
        keybd_event(VK_CONTROL as u8, 0, KEYEVENTF_KEYUP, 0);
    }
}

#[cfg(not(windows))]
fn send_copy() {}

/// Copia o item sob o mouse e avisa a interface para ler a área de transferência.
/// Quem decide mostrar a janela é a interface: só aparece se de fato veio um item.
fn price_check(app: AppHandle) {
    std::thread::spawn(move || {
        let _ = app.clipboard().write_text("");
        std::thread::sleep(std::time::Duration::from_millis(40));
        send_copy();
        std::thread::sleep(std::time::Duration::from_millis(150));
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

fn apply_shortcuts(app: &AppHandle, price: Shortcut, menu: Shortcut) -> Result<(), String> {
    let gs = app.global_shortcut();
    gs.unregister_all().map_err(|e| e.to_string())?;
    gs.register(price.clone()).map_err(|e| format!("price check: {e}"))?;
    gs.register(menu.clone()).map_err(|e| format!("menu: {e}"))?;
    let st = app.state::<Shortcuts>();
    *st.price.lock().unwrap() = price;
    *st.menu.lock().unwrap() = menu;
    Ok(())
}

/// Troca os atalhos globais. Texto no formato "Alt+KeyE", "Ctrl+Shift+Space".
#[tauri::command]
fn set_shortcuts(app: AppHandle, price: String, menu: String) -> Result<(), String> {
    let p: Shortcut = price
        .parse()
        .map_err(|e| format!("Atalho inválido ({price}): {e}"))?;
    let m: Shortcut = menu
        .parse()
        .map_err(|e| format!("Atalho inválido ({menu}): {e}"))?;
    if p == m {
        return Err("Os dois atalhos não podem ser iguais.".into());
    }
    let (old_p, old_m) = {
        let st = app.state::<Shortcuts>();
        let a = st.price.lock().unwrap().clone();
        let b = st.menu.lock().unwrap().clone();
        (a, b)
    };
    if let Err(e) = apply_shortcuts(&app, p, m) {
        let _ = apply_shortcuts(&app, old_p, old_m);
        return Err(format!(
            "Não consegui registrar o atalho (talvez outro programa já use): {e}"
        ));
    }
    Ok(())
}

/// Desliga os atalhos enquanto o menu grava uma tecla nova (senão o atalho antigo dispararia).
#[tauri::command]
fn pause_shortcuts(app: AppHandle) {
    let _ = app.global_shortcut().unregister_all();
}

/// Versão nova já encontrada (a barra do menu consulta isto ao abrir).
struct PendingUpdate(Mutex<Option<String>>);

/// Procura uma versão nova nas Releases do GitHub e avisa o menu. Não instala nada sozinho.
async fn check_update_status(app: AppHandle) {
    let result = match app.updater() {
        Ok(updater) => updater.check().await,
        Err(e) => {
            let _ = app.emit("update-status", format!("Erro ao procurar atualização: {e}"));
            return;
        }
    };
    match result {
        Ok(Some(update)) => {
            *app.state::<PendingUpdate>().0.lock().unwrap() = Some(update.version.clone());
            let _ = app.emit("update-available", update.version.clone());
            let _ = app.emit("update-status", format!("Atualização disponível: versão {}.", update.version));
        }
        Ok(None) => {
            let _ = app.emit("update-status", "Você está na versão mais recente.");
        }
        Err(e) => {
            let _ = app.emit("update-status", format!("Erro ao procurar atualização: {e}"));
        }
    }
}

/// Botão "Procurar atualizações" do menu.
#[tauri::command]
async fn check_updates(app: AppHandle) {
    let _ = app.emit("update-status", "Procurando atualizações…");
    check_update_status(app).await;
}

/// Versão nova já encontrada, se houver.
#[tauri::command]
fn pending_update(app: AppHandle) -> Option<String> {
    app.state::<PendingUpdate>().0.lock().unwrap().clone()
}

/// Botão "Reiniciar para atualizar": baixa, instala e reinicia o app.
#[tauri::command]
async fn install_update(app: AppHandle) -> Result<(), String> {
    let _ = app.emit("update-status", "Baixando atualização…");
    let found = app
        .updater()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    let Some(update) = found else {
        return Err("Nenhuma atualização disponível.".into());
    };
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(|e| e.to_string())?;
    app.restart();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(Shortcuts {
            price: Mutex::new(default_price()),
            menu: Mutex::new(default_menu()),
        })
        .manage(PendingUpdate(Mutex::new(None)))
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
                    let (price_sc, menu_sc) = {
                        let st = app.state::<Shortcuts>();
                        let a = st.price.lock().unwrap().clone();
                        let b = st.menu.lock().unwrap().clone();
                        (a, b)
                    };
                    if shortcut == &menu_sc {
                        toggle_window(app, MENU);
                    } else if shortcut == &price_sc {
                        price_check(app.clone());
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            check_updates,
            pending_update,
            install_update,
            set_shortcuts,
            pause_shortcuts
        ])
        .setup(|app| {
            let (p, m) = {
                let st = app.state::<Shortcuts>();
                let a = st.price.lock().unwrap().clone();
                let b = st.menu.lock().unwrap().clone();
                (a, b)
            };
            // Se outro programa já usa o atalho, o app abre mesmo assim; dá para trocar no menu.
            let _ = app.global_shortcut().register(p);
            let _ = app.global_shortcut().register(m);

            let toggle = MenuItem::with_id(app, "toggle", "Abrir/fechar menu", true, None::<&str>)?;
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
                            let _ = handle.emit("update-status", "Procurando atualizações…");
                            check_update_status(handle).await;
                        });
                    }
                    "quit" => app.exit(0),
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            // Procura atualização ao abrir e depois a cada 20 minutos.
            let handle = app.handle().clone();
            std::thread::spawn(move || -> () {
                loop {
                    tauri::async_runtime::block_on(check_update_status(handle.clone()));
                    std::thread::sleep(std::time::Duration::from_secs(20 * 60));
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o OverlayPOE2");
}

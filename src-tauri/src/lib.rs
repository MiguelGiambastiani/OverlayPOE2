use std::sync::atomic::{AtomicBool, Ordering};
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
const OVERLAY: &str = "overlay";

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

/// Modo click-through do menu: fica visível e por cima, mas cliques/scroll passam para o programa de trás.
struct ClickThrough(AtomicBool);

/// Atalho fixo que alterna entre "modo interativo" e "click-through": Ctrl+Shift+O.
fn click_through_shortcut() -> Shortcut {
    Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyO)
}

/// Liga/desliga o click-through do menu (recurso nativo: cursor events ignorados + janela que não ativa).
fn toggle_click_through(app: &AppHandle) {
    let Some(win) = app.get_webview_window(MENU) else { return };
    let on = !app.state::<ClickThrough>().0.load(Ordering::SeqCst);
    app.state::<ClickThrough>().0.store(on, Ordering::SeqCst);
    #[cfg(windows)]
    if let Ok(h) = win.hwnd() {
        fg::no_activate(h.0 as isize, on);
    }
    let _ = win.set_ignore_cursor_events(on);
    let _ = win.set_always_on_top(true);
    if on && !win.is_visible().unwrap_or(false) {
        let _ = win.show();
    }
    if !on {
        let _ = win.set_focus(); // voltou ao modo interativo
    }
    let _ = app.emit("click-through", on);
}

/// Janela do jogo (a que tinha o foco quando o atalho foi apertado), para devolver o foco a ela.
struct GameWindow(Mutex<isize>);

/// Controle de foco entre as janelas (só no Windows).
#[cfg(windows)]
mod fg {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindowThreadProcessId, SetForegroundWindow,
    };

    pub fn current() -> isize {
        unsafe { GetForegroundWindow() as isize }
    }

    /// A janela é do próprio overlay (mesmo processo)?
    pub fn is_own(h: isize) -> bool {
        let mut pid: u32 = 0;
        unsafe {
            GetWindowThreadProcessId(h as _, &mut pid);
        }
        pid == std::process::id()
    }

    pub fn focus(h: isize) {
        unsafe {
            SetForegroundWindow(h as _);
        }
    }

    /// WS_EX_NOACTIVATE: clicar na janela não tira o foco do programa de trás.
    pub fn no_activate(h: isize, on: bool) {
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            GetWindowLongPtrW, SetWindowLongPtrW, GWL_EXSTYLE, WS_EX_NOACTIVATE,
        };
        unsafe {
            let cur = GetWindowLongPtrW(h as _, GWL_EXSTYLE);
            let flag = WS_EX_NOACTIVATE as isize;
            let next = if on { cur | flag } else { cur & !flag };
            SetWindowLongPtrW(h as _, GWL_EXSTYLE, next);
        }
    }
}

#[cfg(not(windows))]
mod fg {
    pub fn current() -> isize {
        0
    }
    pub fn is_own(_h: isize) -> bool {
        false
    }
    pub fn focus(_h: isize) {}
    pub fn no_activate(_h: isize, _on: bool) {}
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
        let game = app.state::<GameWindow>();
        let now = fg::current();
        if now != 0 && !fg::is_own(now) {
            *game.0.lock().unwrap() = now;
        } else {
            // O overlay está com o foco: o Ctrl+Alt+C iria para ele e não para o jogo.
            // Devolve o foco ao jogo; se não der, esconde o overlay um instante.
            let g = *game.0.lock().unwrap();
            if g != 0 {
                fg::focus(g);
                std::thread::sleep(std::time::Duration::from_millis(120));
            }
            if fg::is_own(fg::current()) {
                if let Some(win) = app.get_webview_window(OVERLAY) {
                    let _ = win.hide();
                }
                std::thread::sleep(std::time::Duration::from_millis(150));
            }
        }
        let _ = app.clipboard().write_text("");
        std::thread::sleep(std::time::Duration::from_millis(40));
        send_copy();
        std::thread::sleep(std::time::Duration::from_millis(150));
        let _ = app.emit("price-check", ());
    });
}

/// Depois de mostrar o overlay, devolve o teclado ao jogo (o overlay só pega o foco se você clicar nele).
/// Abre a página de login do pathofexile.com numa janela própria e devolve o cookie POESESSID
/// assim que o usuário terminar de entrar (a senha nunca passa pelo overlay).
#[tauri::command]
async fn poe_login(app: AppHandle) -> Result<String, String> {
    use tauri::{Url, WebviewUrl, WebviewWindowBuilder};

    let login: Url = "https://www.pathofexile.com/login".parse().map_err(|e| format!("{e}"))?;
    let site: Url = "https://www.pathofexile.com/".parse().map_err(|e| format!("{e}"))?;
    if let Some(old) = app.get_webview_window("poelogin") {
        let _ = old.close();
    }
    let win = WebviewWindowBuilder::new(&app, "poelogin", WebviewUrl::External(login))
        .title("Entrar no Path of Exile")
        .inner_size(520.0, 760.0)
        .build()
        .map_err(|e| e.to_string())?;

    tauri::async_runtime::spawn_blocking(move || {
        for _ in 0..300 {
            std::thread::sleep(std::time::Duration::from_secs(1));
            let Some(w) = win.app_handle().get_webview_window("poelogin") else {
                return Err("A janela de login foi fechada.".to_string());
            };
            let Ok(url) = w.url() else { continue };
            let on_site = url.host_str() == Some("www.pathofexile.com");
            let path = url.path();
            // ainda na tela de login (ou no meio de um login externo): espera
            if !on_site || path.starts_with("/login") || path.starts_with("/oauth") {
                continue;
            }
            if let Ok(cookies) = w.cookies_for_url(site.clone()) {
                if let Some(c) = cookies.iter().find(|c| c.name() == "POESESSID" && !c.value().is_empty()) {
                    let value = c.value().to_string();
                    let _ = w.close();
                    return Ok(value);
                }
            }
        }
        let _ = win.close();
        Err("Tempo esgotado esperando o login.".to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn restore_game_focus(app: AppHandle) {
    let g = *app.state::<GameWindow>().0.lock().unwrap();
    if g != 0 {
        fg::focus(g);
    }
}

fn toggle_window(app: &AppHandle, label: &str) {
    if let Some(win) = app.get_webview_window(label) {
        if win.is_minimized().unwrap_or(false) {
            // minimizado: o atalho traz de volta
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_always_on_top(label == MENU || label == "overlay");
            let _ = win.set_focus();
        } else if label == MENU && win.is_visible().unwrap_or(false) && !win.is_focused().unwrap_or(true) {
            // aberto mas atrás de outro programa: o atalho traz para a frente
            let _ = win.set_always_on_top(true);
            let _ = win.set_focus();
        } else if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
        } else {
            let _ = win.show();
            let _ = win.set_always_on_top(true);
            let _ = win.set_focus();
        }
    }
}

fn apply_shortcuts(app: &AppHandle, price: Shortcut, menu: Shortcut) -> Result<(), String> {
    let gs = app.global_shortcut();
    gs.unregister_all().map_err(|e| e.to_string())?;
    gs.register(price.clone()).map_err(|e| format!("price check: {e}"))?;
    gs.register(menu.clone()).map_err(|e| format!("menu: {e}"))?;
    let _ = gs.register(click_through_shortcut());
    let st = app.state::<Shortcuts>();
    *st.price.lock().unwrap() = price;
    *st.menu.lock().unwrap() = menu;
    Ok(())
}

/// Troca os atalhos globais. Texto no formato "Alt+KeyE", "Ctrl+Shift+Space".
/// Quais atalhos globais o Windows aceitou registrar (outro programa pode estar usando o mesmo).
#[tauri::command]
fn shortcut_status(app: AppHandle) -> (bool, bool) {
    let st = app.state::<Shortcuts>();
    let p = st.price.lock().unwrap().clone();
    let m = st.menu.lock().unwrap().clone();
    let gs = app.global_shortcut();
    (gs.is_registered(p), gs.is_registered(m))
}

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
        // Menu grande: só fica por cima enquanto tem o foco; ao clicar em outro programa (Discord, navegador) vai para trás.
        .on_window_event(|window, event| {
            if window.label() == MENU {
                if let tauri::WindowEvent::Focused(focused) = event {
                    // em click-through o menu fica sempre por cima
                    let ct = window.app_handle().state::<ClickThrough>().0.load(Ordering::SeqCst);
                    if !ct {
                        let _ = window.set_always_on_top(*focused);
                    }
                }
            }
        })
        .manage(Shortcuts {
            price: Mutex::new(default_price()),
            menu: Mutex::new(default_menu()),
        })
        .manage(PendingUpdate(Mutex::new(None)))
        .manage(GameWindow(Mutex::new(0)))
        .manage(ClickThrough(AtomicBool::new(false)))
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
                    if shortcut == &click_through_shortcut() {
                        toggle_click_through(app);
                    } else if shortcut == &menu_sc {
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
            restore_game_focus,
            poe_login,
            install_update,
            set_shortcuts,
            shortcut_status,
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
            let _ = app.global_shortcut().register(click_through_shortcut());

            // O menu só fica por cima enquanto o foco está num programa do próprio overlay.
            // Em vez de depender dos eventos de foco (pouco confiáveis com WebView2), olha a janela ativa do Windows.
            #[cfg(windows)]
            {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    let mut top = false;
                    let mut pending = 0u8;
                    loop {
                        std::thread::sleep(std::time::Duration::from_millis(150));
                        if handle.state::<ClickThrough>().0.load(Ordering::SeqCst) {
                            top = true;
                            pending = 0;
                            continue;
                        }
                        let Some(win) = handle.get_webview_window(MENU) else { continue };
                        if !win.is_visible().unwrap_or(false) {
                            continue;
                        }
                        let want = fg::is_own(fg::current());
                        if want == top {
                            pending = 0;
                        } else {
                            pending += 1;
                            if pending >= 2 {
                                let _ = win.set_always_on_top(want);
                                top = want;
                                pending = 0;
                            }
                        }
                    }
                });
            }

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

            // Procura atualização ao abrir e depois a cada 5 minutos.
            let handle = app.handle().clone();
            std::thread::spawn(move || -> () {
                loop {
                    tauri::async_runtime::block_on(check_update_status(handle.clone()));
                    std::thread::sleep(std::time::Duration::from_secs(5 * 60));
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o OverlayPOE2");
}

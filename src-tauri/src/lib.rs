use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Mutex;

use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager,
};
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

    // Título observado no cliente do PoE2 para Windows.
    // Verificamos a janela pelo Windows, sem ler memória nem arquivos do jogo.
    pub fn is_game(h: isize) -> bool {
        use windows_sys::Win32::UI::WindowsAndMessaging::GetWindowTextW;
        if h == 0 || is_own(h) {
            return false;
        }
        let mut text = [0u16; 128];
        let len = unsafe { GetWindowTextW(h as _, text.as_mut_ptr(), text.len() as i32) };
        len > 0 && text[..len as usize].iter().copied().eq("Path of Exile 2".encode_utf16())
    }

    pub fn is_price_window(app: &tauri::AppHandle, active: isize) -> bool {
        use tauri::Manager;
        app.get_webview_window("overlay")
            .and_then(|win| win.hwnd().ok())
            .is_some_and(|h| h.0 as isize == active)
    }

    pub fn clipboard_sequence() -> u32 {
        unsafe { windows_sys::Win32::System::DataExchange::GetClipboardSequenceNumber() }
    }

    // Ao remover TOPMOST, o Windows pode manter a janela acima da janela ativa.
    // Coloca o menu imediatamente depois dela sem mudar foco, tamanho ou posição.
    pub fn lower_menu(h: isize, active: isize) {
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            SetWindowPos, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOOWNERZORDER,
        };
        let flags = SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER;
        if h == 0 || active == 0 || current() != active || is_own(active) {
            return;
        }
        unsafe {
            SetWindowPos(h as _, active as _, 0, 0, 0, 0, flags);
        }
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
    pub fn is_game(_h: isize) -> bool { false }
    pub fn is_price_window(_app: &tauri::AppHandle, _active: isize) -> bool { false }
    pub fn clipboard_sequence() -> u32 { 0 }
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

// Só o número da tentativa e o estágio circulam no diagnóstico do menu.
// Uma tentativa nova também invalida o trabalho pendente da anterior.
static PRICE_ATTEMPT: AtomicU32 = AtomicU32::new(0);

fn price_stage(app: &AppHandle, attempt: u32, stage: &'static str) {
    let _ = app.emit("price-stage", (attempt, stage));
}

fn price_check(app: AppHandle, alt_e: bool) {
    let attempt = PRICE_ATTEMPT.fetch_add(1, Ordering::SeqCst).wrapping_add(1);
    let active = fg::current();
    price_stage(&app, attempt, "received");
    let game = app.state::<GameWindow>();
    let target = if fg::is_game(active) {
        *game.0.lock().unwrap() = active;
        active
    } else if fg::is_own(active) && fg::is_price_window(&app, active)
    {
        *game.0.lock().unwrap()
    } else {
        price_stage(&app, attempt, "outside");
        return;
    };
    if !fg::is_game(target) {
        price_stage(&app, attempt, "focus");
        return;
    }
    std::thread::spawn(move || {
        if active != target {
            if fg::current() != active {
                price_stage(&app, attempt, "focus");
                return;
            }
            fg::focus(target);
            std::thread::sleep(std::time::Duration::from_millis(120));
        } else if alt_e {
            // Pausa que antecedia a cópia na 0.18.2, sem limpar o clipboard.
            std::thread::sleep(std::time::Duration::from_millis(40));
        }
        if PRICE_ATTEMPT.load(Ordering::SeqCst) != attempt { return; }
        // Não limpar a área de transferência. Só ler se houve uma cópia nova.
        let before = fg::clipboard_sequence();
        if !fg::is_game(target) || fg::current() != target {
            price_stage(&app, attempt, "focus");
            return;
        }
        if before == 0 {
            price_stage(&app, attempt, "clipboard");
            return;
        }
        send_copy();
        price_stage(&app, attempt, "sent");
        let delay = if alt_e { 250 } else { 150 };
        std::thread::sleep(std::time::Duration::from_millis(delay));
        if PRICE_ATTEMPT.load(Ordering::SeqCst) != attempt { return; }
        let after = fg::clipboard_sequence();
        if fg::current() != target || !fg::is_game(target) {
            price_stage(&app, attempt, "focus");
        } else if after == 0 || before == after {
            price_stage(&app, attempt, if after == 0 { "clipboard" } else { "unchanged" });
            let _ = app.emit("price-empty", attempt);
        } else {
            price_stage(&app, attempt, "copied");
            if app.emit("price-check", attempt).is_err() {
                price_stage(&app, attempt, "panel_error");
            }
        }
    });
}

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
    if fg::is_price_window(&app, fg::current()) && fg::is_game(g) {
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
fn shortcut_status(app: AppHandle, price: Option<String>) -> (bool, bool) {
    let st = app.state::<Shortcuts>();
    let p = st.price.lock().unwrap().clone();
    let m = st.menu.lock().unwrap().clone();
    let gs = app.global_shortcut();
    let matches = price.map(|s| s.parse::<Shortcut>().ok().as_ref() == Some(&p)).unwrap_or(true);
    (matches && gs.is_registered(p), gs.is_registered(m))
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
                        price_check(app.clone(), shortcut == &default_price());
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

            // Uma única rotina decide quando o menu precisa sair da frente.
            // Em vez de depender dos eventos de foco (pouco confiáveis com WebView2), olha a janela ativa do Windows.
            #[cfg(windows)]
            {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    let mut last = None;
                    let mut candidate = None;
                    loop {
                        std::thread::sleep(std::time::Duration::from_millis(150));
                        let Some(win) = handle.get_webview_window(MENU) else { continue };
                        if handle.state::<ClickThrough>().0.load(Ordering::SeqCst)
                            || !win.is_visible().unwrap_or(false) || win.is_minimized().unwrap_or(false)
                        {
                            last = None;
                            candidate = None;
                            continue;
                        }
                        let active = fg::current();
                        if active == 0 {
                            candidate = None;
                            continue;
                        }
                        // Só o próprio menu precisa de prioridade. O price check é independente.
                        let Ok(hwnd) = win.hwnd() else { continue };
                        let menu = hwnd.0 as isize;
                        let want = active == menu;
                        let state = (active, want);
                        if candidate != Some(state) {
                            candidate = Some(state);
                            continue;
                        }
                        if last == Some(want) || handle.state::<ClickThrough>().0.load(Ordering::SeqCst) {
                            continue;
                        }
                        if win.set_always_on_top(want).is_err() {
                            continue;
                        }
                        if !want && !fg::is_own(active) {
                            fg::lower_menu(menu, active);
                        }
                        last = Some(want);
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

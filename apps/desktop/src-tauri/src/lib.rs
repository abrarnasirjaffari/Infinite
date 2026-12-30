use serde::Serialize;
use std::sync::Mutex;
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, State, WindowEvent,
};
use tauri_plugin_notification::NotificationExt;

const TRAY_ID: &str = "infinite-tray";

struct TrayState {
    status_item: Mutex<Option<MenuItem<tauri::Wry>>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopInfo {
    runtime: &'static str,
    os: &'static str,
    arch: &'static str,
    version: &'static str,
    tray_enabled: bool,
    notifications_enabled: bool,
}

fn focus_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
    }
}

#[tauri::command]
fn get_desktop_info() -> DesktopInfo {
    DesktopInfo {
        runtime: "tauri-v2",
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        version: env!("CARGO_PKG_VERSION"),
        tray_enabled: true,
        notifications_enabled: true,
    }
}

fn sanitize_ipc_text(raw: &str, max_chars: usize) -> String {
    raw.chars()
        .filter(|c| !c.is_control() || *c == ' ')
        .take(max_chars)
        .collect::<String>()
        .trim()
        .to_string()
}

fn sanitize_usd(value: f64) -> Option<f64> {
    if value.is_finite() && (0.0..=100_000.0).contains(&value) {
        Some((value * 100.0).round() / 100.0)
    } else {
        None
    }
}

#[tauri::command]
fn send_approval_alert(
    app: AppHandle,
    state: State<'_, TrayState>,
    title: String,
    body: String,
    task_id: Option<String>,
    estimated_cost_usd: Option<f64>,
) -> Result<String, String> {
    let clean_title = sanitize_ipc_text(&title, 120);
    if clean_title.is_empty() {
        return Err("Alert title cannot be empty.".into());
    }
    let clean_body = sanitize_ipc_text(&body, 320);
    let clean_task_id = task_id
        .map(|id| sanitize_ipc_text(&id, 64))
        .filter(|id| !id.is_empty());

    let cost_tag = estimated_cost_usd
        .and_then(sanitize_usd)
        .map(|c| format!(" (${c:.2})"))
        .unwrap_or_default();
    let full_title = format!("Approval Firewall{cost_tag} — {clean_title}");
    let full_body = match clean_task_id {
        Some(id) => format!("{clean_body} · Task {id}"),
        None => clean_body,
    };

    app.notification()
        .builder()
        .title(&full_title)
        .body(&full_body)
        .show()
        .map_err(|e| format!("Failed to display OS approval notification: {e}"))?;

    if let Ok(guard) = state.status_item.lock() {
        if let Some(item) = guard.as_ref() {
            let _ = item.set_text(format!("Approval Waiting: {clean_title}"));
        }
    }
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_tooltip(Some(format!("Infinite — {full_title}")));
    }

    Ok("sent".into())
}

#[tauri::command]
fn send_budget_warning_alert(
    app: AppHandle,
    state: State<'_, TrayState>,
    spent_usd: f64,
    budget_cap_usd: f64,
    pct: u32,
) -> Result<String, String> {
    let safe_spent = sanitize_usd(spent_usd).unwrap_or(0.0);
    let safe_cap = sanitize_usd(budget_cap_usd).unwrap_or(15.0).max(1.0);
    let safe_pct = pct.min(100);

    let (title, body) = if safe_pct >= 100 {
        (
            format!("Infinite — 100% Budget Hard Stop (${safe_spent:.2} / ${safe_cap:.2})"),
            "Spending frozen automatically with 0 active Sprite workers.".to_string(),
        )
    } else {
        (
            format!("Infinite — {safe_pct}% Budget Warning (${safe_spent:.2} / ${safe_cap:.2})"),
            "Approaching hard budget cap. Review or adjust cap in Proof & Budget.".to_string(),
        )
    };

    app.notification()
        .builder()
        .title(&title)
        .body(&body)
        .show()
        .map_err(|e| format!("Failed to display OS budget warning: {e}"))?;

    if let Ok(guard) = state.status_item.lock() {
        if let Some(item) = guard.as_ref() {
            let _ = item.set_text(format!("Budget {safe_pct}% · ${safe_spent:.2} / ${safe_cap:.2}"));
        }
    }
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_tooltip(Some(title));
    }

    Ok("sent".into())
}

#[tauri::command]
fn update_tray_status(
    app: AppHandle,
    state: State<'_, TrayState>,
    status_label: String,
    pending_approvals: u32,
    budget_pct: u32,
) -> Result<(), String> {
    let clean_label = {
        let s = sanitize_ipc_text(&status_label, 96);
        if s.is_empty() { "Ready".to_string() } else { s }
    };
    let safe_pending = pending_approvals.min(999);
    let safe_pct = budget_pct.min(100);

    let display = if safe_pending > 0 {
        format!("Approval Firewall ({safe_pending}) · {clean_label}")
    } else if safe_pct >= 100 {
        format!("Budget 100% Hard Stop · {clean_label}")
    } else if safe_pct >= 80 {
        format!("Budget {safe_pct}% Warning · {clean_label}")
    } else {
        format!("Infinite · {clean_label} ({safe_pct}% budget)")
    };

    if let Ok(guard) = state.status_item.lock() {
        if let Some(item) = guard.as_ref() {
            let _ = item.set_text(&display);
        }
    }
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let _ = tray.set_tooltip(Some(display));
    }

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .manage(TrayState {
            status_item: Mutex::new(None),
        })
        .setup(|app| {
            let status_item = MenuItem::with_id(
                app,
                "status",
                "Infinite · Fly.io Sprite Ready",
                false,
                None::<&str>,
            )?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let open_item = MenuItem::with_id(
                app,
                "open",
                "Open Command Center",
                true,
                None::<&str>,
            )?;
            let approvals_item = MenuItem::with_id(
                app,
                "approvals",
                "Open Approval Firewall",
                true,
                None::<&str>,
            )?;
            let budget_item = MenuItem::with_id(
                app,
                "budget",
                "Open Proof & Budget",
                true,
                None::<&str>,
            )?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let test_alert_item = MenuItem::with_id(
                app,
                "test-alert",
                "Send Test OS Approval Alert",
                true,
                None::<&str>,
            )?;
            let emergency_stop_item = MenuItem::with_id(
                app,
                "emergency-stop",
                "Emergency Stop (0 Active Workers)",
                true,
                None::<&str>,
            )?;
            let sep3 = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Infinite", true, None::<&str>)?;

            {
                let tray_state = app.state::<TrayState>();
                if let Ok(mut guard) = tray_state.status_item.lock() {
                    *guard = Some(status_item.clone());
                };
            }

            let menu = Menu::with_items(
                app,
                &[
                    &status_item,
                    &sep1,
                    &open_item,
                    &approvals_item,
                    &budget_item,
                    &sep2,
                    &test_alert_item,
                    &emergency_stop_item,
                    &sep3,
                    &quit_item,
                ],
            )?;

            let mut tray_builder = TrayIconBuilder::with_id(TRAY_ID)
                .menu(&menu)
                .tooltip("Infinite — Never-Stop Agent + Approval Firewall")
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => {
                        focus_main_window(app);
                        let _ = app.emit("infinite://navigate", "chat");
                    }
                    "approvals" => {
                        focus_main_window(app);
                        let _ = app.emit("infinite://navigate", "approvals");
                    }
                    "budget" => {
                        focus_main_window(app);
                        let _ = app.emit("infinite://navigate", "library");
                    }
                    "test-alert" => {
                        let _ = app
                            .notification()
                            .builder()
                            .title("Approval Firewall — Native OS Alert Ready")
                            .body("Fly.io Sprite snapshots armed · 0 raw keys in VM · Approve Once or Undo from tray.")
                            .show();
                    }
                    "emergency-stop" => {
                        focus_main_window(app);
                        let _ = app.emit("infinite://emergency-stop", "tray");
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        focus_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let _tray = tray_builder.build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            // Keep tray alive when closing the main window so OS Approval alerts continue
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_desktop_info,
            send_approval_alert,
            send_budget_warning_alert,
            update_tray_status,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Infinite Tauri v2 desktop application");
}

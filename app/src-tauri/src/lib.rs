mod commands;
mod grafic;
mod state;

use state::AppState;

pub fn run() {
    let state = AppState::open();
    let grafic_root = state.data_dir.as_ref().map(|dir| dir.join("grafic"));

    tauri::Builder::default()
        .manage(state)
        .register_uri_scheme_protocol("grafic", move |_ctx, request| {
            grafic::serve(grafic_root.as_deref(), &request)
        })
        .invoke_handler(tauri::generate_handler![
            commands::catalog_tables,
            commands::catalog_rows,
            commands::catalog_facets,
            commands::catalog_record,
            commands::catalog_save,
            commands::catalog_discard,
            commands::catalog_links,
            commands::quest_route,
            commands::quest_choices,
            commands::quest_projects,
            commands::quest_save,
            commands::quest_delete,
            commands::quest_plan,
            commands::quest_export,
            commands::world_info,
            commands::list_rooms,
            commands::load_room,
            commands::new_room_id,
            commands::validate_room,
            commands::save_room,
            commands::delete_room,
        ])
        .run(tauri::generate_context!())
        .expect("не удалось запустить приложение");
}

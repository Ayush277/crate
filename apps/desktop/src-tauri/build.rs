const COMMANDS: &[&str] = &[
    "ai_open",
    "ai_bounds",
    "ai_hide",
    "ai_show",
    "ai_reload",
    "ai_close",
    "lib_snapshot",
    "lib_put_files",
    "lib_put_folders",
    "lib_get_draft",
    "lib_put_draft",
    "lib_delete_draft",
    "lib_get_annotations",
    "lib_put_annotations",
    "lib_delete_annotations",
    "lib_put_bytes",
    "lib_stage_bytes",
    "lib_commit_content",
    "lib_get_bytes",
    "lib_delete_bytes",
    "lib_delete_forever",
    "lib_erase_all",
    "lib_usage",
    "reveal_library",
    "pick_files",
    "read_granted",
    "save_dialog",
    "write_granted",
    "conn_list",
    "conn_add",
    "conn_remove",
    "conn_list_dir",
    "conn_read_file",
    "conn_reveal",
];

fn main() {
    // Listing the commands makes Tauri check every call against the window's capabilities.
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)),
    )
    .expect("failed to run the Tauri build script");
}

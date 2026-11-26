#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `my-island.exe --hook <agent> --event <name>`: forward a coding agent's hook event to the
    // running island and exit, without starting the app (see hook.rs).
    let args: Vec<String> = std::env::args().collect();
    if args.get(1).is_some_and(|a| a == "--hook") {
        my_island_lib::hook_main(&args[1..]);
        return;
    }
    // Run by the uninstaller (windows/hooks.nsh): undo what My Island set up outside its folder.
    if args.get(1).is_some_and(|a| a == "--uninstall-cleanup") {
        my_island_lib::uninstall_cleanup();
        return;
    }
    my_island_lib::run()
}

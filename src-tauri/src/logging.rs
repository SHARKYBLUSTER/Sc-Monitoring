pub fn event(event: &'static str) {
    eprintln!("[sc-monitoring] {event}");
}

/// Message de diagnostic dynamique (codes d'erreur OS, statuts d'écouteurs).
/// Jamais de secret : uniquement des codes et états techniques.
pub fn detail(message: &str) {
    eprintln!("[sc-monitoring] {message}");
}

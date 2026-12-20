use std::path::Path;

/// Уже существующий файл черновиков не должен быть исходной игровой базой.
pub fn check_sidecar(source: &Path, sidecar: &Path) -> std::io::Result<()> {
    if !sidecar.exists() {
        return Ok(());
    }
    if source.canonicalize()? == sidecar.canonicalize()? || same_file::is_same_file(source, sidecar)? {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidInput,
            "editor.db must not alias world.db",
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};
    #[test]
    fn rejects_same_path_and_hard_link() {
        let root = std::env::temp_dir().join(format!(
            "magic-sidecar-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(&root).unwrap();
        let source = root.join("world.db");
        std::fs::write(&source, b"source").unwrap();
        let sidecar = root.join("editor.db");
        assert!(check_sidecar(&source, &source).is_err());
        assert!(check_sidecar(&source, &sidecar).is_ok());
        std::fs::hard_link(&source, &sidecar).unwrap();
        assert!(check_sidecar(&source, &sidecar).is_err());
        std::fs::remove_file(sidecar).unwrap();
        std::fs::remove_file(source).unwrap();
        std::fs::remove_dir(root).unwrap();
    }
}

"""Package and verify the already-built local MVP without publishing or deploying it."""

from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
EXECUTABLE = ROOT / "src-tauri" / "target" / "release" / "sc-monitoring.exe"
ARCHIVE = ROOT / "release" / "sc-monitoring-mvp.zip"
CHECKSUM = ROOT / "release" / "sc-monitoring-mvp.sha256"


def verify_archive(files: list[tuple[Path, str]], digest: str) -> None:
    expected_checksum = f"{digest}  sc-monitoring.exe"
    actual_checksum = CHECKSUM.read_text(encoding="utf-8").strip()
    if actual_checksum != expected_checksum:
        raise SystemExit("Checksum file does not match the release executable.")

    with ZipFile(ARCHIVE) as archive:
        expected_entries = [destination for _, destination in files]
        if archive.namelist() != expected_entries:
            raise SystemExit(
                f"Unexpected archive entries: {archive.namelist()!r}; "
                f"expected {expected_entries!r}."
            )
        corrupt_entry = archive.testzip()
        if corrupt_entry is not None:
            raise SystemExit(f"CRC verification failed for {corrupt_entry}.")
        for source, destination in files:
            if archive.read(destination) != source.read_bytes():
                raise SystemExit(f"Archived content differs from source: {destination}")


def main() -> None:
    if not EXECUTABLE.is_file():
        raise SystemExit(
            "Executable absent. Run 'npm run build:app' before packaging.\n"
            f"Expected: {EXECUTABLE}"
        )

    files = [
        (EXECUTABLE, "sc-monitoring.exe"),
        (ROOT / "README.md", "README.md"),
        (ROOT / "LICENSE-SDK.txt", "LICENSE-SDK.txt"),
        (ROOT / "NOTICE-SDK.txt", "NOTICE-SDK.txt"),
        (ROOT / "AGENTS.md", "AGENTS.md"),
    ]
    files.extend(
        (path, path.relative_to(ROOT).as_posix())
        for path in sorted((ROOT / "docs").glob("*.md"))
    )
    files.append((
        ROOT / "prototype" / "m0-telemetry" / "README.md",
        "prototype/m0-telemetry/README.md",
    ))
    for source, _ in files:
        if not source.is_file():
            raise SystemExit(f"Required file absent: {source}")

    with ZipFile(ARCHIVE, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
        for source, destination in files:
            archive.write(source, destination)

    digest = sha256(EXECUTABLE.read_bytes()).hexdigest()
    CHECKSUM.write_text(f"{digest}  sc-monitoring.exe\r\n", encoding="utf-8")
    verify_archive(files, digest)
    print(f"Archive: {ARCHIVE}")
    print(f"SHA-256: {CHECKSUM}")
    print("Verified: exact entries, CRC, archived contents and executable checksum.")
    print("Local package only; nothing was published or deployed.")


if __name__ == "__main__":
    main()

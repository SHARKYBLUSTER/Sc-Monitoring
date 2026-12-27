"""Package the already-built local MVP without publishing or deploying it."""

from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
EXECUTABLE = ROOT / "src-tauri" / "target" / "release" / "sc-monitoring.exe"
ARCHIVE = ROOT / "release" / "sc-monitoring-mvp.zip"
CHECKSUM = ROOT / "release" / "sc-monitoring-mvp.sha256"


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
    ]
    for source, _ in files:
        if not source.is_file():
            raise SystemExit(f"Required file absent: {source}")

    with ZipFile(ARCHIVE, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
        for source, destination in files:
            archive.write(source, destination)

    digest = sha256(EXECUTABLE.read_bytes()).hexdigest()
    CHECKSUM.write_text(f"{digest}  sc-monitoring.exe\r\n", encoding="utf-8")
    print(f"Archive: {ARCHIVE}")
    print(f"SHA-256: {CHECKSUM}")
    print("Local package only; nothing was published or deployed.")


if __name__ == "__main__":
    main()

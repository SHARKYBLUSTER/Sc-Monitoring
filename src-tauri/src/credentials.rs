use keyring::Entry;
use sc_telemetry_client::Passphrase;
use zeroize::Zeroizing;

const SERVICE: &str = "com.scmonitoring.local.telemetry";
const ACCOUNT: &str = "local-telemetry";

#[derive(Clone, Copy, Default)]
pub struct CredentialStore;

impl CredentialStore {
    fn entry() -> Result<Entry, &'static str> {
        Entry::new(SERVICE, ACCOUNT).map_err(|_| "CREDENTIAL_STORE_UNAVAILABLE")
    }

    pub fn set(&self, passphrase: &str) -> Result<(), &'static str> {
        let trimmed = passphrase.trim();
        let parsed = Passphrase::parse(trimmed).map_err(|_| "PASSPHRASE_INVALID")?;
        if parsed.is_none() {
            return Err("PASSPHRASE_REQUIRED");
        }
        Self::entry()?
            .set_password(trimmed)
            .map_err(|_| "CREDENTIAL_WRITE_ERROR")
    }

    pub fn get(&self) -> Result<Option<Zeroizing<String>>, &'static str> {
        match Self::entry()?.get_password() {
            Ok(passphrase) => Ok(Some(Zeroizing::new(passphrase))),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(_) => Err("CREDENTIAL_READ_ERROR"),
        }
    }

    pub fn configured(&self) -> Result<bool, &'static str> {
        Ok(self.get()?.is_some())
    }

    pub fn clear(&self) -> Result<(), &'static str> {
        match Self::entry()?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err("CREDENTIAL_DELETE_ERROR"),
        }
    }
}

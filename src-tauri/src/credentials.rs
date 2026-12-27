use keyring::Entry;
use sc_telemetry_client::Passphrase;
use zeroize::Zeroizing;

const SERVICE: &str = "com.scmonitoring.local.telemetry";
const ACCOUNT: &str = "local-telemetry";
const MISTRAL_SERVICE: &str = "com.scmonitoring.local.mistral";
const MISTRAL_ACCOUNT: &str = "mistral-api-key";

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

#[derive(Clone, Copy, Default)]
pub struct MistralCredentialStore;

impl MistralCredentialStore {
    fn entry() -> Result<Entry, &'static str> {
        Entry::new(MISTRAL_SERVICE, MISTRAL_ACCOUNT).map_err(|_| "CREDENTIAL_STORE_UNAVAILABLE")
    }

    pub fn set(&self, api_key: &str) -> Result<(), &'static str> {
        let trimmed = api_key.trim();
        if trimmed.is_empty() {
            return Err("MISTRAL_API_KEY_REQUIRED");
        }
        if trimmed.len() > 512 {
            return Err("MISTRAL_API_KEY_INVALID");
        }
        Self::entry()?
            .set_password(trimmed)
            .map_err(|_| "CREDENTIAL_WRITE_ERROR")
    }

    pub fn get(&self) -> Result<Option<Zeroizing<String>>, &'static str> {
        match Self::entry()?.get_password() {
            Ok(api_key) => Ok(Some(Zeroizing::new(api_key))),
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

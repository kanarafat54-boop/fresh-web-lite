/**
 * Client-side secure vault session for Fresh AI at-rest encryption.
 * Master key lives only in memory while unlocked; never written plaintext to disk.
 * Passphrase KDF params (salt + kid) persist in localStorage so re-unlock can open prior seals.
 */
import {
  type FreshE2EEPurpose,
  type FreshMasterKeyMaterial,
  assertFreshE2EEContract,
  base64ToBytes,
  bytesToBase64,
  decryptOrLegacy,
  decryptText,
  deriveMasterKeyFromPassphrase,
  generateMasterKey,
  encryptText,
  importPassphraseKey,
  parseEnvelope,
  looksLikeEncryptedPayload,
} from "./FreshE2EE.js";

const SESSION_FLAG = "fresh_vault_unlocked";
const KDF_STORAGE_KEY = "fresh_vault_kdf_v1";
/** Envelope parameters come from the server, so cap the work they can demand. */
const MAX_ENVELOPE_ITERATIONS = 1_000_000;
/** Known plaintext sealed under the derived key, so a mistyped passphrase is rejected instead of silently accepted. */
const KEY_CHECK_PLAINTEXT = "fresh-vault-key-check-v1";
const KEY_CHECK_PURPOSE: FreshE2EEPurpose = "fresh-ai-preference";

export type VaultStatus = {
  unlocked: boolean;
  kid: string | null;
  mode: "locked" | "passphrase" | "ephemeral";
  hasStoredKdf: boolean;
};

type StoredKdf = { saltB64: string; kid: string; iterations: number; check?: string };

/** Marks an account that reset its parameters, so it no longer inherits the old device-wide entry. */
const KDF_RESET = "reset";

const kdfKey = (owner: string | null) => (owner ? `${KDF_STORAGE_KEY}:${owner}` : KDF_STORAGE_KEY);

/** Each account has its own entry. Devices used before that fall back to the device-wide one. */
function readStoredKdf(owner: string | null): StoredKdf | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(kdfKey(owner)) ?? localStorage.getItem(KDF_STORAGE_KEY);
    if (!raw || raw === KDF_RESET) return null;
    const parsed = JSON.parse(raw) as Partial<StoredKdf>;
    if (
      typeof parsed.saltB64 === "string" &&
      typeof parsed.kid === "string" &&
      typeof parsed.iterations === "number"
    ) {
      return {
        saltB64: parsed.saltB64,
        kid: parsed.kid,
        iterations: parsed.iterations,
        ...(typeof parsed.check === "string" ? { check: parsed.check } : {}),
      };
    }
  } catch {
    /* ignore corrupt storage */
  }
  return null;
}

function writeStoredKdf(owner: string | null, params: StoredKdf): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(kdfKey(owner), JSON.stringify(params));
}

function clearStoredKdf(owner: string | null): void {
  if (typeof localStorage === "undefined") return;
  if (owner) localStorage.setItem(kdfKey(owner), KDF_RESET);
  else localStorage.removeItem(KDF_STORAGE_KEY);
}

/** Once an account has proved the device-wide entry is its own, other accounts should not be checked against it. */
function retireSharedKdf(owner: string | null): void {
  if (owner && typeof localStorage !== "undefined") localStorage.removeItem(KDF_STORAGE_KEY);
}

class FreshSecureVaultImpl {
  private material: FreshMasterKeyMaterial | null = null;
  private mode: VaultStatus["mode"] = "locked";
  private saltB64: string | null = null;
  private iterations: number | null = null;
  private passphraseKey: CryptoKey | null = null;
  private envelopeKeys = new Map<string, Promise<FreshMasterKeyMaterial>>();
  /** First salt seen per key id. A passphrase key keeps one salt; temporary keys used a new one per message. */
  private envelopeSalts = new Map<string, string>();

  private owner: string | null = null;

  constructor() {
    assertFreshE2EEContract();
  }

  /** Scopes stored key parameters to the signed-in account. Changing accounts locks the vault. */
  setOwner(userId: string | null): void {
    if (userId === this.owner) return;
    this.lock();
    this.owner = userId;
  }

  status(): VaultStatus {
    return {
      unlocked: this.material !== null,
      kid: this.material?.kid ?? null,
      mode: this.mode,
      hasStoredKdf: readStoredKdf(this.owner) !== null,
    };
  }

  /**
   * Unlock with passphrase. Reuses stored salt/kid when present so previously
   * sealed envelopes remain openable. Pass existingSaltB64 to force a specific salt.
   */
  async unlockWithPassphrase(passphrase: string, existingSaltB64?: string): Promise<VaultStatus> {
    const stored = readStoredKdf(this.owner);
    const saltBytes = existingSaltB64
      ? base64ToBytes(existingSaltB64)
      : stored
        ? base64ToBytes(stored.saltB64)
        : undefined;
    const kid = stored && !existingSaltB64 ? stored.kid : undefined;
    const iterations = stored && !existingSaltB64 ? stored.iterations : undefined;

    const passphraseKey = await importPassphraseKey(passphrase);
    const {
      material,
      salt: usedSalt,
      iterations: usedIterations,
    } = await deriveMasterKeyFromPassphrase(passphraseKey, {
      salt: saltBytes,
      kid,
      iterations,
    });

    // Reusing this device's stored parameters: a wrong passphrase derives a different key, and sealing new
    // history with it would make that history unreadable under the right passphrase. Reject it before any state changes.
    const reusingStored = stored !== null && !existingSaltB64;
    if (reusingStored && stored.check) {
      let valid = false;
      try {
        valid = (await decryptText(stored.check, material, KEY_CHECK_PURPOSE)) === KEY_CHECK_PLAINTEXT;
      } catch {
        valid = false;
      }
      if (!valid) throw new Error("Incorrect vault passphrase. Nothing was changed; try again with the passphrase you used before.");
    }

    this.material = material;
    this.passphraseKey = passphraseKey;
    this.envelopeKeys.clear();
    this.envelopeSalts.clear();
    this.mode = "passphrase";
    this.saltB64 = bytesToBase64(usedSalt);
    this.iterations = usedIterations;

    // New vault: record a check value. Legacy storage without one is upgraded only after a real envelope
    // decrypts (see confirmPassphrase), because writing it now could lock in a mistyped passphrase.
    const check = reusingStored
      ? stored.check
      : existingSaltB64
        ? undefined
        : await encryptText(KEY_CHECK_PLAINTEXT, material, KEY_CHECK_PURPOSE, { saltB64: this.saltB64, iterations: usedIterations });
    writeStoredKdf(this.owner, {
      saltB64: this.saltB64,
      kid: material.kid,
      iterations: usedIterations,
      ...(check ? { check } : {}),
    });

    if (reusingStored && stored.check) retireSharedKdf(this.owner);

    if (typeof sessionStorage !== "undefined") sessionStorage.setItem(SESSION_FLAG, "1");
    return this.status();
  }

  async unlockEphemeral(): Promise<VaultStatus> {
    this.material = await generateMasterKey();
    this.passphraseKey = null;
    this.envelopeKeys.clear();
    this.envelopeSalts.clear();
    this.mode = "ephemeral";
    this.saltB64 = null;
    this.iterations = null;
    // Ephemeral keys intentionally do not overwrite passphrase KDF storage.
    if (typeof sessionStorage !== "undefined") sessionStorage.setItem(SESSION_FLAG, "1");
    return this.status();
  }

  lock(): void {
    this.material = null;
    this.passphraseKey = null;
    this.envelopeKeys.clear();
    this.envelopeSalts.clear();
    this.mode = "locked";
    this.saltB64 = null;
    this.iterations = null;
    if (typeof sessionStorage !== "undefined") sessionStorage.removeItem(SESSION_FLAG);
  }

  /** Destructive: forgets KDF params so old sealed rows cannot be opened with this device identity. */
  resetStoredKdf(): void {
    clearStoredKdf(this.owner);
    this.lock();
  }

  getPassphraseParams(): { saltB64: string; iterations: number; kid: string } | null {
    if (this.saltB64 && this.iterations && this.material) {
      return { saltB64: this.saltB64, iterations: this.iterations, kid: this.material.kid };
    }
    const stored = readStoredKdf(this.owner);
    if (stored) return stored;
    return null;
  }

  async seal(plaintext: string, purpose: FreshE2EEPurpose): Promise<string> {
    if (!this.material) throw new Error("Vault is locked");
    return encryptText(plaintext, this.material, purpose, {
      saltB64: this.saltB64 ?? undefined,
      iterations: this.iterations ?? undefined,
    });
  }

  async open(
    payload: string,
    purpose: FreshE2EEPurpose,
  ): Promise<{ text: string; encrypted: boolean }> {
    const result = await decryptOrLegacy(payload, await this.materialFor(payload), purpose);
    if (result.encrypted) await this.confirmPassphrase(payload);
    return result;
  }

  async openStrict(payload: string, purpose: FreshE2EEPurpose): Promise<string> {
    if (!this.material) throw new Error("Vault is locked");
    const text = await decryptText(payload, (await this.materialFor(payload))!, purpose);
    await this.confirmPassphrase(payload);
    return text;
  }

  /**
   * An authenticated decrypt just succeeded, which proves the passphrase is the one that sealed real history.
   * Upgrade legacy storage (no check value) so later wrong-passphrase unlocks are rejected.
   */
  private async confirmPassphrase(payload: string): Promise<void> {
    if (this.mode !== "passphrase" || !this.material || !this.saltB64 || !this.iterations) return;
    // History from another device says nothing about this device's stored parameters.
    if (parseEnvelope(payload).salt !== this.saltB64) return;
    const stored = readStoredKdf(this.owner);
    if (!stored || stored.check || stored.saltB64 !== this.saltB64 || stored.kid !== this.material.kid) return;
    try {
      const check = await encryptText(KEY_CHECK_PLAINTEXT, this.material, KEY_CHECK_PURPOSE, {
        saltB64: this.saltB64,
        iterations: this.iterations,
      });
      writeStoredKdf(this.owner, { ...stored, check });
      retireSharedKdf(this.owner);
    } catch {
      /* best effort: storage may be full or unavailable */
    }
  }

  /**
   * History sealed on another device or deployment used a different salt. Each envelope carries
   * its own salt and iteration count, so the same passphrase can re-derive the key that sealed it.
   */
  private async materialFor(payload: string): Promise<FreshMasterKeyMaterial | null> {
    const passphraseKey = this.passphraseKey;
    if (!passphraseKey || !looksLikeEncryptedPayload(payload)) return this.material;
    const { salt, kid, iterations } = parseEnvelope(payload);
    if (salt === this.saltB64 && kid === this.material?.kid) return this.material;
    if (iterations > MAX_ENVELOPE_ITERATIONS) return this.material;
    // A second salt under one key id marks a temporary key, which no passphrase can re-create. Skip the
    // costly derivation so a history full of them does not stall loading.
    const firstSalt = this.envelopeSalts.get(kid);
    if (firstSalt === undefined) this.envelopeSalts.set(kid, salt);
    else if (firstSalt !== salt) return this.material;
    const cacheKey = `${kid}:${salt}:${iterations}`;
    let derived = this.envelopeKeys.get(cacheKey);
    if (!derived) {
      derived = deriveMasterKeyFromPassphrase(passphraseKey, { salt: base64ToBytes(salt), kid, iterations })
        .then((result) => result.material);
      this.envelopeKeys.set(cacheKey, derived);
    }
    return derived;
  }

  isEncrypted(content: string): boolean {
    return looksLikeEncryptedPayload(content);
  }
}

export type FreshSecureVault = FreshSecureVaultImpl;

/** Singleton vault for the browser session. */
export const freshSecureVault: FreshSecureVault = new FreshSecureVaultImpl();

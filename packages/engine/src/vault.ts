import type { EntityType, VaultEntry } from './types.ts';

export class LocalVault {
  private entries: Map<string, VaultEntry> = new Map(); // Key: normalized original text
  private codenameToOriginal: Map<string, VaultEntry> = new Map(); // Key: codename
  private counters: Record<string, number> = {
    PERSON: 0,
    AMOUNT: 0,
    ORG: 0,
    LOCATION: 0,
    EMAIL: 0,
    PHONE: 0,
    CARD: 0,
    IBAN: 0,
    ID: 0,
    HEALTH: 0,
    DATE: 0,
    URL: 0,
    ADDRESS: 0
  };

  /**
   * Resets the vault for a new document session.
   */
  public clear(): void {
    this.entries.clear();
    this.codenameToOriginal.clear();
    for (const key in this.counters) {
      this.counters[key] = 0;
    }
  }

  /**
   * Generates a stable letter/number codename.
   * e.g. PERSON_A, PERSON_B, ..., PERSON_Z, PERSON_AA
   */
  private generateCodename(type: EntityType): string {
    const count = this.counters[type] || 0;
    this.counters[type] = count + 1;

    // Use letters for people/orgs/locations, numbers for amounts/ids/phones/cards
    if (type === 'PERSON' || type === 'ORG' || type === 'LOCATION') {
      const charCodeA = 65; // 'A'
      let letterSuffix = '';
      let n = count;
      do {
        letterSuffix = String.fromCharCode(charCodeA + (n % 26)) + letterSuffix;
        n = Math.floor(n / 26) - 1;
      } while (n >= 0);
      return `${type}_${letterSuffix}`;
    }

    return `${type}_${count + 1}`;
  }

  /**
   * Normalizes text for stable entity matching (trimming, whitespace collapse).
   */
  private normalizeKey(text: string): string {
    return text.trim().toLowerCase().replace(/\s+/g, ' ');
  }

  /**
   * Retrieves or assigns a stable typed codename for an entity.
   * Idempotent: same entity always receives the exact same codename!
   */
  public getOrAssignCodename(originalText: string, type: EntityType): string {
    const key = this.normalizeKey(originalText);
    const existing = this.entries.get(key);

    if (existing) {
      existing.occurrences++;
      return existing.codename;
    }

    const codename = this.generateCodename(type);
    const entry: VaultEntry = {
      codename,
      originalText: originalText.trim(),
      type,
      occurrences: 1
    };

    this.entries.set(key, entry);
    this.codenameToOriginal.set(codename, entry);
    return codename;
  }

  /**
   * Checks whether an original secret exists in the vault.
   */
  public hasOriginal(originalText: string): boolean {
    const key = this.normalizeKey(originalText);
    return this.entries.has(key);
  }

  /**
   * Resolves a codename to its original secret value.
   */
  public resolveCodename(codename: string): VaultEntry | undefined {
    return this.codenameToOriginal.get(codename);
  }

  /**
   * Returns all entries as a plain object for UI display and verification.
   */
  public getSnapshot(): Record<string, VaultEntry> {
    const result: Record<string, VaultEntry> = {};
    for (const [code, entry] of this.codenameToOriginal.entries()) {
      result[code] = { ...entry };
    }
    return result;
  }

  /**
   * Returns list of all original secret values.
   * Used strictly for on-device Customs Gate leak audit!
   */
  public getAllSecretValues(): string[] {
    return Array.from(this.codenameToOriginal.values()).map(e => e.originalText);
  }

  /**
   * Size of the vault.
   */
  public size(): number {
    return this.codenameToOriginal.size;
  }
}

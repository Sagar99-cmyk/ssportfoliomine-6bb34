import fs from "fs";
import path from "path";
import { ProofReceipt } from "../types.ts";

export class ProofSaveManager {
  private readonly storePath: string;
  private receipts: ProofReceipt[] = [];

  constructor(dataDir = path.resolve(process.cwd(), "data")) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.storePath = path.resolve(dataDir, "jarvis_proofs.json");
    if (!this.storePath.startsWith(dataDir + path.sep)) {
      throw new Error("Invalid proofs storage path.");
    }
    this.load();
  }

  private load(): void {
    try {
      if (fs.existsSync(this.storePath)) {
        const raw = fs.readFileSync(this.storePath, "utf-8");
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.receipts = parsed as ProofReceipt[];
        }
      }
    } catch {
      this.receipts = [];
    }
  }

  private persist(): void {
    try {
      fs.writeFileSync(
        this.storePath,
        JSON.stringify(this.receipts.slice(-100), null, 2),
        "utf-8"
      );
    } catch {
      // Non-fatal persistence error
    }
  }

  saveReceipt(receipt: Omit<ProofReceipt, "id" | "timestamp">): ProofReceipt {
    const full: ProofReceipt = {
      id: `proof-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      ...receipt,
    };
    this.receipts.push(full);
    if (this.receipts.length > 100) {
      this.receipts = this.receipts.slice(-100);
    }
    this.persist();
    return full;
  }

  listReceipts(limit = 30): ProofReceipt[] {
    return [...this.receipts].slice(-limit).reverse();
  }

  getReceipt(id: string): ProofReceipt | undefined {
    return this.receipts.find((r) => r.id === id);
  }
}

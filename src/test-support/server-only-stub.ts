// Test yardimcisi: "server-only" paketi Next disinda import edilince hata firlatir. Bu dosya ONCE import
// edilirse paket bos modulle degistirilir (yalnizca test sureci icin). Kullanim: ilk import olmali.
import { createRequire } from "node:module";

const req = createRequire(__filename);
const resolved = req.resolve("server-only");
req.cache[resolved] = { id: resolved, filename: resolved, loaded: true, exports: {} } as unknown as NodeJS.Module;

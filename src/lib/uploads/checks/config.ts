// Yukleme oncesi kontrol esikleri (tek kaynak).
import { MAX_FILE_BYTES } from "../types";

export const CHECK_CONFIG = {
  /** Ön/arka baskı dosyası en az bu çözünürlükte olmalı (uzun kenar x kısa kenar; yön fark etmez) */
  printMin: { long: 5400, short: 4500 },
  /** Kol dosyası en az bu çözünürlükte olmalı (iki kenar da) */
  sleeveMin: { long: 1500, short: 1500 },
  /** Bu boyuttan büyük dosyada uyarı */
  warnBytes: 50 * 1024 * 1024,
  /** Bu boyuttan büyük dosya engellenir (mevcut yükleme sınırı) */
  blockBytes: MAX_FILE_BYTES,
  /** Alfa bu değerin altındaki piksel "şeffaf" sayılır */
  transparentAlphaBelow: 8,
  /** Şeffaf piksel oranı bunun altındaysa "arka plan şeffaf değil" uyarısı */
  minTransparentShare: 0.01,
  /** Ton analizinde yalnızca alfa >= bu olan pikseller sayılır */
  toneAlphaMin: 32,
  /** Ton analizi için küçültülmüş kenar uzunluğu */
  toneAnalysisSize: 512,
  /** Kenar boşluğu oranı bunu aşarsa kırpma önerilir */
  trimMarginRatio: 0.02,
  /** Ton eşikleri: açık/koyu piksel sınırları ve baskın sayılma koşulları */
  tone: { lightAbove: 0.6, darkBelow: 0.4, minorShareMax: 0.25 },
} as const;

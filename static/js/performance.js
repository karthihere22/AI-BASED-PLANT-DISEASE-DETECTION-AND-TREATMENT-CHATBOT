/* ═══════════════════════════════════════════════════
   LeafAI Pro — Performance Engine
   A. Image Compression (6MB → 150KB)
   B. IndexedDB via localForage wrapper
   C. Haptic Feedback
   ═══════════════════════════════════════════════════ */

/* ─── A. IMAGE COMPRESSION ─── */
const ImageCompressor = {
  MAX_SIZE: 800,       // max width/height px
  QUALITY:  0.82,      // jpeg quality
  MAX_BYTES: 200000,   // 200KB target

  /**
   * Compress image file → base64 string
   * Resizes to 800x800 max, quality 82%
   * Returns { b64, mime, originalKB, compressedKB, ratio }
   */
  compress(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('No file'));

      const reader = new FileReader();
      reader.onerror = () => reject(new Error('File read failed'));
      reader.onload = (e) => {
        const img = new Image();
        img.onerror = () => reject(new Error('Image load failed'));
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let { width, height } = img;
          const maxDim = this.MAX_SIZE;

          // Scale down if larger than MAX_SIZE
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width  = maxDim;
            } else {
              width  = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }

          canvas.width  = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');

          // White background (handles transparent PNGs)
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          // Adaptive quality — reduce more if still too large
          let quality  = this.QUALITY;
          let dataUrl  = canvas.toDataURL('image/jpeg', quality);
          let bytes    = Math.round((dataUrl.length * 3) / 4);

          while (bytes > this.MAX_BYTES && quality > 0.4) {
            quality -= 0.08;
            dataUrl  = canvas.toDataURL('image/jpeg', quality);
            bytes    = Math.round((dataUrl.length * 3) / 4);
          }

          const b64 = dataUrl.split(',')[1];
          resolve({
            b64,
            mime:           'image/jpeg',
            dataUrl,
            originalKB:    Math.round(file.size / 1024),
            compressedKB:  Math.round(bytes / 1024),
            ratio:         Math.round((1 - bytes / file.size) * 100),
            dimensions:    `${width}×${height}`
          });
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    });
  }
};

window.ImageCompressor = ImageCompressor;


/* ─── B. INDEXEDDB (localForage-style wrapper) ─── */
const LeafDB = (() => {
  const DB_NAME    = 'leafai_pro';
  const DB_VERSION = 1;
  const STORES     = { history: 'history', community: 'community', cache: 'cache' };
  let   db         = null;

  function open() {
    return new Promise((resolve, reject) => {
      if (db) return resolve(db);
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const idb = e.target.result;
        if (!idb.objectStoreNames.contains('history'))
          idb.createObjectStore('history', { keyPath: 'id' });
        if (!idb.objectStoreNames.contains('community'))
          idb.createObjectStore('community', { keyPath: 'id' });
        if (!idb.objectStoreNames.contains('cache'))
          idb.createObjectStore('cache', { keyPath: 'key' });
      };
      req.onsuccess  = (e) => { db = e.target.result; resolve(db); };
      req.onerror    = (e) => reject(e.target.error);
    });
  }

  async function getStore(storeName, mode = 'readonly') {
    const idb = await open();
    return idb.transaction(storeName, mode).objectStore(storeName);
  }

  function promisify(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror   = () => reject(req.error);
    });
  }

  return {
    // Save a scan to history
    async saveHistory(item) {
      const store = await getStore('history', 'readwrite');
      item.id    = item.id || Date.now();
      item.saved = new Date().toISOString();
      return promisify(store.put(item));
    },

    // Get all history (newest first)
    async getHistory() {
      const store = await getStore('history');
      const items = await promisify(store.getAll());
      return items.sort((a, b) => (b.id || 0) - (a.id || 0));
    },

    // Delete one item
    async deleteHistory(id) {
      const store = await getStore('history', 'readwrite');
      return promisify(store.delete(id));
    },

    // Clear all history
    async clearHistory() {
      const store = await getStore('history', 'readwrite');
      return promisify(store.clear());
    },

    // Count items
    async countHistory() {
      const store = await getStore('history');
      return promisify(store.count());
    },

    // Community reports
    async saveCommunity(item) {
      const store = await getStore('community', 'readwrite');
      item.id = item.id || Date.now();
      return promisify(store.put(item));
    },

    async getCommunity() {
      const store = await getStore('community');
      const items = await promisify(store.getAll());
      return items.sort((a, b) => (b.id || 0) - (a.id || 0));
    },

    // Migrate from localStorage (one-time)
    async migrateFromLocalStorage() {
      try {
        const old = localStorage.getItem('leafai_history');
        if (!old) return 0;
        const items = JSON.parse(old);
        let count = 0;
        for (const item of items) {
          item.id = item.id || Date.now() + count;
          await this.saveHistory(item);
          count++;
        }
        // DO NOT remove localStorage — keep it as fallback for browsers without IndexedDB
        // localStorage.removeItem('leafai_history');
        console.log(`[LeafDB] Migrated ${count} items from localStorage`);
        return count;
      } catch (e) {
        console.warn('[LeafDB] Migration failed:', e);
        return 0;
      }
    }
  };
})();

window.LeafDB = LeafDB;

// Auto-migrate on load
LeafDB.migrateFromLocalStorage().catch(() => {});


/* ─── C. HAPTIC FEEDBACK ─── */
const Haptic = {
  supported: typeof navigator.vibrate === 'function',

  light()  { this.supported && navigator.vibrate(15); },
  medium() { this.supported && navigator.vibrate(40); },
  heavy()  { this.supported && navigator.vibrate(80); },
  success(){ this.supported && navigator.vibrate([20, 50, 20]); },
  warning(){ this.supported && navigator.vibrate([50, 100, 50]); },
  error()  { this.supported && navigator.vibrate([80, 60, 80, 60, 80]); },

  // For high-risk disease detection
  highRisk() { this.supported && navigator.vibrate([50, 100, 50]); },
  // For scan button press
  scanPress() { this.light(); },
  // For successful result
  resultReady(riskLevel) {
    if (riskLevel === 'High')   this.highRisk();
    else if (riskLevel === 'Medium') this.warning();
    else this.success();
  }
};

window.Haptic = Haptic;
console.log(`[Haptic] ${Haptic.supported ? 'Vibration supported ✅' : 'Vibration not supported'}`);

/**
 * Offline-First IndexedDB Attendance Store
 * 
 * Manages local offline scan storage, cross-event safety detection,
 * pending record counting, and batch synchronization.
 */

import { LocalScanRecord } from '@/lib/types';

const DB_NAME = 'aws_sbg_attendance_pwa';
const DB_VERSION = 1;
const STORE_NAME = 'scans';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      return reject(new Error('IndexedDB is not supported on this device/browser'));
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (e: IDBVersionChangeEvent) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'scanId' });
        store.createIndex('eventId', 'eventId', { unique: false });
        store.createIndex('synced', 'synced', { unique: false });
        store.createIndex('user_event', ['eventId', 'userId'], { unique: false });
        store.createIndex('prn_event', ['eventId', 'prn'], { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Save a new scan record into IndexedDB
 */
export async function saveLocalScanRecord(record: LocalScanRecord): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const request = store.put(record);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

/**
 * Get all scans stored in IndexedDB (optionally filtered by event)
 */
export async function getLocalScans(eventId?: string): Promise<LocalScanRecord[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.getAll();

    request.onsuccess = () => {
      let results: LocalScanRecord[] = request.result || [];
      if (eventId) {
        results = results.filter((r) => r.eventId === eventId);
      }
      resolve(results);
    };
    request.onerror = () => reject(request.error);
  });
}

/**
 * Check if IndexedDB has scans from other events (Cross-Event Detection)
 */
export async function checkCrossEventRecords(currentEventId: string): Promise<{
  hasOtherEvents: boolean;
  otherEventIds: string[];
  totalOtherRecords: number;
  unsyncedOtherRecords: number;
}> {
  const allScans = await getLocalScans();
  const otherScans = allScans.filter((s) => s.eventId !== currentEventId);

  const otherEventIds = Array.from(new Set(otherScans.map((s) => s.eventId)));
  const unsyncedCount = otherScans.filter((s) => !s.synced).length;

  return {
    hasOtherEvents: otherScans.length > 0,
    otherEventIds,
    totalOtherRecords: otherScans.length,
    unsyncedOtherRecords: unsyncedCount,
  };
}

/**
 * Delete records from IndexedDB for a specific event or all events
 */
export async function clearLocalScans(eventId?: string): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);

    if (!eventId) {
      const request = store.clear();
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    } else {
      const getReq = store.getAll();
      getReq.onsuccess = () => {
        const records: LocalScanRecord[] = getReq.result || [];
        records.forEach((r) => {
          if (r.eventId === eventId) {
            store.delete(r.scanId);
          }
        });
        resolve();
      };
      getReq.onerror = () => reject(getReq.error);
    }
  });
}

/**
 * Mark a batch of scanIds as synced in IndexedDB
 */
export async function markScansAsSynced(scanIds: string[]): Promise<void> {
  if (scanIds.length === 0) return;
  const db = await openDatabase();
  const idSet = new Set(scanIds);

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.getAll();

    getReq.onsuccess = () => {
      const records: LocalScanRecord[] = getReq.result || [];
      records.forEach((r) => {
        if (idSet.has(r.scanId)) {
          r.synced = true;
          store.put(r);
        }
      });
      resolve();
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

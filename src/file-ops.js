/**
 * File Operations and Storage
 * Handles loading and saving rooms data to disk
 */

import fs from 'fs/promises';
import { getRoomsSaveQueued, populateCache, serializeCache, setRoomsSaveQueued } from './cache.js';

/**
 * Load rooms data from file
 */
export async function loadRoomsData(roomsFile) {
    try {
        const data = await fs.readFile(roomsFile, 'utf-8');
        const parsed = JSON.parse(data);

        populateCache(parsed);

        console.log(`Loaded ${Object.keys(parsed).length} rooms from storage`);
    } catch (error) {
        if (error.code === 'ENOENT') {
            console.log('No existing rooms data file, starting fresh');
            await saveRoomsDataSync(roomsFile);
        } else {
            console.error('Error loading rooms data:', error);
        }
    }
}

/**
 * Save rooms data to file (synchronous for immediate save)
 */
export async function saveRoomsDataSync(roomsFile) {
    try {
        const dataToSave = serializeCache();
        await fs.writeFile(roomsFile, JSON.stringify(dataToSave, null, 2));
        console.log('Rooms data saved to file');
    } catch (error) {
        console.error('Error saving rooms data:', error);
    }
}

/**
 * Asynchronous save with debouncing for rooms data
 */
export async function saveRoomsDataAsync(roomsFile) {
    if (getRoomsSaveQueued()) return;

    setRoomsSaveQueued(true);

    // Use setImmediate to defer to next tick
    setImmediate(async () => {
        try {
            await saveRoomsDataSync(roomsFile);
        } finally {
            setRoomsSaveQueued(false);
        }
    });
}

import { horizon, validateRoom } from '../listen/room-config.js';
export const visual=Object.freeze({...validateRoom(horizon).asset});

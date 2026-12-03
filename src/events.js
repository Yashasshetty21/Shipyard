import { EventEmitter } from 'node:events';

export const events = new EventEmitter();
events.setMaxListeners(0);

/** Tell every open dashboard that an app changed. */
export const emitChange = (name) => events.emit('change', { name });

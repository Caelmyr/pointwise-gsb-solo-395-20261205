// Tiny indirection so png.mjs has no Node-only import and stays testable in isolation.
import {deflateSync} from 'node:zlib';
export const zlib={deflate:bytes=>new Uint8Array(deflateSync(bytes))};

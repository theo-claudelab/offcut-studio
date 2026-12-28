// Where synced studios live. Only used by the hosted app; the storage key is set by Vercel.
import { get, put, del, list } from '@vercel/blob';
import { studio } from './_studio.js';
export default { fetch: studio({ get, put, del, list }) };

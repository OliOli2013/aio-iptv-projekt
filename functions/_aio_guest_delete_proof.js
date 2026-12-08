import {sha256,cleanEmail} from './_community.js';
export const GUEST_DELETE_SUBJECT='[RODO AIO] Wniosek o usunięcie konta';
export const guestMailboxProof=(id,email)=>sha256('aio-guest-delete-mailbox:v1:'+id+':'+cleanEmail(email));
export async function ensureGuestDeleteProof(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS aio_guest_delete_proofs_v1 (
   request_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, mailbox_hash TEXT NOT NULL,
   FOREIGN KEY(request_id) REFERENCES aio_list_inbox(id) ON DELETE CASCADE
 )`).run();
}

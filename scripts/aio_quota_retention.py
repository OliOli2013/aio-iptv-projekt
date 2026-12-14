#!/usr/bin/env python3
"""Bounded retention maintenance. Never deletes profiles or active quotas."""
import datetime as dt, os, sys

def purge(db, now=None):
    now=now or dt.datetime.now(dt.timezone.utc)
    ms=int(now.timestamp()*1000)
    stamp=now.isoformat(timespec='milliseconds').replace('+00:00','Z')
    tables={r['name'] for r in db.query("SELECT name FROM sqlite_master WHERE type='table'")}
    cutoff=(now-dt.timedelta(days=90)).isoformat(timespec='milliseconds').replace('+00:00','Z')
    if 'aio_account_deletions_v2' in tables:
        db.query('DELETE FROM aio_account_deletions_v2 WHERE deleted_at<?',(cutoff,))
    if 'aio_delivery_audit_v2' in tables:
        db.query('DELETE FROM aio_delivery_audit_v2 WHERE created_at<?',(cutoff,))
    if 'aio_session_network_checks_v1' in tables:
        db.query('DELETE FROM aio_session_network_checks_v1 WHERE expires_ms<=?',(ms,))
    if 'aio_quota_recovery_v1' in tables:
        db.query('DELETE FROM aio_quota_recovery_v1 WHERE expires_ms<=?',(ms,))
    if 'aio_registration_policy_flows_v1' in tables:
        db.query('DELETE FROM aio_registration_policy_flows_v1 WHERE expires_at<=?',(stamp,))
    if 'aio_self_delete_challenges_v1' in tables:
        db.query('UPDATE aio_self_delete_challenges_v1 SET code_hash=NULL,expires_ms=0 WHERE expires_ms>0 AND expires_ms<=?',(ms,))
        db.query('DELETE FROM aio_self_delete_challenges_v1 WHERE day_ms<=? AND expires_ms<=?',(ms-86400000,ms))
    print('OK: retencja rekordów pomocniczych, bez zmian profili i aktywnych cykli')

if __name__=='__main__':
    try:
        from aio_security_intelligence import D1
        purge(D1(os.environ['AIO_AUDIT_TARGET'],os.environ['AIO_CF_ACCOUNT_ID'],os.environ['AIO_D1_TOKEN']))
    except Exception:
        print('Błąd retencji: sprawdź konfigurację D1 i logi workflow.',file=sys.stderr);sys.exit(1)

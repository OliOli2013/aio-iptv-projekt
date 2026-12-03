import datetime as dt,importlib.util,sys,unittest,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('audit',ROOT/'scripts/aio_security_intelligence.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
NOW=dt.datetime(2026,12,3,21,tzinfo=dt.timezone.utc)
A='00000000-0000-4000-8000-000000000001';B='00000000-0000-4000-8000-000000000002'
def p(u,n):return dict(id=u,display_name=n,role='user',banned_until=None,created_at=m.iso(NOW-dt.timedelta(days=1)))
def j(u,e,mins,ip='192.0.2.1'):return dict(user_id=u,event=e,created_at=m.iso(NOW-dt.timedelta(minutes=mins)),ip_fingerprint=m.fingerprint(ip),detail='')
class Test(unittest.TestCase):
 def run_case(self,events,n='mawel91'):
  return m.analyse([p(A,'maolo91'),p(B,n)],[],events,[],[],{},NOW)
 def test_sequence(self):
  events=[j(A,'login_failed',45),j(A,'password_reset_ok',40),j(A,'login_failed',39),j(B,'register_ok',10)]
  r=self.run_case(events);cases=[x for x in r['cases'] if x['kind']=='registration_sequence'];self.assertEqual(len(cases),1);self.assertEqual(cases[0]['severity'],'review');self.assertEqual(r['metrics']['registration_sequences_30d'],1);self.assertNotIn(m.fingerprint('192.0.2.1'),json.dumps(r));self.assertEqual(cases[0]['key'],next(x for x in self.run_case(events[::-1])['cases'] if x['kind']=='registration_sequence')['key'])
 def test_negative(self):
  for events,n in [([j(A,'login_failed',45),j(B,'register_ok',10)],'mawel91'),([j(A,'password_reset_ok',45),j(B,'register_ok',10,'192.0.2.2')],'mawel91'),([j(A,'password_reset_ok',180),j(B,'register_ok',10)],'mawel91'),([j(A,'password_reset_ok',45),j(B,'register_ok',10)],'different'),([j(A,'password_reset_ok',5),j(B,'register_ok',10)],'mawel91')]:
   self.assertEqual(self.run_case(events,n)['metrics']['registration_sequences_30d'],0)
if __name__=='__main__':unittest.main(verbosity=2)

"""Extra proof 0.1.4: an automation without a user cannot write the house layer.

Run: python3.14 -I proof/0.1.4/no_user_house.py <repository root> <scratch dir>
"""
import json,sys,time
from pathlib import Path
W=Path(sys.argv[1]); scratch=Path(sys.argv[2]); scratch.mkdir(parents=True,exist_ok=True)
sys.path.insert(0,str(W/"proof/harness")); import ha_harness as h
auto=[{"id":"nouser_house","alias":"No user house","triggers":[{"trigger":"time_pattern","minutes":"/1","seconds":0}],"actions":[{"action":"snugboard.save_settings","data":{"layer":"house","settings":{"theme":"pastel"}},"continue_on_error":True}]}]
h.MINIMAL_CONFIGURATION+="automation: "+json.dumps(auto)+"\n"
bad=0
for v in ("2026.11.0","2026.12.3"):
    inst=None
    try:
        inst=h.start_ha(v,scratch); o=h.onboard(inst); inst.add_integration(o.access_token,"snugboard"); time.sleep(5)
        ws=inst.ws(o.access_token); ws.call("snugboard/settings/save_house",settings={"theme":"grey"})
        time.sleep(130); ws=inst.ws(o.access_token)
        house=ws.call("snugboard/settings/get")["house"]
        st=[s for s in inst.rest("GET","/api/states",token=o.access_token) if s["entity_id"].startswith("automation.")]
        refused=sum("house layer needs an administrator" in l for l in inst.logs().splitlines())
        trig=st and st[0]["attributes"].get("last_triggered")
        ok=house=={"theme":"grey"} and refused>0 and bool(trig); bad+=not ok
        print(v,"PASS" if ok else "FAIL",{"house":house,"refusals in log":refused,"last_triggered":trig},flush=True)
    finally:
        if inst: inst.stop()
sys.exit(bad)

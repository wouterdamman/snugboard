"""Extra proof 0.1.2: ha-icon inside the panel.

Run: python3.14 -I proof/0.1.2/icon_probe.py <repository root> <scratch dir>
"""
import json, subprocess, sys, time
from pathlib import Path
W=Path(sys.argv[1]); scratch=Path(sys.argv[2]); scratch.mkdir(parents=True, exist_ok=True)
sys.path.insert(0,str(W/"proof/harness")); import ha_harness as h
for v in ("2026.11.0","2026.12.3"):
    inst=None
    try:
        inst=h.start_ha(v,scratch); o=h.onboard(inst); inst.add_integration(o.access_token,"snugboard"); time.sleep(5)
        t=json.dumps({"access_token":o.access_token,"token_type":"Bearer","expires_in":1800,"hassUrl":inst.base_url,"clientId":inst.client_id,"expires":int(time.time()*1000)+1800000,"refresh_token":o.refresh_token or ""})
        r=subprocess.run(["node",str(W/"proof/0.1.2/icon-probe.mjs"),json.dumps({"url":inst.base_url+"/snugboard","tokens":t})],capture_output=True,text=True,timeout=180)
        print(v,r.stdout.strip() or r.stderr[-500:],flush=True)
    finally:
        if inst: inst.stop()

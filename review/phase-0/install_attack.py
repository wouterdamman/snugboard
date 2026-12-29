#!/usr/bin/env python3
"""Fable review: attack scripts/install-private.py on a throwaway folder.

Usage: install_attack.py <path to install-private.py> <real package zip> <work folder> [kills]

Everything happens under <work folder>. Prints one line per check: ok / FAIL.
"""
import hashlib
import io
import json
import os
import random
import shutil
import signal
import stat
import subprocess
import sys
import time
import zipfile

SCRIPT, REAL_ZIP, WORK = sys.argv[1], sys.argv[2], os.path.abspath(sys.argv[3])
KILLS = int(sys.argv[4]) if len(sys.argv) > 4 else 300
SIGNALS = int(sys.argv[5]) if len(sys.argv) > 5 else 120
PY = os.environ.get("PYTHON_UNDER_TEST", sys.executable)
fails = []
count = 0


def check(label, ok, detail=""):
    global count
    count += 1
    if not ok:
        fails.append(label)
    print("%s  %s %s" % ("ok  " if ok else "FAIL", label, detail if not ok else ""))


def sha(data):
    return hashlib.sha256(data).hexdigest()


def run(*argv, **kw):
    return subprocess.run([PY, "-I", SCRIPT] + list(argv), capture_output=True, text=True, **kw)


def fresh(name):
    """A config folder with things that are not Snugboard's, and a folder outside it."""
    base = os.path.join(WORK, name)
    if os.path.lexists(base):
        subprocess.run(["chmod", "-R", "u+rwx", base], check=False)
        shutil.rmtree(base)
    cfg = os.path.join(base, "config")
    os.makedirs(os.path.join(cfg, ".storage"))
    os.makedirs(os.path.join(cfg, "custom_components", "other_thing"))
    os.makedirs(os.path.join(base, "outside", "deep"))
    for rel, text in (
        ("config/configuration.yaml", "homeassistant:\n  name: Invented\n"),
        ("config/.storage/lovelace", '{"invented": true}\n'),
        ("config/.storage/auth", '{"invented": "users"}\n'),
        ("config/custom_components/other_thing/__init__.py", "x = 1\n"),
        ("config/secrets.yaml", "invented: value\n"),
        ("outside/keep.txt", "must stay\n"),
        ("outside/deep/keep2.txt", "must stay too\n"),
    ):
        with open(os.path.join(base, rel), "w") as f:
            f.write(text)
    return base, cfg


OWN = ("config/custom_components/snugboard", "config/snugboard-install")


def snapshot(base):
    """Everything under base that is not Snugboard's own two folders: type, mode, content."""
    out = {}
    for root, dirs, files in os.walk(base, followlinks=False):
        for name in dirs + files:
            path = os.path.join(root, name)
            rel = os.path.relpath(path, base)
            if any(rel == o or rel.startswith(o + os.sep) for o in OWN):
                continue
            st = os.lstat(path)
            if stat.S_ISLNK(st.st_mode):
                out[rel] = ("link", os.readlink(path))
            elif stat.S_ISDIR(st.st_mode):
                out[rel] = ("dir", stat.S_IMODE(st.st_mode))
            else:
                with open(path, "rb") as f:
                    out[rel] = ("file", stat.S_IMODE(st.st_mode), sha(f.read()), st.st_mtime_ns)
    return out


def own_exists(cfg):
    return [o for o in ("custom_components/snugboard", "snugboard-install") if os.path.lexists(os.path.join(cfg, o))]


def make_zip(entries, info="auto", version="7.7.7", raw_attr=None, compress=None):
    """A package like the build makes, or a hostile one. entries: list of (name, bytes)."""
    buf = io.BytesIO()
    files = [(n, d) for n, d in entries]
    if info == "auto":
        listing = [{"path": n, "bytes": len(d), "sha256": sha(d)} for n, d in entries]
        info_bytes = json.dumps({"name": "snugboard", "version": version, "files": listing}).encode()
        files.append(("package-info.json", info_bytes))
    elif info is not None:
        files.append(("package-info.json", info))
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as z:
        for name, data in files:
            zi = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
            zi.external_attr = ((raw_attr or {}).get(name, stat.S_IFREG | 0o644)) << 16
            zi.compress_type = (compress or {}).get(name, zipfile.ZIP_STORED)
            z.writestr(zi, data)
    return buf.getvalue()


def good_files(version):
    manifest = json.dumps({"domain": "snugboard", "name": "Snugboard", "version": version}).encode()
    return [("manifest.json", manifest), ("__init__.py", b"# invented %s\n" % version.encode()), ("frontend/snugboard-panel.js", b"// %s\n" % version.encode())]


def write(path, data):
    with open(path, "wb") as f:
        f.write(data)
    return path


def valid_install(path):
    """Is this folder one complete version (every file matches its package-info.json)?"""
    try:
        with open(os.path.join(path, "package-info.json"), "rb") as f:
            info = json.load(f)
        listed = {i["path"]: i for i in info["files"]}
        seen = set()
        for root, dirs, files in os.walk(path):
            dirs[:] = [d for d in dirs if d != "__pycache__"]
            for name in files:
                rel = os.path.relpath(os.path.join(root, name), path)
                if rel == "package-info.json":
                    continue
                with open(os.path.join(root, name), "rb") as f:
                    data = f.read()
                if rel not in listed or listed[rel]["sha256"] != sha(data):
                    return None
                seen.add(rel)
        return info["version"] if seen == set(listed) else None
    except (OSError, ValueError, KeyError):
        return None


with open(REAL_ZIP, "rb") as f:
    REAL = f.read()
REAL_SHA = sha(REAL)

# ---------------------------------------------------------------------------------------------
print("== 1. hostile zips, each with the matching checksum: refused, nothing written")
A = good_files("7.7.7")
bomb = b"\0" * (9 * 1024 * 1024)
hostile = {
    "dot-dot name": make_zip(A + [("../evil.py", b"x")]),
    "dot-dot deep": make_zip(A + [("frontend/../../evil.py", b"x")]),
    "absolute name": make_zip(A + [("/tmp/fable-evil.py", b"x")]),
    "backslash name": make_zip(A + [("..\\evil.py", b"x")]),
    "name with a space": make_zip(A + [("a b.py", b"x")]),
    "name with a newline": make_zip(A + [("a\nb.py", b"x")]),
    "unicode name": make_zip(A + [("\u202eevil.py", b"x")]),
    "very long name": make_zip(A + [("a" * 300 + ".py", b"x")]),
    "very deep name": make_zip(A + [("/".join(["d"] * 12) + "/x.py", b"x")]),
    "symlink entry": make_zip(A + [("link", b"/etc/passwd")], raw_attr={"link": stat.S_IFLNK | 0o777}),
    "device entry": make_zip(A + [("dev", b"")], raw_attr={"dev": stat.S_IFCHR | 0o666}),
    "setuid entry": make_zip(A + [("su.py", b"x")], raw_attr={"su.py": stat.S_IFREG | 0o4755}),
    "directory entry": make_zip(A + [("frontend2/", b"")]),
    "names that differ in capitals": make_zip(A + [("Manifest.json", b"{}")]),
    "file and folder with one name": make_zip(A + [("frontend", b"x")]),
    "python cache inside": make_zip(A + [("__pycache__/x.pyc", b"x")]),
    "entry that the list lacks": make_zip(A, info=json.dumps({"name": "snugboard", "version": "7.7.7", "files": [{"path": n, "bytes": len(d), "sha256": sha(d)} for n, d in A[:-1]]}).encode()),
    "list names a path outside": make_zip(A, info=json.dumps({"name": "snugboard", "version": "7.7.7", "files": [{"path": "../x", "bytes": 1, "sha256": "0" * 64}]}).encode()),
    "list with a wrong hash": make_zip(A, info=json.dumps({"name": "snugboard", "version": "7.7.7", "files": [{"path": n, "bytes": len(d), "sha256": "0" * 64} for n, d in A]}).encode()),
    "no list": make_zip(A, info=None),
    "other domain": make_zip([("manifest.json", b'{"domain": "evil", "version": "7.7.7"}'), ("__init__.py", b"")]),
    "version with a slash": make_zip(good_files("../../x"), version="../../x"),
    "nine megabyte file (deflated)": make_zip(A + [("big.bin", bomb)], compress={"big.bin": zipfile.ZIP_DEFLATED}),
    "two hundred and fifty files": make_zip(A + [("f%d.py" % i, b"x") for i in range(250)]),
    "not a zip": b"hello, I am not a zip file" * 10,
    "empty file": b"",
    "real package with one byte changed": REAL[:5000] + bytes([REAL[5000] ^ 1]) + REAL[5001:],
    "real package with bytes added": REAL + b"extra",
}
# A duplicate name needs a hand-made archive: zipfile refuses to write one quietly.
dup = io.BytesIO()
with zipfile.ZipFile(dup, "w") as z:
    import warnings

    warnings.simplefilter("ignore")
    for name, data in A + [("__init__.py", b"# second copy\n")]:
        z.writestr(zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0)), data)
    listing = [{"path": n, "bytes": len(d), "sha256": sha(d)} for n, d in A]
    z.writestr(zipfile.ZipInfo("package-info.json", date_time=(1980, 1, 1, 0, 0, 0)), json.dumps({"name": "snugboard", "version": "7.7.7", "files": listing}))
hostile["duplicate entry"] = dup.getvalue()

base, cfg = fresh("hostile")
before = snapshot(base)
for label, data in hostile.items():
    zpath = write(os.path.join(base, "evil.zip"), data)
    for dry in ((), ("--dry-run",)):
        r = run("install", zpath, "--config", cfg, "--sha256", sha(data), *dry)
        os.remove(zpath) if dry else None
        problems = []
        if r.returncode != 1:
            problems.append("exit %d" % r.returncode)
        if own_exists(cfg):
            problems.append("created %s" % own_exists(cfg))
        after = snapshot(base)
        after.pop("evil.zip", None)
        if after != before:
            problems.append("something outside changed")
        if os.path.exists("/tmp/fable-evil.py"):
            problems.append("/tmp/fable-evil.py exists")
        if "Traceback" in r.stderr:
            problems.append("traceback")
        check("hostile zip refused%s: %s" % (" (dry run)" if dry else "", label), not problems, "; ".join(problems) + " | " + r.stderr.strip()[:160])
        for o in own_exists(cfg):
            shutil.rmtree(os.path.join(cfg, o), ignore_errors=True)

# ---------------------------------------------------------------------------------------------
print("== 2. checksum handling")
base, cfg = fresh("checksum")
zreal = write(os.path.join(base, "real.zip"), REAL)
before = snapshot(base)
r = run("install", zreal, "--config", cfg, "--sha256", "0" * 64)
check("wrong checksum: exit 1 and nothing written", r.returncode == 1 and not own_exists(cfg) and snapshot(base) == before, r.stderr[:200])
r = run("install", zreal, "--config", cfg)
check("no checksum given: refused", r.returncode == 1 and not own_exists(cfg), "exit %d %s" % (r.returncode, r.stderr[:120]))
write(zreal + ".sha256", (REAL_SHA + "  real.zip\n").encode())
r = run("install", zreal, "--config", cfg, "--sha256", "")
check("empty checksum with a .sha256 file next to the zip: refused", r.returncode == 1 and not own_exists(cfg), "exit %d" % r.returncode)
os.remove(zreal + ".sha256")
r = run("install", zreal, "--config", cfg, "--sha256", "  " + REAL_SHA.upper() + " ", "--dry-run")
check("checksum in capitals with spaces is accepted (dry run)", r.returncode == 0 and not own_exists(cfg), r.stderr[:200])
os.symlink(zreal, os.path.join(base, "link.zip"))
r = run("install", os.path.join(base, "link.zip"), "--config", cfg, "--sha256", REAL_SHA, "--dry-run")
print("      note: a zip that is a symbolic link gives exit %d: %s" % (r.returncode, (r.stderr or r.stdout).strip()[:140]))
os.remove(os.path.join(base, "link.zip"))

# ---------------------------------------------------------------------------------------------
print("== 3. symbolic links where the script writes or deletes")
ZA = make_zip(good_files("1.0.0"), version="1.0.0")
ZB = make_zip(good_files("2.0.0"), version="2.0.0")
ZC = make_zip(good_files("3.0.0"), version="3.0.0")


def install(cfg, data, *extra):
    z = write(os.path.join(os.path.dirname(cfg), "pkg-%s.zip" % sha(data)[:8]), data)
    r = run("install", z, "--config", cfg, "--sha256", sha(data), *extra)
    os.remove(z)
    return r


for label, make in (
    ("custom_components is a link", lambda b, c: (shutil.rmtree(os.path.join(c, "custom_components")), os.symlink(os.path.join(b, "outside"), os.path.join(c, "custom_components")))),
    ("custom_components/snugboard is a link", lambda b, c: os.symlink(os.path.join(b, "outside"), os.path.join(c, "custom_components", "snugboard"))),
    ("snugboard-install is a link", lambda b, c: os.symlink(os.path.join(b, "outside"), os.path.join(c, "snugboard-install"))),
    ("snugboard-install/previous is a link", lambda b, c: (os.mkdir(os.path.join(c, "snugboard-install")), os.symlink(os.path.join(b, "outside"), os.path.join(c, "snugboard-install", "previous")))),
    ("snugboard-install/staging is a link", lambda b, c: (os.mkdir(os.path.join(c, "snugboard-install")), os.symlink(os.path.join(b, "outside"), os.path.join(c, "snugboard-install", "staging")))),
    ("snugboard-install/old is a link", lambda b, c: (os.mkdir(os.path.join(c, "snugboard-install")), os.symlink(os.path.join(b, "outside"), os.path.join(c, "snugboard-install", "old")))),
    ("snugboard-install/swap is a link", lambda b, c: (os.mkdir(os.path.join(c, "snugboard-install")), os.symlink(os.path.join(b, "outside"), os.path.join(c, "snugboard-install", "swap")))),
    ("snugboard-install/lock is a link to a file outside", lambda b, c: (os.mkdir(os.path.join(c, "snugboard-install")), os.symlink(os.path.join(b, "outside", "keep.txt"), os.path.join(c, "snugboard-install", "lock")))),
    ("snugboard-install/journal.json is a link to a file outside", lambda b, c: (os.mkdir(os.path.join(c, "snugboard-install")), os.symlink(os.path.join(b, "outside", "keep.txt"), os.path.join(c, "snugboard-install", "journal.json")))),
    ("snugboard-install/journal.json.tmp is a link to a file outside", lambda b, c: (os.mkdir(os.path.join(c, "snugboard-install")), os.symlink(os.path.join(b, "outside", "keep.txt"), os.path.join(c, "snugboard-install", "journal.json.tmp")))),
):
    base, cfg = fresh("links")
    make(base, cfg)
    before = snapshot(base)
    outside_before = snapshot(os.path.join(base, "outside"))
    results = []
    for cmd in (lambda: install(cfg, ZA), lambda: run("rollback", "--config", cfg), lambda: run("remove", "--config", cfg), lambda: run("remove", "--config", cfg, "--discard-changes"), lambda: run("status", "--config", cfg)):
        r = cmd()
        results.append(r.returncode)
    outside_ok = snapshot(os.path.join(base, "outside")) == outside_before
    tmp_special = "journal.json.tmp" in label  # the script may replace its own temp file name
    check("links: %s -> outside untouched (exit codes %s)" % (label, results), outside_ok and snapshot(base) == before or (tmp_special and outside_ok), "outside changed" if not outside_ok else "config changed")

# Links inside the folders that are deleted.
base, cfg = fresh("links-inside")
check("install A", install(cfg, ZA).returncode == 0)
check("install B", install(cfg, ZB).returncode == 0)
os.symlink(os.path.join(base, "outside"), os.path.join(cfg, "snugboard-install", "previous", "sneaky"))
os.symlink(os.path.join(base, "outside", "keep.txt"), os.path.join(cfg, "custom_components", "snugboard", "sneaky.txt"))
os.link(os.path.join(cfg, "configuration.yaml"), os.path.join(cfg, "custom_components", "snugboard", "hardlink.yaml"))
before = snapshot(base)
r1 = run("remove", "--config", cfg)
r2 = run("rollback", "--config", cfg)
r3 = run("remove", "--config", cfg, "--discard-changes")
check("links inside current and previous: remove refuses first (%d), rollback refuses (%d), then --discard-changes removes (%d), all else untouched" % (r1.returncode, r2.returncode, r3.returncode), r1.returncode == 1 and r3.returncode == 0 and snapshot(base) == before and not own_exists(cfg), "%s | %s" % (r3.stderr[:200], own_exists(cfg)))

# ---------------------------------------------------------------------------------------------
print("== 4. the normal route, and what is touched")
base, cfg = fresh("normal")
before = snapshot(base)
steps = [("install A", lambda: install(cfg, ZA), "1.0.0", None), ("install A again", lambda: install(cfg, ZA), "1.0.0", None), ("upgrade to B", lambda: install(cfg, ZB), "2.0.0", "1.0.0"), ("upgrade to C", lambda: install(cfg, ZC), "3.0.0", "2.0.0"), ("rollback", lambda: run("rollback", "--config", cfg), "2.0.0", "3.0.0"), ("rollback again goes forward", lambda: run("rollback", "--config", cfg), "3.0.0", "2.0.0"), ("downgrade to A by install", lambda: install(cfg, ZA), "1.0.0", "3.0.0")]
for label, action, cur, prev in steps:
    r = action()
    got_cur = valid_install(os.path.join(cfg, "custom_components", "snugboard"))
    got_prev = valid_install(os.path.join(cfg, "snugboard-install", "previous")) if os.path.lexists(os.path.join(cfg, "snugboard-install", "previous")) else None
    left = sorted(os.listdir(os.path.join(cfg, "snugboard-install")))
    check("%s: exit 0, current %s, previous %s, only lock and previous left, nothing else touched" % (label, cur, prev), r.returncode == 0 and got_cur == cur and got_prev == prev and set(left) <= {"lock", "previous"} and snapshot(base) == before, "exit %d cur %s prev %s left %s %s" % (r.returncode, got_cur, got_prev, left, r.stderr[:150]))
modes = set()
for root, dirs, files in os.walk(os.path.join(cfg, "custom_components", "snugboard")):
    modes.add(("d", stat.S_IMODE(os.lstat(root).st_mode)))
    for f in files:
        modes.add(("f", stat.S_IMODE(os.lstat(os.path.join(root, f)).st_mode)))
check("files are 0644 and folders 0755", modes == {("d", 0o755), ("f", 0o644)}, str(modes))
old_umask = os.umask(0o077)
base2, cfg2 = fresh("umask")
install(cfg2, ZA)
os.umask(old_umask)
m = stat.S_IMODE(os.lstat(os.path.join(cfg2, "custom_components", "snugboard", "__init__.py")).st_mode)
check("with umask 077 the files are still readable for the Home Assistant user (0644)", m == 0o644, oct(m))
# Edited install
with open(os.path.join(cfg, "custom_components", "snugboard", "__init__.py"), "a") as f:
    f.write("# edited by a person\n")
r = install(cfg, ZB)
check("an edited install is refused and kept", r.returncode == 1 and "edited by a person" in open(os.path.join(cfg, "custom_components", "snugboard", "__init__.py")).read(), r.stderr[:200])
r = run("remove", "--config", cfg)
check("remove refuses an edited install", r.returncode == 1 and os.path.exists(os.path.join(cfg, "custom_components", "snugboard", "__init__.py")))
r = run("remove", "--config", cfg, "--dry-run", "--discard-changes")
check("remove --dry-run writes nothing", r.returncode == 0 and os.path.exists(os.path.join(cfg, "custom_components", "snugboard", "__init__.py")))
r = run("remove", "--config", cfg, "--discard-changes")
check("remove --discard-changes removes both folders and nothing else", r.returncode == 0 and not own_exists(cfg) and snapshot(base) == before, "%s %s" % (r.stderr[:200], own_exists(cfg)))
check("custom_components and the other integration are still there", os.path.exists(os.path.join(cfg, "custom_components", "other_thing", "__init__.py")))
# Unknown files in snugboard-install
base, cfg = fresh("extra-in-install")
install(cfg, ZA)
write(os.path.join(cfg, "snugboard-install", "my-notes.txt"), b"a person put this here\n")
r = run("remove", "--config", cfg)
kept = os.path.exists(os.path.join(cfg, "snugboard-install", "my-notes.txt"))
check("remove leaves a file it did not make in snugboard-install and says so (exit %d)" % r.returncode, kept and r.returncode == 2, r.stderr[:200])
# A folder that was not installed by the script
base, cfg = fresh("foreign")
os.makedirs(os.path.join(cfg, "custom_components", "snugboard"))
write(os.path.join(cfg, "custom_components", "snugboard", "__init__.py"), b"# copied by hand\n")
r = install(cfg, ZA)
check("a hand-copied snugboard folder is not replaced without --discard-changes", r.returncode == 1 and open(os.path.join(cfg, "custom_components", "snugboard", "__init__.py")).read() == "# copied by hand\n", r.stderr[:160])
r = run("remove", "--config", cfg)
check("remove refuses a hand-copied snugboard folder", r.returncode == 1 and os.path.exists(os.path.join(cfg, "custom_components", "snugboard", "__init__.py")))
# Wrong config folders
for label, path in (("a folder without configuration.yaml", os.path.join(base, "outside")), ("the root folder", "/"), ("a file", os.path.join(cfg, "configuration.yaml")), ("a folder that does not exist", os.path.join(base, "nope"))):
    r = install(path if path != "/" else "/", ZA) if False else run("install", write(os.path.join(base, "p.zip"), ZA), "--config", path, "--sha256", sha(ZA))
    check("refuses %s as config folder" % label, r.returncode == 1, "exit %d %s" % (r.returncode, r.stderr[:150]))

# ---------------------------------------------------------------------------------------------
print("== 5. files the person may not delete (as when Home Assistant runs as another user)")
base, cfg = fresh("readonly")
install(cfg, ZA)
install(cfg, ZB)
cache = os.path.join(cfg, "snugboard-install", "previous", "__pycache__")
os.mkdir(cache)
write(os.path.join(cache, "x.cpython-314.pyc"), b"made by Home Assistant")
os.chmod(cache, 0o555)
r = install(cfg, ZC)
cur = valid_install(os.path.join(cfg, "custom_components", "snugboard"))
prev = valid_install(os.path.join(cfg, "snugboard-install", "previous"))
check("upgrade with an undeletable cache folder in the old previous: exit 2, new version in place, previous kept", r.returncode == 2 and cur == "3.0.0" and prev == "2.0.0", "exit %d cur %s prev %s | %s" % (r.returncode, cur, prev, r.stderr[:300]))
print("      message: %s" % r.stderr.strip()[:400])
s = run("status", "--config", cfg)
print("      status exit %d: %s" % (s.returncode, (s.stdout + s.stderr).strip().replace("\n", " | ")[:400]))
r = install(cfg, ZC)
print("      same command again: exit %d: %s" % (r.returncode, (r.stdout + r.stderr).strip().replace("\n", " | ")[:300]))
os.chmod(os.path.join(cfg, "snugboard-install", "old", "__pycache__") if os.path.exists(os.path.join(cfg, "snugboard-install", "old", "__pycache__")) else cache, 0o755)
r = install(cfg, ZC)
s = run("status", "--config", cfg)
check("after the person fixes the permission, the same command finishes and status is clean", r.returncode == 0 and s.returncode == 0 and set(os.listdir(os.path.join(cfg, "snugboard-install"))) <= {"lock", "previous"}, "exit %d/%d %s %s" % (r.returncode, s.returncode, os.listdir(os.path.join(cfg, "snugboard-install")), (r.stdout + r.stderr)[:200]))

# ---------------------------------------------------------------------------------------------
print("== 6. two runs at once")
base, cfg = fresh("race")
install(cfg, ZA)
zb = write(os.path.join(base, "b.zip"), ZB)
zc = write(os.path.join(base, "c.zip"), ZC)
outcomes = []
for _ in range(15):
    procs = [subprocess.Popen([PY, "-I", SCRIPT, "install", z, "--config", cfg, "--sha256", sha(d)], stdout=subprocess.PIPE, stderr=subprocess.PIPE) for z, d in ((zb, ZB), (zc, ZC), (zb, ZB))]
    codes = [p.wait() for p in procs]
    for p in procs:
        p.stdout.close(); p.stderr.close()
    outcomes.append(tuple(codes))
    cur = valid_install(os.path.join(cfg, "custom_components", "snugboard"))
    if cur is None or any(c not in (0, 1) for c in codes):
        break
s = run("status", "--config", cfg)
check("three installs at once, fifteen times: every exit is 0 or 1, the result is one whole version, status is clean", all(all(c in (0, 1) for c in o) for o in outcomes) and valid_install(os.path.join(cfg, "custom_components", "snugboard")) is not None and s.returncode == 0, "%s %s" % (outcomes[-3:], s.stdout[:200]))

# ---------------------------------------------------------------------------------------------
print("== 7. killed at a random moment (SIGKILL), %d times, then the guide's advice: run it again" % KILLS)
random.seed(20261229)
base, cfg = fresh("kill")
before = snapshot(base)
zips = {"A": (write(os.path.join(base, "a.zip"), ZA), ZA), "B": (write(os.path.join(base, "b.zip"), ZB), ZB), "C": (write(os.path.join(base, "c.zip"), ZC), ZC), "R": (write(os.path.join(base, "r.zip"), REAL), REAL)}
before = snapshot(base)
check("start: install A", run("install", zips["A"][0], "--config", cfg, "--sha256", sha(ZA)).returncode == 0)
stats = {"killed": 0, "finished": 0, "current_missing_after_kill": 0, "status2": 0, "partial_current": 0, "bad_recovery": 0, "outside_changed": 0, "leftovers": 0, "lost_good_version": 0}
cur_path = os.path.join(cfg, "custom_components", "snugboard")
timings = []
for i in range(KILLS):
    kind = random.choice(["install", "install", "install", "rollback", "remove"])
    if kind == "install":
        key = random.choice("ABCR")
        argv = ["install", zips[key][0], "--config", cfg, "--sha256", sha(zips[key][1])]
    else:
        argv = [kind, "--config", cfg]
    had_good = valid_install(cur_path) is not None
    p = subprocess.Popen([PY, "-I", SCRIPT] + argv, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    delay = random.choice(timings) * random.random() * 1.2 if timings and random.random() < 0.9 else random.random() * 0.12
    try:
        t0 = time.monotonic()
        p.wait(timeout=delay)
        timings.append(time.monotonic() - t0)
        stats["finished"] += 1
        killed = False
    except subprocess.TimeoutExpired:
        p.send_signal(signal.SIGKILL)
        p.wait()
        stats["killed"] += 1
        killed = True
    # What Home Assistant would find right now if it restarted.
    if os.path.lexists(cur_path):
        if valid_install(cur_path) is None:
            stats["partial_current"] += 1
            print("      PARTIAL current after %s (killed=%s), iteration %d" % (argv[0], killed, i))
    elif killed and kind != "remove" and had_good:
        stats["current_missing_after_kill"] += 1
    if snapshot(base) != before:
        stats["outside_changed"] += 1
    if killed:
        s = run("status", "--config", cfg)
        if s.returncode == 2:
            stats["status2"] += 1
        # The advice of the guide: run the same command again.
        r = run(*argv)
        if r.returncode not in (0, 1):
            stats["bad_recovery"] += 1
            print("      recovery exit %d after killed %s: %s" % (r.returncode, argv[0], r.stderr.strip()[:300]))
        if kind != "remove" and had_good and valid_install(cur_path) is None:
            stats["lost_good_version"] += 1
            print("      no whole version in place after recovery of %s: %s" % (argv[0], (r.stdout + r.stderr).strip()[:300]))
        s = run("status", "--config", cfg)
        if s.returncode != 0:
            stats["bad_recovery"] += 1
            print("      status exit %d after recovery: %s" % (s.returncode, (s.stdout + s.stderr).strip()[:300]))
    inst = os.path.join(cfg, "snugboard-install")
    if os.path.isdir(inst) and not set(os.listdir(inst)) <= {"lock", "previous"}:
        stats["leftovers"] += 1
        print("      leftovers after %s: %s" % (argv[0], os.listdir(inst)))
    if not os.path.lexists(cur_path):
        run("install", zips["A"][0], "--config", cfg, "--sha256", sha(ZA))
print("      %s" % stats)
check("kill fuzz: custom_components/snugboard was never a half version", stats["partial_current"] == 0)
check("kill fuzz: running the same command again always ended with exit 0 or 1 and a clean status", stats["bad_recovery"] == 0)
check("kill fuzz: a whole version was in place after every recovery", stats["lost_good_version"] == 0)
check("kill fuzz: nothing outside the two folders changed", stats["outside_changed"] == 0 and snapshot(base) == before)
check("kill fuzz: no leftovers after a completed or recovered command", stats["leftovers"] == 0)
check("kill fuzz: enough runs were really killed (%d of %d)" % (stats["killed"], KILLS), stats["killed"] >= KILLS // 4)

# ---------------------------------------------------------------------------------------------
print("== 8. Ctrl-C and terminate at a random moment")
base, cfg = fresh("signals")
zips = {"A": (write(os.path.join(base, "a.zip"), ZA), ZA), "B": (write(os.path.join(base, "b.zip"), ZB), ZB)}
before = snapshot(base)
run("install", zips["A"][0], "--config", cfg, "--sha256", sha(ZA))
codes = {}
early = {}
changed_on_death = 0
done_msgs = 0
bad = 0


def own_tree(cfg):
    out = {}
    for own in ("custom_components/snugboard", "snugboard-install"):
        top = os.path.join(cfg, own)
        for root, dirs, files in os.walk(top):
            for name in dirs + files:
                path = os.path.join(root, name)
                rel = os.path.relpath(path, cfg)
                if rel == "snugboard-install/lock":
                    continue
                out[rel] = sha(open(path, "rb").read()) if os.path.isfile(path) and not os.path.islink(path) else "dir"
    return out


for i in range(SIGNALS):
    key = "AB"[i % 2]
    before_run = own_tree(cfg)
    p = subprocess.Popen([PY, "-I", SCRIPT, "install", zips[key][0], "--config", cfg, "--sha256", sha(zips[key][1])], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    time.sleep(random.random() * (sum(timings) / len(timings) if timings else 0.08))
    p.send_signal(random.choice([signal.SIGINT, signal.SIGTERM, signal.SIGHUP]))
    out, err = p.communicate()
    codes[p.returncode] = codes.get(p.returncode, 0) + 1
    started = "install-private:" in err or "install-private:" in out
    if p.returncode < 0 or "Traceback" in err:
        early[p.returncode] = early.get(p.returncode, 0) + 1  # died before the script could answer
    after = own_tree(cfg)
    want = "1.0.0" if key == "A" else "2.0.0"
    if p.returncode == 1 and after != before_run:
        bad += 1
        print("      exit 1 (nothing was changed) but the folders differ: %s | %s" % (sorted(set(after) ^ set(before_run))[:6], err.strip()[-200:]))
    if p.returncode < 0 and after != before_run:
        changed_on_death += 1
    if p.returncode == 0 and valid_install(os.path.join(cfg, "custom_components", "snugboard")) != want:
        bad += 1
        print("      exit 0 but the installed version is not %s: %s" % (want, err.strip()[-200:]))
    if p.returncode == 0 and "already done" in err:
        done_msgs += 1
    if p.returncode not in (0, 1, 2) and started:
        bad += 1
        print("      exit %d after the script had started talking: %s" % (p.returncode, err.strip()[-300:]))
    if valid_install(os.path.join(cfg, "custom_components", "snugboard")) is None:
        r = run("install", zips[key][0], "--config", cfg, "--sha256", sha(zips[key][1]))
        if valid_install(os.path.join(cfg, "custom_components", "snugboard")) is None:
            bad += 1
            print("      no whole version after a signal and a second run: %s" % r.stderr[:200])
print("      exit codes %s; died before it could answer %s; folders changed by a run that died without a message: %d; 'already done' messages: %d" % (codes, early, changed_on_death, done_msgs))
check("signals: exit 1 changed nothing, exit 0 installed the asked version, a whole version after the next run", bad == 0 and snapshot(base) == before)

print()
print("%d checks, %d failed" % (count, len(fails)))
for f in fails:
    print("FAILED: " + f)
sys.exit(1 if fails else 0)

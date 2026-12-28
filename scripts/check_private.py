#!/usr/bin/env python3
"""Matching core of the private data check. Run through scripts/check-private.sh.

Usage (python3 -I, standard library only):
  check_private.py staged [--require]         staged file names and staged content
  check_private.py message FILE [--require]   a commit message file ('#' lines ignored)

Only paths, 'file #n' and line numbers are printed, never matched text or terms.
Exit codes: 0 clean (or skipped), 1 hit, 2 error or unusable input (fail closed).
"""
import os
import re
import subprocess
import sys
import unicodedata

PROG = "check-private"
PRIVATE_PREFIX = "docs/private/"
# A word character is a Unicode letter or digit: everything else (including '_')
# is a boundary. Same as \w minus '_'.
LEFT = r"(?<![^\W_])"
RIGHT = r"(?![^\W_])"


class Fail(Exception):
    """Stop with exit code 2 and a message that carries no content."""


def die(msg):
    raise Fail(msg)


def out(text):
    sys.stdout.buffer.write(text.encode("utf-8", "backslashreplace") + b"\n")


def err(text):
    sys.stderr.write(PROG + ": " + text + "\n")


def git(args):
    """Run git, return stdout bytes. Any failure stops the check (exit 2).

    git's own stderr is dropped on purpose: it can echo a path or a blob name.
    """
    try:
        proc = subprocess.run(["git"] + args, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    except OSError:
        die("git is not available")
    if proc.returncode != 0:
        die("git failed, check stopped")
    return proc.stdout


def find_list():
    """The blocklist path: $SNUGBOARD_BLOCKLIST, else the main checkout's copy."""
    env = os.environ.get("SNUGBOARD_BLOCKLIST")
    if env:
        return env
    common = git(["rev-parse", "--git-common-dir"]).decode("utf-8", "replace").strip()
    common_abs = os.path.realpath(common)
    if os.path.basename(common_abs) == ".git":
        main = os.path.dirname(common_abs)
    else:
        main = git(["rev-parse", "--show-toplevel"]).decode("utf-8", "replace").strip()
    return os.path.join(main, "docs", "private", "blocklist.txt")


def load_pattern(path):
    """Read the list and build one regex matching any term as a whole word."""
    try:
        with open(path, "rb") as f:
            raw = f.read()
    except OSError:
        die("blocklist unreadable")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        die("blocklist unreadable (not UTF-8)")
    alts = []
    for line in text.split("\n"):
        term = line.strip()
        if not term or term.startswith("#"):
            continue
        term = unicodedata.normalize("NFC", term).casefold()
        # Boundaries only next to a letter or digit at the term's edge.
        body = re.escape(term)
        if term[0].isalnum():
            body = LEFT + body
        if term[-1].isalnum():
            body = body + RIGHT
        alts.append(body)
    if not alts:
        die("blocklist has no usable terms")
    return re.compile("(?:" + "|".join(alts) + ")")


def has_hit(pattern, data):
    """Does this line (bytes) contain a term? Invalid bytes stay as boundaries."""
    text = data.decode("utf-8", "surrogateescape")
    text = unicodedata.normalize("NFC", text).casefold()
    return pattern.search(text) is not None


def show(data):
    """A path for output. Invalid bytes stay visible as escapes (see out())."""
    return data.decode("utf-8", "surrogateescape")


def is_private(path):
    return path.decode("utf-8", "surrogateescape").casefold().startswith(PRIVATE_PREFIX)


def staged(required):
    names = [p for p in git(["diff", "--cached", "--name-only", "-z", "--diff-filter=ACMRT"]).split(b"\0") if p]

    # Paths under docs/private/ are blocked before anything else, so this holds
    # even when no list exists and the content check would be skipped.
    private = [n for n, p in enumerate(names, 1) if is_private(p)]
    if private:
        for n in private:
            out(PROG + ": BLOCKED staged path under docs/private/ in file #%d" % n)
        out(PROG + ": %d hit(s). Commit stopped." % len(private))
        return 1

    path = find_list()
    if not os.path.exists(path):
        if required:
            err("blocklist required but not found")
            return 1
        err("no blocklist found, check skipped (a contributor clone has none)")
        return 0
    pattern = load_pattern(path)

    hits = 0
    for n, name in enumerate(names, 1):
        name_hit = has_hit(pattern, name)
        if name_hit:
            out(PROG + ": BLOCKED file name hit in staged file #%d" % n)
            hits += 1
        # The staged content (index), not the working tree.
        blob = git(["--no-pager", "show", b":" + name])
        for lineno, line in enumerate(blob.split(b"\n"), 1):
            if has_hit(pattern, line):
                where = "file #%d" % n if name_hit else show(name)
                out(PROG + ": BLOCKED content hit at %s:%d" % (where, lineno))
                hits += 1
    return finish(hits)


def message(msgfile, required):
    path = find_list()
    if not os.path.exists(path):
        if required:
            err("blocklist required but not found")
            return 1
        err("no blocklist found, check skipped (a contributor clone has none)")
        return 0
    pattern = load_pattern(path)

    if not os.path.isfile(msgfile):
        die("commit message file unreadable")
    try:
        with open(msgfile, "rb") as f:
            data = f.read()
    except OSError:
        die("commit message file unreadable")

    hits = 0
    for lineno, line in enumerate(data.split(b"\n"), 1):
        if line.startswith(b"#"):
            continue
        if has_hit(pattern, line):
            out(PROG + ": BLOCKED commit message line %d" % lineno)
            hits += 1
    return finish(hits)


def finish(hits):
    if hits:
        out(PROG + ": %d hit(s). Commit stopped." % hits)
        return 1
    out(PROG + ": clean")
    return 0


def main(argv):
    args = argv[1:]
    usage = "usage: check-private.sh staged|message FILE [--require]"
    if not args:
        die(usage)
    mode = args.pop(0)
    msgfile = None
    if mode == "message":
        if not args:
            die(usage)
        msgfile = args.pop(0)
    elif mode != "staged":
        die("unknown mode (use staged or message)")
    required = False
    for arg in args:
        if arg == "--require":
            required = True
        else:
            die("unknown argument")

    try:
        subprocess.run(["git", "rev-parse", "--git-dir"], stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, check=True)
    except (OSError, subprocess.CalledProcessError):
        die("not inside a git repository")

    if mode == "staged":
        return staged(required)
    return message(msgfile, required)


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv))
    except Fail as exc:
        err(str(exc))
        sys.exit(2)
    except Exception:
        # No traceback: it could show content. Fail closed with exit 2.
        err("internal error, check stopped")
        sys.exit(2)

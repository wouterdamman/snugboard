#!/usr/bin/env python3
"""Install the Snugboard package into a Home Assistant config folder, and put it back.

One file, Python 3.9 or newer, standard library only, no network. It runs on a Mac and inside
a Home Assistant container.

    install-private.py install <zip> --config <folder> --sha256 <hash> [--dry-run] [--discard-changes]
    install-private.py rollback --config <folder> [--dry-run] [--discard-changes]
    install-private.py remove   --config <folder> [--dry-run] [--discard-changes]
    install-private.py status   --config <folder>

Exit 0: done, or nothing to do. Exit 1: refused, nothing was changed. Exit 2: something is half
done; the message says exactly what to do.

What it touches: <config>/custom_components/snugboard and <config>/snugboard-install (its own
folder: the previous version, a lock and a small journal). Nothing else. It never edits
configuration.yaml, never restarts Home Assistant and never touches .storage.

The swap is a short list of renames written to a journal first. After an interruption the next
command reads the journal and puts everything back (or finishes the cleanup), so a good version
is never lost. See docs/security/threat-model.md (T40, T41) for what this guards against.
"""

from __future__ import annotations

import argparse
import errno
import fcntl
import hashlib
import hmac
import json
import os
import re
import shutil
import signal
import stat
import struct
import sys
import zlib

NAME = "install-private"
DOMAIN = "snugboard"
INFO_NAME = "package-info.json"

# Limits. The real package is about 80 KiB in 16 files.
MAX_ZIP_BYTES = 16 * 1024 * 1024
MAX_FILE_BYTES = 8 * 1024 * 1024
MAX_TOTAL_BYTES = 24 * 1024 * 1024
MAX_FILES = 200
MAX_NAME_LENGTH = 150
MAX_DEPTH = 6

SAFE_NAME = re.compile(r"^[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*\Z")
SAFE_VERSION = re.compile(r"^[0-9A-Za-z][0-9A-Za-z.+_-]{0,39}\Z")
HEX64 = re.compile(r"^[0-9a-f]{64}\Z")

# Names of the folders the script works with. The journal holds only these tokens, never paths.
TOKENS = ("current", "previous", "staging", "old", "swap")
JOURNAL_OPS = ("install", "rollback", "remove")


class Refused(Exception):
    """Nothing was changed. Exit 1."""


class HalfDone(Exception):
    """Something is half done and a person must act. Exit 2."""


class Interrupted(Exception):
    """A signal (Ctrl-C, terminate) arrived. Handled like any other failure."""


# The command whose work is done and durable, for the message after a Ctrl-C. Emptied by main.
WORK_DONE = []

# The signals that arrived. A signal is only written down here: raising an exception between two
# file operations would leave things behind that nobody knows of. Emptied by main.
SIGNALS = []


def stop_if_asked():
    """A safe place to stop: what is on disk is known, and the caller can put it back.

    There is none after the commit point and none while things are put back, so those always end
    whole, and the message can say what is true.
    """
    if SIGNALS:
        raise Interrupted("stopped by signal %d" % SIGNALS[0])


def checkpoint(name):
    """A place where tests inject a failure or a crash. Does nothing."""


# ---------------------------------------------------------------------------------------------
# Reading the package (all of it happens in memory, before anything is written)
# ---------------------------------------------------------------------------------------------


def read_limited(path, limit, what):
    try:
        fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
    except OSError as err:
        raise Refused("cannot open %s (%s). Check the path and try again." % (what, err.strerror))
    try:
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode):
            raise Refused("%s is not a plain file. Use the file you downloaded." % what)
        if st.st_size > limit:
            raise Refused(
                "%s is %d bytes, more than the %d bytes a Snugboard package can be. "
                "It is not a Snugboard package." % (what, st.st_size, limit)
            )
        chunks = []
        size = 0
        while True:
            chunk = os.read(fd, 1024 * 1024)
            if not chunk:
                break
            size += len(chunk)
            if size > limit:
                raise Refused("%s grew while it was read. Try again." % what)
            chunks.append(chunk)
        return b"".join(chunks)
    finally:
        os.close(fd)


def safe_entry_name(name):
    """The package holds plain relative paths with a short, boring alphabet."""
    if not name or len(name) > MAX_NAME_LENGTH or not SAFE_NAME.match(name):
        return False
    parts = name.split("/")
    return len(parts) <= MAX_DEPTH and all(p not in (".", "..") for p in parts)


def parse_zip(data):
    """Return {name: bytes} for a package zip, or raise Refused naming the problem.

    The format is the one scripts/package-lib.mjs writes: no zip comment, no zip64, no data
    descriptors, entries stored (compressed ones are accepted but bounded). Everything else is
    refused, because a package that was not made by our build is not a package.
    """
    bad = "The file is not a Snugboard package (%s). Download it again from the build."
    if len(data) < 22 or data[-22:-18] != b"PK\x05\x06":
        raise Refused(bad % "no zip end record")
    (disk, cd_disk, count_here, count, cd_size, cd_offset, comment_len) = struct.unpack(
        "<HHHHIIH", data[-18:]
    )
    eocd = len(data) - 22
    if disk or cd_disk or count_here != count or comment_len:
        raise Refused(bad % "split zip or zip comment")
    if count == 0xFFFF or cd_size == 0xFFFFFFFF or cd_offset == 0xFFFFFFFF:
        raise Refused(bad % "zip64")
    if count == 0 or count > MAX_FILES:
        raise Refused(bad % ("%d entries" % count))
    if cd_offset + cd_size != eocd:
        raise Refused(bad % "the central directory is not where it should be")

    pos = cd_offset
    entries = []
    ranges = []
    seen = {}
    total = 0
    for _ in range(count):
        if pos + 46 > eocd or data[pos : pos + 4] != b"PK\x01\x02":
            raise Refused(bad % "damaged central directory")
        (
            _made,
            _need,
            flags,
            method,
            _time,
            _date,
            crc,
            csize,
            usize,
            nlen,
            elen,
            clen,
            disk_start,
            _iattr,
            eattr,
            lho,
        ) = struct.unpack("<HHHHHHIIIHHHHHII", data[pos + 4 : pos + 46])
        name_bytes = data[pos + 46 : pos + 46 + nlen]
        pos += 46 + nlen + elen + clen
        if pos > eocd or len(name_bytes) != nlen:
            raise Refused(bad % "damaged central directory")
        try:
            name = name_bytes.decode("utf-8")
        except UnicodeDecodeError:
            raise Refused(bad % "a file name is not valid text")
        shown = name.encode("ascii", "backslashreplace").decode("ascii")[:80]
        if not safe_entry_name(name):
            raise Refused(
                "The package holds an entry with an unsafe name (%s). "
                "A real package never does. Do not use this file." % shown
            )
        key = name.lower()
        if key in seen:
            raise Refused(
                "The package lists %s twice (names that differ only in capitals count too). "
                "Do not use this file." % shown
            )
        seen[key] = name
        if flags & 0x0001 or flags & 0x0040:
            raise Refused("The package holds an encrypted entry (%s). Do not use this file." % shown)
        if flags & ~0x0806:
            raise Refused(
                "The package uses zip features it should not (%s). Do not use this file." % shown
            )
        if method not in (0, 8):
            raise Refused(
                "The package uses an unknown compression (%s). Do not use this file." % shown
            )
        if disk_start:
            raise Refused(bad % "split zip")
        mode = eattr >> 16
        if (mode and stat.S_IFMT(mode) != stat.S_IFREG) or eattr & 0x10:
            raise Refused(
                "The package holds %s, which is not a plain file (a link or another special "
                "entry). Do not use this file." % shown
            )
        if mode & 0o7000:
            raise Refused(
                "The package holds %s with setuid, setgid or sticky bits. Do not use this file."
                % shown
            )
        if csize == 0xFFFFFFFF or usize == 0xFFFFFFFF:
            raise Refused(bad % "zip64 sizes")
        if method == 0 and csize != usize:
            raise Refused(bad % ("sizes of %s differ" % shown))
        if usize > MAX_FILE_BYTES or csize > MAX_FILE_BYTES:
            raise Refused(
                "%s would unpack to %d bytes, over the limit of %d. Do not use this file."
                % (shown, usize, MAX_FILE_BYTES)
            )
        total += usize
        if total > MAX_TOTAL_BYTES:
            raise Refused(
                "The package would unpack to more than %d bytes. Do not use this file."
                % MAX_TOTAL_BYTES
            )
        entries.append((name, flags, method, crc, csize, usize, lho, name_bytes))
    if pos != eocd:
        raise Refused(bad % "bytes after the central directory entries")

    # A file and a folder with the same name.
    names = set(seen.values())
    for name in names:
        parts = name.split("/")
        for i in range(1, len(parts)):
            if "/".join(parts[:i]) in names:
                raise Refused(
                    "The package has both a file and a folder called %s. Do not use this file."
                    % "/".join(parts[:i])
                )

    files = {}
    for name, flags, method, crc, csize, usize, lho, name_bytes in entries:
        if lho + 30 > cd_offset or data[lho : lho + 4] != b"PK\x03\x04":
            raise Refused(bad % "damaged local header")
        (_v, lflags, lmethod, _t, _d, lcrc, lcsize, lusize, lnlen, lelen) = struct.unpack(
            "<HHHHHIIIHH", data[lho + 4 : lho + 30]
        )
        if data[lho + 30 : lho + 30 + lnlen] != name_bytes:
            raise Refused(
                "A name in the package differs between its two lists. Do not use this file."
            )
        if (lflags, lmethod, lcrc, lcsize, lusize) != (flags, method, crc, csize, usize):
            raise Refused(bad % "a local header does not match the directory")
        start = lho + 30 + lnlen + lelen
        end = start + csize
        if end > cd_offset:
            raise Refused(bad % "an entry reaches into the directory")
        ranges.append((lho, end))
        raw = data[start:end]
        if method == 0:
            body = raw
        else:
            inflater = zlib.decompressobj(-15)
            try:
                body = inflater.decompress(raw, usize + 1)
            except zlib.error:
                raise Refused(bad % "damaged compressed entry")
            if len(body) == usize and (
                not inflater.eof or inflater.unused_data or inflater.unconsumed_tail
            ):
                raise Refused(
                    "An entry is not as large as its list says (a zip bomb or a damaged file). "
                    "Do not use this file."
                )
        if len(body) != usize:
            raise Refused(
                "An entry is not as large as its list says (a zip bomb or a damaged file). "
                "Do not use this file."
            )
        if (zlib.crc32(body) & 0xFFFFFFFF) != crc:
            raise Refused(bad % "a checksum inside the zip is wrong")
        files[name] = body
    ranges.sort()
    for (_a, a_end), (b_start, _b) in zip(ranges, ranges[1:]):
        if b_start < a_end:
            raise Refused(bad % "overlapping entries")
    return files


def sha256_hex(data):
    return hashlib.sha256(data).hexdigest()


def parse_info(info_bytes, who):
    """Check the structure of a package-info.json. Returns {version, files}."""
    try:
        info = json.loads(info_bytes.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        raise Refused("%s: %s is not readable." % (who, INFO_NAME))
    if not isinstance(info, dict) or info.get("name") != DOMAIN:
        raise Refused("%s: %s does not describe a Snugboard package." % (who, INFO_NAME))
    version = info.get("version")
    if not isinstance(version, str) or not SAFE_VERSION.match(version):
        raise Refused("%s: %s has no usable version." % (who, INFO_NAME))
    listed = info.get("files")
    if not isinstance(listed, list) or not listed or len(listed) > MAX_FILES:
        raise Refused("%s: %s has no usable file list." % (who, INFO_NAME))
    result = {}
    for item in listed:
        if (
            not isinstance(item, dict)
            or not isinstance(item.get("path"), str)
            or not safe_entry_name(item["path"])
            or item["path"] == INFO_NAME
            or type(item.get("bytes")) is not int
            or not isinstance(item.get("sha256"), str)
            or not HEX64.match(item["sha256"])
            or item["path"] in result
        ):
            raise Refused("%s: %s has a damaged file list." % (who, INFO_NAME))
        result[item["path"]] = (item["bytes"], item["sha256"])
    return {"version": version, "files": result}


def check_manifest(manifest_bytes, version, who):
    try:
        manifest = json.loads(manifest_bytes.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        raise Refused("%s: manifest.json is not readable." % who)
    if not isinstance(manifest, dict) or manifest.get("domain") != DOMAIN:
        raise Refused("%s: manifest.json is not the %s integration." % (who, DOMAIN))
    if manifest.get("version") != version:
        raise Refused(
            "%s: the version in manifest.json differs from %s. Do not use this file."
            % (who, INFO_NAME)
        )


def load_package(data):
    """The whole package, checked against its own package-info.json. Raises Refused."""
    files = parse_zip(data)
    who = "The package"
    if INFO_NAME not in files:
        raise Refused("%s has no %s. Do not use this file." % (who, INFO_NAME))
    info = parse_info(files[INFO_NAME], who)
    listed = info["files"]
    content = dict((n, d) for n, d in files.items() if n != INFO_NAME)
    for name in sorted(content):
        # Python makes these folders itself. Our check of an installed folder skips them, so a file
        # in one would never be noticed. The build never packs them.
        if "__pycache__" in name.split("/"):
            raise Refused(
                "%s holds %s, a cache file of Python. A real package never does. Do not use "
                "this file." % (who, name)
            )
        if name not in listed:
            raise Refused(
                "%s holds %s, which %s does not list. Do not use this file."
                % (who, name, INFO_NAME)
            )
    for name in sorted(listed):
        if name not in content:
            raise Refused(
                "%s lacks %s, which %s lists. Do not use this file." % (who, name, INFO_NAME)
            )
        size, digest = listed[name]
        if size != len(content[name]) or digest != sha256_hex(content[name]):
            raise Refused(
                "%s: %s differs from %s. Do not use this file." % (who, name, INFO_NAME)
            )
    for needed in ("manifest.json", "__init__.py"):
        if needed not in content:
            raise Refused("%s has no %s. Do not use this file." % (who, needed))
    check_manifest(content["manifest.json"], info["version"], who)
    return {
        "version": info["version"],
        "files": content,
        "info_bytes": files[INFO_NAME],
        "info_sha": sha256_hex(files[INFO_NAME]),
    }


# ---------------------------------------------------------------------------------------------
# Looking at a folder on disk
# ---------------------------------------------------------------------------------------------


def lexists(path):
    return os.path.lexists(path)


def is_real_dir(path):
    try:
        return stat.S_ISDIR(os.lstat(path).st_mode)
    except OSError:
        return False


def scan_tree(root):
    """{relative path: (size, sha256)} of a folder, and the problems found.

    Symlinks and other special entries are problems. __pycache__ folders are Python's own and
    are ignored.
    """
    files = {}
    problems = []
    stack = [""]
    while stack:
        rel = stack.pop()
        here = os.path.join(root, rel) if rel else root
        try:
            with os.scandir(here) as it:
                found = sorted(it, key=lambda e: e.name)
        except OSError as err:
            problems.append("cannot read %s (%s)" % (rel or ".", err.strerror))
            continue
        for entry in found:
            path = (rel + "/" + entry.name) if rel else entry.name
            if entry.is_symlink():
                problems.append("link: %s" % path)
            elif entry.is_dir(follow_symlinks=False):
                if entry.name != "__pycache__":
                    stack.append(path)
            elif entry.is_file(follow_symlinks=False):
                if len(files) >= MAX_FILES:
                    problems.append("more than %d files" % MAX_FILES)
                    return files, problems
                try:
                    data = read_limited(entry.path, MAX_FILE_BYTES, path)
                except Refused as err:
                    problems.append("cannot read %s (%s)" % (path, err))
                    continue
                files[path] = (len(data), sha256_hex(data))
            else:
                problems.append("special entry: %s" % path)
    return files, problems


def inspect_install(root):
    """What is in a folder that should hold one installed version.

    Returns (version or None, sha256 of its package-info.json or None, problems). No problems
    means every file matches its package-info.json, there is no other file and the manifest
    agrees.
    """
    files, problems = scan_tree(root)
    if INFO_NAME not in files:
        return None, None, problems + ["no %s, so what changed cannot be told" % INFO_NAME]
    try:
        info_bytes = read_limited(os.path.join(root, INFO_NAME), MAX_FILE_BYTES, INFO_NAME)
        info = parse_info(info_bytes, "The folder")
    except Refused as err:
        return None, None, problems + [str(err)]
    listed = info["files"]
    for name in sorted(files):
        if name == INFO_NAME:
            continue
        if name not in listed:
            problems.append("extra file: %s" % name)
        elif files[name] != listed[name]:
            problems.append("changed: %s" % name)
    for name in sorted(listed):
        if name not in files:
            problems.append("missing: %s" % name)
    if not problems:
        try:
            manifest = read_limited(
                os.path.join(root, "manifest.json"), MAX_FILE_BYTES, "manifest.json"
            )
            check_manifest(manifest, info["version"], "The folder")
        except Refused as err:
            problems.append(str(err))
    return info["version"], sha256_hex(info_bytes), problems


def fsync_path(path):
    fd = os.open(path, os.O_RDONLY | getattr(os, "O_DIRECTORY", 0))
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def write_file_fsync(path, data):
    flags = os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, "O_NOFOLLOW", 0)
    fd = os.open(path, flags, 0o644)
    try:
        view = memoryview(data)
        while view:
            written = os.write(fd, view)
            view = view[written:]
        os.fchmod(fd, 0o644)
        os.fsync(fd)
    finally:
        os.close(fd)


def make_dir(path):
    """A folder with mode 0755 whatever the umask of the person who runs the script is."""
    os.mkdir(path, 0o755)
    os.chmod(path, 0o755)


def remove_tree(path):
    if not lexists(path):
        return
    if not is_real_dir(path):
        os.unlink(path)
        return
    shutil.rmtree(path)


# ---------------------------------------------------------------------------------------------
# The target folder
# ---------------------------------------------------------------------------------------------


class Target:
    def __init__(self, config):
        self.config = config
        self.cc = os.path.join(config, "custom_components")
        self.inst = os.path.join(config, "snugboard-install")
        self.paths = {
            "current": os.path.join(self.cc, DOMAIN),
            "previous": os.path.join(self.inst, "previous"),
            "staging": os.path.join(self.inst, "staging"),
            "old": os.path.join(self.inst, "old"),
            "swap": os.path.join(self.inst, "swap"),
        }
        self.journal_path = os.path.join(self.inst, "journal.json")
        self.journal_tmp = self.journal_path + ".tmp"
        self.lock_path = os.path.join(self.inst, "lock")
        self.lock_fd = None
        self.created_inst = False
        self.created_cc = False
        self.keep = False
        self.finished_op = None  # set when recovery completed a committed run

    # -- checks --

    def check_layout(self):
        """Refuse a config folder that does not look like one, and any symlink on the way."""
        if not os.path.isdir(self.config):
            raise Refused(
                "%s is not a folder. Give the Home Assistant config folder with --config."
                % self.config
            )
        if not os.path.isfile(os.path.join(self.config, "configuration.yaml")):
            raise Refused(
                "%s has no configuration.yaml, so it does not look like a Home Assistant config "
                "folder. Check the folder you gave with --config." % self.config
            )
        for label, path in (
            ("custom_components", self.cc),
            ("custom_components/snugboard", self.paths["current"]),
            ("snugboard-install", self.inst),
            ("snugboard-install/previous", self.paths["previous"]),
            ("snugboard-install/staging", self.paths["staging"]),
            ("snugboard-install/old", self.paths["old"]),
            ("snugboard-install/swap", self.paths["swap"]),
        ):
            if not lexists(path):
                continue
            if os.path.islink(path):
                raise Refused(
                    "%s is a symbolic link. The script will not follow it. Replace the link by a "
                    "real folder or ask whoever set it up, then try again." % label
                )
            if not is_real_dir(path):
                raise Refused("%s exists but is not a folder. Move it away and try again." % label)
        if lexists(self.cc) and lexists(self.inst):
            if os.stat(self.cc).st_dev != os.stat(self.inst).st_dev:
                raise Refused(
                    "custom_components and snugboard-install are on different disks, so the swap "
                    "cannot be done in one step. Nothing was changed."
                )

    # -- lock --

    def acquire(self, create):
        """Take the lock. Returns False when there is no snugboard-install folder and none is made."""
        if not lexists(self.inst):
            if not create:
                return False
            # The flag first: a signal between the two lines must not leave an empty folder behind.
            self.created_inst = True
            make_dir(self.inst)
            self.chown(self.inst)
            fsync_path(self.config)
        flags = os.O_RDWR | os.O_CREAT | getattr(os, "O_NOFOLLOW", 0)
        try:
            fd = os.open(self.lock_path, flags, 0o600)
        except OSError as err:
            raise Refused("cannot open the lock in snugboard-install (%s)." % err.strerror)
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            os.close(fd)
            raise Refused(
                "another run of this script holds the lock. Wait until it is done, then try again."
            )
        self.lock_fd = fd
        return True

    def begin(self, create):
        """Lock, then put an interrupted earlier run back. Returns (locked, message)."""
        if not self.acquire(create):
            return False, None
        message = self.recover()
        if not lexists(self.inst):
            # The recovery finished an interrupted removal, folder and lock included.
            os.close(self.lock_fd)
            self.lock_fd = None
            return (self.acquire(create), message)
        return True, message

    def release(self):
        """Let go of the lock. Remove what this run created when it ends with nothing to show."""
        try:
            if self.lock_fd is not None:
                os.close(self.lock_fd)
                self.lock_fd = None
            if self.created_inst and not self.keep and is_real_dir(self.inst):
                left = [n for n in os.listdir(self.inst) if n != "lock"]
                if not left:
                    if lexists(self.lock_path):
                        os.unlink(self.lock_path)
                    os.rmdir(self.inst)
            if (
                self.created_cc
                and not self.keep
                and is_real_dir(self.cc)
                and not os.listdir(self.cc)
            ):
                os.rmdir(self.cc)
        except OSError:
            pass

    def chown(self, path):
        """When running as root, give new files to the owner of the config folder."""
        if hasattr(os, "geteuid") and os.geteuid() == 0:
            st = os.stat(self.config)
            os.chown(path, st.st_uid, st.st_gid)

    # -- journal --

    def write_journal(self, journal):
        self.drop_unfinished_journal()
        write_file_fsync(self.journal_tmp, json.dumps(journal).encode("utf-8"))
        os.rename(self.journal_tmp, self.journal_path)
        fsync_path(self.inst)

    def drop_unfinished_journal(self):
        """A journal that never got its name (a full disk, a crash) means nothing."""
        if lexists(self.journal_tmp):
            os.unlink(self.journal_tmp)

    def read_journal(self):
        if not lexists(self.journal_path):
            return None
        try:
            raw = read_limited(self.journal_path, 64 * 1024, "the journal")
            journal = json.loads(raw.decode("utf-8"))
            steps = journal["steps"]
            ok = (
                journal["format"] == 1
                and journal["op"] in JOURNAL_OPS
                and isinstance(steps, list)
                and all(
                    isinstance(s, list) and len(s) == 2 and s[0] in TOKENS and s[1] in TOKENS
                    for s in steps
                )
                and type(journal["done"]) is int
                and 0 <= journal["done"] <= len(steps)
                and isinstance(journal["committed"], bool)
                and isinstance(journal["cleanup"], list)
                and all(t in TOKENS for t in journal["cleanup"])
            )
        except (Refused, ValueError, KeyError, TypeError, UnicodeDecodeError):
            ok = False
        if not ok:
            raise HalfDone(
                "snugboard-install/journal.json is damaged, so an earlier run cannot be put back "
                "automatically. Look at what is there %s: if custom_components/snugboard holds a "
                "working version, delete snugboard-install/journal.json and run the command "
                "again; otherwise restore your Home Assistant backup." % self.state_line()
            )
        return journal

    def committed_on_disk(self):
        try:
            journal = self.read_journal()
        except HalfDone:
            return False
        return journal is not None and journal["committed"]

    def state_line(self):
        parts = []
        for token in TOKENS:
            parts.append("%s %s" % (token, "present" if lexists(self.paths[token]) else "absent"))
        return "(" + ", ".join(parts) + ")"

    # -- recovery --

    def recover(self):
        """Put an interrupted run back, or finish its cleanup. Returns a message or None."""
        journal = self.read_journal()
        self.drop_unfinished_journal()
        if journal is None:
            # No journal: nothing was in flight. Scratch folders hold nothing we need.
            gone = []
            for token in ("staging", "old", "swap"):
                if lexists(self.paths[token]):
                    remove_tree(self.paths[token])
                    gone.append(token)
            if gone:
                return "removed leftovers of an earlier run (%s); nothing else was needed." % (
                    ", ".join(gone)
                )
            return None
        op = journal["op"]
        if journal["committed"]:
            self.finish(journal)
            self.finished_op = op
            return "finished the cleanup of an interrupted %s (it had completed)." % op
        steps = journal["steps"]
        done = journal["done"]
        undo = list(range(done - 1, -1, -1))
        if done < len(steps):
            src, dst = (self.paths[t] for t in steps[done])
            if lexists(src) and not lexists(dst):
                pass  # the rename of this step did not happen
            elif not lexists(src) and lexists(dst):
                undo.insert(0, done)  # it happened; undo it too
            else:
                raise HalfDone(
                    "an interrupted %s left folders in a state the script does not recognise %s. "
                    "Do not delete anything. Restore your Home Assistant backup, or ask for help."
                    % (op, self.state_line())
                )
        for index in undo:
            src, dst = (self.paths[t] for t in steps[index])
            if lexists(src) or not lexists(dst):
                raise HalfDone(
                    "an interrupted %s cannot be put back: expected %s to hold the folder that "
                    "belongs at %s %s. Do not delete anything. Restore your Home Assistant "
                    "backup, or ask for help."
                    % (
                        op,
                        os.path.relpath(dst, self.config),
                        os.path.relpath(src, self.config),
                        self.state_line(),
                    )
                )
            os.rename(dst, src)
            fsync_path(os.path.dirname(src))
            fsync_path(os.path.dirname(dst))
        remove_tree(self.paths["staging"])
        os.unlink(self.journal_path)
        fsync_path(self.inst)
        return "an earlier %s was interrupted. The script put everything back as it was." % op

    def finish(self, journal):
        """After the commit point: delete what is no longer needed."""
        checkpoint("cleanup-start")
        for token in journal["cleanup"]:
            remove_tree(self.paths[token])
        remove_tree(self.paths["staging"])
        checkpoint("cleanup-done")
        os.unlink(self.journal_path)
        fsync_path(self.inst)
        if journal["op"] == "remove":
            if lexists(self.lock_path):
                os.unlink(self.lock_path)
            try:
                os.rmdir(self.inst)
            except OSError:
                raise HalfDone(
                    "Snugboard is removed, but snugboard-install holds files this script did not "
                    "put there, so it was left alone. Check what is in it and delete the folder "
                    "yourself."
                )
            fsync_path(self.config)

    # -- doing the renames --

    def run_steps(self, op, steps, cleanup):
        """Write the plan to the journal, do the renames one by one, commit, clean up.

        A failure before the commit puts everything back (exit 1). An interruption of the
        process leaves the journal, and the next command does the same.
        """
        journal = {
            "format": 1,
            "op": op,
            "steps": steps,
            "done": 0,
            "committed": False,
            "cleanup": cleanup,
        }
        try:
            for index, (src, dst) in enumerate(steps):
                stop_if_asked()
                journal["done"] = index
                self.write_journal(journal)
                checkpoint("journal-%d" % index)
                os.rename(self.paths[src], self.paths[dst])
                fsync_path(os.path.dirname(self.paths[src]))
                fsync_path(os.path.dirname(self.paths[dst]))
                checkpoint("renamed-%d" % index)
            stop_if_asked()
            journal["done"] = len(steps)
            journal["committed"] = True
            self.write_journal(journal)
        except Exception as err:
            if self.undo_after_failure(op, err):
                # The commit was on the disk before the failure, so the work is done after all.
                self.keep = True
                WORK_DONE.append(op)
                return
        # From here on the work is done and durable; a failure can only leave cleanup to do.
        self.keep = True
        WORK_DONE.append(op)
        try:
            checkpoint("committed")
            self.finish(journal)
        except HalfDone:
            raise
        except Exception as err:
            raise HalfDone(
                "the %s is done, but cleaning up failed (%s).%s Run the same command again; "
                "it finishes the cleanup." % (op, err, permission_hint(err))
            )

    def undo_after_failure(self, op, err):
        """Put things back after a failure: raises Refused when that worked, HalfDone when not.

        Returns True when there was nothing to put back, because the commit had reached the disk
        and the work is done.
        """
        self.finished_op = None
        try:
            self.recover()
        except HalfDone:
            raise
        except Exception as second:
            if self.committed_on_disk():
                raise HalfDone(
                    "the %s is done, but cleaning up failed (%s).%s Run the same command again; "
                    "it finishes the cleanup." % (op, second, permission_hint(second))
                )
            raise HalfDone(
                "the %s failed (%s) and putting things back failed too (%s). Do not delete "
                "anything. Run the same command again, it tries once more %s."
                % (op, err, second, self.state_line())
            )
        if self.finished_op == op:
            return True
        raise Refused(
            "the %s failed (%s). The script put everything back, so nothing was changed. Try "
            "again; if it keeps failing, check the free disk space and the permissions of the "
            "config folder." % (op, err)
        )


# ---------------------------------------------------------------------------------------------
# Commands
# ---------------------------------------------------------------------------------------------


def permission_hint(err):
    """Files that Home Assistant made (often as another user) cannot always be deleted by you."""
    if isinstance(err, PermissionError):
        where = err.filename or "the folder named above"
        return (
            " Some files were made by another user, usually the one Home Assistant runs as. Run "
            "this script as that user (or with sudo), or delete %s yourself as that user." % where
        )
    return ""


def say(message):
    print("%s: %s" % (NAME, message))


def require_unmodified(target, discard):
    """Look at the installed folder. Returns (version, info_sha, modified)."""
    path = target.paths["current"]
    if not lexists(path):
        return None, None, False
    version, info_sha, problems = inspect_install(path)
    if not problems:
        return version, info_sha, False
    shown = "; ".join(problems[:10])
    if len(problems) > 10:
        shown += " (and %d more)" % (len(problems) - 10)
    if discard:
        say("the installed folder differs from its package and is replaced (--discard-changes): %s" % shown)
        return version, info_sha, True
    raise Refused(
        "custom_components/snugboard differs from the package it came from: %s. Someone changed "
        "it, so replacing it would lose that work. Copy your changes away, or run again with "
        "--discard-changes to replace the folder anyway." % shown
    )


def stage_package(target, package):
    staging = target.paths["staging"]
    checkpoint("staging-start")
    remove_tree(staging)
    make_dir(staging)
    target.chown(staging)
    made = set()
    for name in sorted(package["files"]) + [INFO_NAME]:
        stop_if_asked()
        data = package["info_bytes"] if name == INFO_NAME else package["files"][name]
        parts = name.split("/")
        for i in range(1, len(parts)):
            folder = os.path.join(staging, *parts[:i])
            if folder not in made:
                make_dir(folder)
                target.chown(folder)
                made.add(folder)
        path = os.path.join(staging, *parts)
        write_file_fsync(path, data)
        target.chown(path)
    for folder in sorted(made, reverse=True):
        fsync_path(folder)
    fsync_path(staging)
    fsync_path(target.inst)
    # Read it back from the disk: what is there must be exactly the package.
    version, info_sha, problems = inspect_install(staging)
    if problems or version != package["version"] or info_sha != package["info_sha"]:
        raise OSError(
            errno.EIO,
            "the unpacked copy does not match the package: %s" % "; ".join(problems[:5]),
        )


def ensure_cc(target):
    if not lexists(target.cc):
        target.created_cc = True
        make_dir(target.cc)
        target.chown(target.cc)
        fsync_path(target.config)


def describe(path):
    version, _sha, problems = inspect_install(path)
    if version is None:
        return "unknown"
    return version if not problems else "%s (changed)" % version


def open_target(args):
    target = Target(os.path.abspath(args.config))
    target.check_layout()
    return target


def pending_journal_message(target):
    try:
        journal = target.read_journal()
    except HalfDone as err:
        return str(err)
    if journal is None:
        return None
    if journal["committed"]:
        left = [
            os.path.relpath(target.paths[token], target.config)
            for token in list(journal["cleanup"]) + ["staging"]
            if lexists(target.paths[token])
        ]
        return (
            "an earlier %s is done, but old files are left (%s). The next install, rollback or "
            "remove deletes them. If it cannot, because another user made them, it says which "
            "file, and it keeps ending with exit code 2 until you run it as that user (or with "
            "sudo) or delete that file as that user." % (journal["op"], ", ".join(left) or "a journal")
        )
    return (
        "an earlier %s was interrupted. The next install, rollback or remove puts everything "
        "back as it was; no extra step is needed." % journal["op"]
    )


def cmd_install(args):
    sha = args.sha256.strip().lower()
    if not HEX64.match(sha):
        raise Refused("--sha256 must be the 64 hexadecimal characters of the package checksum.")
    data = read_limited(args.zip, MAX_ZIP_BYTES, "the package file")
    if not hmac.compare_digest(sha256_hex(data).encode(), sha.encode()):
        raise Refused(
            "the checksum of the package file does not match the one you gave. The file may be "
            "damaged or swapped. Download it again, and take the checksum from the build log, "
            "not from next to the file."
        )
    package = load_package(data)
    target = open_target(args)
    if args.dry_run:
        return dry_run_install(target, package, args)
    try:
        _locked, recovered = target.begin(create=True)
        if recovered:
            say(recovered)
        stop_if_asked()
        version, info_sha, modified = require_unmodified(target, args.discard_changes)
        if version is not None and not modified and info_sha == package["info_sha"]:
            say("version %s is already installed with the same files. Nothing was changed." % version)
            return 0
        try:
            stage_package(target, package)
            stop_if_asked()
            checkpoint("staged")
            steps = []
            if lexists(target.paths["current"]):
                if modified:
                    steps.append(["current", "old"])
                else:
                    if lexists(target.paths["previous"]):
                        steps.append(["previous", "old"])
                    steps.append(["current", "previous"])
            ensure_cc(target)
        except Exception as err:
            target.undo_after_failure("install", err)
        steps.append(["staging", "current"])
        target.run_steps("install", steps, ["old"])
    finally:
        target.release()
    kept = describe(target.paths["previous"]) if lexists(target.paths["previous"]) else None
    say(
        "installed version %s (%d files). %s Restart Home Assistant to use it."
        % (
            package["version"],
            len(package["files"]) + 1,
            ("Version %s is kept as the previous version." % kept)
            if kept
            else "There is no previous version.",
        )
    )
    return 0


def dry_run_install(target, package, args):
    say("dry run: nothing is written.")
    journal_msg = pending_journal_message(target)
    if journal_msg:
        say(journal_msg)
        return 2
    version = info_sha = None
    modified = False
    if lexists(target.paths["current"]):
        version, info_sha, modified = require_unmodified(target, args.discard_changes)
    if version is not None and not modified and info_sha == package["info_sha"]:
        say("dry run: version %s is already installed with the same files. A real run changes nothing." % version)
        return 0
    say(
        "dry run: would unpack %d files (%d bytes) of version %s into snugboard-install/staging."
        % (
            len(package["files"]) + 1,
            sum(len(d) for d in package["files"].values()),
            package["version"],
        )
    )
    if version is not None:
        if modified:
            say("dry run: would discard the changed installed folder (version %s)." % version)
        else:
            if lexists(target.paths["previous"]):
                say("dry run: would delete the previous version (%s)." % describe(target.paths["previous"]))
            say("dry run: would keep version %s as the previous version." % version)
    say(
        "dry run: would put version %s in custom_components/snugboard. Restart Home Assistant "
        "afterwards." % package["version"]
    )
    return 0


def check_previous(target):
    path = target.paths["previous"]
    if not lexists(path):
        raise Refused(
            "there is no previous version to go back to (snugboard-install/previous is missing). "
            "Nothing was changed."
        )
    version, _sha, problems = inspect_install(path)
    if problems or version is None:
        raise Refused(
            "the previous version does not match its own package-info.json (%s). It will not be "
            "put back. Install the package again instead." % "; ".join(problems[:5])
        )
    return version


def cmd_rollback(args):
    target = open_target(args)
    if args.dry_run:
        say("dry run: nothing is written.")
        journal_msg = pending_journal_message(target)
        if journal_msg:
            say(journal_msg)
            return 2
        version = check_previous(target)
        _v, _s, modified = require_unmodified(target, args.discard_changes)
        say(
            "dry run: would put version %s back in custom_components/snugboard%s."
            % (
                version,
                "; the current folder would be discarded"
                if modified
                else " and keep the current version as the previous one",
            )
        )
        return 0
    try:
        locked, recovered = target.begin(create=False)
        if not locked:
            raise Refused(
                "there is no previous version to go back to (nothing was installed with this "
                "script). Nothing was changed."
            )
        if recovered:
            say(recovered)
        if target.finished_op == "rollback":
            say("that rollback is now complete. Nothing more was done; run rollback again only if "
                "you want to go back the other way.")
            return 0
        version = check_previous(target)
        _v, _s, modified = require_unmodified(target, args.discard_changes)
        if lexists(target.paths["current"]):
            if modified:
                steps = [["current", "old"], ["previous", "current"]]
            else:
                steps = [["current", "swap"], ["previous", "current"], ["swap", "previous"]]
        else:
            steps = [["previous", "current"]]
        target.run_steps("rollback", steps, ["old"])
    finally:
        target.release()
    other = describe(target.paths["previous"]) if lexists(target.paths["previous"]) else None
    say(
        "version %s is back. %sRestart Home Assistant to use it."
        % (
            version,
            ("Version %s is now the previous version, so a rollback again goes forward. " % other)
            if other
            else "",
        )
    )
    return 0


REMOVE_NOTICE = (
    "before the files are removed, delete the Snugboard integration in Home Assistant (Settings, "
    "Devices & services, Snugboard, Delete). Deleting the entry is what removes the panel. If "
    "that was not done yet, stop now and do it first."
)


def cmd_remove(args):
    say("note: " + REMOVE_NOTICE)
    target = open_target(args)
    if not lexists(target.inst) and not lexists(target.paths["current"]):
        say("nothing to remove: Snugboard is not installed here.")
        return 0
    if args.dry_run:
        say("dry run: nothing is written.")
        journal_msg = pending_journal_message(target)
        if journal_msg:
            say(journal_msg)
            return 2
        require_unmodified(target, args.discard_changes)
        say(
            "dry run: would delete custom_components/snugboard and snugboard-install. Nothing "
            "else is touched (not .storage, not configuration.yaml)."
        )
        return 0
    try:
        _locked, recovered = target.begin(create=True)
        if recovered:
            say(recovered)
        if not lexists(target.inst) and not lexists(target.paths["current"]):
            say("nothing left to remove.")
            return 0
        require_unmodified(target, args.discard_changes)
        steps = [["current", "old"]] if lexists(target.paths["current"]) else []
        target.run_steps("remove", steps, ["old", "previous", "staging", "swap"])
    finally:
        target.release()
    say("removed custom_components/snugboard and snugboard-install. Restart Home Assistant. "
        "Nothing else was touched.")
    if is_real_dir(target.cc) and not os.listdir(target.cc):
        say("custom_components is empty now. It was left there, because the script cannot know who "
            "made it. You can delete it.")
    return 0


def cmd_status(args):
    target = open_target(args)
    shared = None
    if lexists(target.lock_path):
        shared = os.open(target.lock_path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
        try:
            fcntl.flock(shared, fcntl.LOCK_SH | fcntl.LOCK_NB)
        except OSError:
            os.close(shared)
            raise Refused("another run of this script is busy. Wait until it is done, then ask again.")
    try:
        path = target.paths["current"]
        if lexists(path):
            version, _sha, problems = inspect_install(path)
            if version is not None and not problems:
                say("installed: version %s, every file matches its package-info.json." % version)
            else:
                say(
                    "installed: custom_components/snugboard exists but differs from its package: %s."
                    % "; ".join(problems[:10])
                )
        else:
            say("installed: no custom_components/snugboard folder.")
        prev = target.paths["previous"]
        if lexists(prev):
            version, _sha, problems = inspect_install(prev)
            if version is not None and not problems:
                say("previous: version %s, ready for rollback." % version)
            else:
                say(
                    "previous: exists but does not match its package-info.json (%s); rollback "
                    "will refuse it." % "; ".join(problems[:5])
                )
        else:
            say("previous: none.")
        message = pending_journal_message(target)
        if message:
            say("INTERRUPTED: " + message)
            return 2
        return 0
    finally:
        if shared is not None:
            os.close(shared)


# ---------------------------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------------------------


def _on_signal(signum, _frame):
    SIGNALS.append(signum)


class Parser(argparse.ArgumentParser):
    """Wrong usage exits 1 (refused), because exit 2 means "half done" for this script."""

    def error(self, message):
        self.print_usage(sys.stderr)
        self.exit(1, "%s: refused, nothing was changed: %s\n" % (NAME, message))


def build_parser():
    parser = Parser(
        prog="install-private.py",
        description="Install Snugboard into a Home Assistant config folder, keep one previous "
        "version, and put it back. Exit 0 ok, 1 refused (nothing changed), 2 half done (read "
        "the message).",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    def common(p, mutating=True):
        p.add_argument(
            "--config", required=True, help="the Home Assistant config folder (has configuration.yaml)"
        )
        if mutating:
            p.add_argument("--dry-run", action="store_true", help="show what would happen, write nothing")
            p.add_argument(
                "--discard-changes",
                action="store_true",
                help="replace the installed folder even when someone edited it",
            )

    install = sub.add_parser("install", help="install a package")
    install.add_argument("zip", help="the package zip")
    install.add_argument(
        "--sha256",
        required=True,
        help="the checksum of the zip, from the build log (not from next to the file)",
    )
    common(install)
    common(sub.add_parser("rollback", help="swap back to the previous version (again: forward)"))
    common(sub.add_parser("remove", help="remove Snugboard from the config folder"))
    common(sub.add_parser("status", help="show what is installed"), mutating=False)
    return parser


def main(argv=None):
    args = build_parser().parse_args(argv)
    handlers = {
        "install": cmd_install,
        "rollback": cmd_rollback,
        "remove": cmd_remove,
        "status": cmd_status,
    }
    saved = {}
    del WORK_DONE[:]
    del SIGNALS[:]
    try:
        if args.command != "status" and not args.dry_run:
            for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
                saved[sig] = signal.signal(sig, _on_signal)
        code = handlers[args.command](args)
        if SIGNALS and WORK_DONE:
            print(
                "%s: stopped by signal %d, but the %s was already done. Restart Home Assistant to "
                "use the result; the command status shows what is installed."
                % (NAME, SIGNALS[0], WORK_DONE[0]),
                file=sys.stderr,
            )
        return code
    except Refused as err:
        print("%s: refused, nothing was changed: %s" % (NAME, err), file=sys.stderr)
        return 1
    except HalfDone as err:
        print("%s: HALF DONE: %s" % (NAME, err), file=sys.stderr)
        return 2
    except OSError as err:
        # A disk or permission problem that no command handled. Say whether anything is half done.
        where = " (%s)" % err.filename if err.filename else ""
        journal = os.path.join(os.path.abspath(args.config), "snugboard-install", "journal.json")
        if os.path.lexists(journal):
            print(
                "%s: HALF DONE: %s%s. An earlier step is recorded in snugboard-install/journal.json. "
                "Fix the problem (free space, permissions), then run the same command again; it "
                "puts everything back or finishes.%s"
                % (NAME, err.strerror or err, where, permission_hint(err)),
                file=sys.stderr,
            )
            return 2
        print(
            "%s: refused, nothing was changed: %s%s. Check that you may write in the config "
            "folder (run the script as the user that owns it) and that the disk is not full, "
            "then try again." % (NAME, err.strerror or err, where),
            file=sys.stderr,
        )
        return 1
    except KeyboardInterrupt:
        # Only status and a dry run get here (see the signal handlers above). They write nothing.
        print("%s: stopped. This command only looks, so nothing was changed." % NAME, file=sys.stderr)
        return 1
    except Interrupted as err:
        # Only from a safe place outside the steps: this run has not changed anything yet.
        print("%s: refused, nothing was changed: %s." % (NAME, err), file=sys.stderr)
        return 1
    finally:
        for sig, old in saved.items():
            signal.signal(sig, old)


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""PreToolUse gate: a `git push` by Claude runs the fixed check `pnpm verify:l06` first.

Intercepts Bash commands that invoke `git push` (also in compound commands, `git -C <dir> push`
with a bare or quoted dir, options before `push`, a path-prefixed binary such as /usr/bin/git).
Out of scope: variable-expanded forms (`$GIT push`, `g=git; $g push`) are not detected. It allows the call only when `pnpm verify:l06` passes in <root>/server.
Otherwise it exits 2 with the reason and the last 20 lines of output (secrets redacted) on stderr.

The command run is a constant argv (no shell); nothing from tool input reaches it. No environment
is printed. Every other tool call exits 0 at once.

Override (a person only): start Claude Code with PRE_PUSH_GATE_ACCEPT_RISK="<reason>". Each use is
appended to .claude/pre-push-gate/overrides.log. The agent must never set it.
Test-only: PRE_PUSH_GATE_TIMEOUT_S may only LOWER the 150 s internal timeout.
"""
import datetime as dt
import json
import os
import re
import subprocess
import sys
from pathlib import Path

# `git` (optionally a path like /usr/bin/git) then (options / -C <dir> / -c k=v, the value bare,
# "double" or 'single' quoted) then `push`, anywhere in a compound command. Fail-closed: a quoted
# string such as echo "git push" is gated too.
_ARG = r"""(?:"[^"]*"|'[^']*'|\S+)"""
GIT_PUSH = re.compile(
    r"(?:^|[;&|(`\s\"'])(?:\S*/)?git(?:\s+(?:-[Cc]\s+" + _ARG + r"|--\S+|-\S+))*\s+push(?=$|[\s;&|)`\"'])"
)
CHECK_ARGV = ["pnpm", "verify:l06"]
MAX_TIMEOUT_S = 150
TAIL_LINES = 20
REDACT = [
    re.compile(r"sk-[A-Za-z0-9_\-]+"),
    re.compile(r"ghp_[A-Za-z0-9_]+"),
    re.compile(r"github_pat_[A-Za-z0-9_]+"),
    re.compile(r"xox[A-Za-z]?-[A-Za-z0-9\-]+"),
    re.compile(r"AKIA[A-Z0-9]{8,}"),
    re.compile(r"Bearer\s+\S+", re.I),
    re.compile(r"[A-Za-z0-9+/=_\-]{32,}"),
]


def redact(text: str) -> str:
    for rx in REDACT:
        text = rx.sub("[REDACTED]", text)
    return text


def tail(output: str) -> str:
    lines = output.strip().splitlines()[-TAIL_LINES:]
    return redact("\n".join(lines))


def deny(reason: str, output: str = "") -> None:
    msg = f"pre-push-gate: {reason}"
    t = tail(output) if output else ""
    if t:
        msg += "\n" + t
    print(msg, file=sys.stderr)
    sys.exit(2)


def timeout_s() -> float:
    t = float(MAX_TIMEOUT_S)
    raw = os.environ.get("PRE_PUSH_GATE_TIMEOUT_S")
    if raw:
        try:
            v = float(raw)
            if 0 < v < t:
                t = v
        except ValueError:
            pass
    return t


def run_check(cwd: Path) -> "subprocess.CompletedProcess[str]":
    """Run the constant argv in its own process group so a timeout kills the whole tree."""
    p = subprocess.Popen(
        CHECK_ARGV, cwd=cwd, shell=False, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT, text=True, start_new_session=True,
    )
    try:
        out, _ = p.communicate(timeout=timeout_s())
    except subprocess.TimeoutExpired:
        try:
            os.killpg(p.pid, 9)
        except OSError:
            p.kill()
        out, _ = p.communicate()
        raise subprocess.TimeoutExpired(CHECK_ARGV, timeout_s(), output=out or "")
    return subprocess.CompletedProcess(CHECK_ARGV, p.returncode, out or "", "")


def main() -> None:
    try:
        data = json.load(sys.stdin)
    except (json.JSONDecodeError, ValueError):
        sys.exit(0)
    if not isinstance(data, dict) or data.get("tool_name") != "Bash":
        sys.exit(0)
    ti = data.get("tool_input") or {}
    cmd = ti.get("command", "") if isinstance(ti, dict) else ""
    if not isinstance(cmd, str) or not GIT_PUSH.search(cmd):
        sys.exit(0)

    # From here on a push is in flight: fail closed on any error.
    try:
        root = Path(os.environ.get("CLAUDE_PROJECT_DIR") or Path(__file__).resolve().parents[2])
        server = root / "server"
        reason = os.environ.get("PRE_PUSH_GATE_ACCEPT_RISK")
        try:
            proc = run_check(server)
        except subprocess.TimeoutExpired as e:
            if reason:
                allow(root, reason)
            deny("verify:l06 timed out", e.output or "")
        except (OSError, ValueError) as e:
            if reason:
                allow(root, reason)
            deny(f"could not run verify:l06 ({type(e).__name__})")
        if proc.returncode == 0:
            sys.exit(0)
        if reason:
            allow(root, reason)
        deny("verify:l06 failed", (proc.stdout or "") + "\n" + (proc.stderr or ""))
    except SystemExit:
        raise
    except Exception as e:  # fail closed
        deny(f"could not run verify:l06 ({type(e).__name__})")


def allow(root: Path, reason: str) -> None:
    log = root / ".claude" / "pre-push-gate" / "overrides.log"
    log.parent.mkdir(parents=True, exist_ok=True)
    entry = {
        "at": dt.datetime.now(dt.timezone.utc).isoformat(),
        "command_class": "git push",
        "reason": redact(reason)[:500],
    }
    with log.open("a") as f:
        f.write(json.dumps(entry) + "\n")
    print("pre-push-gate: override accepted, push allowed (logged)", file=sys.stderr)
    sys.exit(0)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""PreToolUse guard for read-only subagents (plan-verifier, researcher).

Wired in those agents' frontmatter `hooks:`, so it runs only while they are
active. Allowlist, fail closed: a Bash command passes only when EVERY segment
(split on |, &&, ||, ;) starts with an allowed read-only program, and the
command has no file redirection, heredoc, command substitution or background
job. Anything unparseable or unexpected is blocked (exit 2, reason on stderr ->
fed back to the agent). Not a sandbox: it narrows Bash to known read-only
commands; test runners it allows can still write caches/coverage, by design.
"""
import json
import re
import shlex
import sys

READ_ONLY_AGENTS = {"plan-verifier", "researcher"}

SIMPLE = {
    "cat", "head", "tail", "grep", "egrep", "fgrep", "rg", "wc", "ls", "pwd",
    "cut", "tr", "uniq", "diff", "cmp", "comm", "nl", "column", "jq", "stat",
    "file", "du", "df", "basename", "dirname", "realpath", "echo", "printf",
    "true", "false", "test", "[", "which", "type", "date", "tree", "cd", "awk",
}
GIT_READ = {
    "status", "diff", "log", "show", "rev-parse", "merge-base", "ls-files",
    "ls-tree", "blame", "describe", "cat-file", "grep", "shortlog", "rev-list",
    "name-rev", "show-ref", "for-each-ref",
}
GH_READ = {("pr", "view"), ("pr", "list"), ("pr", "diff"), ("pr", "checks"),
           ("issue", "view"), ("issue", "list"), ("repo", "view"),
           ("run", "view"), ("run", "list")}
PKG_SCRIPTS = re.compile(r"^(test|typecheck|lint)(:[\w-]+)?$")
EXEC_TOOLS = {"vitest", "tsc"}
OPERATORS = {"|", "||", "&&", ";"}
REDIRECT_OK = {"/dev/null", "&1", "&2"}


def deny(msg: str) -> None:
    print(
        f"readonly-bash: blocked — {msg} This agent is read-only: use read-only git/gh, "
        "grep/cat/find-style tools and the plan's test/typecheck commands; no file "
        "writes, redirection to files, git state changes, installs or interpreters.",
        file=sys.stderr,
    )
    sys.exit(2)


def check_git(args):
    if not args:
        deny("bare `git`.")
    sub = args[0]
    if sub == "-C" and len(args) > 2:
        return check_git(args[2:])
    if sub == "branch" and all(a in ("--list", "-a", "-r", "--show-current", "-v", "-vv") for a in args[1:]):
        return
    if sub == "remote" and args[1:] in ([], ["-v"]):
        return
    if sub == "stash" and args[1:2] in (["list"], ["show"]):
        return
    if sub not in GIT_READ:
        deny(f"`git {sub}` is not a read-only git command.")
    if any(a.startswith("--output") or a == "-o" for a in args):
        deny("git output-to-file option.")


def check_gh(args):
    if len(args) >= 2 and (args[0], args[1]) in GH_READ:
        return
    if args and args[0] == "api":
        for i, a in enumerate(args):
            if a in ("-f", "-F", "--field", "--raw-field", "--input") or a.startswith(("--field=", "--raw-field=", "--input=")):
                deny("`gh api` with request fields (implies a write).")
            if a in ("-X", "--method") and i + 1 < len(args) and args[i + 1].upper() != "GET":
                deny("`gh api` with a non-GET method.")
            if a.startswith(("-X", "--method=")) and len(a) > 2 and a.split("=")[-1].lstrip("-X").upper() not in ("GET", ""):
                deny("`gh api` with a non-GET method.")
        return
    deny(f"`gh {' '.join(args[:2])}` is not an allowed read-only gh command.")


def check_pkg(prog, args):
    rest = [a for a in args if not a.startswith("-")]
    if prog == "npx":
        if rest and rest[0] in EXEC_TOOLS:
            return check_tool(rest[0], args[args.index(rest[0]) + 1:])
        deny(f"`npx {' '.join(rest[:1])}` is not allowed.")
    if not rest:
        deny(f"bare `{prog}`.")
    if prog == "pnpm" and rest[0] in ("--dir", "-C"):
        rest = rest[2:]
    head = rest[0]
    if PKG_SCRIPTS.match(head):
        return
    if head == "run" and len(rest) > 1 and PKG_SCRIPTS.match(rest[1]):
        return
    if head == "exec" and len(rest) > 1 and rest[1] in EXEC_TOOLS:
        return check_tool(rest[1], args[args.index(rest[1]) + 1:])
    if head in EXEC_TOOLS:
        return check_tool(head, args[args.index(head) + 1:])
    if head in ("ls", "list", "why", "outdated"):
        return
    deny(f"`{prog} {head}` is not a test/typecheck/read-only package command.")


def check_tool(tool, args):
    if tool == "tsc" and "--noEmit" not in args:
        deny("`tsc` without --noEmit would write build output.")
    if tool == "vitest" and any(a in ("-u", "--update") for a in args):
        deny("`vitest -u` rewrites snapshots.")


def check_segment(words):
    while words and re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", words[0]):
        words = words[1:]  # VAR=value prefix
    if not words:
        deny("empty command segment.")
    prog, args = words[0], words[1:]
    if prog == "git":
        return check_git(args)
    if prog == "gh":
        return check_gh(args)
    if prog in ("npm", "pnpm", "npx"):
        return check_pkg(prog, args)
    if prog == "find":
        bad = {"-delete", "-exec", "-execdir", "-ok", "-okdir", "-fprint", "-fprint0", "-fprintf", "-fls"}
        if bad & set(args):
            deny("`find` with an action that runs commands or writes files.")
        return
    if prog == "sed":
        if any(a == "-i" or a.startswith(("-i", "--in-place")) for a in args):
            deny("`sed -i` edits files in place.")
        return
    if prog == "sort":
        if any(a == "-o" or a.startswith(("-o", "--output")) for a in args):
            deny("`sort -o` writes a file.")
        return
    if prog == "awk":
        if any("system(" in a or "print >" in a or "printf >" in a or "getline" in a for a in args):
            deny("`awk` program that runs commands or writes files.")
        return
    if prog in SIMPLE:
        return
    deny(f"`{prog}` is not on the read-only allowlist.")


def main() -> None:
    try:
        data = json.load(sys.stdin)
    except Exception:
        deny("could not parse hook input.")
    if data.get("tool_name") != "Bash":
        sys.exit(0)
    agent = data.get("agent_type")
    if agent and agent not in READ_ONLY_AGENTS:
        sys.exit(0)  # wired per agent; stay inert if ever reused elsewhere
    cmd = (data.get("tool_input") or {}).get("command") or ""
    if not cmd.strip():
        deny("empty command.")
    if "$(" in cmd or "`" in cmd or "<(" in cmd or ">(" in cmd:
        deny("command or process substitution.")
    if "\n" in cmd.strip():
        deny("multi-line command (run one command per call).")
    try:
        lex = shlex.shlex(cmd, posix=True, punctuation_chars="|&;<>")
        lex.whitespace_split = True
        tokens = list(lex)
    except ValueError as e:
        deny(f"could not parse command ({e}).")

    segment, i = [], 0
    while i < len(tokens):
        t = tokens[i]
        if t in OPERATORS:
            check_segment(segment)
            segment = []
        elif set(t) <= set("<>&|;"):
            # redirection / background operators
            if t in ("<",):
                i += 1  # input redirection from a file is a read
            elif t in (">", ">>", ">&", "&>", "&>>"):
                target = tokens[i + 1] if i + 1 < len(tokens) else ""
                if t == ">&" and target in ("1", "2"):
                    pass
                elif target != "/dev/null":
                    deny(f"output redirection `{t} {target}` writes a file.")
                if segment and segment[-1] in ("1", "2"):
                    segment = segment[:-1]  # the fd number before > belongs to the redirect
                i += 1
            elif t == "<<" or t == "<<<":
                deny("heredoc / here-string.")
            elif t == "&":
                deny("background job.")
            else:
                deny(f"operator `{t}`.")
        else:
            segment.append(t)
        i += 1
    check_segment(segment)
    sys.exit(0)


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as e:  # fail closed
        deny(f"guard error ({type(e).__name__}).")

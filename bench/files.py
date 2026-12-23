"""python3 bench/files.py [ROUNDS] : from the command to the first screen, for patches and for pairs of files.

Run bench/setup.sh and npm/build.sh first. ONLY=hunk measures one tool, CASE=6.1.1 one input, DIFFGLASS=/a/path
another copy of Diffglass. Tools that are not installed are left out. Needs macOS.

There are two kinds of tools, and their times mean different things:
- viewers show a screen and stay open. Their time ends at that screen: for a terminal program when the text of the
  first change was written to the terminal, for Diffglass when its window has drawn the diff (DIFFGLASS_TIMING).
- printers write the whole diff and end. Their time is for all of it, into /dev/null.

Every round runs each tool once, in an order that rotates, so that a slow moment does not hit one tool only. The
first round only warms up and is not counted. What takes over 5 seconds is measured 3 times and not 10. Memory is what the process and all it started hold."""
import fcntl, json, os, pty, re, select, shutil, signal, statistics, struct, subprocess, sys, tempfile, termios, time

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = HERE + "/.data/"
RUNS = int(sys.argv[1]) if len(sys.argv) > 1 else 10
ONLY, CASE = os.environ.get("ONLY", ""), os.environ.get("CASE", "")
LIMIT, SLOW = 60, 5
HUNK, BDIFF = DATA + "tools/node_modules/.bin/hunk", DATA + "bdiff"
# The way npm installs it: a Node.js script that starts the window.
APP = [os.environ["DIFFGLASS"]] if "DIFFGLASS" in os.environ else ["node", HERE + "/../npm/cli.js"]
work = tempfile.mkdtemp(prefix="diffglass-bench-")
env = dict(os.environ, TERM="xterm-256color", COLORTERM="truecolor", DIFFGLASS_DATA=work, DIFFGLASS_TIMING="1")


def memory(pid):
    """Resident memory of a process and all it started, in MB."""
    rows = [l.split() for l in subprocess.run(["ps", "-axo", "pid=,ppid=,rss="], capture_output=True, text=True).stdout.splitlines()]
    total, todo = 0, [str(pid)]
    while todo:
        p = todo.pop()
        total += sum(int(r) for a, _, r in rows if a == p)
        todo += [a for a, b, _ in rows if b == p]
    return total / 1024


def window(argv):
    t = time.perf_counter()
    p = subprocess.Popen(argv, stderr=subprocess.PIPE, env=env)
    got, said = None, b""
    while time.perf_counter() - t < LIMIT and got is None:
        if select.select([p.stderr], [], [], 0.5)[0]:
            b = os.read(p.stderr.fileno(), 65536)
            said += b
            if b"first screen" in said: got = time.perf_counter() - t
            if not b: break
    time.sleep(0.7)
    used = memory(p.pid)
    p.terminate()
    p.wait()
    return got, used


def terminal(argv, want):
    t = time.perf_counter()
    pid, fd = pty.fork()
    if pid == 0:
        os.environ.update(env)
        os.execvp(argv[0], argv)
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", 50, 160, 0, 0))
    out, got = b"", None
    while time.perf_counter() - t < LIMIT and got is None:
        if not select.select([fd], [], [], 0.2)[0]: continue
        try: b = os.read(fd, 1 << 20)
        except OSError: break
        out += b
        if b"\x1b[c" in b: os.write(fd, b"\x1b[?62;22c")  # A terminal says what it is.
        if want in re.sub(rb"\x1b\[[0-9;:?]*[A-Za-z]", b"", out): got = time.perf_counter() - t
    end = time.perf_counter() + 0.7
    while time.perf_counter() < end:
        if select.select([fd], [], [], 0.1)[0]:
            try: os.read(fd, 1 << 20)
            except OSError: break
    used = memory(pid)
    os.kill(pid, signal.SIGKILL)
    os.close(fd)
    os.waitpid(pid, 0)
    return got, used


def printed(argv, stdin="/dev/null"):
    t = time.perf_counter()
    with open(stdin) as i:
        pid = os.posix_spawnp(argv[0], argv, env, file_actions=[(os.POSIX_SPAWN_DUP2, i.fileno(), 0), (os.POSIX_SPAWN_OPEN, 1, "/dev/null", os.O_WRONLY, 0), (os.POSIX_SPAWN_OPEN, 2, "/dev/null", os.O_WRONLY, 0)])
    done = status = 0
    while not done:
        done, status, use = os.wait4(pid, os.WNOHANG)
        if not done and time.perf_counter() - t > LIMIT:
            os.kill(pid, signal.SIGKILL)
            os.waitpid(pid, 0)
            return None, None
        if not done: time.sleep(0.0005)
    # A diff tool ends with 1 when it found differences.
    if os.waitstatus_to_exitcode(status) not in (0, 1): return None, None
    return time.perf_counter() - t, use.ru_maxrss / 1024 / 1024


def first_change(patch):
    """The longest word of the first changed line that has one: it is on screen when the change is."""
    for l in open(patch, "rb"):
        if l[:1] in b"+-" and l[:3] not in (b"+++", b"---"):
            words = re.findall(rb"\w{4,}", l)
            if words: return max(words, key=len)


def cases():
    for name, lines in (("6.1.1", "1,127"), ("6.1.50", "619,179"), ("6.1", "1,466,983")):
        f = f"{DATA}linux-{name}.patch"
        yield f"Linux {name}: a patch of {lines} lines", {
            "Diffglass": lambda f=f: window([*APP, f]),
            "hunk": lambda f=f: terminal([HUNK, "patch", f], first_change(f)),
            "delta (prints all)": lambda f=f: printed(["delta", "--no-gitconfig", "--paging=never"], f),
        }
    for name, old, new, lines in (("flags.rs", "flags-old.rs", "flags-new.rs", "11,698"), ("checker.ts", "checker-old.ts", "checker-new.ts", "52,220")):
        a, b, p = DATA + old, DATA + new, f"{work}/{name}.patch"
        with open(p, "wb") as o: subprocess.run(["git", "diff", "--no-index", old, new], stdout=o, stderr=subprocess.DEVNULL, cwd=DATA)
        yield f"{name}: two versions of a file of {lines} lines", {
            "Diffglass": lambda a=a, b=b: window([*APP, a, b]),
            "hunk, comparing them itself": lambda a=a, b=b, p=p: terminal([HUNK, "diff", "--files", a, b], first_change(p)),
            "hunk, with the patch from git": lambda a=a, b=b, p=p: terminal(["sh", "-c", 'git diff --no-index "$1" "$2" > "$3" 2> /dev/null; exec "$0" patch "$3"', HUNK, a, b, p + ".2"], first_change(p)),
            "delta (prints all)": lambda a=a, b=b: printed(["delta", "--no-gitconfig", "--paging=never", a, b]),
            "difftastic (prints all)": lambda a=a, b=b: printed(["difft", "--color=always", "--width=160", a, b]),
            "bdiff (prints all)": lambda a=a, b=b: printed([BDIFF, "-u", "--color=always", a, b]),
            "git diff (prints all)": lambda a=a, b=b: printed(["git", "diff", "--no-index", "--color=always", a, b]),
        }


def there(tool):
    name = re.split("[ ,]", tool)[0]
    if name == "Diffglass": return True
    return os.path.exists({"hunk": HUNK, "bdiff": BDIFF}.get(name) or shutil.which("difft" if name == "difftastic" else name) or "")


raw, table = {}, []
for case, tools in cases():
    if CASE and CASE != case.split(":")[0].split()[-1]: continue
    tools = {k: f for k, f in tools.items() if ONLY in k and there(k)}
    most, seen, order = {}, {k: [] for k in tools}, list(tools)
    for n in range(RUNS + 1):
        at = n % max(len(order), 1)
        for k in order[at:] + order[:at]:
            if len(seen[k]) >= most.get(k, RUNS): continue
            got = tools[k]()
            if n == 0 and (got[0] or 0) > SLOW: most[k] = 3
            if n > 0: seen[k].append(got)
            elif got[0] is None:  # What does not finish once is not waited for again.
                seen[k].append(got)
                order.remove(k)
    table += [f"\n**{case}**\n", "| | Median | Fastest | Slowest | Memory |", "|---|---|---|---|---|"]
    for k, v in seen.items():
        ok, used = [a * 1000 for a, _ in v if a is not None], [m for _, m in v if m]
        if len(ok) < len(v): table.append(f"| {k} | no result in {LIMIT} s | | | |")
        else: table.append(f"| {k} | {statistics.median(ok):,.0f} ms | {min(ok):,.0f} ms | {max(ok):,.0f} ms | {statistics.median(used):,.0f} MB |")
    raw[case] = {k: [{"ms": a and round(a * 1000, 1), "mb": m and round(m, 1)} for a, m in v] for k, v in seen.items()}
    print("\n".join(table[-len(seen) - 3:]), flush=True)
if not ONLY and not CASE:
    with open(HERE + "/results/files.md", "w") as o: o.write("\n".join(table).strip() + "\n")
    with open(HERE + "/results/files.json", "w") as o: o.write(json.dumps(raw, indent=1) + "\n")
shutil.rmtree(work)

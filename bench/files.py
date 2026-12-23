"""python3 bench/files.py [RUNS] [PATCH...] : from the command to the first screen of code, for tools that take a patch file.

Without a PATCH it makes two: 50,000 lines in 200 files and 1,000,000 lines in 2,000. Diffglass is built from this
tree with one line added that says when a frame is drawn; its window opens and closes by itself. hunk
(npm i -g hunkdiff) runs in a terminal made here. delta has no first screen of its own: it prints everything, so
its time is for all of it. Tools that are not installed are left out. Needs macOS."""
import fcntl, os, pty, re, select, shutil, signal, statistics, struct, subprocess, sys, tempfile, termios, time

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RUNS = int(sys.argv[1]) if len(sys.argv) > 1 else 5
ONLY = os.environ.get("ONLY", "")  # One tool, such as ONLY=Diffglass.
LIMIT = 30
work = tempfile.mkdtemp(prefix="diffglass-bench-")
env = dict(os.environ, TERM="xterm-256color", COLORTERM="truecolor", DIFFGLASS_DATA=work + "/data")


def make(path, files, hunks):
    """Files of `hunks` hunks: 3 lines of context, 9 removed, 10 added, 3 of context."""
    with open(path, "w") as o:
        for f in range(files):
            o.write(f"diff --git a/src/file_{f}.rs b/src/file_{f}.rs\n--- a/src/file_{f}.rs\n+++ b/src/file_{f}.rs\n")
            for h in range(hunks):
                at = h * 60 + 1
                o.write(f"@@ -{at},15 +{at + h},16 @@ fn part_{h}() {{\n")
                o.write("".join(f"     let same_{k} = read(input, {h + k});\n" for k in range(3)))
                o.write("".join(f"-    let value_{k} = compute(left, {h * k}, \"old\");\n" for k in range(9)))
                o.write("".join(f"+    let value_{k} = compute(left, {h * k + 1}, \"new\");\n" for k in range(10)))
                o.write("".join(f"     finish(same_{k}, {h});\n" for k in range(3)))


def build():
    d = work + "/tree"
    shutil.copytree(HERE, d, ignore=shutil.ignore_patterns(".git", "dist", ".blood", "diffglass", "node_modules"))
    p = d + "/src/main.blood"
    s = open(p).read()
    draw = "diffglass.view.draw(s, mut v) }"
    assert s.count(draw) == 1
    s = s.replace(draw, 'diffglass.view.draw(s, mut v); if s.has_doc() { std.sys.Stdio.eprintln("FIRST SCREEN") } }')
    open(p, "w").write(s)
    subprocess.run(["blood", "build", "diffglass.main", "--release", "-o", "app"], cwd=d, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return d + "/app"


def memory(pid):
    rows = [l.split() for l in subprocess.run(["ps", "-axo", "pid=,ppid=,rss="], capture_output=True, text=True).stdout.splitlines()]
    total, todo = 0, [str(pid)]
    while todo:
        p = todo.pop()
        total += sum(int(r) for a, _, r in rows if a == p)
        todo += [a for a, b, _ in rows if b == p]
    return total / 1024


def window(app, patch):
    t = time.time()
    p = subprocess.Popen([app, patch], stderr=subprocess.PIPE, env=env)
    got = None
    while time.time() - t < LIMIT and got is None:
        if select.select([p.stderr], [], [], 0.5)[0]:
            b = os.read(p.stderr.fileno(), 65536)
            if b"FIRST SCREEN" in b: got = time.time() - t
            if not b: break
    time.sleep(0.7)
    used = memory(p.pid)
    p.terminate()
    p.wait()
    return got, used


def terminal(argv, want):
    t = time.time()
    pid, fd = pty.fork()
    if pid == 0:
        os.environ.update(env)
        os.execvp(argv[0], argv)
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", 50, 160, 0, 0))
    out, got = b"", None
    while time.time() - t < LIMIT and got is None:
        if not select.select([fd], [], [], 0.2)[0]: continue
        try: b = os.read(fd, 1 << 20)
        except OSError: break
        out += b
        if b"\x1b[c" in b: os.write(fd, b"\x1b[?62;22c")  # A terminal says what it is.
        if want in re.sub(rb"\x1b\[[0-9;:?]*[A-Za-z]", b"", out): got = time.time() - t
    end = time.time() + 0.7
    while time.time() < end:
        if select.select([fd], [], [], 0.1)[0]:
            try: os.read(fd, 1 << 20)
            except OSError: break
    used = memory(pid)
    os.kill(pid, signal.SIGKILL)
    os.close(fd)
    os.waitpid(pid, 0)
    return got, used


def printed(patch):
    t = time.time()
    with open(patch) as i: subprocess.run(["delta", "--paging=never"], stdin=i, stdout=subprocess.DEVNULL, timeout=LIMIT)
    return time.time() - t, None


patches = sys.argv[2:]
if not patches:
    for name, files, hunks in (("50,000 lines", 200, 10), ("1,000,000 lines", 2000, 20)):
        patches.append(f"{work}/{name}")
        make(patches[-1], files, hunks)
app = build()
print("| Patch | Tool | Median | Range | Memory |\n|---|---|---|---|---|")
for patch in patches:
    want = next((l[1:].split()[0] for l in open(patch, "rb") if l[:1] in b"+-" and l[:3] not in (b"+++", b"---") and l[1:].split()), b"")
    tools = {"Diffglass": lambda: window(app, patch)}
    if shutil.which("hunk"): tools["hunk"] = lambda: terminal(["hunk", "patch", patch], want)
    if shutil.which("delta"): tools["delta (prints all)"] = lambda: printed(patch)
    tools = {k: f for k, f in tools.items() if ONLY in k}
    seen = {k: [] for k in tools}
    for _ in range(RUNS):
        for k, run in tools.items():
            try: seen[k].append(run())
            except subprocess.TimeoutExpired: seen[k].append((None, None))
    for k, v in seen.items():
        ok = [a * 1000 for a, _ in v if a is not None]
        used = [m for _, m in v if m]
        print(f"| {os.path.basename(patch)} | {k} |", f"{statistics.median(ok):.0f} ms | {min(ok):.0f}–{max(ok):.0f} ms |" if len(ok) == len(v) else f"nothing in {LIMIT} s | |", f"{statistics.median(used):.0f} MB |" if used else "|")
shutil.rmtree(work)

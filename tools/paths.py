"""Non-interactive lane geometry for the Sarkaz tactics viewer.

Coordinates here are always (column, row from top). A path is a compact list
of world-space points plus typed waits. Do not interpolate across a portal.
"""
from collections import deque
from functools import lru_cache
from math import floor


# Type, deployment, and terrain. Uppercase access points are not buildable.
SYMBOLS = {
    "forbidden": "#", "road": ".", "floor": "_", "start": "S", "flystart": "A",
    "wall": "^", "end": "G", "hole": "O", "telin": "I", "telout": "U",
    "fence_bound": "x", "toxicroad": "t", "pollution_roadf": "p", "defbreak": "d",
    "infection": "i", "toxicwall": "T", "volcano": "v", "toxic": "z", "bigforce": "b",
}
HARD = frozenset("#A^xTMX")
GROUND = frozenset(".xtdivbmX")
HIGH = frozenset("^TM")


def symbol(tile):
    key = tile["tileKey"].removeprefix("tile_")
    if key == "smog":
        value = "M" if tile["buildableType"] == "RANGED" else "X" if tile["passableMask"] != "ALL" else "m"
    else:
        value = SYMBOLS[key]
    assert (value not in HARD) == (tile["passableMask"] == "ALL"), tile
    assert (value in GROUND) == (tile["buildableType"] == "MELEE"), tile
    assert (value in HIGH) == (tile["buildableType"] == "RANGED"), tile
    return value


def grid(level):
    raw = level["mapData"]
    tiles = [symbol(t) for t in raw["tiles"]]
    return tuple("".join(tiles[i] for i in row) for row in raw["map"])


# These devices rewrite a passable tile. A conventional blocker which
# fights enemies (city barricade, guard, etc.) does not change wayfinding.
# "!" carries a high, finite cost. "#" is impassable to ground units.
DEVICES = {
    "trap_002_emp": ("震撼装置", "!"),
    "trap_027_stone": ("碎石", "!"),
    "trap_111_wdfarm": ("街头应急储备", "!"),
    "trap_480_roadblockxb": ("道路障碍物", "!"),
    "trap_008_farm": ("指挥终端", "#"),
    "trap_010_frosts": ("源石冰晶", "#"),
    "trap_011_ore": ("源石祭坛", "#"),
    "trap_014_tower": ('L-44"留声机"', "#"),
    "trap_037_airsup": ("可移动战术机库", "#"),
}


def barriers(board, tokens):
    cells = []
    for token in tokens:
        code = token["inst"]["characterKey"]
        if code not in DEVICES:
            continue
        x, y = point(board, token["position"])
        if board[y][x] in HARD:
            continue
        name, mark = DEVICES[code]
        cells.append(dict(pos=[x, y], name=name, mark=mark, initial=not token["hidden"]))
    return cells


def layout(board, devices):
    rows = [list(s) for s in board]
    for device in devices:
        if device["initial"]:
            x, y = device["pos"]
            rows[y][x] = device["mark"]
    return tuple("".join(s) for s in rows)


@lru_cache(maxsize=500)
def field(board, goal):
    """Reverse queue relaxation, reproducible up/right/down/left tiebreak."""
    queue = deque([goal])
    waiting = {goal}
    scores, following = {goal: 0}, {}
    while queue:
        pos = queue.popleft()
        waiting.remove(pos)
        x, y = pos
        for adj in ((x, y-1), (x+1, y), (x, y+1), (x-1, y)):
            c, r = adj
            if not (0 <= r < len(board) and 0 <= c < len(board[r])):
                continue
            tile = board[r][c]
            if tile in HARD:
                continue
            cost = scores[pos] + (1_000_000 if tile == "O" else 1000 if tile == "!" else 1)
            if scores.get(adj, float("inf")) <= cost:
                continue
            scores[adj] = cost
            following[adj] = pos
            if adj not in waiting:
                queue.append(adj)
                waiting.add(adj)
    return following


def visible(board, start, end):
    """Conservative grid traversal: never cut a corner through two walls."""
    x, y = start
    dx, dy = end[0]-x, end[1]-y
    nx, ny = abs(dx), abs(dy)
    sx, sy = (1 if dx > 0 else -1), (1 if dy > 0 else -1)
    ix = iy = 0

    def blocked(c, r):
        return (not 0 <= r < len(board) or not 0 <= c < len(board[r]) or
                board[r][c] in HARD or board[r][c] in "O!")

    while ix < nx or iy < ny:
        step = (1+2*ix)*ny - (1+2*iy)*nx
        if step == 0 and (blocked(x+sx, y) or blocked(x, y+sy)):
            return False
        if step <= 0:
            x += sx
            ix += 1
        if step >= 0:
            y += sy
            iy += 1
        if blocked(x, y):
            return False
    return True


@lru_cache(maxsize=8192)
def walk(board, start, end):
    """Estimate the direct segments between checkpoints, or signal a gap."""
    if start == end:
        return ()
    following = field(board, end)
    if start not in following:
        return None
    cells = [start]
    while cells[-1] != end:
        cells.append(following[cells[-1]])
    # Compress each walk to line-of-sight segments within the chosen corridor.
    pts = []
    at = 0
    while at+1 < len(cells):
        nxt = at+1
        while nxt+1 < len(cells) and visible(board, cells[at], cells[nxt+1]):
            nxt += 1
        pts.append(cells[nxt])
        at = nxt
    return tuple(pts)


def num(n):
    return int(n) if n == int(n) else round(n, 4)


def point(board, pos, offset=None):
    offset = offset or {}
    return [num(pos["col"]+offset.get("x", 0)), num(len(board)-1-pos["row"]-offset.get("y", 0))]


def center(p):
    return tuple(floor(v+.5) for v in p)


def lane(board, route, *, direct=False):
    """Encode a wayfinding summary. D = lost sight, A = reappearance,
    S = fixed wait, W/F = wait until wave/fragment time, ? = no ground path.
    """
    flying = route["motionMode"] == "FLY"
    begin = point(board, route["startPosition"], route.get("spawnOffset"))
    uncertainty = int(any(route.get("spawnRandomRange", {}).values()))
    steps = [begin]
    here = begin
    hidden = False
    wait = {"WAIT_FOR_SECONDS": "S", "WAIT_CURRENT_WAVE_TIME": "W",
            "WAIT_CURRENT_FRAGMENT_TIME": "F"}
    tail = {"type": "MOVE", "position": route["endPosition"]}
    for check in (route["checkpoints"] or []) + [tail]:
        key = check["type"]
        if key in wait:
            if check["time"] > 0:
                steps.append([wait[key], num(check["time"])])
            continue
        if key == "DISAPPEAR":
            steps.append(["D"])
            hidden = True
            continue
        dest = point(board, check["position"], check.get("reachOffset"))
        if key == "APPEAR_AT_POS":
            steps.append(["A", *dest])
            hidden = False
        elif key == "MOVE":
            if hidden:
                steps.append(["?", *dest])
            elif dest != here:
                trace = () if flying or direct else walk(board, center(here), center(dest))
                if trace is None:
                    steps.append(["?", *dest])
                else:
                    steps.extend(list(cell) for cell in trace[:-1])
                    steps.append(dest)
        else:
            raise ValueError(key)
        here = dest
    # Keep the original end even for stationary actors. No leak ETA is inferred
    # for paths which terminate away from a protection point.
    return dict(air=flying, scatter=uncertainty, steps=steps)

"""Put the animations of one .glb into another with the same bones, in place of those it has. The rest of it (its
shape, colours and weights) stays exactly as it was, to the byte.
"""
import json
import struct


def read(path):
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    at = 20 + n
    size = struct.unpack("<I", b[at:at + 4])[0]
    return json.loads(b[20:20 + n]), b[at + 8:at + 8 + size]


def write(path, j, data):
    data += b"\0" * (-len(data) % 4)
    j["buffers"] = [{"byteLength": len(data)}]
    t = json.dumps(j, separators=(",", ":")).encode()
    t += b" " * (-len(t) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(t) + len(data)))
        f.write(struct.pack("<I4s", len(t), b"JSON") + t + struct.pack("<I4s", len(data), b"BIN\0") + data)


def animations(source, target):
    (a, abin), (b, bbin) = read(source), read(target)
    node = {n.get("name"): i for i, n in enumerate(b["nodes"])}
    accessors, views, out = [], [], bytearray()

    def take(j, data, i, seen):
        """Copy accessor i of j, and its data; returns its new number."""
        if i in seen:
            return seen[i]
        ac = dict(j["accessors"][i])
        v = dict(j["bufferViews"][ac["bufferView"]])
        raw = data[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]
        out.extend(b"\0" * (-len(out) % 4))
        v.update(buffer=0, byteOffset=len(out))
        out.extend(raw)
        views.append(v)
        ac["bufferView"] = len(views) - 1
        accessors.append(ac)
        seen[i] = len(accessors) - 1
        return seen[i]

    own, new = {}, {}
    for m in b["meshes"]:
        for p in m["primitives"]:
            p["attributes"] = {k: take(b, bbin, i, own) for k, i in p["attributes"].items()}
            p["indices"] = take(b, bbin, p["indices"], own)
    for s in b["skins"]:
        s["inverseBindMatrices"] = take(b, bbin, s["inverseBindMatrices"], own)
    made = []
    for an in a["animations"]:
        channels = []
        for c in an["channels"]:
            name = a["nodes"][c["target"]["node"]]["name"]
            if name in node:
                channels.append({"sampler": c["sampler"], "target": {"node": node[name], "path": c["target"]["path"]}})
        samplers = [{**s, "input": take(a, abin, s["input"], new), "output": take(a, abin, s["output"], new)} for s in an["samplers"]]
        made.append({"name": an["name"], "channels": channels, "samplers": samplers})
    b.update(animations=made, accessors=accessors, bufferViews=views)
    write(target, b, bytes(out))


def mesh(source, target, name, out=None):
    """Put the mesh called that in one .glb into another, in place of the one it has. Everything else in it stays the same, to the byte."""
    (a, abin), (b, bbin) = read(source), read(target)
    find = lambda j: next(m for m in j["meshes"] if m["name"] == name)  # noqa: E731
    old, new = find(b), find(a)
    old["primitives"] = [{**p, **({"material": o["material"]} if "material" in o else {}), "from": 1} for p, o in zip(new["primitives"], old["primitives"], strict=True)]
    accessors, views, data = [], [], bytearray()

    def carry(j, bin_, i):
        acc = dict(j["accessors"][i])
        assert "sparse" not in acc
        view = dict(j["bufferViews"][acc["bufferView"]])
        assert "byteStride" not in view and not acc.get("byteOffset")
        s = view.get("byteOffset", 0)
        data.extend(b"\0" * (-len(data) % 4))
        view["byteOffset"], acc["bufferView"] = len(data), len(views)
        data.extend(bin_[s:s + view["byteLength"]])
        views.append(view)
        accessors.append(acc)
        return len(accessors) - 1

    for m in b["meshes"]:
        for p in m["primitives"]:
            assert "targets" not in p
            src = (a, abin) if p.pop("from", 0) else (b, bbin)
            p["attributes"] = {k: carry(*src, i) for k, i in p["attributes"].items()}
            p["indices"] = carry(*src, p["indices"])
    assert not b.get("animations") and not b.get("skins") and not b.get("images")
    b["accessors"], b["bufferViews"] = accessors, views
    write(out or target, b, bytes(data))

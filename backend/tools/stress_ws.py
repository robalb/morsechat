#!/usr/bin/env python3
import argparse
import asyncio
import base64
import collections
import json
import os
import random
import ssl
import string
import struct
import time
import urllib.error
import urllib.parse
import urllib.request

COUNTRIES = [
    "AR", "AU", "BR", "CA", "CH", "CN", "DE", "EG", "ES", "FR", "GB", "GR", "IE", "IN",
    "IT", "JP", "KR", "MX", "NG", "NL", "NO", "NZ", "PL", "PT", "RU", "SE", "TR", "UA", "US", "ZA",
]


def get_jwt(base_url, path, headers, body=b""):
    req = urllib.request.Request(base_url + path, data=body, method="POST", headers=headers)
    try:
        with urllib.request.urlopen(req) as res:
            cookies = res.headers.get_all("Set-Cookie") or []
    except urllib.error.HTTPError as e:
        raise ConnectionError(f"{path} {e.code} {e.read().decode().strip()}")
    for cookie in cookies:
        if cookie.startswith("jwt="):
            return cookie.split(";", 1)[0]
    raise ConnectionError(f"{path} returned no jwt cookie")


def login(base_url, headers, country, register):
    if not register:
        return get_jwt(base_url, "/api/v1/sess_init", headers)
    body = json.dumps({
        "username": f"stress{os.urandom(5).hex()}",
        "password": "stresstest",
        "callsign": f"{country}{random.randint(0, 99):02d}{''.join(random.choices(string.ascii_uppercase, k=3))}",
    }).encode()
    return get_jwt(base_url, "/api/v1/register", {**headers, "Content-Type": "application/json"}, body)


def frame(opcode, payload):
    mask = os.urandom(4)
    n = len(payload)
    if n < 126:
        head = struct.pack("!BB", 0x80 | opcode, 0x80 | n)
    elif n < 65536:
        head = struct.pack("!BBH", 0x80 | opcode, 0x80 | 126, n)
    else:
        head = struct.pack("!BBQ", 0x80 | opcode, 0x80 | 127, n)
    return head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(payload))


async def ws_connect(url, headers):
    u = urllib.parse.urlparse(url)
    secure = u.scheme == "wss"
    reader, writer = await asyncio.open_connection(
        u.hostname, u.port or (443 if secure else 80), ssl=ssl.create_default_context() if secure else None
    )
    lines = [
        f"GET {u.path} HTTP/1.1",
        f"Host: {u.netloc}",
        "Upgrade: websocket",
        "Connection: Upgrade",
        f"Sec-WebSocket-Key: {base64.b64encode(os.urandom(16)).decode()}",
        "Sec-WebSocket-Version: 13",
    ] + [f"{k}: {v}" for k, v in headers.items()]
    writer.write(("\r\n".join(lines) + "\r\n\r\n").encode())
    status = (await reader.readuntil(b"\r\n\r\n")).split(b"\r\n")[0].decode()
    if " 101 " not in status:
        raise ConnectionError(status)
    return reader, writer


async def recv(reader, writer):
    parts = []
    while True:
        head = await reader.readexactly(2)
        fin, opcode, n = head[0] & 0x80, head[0] & 0x0F, head[1] & 0x7F
        if n == 126:
            n = struct.unpack("!H", await reader.readexactly(2))[0]
        elif n == 127:
            n = struct.unpack("!Q", await reader.readexactly(8))[0]
        data = await reader.readexactly(n)
        if opcode == 0x9:
            writer.write(frame(0xA, data))
        elif opcode == 0x8:
            raise ConnectionError("closed by server")
        elif opcode < 0x8:
            parts.append(data)
            if fin:
                return b"".join(parts)


def send(writer, msg):
    writer.write(frame(0x1, json.dumps(msg).encode()))


async def typer(writer, args, stats):
    dot = 1200 // args.wpm
    await asyncio.sleep(random.uniform(0, args.interval))
    while True:
        await asyncio.sleep(args.interval - 1)
        send(writer, {"type": "typing", "body": {"typing": True}})
        await asyncio.sleep(1)
        send(writer, {
            "type": "message",
            "body": {"message": [dot], "wpm": args.wpm, "frequency": 600, "dialect": "international"},
        })
        await writer.drain()
        stats["sent"] += 1


async def user(i, args, stats):
    await asyncio.sleep(i * args.ramp)
    country = random.choice(COUNTRIES)
    ip = f"{random.randint(11, 99)}.{random.randint(0, 255)}.{random.randint(0, 255)}.{random.randint(1, 254)}"
    headers = {"X-Forwarded-For": ip, "Accept-Language": f"en-{country}", "User-Agent": "morsechat-stress"}
    try:
        cookie = await asyncio.to_thread(login, args.url, headers, country, args.register)
        ws_url = args.url.replace("http", "ws", 1) + "/ws/init"
        reader, writer = await ws_connect(ws_url, {**headers, "Cookie": cookie})
    except Exception as e:
        stats[f"connect failed: {e}"] += 1
        return
    stats["online"] += 1
    send(writer, {"type": "join", "body": {"name": args.channels[i % len(args.channels)]}})
    task = asyncio.create_task(typer(writer, args, stats))
    try:
        while True:
            msg = json.loads(await recv(reader, writer))
            stats["received"] += 1
            if msg["type"] == "messagestatus":
                stats["status ok" if msg["ok"] else f"status error: {msg['error']}"] += 1
            elif msg["type"] == "joinerror":
                stats[f"join error: {msg['error']}"] += 1
    except Exception as e:
        stats[f"disconnected: {e}"] += 1
    finally:
        stats["online"] -= 1
        task.cancel()
        writer.close()


async def main():
    p = argparse.ArgumentParser(description="Stress test the morsechat websocket with users typing dots.")
    p.add_argument("-n", "--users", type=int, default=50)
    p.add_argument("--url", default="http://localhost:8080")
    p.add_argument("--register", action="store_true", help="register a new account for each user instead of connecting anonymously")
    p.add_argument("--channels", nargs="+", default=["presence-ch1"], help="users are spread round-robin")
    p.add_argument("--interval", type=float, default=12, help="seconds between dots (max 1 per 10s anonymous, 1 per 5s registered)")
    p.add_argument("--wpm", type=int, default=20)
    p.add_argument("--ramp", type=float, default=0.02, help="seconds between user connections")
    args = p.parse_args()

    stats = collections.Counter()
    tasks = [asyncio.create_task(user(i, args, stats)) for i in range(args.users)]
    last, last_t = 0, time.monotonic()
    while True:
        await asyncio.sleep(5)
        now = time.monotonic()
        rate = (stats["received"] - last) / (now - last_t)
        last, last_t = stats["received"], now
        print(f"online={stats['online']}/{args.users} sent={stats['sent']} received={stats['received']} rx/s={rate:.0f}")
        for k, v in sorted(stats.items()):
            if k not in ("online", "sent", "received"):
                print(f"  {k}: {v}")
        print(flush=True)


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass

#!/usr/bin/env python3
"""
TUNG METSI - Telegram Userbot lắng nghe nhóm THÔNG BÁO BDSD (-1003806492891)
Hỗ trợ:
  1. Đăng nhập bằng SĐT + OTP để lấy chuỗi Session:
       python3 bot-bien-dong-so-du.py --login
  2. Chạy lắng nghe tin nhắn (kể cả tin nhắn từ vietqr_bot) bằng TG_USER_SESSION:
       TG_API_ID=... TG_API_HASH=... TG_USER_SESSION=... BDSD_WEBHOOK_SECRET=... python3 bot-bien-dong-so-du.py
"""

import asyncio
import json
import os
import sys
import urllib.error
import urllib.request

try:
    from telethon import TelegramClient, events
    from telethon.sessions import StringSession
except ImportError:
    print("Thiếu thư viện telethon. Cài đặt bằng: pip install telethon", file=sys.stderr)
    sys.exit(1)


def env_str(name: str, default: str = "") -> str:
    return str(os.environ.get(name, default) or default).strip()


def post_webhook(webhook_url: str, secret: str, payload: dict) -> dict:
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        webhook_url,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "X-BDSD-Secret": secret,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return json.loads(raw) if raw else {"ok": True}
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="replace")
        return {"ok": False, "status": e.code, "error": raw}
    except Exception as e:
        return {"ok": False, "error": str(e)}


async def login_and_print_session(api_id: int, api_hash: str) -> None:
    print("=== ĐĂNG NHẬP TELEGRAM LẤY SESSION STRING ===")
    async with TelegramClient(StringSession(), api_id, api_hash) as client:
        await client.start()
        me = await client.get_me()
        session_str = client.session.save()
        print("\n✅ Đăng nhập thành công:", getattr(me, "username", None) or getattr(me, "phone", "OK"))
        print("\nCopy chuỗi dưới đây dán vào biến môi trường TG_USER_SESSION:\n")
        print(session_str)
        print("\n(Lưu ý: giữ bí mật chuỗi session này, không chia sẻ cho người khác!)")


async def run_listener(api_id: int, api_hash: str, session_str: str) -> None:
    chat_raw = env_str("TG_BDSD_CHAT_ID", "-1003806492891")
    chat_id = int(chat_raw)
    webhook_url = env_str("BDSD_WEBHOOK_URL", "http://127.0.0.1:3000/api/bdsd/webhook")
    secret = env_str("BDSD_WEBHOOK_SECRET") or env_str("KEY_SECRET")
    if not secret:
        print("❌ Thiếu BDSD_WEBHOOK_SECRET hoặc KEY_SECRET!", file=sys.stderr)
        sys.exit(1)

    client = TelegramClient(StringSession(session_str), api_id, api_hash)
    await client.start()
    me = await client.get_me()
    print(f"✅ Userbot đã kết nối (@{getattr(me, 'username', None) or me.id}), đang lắng nghe nhóm {chat_id}...")

    @client.on(events.NewMessage(chats=[chat_id]))
    async def on_bdsd_message(event):
        text = (event.raw_text or "").strip()
        if not text:
            return
        payload = {
            "chatId": str(chat_id),
            "messageId": str(event.id),
            "text": text,
        }
        res = await asyncio.to_thread(post_webhook, webhook_url, secret, payload)
        if res.get("credited"):
            print(f"💰 Đã tự động cộng +{res.get('amount')}đ cho @{res.get('username')} (Mã: {res.get('code')})")
        elif not res.get("ok"):
            print(f"⚠ Webhook lỗi: {res}")

    await client.run_until_disconnected()


def main() -> None:
    api_id_raw = env_str("TG_API_ID") or input("Nhập TG_API_ID (lấy tại my.telegram.org): ").strip()
    api_hash = env_str("TG_API_HASH") or input("Nhập TG_API_HASH (lấy tại my.telegram.org): ").strip()
    api_id = int(api_id_raw)

    if "--login" in sys.argv:
        asyncio.run(login_and_print_session(api_id, api_hash))
        return

    session_str = env_str("TG_USER_SESSION")
    if not session_str:
        print("Chưa có TG_USER_SESSION -> chuyển sang đăng nhập SĐT + OTP...")
        session_str = input("Dán TG_USER_SESSION (hoặc bấm Enter để đăng nhập SĐT + OTP): ").strip()

    asyncio.run(run_listener(api_id, api_hash, session_str))


if __name__ == "__main__":
    main()

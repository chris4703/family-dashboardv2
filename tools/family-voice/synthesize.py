#!/usr/bin/env python3
"""Turn stdin into MP3 using a neural Edge voice; never log the spoken text."""
import asyncio
import os
import sys
import edge_tts

async def run():
    text = sys.stdin.read(10001).strip()
    if not text:
        raise ValueError('empty speech')
    voice = os.environ.get('FAMILY_VOICE_TTS_VOICE', 'en-US-AndrewNeural')
    async for part in edge_tts.Communicate(text, voice=voice).stream():
        if part['type'] == 'audio':
            sys.stdout.buffer.write(part['data'])

asyncio.run(run())

"""Render bilingual vertical product videos from actual local demo captures.

Usage: python scripts/video/render.py [--prepare-only | --render-only]
Requires Python 3.8+, requirements.txt, and node scripts/video/capture.cjs.
No account, credential, trading or third-party media assets are used.
"""
import asyncio
import json
import math
import re
import subprocess
import sys
from pathlib import Path

import edge_tts
import imageio_ffmpeg
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
VIDEO = ROOT / 'video'
WORK = VIDEO / 'work'
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
BRIEF = json.loads((Path(__file__).parent / 'brief.json').read_text(encoding='utf-8'))
FONT = 'C:/Windows/Fonts/msyh.ttc'
BOLD = 'C:/Windows/Fonts/msyhbd.ttc'
W, H = 1080, 1920
BG = '#09121c'
INK = '#f0f5fb'
MUTED = '#90a6ba'
GREEN = '#7af0be'
BLUE = '#67b8ff'


def font(size, bold=False):
    return ImageFont.truetype(BOLD if bold else FONT, size)


def wrapped(draw, text, size, width):
    # Wrap English on words and Chinese on characters, respecting punctuation.
    tokens = list(text) if re.search(r'[\u4e00-\u9fff]', text) else text.split(' ')
    glue = '' if re.search(r'[\u4e00-\u9fff]', text) else ' '
    lines, line = [], ''
    for token in tokens:
        candidate = line + (glue if line else '') + token
        if draw.textbbox((0, 0), candidate, font=font(size))[2] > width and line:
            lines.append(line)
            line = token
        else:
            line = candidate
    if line:
        lines.append(line)
    return lines


def text(draw, xy, value, size=36, color=INK, bold=False):
    draw.text(xy, value, font=font(size, bold), fill=color)


def rounded(draw, box, fill='#101f2d', outline='#25394a', radius=28):
    draw.rounded_rectangle(box, radius=radius, fill=fill, outline=outline, width=2)


def logo(draw, x, y, scale=1):
    for i, height in enumerate([17, 29, 43]):
        draw.rounded_rectangle((x + i * 14 * scale, y + (43 - height) * scale, x + (i * 14 + 8) * scale, y + 43 * scale), radius=3, fill=GREEN)


def background(lang, scene, index):
    im = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(im)
    # Quiet grid and a deliberately illustrative line; no invented market values.
    for x in range(0, W, 90):
        d.line((x, 470, x, 1560), fill='#101e2b')
    for y in range(480, 1560, 90):
        d.line((0, y, W, y), fill='#101e2b')
    logo(d, 76, 76)
    text(d, (144, 76), 'MARKET MONITOR', 31, INK, True)
    text(d, (76, 176), scene['tag'], 26, GREEN, True)
    for row, title in enumerate(scene['title']):
        size = 78 if lang == 'zh' else 76
        while d.textbbox((0, 0), title, font=font(size, True))[2] > 920:
            size -= 2
        text(d, (70, 237 + row * 106), title, size, INK if row == 0 else GREEN, True)
    text(d, (76, 435), scene['hint'], 28, MUTED)
    lines = wrapped(d, scene['speech'], 35, 900)
    if len(lines) > 4:
        raise ValueError('Caption exceeds safe area: ' + scene['speech'])
    for row, line in enumerate(lines):
        text(d, (76, 1640 + row * 49), line, 35)
    d.line((76, 1840, 1004, 1840), fill='#2b3a49', width=2)
    for i in range(7):
        d.rounded_rectangle((76 + i * 134, 1840, 76 + i * 134 + 116, 1845), radius=2, fill=GREEN if i <= index else '#2b3a49')
    label = '浏览器演示 · 非真实行情 · AI 配音' if lang == 'zh' else 'Browser demo · Sample data · AI voice'
    text(d, (76, 1870), label, 23, MUTED)
    text(d, (939, 1870), f'{index + 1:02}/07', 22, MUTED)
    return im


def card(d, y, eyebrow, title, note, accent=GREEN):
    rounded(d, (76, y, 1004, y + 258))
    text(d, (108, y + 28), eyebrow, 25, accent, True)
    text(d, (108, y + 84), title, 43, INK, True)
    for j, line in enumerate(wrapped(d, note, 28, 845)):
        text(d, (108, y + 165 + j * 40), line, 28, MUTED)


def graphics(im, lang, scene):
    d = ImageDraw.Draw(im)
    zh = lang == 'zh'
    kind = scene.get('kind')
    if kind == 'identity':
        card(d, 550, '01 / INSTRUMENT', 'NQ 连续期货 ≠ 现货 NDX' if zh else 'NQ futures ≠ spot NDX', 'VIX 使用现货口径' if zh else 'VIX uses the spot index definition')
        card(d, 858, '02 / UNITS', '30 年美债 → 收益率 %' if zh else '30-year Treasury → yield %', '情绪变化按点计 · USD / HKD 分开保留' if zh else 'Sentiment: points · Stocks: USD / HKD', BLUE)
        card(d, 1166, '03 / SOURCE TIME', '失败请求，不刷新源时间' if zh else 'Failed request? Keep source time.', '保留上次有效报价与原始时间戳' if zh else 'Retain the last valid quote and its timestamp')
    elif kind == 'platforms':
        text(d, (76, 548), '可下载安装' if zh else 'INSTALLABLE CLIENTS', 28, GREEN, True)
        for i, (name, detail) in enumerate([('Android', 'ARM64 APK'), ('Windows', 'x64 便携 EXE' if zh else 'Portable x64 EXE'), ('VS Code', 'Marketplace / VSIX')]):
            y = 612 + i * 144
            rounded(d, (76, y, 1004, y + 120))
            text(d, (108, y + 27), name, 39, INK, True)
            text(d, (532, y + 38), detail, 27, MUTED)
        text(d, (76, 1100), '源码预览 · 需开发工具和配置' if zh else 'SOURCE PREVIEWS · SETUP REQUIRED', 28, BLUE, True)
        for i, (name, detail) in enumerate([('HarmonyOS NEXT', 'DevEco Studio'), ('微信小程序' if zh else 'WeChat Mini Program', 'AppID + HTTPS API'), ('Browser', '本地预览 / Node.js' if zh else 'Local preview / Node.js')]):
            y = 1160 + i * 128
            rounded(d, (76, y, 1004, y + 108))
            text(d, (108, y + 26), name, 33, INK, True)
            text(d, (570, y + 33), detail, 25, MUTED)
    elif kind == 'cta':
        logo(d, 413, 566, 4.2)
        text(d, (76, 830), 'GITHUB', 29, GREEN, True)
        rounded(d, (76, 889, 1004, 1130))
        text(d, (110, 923), 'github.com/suboy1219/', 43, INK, True)
        text(d, (110, 1002), 'market-monitor', 61, GREEN, True)
        card(d, 1195, 'VS CODE MARKETPLACE', 'Market Monitor', '扩展 ID：hkle.market-monitor-vscode' if zh else 'Extension: hkle.market-monitor-vscode', BLUE)
        text(d, (76, 1512), '按平台选择发布文件 · 行情仅供信息参考' if zh else 'Choose your platform · For information only', 27, MUTED)
    else:
        rounded(d, (131, 489, 949, 1600), '#142534', '#34516a', 36)
    return im


def sprite(shot):
    src = Image.open(WORK / (shot + '.png')).convert('RGBA')
    src = src.resize((790, 1084), Image.Resampling.LANCZOS)
    mask = Image.new('L', src.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, 789, 1083), radius=23, fill=255)
    src.putalpha(mask)
    dest = WORK / (shot + '-sprite.png')
    src.save(dest)
    return dest


def duration(path):
    result = subprocess.run([FFMPEG, '-hide_banner', '-i', str(path)], capture_output=True, text=True, errors='replace')
    match = re.search(r'Duration: (\d+):(\d+):(\d+\.\d+)', result.stderr)
    if not match:
        raise RuntimeError(result.stderr)
    h, m, s = map(float, match.groups())
    return h * 3600 + m * 60 + s


def stamp(seconds):
    ms = round(seconds * 1000)
    return f'{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}'


async def prepare():
    WORK.mkdir(parents=True, exist_ok=True)
    for lang, config in BRIEF.items():
        (VIDEO / lang).mkdir(exist_ok=True)
        for i, scene in enumerate(config['scenes']):
            key = f'{lang}-{i + 1:02}'
            voice_path = WORK / (key + '.mp3')
            if not voice_path.exists():
                for attempt in range(3):
                    try:
                        await edge_tts.Communicate(scene['speech'], config['voice'], rate='+3%').save(str(voice_path))
                        break
                    except Exception:
                        if voice_path.exists():
                            voice_path.unlink()
                        if attempt == 2:
                            raise
                        await asyncio.sleep(1)
            im = graphics(background(lang, scene, i), lang, scene)
            im.save(WORK / (key + '.png'))
            if scene.get('shot'):
                sprite(scene['shot'])
            print(f'Prepared {key}: {duration(voice_path):.2f}s voice', flush=True)
        # Cover has the same dimensions and first-frame design, without narration text.
        cover_scene = dict(config['scenes'][0])
        cover_scene['speech'] = '指数 · 美股 · 港股 / 跨平台行情监控' if lang == 'zh' else 'Market indicators. US & HK stocks. Across platforms.'
        cover = graphics(background(lang, cover_scene, 0), lang, cover_scene)
        cover.paste(Image.open(sprite('indices')), (145, 500), Image.open(sprite('indices')))
        cover.save(VIDEO / lang / f'market-monitor-{lang}-cover.png')


def encode():
    metadata = {}
    for lang, config in BRIEF.items():
        segments, subtitles, cursor = [], [], 0.0
        scene_meta = []
        for i, scene in enumerate(config['scenes']):
            key = f'{lang}-{i + 1:02}'
            audio = WORK / (key + '.mp3')
            length = max(5.5, math.ceil((duration(audio) + 0.65) * 30) / 30)
            segment = WORK / (key + '.mp4')
            args = [FFMPEG, '-y', '-hide_banner', '-loglevel', 'error', '-loop', '1', '-framerate', '30', '-i', str(WORK / (key + '.png'))]
            if scene.get('shot'):
                args += ['-loop', '1', '-framerate', '30', '-i', str(WORK / (scene['shot'] + '-sprite.png')), '-i', str(audio)]
                visual = "[0:v][1:v]overlay=x=145:y='500-6*sin(t*0.65)'[composed];[composed]"
                audio_index = 2
            else:
                args += ['-i', str(audio)]
                visual = '[0:v]'
                audio_index = 1
            # Begin on a visible title frame so platforms can use it as a thumbnail.
            fade_in = 'fade=t=in:st=0:d=0.18,' if i else ''
            filters = visual + fade_in + f'fade=t=out:st={length - 0.18}:d=0.18,format=yuv420p[v]'
            args += ['-filter_complex', filters, '-map', '[v]', '-map', f'{audio_index}:a:0', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=9,apad', '-t', str(length), '-r', '30', '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-threads', '4', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', str(segment)]
            print(f'Encoding {key} ({length:.2f}s)', flush=True)
            if '--reuse-segments' not in sys.argv or not segment.exists() or i == 0:
                subprocess.run(args, check=True)
            # Include the AAC encoder padding in the external caption timeline.
            length = duration(segment)
            segments.append(segment)
            # The exact same scene narration is burned into the picture and saved as SRT.
            subtitles.append(f'{i + 1}\n{stamp(cursor)} --> {stamp(cursor + length)}\n{scene["speech"]}\n')
            scene_meta.append({'scene': i + 1, 'start': round(cursor, 3), 'duration': length, 'speech': scene['speech']})
            cursor += length
        listing = WORK / (lang + '-concat.txt')
        listing.write_text(''.join("file '" + p.as_posix() + "'\n" for p in segments), encoding='utf-8')
        target = VIDEO / lang / f'market-monitor-{lang}.mp4'
        # Normalize the joined AAC/video time bases to true constant-frame-rate output.
        subprocess.run([FFMPEG, '-y', '-hide_banner', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', str(listing), '-vf', 'fps=30', '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-threads', '4', '-af', 'aresample=async=1:first_pts=0', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', '-metadata', 'title=Market Monitor', '-metadata', 'comment=Actual local browser demo UI; sample quotes, not live market data; AI narration.', str(target)], check=True)
        (VIDEO / lang / f'market-monitor-{lang}.srt').write_text('\n'.join(subtitles), encoding='utf-8')
        metadata[lang] = {'path': str(target), 'duration': round(cursor, 3), 'width': W, 'height': H, 'fps': 30, 'bytes': target.stat().st_size, 'voice': config['voice'], 'scenes': scene_meta}
        print(f'Finished {target}: {cursor:.2f}s, {target.stat().st_size / 1024 / 1024:.1f} MiB', flush=True)
    (WORK / 'manifest.json').write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding='utf-8')


if __name__ == '__main__':
    if '--render-only' not in sys.argv:
        asyncio.run(prepare())
    if '--prepare-only' not in sys.argv:
        encode()

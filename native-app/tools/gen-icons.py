"""앱·웹 아이콘을 native-app/art/icon-calendar.svg 한 장에서 만든다.

    python3 native-app/tools/gen-icons.py        (저장소 맨 위에서. google-chrome 과 Pillow 필요)

- 웹: source/public/icons/icon.svg(그대로 복사), icon-192.png, icon-512.png(maskable 겸용), apple-touch-icon.png
- 앱: native-app/app/src/main/res/mipmap-*/ic_launcher.png·ic_launcher_round.png(옛 안드로이드용 완성본),
      ic_launcher_background.png·ic_launcher_foreground.png(적응형 아이콘 두 겹, 108dp 중 가운데 72dp 가 1024 그림)
원본 svg 는 #background(넓게 칠한 바탕)와 #foreground(카드·기호) 두 묶음으로 나뉘어 있어야 한다.
"""
import os, re, shutil, subprocess, tempfile
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SVG = os.path.join(ROOT, 'native-app/art/icon-calendar.svg')
RES = os.path.join(ROOT, 'native-app/app/src/main/res')
WEB = os.path.join(ROOT, 'source/public/icons')
DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}


def render(svg_text, size, d, name):
    html = os.path.join(d, name + '.html')
    png = os.path.join(d, name + '.png')
    svg_text = svg_text.replace('<svg ', f'<svg width="{size}" height="{size}" ', 1)
    open(html, 'w').write(f'<html><body style="margin:0;background:transparent">{svg_text}</body></html>')
    subprocess.run(['google-chrome', '--headless=new', '--no-sandbox', '--hide-scrollbars',
                    '--default-background-color=00000000', f'--window-size={size},{size}',
                    f'--screenshot={png}', f'file://{html}'], check=True, capture_output=True)
    return Image.open(png).convert('RGBA').crop((0, 0, size, size))


def only(svg, keep):
    drop = 'foreground' if keep == 'background' else 'background'
    return re.sub(rf'<g id="{drop}">.*?</g>', '', svg, count=1, flags=re.S)


def masked(img, ellipse):
    s = img.size[0]
    m = Image.new('L', (s * 4, s * 4), 0)
    if ellipse:
        ImageDraw.Draw(m).ellipse((0, 0, s * 4 - 1, s * 4 - 1), fill=255)
    else:
        ImageDraw.Draw(m).rounded_rectangle((0, 0, s * 4 - 1, s * 4 - 1), radius=int(s * 4 * 0.22), fill=255)
    out = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    out.paste(img, (0, 0), m.resize((s, s), Image.LANCZOS))
    return out


def main():
    svg = open(SVG).read()
    wide = svg.replace('viewBox="0 0 1024 1024"', 'viewBox="-256 -256 1536 1536"', 1)
    with tempfile.TemporaryDirectory() as d:
        full = render(svg, 1024, d, 'full')
        bg = render(only(wide, 'background'), 1296, d, 'bg')   # 108dp × 12
        fg = render(only(wide, 'foreground'), 1296, d, 'fg')
    shutil.copy(SVG, os.path.join(WEB, 'icon.svg'))
    for s, name in [(192, 'icon-192.png'), (512, 'icon-512.png'), (180, 'apple-touch-icon.png')]:
        full.resize((s, s), Image.LANCZOS).save(os.path.join(WEB, name))
    for dname, k in DENS.items():
        out = os.path.join(RES, f'mipmap-{dname}')
        s, a = round(48 * k), round(108 * k)
        sq = full.resize((s, s), Image.LANCZOS)
        masked(sq, False).save(os.path.join(out, 'ic_launcher.png'))
        masked(sq, True).save(os.path.join(out, 'ic_launcher_round.png'))
        bg.resize((a, a), Image.LANCZOS).save(os.path.join(out, 'ic_launcher_background.png'))
        fg.resize((a, a), Image.LANCZOS).save(os.path.join(out, 'ic_launcher_foreground.png'))
    print('아이콘을 만들었어요.')


if __name__ == '__main__':
    main()

# Store assets v2 — text/keyword/metric/trust cards ONLY (no screenshots inside).
# Outputs into DevToolsEnabler-audit/docs/assets/:
#   screenshots/screenshot-1..5.png        (1280x800, EN/global)
#   screenshots-pt-BR/screenshot-1..5.png  (1280x800, pt-BR)
#   edge-store/{en,pt-BR}/small-tile.png   (440x280)
#   edge-store/{en,pt-BR}/large-tile.png   (1400x560)
# Sources: Softonic keyword CSV (recorrencia Alta), metrics.json, store list.
# Run: python scripts/gen-store-assets-v2.py   (needs Pillow)
import json, os
from PIL import Image, ImageDraw, ImageFont

BASE = os.path.normpath(os.path.join(os.path.dirname(__file__), '..', '..'))
PROJ = os.path.join(BASE, 'DevToolsEnabler-audit')
FLAGS = os.path.join(PROJ, 'src/onboarding/assets/flags')
OUT_CWS = os.path.join(PROJ, 'docs/assets/screenshots')
OUT_CWS_PT = os.path.join(PROJ, 'docs/assets/screenshots-pt-BR')
OUT_EDGE = os.path.join(PROJ, 'docs/assets/edge-store')
FONT_B = r'C:/Windows/Fonts/segoeuib.ttf'
FONT_R = r'C:/Windows/Fonts/segoeui.ttf'

ACCENT = (255, 140, 0)
INK = (31, 36, 48)
MUTED = (110, 116, 130)
BG = (252, 250, 246)
CARD = (255, 255, 252)
SOFT = (58, 120, 242)

metrics = json.load(open(os.path.join(PROJ, 'metrics.json'), encoding='utf-8'))
INSTALLS = f"{metrics['chromeInstalls']:,}+"
N_LOCALES = 11
OS_LIST = 'Windows · macOS · Linux · ChromeOS'
COUNTRY_CODES = [c.lower() for c in metrics['countries']]

def font(size, bold=False):
    return ImageFont.truetype(FONT_B if bold else FONT_R, size)

def wrap(text, f, max_w, draw):
    words, lines, cur = text.split(), [], ''
    for w in words:
        t = (cur + ' ' + w).strip()
        if draw.textlength(t, font=f) <= max_w:
            cur = t
        else:
            if cur: lines.append(cur)
            cur = w
    if cur: lines.append(cur)
    return lines

def draw_centered(draw, img_w, text, y, f, fill, max_w):
    for line in wrap(text, f, max_w, draw):
        w = draw.textlength(line, font=f)
        draw.text(((img_w - w) / 2, y), line, font=f, fill=fill)
        y += int(f.size * 1.35)
    return y

def chip(draw, x, y, text, f, fill=INK, bg=CARD, outline=(222, 226, 234)):
    w = draw.textlength(text, font=f) + 36
    h = int(f.size * 1.9)
    draw.rounded_rectangle([x, y, x + w, y + h], h // 2, fill=bg, outline=outline, width=2)
    draw.text((x + 18, y + (h - f.size) // 2 - 2), text, font=f, fill=fill)
    return w

def metric(draw, cx, y, value, label, vf, lf, vfill=INK):
    vw = draw.textlength(value, font=vf)
    draw.text((cx - vw / 2, y), value, font=vf, fill=vfill)
    lw = draw.textlength(label, font=lf)
    draw.text((cx - lw / 2, y + vf.size + 8), label, font=lf, fill=MUTED)

def flag_row(img, y, size=26):
    codes = COUNTRY_CODES
    total = size * 1.5 * len(codes) + 6 * (len(codes) - 1)
    x = (img.size[0] - total) / 2
    for c in codes:
        p = os.path.join(FLAGS, f'{c}.png')
        if os.path.exists(p):
            flag = Image.open(p).convert('RGBA').resize((int(size * 1.5), size))
            img.paste(flag, (int(x), y), flag)
        x += size * 1.5 + 6

def trust_strip(img, draw, y):
    W = img.size[0]
    draw.line([(W * 0.12, y), (W * 0.88, y)], fill=(230, 224, 208), width=2)
    return y + 22

def render_panel(W, H, eyebrow, headline, sub, chips, metrics, bullets, trust, footer_note=None):
    img = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(img)
    for x in range(30, W, 90):
        for y in range(30, H, 90):
            d.ellipse([x, y, x + 2, y + 2], fill=(238, 231, 214))
    d.text((48, 36), '⚡ DevTools Enabler', font=font(26, True), fill=INK)
    ef = font(17, True)
    ew = d.textlength(eyebrow, font=ef)
    d.text((W - 48 - ew, 44), eyebrow, font=ef, fill=(190, 110, 0))
    y = 110 if H > 500 else 46
    # Headline is the protagonist — auto-fit as large as possible (single line preferred)
    hf = font(int(H * 0.105), True)
    while hf.size > 30:
        lines = wrap(headline, hf, W - 160, d)
        maxw = max((d.textlength(l, font=hf) for l in lines), default=0)
        if maxw <= W - 160 and len(lines) <= 2:
            break
        hf = font(hf.size - 4)
    y = draw_centered(d, W, headline, y, hf, INK, W - 160)
    y += 14
    sf = font(int(H * 0.034))
    y = draw_centered(d, W, sub, y, sf, MUTED, W - 200)

    kf = font(int(H * 0.026))
    gap = 14
    total = sum(d.textlength(c, font=kf) + 36 for c in chips) + gap * (len(chips) - 1)
    while total > W - 140 and kf.size > 13:
        kf = font(kf.size - 2)
        total = sum(d.textlength(c, font=kf) + 36 for c in chips) + gap * (len(chips) - 1)
    cx = (W - total) / 2
    cy = y + int(H * 0.045)
    for c in chips:
        cx += chip(d, cx, cy, c, kf) + gap

    # No metrics row — one strong title + supporting text only (store review feedback)
    by = cy + int(H * 0.11)
    bf = font(int(H * 0.034))
    gapb = int(H * 0.055)
    for i, b in enumerate(bullets):
        bw = d.textlength(b, font=bf)
        bx = (W - bw) / 2 - 26
        yy = by + i * gapb
        d.ellipse([bx, yy + bf.size // 2 - 5, bx + 12, yy + bf.size // 2 + 7], fill=ACCENT)
        d.text((bx + 26, yy), b, font=bf, fill=INK)

    ty = H - int(H * 0.16)
    trust_strip(img, d, ty)
    tf = font(int(H * 0.024), True)
    tw = d.textlength(trust, font=tf)
    d.text(((W - tw) / 2, ty + 14), trust, font=tf, fill=SOFT)
    fy = ty + int(H * 0.075)
    flag_row(img, fy, size=int(H * 0.032))
    osf = font(int(H * 0.022))
    ow = d.textlength(OS_LIST, font=osf)
    d.text(((W - ow) / 2, fy + int(H * 0.045)), OS_LIST, font=osf, fill=MUTED)
    if footer_note:
        nf = font(int(H * 0.02))
        nw = d.textlength(footer_note, font=nf)
        d.text(((W - nw) / 2, H - int(H * 0.055)), footer_note, font=nf, fill=MUTED)
    return img

PANEL_COPY = {
 'en': [
  dict(eyebrow='THE PROBLEM', headline='Inspect Element Not Working?',
       sub='F12 ignored. Right-click disabled. DevTools blocked — on the sites you actually use.',
       chips=['developer tools', 'F12', 'right-click', 'anti-debugger'],
       metrics=[(INSTALLS, 'Chrome installs'), ('3+', 'stores'), (str(N_LOCALES), 'languages'), ('~12 KB', 'size')],
       bullets=['One click restores F12 · right-click · copy · select',
                'Neutralizes script-based anti-debugging traps',
                'On-demand per tab — nothing runs in background'],
       trust='★ Featured on Softonic · Built for the community, trusted by it',
       footer_note='Open source · Local-first · Anonymous counters only'),
  dict(eyebrow='THE FIX', headline='One Click. One Tab. Done.',
       sub='DevTools Enabler restores the tools restrictive pages take away — exactly where you need them.',
       chips=['one-click activation', 'per-tab control', 'Manifest V3'],
       metrics=[(INSTALLS, 'installs'), ('1,800+', 'users reached'), ('4', 'OS platforms'), ('100%', 'free')],
       bullets=['Click the toolbar icon on any restricted tab',
                'Tab reloads once — tools are back instantly',
                'Click again to hand control back to the site'],
       trust='★ Featured on Softonic · Built for the community, trusted by it',
       footer_note='Open source · Local-first · Anonymous counters only'),
  dict(eyebrow='WHAT IT RESTORES', headline='Everything Restrictive Pages Block',
       sub='Context menu, text selection, copying, developer shortcuts — recovered per tab.',
       chips=['context menu', 'text selection', 'copy', 'keyboard shortcuts'],
       metrics=[('4+', 'interaction types'), ('5', 'restore signals'), ('0', 'accounts needed'), ('0', 'cookies')],
       bullets=['Right-click & Inspect Element back',
                'Select and copy text again',
                'F12 / Ctrl+U / developer shortcuts work'],
       trust='★ Featured on Softonic · Built for the community, trusted by it',
       footer_note='Open source · Local-first · Anonymous counters only'),
  dict(eyebrow='WHY IT\'S DIFFERENT', headline='Small. Focused. Honest.',
       sub='A specialized utility, not a bloated suite — built for real browsing.',
       chips=['~12 KB', 'on-demand only', 'visible status', 'open source'],
       metrics=[('~12 KB', 'packaged size'), ('MV3', 'manifest'), (str(N_LOCALES), 'UI languages'), ('4', 'stores listed')],
       bullets=['Camouflaged icon — sites can\'t easily detect it',
                'Clear ON/OFF status indicator in the toolbar',
                'No background footprint until you activate it'],
       trust='★ Featured on Softonic · Built for the community, trusted by it',
       footer_note='Open source · Local-first · Anonymous counters only'),
  dict(eyebrow='PRIVATE BY DESIGN', headline='Local-First. Anonymous Only.',
       sub='No accounts, no tracking, no browsing data. Only anonymous counters ever leave your device.',
       chips=['no user ID', 'no URLs collected', 'anonymous counters', 'no cookies'],
       metrics=[('0', 'identifiers stored'), ('0', 'URLs sent'), ('3', 'anonymous counters'), ('HTTPS', 'in transit')],
       bullets=['Sends only install/update, value & rating counters',
                'Random ID per batch — events can\'t be linked',
                'Full privacy policy publicly available'],
       trust='★ Featured on Softonic · Built for the community, trusted by it',
       footer_note='Privacy policy: 777sevenseven.github.io/DevToolsEnabler/privacy/'),
 ],
 'pt-BR': [
  dict(eyebrow='O PROBLEMA', headline='Não Consegue Inspecionar Elemento?',
       sub='F12 ignorado. Clique direito desativado. DevTools bloqueado — nos sites que você realmente usa.',
       chips=['ferramentas de desenvolvedor', 'F12', 'clique direito', 'anti-debugger'],
       metrics=[(INSTALLS, 'instalações Chrome'), ('3+', 'lojas'), (str(N_LOCALES), 'idiomas'), ('~12 KB', 'tamanho')],
       bullets=['Um clique restaura F12 · clique direito · copiar · selecionar',
                'Neutraliza armadilhas anti-debugging baseadas em script',
                'Sob demanda por aba — nada roda em segundo plano'],
       trust='★ Destaque na Softonic · Feito para a comunidade e confiado por ela',
       footer_note='Open source · Local-first · Só contadores anônimos'),
  dict(eyebrow='A SOLUÇÃO', headline='Um Clique. Uma Aba. Pronto.',
       sub='O DevTools Enabler restaura as ferramentas que páginas restritivas tiram — exatamente onde você precisa.',
       chips=['ativação com um clique', 'controle por aba', 'Manifest V3'],
       metrics=[(INSTALLS, 'instalações'), ('1.800+', 'usuários alcançados'), ('4', 'sistemas'), ('100%', 'grátis')],
       bullets=['Clique no ícone da barra em qualquer aba restrita',
                'A aba recarrega uma vez — ferramentas voltam na hora',
                'Clique de novo para devolver o controle ao site'],
       trust='★ Destaque na Softonic · Feito para a comunidade e confiado por ela',
       footer_note='Open source · Local-first · Só contadores anônimos'),
  dict(eyebrow='O QUE ELE RESTAURA', headline='Tudo Que Páginas Restritivas Bloqueiam',
       sub='Menu de contexto, seleção de texto, cópia, atalhos de desenvolvedor — recuperados por aba.',
       chips=['menu de contexto', 'seleção de texto', 'copiar', 'atalhos de teclado'],
       metrics=[('4+', 'tipos de interação'), ('5', 'sinais restaurados'), ('0', 'contas necessárias'), ('0', 'cookies')],
       bullets=['Clique direito e Inspecionar Elemento de volta',
                'Selecione e copie texto novamente',
                'F12 / Ctrl+U / atalhos de desenvolvedor funcionam'],
       trust='★ Destaque na Softonic · Feito para a comunidade e confiado por ela',
       footer_note='Open source · Local-first · Só contadores anônimos'),
  dict(eyebrow='POR QUE É DIFERENTE', headline='Pequena. Focada. Honesta.',
       sub='Um utilitário especializado, não uma suíte inchada — feito para navegação real.',
       chips=['~12 KB', 'só sob demanda', 'status visível', 'open source'],
       metrics=[('~12 KB', 'tamanho empacotado'), ('MV3', 'manifest'), (str(N_LOCALES), 'idiomas de UI'), ('4', 'lojas listadas')],
       bullets=['Ícone camuflado — sites não detectam facilmente',
                'Indicador claro de status LIGADO/DESLIGADO na barra',
                'Zero pegada em segundo plano até você ativar'],
       trust='★ Destaque na Softonic · Feito para a comunidade e confiado por ela',
       footer_note='Open source · Local-first · Só contadores anônimos'),
  dict(eyebrow='PRIVACIDADE', headline='Local-First. Só Anônimo.',
       sub='Sem contas, sem rastreamento, sem dados de navegação. Só contadores anônimos saem do seu dispositivo.',
       chips=['sem ID de usuário', 'sem URLs coletadas', 'contadores anônimos', 'sem cookies'],
       metrics=[('0', 'identificadores'), ('0', 'URLs enviadas'), ('3', 'contadores anônimos'), ('HTTPS', 'em trânsito')],
       bullets=['Envia apenas contadores de instalação, valor e avaliação',
                'ID aleatório por lote — eventos não podem ser ligados',
                'Política de privacidade pública disponível'],
       trust='★ Destaque na Softonic · Feito para a comunidade e confiado por ela',
       footer_note='Política de privacidade: 777sevenseven.github.io/DevToolsEnabler/privacy/'),
 ],
}

TILES = {
 'en': dict(
   headline='Inspect Element Not Working?',
   sub='Restore F12, right-click & DevTools — one click, per tab.',
   chips=['developer tools', 'anti-debugger', 'one-click', 'open source'],
   metric=(INSTALLS, 'Chrome installs'),
   trust='★ Featured on Softonic · Built for the community, trusted by it'),
 'pt-BR': dict(
   headline='Não Consegue Inspecionar Elemento?',
   sub='Restaure F12, clique direito e DevTools — um clique, por aba.',
   chips=['ferramentas dev', 'anti-debugger', 'um clique', 'open source'],
   metric=(INSTALLS, 'instalações Chrome'),
   trust='★ Destaque na Softonic · Feito para a comunidade e confiado por ela'),
}

# Search/browse preview thumbnails (small promo tile) — giant bold statement,
# literally what it fixes, no imagery. This is what users see in results.
PREVIEW = {
 'en': dict(
   big='F12 NOT WORKING?',
   big2='RIGHT-CLICK DEAD?',
   sub='DevTools Enabler restores them — one click, per tab.'),
 'pt-BR': dict(
   big='F12 NÃO FUNCIONA?',
   big2='CLIQUE DIREITO TAMBÉM?',
   sub='O DevTools Enabler restaura tudo — um clique, por aba.'),
}

def render_preview(W, H, p):
    img = Image.new('RGB', (W, H), (24, 28, 38))  # dark — max contrast for bold text
    d = ImageDraw.Draw(img)
    for x in range(16, W, 64):
        for y in range(16, H, 64):
            d.ellipse([x, y, x + 2, y + 2], fill=(45, 52, 68))
    d.text((20, 16), '⚡ DevTools Enabler', font=font(13, True), fill=(150, 158, 175))
    # giant bold lines, auto-fit to width
    f = font(int(H * 0.30), True)
    while (d.textlength(p['big'], font=f) > W - 36 or d.textlength(p['big2'], font=f) > W - 36) and f.size > 18:
        f = font(f.size - 2)
    y = (H - (f.size * 1.35 * 2 + int(H * 0.11))) / 2
    for ln, col in ((p['big'], (255, 255, 255)), (p['big2'], ACCENT)):
        d.text(((W - d.textlength(ln, font=f)) / 2, y), ln, font=f, fill=col)
        y += int(f.size * 1.35)
    sf = font(int(H * 0.075))
    sw = d.textlength(p['sub'], font=sf)
    while sw > W - 36 and sf.size > 10:
        sf = font(sf.size - 1)
        sw = d.textlength(p['sub'], font=sf)
    d.text(((W - sw) / 2, y + 10), p['sub'], font=sf, fill=(190, 197, 214))
    return img

def render_tile(W, H, t):
    # Flow layout with measured heights — shrink everything until it fits.
    img = None
    for scale in (1.0, 0.9, 0.8, 0.7, 0.6, 0.5):
        img = Image.new('RGB', (W, H), BG)
        d = ImageDraw.Draw(img)
        for x in range(20, W, 70):
            for y in range(20, H, 70):
                d.ellipse([x, y, x + 2, y + 2], fill=(238, 231, 214))
        s = lambda v: max(9, int(v * scale))
        d.text((36 * scale + 8, 24 * scale), '⚡ DevTools Enabler', font=font(s(22), True), fill=INK)

        hf = font(s(int(H * 0.11)), True)
        hlines = wrap(t['headline'], hf, W - 80, d)
        y = (70 * scale + 14) if H > 400 else (44 * scale + 8)
        for ln in hlines:
            lw = d.textlength(ln, font=hf)
            d.text(((W - lw) / 2, y), ln, font=hf, fill=INK)
            y += int(hf.size * 1.3)
        y += 6 * scale

        sf = font(s(int(H * 0.045)))
        for ln in wrap(t['sub'], sf, W - 100, d):
            lw = d.textlength(ln, font=sf)
            d.text(((W - lw) / 2, y), ln, font=sf, fill=MUTED)
            y += int(sf.size * 1.35)
        y += 10 * scale

        kf = font(s(int(H * 0.048)))
        gap = 12 * scale
        kws = list(t['chips'])
        while True:
            widths = [d.textlength(c, font=kf) + 36 * scale for c in kws]
            total = sum(widths) + gap * (len(kws) - 1)
            if total <= W - 40 or kf.size <= 9:
                break
            kf = font(kf.size - 1)
        cx = (W - total) / 2
        cy = y
        hh = int(kf.size * 1.9)
        for i, c in enumerate(kws):
            w = d.textlength(c, font=kf) + 36 * scale
            d.rounded_rectangle([cx, cy, cx + w, cy + hh], hh // 2, fill=CARD, outline=(222, 226, 234), width=2)
            d.text((cx + 18 * scale, cy + (hh - kf.size) // 2 - 2), c, font=kf, fill=INK)
            cx += w + gap
        y = cy + hh + 12 * scale

        mv, ml = t['metric']
        vf = font(s(int(H * 0.14)), True)
        lf = font(s(int(H * 0.04)))
        vw = d.textlength(mv, font=vf)
        d.text(((W - vw) / 2, y), mv, font=vf, fill=(190, 110, 0))
        y += vf.size + 4
        lw = d.textlength(ml, font=lf)
        d.text(((W - lw) / 2, y), ml, font=lf, fill=MUTED)
        y += lf.size + 14 * scale

        tf = font(s(int(H * 0.035)), True)
        flag_size = s(int(H * 0.07))
        osf = font(s(int(H * 0.032)))
        stack_h = int(tf.size * 1.3) + 12 + flag_size + 8 + int(osf.size * 1.4) + 14
        ty = H - stack_h - 6
        if y <= ty:
            tw = d.textlength(t['trust'], font=tf)
            d.text(((W - tw) / 2, ty), t['trust'], font=tf, fill=SOFT)
            fy = ty + int(tf.size * 1.3) + 12
            flag_row(img, fy, size=flag_size)
            ow = d.textlength(OS_LIST, font=osf)
            d.text(((W - ow) / 2, fy + flag_size + 8), OS_LIST, font=osf, fill=MUTED)
            return img
    return img

def main():
    for locale, panels in PANEL_COPY.items():
        outdir = OUT_CWS if locale == 'en' else OUT_CWS_PT
        os.makedirs(outdir, exist_ok=True)
        for i, p in enumerate(panels, 1):
            img = render_panel(1280, 800, **p)
            img.save(os.path.join(outdir, f'screenshot-{i}.png'), 'PNG')
            print(f'{locale} screenshot-{i}.png')
    for locale, t in TILES.items():
        d = os.path.join(OUT_EDGE, locale)
        os.makedirs(d, exist_ok=True)
        render_preview(440, 280, PREVIEW[locale]).save(os.path.join(d, 'small-tile.png'), 'PNG')
        render_preview(1400, 560, PREVIEW[locale]).save(os.path.join(d, 'large-tile.png'), 'PNG')
        # CWS promo tiles — same card, dedicated folder
        d2 = os.path.join(OUT_EDGE.replace('edge-store', 'cws-store'), locale)
        os.makedirs(d2, exist_ok=True)
        render_preview(440, 280, PREVIEW[locale]).save(os.path.join(d2, 'small-tile.png'), 'PNG')
        render_preview(1400, 560, PREVIEW[locale]).save(os.path.join(d2, 'large-tile.png'), 'PNG')
        print(f'{locale} tiles saved (edge + cws)')

    # Social/repo preview banner 1280x640 — same text-only treatment
    sp = TILES['en']
    banner = render_tile(1280, 640, dict(
        headline=sp['headline'], sub=sp['sub'], chips=sp['chips'],
        metric=sp['metric'], trust=sp['trust']))
    banner.save(os.path.join(PROJ, 'docs/assets/social-preview.png'), 'PNG')
    print('social-preview.png')
    print('DONE')

if __name__ == '__main__':
    main()
